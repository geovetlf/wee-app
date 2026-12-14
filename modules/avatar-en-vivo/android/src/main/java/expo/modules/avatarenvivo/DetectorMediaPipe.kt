package expo.modules.avatarenvivo

/*
 * Avatar en vivo — Pieza 2 · Detector en vivo (MediaPipe Face Landmarker, LIVE_STREAM).
 * PLANO § 5.2. Recibe los fotogramas RGBA de CameraX, los pone derechos (rotationDegrees) y los manda a
 * detectAsync. El resultado sale ya en píxeles del fotograma derecho, sin espejo.
 *
 * Privacidad: nada de la cara se registra ni sale del dispositivo; los errores solo registran su mensaje.
 */

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.util.Log
import androidx.camera.core.ImageProxy
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarkerResult
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicBoolean

private const val ETIQUETA = "AvatarEnVivo"
private const val MODELO_ASSET = "face_landmarker.task"
private const val N_PUNTOS_CARA = 468

class DetectorMediaPipe(context: Context) : DetectorDeCara {

  @Volatile override var alResultado: ((ResultadoDeCara) -> Unit)? = null
  @Volatile override var alSegmentar: ((SegmentacionDePersona) -> Unit)? = null
  @Volatile override var alPose: ((PoseDeCuerpo) -> Unit)? = null

  /** Segmentación de la persona (revisión experta P0-4). null = modelo no disponible: el motor usa la cúpula. */
  private val segmentador: SegmentadorMediaPipe? = SegmentadorMediaPipe.crear(context, vivo = true)
  /** Pose del cuerpo: solo cuando hay capa de cuerpo (hoy nunca). Se crea al activarla. */
  private val contexto = context.applicationContext
  private var pose: PoseMediaPipe? = null
  @Volatile var conPose: Boolean = false

  private val candado = Any()
  private val cerrado = AtomicBoolean(false)
  private val enCurso = AtomicBoolean(false) // hay un fotograma dentro de MediaPipe: los demás se descartan

  // Datos del fotograma en curso (solo hay uno a la vez, gracias a `enCurso`).
  @Volatile private var tiempoNsEnCurso = 0L
  @Volatile private var anchoEnCurso = 0
  private var firmaRegistrada = 0
  @Volatile private var altoEnCurso = 0
  @Volatile private var inicioNs = 0L
  private var ultimoMs = -1L

  // Últimos ángulos de pose: si un resultado no trae matriz, se repite el anterior (la PoC también los conserva).
  private var guinadaPrev = 0f
  private var cabeceoPrev = 0f
  private var alabeoPrev = 0f

  // Búferes reutilizados (solo se tocan desde el hilo de análisis, dentro de `candado`).
  private var bitmapOrigen: Bitmap? = null
  private var bitmapDerecho: Bitmap? = null
  private var bitmapOrigenSeg: Bitmap? = null
  private val tamSeg = IntArray(2)
  private val msCopia = FloatArray(60)
  private var nCopias = 0
  private val segOcupado = AtomicBoolean(false)
  private val hiloSeg = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "avatar-segmentacion") }
  private var filaTemporal: ByteBuffer? = null
  private val matriz = Matrix()
  private val valores = FloatArray(9)
  private val tam = IntArray(2)

  private val landmarker: FaceLandmarker
  override val delegado: String

  init {
    val app = context.applicationContext
    var lm: FaceLandmarker? = null
    var nombre = "GPU"
    try {
      lm = crear(app, Delegate.GPU)
    } catch (e: Throwable) {
      Log.w(ETIQUETA, "GPU no disponible, se usa CPU: ${e.message}")
    }
    if (lm == null) {
      try {
        lm = crear(app, Delegate.CPU)
        nombre = "CPU"
      } catch (e: Throwable) {
        throw ErrorAvatar(CodigoError.DETECTOR_NO_DISPONIBLE, "FaceLandmarker could not be created: ${e.message}", e)
      }
    }
    landmarker = lm
    delegado = nombre
  }

  private fun crear(app: Context, delegate: Delegate): FaceLandmarker {
    val base = BaseOptions.builder()
      .setModelAssetPath(MODELO_ASSET)
      .setDelegate(delegate)
      .build()
    val opciones = FaceLandmarker.FaceLandmarkerOptions.builder()
      .setBaseOptions(base)
      .setRunningMode(RunningMode.LIVE_STREAM)
      .setNumFaces(1)
      .setOutputFaceBlendshapes(true)
      .setOutputFacialTransformationMatrixes(true)
      .setMinFaceDetectionConfidence(0.4f)
      .setMinFacePresenceConfidence(0.4f)
      .setMinTrackingConfidence(0.4f)
      .setResultListener { resultado, _ -> alLlegarResultado(resultado) }
      .setErrorListener { error ->
        // Solo el mensaje: nunca datos de la imagen ni de la cara.
        Log.w(ETIQUETA, "Error del detector: ${error.message}")
        enCurso.set(false)
      }
      .build()
    return FaceLandmarker.createFromOptions(app, opciones)
  }

  override fun analizar(imagen: ImageProxy) {
    try {
      if (cerrado.get()) return
      // Un fotograma a la vez en cada modelo: si el anterior sigue dentro, este no entra en ESE modelo. La segmentación
      // va en su propio hilo y no espera a la cara (prueba real b1e69b3e: síncrona y 1 de cada 2, su periodo real era
      // de 130–250 ms y la máscara de emergencia estaba activa casi siempre).
      val caraLibre = enCurso.compareAndSet(false, true)
      val seg = segmentador
      val segLibre = seg != null && alSegmentar != null && !cerrado.get() && segOcupado.compareAndSet(false, true)
      if (!caraLibre && !segLibre) return
      var enviado = false
      var segEnviada = false
      try {
        synchronized(candado) {
          if (cerrado.get()) return
          val ts = imagen.imageInfo.timestamp
          val grados = ((imagen.imageInfo.rotationDegrees % 360) + 360) % 360
          if (caraLibre) {
            val derecho = prepararBitmapDerecho(imagen) ?: return
            // Diagnóstico de alineación (revisión experta P0-1), una línea por tamaño: geometría, nunca datos de imagen.
            val firma = imagen.width * 31 + imagen.height + imagen.imageInfo.rotationDegrees * 7 + imagen.cropRect.hashCode()
            if (firma != firmaRegistrada) {
              firmaRegistrada = firma
              Log.i(ETIQUETA, "analysis ${imagen.width}x${imagen.height} crop=${imagen.cropRect.toShortString()} rot=${imagen.imageInfo.rotationDegrees} upright=${derecho.width}x${derecho.height}")
            }
            // Marca de tiempo en ms, estrictamente creciente.
            var ms = ts / 1_000_000L
            if (ms <= ultimoMs) ms = ultimoMs + 1
            ultimoMs = ms
            tiempoNsEnCurso = ts
            anchoEnCurso = derecho.width
            altoEnCurso = derecho.height
            inicioNs = System.nanoTime()
            landmarker.detectAsync(BitmapImageBuilder(derecho).build(), ms)
            enviado = true
            if (segLibre) { lanzarSegmentacion(seg!!, seg.reducir(derecho, null, derecho.width, derecho.height), ts, grados); segEnviada = true }
            if (conPose && alPose != null) {
              if (pose == null) pose = PoseMediaPipe.crear(contexto)
              pose?.detectar(derecho, ts)?.let { p -> alPose?.invoke(p) }
            }
          } else {
            // la cara sigue ocupada: se segmenta este fotograma desde una copia aparte del búfer (la de la cara puede
            // seguir leyéndose dentro de MediaPipe)
            val t0 = System.nanoTime()
            val o = copiarOrigen(imagen, aparte = true) ?: return
            // revisión 6c6398e9-6: cuánto cuesta la copia del búfer entero solo para reducirla (p95 cada 60, solo cifras)
            msCopia[nCopias++ % msCopia.size] = (System.nanoTime() - t0) / 1e6f
            if (nCopias % msCopia.size == 0) {
              val s = msCopia.sorted()
              Log.i(ETIQUETA, "segmentation buffer copy ms p50=${"%.1f".format(s[s.size / 2])} p95=${"%.1f".format(s[s.size * 95 / 100])}")
            }
            val cr = imagen.cropRect
            val rec = MapeoCamara.recorteValido(cr.left, cr.top, cr.right, cr.bottom, o.width, o.height)
            val af = MapeoCamara.afinDerecho(rec[0], rec[1], rec[2], rec[3], grados, tamSeg)
            lanzarSegmentacion(seg!!, seg.reducir(o, af, tamSeg[0], tamSeg[1]), ts, grados)
            segEnviada = true
          }
        }
      } finally {
        // Si no llegó a MediaPipe no habrá resultado que libere la bandera.
        if (caraLibre && !enviado) enCurso.set(false)
        if (segLibre && !segEnviada) segOcupado.set(false)
      }
    } catch (e: Throwable) {
      Log.w(ETIQUETA, "Fotograma descartado: ${e.message}")
    } finally {
      imagen.close()
    }
  }

  private fun lanzarSegmentacion(seg: SegmentadorMediaPipe, reducido: Bitmap, ts: Long, grados: Int) {
    try {
      hiloSeg.execute {
        try {
          if (!cerrado.get()) seg.segmentarVivo(reducido, ts, grados)?.let { s -> alSegmentar?.invoke(s) }
        } finally {
          segOcupado.set(false)
        }
      }
    } catch (_: java.util.concurrent.RejectedExecutionException) {
      segOcupado.set(false)
    }
  }

  /** Copia el RGBA de la imagen a un Bitmap reutilizado (`aparte` = el de la segmentación con la cara ocupada). */
  private fun copiarOrigen(imagen: ImageProxy, aparte: Boolean): Bitmap? {
    val w = imagen.width
    val h = imagen.height
    if (w <= 0 || h <= 0) return null
    val plano = imagen.planes[0]
    val buffer = plano.buffer
    val rowStride = plano.rowStride
    val anchoBytes = w * 4

    var origen = if (aparte) bitmapOrigenSeg else bitmapOrigen
    if (origen == null || origen.width != w || origen.height != h) {
      origen?.recycle()
      origen = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      if (aparte) bitmapOrigenSeg = origen else bitmapOrigen = origen
    }
    buffer.rewind()
    if (rowStride == anchoBytes) {
      origen!!.copyPixelsFromBuffer(buffer)
    } else {
      // Hay relleno al final de cada fila: se compacta fila a fila.
      var tmp = filaTemporal
      if (tmp == null || tmp.capacity() != anchoBytes * h) {
        tmp = ByteBuffer.allocateDirect(anchoBytes * h)
        filaTemporal = tmp
      }
      tmp!!.clear()
      val fila = ByteArray(anchoBytes)
      for (y in 0 until h) {
        buffer.position(y * rowStride)
        buffer.get(fila, 0, anchoBytes)
        tmp.put(fila)
      }
      tmp.rewind()
      origen!!.copyPixelsFromBuffer(tmp)
    }
    return origen
  }

  /** Copia el RGBA de la imagen a un Bitmap reutilizado y lo gira a derecho. */
  private fun prepararBitmapDerecho(imagen: ImageProxy): Bitmap? {
    val origen = copiarOrigen(imagen, aparte = false) ?: return null
    val w = origen.width
    val h = origen.height

    // Revisión experta P0-2: solo el RECORTE de CameraX (ViewPort 9:16 compartido con la vista previa), girado a
    // derecho. Sin recorte (o recorte = búfer entero y sin giro) se usa el búfer tal cual, como antes.
    val cr = imagen.cropRect
    val rec = MapeoCamara.recorteValido(cr.left, cr.top, cr.right, cr.bottom, w, h)
    val grados = ((imagen.imageInfo.rotationDegrees % 360) + 360) % 360
    if (grados == 0 && rec[0] == 0 && rec[1] == 0 && rec[2] == w && rec[3] == h) return origen

    val af = MapeoCamara.afinDerecho(rec[0], rec[1], rec[2], rec[3], grados, tam)
    val dw = tam[0]
    val dh = tam[1]
    var destino = bitmapDerecho
    if (destino == null || destino.width != dw || destino.height != dh) {
      destino?.recycle()
      destino = Bitmap.createBitmap(dw, dh, Bitmap.Config.ARGB_8888)
      bitmapDerecho = destino
    }
    valores[0] = af[0]; valores[1] = af[1]; valores[2] = af[2]
    valores[3] = af[3]; valores[4] = af[4]; valores[5] = af[5]
    valores[6] = 0f; valores[7] = 0f; valores[8] = 1f
    matriz.setValues(valores)
    Canvas(destino).drawBitmap(origen, matriz, null)
    return destino
  }

  /** Hilo de resultados de MediaPipe. */
  private fun alLlegarResultado(resultado: FaceLandmarkerResult) {
    val ancho = anchoEnCurso
    val alto = altoEnCurso
    val tiempoNs = tiempoNsEnCurso
    val ms = (System.nanoTime() - inicioNs) / 1_000_000f
    var construido: ResultadoDeCara? = null
    try {
      if (!cerrado.get()) {
        // Puntos: solo los 468 primeros (el modelo devuelve 478 con el iris), en px del fotograma derecho.
        var puntos: FloatArray? = null
        var profundidad: FloatArray? = null
        val caras = resultado.faceLandmarks()
        if (caras.isNotEmpty() && caras[0].size >= N_PUNTOS_CARA) {
          val l = caras[0]
          val p = FloatArray(N_PUNTOS_CARA * 2)
          val pz = FloatArray(N_PUNTOS_CARA)
          for (k in 0 until N_PUNTOS_CARA) {
            p[2 * k] = l[k].x() * ancho
            p[2 * k + 1] = l[k].y() * alto
            pz[k] = l[k].z() * ancho // v2: la z de MediaPipe va en la escala de x (px = z × ancho)
          }
          puntos = p
          profundidad = pz
        }

        // Blendshapes por categoryName, sin suavizar.
        val gestos = HashMap<String, Float>(64)
        val bsOpt = resultado.faceBlendshapes()
        if (bsOpt.isPresent) {
          val listas = bsOpt.get()
          if (listas.isNotEmpty()) for (c in listas[0]) gestos[c.categoryName()] = c.score()
        }

        // Pose con las fórmulas de app.js sobre la matriz de transformación facial (16 floats).
        val mOpt = resultado.facialTransformationMatrixes()
        if (mOpt.isPresent && mOpt.get().isNotEmpty() && mOpt.get()[0].size >= 11) {
          val m = mOpt.get()[0]
          var n = Math.sqrt((m[0] * m[0] + m[1] * m[1] + m[2] * m[2]).toDouble())
          if (n == 0.0) n = 1.0
          val s = Math.max(-1.0, Math.min(1.0, -m[2] / n))
          guinadaPrev = (Math.asin(s) * 180.0 / Math.PI).toFloat()
          cabeceoPrev = (Math.atan2(m[6].toDouble(), m[10].toDouble()) * 180.0 / Math.PI).toFloat()
          alabeoPrev = (Math.atan2(m[1].toDouble(), m[0].toDouble()) * 180.0 / Math.PI).toFloat()
        }

        // Color de la piel en el mismo fotograma (el bitmap sigue siendo este: no se prepara otro hasta liberar enCurso).
        val color = puntos?.let { p ->
          synchronized(candado) {
            bitmapDerecho?.takeIf { !it.isRecycled && it.width == ancho && it.height == alto }?.let { b ->
              Composicion.colorMedio(p, ancho, alto) { x, y -> b.getPixel(x, y) }
            }
          }
        }
        construido = ResultadoDeCara(
          tiempoNs, ancho, alto, puntos, gestos, guinadaPrev, cabeceoPrev, alabeoPrev, ms, profundidad, color,
        )
      }
    } catch (e: Throwable) {
      Log.w(ETIQUETA, "Resultado ilegible: ${e.message}")
    } finally {
      // Se libera antes de avisar para no retener fotogramas mientras el motor trabaja.
      enCurso.set(false)
    }
    if (construido != null) {
      try {
        alResultado?.invoke(construido)
      } catch (e: Throwable) {
        Log.w(ETIQUETA, "Fallo al entregar el resultado: ${e.message}")
      }
    }
  }

  override fun cerrar() {
    if (!cerrado.compareAndSet(false, true)) return
    synchronized(candado) {
      try {
        landmarker.close()
      } catch (e: Throwable) {
        Log.w(ETIQUETA, "Error al cerrar el detector: ${e.message}")
      }
      pose?.cerrar(); pose = null
      bitmapOrigen?.recycle(); bitmapOrigen = null
      bitmapOrigenSeg?.recycle(); bitmapOrigenSeg = null
      bitmapDerecho?.recycle(); bitmapDerecho = null
      filaTemporal = null
    }
    // el segmentador se cierra en SU hilo, después de la segmentación en vuelo (si la hay)
    val sgm = segmentador
    try { hiloSeg.execute { sgm?.cerrar() } } catch (_: Throwable) { sgm?.cerrar() }
    hiloSeg.shutdown()
    alResultado = null
    alSegmentar = null
    alPose = null
  }
}

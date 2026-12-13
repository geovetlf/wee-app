package expo.modules.avatarenvivo

/*
 * La vista nativa: une las piezas por los contratos de Contratos.kt (PLANO.md § 5.1). Pieza 0 (coordinador).
 *
 *   CamaraCameraX ─Preview─▶ MotorGL ─▶ TextureView (+ Surface de GrabadorMp4 al grabar)
 *                └Analysis─▶ DetectorMediaPipe ─▶ Seguimiento ─▶ MotorGL.actualizarCara
 *
 * Nada de lo que pasa aquí sale del teléfono. Los eventos a JS llevan solo estado (detectada / fps), nunca puntos.
 */

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.SurfaceTexture
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import android.view.Surface
import android.view.TextureView
import android.view.ViewGroup
import androidx.core.content.ContextCompat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.concurrent.Executors

class AvatarEnVivoView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {

  override val shouldUseAndroidLayout = true

  private val onEstado by EventDispatcher()
  private val onError by EventDispatcher()

  private val principal = Handler(Looper.getMainLooper())
  /** Trabajo lento fuera del hilo principal: crear el detector, decodificar el avatar, soltar superficies. */
  private val fondo = Executors.newSingleThreadExecutor { r -> Thread(r, "avatar-vista") }

  private val textura = TextureView(context)
  private var superficieVista: Surface? = null

  // Piezas (se crean al activar; el motor vive lo que la vista).
  private var motor: MotorGL? = null
  private var camara: CamaraCameraX? = null
  @Volatile private var detector: DetectorMediaPipe? = null
  private val seguimiento = Seguimiento()

  // Props
  private var activa = false
  private var frontal = true
  private var modo = ModoAvatar.AVATAR
  private var avatarJs: Map<String, Any?>? = null
  private var imagenAvatar: String? = null
  private var intensidad = 1.1f
  private var escala = 1f
  private var versionAvatar = 0
  // Filtros gratis del Weël
  private var filtro: String? = null
  private var retoque = 0f
  private var piezasJs: List<*>? = null
  private var versionPiezas = 0
  // B-6: calor
  @Volatile private var deteccionSuspendida = false
  @Volatile private var calor = false
  private var escuchaTermica: Any? = null

  // Estado para JS
  @Volatile private var msDeteccion = 0f
  @Volatile private var caraJs = "sin-cara"
  private var grabador: GrabadorMp4? = null
  private var promesaGrabar: Promise? = null
  private var destruida = false

  init {
    textura.layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    textura.isOpaque = true
    textura.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
      override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
        superficieVista = Surface(st)
        motor?.fijarVistaPrevia(superficieVista, w, h)
      }
      override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) {
        motor?.fijarVistaPrevia(superficieVista, w, h)
      }
      override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
        // El motor espera a que el hilo GL suelte la superficie antes de que la liberemos.
        motor?.fijarVistaPrevia(null, 0, 0)
        superficieVista?.release()
        superficieVista = null
        return true
      }
      override fun onSurfaceTextureUpdated(st: SurfaceTexture) {}
    }
    addView(textura)
  }

  // ---------------------------------------------------------------- props

  fun fijarActiva(v: Boolean) {
    if (v == activa) return
    activa = v
    if (v) arrancar() else detener()
  }

  fun fijarCamara(v: String?) {
    val f = v != "trasera"
    if (f == frontal) return
    frontal = f
    seguimiento.recalibrar()
    camara?.cambiar(frontal)
  }

  fun fijarModo(v: String?) {
    modo = ModoAvatar.deJs(v)
    motor?.fijarModo(modo)
  }

  fun fijarAvatar(v: Map<String, Any?>?) {
    avatarJs = v
    recargarAvatar()
  }

  fun fijarImagenAvatar(v: String?) {
    imagenAvatar = v
    recargarAvatar()
  }

  fun fijarIntensidad(v: Double?) {
    intensidad = (v ?: 1.1).toFloat().coerceIn(0.5f, 1.8f)
    motor?.fijarAjustes(intensidad, escala)
  }

  fun fijarEscala(v: Double?) {
    escala = (v ?: 1.0).toFloat().coerceIn(0.8f, 1.5f)
    motor?.fijarAjustes(intensidad, escala)
  }

  fun fijarFiltro(v: String?) {
    filtro = v
    motor?.fijarFiltro(v)
  }

  fun fijarRetoque(v: Double?) {
    retoque = (v ?: 0.0).toFloat().let { if (it.isFinite()) it.coerceIn(0f, 1f) else 0f }
    motor?.fijarRetoque(retoque)
  }

  fun fijarPiezas(v: List<*>?) {
    piezasJs = v
    recargarPiezas()
  }

  // ---------------------------------------------------------------- ciclo de vida

  private fun asegurarMotor(): MotorGL {
    motor?.let { return it }
    val m = MotorGL()
    m.alFallar = { e -> emitirError(e) }
    m.fijarModo(modo)
    m.fijarAjustes(intensidad, escala)
    m.fijarFiltro(filtro)
    m.fijarRetoque(retoque)
    superficieVista?.let { m.fijarVistaPrevia(it, textura.width, textura.height) }
    motor = m
    return m
  }

  private fun arrancar() {
    if (destruida) return
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      emitirError(ErrorAvatar(CodigoError.SIN_PERMISO_CAMARA))
      return
    }
    val m = asegurarMotor()
    recargarAvatar()
    recargarPiezas()
    vigilarCalor()
    // El detector carga el modelo (decenas o cientos de ms): fuera del hilo principal.
    fondo.execute {
      val d = detector ?: try {
        DetectorMediaPipe(context).also { nuevo ->
          nuevo.alResultado = { r -> alResultado(r) }
          detector = nuevo
        }
      } catch (e: ErrorAvatar) {
        emitirError(e); null
      } catch (e: Throwable) {
        emitirError(ErrorAvatar(CodigoError.DETECTOR_NO_DISPONIBLE, e.message, e)); null
      }
      principal.post {
        if (!activa || destruida) return@post
        val c = camara ?: CamaraCameraX(context).also { camara = it }
        // Sin detector se ve la cámara sin filtro (el analizador solo cierra las imágenes). Con calor (B-6) la
        // detección se suspende: las imágenes se cierran sin analizar y el avatar se queda en su última postura.
        val analizador = if (d == null) AnalizadorDeFotogramas { it.close() }
        else AnalizadorDeFotogramas { img -> if (deteccionSuspendida) img.close() else d.analizar(img) }
        c.iniciar(frontal, m, analizador) { e -> emitirError(e) }
        programarEstado()
      }
    }
  }

  private fun detener() {
    if (grabador != null) pararGrabacionInterna()
    dejarDeVigilarCalor()
    camara?.parar()
    principal.removeCallbacks(tickEstado)
  }

  /** Lo llama el módulo (OnViewDestroys). */
  fun destruir() {
    if (destruida) return
    destruida = true
    activa = false
    detener()
    camara = null
    val d = detector
    detector = null
    val m = motor
    motor = null
    fondo.execute {
      try { d?.cerrar() } catch (_: Throwable) {}
      try { m?.liberar() } catch (_: Throwable) {}
    }
    fondo.shutdown()
  }

  // ---------------------------------------------------------------- detección → seguimiento → motor

  private fun alResultado(r: ResultadoDeCara) {
    val e = seguimiento.procesar(r)
    msDeteccion = r.msDeteccion
    motor?.actualizarCara(e)
    val nueva = when {
      e.sinCara > 8 || e.puntos == null -> "sin-cara"
      e.neutros == null -> "calibrando"
      else -> "detectada"
    }
    if (nueva != caraJs) {
      caraJs = nueva
      principal.post { emitirEstado() }
    }
  }

  // ---------------------------------------------------------------- avatar

  private fun recargarAvatar() {
    val m = motor ?: return
    val js = avatarJs
    val uri = imagenAvatar
    val version = ++versionAvatar
    if (js == null || uri.isNullOrEmpty()) {
      m.cargarAvatar(null, null)
      return
    }
    fondo.execute {
      try {
        val avatar = LectorDeAvatar.leer(js)
        val bmp = CargadorDeImagen.cargar(context, uri)
        principal.post {
          if (version == versionAvatar && !destruida) {
            seguimiento.recalibrar() // T0 se recalcula con el avatar nuevo
            motor?.cargarAvatar(avatar, bmp)
          }
        }
      } catch (e: ErrorAvatar) {
        emitirError(e)
        principal.post { if (version == versionAvatar) motor?.cargarAvatar(null, null) }
      } catch (e: Throwable) {
        emitirError(ErrorAvatar(CodigoError.AVATAR_INVALIDO, e.message, e))
        principal.post { if (version == versionAvatar) motor?.cargarAvatar(null, null) }
      }
    }
  }

  // ---------------------------------------------------------------- piezas (efectos en la cara, stickers, marco)

  /** Lee la lista, decodifica cada imagen fuera del hilo principal (mismo cargador que el avatar, B-7) y se la da al motor. */
  private fun recargarPiezas() {
    val m = motor ?: return
    val piezas = LectorDePiezas.leer(piezasJs)
    val version = ++versionPiezas
    if (piezas.isEmpty()) { m.cargarPiezas(emptyList()); return }
    fondo.execute {
      val cargadas = ArrayList<Pair<PiezaNativa, android.graphics.Bitmap>>()
      for (p in piezas) {
        try {
          cargadas.add(p to CargadorDeImagen.cargar(context, p.imagen, LADO_MAX_PIEZA))
        } catch (e: Throwable) {
          // Una pieza que no carga no tumba las demás ni la cámara: se avisa y se sigue.
          Log.w(TAG, "piece not loaded (${p.id}): ${e.javaClass.simpleName}")
          emitirError(ErrorAvatar(CodigoError.PIEZA_INVALIDA, p.id, e))
        }
      }
      principal.post {
        if (version == versionPiezas && !destruida) motor?.cargarPiezas(cargadas)
        cargadas.forEach { it.second.recycle() }
      }
    }
  }

  // ---------------------------------------------------------------- B-6: calor

  private fun vigilarCalor() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || escuchaTermica != null) return
    val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
    val l = PowerManager.OnThermalStatusChangedListener { estado -> aplicarCalor(estado) }
    try {
      pm.addThermalStatusListener(ContextCompat.getMainExecutor(context), l)
      escuchaTermica = l
      aplicarCalor(pm.currentThermalStatus)
    } catch (e: Throwable) {
      Log.w(TAG, "thermal listener unavailable: ${e.javaClass.simpleName}")
    }
  }

  private fun dejarDeVigilarCalor() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val l = escuchaTermica as? PowerManager.OnThermalStatusChangedListener ?: return
    escuchaTermica = null
    try { (context.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.removeThermalStatusListener(l) } catch (_: Throwable) {}
  }

  private fun aplicarCalor(estadoTermico: Int) {
    val p = PoliticaTermica.de(estadoTermico)
    deteccionSuspendida = !p.detectar
    motor?.fijarPoliticaTermica(p)
    if (p.caliente != calor) {
      calor = p.caliente
      Log.i(TAG, "thermal status $estadoTermico: hot=${p.caliente}")
      emitirEstado()
    }
  }

  // ---------------------------------------------------------------- grabación

  fun grabar(opciones: Map<String, Any?>?, promesa: Promise) {
    principal.post {
      val m = motor
      if (m == null || !activa) {
        promesa.reject(CodigoError.GRABACION_FALLIDA.js, "camera not active", null); return@post
      }
      if (grabador != null) {
        promesa.reject(CodigoError.YA_GRABANDO.js, "already recording", null); return@post
      }
      val maxSeg = ((opciones?.get("maxSegundos") as? Number)?.toInt() ?: MAX_SEGUNDOS_WEEL).coerceIn(1, MAX_SEGUNDOS_WEEL)
      val espejar = (opciones?.get("espejarGrabacion") as? Boolean) ?: true
      val carpeta = File(context.cacheDir, "avatar-en-vivo").apply { mkdirs() }
      val archivo = File(carpeta, "weel-${System.currentTimeMillis()}.mp4")
      val g = GrabadorMp4(context)
      try {
        val sup = g.preparar(archivo, ANCHO_SALIDA, ALTO_SALIDA, maxSeg)
        g.alTerminar = { resultado -> alTerminarGrabacion(g, resultado) }
        grabador = g
        promesaGrabar = promesa
        m.fijarSalidaDeGrabacion(sup, espejar) { pts -> g.fotogramaPintado(pts) }
        g.iniciar()
        emitirEstado()
      } catch (e: Throwable) {
        grabador = null
        promesaGrabar = null
        fondo.execute { m.fijarSalidaDeGrabacion(null, false, null) }
        try { g.parar() } catch (_: Throwable) {}
        val err = e as? ErrorAvatar ?: ErrorAvatar(CodigoError.GRABACION_FALLIDA, e.message, e)
        promesa.reject(err.codigo.js, err.message, e)
      }
    }
  }

  private fun alTerminarGrabacion(g: GrabadorMp4, resultado: Result<ResultadoDeGrabacionNativo>) {
    // Puede llegar desde el hilo GL (tope) o el del grabador: soltar la superficie fuera de ambos.
    fondo.execute {
      motor?.fijarSalidaDeGrabacion(null, false, null)
      principal.post {
        if (grabador !== g) return@post
        grabador = null
        val p = promesaGrabar
        promesaGrabar = null
        resultado.fold(
          onSuccess = { r ->
            p?.resolve(
              mapOf(
                "uri" to "file://${r.ruta}",
                "duracionMs" to r.duracionMs.toDouble(),
                "ancho" to r.ancho,
                "alto" to r.alto,
                "conAudio" to r.conAudio,
                "porTope" to r.porTope,
              )
            )
          },
          onFailure = { e ->
            val err = e as? ErrorAvatar ?: ErrorAvatar(CodigoError.GRABACION_FALLIDA, e.message, e)
            p?.reject(err.codigo.js, err.message, e)
          },
        )
        emitirEstado()
      }
    }
  }

  fun pararGrabacion() {
    principal.post { pararGrabacionInterna() }
  }

  private fun pararGrabacionInterna() {
    try { grabador?.parar() } catch (e: Throwable) { Log.w(TAG, "stop failed: ${e.message}") }
  }

  fun recalibrar() {
    seguimiento.recalibrar()
  }

  // ---------------------------------------------------------------- eventos

  private val tickEstado = object : Runnable {
    override fun run() {
      if (!activa || destruida) return
      emitirEstado()
      principal.postDelayed(this, 1000)
    }
  }

  private fun programarEstado() {
    principal.removeCallbacks(tickEstado)
    principal.post(tickEstado)
  }

  private fun emitirEstado() {
    if (destruida) return
    onEstado(
      mapOf(
        "cara" to caraJs,
        "fps" to (motor?.fps ?: 0f).toDouble(),
        "msDeteccion" to msDeteccion.toDouble(),
        "delegado" to (detector?.delegado ?: "CPU"),
        "grabando" to (grabador != null),
        "segundos" to (grabador?.segundos ?: 0f).toDouble(),
        "calor" to calor,
      )
    )
  }

  private fun emitirError(e: ErrorAvatar) {
    Log.w(TAG, "${e.codigo.js}: ${e.message}")
    principal.post {
      if (!destruida) onError(mapOf("codigo" to e.codigo.js, "detalle" to (e.message ?: "")))
    }
  }

  companion object {
    private const val TAG = "AvatarEnVivo"
    /** Lado mayor de una pieza decodificada: el diseño es de 1024 px (2048 si lleva detalle), los marcos de 1920. */
    private const val LADO_MAX_PIEZA = 2048
  }
}

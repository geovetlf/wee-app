package expo.modules.avatarenvivo

/*
 * Avatar en vivo — segmentación de la persona (MediaPipe Image Segmenter con selfie_multiclass_256x256, Apache 2.0;
 * el modelo se descarga al compilar con su SHA-256, como el de la cara). Revisión experta P0-4/P0-5.
 *
 *  - En vivo (modo VIDEO, síncrono, en el hilo de análisis): el fotograma derecho reducido a [ANCHO_VIVO] de ancho.
 *  - La foto del avatar (modo IMAGE, otra instancia): a su tamaño, en el hilo de preparación de la textura.
 *
 * Privacidad: nada de la imagen se registra ni sale del teléfono; los errores solo registran su mensaje.
 */

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.util.Log
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.framework.image.ByteBufferExtractor
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.imagesegmenter.ImageSegmenter
import com.google.mediapipe.tasks.vision.imagesegmenter.ImageSegmenterResult

class SegmentadorMediaPipe private constructor(private val seg: ImageSegmenter, val delegado: String) {

  private var reducido: Bitmap? = null
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val origenR = Rect()
  private val destinoR = Rect()
  private var ultimoMs = -1L

  /**
   * Fotograma derecho (o el búfer con su afín a derecho, `af` en el orden de Matrix.setValues y el tamaño derecho
   * dw × dh) → bitmap reducido a ANCHO_VIVO, PROPIO del segmentador. Se llama en el hilo de análisis; el reducido se
   * reutiliza, así que solo puede haber una segmentación en vuelo (DetectorMediaPipe lo garantiza).
   */
  fun reducir(fuente: Bitmap, af: FloatArray?, dw: Int, dh: Int): Bitmap {
    val w = ANCHO_VIVO
    val h = Math.max(1, Math.round(dh.toFloat() * w / dw))
    var b = reducido
    if (b == null || b.width != w || b.height != h) { b?.recycle(); b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); reducido = b }
    val c = Canvas(b!!)
    if (af == null) {
      origenR.set(0, 0, fuente.width, fuente.height); destinoR.set(0, 0, w, h)
      c.drawBitmap(fuente, origenR, destinoR, paint)
    } else {
      val m = android.graphics.Matrix()
      m.setValues(floatArrayOf(af[0], af[1], af[2], af[3], af[4], af[5], 0f, 0f, 1f))
      m.postScale(w.toFloat() / dw, h.toFloat() / dh)
      c.drawBitmap(fuente, m, paint)
    }
    return b
  }

  /** Bitmap reducido (de [reducir]) → categorías. Síncrono, en el hilo de la segmentación. null si falla. */
  fun segmentarVivo(b: Bitmap, tiempoNs: Long, rotacion: Int): SegmentacionDePersona? {
    val t0 = System.nanoTime()
    try {
      return segmentarVivo0(b, tiempoNs, rotacion)
    } finally {
      // presupuesto (revisión 3b1d13e4-5): p95 del tiempo de segmentación cada 60 llamadas, solo números
      tiempos[nTiempos++ % tiempos.size] = (System.nanoTime() - t0) / 1e6f
      if (nTiempos % tiempos.size == 0) {
        val o = tiempos.sorted()
        Log.i(ETIQUETA, "segmentation ms p50=${"%.1f".format(o[o.size / 2])} p95=${"%.1f".format(o[(o.size * 95) / 100])} ($delegado)")
      }
    }
  }

  private var pxMini = IntArray(0)
  private var miniAnt: FloatArray? = null
  private var fondoAnt: BooleanArray? = null
  private val tiempos = FloatArray(60)
  private var nTiempos = 0

  private fun segmentarVivo0(b: Bitmap, tiempoNs: Long, rotacion: Int): SegmentacionDePersona? {
    return try {
      val w = b.width; val h = b.height
      var ms = tiempoNs / 1_000_000L
      if (ms <= ultimoMs) ms = ultimoMs + 1
      ultimoMs = ms
      val r = seg.segmentForVideo(BitmapImageBuilder(b).build(), ms)
      categorias(r, w, h)?.let { cat ->
        if (pxMini.size != w * h) pxMini = IntArray(w * h)
        b.getPixels(pxMini, 0, w, 0, 0, w, h)
        val lum = FloatArray(MascaraDeCabeza.MINI_W * MascaraDeCabeza.MINI_H)
        val fon = BooleanArray(lum.size)
        MascaraDeCabeza.miniatura(pxMini, cat, w, h, lum, fon)
        val err = MascaraDeCabeza.cambioDeFondo(miniAnt, fondoAnt, lum, fon)
        miniAnt = lum; fondoAnt = fon
        SegmentacionDePersona(tiempoNs, w, h, cat, err > MascaraDeCabeza.UMBRAL_MOVIDA, rotacion, lum)
      }
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "segmentation failed: ${t.message}")
      null
    }
  }

  /** Foto entera (modo IMAGE) → categorías a su tamaño. null si falla. */
  fun segmentarFoto(foto: Bitmap): ByteArray? = try {
    categorias(seg.segment(BitmapImageBuilder(foto).build()), foto.width, foto.height)
  } catch (t: Throwable) {
    Log.w(ETIQUETA, "photo segmentation failed: ${t.message}")
    null
  }

  private fun categorias(r: ImageSegmenterResult, w: Int, h: Int): ByteArray? {
    val m = r.categoryMask().orElse(null) ?: return null
    if (m.width != w || m.height != h) return null
    val buf = ByteBufferExtractor.extract(m)
    buf.rewind()
    val out = ByteArray(w * h)
    if (buf.remaining() < out.size) return null
    buf.get(out)
    return out
  }

  fun cerrar() {
    try { seg.close() } catch (_: Throwable) {}
    reducido?.recycle(); reducido = null
  }

  companion object {
    private const val ETIQUETA = "AvatarEnVivo"
    const val MODELO_ASSET = "selfie_multiclass_256x256.tflite"
    /** Ancho de la segmentación en vivo (el modelo trabaja a 256×256; 144×256 conserva el 9:16). */
    const val ANCHO_VIVO = ANCHO_SEGMENTACION

    /** null si el modelo no está o no se puede crear (el motor sigue con la cúpula geométrica). */
    fun crear(context: Context, vivo: Boolean): SegmentadorMediaPipe? {
      val app = context.applicationContext
      for (d in arrayOf(Delegate.GPU, Delegate.CPU)) {
        try {
          val base = BaseOptions.builder().setModelAssetPath(MODELO_ASSET).setDelegate(d).build()
          val op = ImageSegmenter.ImageSegmenterOptions.builder()
            .setBaseOptions(base)
            .setRunningMode(if (vivo) RunningMode.VIDEO else RunningMode.IMAGE)
            .setOutputCategoryMask(true)
            .setOutputConfidenceMasks(false)
            .build()
          return SegmentadorMediaPipe(ImageSegmenter.createFromOptions(app, op), d.name)
        } catch (t: Throwable) {
          Log.w(ETIQUETA, "segmenter ${d.name} not available: ${t.message}")
        }
      }
      return null
    }
  }
}

/**
 * Pose Landmarker (pose_landmarker_lite, Apache 2.0) para la futura capa de cuerpo. Se crea solo cuando hay una
 * [CapaDeCuerpo] (hoy nunca): no gasta batería mientras el cuerpo del avatar no exista.
 */
class PoseMediaPipe private constructor(private val lm: com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker) {
  private var ultimoMs = -1L

  fun detectar(derecho: Bitmap, tiempoNs: Long): PoseDeCuerpo? = try {
    var ms = tiempoNs / 1_000_000L
    if (ms <= ultimoMs) ms = ultimoMs + 1
    ultimoMs = ms
    val r = lm.detectForVideo(BitmapImageBuilder(derecho).build(), ms)
    val l = r.landmarks().firstOrNull()
    if (l == null || l.size < N) null else {
      val p = FloatArray(2 * N); val v = FloatArray(N)
      for (k in 0 until N) {
        p[2 * k] = l[k].x() * derecho.width; p[2 * k + 1] = l[k].y() * derecho.height
        v[k] = l[k].visibility().orElse(0f)
      }
      PoseDeCuerpo(tiempoNs, derecho.width, derecho.height, p, v)
    }
  } catch (t: Throwable) {
    Log.w("AvatarEnVivo", "pose failed: ${t.message}")
    null
  }

  fun cerrar() { try { lm.close() } catch (_: Throwable) {} }

  companion object {
    const val MODELO_ASSET = "pose_landmarker_lite.task"
    const val N = 33

    fun crear(context: Context): PoseMediaPipe? {
      for (d in arrayOf(Delegate.GPU, Delegate.CPU)) {
        try {
          val base = BaseOptions.builder().setModelAssetPath(MODELO_ASSET).setDelegate(d).build()
          val op = com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker.PoseLandmarkerOptions.builder()
            .setBaseOptions(base)
            .setRunningMode(RunningMode.VIDEO)
            .setNumPoses(1)
            .build()
          return PoseMediaPipe(com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker.createFromOptions(context.applicationContext, op))
        } catch (t: Throwable) {
          Log.w("AvatarEnVivo", "pose ${d.name} not available: ${t.message}")
        }
      }
      return null
    }
  }
}

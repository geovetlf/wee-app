package expo.modules.avatarenvivo

/*
 * Avatar en vivo — Pieza 2 · Detección sobre la IMAGEN del avatar (PLANO § 5.2).
 * Port de prepararAvatar() de app.js + muestrearPiel/muestrearPestana de capas.js.
 * Se usa una vez, al crear el Perfil Weë: el landmarker se crea y se cierra dentro de la llamada.
 *
 * Sobre los Bitmap premultiplicados: Bitmap.getPixel/getPixels devuelven el color SIN premultiplicar
 * (igual que getImageData en la web), así que el muestreo coincide con la PoC sin tocar nada.
 * El gris #9a9a9a solo se usa para detectar; el muestreo se hace sobre la imagen reducida sin él.
 */

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker

object DeteccionDeImagen {
  private const val MAX_LADO = 768
  private const val N_CARA = 468
  private val PUNTOS_PIEL = intArrayOf(27, 257, 223, 443, 50, 280, 101, 330)
  private val PUNTOS_PESTANA = intArrayOf(159, 160, 158, 386, 385, 387)

  fun detectar(context: Context, original: Bitmap, delegado: String = "GPU"): DeteccionNativa {
    val app = context.applicationContext

    // Reducción a 768 px de lado mayor (como prepararAvatar), siempre en ARGB_8888.
    val w0 = original.width
    val h0 = original.height
    if (w0 <= 0 || h0 <= 0) throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "Empty image")
    val f = Math.min(1.0, MAX_LADO.toDouble() / Math.max(w0, h0))
    val ancho = Math.max(1, Math.round(w0 * f).toInt())
    val alto = Math.max(1, Math.round(h0 * f).toInt())
    val reducida: Bitmap = Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888)
    var gris: Bitmap? = null
    try {
      // drawBitmap con escala y filtro: equivale al drawImage suavizado del lienzo web.
      val lienzo = Canvas(reducida)
      val paint = android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG)
      lienzo.drawBitmap(
        original,
        android.graphics.Rect(0, 0, w0, h0),
        android.graphics.Rect(0, 0, ancho, alto),
        paint,
      )

      // Píxeles sin premultiplicar (ARGB), una sola lectura para transparencia, piel y pestaña.
      val px = IntArray(ancho * alto)
      reducida.getPixels(px, 0, ancho, 0, 0, ancho, alto)
      val transparente = tieneTransparencia(px)

      // Para detectar, sobre gris #9a9a9a (las zonas transparentes saldrían negras).
      gris = Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888)
      val cg = Canvas(gris)
      cg.drawColor(0xFF9A9A9A.toInt())
      cg.drawBitmap(reducida, 0f, 0f, null)

      val cara = detectarPuntos(app, gris, ancho, alto, delegado)
        ?: return DeteccionNativa(ancho, alto, null, null, null, transparente)
      val puntos = cara.puntos

      return DeteccionNativa(
        ancho = ancho,
        alto = alto,
        puntos = puntos,
        piel = muestrearPiel(px, ancho, alto, puntos),
        pestana = muestrearPestana(px, ancho, alto, puntos),
        transparente = transparente,
        profundidad = cara.profundidad,
      )
    } finally {
      gris?.recycle()
      reducida.recycle()
    }
  }

  /** Landmarker IMAGE: el delegado pedido y, si falla, CPU. null = no hay cara. */
  /** Puntos (px) y profundidad (z × ancho, px) de los 468 puntos de la cara. */
  private class Cara(val puntos: FloatArray, val profundidad: FloatArray)

  private fun detectarPuntos(app: Context, imagen: Bitmap, ancho: Int, alto: Int, delegado: String): Cara? {
    try {
      return ejecutar(app, imagen, ancho, alto, if (delegado.equals("CPU", true)) Delegate.CPU else Delegate.GPU)
    } catch (e: Throwable) {
      if (delegado.equals("CPU", true)) {
        throw ErrorAvatar(CodigoError.DETECTOR_NO_DISPONIBLE, "Image face detection failed: ${e.message}", e)
      }
    }
    try {
      return ejecutar(app, imagen, ancho, alto, Delegate.CPU)
    } catch (e: Throwable) {
      throw ErrorAvatar(CodigoError.DETECTOR_NO_DISPONIBLE, "Image face detection failed: ${e.message}", e)
    }
  }

  private fun ejecutar(app: Context, imagen: Bitmap, ancho: Int, alto: Int, delegate: Delegate): Cara? {
    val base = BaseOptions.builder().setModelAssetPath("face_landmarker.task").setDelegate(delegate).build()
    val opciones = FaceLandmarker.FaceLandmarkerOptions.builder()
      .setBaseOptions(base)
      .setRunningMode(RunningMode.IMAGE)
      .setNumFaces(1)
      .setOutputFaceBlendshapes(false)
      .setOutputFacialTransformationMatrixes(false)
      .setMinFaceDetectionConfidence(0.4f)
      .setMinFacePresenceConfidence(0.4f)
      .setMinTrackingConfidence(0.4f)
      .build()
    val lm = FaceLandmarker.createFromOptions(app, opciones)
    try {
      val r = lm.detect(BitmapImageBuilder(imagen).build())
      val caras = r.faceLandmarks()
      if (caras.isEmpty() || caras[0].size < N_CARA) return null
      val l = caras[0]
      val p = FloatArray(N_CARA * 2)
      val pz = FloatArray(N_CARA)
      for (k in 0 until N_CARA) {
        p[2 * k] = l[k].x() * ancho
        p[2 * k + 1] = l[k].y() * alto
        pz[k] = l[k].z() * ancho // v2: z × ancho de la imagen reducida
      }
      return Cara(p, pz)
    } finally {
      lm.close()
    }
  }

  /** tieneTransparencia de app.js: alfa < 250 muestreando un píxel de cada 97. */
  private fun tieneTransparencia(px: IntArray): Boolean {
    var i = 0
    while (i < px.size) {
      if ((px[i] ushr 24) < 250) return true
      i += 97
    }
    return false
  }

  /** Math.round de JS (los .5 suben). */
  private fun redondear(v: Float): Int = Math.floor(v + 0.5).toInt()

  /** muestrearPiel de capas.js: media en un cuadrado de 2·radio alrededor de cada punto, ignorando alfa < 200. */
  private fun muestrearPiel(px: IntArray, w: Int, h: Int, puntos: FloatArray): IntArray {
    val radio = 4
    var r = 0.0; var g = 0.0; var b = 0.0; var n = 0
    for (k in PUNTOS_PIEL) {
      val x = redondear(puntos[2 * k])
      val y = redondear(puntos[2 * k + 1])
      val x0 = Math.max(0, x - radio)
      val y0 = Math.max(0, y - radio)
      val x1 = Math.min(w, x0 + radio * 2) // fuera de la imagen no hay píxeles (alfa 0 en la web)
      val y1 = Math.min(h, y0 + radio * 2)
      for (yy in y0 until y1) for (xx in x0 until x1) {
        val c = px[yy * w + xx]
        if ((c ushr 24) < 200) continue
        r += (c shr 16) and 0xFF; g += (c shr 8) and 0xFF; b += c and 0xFF; n++
      }
    }
    if (n == 0) return intArrayOf(214, 170, 140)
    // `| 0` de la PoC = truncar.
    return intArrayOf((r / n).toInt(), (g / n).toInt(), (b / n).toInt())
  }

  /** muestrearPestana de capas.js: el píxel más oscuro (luminancia 0,3R+0,59G+0,11B, alfa > 200) junto a los puntos. */
  private fun muestrearPestana(px: IntArray, w: Int, h: Int, puntos: FloatArray): IntArray {
    var mejor = intArrayOf(40, 28, 24)
    var lum = 1e9
    for (k in PUNTOS_PESTANA) {
      val x = redondear(puntos[2 * k])
      val y = redondear(puntos[2 * k + 1])
      val x0 = Math.max(0, x - 2)
      val y0 = Math.max(0, y - 3)
      val x1 = Math.min(w, x0 + 5)
      val y1 = Math.min(h, y0 + 6)
      for (yy in y0 until y1) for (xx in x0 until x1) {
        val c = px[yy * w + xx]
        val rr = (c shr 16) and 0xFF; val gg = (c shr 8) and 0xFF; val bb = c and 0xFF
        val l = rr * 0.3 + gg * 0.59 + bb * 0.11
        if ((c ushr 24) > 200 && l < lum) { lum = l; mejor = intArrayOf(rr, gg, bb) }
      }
    }
    return mejor
  }
}

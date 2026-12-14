package expo.modules.avatarenvivo

/*
 * Carga la imagen del AVATAR (nunca la cara de la persona) desde file://, content://, una ruta o https:// (el Storage
 * de Weë). Se reduce al decodificar para no gastar memoria: el avatar se pinta como mucho a pantalla completa.
 * Pieza 0 (coordinador).
 */

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

object CargadorDeImagen {
  /** Lado mayor máximo del bitmap decodificado. */
  private const val LADO_MAX = 1536
  private const val BYTES_MAX = 20 * 1024 * 1024

  fun cargar(context: Context, uri: String): Bitmap {
    val bytes = leerBytes(context, uri)
    val limites = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, limites)
    if (limites.outWidth <= 0 || limites.outHeight <= 0) throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "image not decodable")
    var muestra = 1
    // Auditoría ronda 2: el bucle anterior paraba con el lado mayor entre 1536 y 3071 px (una foto de 12 MP quedaba en
    // ~3000 px, ~27 MB en ARGB, el doble al enderezarla). Ahora sube hasta que el lado mayor cabe en LADO_MAX.
    while (maxOf(limites.outWidth, limites.outHeight) / muestra > LADO_MAX) muestra *= 2
    val opciones = BitmapFactory.Options().apply {
      inSampleSize = muestra
      inPreferredConfig = Bitmap.Config.ARGB_8888
      inMutable = false
    }
    val bmp = BitmapFactory.decodeStream(ByteArrayInputStream(bytes), null, opciones)
      ?: throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "image not decodable")
    return enderezar(bmp, bytes)
  }

  /** Las fotos de la galería suelen venir giradas por EXIF: sin esto, un selfie en vertical no tiene cara detectable. */
  private fun enderezar(bmp: Bitmap, bytes: ByteArray): Bitmap {
    val orientacion = try {
      ExifInterface(ByteArrayInputStream(bytes)).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
    } catch (_: Throwable) {
      ExifInterface.ORIENTATION_NORMAL
    }
    val m = Matrix()
    when (orientacion) {
      ExifInterface.ORIENTATION_ROTATE_90 -> m.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180 -> m.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270 -> m.postRotate(270f)
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> m.postScale(-1f, 1f)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> m.postScale(1f, -1f)
      ExifInterface.ORIENTATION_TRANSPOSE -> { m.postRotate(90f); m.postScale(-1f, 1f) }
      ExifInterface.ORIENTATION_TRANSVERSE -> { m.postRotate(270f); m.postScale(-1f, 1f) }
      else -> return bmp
    }
    val girado = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
    if (girado !== bmp) bmp.recycle()
    return girado
  }

  private fun leerBytes(context: Context, uri: String): ByteArray {
    val u = Uri.parse(uri)
    return when (u.scheme?.lowercase()) {
      "https" -> desdeRed(uri)
      "content", "file", "android.resource" -> context.contentResolver.openInputStream(u)?.use { leerAcotado(it) }
        ?: throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "cannot open uri")
      null, "" -> java.io.File(uri).inputStream().use { leerAcotado(it) }
      else -> throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "unsupported uri scheme")
    }
  }

  private fun desdeRed(url: String): ByteArray {
    val c = URL(url).openConnection() as HttpURLConnection
    try {
      c.connectTimeout = 15_000
      c.readTimeout = 20_000
      c.instanceFollowRedirects = true
      if (c.responseCode !in 200..299) throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "http ${c.responseCode}")
      return c.inputStream.use { leerAcotado(it) }
    } finally {
      c.disconnect()
    }
  }

  private fun leerAcotado(i: InputStream): ByteArray {
    val salida = java.io.ByteArrayOutputStream()
    val b = ByteArray(64 * 1024)
    var total = 0
    while (true) {
      val n = i.read(b)
      if (n < 0) break
      total += n
      if (total > BYTES_MAX) throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "image too large")
      salida.write(b, 0, n)
    }
    return salida.toByteArray()
  }
}

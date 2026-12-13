package expo.modules.avatarenvivo

/*
 * Carga la imagen del AVATAR (nunca la cara de la persona) y las PIEZAS de la cámara (efectos, stickers, marcos) desde
 * file://, content://, una ruta o https:// (solo el Storage/R2 de Weë: HostsDeWee, auditoría B-7). Se reduce al decodificar para no gastar memoria: el avatar se pinta como mucho a pantalla completa.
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

  fun cargar(context: Context, uri: String, ladoMax: Int = LADO_MAX): Bitmap {
    val bytes = leerBytes(context, uri)
    val limites = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, limites)
    if (limites.outWidth <= 0 || limites.outHeight <= 0) throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "image not decodable")
    var muestra = 1
    // Auditoría ronda 2: el bucle anterior paraba con el lado mayor entre 1536 y 3071 px (una foto de 12 MP quedaba en
    // ~3000 px, ~27 MB en ARGB, el doble al enderezarla). Ahora sube hasta que el lado mayor cabe en LADO_MAX.
    while (maxOf(limites.outWidth, limites.outHeight) / muestra > ladoMax) muestra *= 2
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
      // Imagen empaquetada en la app (require() de RN en un build release: nombre de recurso, p. ej. las piezas de
      // assets/filtros-weel). Solo nombres de recurso, nunca rutas.
      null, "" -> if (RECURSO.matches(uri)) desdeRecurso(context, uri)
        else java.io.File(uri).inputStream().use { leerAcotado(it) }
      else -> throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "unsupported uri scheme")
    }
  }

  /**
   * B-7 (auditoría correctiva, ronda 2): solo el Storage/R2 de Weë (HostsDeWee), y las redirecciones se siguen A MANO,
   * cada salto comprobado con la misma guarda: una redirección a otro host se rechaza.
   */
  private fun desdeRed(inicial: String): ByteArray {
    if (!HostsDeWee.permitida(inicial)) throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "host not allowed")
    var url = inicial
    for (salto in 0..HostsDeWee.MAX_REDIRECCIONES) {
      val c = URL(url).openConnection() as HttpURLConnection
      try {
        c.connectTimeout = 15_000
        c.readTimeout = 20_000
        c.instanceFollowRedirects = false
        val codigo = c.responseCode
        if (codigo in 300..399) {
          url = HostsDeWee.siguiente(url, c.getHeaderField("Location"))
            ?: throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "redirect not allowed")
          continue
        }
        if (codigo !in 200..299) throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "http $codigo")
        return c.inputStream.use { leerAcotado(it) }
      } finally {
        c.disconnect()
      }
    }
    throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "too many redirects")
  }

  private val RECURSO = Regex("^[a-z][a-z0-9_]{0,199}$")

  private fun desdeRecurso(context: Context, nombre: String): ByteArray {
    val res = context.resources
    @Suppress("DiscouragedApi")
    val id = res.getIdentifier(nombre, "drawable", context.packageName).takeIf { it != 0 }
      ?: res.getIdentifier(nombre, "raw", context.packageName).takeIf { it != 0 }
      ?: throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, "resource not found")
    return res.openRawResource(id).use { leerAcotado(it) }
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

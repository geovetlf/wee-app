package expo.modules.avatarenvivo

import java.net.URI

/*
 * Dos guardas del auditor (auditoría correctiva, ronda 2), en Kotlin puro para probarlas en la JVM (VigilanciasTest).
 */

/**
 * B-6 · CALOR. Cámara a 30 fps + MediaPipe + GL + H.264 calientan el teléfono. Con THERMAL_STATUS_SEVERE o peor
 * (PowerManager) se pinta a 15 fps y se suspende la detección de la cara (el avatar se queda quieto y el retoque se
 * apaga) hasta que el teléfono se enfríe. Los valores son los de PowerManager.THERMAL_STATUS_*.
 */
object PoliticaTermica {
  const val NINGUNO = 0
  const val LEVE = 1
  const val MODERADO = 2
  const val SEVERO = 3
  const val FPS_CON_CALOR = 15

  class Politica(val fpsMaximo: Int, val detectar: Boolean, val caliente: Boolean)

  fun de(estado: Int): Politica =
    if (estado >= SEVERO) Politica(FPS_CON_CALOR, detectar = false, caliente = true)
    else Politica(FPS_SALIDA, detectar = true, caliente = false)

  /** ¿Toca pintar este fotograma? Con tope de fps, se salta lo que llega antes de tiempo (con un 10 % de holgura). */
  fun tocaPintar(ahoraNs: Long, ultimoNs: Long, fpsMaximo: Int): Boolean {
    if (fpsMaximo >= FPS_SALIDA || ultimoNs == 0L) return true
    return ahoraNs - ultimoNs >= (900_000_000L / fpsMaximo)
  }
}

/**
 * B-7 · De dónde se pueden descargar imágenes (avatar y piezas): SOLO del Storage de Weë (Firebase Storage del proyecto
 * get-wee) o de su R2, por https, sin usuario en la URL y sin puertos raros. Las redirecciones se siguen a mano y solo
 * hacia direcciones que también pasen esta guarda.
 */
object HostsDeWee {
  /** Cubos de Firebase Storage de Weë (todo corre en get-wee). */
  val CUBOS = setOf("get-wee.firebasestorage.app", "get-wee.appspot.com")

  /**
   * Hosts S3 de R2 de Weë (`<ACCOUNT_ID>.r2.cloudflarestorage.com`). VACÍO a propósito: la cuenta de R2 no está en el
   * repositorio y no se adivina. Mientras esté vacío, nada de R2 pasa. Se rellena con el host exacto, nunca con un comodín.
   */
  val HOSTS_R2: Set<String> = emptySet()

  const val MAX_REDIRECCIONES = 3

  fun permitida(url: String): Boolean {
    val u = try { URI(url) } catch (_: Throwable) { return false }
    if (!"https".equals(u.scheme, ignoreCase = true)) return false
    if (u.rawUserInfo != null) return false
    if (u.port != -1 && u.port != 443) return false
    val host = u.host?.lowercase() ?: return false
    val ruta = u.rawPath ?: return false
    if (ruta.contains("/../") || ruta.endsWith("/..")) return false
    return when (host) {
      "firebasestorage.googleapis.com" -> CUBOS.any { ruta.startsWith("/v0/b/$it/o/") }
      "storage.googleapis.com" -> CUBOS.any { ruta.startsWith("/$it/") }
      else -> host in HOSTS_R2
    }
  }

  /** La URL a la que lleva una redirección, o null si no se puede seguir (sin Location o fuera de Weë). */
  fun siguiente(actual: String, location: String?): String? {
    if (location.isNullOrBlank()) return null
    val destino = try { URI(actual).resolve(location.trim()).toString() } catch (_: Throwable) { return null }
    return if (permitida(destino)) destino else null
  }
}

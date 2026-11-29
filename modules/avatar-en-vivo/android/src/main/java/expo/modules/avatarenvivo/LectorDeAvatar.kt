package expo.modules.avatarenvivo

import kotlin.math.roundToInt

/*
 * Avatar en vivo — lector y validador del formato «avatar preparado» v1 (PLANO.md § 3, AvatarPreparado en TS).
 * El Map llega de Expo: números como Double (o Int), listas como List<*>. Si no valida lanza
 * ErrorAvatar(AVATAR_INVALIDO) con un motivo técnico en inglés que NUNCA incluye valores del avatar.
 */
object LectorDeAvatar {
  private const val VERSION = 1
  private const val MAX_VERTICES = 65535

  fun leer(m: Map<String, Any?>): AvatarPreparadoNativo {
    val version = entero(m, "version")
    if (version != VERSION) invalido("unsupported version")
    val ancho = entero(m, "ancho")
    val alto = entero(m, "alto")
    if (ancho <= 0 || alto <= 0) invalido("invalid image size")
    return when (m["tipo"]) {
      "simple" -> leerSimple(m, ancho, alto)
      "malla" -> leerMalla(m, ancho, alto)
      else -> invalido("unknown avatar type")
    }
  }

  private fun leerSimple(m: Map<String, Any?>, ancho: Int, alto: Int): AvatarPreparadoNativo {
    val bocaY = numero(m, "bocaY").toFloat()
    if (bocaY < 0f || bocaY > 1f) invalido("bocaY out of range")
    val recorte = m["recorteOvalo"] as? Boolean ?: invalido("recorteOvalo is not a boolean")
    return AvatarPreparadoNativo.Simple(ancho, alto, bocaY, recorte)
  }

  private fun leerMalla(m: Map<String, Any?>, ancho: Int, alto: Int): AvatarPreparadoNativo {
    val vertices = floats(m, "vertices")
    val uv = floats(m, "uv")
    if (vertices.isEmpty() || vertices.size % 2 != 0) invalido("vertices length is not a positive even number")
    val v = vertices.size / 2
    if (v < Geometria.V_MALLA) invalido("too few vertices")
    if (v > MAX_VERTICES) invalido("too many vertices")
    if (uv.size != vertices.size) invalido("uv length does not match vertices")
    val alfaCara = floats(m, "alfaCara")
    val alfaCabeza = floats(m, "alfaCabeza")
    if (alfaCara.size != v || alfaCabeza.size != v) invalido("alpha length does not match vertex count")
    val triCara = indices(m, "triCara", v)
    val triCabeza = indices(m, "triCabeza", v)
    val cDer = entero(m, "cDer")
    val cIzq = entero(m, "cIzq")
    if (cDer < 0 || cDer >= v || cIzq < 0 || cIzq >= v) invalido("eye center index out of range")
    val piel = color(m, "piel")
    val pestana = color(m, "pestana")
    return AvatarPreparadoNativo.Malla(ancho, alto, vertices, uv, triCara, triCabeza, alfaCara, alfaCabeza, cDer, cIzq, piel, pestana)
  }

  // ---------------------------------------------------------------- utilidades

  private fun invalido(motivo: String): Nothing = throw ErrorAvatar(CodigoError.AVATAR_INVALIDO, motivo)

  private fun numero(m: Map<String, Any?>, clave: String): Double {
    val n = (m[clave] as? Number)?.toDouble() ?: invalido("field $clave is missing or not a number")
    if (!n.isFinite()) invalido("field $clave is not finite")
    return n
  }

  private fun entero(m: Map<String, Any?>, clave: String): Int {
    val n = numero(m, clave)
    if (n != Math.rint(n) || n < Int.MIN_VALUE || n > Int.MAX_VALUE) invalido("field $clave is not an integer")
    return n.toInt()
  }

  private fun lista(m: Map<String, Any?>, clave: String): List<*> = when (val x = m[clave]) {
    is List<*> -> x
    is Array<*> -> x.asList()
    is DoubleArray -> x.asList()
    is FloatArray -> x.asList()
    is IntArray -> x.asList()
    else -> invalido("field $clave is not an array")
  }

  private fun floats(m: Map<String, Any?>, clave: String): FloatArray {
    val l = lista(m, clave)
    val r = FloatArray(l.size)
    for (i in l.indices) {
      val f = (l[i] as? Number)?.toFloat() ?: invalido("field $clave has a non-numeric element")
      if (!f.isFinite()) invalido("field $clave has a non-finite element")
      r[i] = f
    }
    return r
  }

  /** Índices de triángulos como ShortArray (sin signo de 16 bits): longitud múltiplo de 3 y cada índice < V. */
  private fun indices(m: Map<String, Any?>, clave: String, v: Int): ShortArray {
    val l = lista(m, clave)
    if (l.size % 3 != 0) invalido("field $clave length is not a multiple of 3")
    val r = ShortArray(l.size)
    for (i in l.indices) {
      val n = (l[i] as? Number)?.toDouble() ?: invalido("field $clave has a non-numeric element")
      if (n != Math.rint(n) || n < 0 || n >= v) invalido("field $clave has an index out of range")
      r[i] = n.toInt().toShort()
    }
    return r
  }

  private fun color(m: Map<String, Any?>, clave: String): IntArray {
    val l = lista(m, clave)
    if (l.size != 3) invalido("field $clave must have 3 components")
    val r = IntArray(3)
    for (i in 0 until 3) {
      val n = (l[i] as? Number)?.toDouble() ?: invalido("field $clave has a non-numeric component")
      if (!n.isFinite() || n < 0.0 || n > 255.0) invalido("field $clave component out of range")
      r[i] = n.roundToInt()
    }
    return r
  }
}

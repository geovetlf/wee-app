package expo.modules.avatarenvivo

/*
 * Composición del modo «Avatar» (decisión del dueño, 2026-12-13): «si estoy en la Torre Eiffel o en Machu Picchu,
 * quiero que aparezca todo igual, solamente cambia mi rostro por el de mi avatar». El cuadro es la cámara real,
 * completa y nítida; encima va SOLO la cabeza de la foto del Perfil Weë (cara y pelo, sin el fondo ni el busto
 * de la foto: Intercambio + TexturaDeCabeza), alineada a los puntos en vivo, con borde suave e igualada en color a la escena. Lo que nunca sale es
 * la cara real: si se pierde la cara, la última postura del avatar la sigue tapando un rato y, pasado ese rato, la
 * grabación va en negro (ver [caraCubierta] y MotorGL.soloNegroEnGrabacion).
 *
 * Kotlin puro (sin Android): probado en ComposicionTest.
 */
object Composicion {

  // La geometría de lo que se pinta (cara + cabeza con forma de cabeza) está en Intercambio; la textura sin el fondo
  // de la foto, en TexturaDeCabeza.

  // ------------------------------------------------------------------ color de la escena

  /** Puntos de piel (frente, entrecejo, nariz, pómulos, mejillas) donde se mide el color de la cara. */
  val PUNTOS_COLOR = intArrayOf(10, 151, 9, 8, 168, 6, 197, 195, 5, 4, 50, 280, 101, 330, 36, 266, 205, 425, 117, 346, 123, 352)

  /**
   * Color medio (r, g, b en 0..1) en [PUNTOS_COLOR] de unos puntos en px, leyendo cada píxel con `argb(x, y)`;
   * null si no cae ninguno dentro de ancho × alto.
   */
  fun colorMedio(puntos: FloatArray, ancho: Int, alto: Int, argb: (Int, Int) -> Int): FloatArray? {
    var r = 0.0; var g = 0.0; var b = 0.0; var n = 0
    for (k in PUNTOS_COLOR) {
      if (2 * k + 1 >= puntos.size) continue
      val x = puntos[2 * k].toInt(); val y = puntos[2 * k + 1].toInt()
      if (x < 0 || y < 0 || x >= ancho || y >= alto) continue
      val c = argb(x, y)
      r += (c shr 16) and 0xff; g += (c shr 8) and 0xff; b += c and 0xff; n++
    }
    if (n == 0) return null
    return floatArrayOf((r / n / 255.0).toFloat(), (g / n / 255.0).toFloat(), (b / n / 255.0).toFloat())
  }

  /** Cuánto se acerca el color de la foto al de la escena (1 = del todo). */
  const val FUERZA_TINTE = 0.7f
  const val TINTE_MIN = 0.75f
  const val TINTE_MAX = 1.3f

  /**
   * Multiplicador por canal para que la cara de la foto tome la luz y el color de la escena (la persona en la calle
   * de noche, con luz cálida, al sol…). Acotado para no teñir de más; sin datos, (1, 1, 1).
   */
  fun tinte(escena: FloatArray?, foto: FloatArray?): FloatArray {
    if (escena == null || foto == null) return floatArrayOf(1f, 1f, 1f)
    return FloatArray(3) { i ->
      val f = foto[i].coerceAtLeast(0.02f)
      val r = (escena[i] / f).coerceIn(TINTE_MIN, TINTE_MAX)
      1f + (r - 1f) * FUERZA_TINTE
    }
  }

  // ------------------------------------------------------------------ cara perdida

  /**
   * Fotogramas seguidos sin cara durante los que la ÚLTIMA postura del avatar sigue pintada encima (la mano que pasa,
   * un giro brusco, un instante fuera de cuadro): la cara real no aparece. Pasado ese margen (~1,5 s a 30 fps) se
   * deja de pintar y la GRABACIÓN va en negro (MotorGL.soloNegroEnGrabacion): mejor un hueco que la cara real.
   */
  const val MARGEN_SIN_CARA = 45

  /** ¿Se sigue pintando el avatar (en la última postura conocida) con `sinCara` fotogramas seguidos sin cara? */
  fun caraCubierta(sinCara: Int): Boolean = sinCara <= MARGEN_SIN_CARA

  /**
   * En la GRABACIÓN el margen es mucho más corto (revisión experta R9, 2026-12-14): un avatar congelado en su sitio no
   * tapa una cabeza que se mueve, así que pasados ~200 ms sin cara el fotograma grabado va en negro. La vista previa
   * (que solo ve la persona) conserva [MARGEN_SIN_CARA].
   */
  const val MARGEN_SIN_CARA_GRABACION = 6

  fun caraCubiertaEnGrabacion(sinCara: Int): Boolean = sinCara <= MARGEN_SIN_CARA_GRABACION

  /**
   * Luz de la piel recoloreada (revisión 25ccf21a-2), gemela en CPU de FRAG_FONDO: caja de 4×4 muestras a ±4 y ±12 px
   * (≈ 32 px, del orden de 0,1–0,2 radios a 720p) y solo un [DETALLE_PIEL] del píxel. Un tatuaje o una marca pierden
   * su forma; la luz grande (sombras, mejillas de luz) se conserva. `lum(dx, dy)` = luminancia a ese desplazamiento.
   */
  fun luzDePiel(lum: (Float, Float) -> Float, piel: (Float, Float) -> Float = { _, _ -> 1f }, media: Float = 0.5f): Float {
    // ponderada por la máscara de piel (revisión b1e69b3e): lo que no es piel no entra en la media (sin halos)
    var s = 0f; var w = 0f
    for (oy in OFFS_PIEL) for (ox in OFFS_PIEL) { val k = piel(ox, oy); s += k * lum(ox, oy); w += k }
    // zona de piel pequeña (dedo, lóbulo; revisión 16e17268): la luz media de la piel real con un 30 % del píxel
    if (w <= UMBRAL_PIEL) return media * 0.7f + lum(0f, 0f) * 0.3f
    return s / w * (1f - DETALLE_PIEL) + lum(0f, 0f) * DETALLE_PIEL
  }

  val OFFS_PIEL = floatArrayOf(-12f, -4f, 4f, 12f)
  const val DETALLE_PIEL = 0.1f
  /** Por debajo de ≈ 1,5 muestras de piel la media local no es fiable. */
  const val UMBRAL_PIEL = 1.5f

  /**
   * Gemela en CPU del relleno SIN placa de FRAG_FONDO (prueba real b1e69b3e: nunca un color plano). Para el punto
   * (u, v) del cuadro lógico, el punto del fondo real de donde se toma: en la misma dirección desde el centro de la
   * cabeza, a 1,9 radios como poco (fuera de la cabeza y del pelo). `cabeza` = [cx, cy (uv), radio (en v), lw/lh].
   */
  fun puntoDeRelleno(u: Float, v: Float, cabeza: FloatArray, out: FloatArray) {
    val dx = (u - cabeza[0]) * cabeza[3]; val dy = v - cabeza[1]
    val dl = kotlin.math.max(kotlin.math.hypot(dx, dy), 1e-4f)
    val k = kotlin.math.max(dl, RELLENO_RADIOS * cabeza[2]) / dl
    out[0] = cabeza[0] + dx * k / cabeza[3]; out[1] = cabeza[1] + dy * k
  }

  const val RELLENO_RADIOS = 1.9f
}

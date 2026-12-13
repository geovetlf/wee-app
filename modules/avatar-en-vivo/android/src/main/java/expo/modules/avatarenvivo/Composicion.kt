package expo.modules.avatarenvivo

import expo.modules.avatarenvivo.Geometria.N_CARA
import expo.modules.avatarenvivo.Geometria.N_OVALO

/*
 * Composición del modo «Avatar» (decisión del dueño, 2026-12-13): «si estoy en la Torre Eiffel o en Machu Picchu,
 * quiero que aparezca todo igual, solamente cambia mi rostro por el de mi avatar». El cuadro es la cámara real,
 * completa y nítida; encima va SOLO la cara de la foto del Perfil Weë (con un poco de frente, pelo cercano y
 * mandíbula), alineada a los puntos en vivo, con borde suave e igualada en color a la escena. Lo que nunca sale es
 * la cara real: si se pierde la cara, la última postura del avatar la sigue tapando un rato y, pasado ese rato, la
 * grabación va en negro (ver [caraCubierta] y MotorGL.soloNegroEnGrabacion).
 *
 * Kotlin puro (sin Android): probado en ComposicionTest.
 */
object Composicion {

  /**
   * Anillos que se pintan en «Avatar»: el 0 (1,1 radios) opaco y el 1 (1,45 radios) transparente; entre los dos, el
   * fundido. Los anillos 2 y 3 (hasta 2,4 radios, que arrastraban el FONDO de la foto y dejaban la «nubosidad»
   * alrededor del avatar) ya no se pintan.
   */
  const val ANILLOS_AVATAR = 2

  /** Alfa por vértice en «Avatar»: cara y anillo 0 opacos, anillo 1 transparente (y el resto, que no se pinta, 0). */
  fun alfaAvatar(vertices: Int): FloatArray = FloatArray(vertices) { vv ->
    when {
      vv < N_CARA -> 1f
      vv < N_CARA + N_OVALO -> 1f
      vv < N_CARA + Geometria.N_ANILLOS * N_OVALO -> 0f
      else -> 1f // centros de los ojos
    }
  }

  /** Triángulos de los anillos que se pintan en «Avatar»: los que no tocan los anillos 2 y 3. */
  fun anillosDeAvatar(triangulos: ShortArray, desde: Int): ShortArray {
    val primero = N_CARA + ANILLOS_AVATAR * N_OVALO
    val ultimo = N_CARA + Geometria.N_ANILLOS * N_OVALO
    val fuera = { i: Int -> i in primero until ultimo }
    val out = ArrayList<Short>()
    var t = desde
    while (t + 2 < triangulos.size) {
      val a = triangulos[t].toInt(); val b = triangulos[t + 1].toInt(); val c = triangulos[t + 2].toInt()
      if (!fuera(a) && !fuera(b) && !fuera(c)) { out.add(triangulos[t]); out.add(triangulos[t + 1]); out.add(triangulos[t + 2]) }
      t += 3
    }
    return out.toShortArray()
  }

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
}

package expo.modules.avatarenvivo

/*
 * Avatar en vivo — constantes de geometría de la malla. Port literal de poc/avatar-en-vivo/js/malla.js.
 * Kotlin puro (sin android.*): se puede probar en la JVM.
 *
 * Índices de MediaPipe Face Mesh (478 puntos; aquí solo los 468 de la cara, sin iris).
 * Ojo derecho DE LA PERSONA = a la izquierda de la imagen.
 */
object Geometria {
  /** Puntos de la cara sin los 10 del iris. */
  const val N_CARA = 468

  // sup e inf van de la misma comisura a la otra, para emparejarlos por índice.
  val OJO_DER_SUP = intArrayOf(33, 246, 161, 160, 159, 158, 157, 173, 133)
  val OJO_DER_INF = intArrayOf(33, 7, 163, 144, 145, 153, 154, 155, 133)
  val OJO_IZQ_SUP = intArrayOf(263, 466, 388, 387, 386, 385, 384, 398, 362)
  val OJO_IZQ_INF = intArrayOf(263, 249, 390, 373, 374, 380, 381, 382, 362)

  val LABIO_INT_SUP = intArrayOf(78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308)
  val LABIO_INT_INF = intArrayOf(78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308)
  val LABIO_EXT = intArrayOf(61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 146, 91, 181, 84, 17, 314, 405, 321, 375)

  /** Óvalo de la cara (36 puntos). */
  val OVALO = intArrayOf(
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148,
    176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  )
  val CEJAS = intArrayOf(70, 63, 105, 66, 107, 55, 65, 52, 53, 46, 336, 296, 334, 293, 300, 276, 283, 282, 295, 285)

  /** Puntos que casi no se mueven con los gestos: separan «pose» de «gesto» (18). */
  val RIGIDOS = intArrayOf(33, 133, 362, 263, 168, 6, 197, 195, 10, 151, 9, 109, 338, 234, 454, 127, 356, 8)

  /** Contorno del ojo: párpado superior de comisura a comisura y el inferior (sin comisuras) de vuelta. */
  val CONTORNO_DER: IntArray = OJO_DER_SUP + OJO_DER_INF.copyOfRange(1, OJO_DER_INF.size - 1).reversedArray()
  val CONTORNO_IZQ: IntArray = OJO_IZQ_SUP + OJO_IZQ_INF.copyOfRange(1, OJO_IZQ_INF.size - 1).reversedArray()

  /** Contorno del interior de la boca (20 puntos). */
  val BOCA_INT: IntArray = LABIO_INT_SUP + LABIO_INT_INF.copyOfRange(1, LABIO_INT_INF.size - 1).reversedArray()

  /** Borde inferior de cada ceja (v2: dónde está la piel del párpado de la foto). */
  val CEJA_INF_DER = intArrayOf(46, 53, 52, 65, 55)
  val CEJA_INF_IZQ = intArrayOf(276, 283, 282, 295, 285)

  /** Anillos alrededor del óvalo (múltiplos del radio) para que pelo, orejas y cuello acompañen a la cara. */
  val ANILLOS = floatArrayOf(1.1f, 1.45f, 1.9f, 2.4f)
  val PESO_GESTO_ANILLO = floatArrayOf(0.6f, 0.3f, 0.1f, 0f)

  /** v2: profundidad extra de cada anillo, en radios del óvalo (pelo y cuello quedan DETRÁS de la cara). */
  val PROF_ANILLO = floatArrayOf(0.12f, 0.35f, 0.65f, 1.0f)

  /** v2: el avatar gira como la persona hasta estos ángulos y luego se frena con suavidad (tanh). Radianes. */
  const val LIMITE_GUINADA = 35.0 * kotlin.math.PI / 180.0
  const val LIMITE_CABECEO = 25.0 * kotlin.math.PI / 180.0

  /** v2: más allá de este giro de la persona, el gesto residual se amortigua. Radianes. */
  const val GIRO_AMORTIGUA = 30.0 * kotlin.math.PI / 180.0

  /** v2: banda de piel entre el párpado y la ceja (fracciones de la distancia ojo-ceja). */
  const val PARPADO_BANDA_ALTA = 0.62
  const val PARPADO_BANDA_BAJA = 0.18

  /** Vértices de un avatar «malla»: 468 + 4 anillos × 36 + 2 centros de ojo. */
  const val N_ANILLOS = 4
  const val N_OVALO = 36
  const val V_MALLA = N_CARA + N_ANILLOS * N_OVALO + 2

  /** Puntos donde se muestrea la piel y la pestaña de la imagen del avatar (los usa la detección, no el render). */
  val PUNTOS_PIEL = intArrayOf(27, 257, 223, 443, 50, 280, 101, 330)
  val PUNTOS_PESTANA = intArrayOf(159, 160, 158, 386, 385, 387)

  /** Fotogramas de calibración de la postura neutra (los usa el seguimiento). */
  const val FOTOGRAMAS_CALIBRACION = 15

  /** true en los puntos de los labios (exteriores e interiores): su gesto no se amortigua con la guiñada. */
  val ES_LABIO = BooleanArray(N_CARA).also { a ->
    for (k in LABIO_EXT) a[k] = true
    for (k in LABIO_INT_SUP) a[k] = true
    for (k in LABIO_INT_INF) a[k] = true
  }

  /** Ganancia del gesto por punto: cejas amplificadas (1,5), labios un poco (1,15), el resto 1. */
  val GAN = FloatArray(N_CARA) { 1f }.also { g ->
    for (k in 0 until N_CARA) if (ES_LABIO[k]) g[k] = 1.15f
    // Las cejas se evalúan después: en la PoC, cejas gana si un punto estuviera en ambos conjuntos.
    for (k in CEJAS) g[k] = 1.5f
  }
}

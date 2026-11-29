package expo.modules.avatarenvivo

/*
 * Avatar en vivo — Pieza 2 · Seguimiento. Port EXACTO de detectar() de poc/avatar-en-vivo/js/app.js.
 * Kotlin PURO (sin android.*) para poder probarlo en la JVM. No depende de Geometria.kt.
 *
 * Qué hace con cada ResultadoDeCara:
 *  - sin cara: solo cuenta `sinCara`; U, Nu, blendshapes y guiñada se conservan como en la PoC.
 *  - con cara: suavizado adaptativo de los puntos (U), blendshapes suavizados (s·0,4 + nuevo·0,6),
 *    guiñada, y calibración de la postura neutra (Nu) con la media de `raw` de los 15 primeros fotogramas.
 * v2: además calibra NuZ (media de la z cruda) y, ya calibrado, estima la pose pseudo-3D (estimarPose) con el
 * suavizado 0,4 / 0,6 de app.js. Publica un EstadoDeCara NUEVO e inmutable por resultado (copia los arrays).
 */

private const val N_PUNTOS = 468
private const val FOTOGRAMAS_CALIBRACION_SEG = 15
private const val TOPE_SIN_CARA = 1_000_000
private val SIN_PROFUNDIDAD = FloatArray(N_PUNTOS)

/** Puntos «rígidos» (RIGIDOS de malla.js): miden el movimiento global de la cabeza para el suavizado adaptativo. */
private val RIGIDOS_SEG = intArrayOf(33, 133, 362, 263, 168, 6, 197, 195, 10, 151, 9, 109, 338, 234, 454, 127, 356, 8)

class Seguimiento : SeguimientoDeCara {

  @Volatile private var suavizadoActual: Float = 0.45f
  override var suavizado: Float
    get() = suavizadoActual
    set(v) { suavizadoActual = v }

  @Volatile private var ultimoPublicado: EstadoDeCara? = null
  override val ultimo: EstadoDeCara? get() = ultimoPublicado

  // Estado interno (protegido por @Synchronized en procesar/recalibrar).
  private var u: FloatArray? = null
  private var nu: FloatArray? = null
  private var acumulado: FloatArray? = null
  private var nuZ: FloatArray? = null
  private var acumuladoZ: FloatArray? = null
  private var tienePose = false
  private var poseGuinada = 0.0
  private var poseCabeceo = 0.0
  private val estimador = EstimadorDePose()
  private val poseTmp = DoubleArray(2)
  private var nCal = 0
  private val bs = HashMap<String, Float>()
  private var guinada = 0f
  private var sinCara = 99 // como st.sinCara de la PoC: «no hay cara» hasta el primer resultado con cara
  private var generacion = 0
  private var anchoPrevio = 0
  private var altoPrevio = 0

  @Synchronized
  override fun procesar(r: ResultadoDeCara): EstadoDeCara {
    // Si cambia el tamaño del fotograma, las coordenadas ya no valen: se reinicia el seguimiento.
    if (anchoPrevio != 0 && (r.ancho != anchoPrevio || r.alto != altoPrevio)) {
      u = null
      reiniciarCalibracion()
    }
    anchoPrevio = r.ancho
    altoPrevio = r.alto

    val raw = r.puntos?.takeIf { it.size >= 2 * N_PUNTOS }
    if (raw == null) {
      if (sinCara < TOPE_SIN_CARA) sinCara++
      return publicar(r.ancho, r.alto)
    }
    sinCara = 0

    // Suavizado adaptativo: poco movimiento → mucho suavizado; mucho movimiento → poco.
    val actual = u
    if (actual == null) {
      u = raw.copyOf(N_PUNTOS * 2)
    } else {
      val dx = (raw[2 * 234] - raw[2 * 454]).toDouble()
      val dy = (raw[2 * 234 + 1] - raw[2 * 454 + 1]).toDouble()
      var ancho = Math.hypot(dx, dy)
      if (ancho == 0.0) ancho = 1.0
      var mov = 0.0
      for (k in RIGIDOS_SEG) {
        mov += Math.hypot((raw[2 * k] - actual[2 * k]).toDouble(), (raw[2 * k + 1] - actual[2 * k + 1]).toDouble())
      }
      mov /= RIGIDOS_SEG.size * ancho
      val base = 1.0 - suavizadoActual.toDouble()
      val alfa = Math.min(1.0, base + mov * 12.0)
      for (i in 0 until N_PUNTOS * 2) {
        // Aritmética en Double y guardado en Float, como el Float32Array de JS.
        actual[i] = (actual[i] + (raw[i] - actual[i]) * alfa).toFloat()
      }
    }

    // Blendshapes: s = s·0,4 + nuevo·0,6 (el primero = nuevo).
    for ((nombre, puntuacion) in r.blendshapes) {
      val previo = bs[nombre] ?: puntuacion
      bs[nombre] = previo * 0.4f + puntuacion * 0.6f
    }
    guinada = r.guinada
    val rawZ = r.profundidad?.takeIf { it.size >= N_PUNTOS } ?: SIN_PROFUNDIDAD

    // Calibración de la postura neutra: media de raw (no de U) de los primeros fotogramas con cara.
    if (nu == null) {
      val acc = acumulado ?: FloatArray(N_PUNTOS * 2).also { acumulado = it }
      val accZ = acumuladoZ ?: FloatArray(N_PUNTOS).also { acumuladoZ = it }
      for (i in 0 until N_PUNTOS * 2) acc[i] += raw[i]
      for (k in 0 until N_PUNTOS) accZ[k] += rawZ[k]
      nCal++
      if (nCal >= FOTOGRAMAS_CALIBRACION_SEG) {
        nu = FloatArray(N_PUNTOS * 2) { acc[it] / nCal }
        nuZ = FloatArray(N_PUNTOS) { accZ[it] / nCal }
      }
    } else {
      // Pose pseudo-3D respecto a la neutra (solo con los puntos), suavizada a medias con la anterior.
      estimador.estimar(nu!!, nuZ!!, u!!, tienePose, poseGuinada, poseCabeceo, poseTmp)
      if (tienePose) {
        poseGuinada = poseGuinada * 0.4 + poseTmp[0] * 0.6
        poseCabeceo = poseCabeceo * 0.4 + poseTmp[1] * 0.6
      } else {
        poseGuinada = poseTmp[0]; poseCabeceo = poseTmp[1]; tienePose = true
      }
    }
    return publicar(r.ancho, r.alto)
  }

  @Synchronized
  override fun recalibrar() {
    reiniciarCalibracion()
    // Publica ya el estado nuevo para que el motor vea la generación sin esperar al siguiente resultado.
    if (anchoPrevio != 0) publicar(anchoPrevio, altoPrevio)
  }

  private fun reiniciarCalibracion() {
    nu = null
    nuZ = null
    acumulado = null
    acumuladoZ = null
    tienePose = false
    poseGuinada = 0.0
    poseCabeceo = 0.0
    nCal = 0
    generacion++
  }

  private fun publicar(ancho: Int, alto: Int): EstadoDeCara {
    val e = EstadoDeCara(
      ancho = ancho,
      alto = alto,
      puntos = u?.copyOf(),
      neutros = nu?.copyOf(),
      blendshapes = HashMap(bs),
      guinada = guinada,
      sinCara = sinCara,
      generacion = generacion,
      neutrosZ = nuZ?.copyOf(),
      poseGuinada = poseGuinada.toFloat(),
      poseCabeceo = poseCabeceo.toFloat(),
    )
    ultimoPublicado = e
    return e
  }
}

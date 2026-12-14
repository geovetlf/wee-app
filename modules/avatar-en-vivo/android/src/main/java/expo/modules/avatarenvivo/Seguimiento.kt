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
/** Error medio de los rígidos (en anchos de cara) a partir del cual el fotograma es una oclusión. */
internal const val OCLUSION_RIGIDOS = 0.06
/** Peor punto de la cara (en anchos de cara) a partir del cual el fotograma es una oclusión. */
internal const val OCLUSION_PEOR_PUNTO = 0.6
/** Tras una oclusión: fotogramas de vuelta suave y su paso máximo. */
private const val FOTOGRAMAS_DE_VUELTA = 10
/** Oclusión continua (fotogramas) a partir de la cual se recalibra la neutra. */
internal const val OCLUSION_MAX_SEGUIDOS = 90
private const val ALFA_DE_VUELTA = 0.2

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
  // Oclusión (mano delante, 2026-12-13): búferes y estado.
  private val proyOc = FloatArray(2 * N_PUNTOS)
  private val centroOc = DoubleArray(3)
  private val tOc = DoubleArray(4)
  private val poseOc = DoubleArray(2)
  private var recuperando = 0
  private var color: FloatArray? = null

  /**
   * Parpadeo con subida inmediata (2026-12-13; en el teléfono no se distinguía). Activado en la app; la prueba de
   * paridad con la PoC v2 lo apaga para comparar con su suavizado 0,4/0,6.
   */
  var parpadeoRapido: Boolean = true

  /** ¿El último resultado se descartó por oclusión (puntos incoherentes con la cara de la persona)? */
  @Volatile var ultimoOcluido: Boolean = false
    private set
  /** Fotogramas seguidos descartados por oclusión. */
  @Volatile var ocluidosSeguidos: Int = 0
    private set

  /** Marca de tiempo del último fotograma procesado (la del ImageProxy). */
  private var tiempoUltimo = 0L

  @Synchronized
  override fun procesar(r: ResultadoDeCara): EstadoDeCara {
    tiempoUltimo = r.tiempoNs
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

    // OCLUSIÓN (mano delante de la cara, 2026-12-13): MediaPipe sigue dando 468 puntos, pero basura. Si los puntos
    // no encajan con la cara neutra de la persona (girada a su pose), el fotograma se DESCARTA: el avatar se queda en
    // la última postura buena y, al volver, entra suave. Solo se puede juzgar ya calibrado.
    val nuC = nu; val nuZC = nuZ
    if (nuC != null && nuZC != null && esOclusion(nuC, nuZC, raw)) {
      ultimoOcluido = true
      if (ocluidosSeguidos < TOPE_SIN_CARA) ocluidosSeguidos++
      recuperando = FOTOGRAMAS_DE_VUELTA
      // Válvula: si «todo» es oclusión durante ~3 s, lo más probable es que la neutra ya no valga (otra luz, otra
      // distancia): se recalibra. Mientras calibra no hay avatar y la grabación va en negro (nunca la cara real).
      if (ocluidosSeguidos > OCLUSION_MAX_SEGUIDOS) { ocluidosSeguidos = 0; reiniciarCalibracion() }
      return publicar(r.ancho, r.alto)
    }
    ultimoOcluido = false
    ocluidosSeguidos = 0
    r.colorCara?.let { c ->
      val previo = color
      color = if (previo == null) c.copyOf() else FloatArray(3) { i -> previo[i] * 0.85f + c[i] * 0.15f }
    }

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
      var alfa = Math.min(1.0, base + mov * 12.0)
      // Vuelta suave tras una oclusión: unos fotogramas con el paso acotado.
      if (recuperando > 0) { alfa = Math.min(alfa, ALFA_DE_VUELTA); recuperando-- }
      for (i in 0 until N_PUNTOS * 2) {
        // Aritmética en Double y guardado en Float, como el Float32Array de JS.
        actual[i] = (actual[i] + (raw[i] - actual[i]) * alfa).toFloat()
      }
    }

    // Blendshapes: s = s·0,4 + nuevo·0,6 (el primero = nuevo).
    for ((nombre, puntuacion) in r.blendshapes) {
      val previo = bs[nombre] ?: puntuacion
      val suave = previo * 0.4f + puntuacion * 0.6f
      // Parpadeo: sube de golpe (un parpadeo dura 3–4 fotogramas y el suavizado lo borraba) y baja suave.
      bs[nombre] = if (parpadeoRapido && nombre.startsWith("eyeBlink")) maxOf(suave, puntuacion) else suave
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

  /**
   * true si los puntos crudos NO son una cara coherente con la neutra de la persona: se gira la neutra a la pose que
   * mejor explica estos puntos, se ajusta por similitud con los rígidos y se mide (en anchos de cara) el error medio
   * de los rígidos y el peor punto de toda la cara. Una mano delante rompe las dos cosas; girar o abrir la boca, no.
   */
  internal fun esOclusion(nu: FloatArray, nuZ: FloatArray, raw: FloatArray): Boolean {
    val ancho = Math.hypot((nu[2 * 234] - nu[2 * 454]).toDouble(), (nu[2 * 234 + 1] - nu[2 * 454 + 1]).toDouble())
    if (ancho <= 1.0) return false
    estimador.estimar(nu, nuZ, raw, tienePose, poseGuinada, poseCabeceo, poseOc)
    centroRigidoEn(nu, nuZ, centroOc)
    girar(nu, nuZ, N_PUNTOS, null, centroOc, poseOc[0], poseOc[1], proyOc, null)
    ajustarEn(proyOc, raw, RIGIDOS_SEG, tOc)
    val escala = Math.hypot(tOc[0], tOc[1]).takeIf { it > 1e-6 } ?: return true
    val anchoActual = ancho * escala
    var medio = 0.0
    for (k in RIGIDOS_SEG) medio += dist(k, raw)
    medio /= RIGIDOS_SEG.size * anchoActual
    if (medio > OCLUSION_RIGIDOS) return true
    var peor = 0.0
    for (k in 0 until N_PUNTOS) { val d = dist(k, raw); if (d > peor) peor = d }
    return peor / anchoActual > OCLUSION_PEOR_PUNTO
  }

  private fun dist(k: Int, raw: FloatArray): Double {
    val x = proyOc[2 * k].toDouble(); val y = proyOc[2 * k + 1].toDouble()
    val px = tOc[0] * x - tOc[1] * y + tOc[2]
    val py = tOc[1] * x + tOc[0] * y + tOc[3]
    return Math.hypot(px - raw[2 * k], py - raw[2 * k + 1])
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
      colorCara = color?.copyOf(),
      tiempoNs = tiempoUltimo,
    )
    ultimoPublicado = e
    return e
  }
}

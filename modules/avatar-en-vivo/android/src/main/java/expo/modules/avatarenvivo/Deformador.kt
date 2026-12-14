package expo.modules.avatarenvivo

import expo.modules.avatarenvivo.Geometria.ANILLOS
import expo.modules.avatarenvivo.Geometria.BOCA_INT
import expo.modules.avatarenvivo.Geometria.CONTORNO_DER
import expo.modules.avatarenvivo.Geometria.CONTORNO_IZQ
import expo.modules.avatarenvivo.Geometria.ES_LABIO
import expo.modules.avatarenvivo.Geometria.GAN
import expo.modules.avatarenvivo.Geometria.GIRO_AMORTIGUA
import expo.modules.avatarenvivo.Geometria.LABIO_INT_INF
import expo.modules.avatarenvivo.Geometria.LABIO_INT_SUP
import expo.modules.avatarenvivo.Geometria.LIMITE_CABECEO
import expo.modules.avatarenvivo.Geometria.LIMITE_GUINADA
import expo.modules.avatarenvivo.Geometria.N_CARA
import expo.modules.avatarenvivo.Geometria.N_OVALO
import expo.modules.avatarenvivo.Geometria.OJO_DER_INF
import expo.modules.avatarenvivo.Geometria.OJO_DER_SUP
import expo.modules.avatarenvivo.Geometria.OJO_IZQ_INF
import expo.modules.avatarenvivo.Geometria.OJO_IZQ_SUP
import expo.modules.avatarenvivo.Geometria.OVALO
import expo.modules.avatarenvivo.Geometria.PESO_GESTO_ANILLO
import expo.modules.avatarenvivo.Geometria.RIGIDOS
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.tanh

/*
 * Avatar en vivo — deformación de la malla (v2, realismo sin IA). Port línea a línea de ajustar(),
 * escalarAlrededor(), cierreDeOjo(), centroRigido(), girar(), estimarPose(), limiteSuave() y deformar() de
 * poc/avatar-en-vivo/js/malla.js. Kotlin PURO (sin android.*): probable en la JVM.
 * Todo en píxeles del fotograma derecho SIN espejo; el espejo se aplica solo al pintar.
 * Las cuentas van en Double y lo que la PoC guarda en un Float32Array aquí se guarda en un FloatArray.
 */

/** Similitud 2D (escala + giro + traslación): x' = c·x − s·y + tx ; y' = s·x + c·y + ty. */
data class Similitud(val c: Double, val s: Double, val tx: Double, val ty: Double)

/** Versión sin asignaciones de [ajustar]: escribe c, s, tx, ty en `out` (4 posiciones). */
fun ajustarEn(src: FloatArray, dst: FloatArray, idx: IntArray, out: DoubleArray) {
  var msx = 0.0; var msy = 0.0; var mdx = 0.0; var mdy = 0.0
  val n = idx.size
  for (k in idx) {
    msx += src[2 * k]; msy += src[2 * k + 1]; mdx += dst[2 * k]; mdy += dst[2 * k + 1]
  }
  msx /= n; msy /= n; mdx /= n; mdy /= n
  var a = 0.0; var b = 0.0; var v = 0.0
  for (k in idx) {
    val sx = src[2 * k] - msx; val sy = src[2 * k + 1] - msy
    val dx = dst[2 * k] - mdx; val dy = dst[2 * k + 1] - mdy
    a += sx * dx + sy * dy; b += sx * dy - sy * dx; v += sx * sx + sy * sy
  }
  val c = a / v; val s = b / v
  out[0] = c; out[1] = s
  out[2] = mdx - (c * msx - s * msy)
  out[3] = mdy - (s * msx + c * msy)
}

/** Similitud que lleva los puntos `idx` de `src` sobre los de `dst` (mínimos cuadrados). */
fun ajustar(src: FloatArray, dst: FloatArray, idx: IntArray): Similitud {
  val o = DoubleArray(4)
  ajustarEn(src, dst, idx, o)
  return Similitud(o[0], o[1], o[2], o[3])
}

/** T' = escala(f, centro c) ∘ T */
fun escalarAlrededor(t: Similitud, f: Double, cx: Double, cy: Double): Similitud =
  Similitud(t.c * f, t.s * f, (t.tx - cx) * f + cx, (t.ty - cy) * f + cy)

/** remap(v, a, b) = ((v − a)/(b − a)) acotado a [0, 1]. */
fun remap(v: Double, a: Double, b: Double): Double = minOf(1.0, maxOf(0.0, (v - a) / (b - a)))

/** Cierre del párpado (0..1) a partir del blendshape eyeBlink*. */
fun cierreDeOjo(blink: Float): Float = remap(blink.toDouble(), 0.12, 0.6).toFloat()

/**
 * Cierre del párpado EN VIVO (2026-12-13: en el teléfono del dueño el parpadeo no se distinguía). Umbrales más bajos
 * que la v2 ([cierreDeOjo] se queda igual: la usan las pruebas de paridad con la PoC); con eyeBlink ≈ 0,45 el ojo ya
 * está cerrado del todo y entra la piel del párpado.
 */
fun cierreDeOjoVivo(blink: Float): Float = remap(blink.toDouble(), 0.06, 0.42).toFloat()

/**
 * Parpadeo relativo a la línea base de CADA persona y postura (prueba real b1e69b3e: los ojos del avatar se quedaban
 * entrecerrados todo el rato). Mirando hacia abajo al teléfono, eyeBlink se queda en 0,2–0,4 sin parpadear, y con los
 * umbrales fijos de [cierreDeOjoVivo] eso ya era medio cierre. La base sigue rápido hacia abajo y despacio hacia arriba
 * (~3 s a 30 fps), así que un parpadeo (< 0,4 s) no la mueve y una postura sostenida sí.
 */
class ParpadoAdaptativo {
  private var base = -1f
  fun cierre(blink: Float): Float {
    if (base < 0f) base = blink.coerceAtMost(BASE_MAX)
    base = if (blink < base) base + (blink - base) * 0.5f else base + (blink - base) * SUBIDA_BASE
    base = base.coerceAtMost(BASE_MAX)
    return remap((blink - base).toDouble(), 0.10, 0.40).toFloat()
  }
  fun reiniciar() { base = -1f }

  companion object {
    /** Un ojo cerrado sostenido no se convierte en «abierto». */
    const val BASE_MAX = 0.45f
    const val SUBIDA_BASE = 0.012f
  }
}

/**
 * Apertura del ojo del avatar (revisión 6c6398e9, coherente con «la cara se adapta a la de quien graba»): la apertura
 * BASE sale de la foto, y encima se aplican las VARIACIONES de la persona respecto a SU línea base (entrecerrar en una
 * sonrisa, abrir mucho por sorpresa). Así el contrapicado no deja al avatar dormido y las expresiones se conservan.
 * El parpadeo no entra aquí (lo cierra [ParpadoAdaptativo] → cerrarOjos): durante un parpadeo se congela la razón.
 */
class AperturaRelativa {
  private var base = -1f
  private var razon = 1f
  fun objetivo(enVivo: Float, foto: Float, cierre: Float): Float {
    if (enVivo <= 0f || foto <= 0f) return foto
    if (base < 0f) base = enVivo
    if (cierre < 0.15f) {
      base += (enVivo - base) * SUBIDA
      razon = (enVivo / base).coerceIn(RAZON_MIN, RAZON_MAX)
    }
    return foto * razon
  }
  fun reiniciar() { base = -1f; razon = 1f }

  companion object {
    const val SUBIDA = 0.02f
    const val RAZON_MIN = 0.5f
    const val RAZON_MAX = 1.6f
  }
}

// ---------------------------------------------------------------- pose pseudo-3D (v2)

/** Guiñada y cabeceo en RADIANES. */
data class Pose(val guinada: Double, val cabeceo: Double)

private fun axT(t: DoubleArray, x: Double, y: Double) = t[0] * x - t[1] * y + t[2]
private fun ayT(t: DoubleArray, x: Double, y: Double) = t[1] * x + t[0] * y + t[3]

/** Giro efectivo del avatar (más bajo que la v2: a partir de ahí la cara se estiraba en lugar de girar). */
const val GIRO_VIVO_GUINADA = 22.0 * kotlin.math.PI / 180.0
const val GIRO_VIVO_CABECEO = 15.0 * kotlin.math.PI / 180.0

/** Centro (x, y, z) de los puntos rígidos, alrededor del cual se gira. Escribe en `out` (3 posiciones). */
fun centroRigidoEn(P: FloatArray, Z: FloatArray, out: DoubleArray) {
  var x = 0.0; var y = 0.0; var z = 0.0
  for (k in RIGIDOS) { x += P[2 * k]; y += P[2 * k + 1]; z += Z[k] }
  val n = RIGIDOS.size
  out[0] = x / n; out[1] = y / n; out[2] = z / n
}

fun centroRigido(P: FloatArray, Z: FloatArray): DoubleArray = DoubleArray(3).also { centroRigidoEn(P, Z, it) }

/**
 * Gira (guiñada alrededor del eje vertical, luego cabeceo alrededor del horizontal) y proyecta en ortográfica.
 * idx = lista de índices o null (los n puntos). `c` = centro (x, y, z). outZ (opcional) recibe la z girada.
 */
fun girar(
  P: FloatArray, Z: FloatArray, n: Int, idx: IntArray?, c: DoubleArray,
  guinada: Double, cabeceo: Double, out: FloatArray, outZ: FloatArray?,
) {
  val cy = cos(guinada); val sy = sin(guinada); val cp = cos(cabeceo); val sp = sin(cabeceo)
  val cx0 = c[0]; val cy0 = c[1]; val cz0 = c[2]
  val total = idx?.size ?: n
  for (i in 0 until total) {
    val k = if (idx != null) idx[i] else i
    val x = P[2 * k] - cx0; val y = P[2 * k + 1] - cy0; val z = Z[k] - cz0
    val x1 = cy * x + sy * z; val z1 = -sy * x + cy * z
    val y2 = cp * y - sp * z1; val z2 = sp * y + cp * z1
    out[2 * k] = (x1 + cx0).toFloat(); out[2 * k + 1] = (y2 + cy0).toFloat()
    if (outZ != null) outZ[k] = z2.toFloat()
  }
}

/** Límite suave: igual que x para ángulos pequeños, nunca pasa de L. */
fun limiteSuave(x: Double, l: Double): Double = l * tanh(x / l)

/**
 * Estima la guiñada y el cabeceo de la persona RESPECTO A SU POSTURA NEUTRA, solo con sus puntos: Gauss-Newton
 * (3 pasos, derivada numérica) sobre el error de proyectar la neutra girada (con su z) y ajustarla por similitud a
 * los puntos actuales. Tiene sus propios búferes: una instancia por seguimiento.
 */
class EstimadorDePose {
  private val proy = FloatArray(2 * N_CARA)
  private val n = 2 * RIGIDOS.size
  private val res = DoubleArray(n)
  private val resH = DoubleArray(n)
  private val jg = DoubleArray(n)
  private val jp = DoubleArray(n)
  private val centro = DoubleArray(3)
  private val t = DoubleArray(4)

  private fun residuo(Nu: FloatArray, NuZ: FloatArray, U: FloatArray, g: Double, p: Double, r: DoubleArray) {
    girar(Nu, NuZ, N_CARA, RIGIDOS, centro, g, p, proy, null)
    ajustarEn(proy, U, RIGIDOS, t)
    var i = 0
    for (k in RIGIDOS) {
      val x = proy[2 * k].toDouble(); val y = proy[2 * k + 1].toDouble()
      r[i] = axT(t, x, y) - U[2 * k]; r[i + 1] = ayT(t, x, y) - U[2 * k + 1]
      i += 2
    }
  }

  /** `out` = [guiñada, cabeceo] en radianes. Si `tienePrevia` es false se parte de 0, 0. */
  fun estimar(
    Nu: FloatArray, NuZ: FloatArray, U: FloatArray,
    tienePrevia: Boolean, guinadaPrevia: Double, cabeceoPrevio: Double, out: DoubleArray,
  ) {
    centroRigidoEn(Nu, NuZ, centro)
    var g = if (tienePrevia) guinadaPrevia else 0.0
    var p = if (tienePrevia) cabeceoPrevio else 0.0
    val h = 0.01
    for (paso in 0 until 3) {
      residuo(Nu, NuZ, U, g, p, res)
      residuo(Nu, NuZ, U, g + h, p, resH)
      for (i in 0 until n) jg[i] = (resH[i] - res[i]) / h
      residuo(Nu, NuZ, U, g, p + h, resH)
      for (i in 0 until n) jp[i] = (resH[i] - res[i]) / h
      var a = 0.0; var b = 0.0; var d = 0.0; var ra = 0.0; var rb = 0.0
      for (i in 0 until n) {
        a += jg[i] * jg[i]; b += jg[i] * jp[i]; d += jp[i] * jp[i]
        ra += jg[i] * res[i]; rb += jp[i] * res[i]
      }
      val lam = 1e-3 * (a + d) + 1e-9
      a += lam; d += lam
      val det = a * d - b * b
      if (abs(det) < 1e-12) break
      val dg = (d * ra - b * rb) / det
      val dp = (a * rb - b * ra) / det
      g = maxOf(-1.2, minOf(1.2, g - dg))
      p = maxOf(-1.0, minOf(1.0, p - dp))
      if (abs(dg) + abs(dp) < 1e-4) break
    }
    out[0] = g; out[1] = p
  }
}

/** Versión cómoda de [EstimadorDePose.estimar] (asigna búferes: para pruebas, no para el bucle en vivo). */
fun estimarPose(Nu: FloatArray, NuZ: FloatArray, U: FloatArray, previa: Pose?): Pose {
  val o = DoubleArray(2)
  EstimadorDePose().estimar(Nu, NuZ, U, previa != null, previa?.guinada ?: 0.0, previa?.cabeceo ?: 0.0, o)
  return Pose(o[0], o[1])
}

// ---------------------------------------------------------------- deformación

/**
 * Deforma la malla de un avatar para un fotograma (v2). Todos los búferes de salida se reutilizan (sin asignaciones
 * por fotograma): `P` (2V posiciones en px), `Zn` (profundidad normalizada −1..1), `bocaPos` (contorno BOCA_INT +
 * centro), `dientesSup` / `dientesInf` (2 filas × 11 puntos), `parpadoPos[0|1]` (contorno del ojo derecho /
 * izquierdo, un poco mayor, + centro) y `parpadoAlfa[0|1]`.
 */
class Deformador(val malla: AvatarPreparadoNativo.Malla) {
  /** Número de vértices de la malla. */
  val v: Int = malla.vertices.size / 2

  /** Posiciones en pantalla (px sin espejo) de todos los vértices. */
  val P = FloatArray(2 * v)

  /** Profundidad normalizada −1..1 de cada vértice, para el test de profundidad. */
  val Zn = FloatArray(v)

  /** Polígono del interior de la boca: BOCA_INT.size puntos y el centro al final. */
  val bocaPos = FloatArray(2 * (BOCA_INT.size + 1))

  /** Bandas de dientes de la foto (fila del labio y fila media de la boca en reposo): 2 × 11 puntos cada una. */
  val dientesSup = FloatArray(4 * LABIO_INT_SUP.size)
  val dientesInf = FloatArray(4 * LABIO_INT_SUP.size)
  /** Tira de la cavidad: fila del labio interior de arriba (P) y fila del de abajo (P), pareja j con j (malla.js). */
  val cavidad = FloatArray(4 * LABIO_INT_SUP.size)

  /** Contorno del ojo neutro (un poco mayor) y su centro al final: [0] derecho, [1] izquierdo. */
  val parpadoPos = arrayOf(FloatArray(2 * (CONTORNO_DER.size + 1)), FloatArray(2 * (CONTORNO_IZQ.size + 1)))

  /** Opacidad del párpado cerrado: [0] derecho, [1] izquierdo. */
  val parpadoAlfa = FloatArray(2)

  private val dd = FloatArray(2 * v)        // D de la PoC
  private val ar = FloatArray(2 * v)        // avatar girado (AR)
  private val zr = FloatArray(v)            // z girada (ZR)
  private val nuP = FloatArray(2 * N_CARA)  // neutra de la persona puesta en su pose
  private val d = FloatArray(2 * N_CARA)    // desplazamiento de gesto
  private val tcur = DoubleArray(4)
  private val tinv = DoubleArray(4)
  private val t0a = DoubleArray(4)
  private val cU = DoubleArray(3)
  private val cA = DoubleArray(3)

  init {
    require(v >= Geometria.V_MALLA) { "mesh too small" }
    require(malla.z.size == v) { "z length does not match vertices" }
  }

  /**
   * U: puntos actuales de la persona (px, suavizados). Nu, NuZ: su neutra y la z de esa neutra. T0: avatar → neutra
   * de la persona (ya con la escala). cierre*: 0..1 de [cierreDeOjo]. poseGuinada/poseCabeceo: pose de la persona
   * respecto a su neutra (radianes). giroAvatar = [guiñada, cabeceo] YA limitados (solo pruebas; en la app null).
   */
  fun deformar(
    U: FloatArray, Nu: FloatArray, NuZ: FloatArray, T0: Similitud,
    cierreDer: Float, cierreIzq: Float, intensidad: Float,
    poseGuinada: Double, poseCabeceo: Double, giroAvatar: DoubleArray? = null,
  ) {
    val A = malla.vertices
    val D = dd
    t0a[0] = T0.c; t0a[1] = T0.s; t0a[2] = T0.tx; t0a[3] = T0.ty

    // 1) La neutra de la persona puesta en su pose actual: el gesto es lo que queda después.
    centroRigidoEn(Nu, NuZ, cU)
    girar(Nu, NuZ, N_CARA, null, cU, poseGuinada, poseCabeceo, nuP, null)
    ajustarEn(nuP, U, RIGIDOS, tcur)
    ajustarEn(U, nuP, RIGIDOS, tinv)
    val giro = maxOf(abs(poseGuinada), abs(poseCabeceo))
    val amort = if (giro < GIRO_AMORTIGUA) 1.0 else GIRO_AMORTIGUA / giro
    val inten = intensidad.toDouble()

    // 2) El avatar girado en pseudo-3D, con límite suave.
    val gA = if (giroAvatar != null) giroAvatar[0] else limiteSuave(poseGuinada, LIMITE_GUINADA)
    val pA = if (giroAvatar != null) giroAvatar[1] else limiteSuave(poseCabeceo, LIMITE_CABECEO)
    centroRigidoEn(A, malla.z, cA)
    girar(A, malla.z, v, null, cA, gA, pA, ar, zr)

    for (k in 0 until N_CARA) {
      val ux = U[2 * k].toDouble(); val uy = U[2 * k + 1].toDouble()
      val gx = axT(tinv, ux, uy) - nuP[2 * k]
      val gy = ayT(tinv, ux, uy) - nuP[2 * k + 1]
      val g = GAN[k] * inten * (if (ES_LABIO[k]) 1.0 else amort)
      d[2 * k] = (gx * g).toFloat(); d[2 * k + 1] = (gy * g).toFloat()
      val x = ar[2 * k].toDouble(); val y = ar[2 * k + 1].toDouble()
      D[2 * k] = (axT(t0a, x, y) + d[2 * k]).toFloat()
      D[2 * k + 1] = (ayT(t0a, x, y) + d[2 * k + 1]).toFloat()
    }
    // Párpados: el cierre lo manda el blendshape, no el desplazamiento.
    cerrarOjo(OJO_DER_SUP, OJO_DER_INF, cierreDer.toDouble(), D)
    cerrarOjo(OJO_IZQ_SUP, OJO_IZQ_INF, cierreIzq.toDouble(), D)

    // Anillos: siguen al óvalo con parte de su gesto.
    for (r in ANILLOS.indices) {
      for (j in 0 until N_OVALO) {
        val vv = N_CARA + r * N_OVALO + j
        val k = OVALO[j]
        val x = ar[2 * vv].toDouble(); val y = ar[2 * vv + 1].toDouble()
        val peso = PESO_GESTO_ANILLO[r].toDouble()
        D[2 * vv] = (axT(t0a, x, y) + d[2 * k].toDouble() * peso).toFloat()
        D[2 * vv + 1] = (ayT(t0a, x, y) + d[2 * k + 1].toDouble() * peso).toFloat()
      }
    }
    centroDeOjo(malla.cDer, CONTORNO_DER, D)
    centroDeOjo(malla.cIzq, CONTORNO_IZQ, D)

    // Profundidad para el test de GL: margen holgado (8 radios) y nunca en ±1, donde GL recorta (malla.js).
    val zDiv = 8.0 * malla.radio
    for (vv in 0 until v) {
      val x = D[2 * vv].toDouble(); val y = D[2 * vv + 1].toDouble()
      P[2 * vv] = axT(tcur, x, y).toFloat()
      P[2 * vv + 1] = ayT(tcur, x, y).toFloat()
      Zn[vv] = maxOf(-0.95, minOf(0.95, (zr[vv] - cA[2]) / zDiv)).toFloat()
    }

    // 3) Dientes de la foto: cada mitad de la boca en reposo va pegada a su labio (sin estirarse).
    val nL = LABIO_INT_SUP.size
    for (j in 0 until nL) {
      val a = LABIO_INT_SUP[j]; val b = LABIO_INT_INF[j]
      val mx = (ar[2 * a].toDouble() + ar[2 * b]) / 2
      val my = (ar[2 * a + 1].toDouble() + ar[2 * b + 1]) / 2
      val vux = mx - ar[2 * a]; val vuy = my - ar[2 * a + 1]
      val ux = t0a[0] * vux - t0a[1] * vuy; val uy = t0a[1] * vux + t0a[0] * vuy
      val vlx = mx - ar[2 * b]; val vly = my - ar[2 * b + 1]
      val lx = t0a[0] * vlx - t0a[1] * vly; val ly = t0a[1] * vlx + t0a[0] * vly
      val sx = D[2 * a] + ux; val sy = D[2 * a + 1] + uy
      val ix = D[2 * b] + lx; val iy = D[2 * b + 1] + ly
      dientesSup[2 * j] = P[2 * a]; dientesSup[2 * j + 1] = P[2 * a + 1]
      dientesSup[2 * (nL + j)] = axT(tcur, sx, sy).toFloat(); dientesSup[2 * (nL + j) + 1] = ayT(tcur, sx, sy).toFloat()
      dientesInf[2 * j] = axT(tcur, ix, iy).toFloat(); dientesInf[2 * j + 1] = ayT(tcur, ix, iy).toFloat()
      dientesInf[2 * (nL + j)] = P[2 * b]; dientesInf[2 * (nL + j) + 1] = P[2 * b + 1]
      cavidad[2 * j] = P[2 * a]; cavidad[2 * j + 1] = P[2 * a + 1]
      cavidad[2 * (nL + j)] = P[2 * b]; cavidad[2 * (nL + j) + 1] = P[2 * b + 1]
    }

    // 3b) Cavidad: contorno interior de los labios + centro (se pinta con el abanico y con malla.triBoca).
    var mx = 0.0; var my = 0.0
    for (i in BOCA_INT.indices) {
      val k = BOCA_INT[i]
      bocaPos[2 * i] = P[2 * k]; bocaPos[2 * i + 1] = P[2 * k + 1]
      mx += P[2 * k]; my += P[2 * k + 1]
    }
    bocaPos[2 * BOCA_INT.size] = (mx / BOCA_INT.size).toFloat()
    bocaPos[2 * BOCA_INT.size + 1] = (my / BOCA_INT.size).toFloat()

    // 4) Párpados cerrados: polígono del ojo NEUTRO (girado, sin el cierre), un poco más grande.
    parpado(0, CONTORNO_DER, cierreDer.toDouble())
    parpado(1, CONTORNO_IZQ, cierreIzq.toDouble())
  }

  private fun cerrarOjo(sup: IntArray, inf: IntArray, c: Double, D: FloatArray) {
    for (j in 1 until sup.size - 1) {
      val s = sup[j]; val i = inf[j]
      val sx = axT(t0a, ar[2 * s].toDouble(), ar[2 * s + 1].toDouble())
      val sy = ayT(t0a, ar[2 * s].toDouble(), ar[2 * s + 1].toDouble())
      val ix = axT(t0a, ar[2 * i].toDouble(), ar[2 * i + 1].toDouble())
      val iy = ayT(t0a, ar[2 * i].toDouble(), ar[2 * i + 1].toDouble())
      val t = 0.82 * c; val t2 = 0.18 * c
      D[2 * s] = (sx + (ix - sx) * t).toFloat(); D[2 * s + 1] = (sy + (iy - sy) * t).toFloat()
      D[2 * i] = (ix + (sx - ix) * t2).toFloat(); D[2 * i + 1] = (iy + (sy - iy) * t2).toFloat()
    }
  }

  private fun centroDeOjo(cv: Int, cont: IntArray, D: FloatArray) {
    var x = 0.0; var y = 0.0
    for (k in cont) { x += D[2 * k]; y += D[2 * k + 1] }
    D[2 * cv] = (x / cont.size).toFloat(); D[2 * cv + 1] = (y / cont.size).toFloat()
  }

  private fun parpado(w: Int, cont: IntArray, c: Double) {
    val pp = parpadoPos[w]
    val n = cont.size
    var mx = 0.0; var my = 0.0
    for (i in 0 until n) {
      val k = cont[i]
      val x = axT(t0a, ar[2 * k].toDouble(), ar[2 * k + 1].toDouble())
      val y = ayT(t0a, ar[2 * k].toDouble(), ar[2 * k + 1].toDouble())
      val a = axT(tcur, x, y).toFloat(); val b = ayT(tcur, x, y).toFloat()
      pp[2 * i] = a; pp[2 * i + 1] = b
      mx += a; my += b
    }
    mx /= n; my /= n
    for (i in 0 until n) {
      pp[2 * i] = (mx + (pp[2 * i] - mx) * 1.18).toFloat()
      pp[2 * i + 1] = (my + (pp[2 * i + 1] - my) * 1.3).toFloat()
    }
    var x = 0.0; var y = 0.0
    for (i in 0 until n) { x += pp[2 * i]; y += pp[2 * i + 1] }
    pp[2 * n] = (x / n).toFloat(); pp[2 * n + 1] = (y / n).toFloat()
    parpadoAlfa[w] = remap(c, 0.55, 0.92).toFloat()
  }
}

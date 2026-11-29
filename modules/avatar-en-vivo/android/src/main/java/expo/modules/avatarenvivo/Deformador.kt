package expo.modules.avatarenvivo

import expo.modules.avatarenvivo.Geometria.ANILLOS
import expo.modules.avatarenvivo.Geometria.BOCA_INT
import expo.modules.avatarenvivo.Geometria.CONTORNO_DER
import expo.modules.avatarenvivo.Geometria.CONTORNO_IZQ
import expo.modules.avatarenvivo.Geometria.ES_LABIO
import expo.modules.avatarenvivo.Geometria.GAN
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

/*
 * Avatar en vivo — deformación de la malla. Port línea a línea de ajustar(), escalarAlrededor(), cierreDeOjo()
 * y deformar() de poc/avatar-en-vivo/js/malla.js. Kotlin PURO (sin android.*): probable en la JVM.
 * Todo en píxeles del fotograma derecho SIN espejo; el espejo se aplica solo al pintar.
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
 * Deforma la malla de un avatar para un fotograma. Todos los búferes de salida se reutilizan (sin asignaciones
 * por fotograma): `P` (2V posiciones en px), `bocaPos` (contorno BOCA_INT + centro), `parpadoPos[0|1]`
 * (contorno del ojo derecho / izquierdo + centro) y `parpadoAlfa[0|1]`.
 */
class Deformador(val malla: AvatarPreparadoNativo.Malla) {
  /** Número de vértices de la malla. */
  val v: Int = malla.vertices.size / 2

  /** Posiciones en pantalla (px sin espejo) de todos los vértices. */
  val P = FloatArray(2 * v)

  /** Polígono del interior de la boca: BOCA_INT.size puntos y el centro al final. */
  val bocaPos = FloatArray(2 * (BOCA_INT.size + 1))

  /** Contorno del ojo neutro (un poco mayor) y su centro al final: [0] derecho, [1] izquierdo. */
  val parpadoPos = arrayOf(FloatArray(2 * (CONTORNO_DER.size + 1)), FloatArray(2 * (CONTORNO_IZQ.size + 1)))

  /** Opacidad del párpado cerrado: [0] derecho, [1] izquierdo. */
  val parpadoAlfa = FloatArray(2)

  private val dd = FloatArray(2 * v)        // D de la PoC
  private val d = FloatArray(2 * N_CARA)    // desplazamiento de gesto
  private val tcur = DoubleArray(4)
  private val tinv = DoubleArray(4)
  private val t0a = DoubleArray(4)

  init {
    require(v >= Geometria.V_MALLA) { "mesh too small" }
  }

  private fun ax(t: DoubleArray, x: Double, y: Double) = t[0] * x - t[1] * y + t[2]
  private fun ay(t: DoubleArray, x: Double, y: Double) = t[1] * x + t[0] * y + t[3]

  /**
   * U: puntos actuales de la persona (px, suavizados). Nu: neutros. T0: avatar → neutro de la persona (ya con la
   * escala). cierre*: 0..1 de [cierreDeOjo]. guinada en grados.
   */
  fun deformar(
    U: FloatArray, Nu: FloatArray, T0: Similitud,
    cierreDer: Float, cierreIzq: Float, guinada: Float, intensidad: Float,
  ) {
    val A = malla.vertices
    val D = dd
    t0a[0] = T0.c; t0a[1] = T0.s; t0a[2] = T0.tx; t0a[3] = T0.ty
    ajustarEn(Nu, U, RIGIDOS, tcur)
    ajustarEn(U, Nu, RIGIDOS, tinv)
    val yaw = if (guinada.isNaN()) 0.0 else abs(guinada.toDouble())
    val amort = if (yaw < 20.0) 1.0 else 20.0 / yaw // más allá de ±20° el gesto se amortigua
    val inten = intensidad.toDouble()

    for (k in 0 until N_CARA) {
      val ux = U[2 * k].toDouble(); val uy = U[2 * k + 1].toDouble()
      val gx = ax(tinv, ux, uy) - Nu[2 * k]
      val gy = ay(tinv, ux, uy) - Nu[2 * k + 1]
      val g = GAN[k] * inten * (if (ES_LABIO[k]) 1.0 else amort)
      d[2 * k] = (gx * g).toFloat(); d[2 * k + 1] = (gy * g).toFloat()
      val x = A[2 * k].toDouble(); val y = A[2 * k + 1].toDouble()
      D[2 * k] = (ax(t0a, x, y) + d[2 * k]).toFloat()
      D[2 * k + 1] = (ay(t0a, x, y) + d[2 * k + 1]).toFloat()
    }
    // Párpados: el cierre lo manda el blendshape, no el desplazamiento.
    cerrarOjo(OJO_DER_SUP, OJO_DER_INF, cierreDer.toDouble(), A, D)
    cerrarOjo(OJO_IZQ_SUP, OJO_IZQ_INF, cierreIzq.toDouble(), A, D)

    // Anillos: siguen al óvalo con parte de su gesto.
    for (r in ANILLOS.indices) {
      for (j in 0 until N_OVALO) {
        val vv = N_CARA + r * N_OVALO + j
        val k = OVALO[j]
        val x = A[2 * vv].toDouble(); val y = A[2 * vv + 1].toDouble()
        val peso = PESO_GESTO_ANILLO[r].toDouble()
        D[2 * vv] = (ax(t0a, x, y) + d[2 * k].toDouble() * peso).toFloat()
        D[2 * vv + 1] = (ay(t0a, x, y) + d[2 * k + 1].toDouble() * peso).toFloat()
      }
    }
    centroDeOjo(malla.cDer, CONTORNO_DER, D)
    centroDeOjo(malla.cIzq, CONTORNO_IZQ, D)

    for (vv in 0 until v) {
      val x = D[2 * vv].toDouble(); val y = D[2 * vv + 1].toDouble()
      P[2 * vv] = ax(tcur, x, y).toFloat()
      P[2 * vv + 1] = ay(tcur, x, y).toFloat()
    }

    // Interior de la boca: contorno + centro.
    var mx = 0.0; var my = 0.0
    for (i in BOCA_INT.indices) {
      val k = BOCA_INT[i]
      bocaPos[2 * i] = P[2 * k]; bocaPos[2 * i + 1] = P[2 * k + 1]
      mx += P[2 * k]; my += P[2 * k + 1]
    }
    bocaPos[2 * BOCA_INT.size] = (mx / BOCA_INT.size).toFloat()
    bocaPos[2 * BOCA_INT.size + 1] = (my / BOCA_INT.size).toFloat()

    // Párpados cerrados: polígono del ojo NEUTRO (sin el cierre), un poco más grande.
    parpado(0, CONTORNO_DER, cierreDer.toDouble(), A)
    parpado(1, CONTORNO_IZQ, cierreIzq.toDouble(), A)
  }

  private fun cerrarOjo(sup: IntArray, inf: IntArray, c: Double, A: FloatArray, D: FloatArray) {
    for (j in 1 until sup.size - 1) {
      val s = sup[j]; val i = inf[j]
      val sx = ax(t0a, A[2 * s].toDouble(), A[2 * s + 1].toDouble())
      val sy = ay(t0a, A[2 * s].toDouble(), A[2 * s + 1].toDouble())
      val ix = ax(t0a, A[2 * i].toDouble(), A[2 * i + 1].toDouble())
      val iy = ay(t0a, A[2 * i].toDouble(), A[2 * i + 1].toDouble())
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

  private fun parpado(w: Int, cont: IntArray, c: Double, A: FloatArray) {
    val pp = parpadoPos[w]
    val n = cont.size
    var mx = 0.0; var my = 0.0
    for (i in 0 until n) {
      val k = cont[i]
      val x = ax(t0a, A[2 * k].toDouble(), A[2 * k + 1].toDouble())
      val y = ay(t0a, A[2 * k].toDouble(), A[2 * k + 1].toDouble())
      val a = ax(tcur, x, y).toFloat(); val b = ay(tcur, x, y).toFloat()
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

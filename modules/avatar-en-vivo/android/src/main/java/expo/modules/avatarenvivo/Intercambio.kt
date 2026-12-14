package expo.modules.avatarenvivo

import expo.modules.avatarenvivo.Geometria.CONTORNO_DER
import expo.modules.avatarenvivo.Geometria.CONTORNO_IZQ
import expo.modules.avatarenvivo.Geometria.LABIO_INT_INF
import expo.modules.avatarenvivo.Geometria.LABIO_INT_SUP
import expo.modules.avatarenvivo.Geometria.N_CARA
import expo.modules.avatarenvivo.Geometria.N_OVALO
import expo.modules.avatarenvivo.Geometria.OJO_DER_INF
import expo.modules.avatarenvivo.Geometria.OJO_DER_SUP
import expo.modules.avatarenvivo.Geometria.OJO_IZQ_INF
import expo.modules.avatarenvivo.Geometria.OJO_IZQ_SUP
import expo.modules.avatarenvivo.Geometria.OVALO
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.pow

/*
 * SUSTITUCIÓN DE ROSTRO alineada (prueba del dueño en su Z Flip3, 2026-12-14). Lo que se veía: el avatar más grande que
 * la cabeza real, desplazado hacia abajo, con el fondo y el busto de la foto alrededor y el pelo real asomando encima.
 * Causa: la malla se colocaba con una cadena de estimaciones (postura neutra calibrada, giro pseudo-3D limitado, T0) y
 * cualquier error en ellas movía y escalaba el avatar; y los anillos 1,1–1,45 eran un círculo que arrastraba lo que
 * hubiera en la foto alrededor de la cara.
 *
 * Ahora, malla de triángulos foto → cámara, sin estimaciones:
 *  - los 468 vértices de la cara VAN EXACTAMENTE en los puntos en vivo de la persona (misma escala, posición, giro y
 *    gesto en cada fotograma: abrir la boca, parpadear y girar salen solos);
 *  - las coordenadas de textura son los mismos puntos en la foto del Perfil Weë;
 *  - alrededor, cuatro anillos con forma de CABEZA (no de círculo) calculados igual en la foto y en vivo a partir del
 *    óvalo: cúpula alta sobre la frente (pelo), algo de margen en sienes y orejas y nada bajo la mandíbula (el cuello
 *    y la ropa de la foto no entran). El anillo 2 es el contorno opaco de la cabeza; el 3, un borde estrecho que funde.
 *
 * Mismos huecos de vértices que la malla v2 (468 + 4 × 36 + 2 centros de ojo), así que sirven los triángulos guardados
 * (triCara / triCabeza) sin volver a preparar el avatar.
 *
 * Kotlin puro (sin Android): probado en IntercambioTest.
 */
object Intercambio {

  /** Vértices de la malla (los mismos huecos que la v2). */
  const val V = Geometria.V_MALLA
  const val C_DER = N_CARA + Geometria.N_ANILLOS * N_OVALO
  const val C_IZQ = C_DER + 1

  /** Anillo 0: borde de «Solo cara» (transparente ahí) y primer anillo opaco en «Avatar». En radios del óvalo. */
  const val F_CARA = 1.07f
  /** Factor del contorno de la cabeza ARRIBA (sobre la frente), a los LADOS (sienes/orejas) y en el MENTÓN. */
  const val K_ARRIBA = 2.0f
  const val K_LADO = 1.25f
  const val K_MENTON = 1.0f
  /** El contorno nunca queda por dentro de esto (la mandíbula real queda tapada con margen). */
  const val K_MIN = 1.09f
  /** Anchura del borde que funde, en radios del óvalo: estrecho, sin halo. */
  const val BORDE = 0.07f

  /**
   * Factor del contorno de la cabeza según `t` = coseno del ángulo entre (punto del óvalo − centro) y «arriba» de la
   * cara (del mentón a la frente): 1 = encima de la frente, 0 = a la altura de las sienes, −1 = el mentón.
   */
  fun factorCabeza(t: Double): Double {
    val k = if (t >= 0) K_LADO + (K_ARRIBA - K_LADO) * t.pow(1.5)
    else K_LADO + (K_MENTON - K_LADO) * (-t).pow(0.7)
    return max(K_MIN.toDouble(), k)
  }

  /** Factores de los 4 anillos para un punto del óvalo con coseno `t`: [cara, medio, cabeza (opaco), borde]. */
  fun factores(t: Double, out: DoubleArray) {
    val k = factorCabeza(t)
    out[0] = F_CARA.toDouble()
    out[1] = max(F_CARA.toDouble(), 1.0 + (k - 1.0) * 0.5)
    out[2] = k
    out[3] = k + BORDE
  }

  /**
   * Posiciones de los V vértices a partir de 468 puntos `pts` (px): cara = los puntos tal cual, anillos con forma de
   * cabeza, centros de ojo. `escala` (ajuste del usuario, 1 = tal cual) agranda todo alrededor del centro del óvalo.
   * Sin asignaciones: `out` tiene 2·V posiciones; `tmp` 4 posiciones.
   */
  fun posiciones(pts: FloatArray, out: FloatArray, escala: Float = 1f, tmp: DoubleArray = DoubleArray(4)) {
    System.arraycopy(pts, 0, out, 0, 2 * N_CARA)
    var cx = 0.0; var cy = 0.0
    for (k in OVALO) { cx += pts[2 * k]; cy += pts[2 * k + 1] }
    cx /= N_OVALO; cy /= N_OVALO
    // «arriba» de la cara: del mentón (152) a lo alto de la frente (10)
    var ux = (pts[2 * 10] - pts[2 * 152]).toDouble(); var uy = (pts[2 * 10 + 1] - pts[2 * 152 + 1]).toDouble()
    val ul = hypot(ux, uy).takeIf { it > 1e-6 } ?: 1.0
    ux /= ul; uy /= ul
    for (j in 0 until N_OVALO) {
      val k = OVALO[j]
      val dx = pts[2 * k] - cx; val dy = pts[2 * k + 1] - cy
      val dl = hypot(dx, dy).takeIf { it > 1e-6 } ?: 1.0
      factores((dx * ux + dy * uy) / dl, tmp)
      for (r in 0 until 4) {
        val v = N_CARA + r * N_OVALO + j
        out[2 * v] = (cx + dx * tmp[r]).toFloat()
        out[2 * v + 1] = (cy + dy * tmp[r]).toFloat()
      }
    }
    centroDeOjo(out, C_DER, CONTORNO_DER)
    centroDeOjo(out, C_IZQ, CONTORNO_IZQ)
    if (escala != 1f) {
      for (v in 0 until V) {
        out[2 * v] = (cx + (out[2 * v] - cx) * escala).toFloat()
        out[2 * v + 1] = (cy + (out[2 * v + 1] - cy) * escala).toFloat()
      }
    }
  }

  /**
   * Refuerzo del parpadeo (el detector a veces no cierra del todo los puntos): el párpado de arriba baja hacia el de
   * abajo una fracción del hueco que queda (nunca lo cruza). `cierre*` = 0..1 de [cierreDeOjoVivo].
   */
  fun cerrarOjos(P: FloatArray, cierreDer: Float, cierreIzq: Float) {
    cerrar(P, OJO_DER_SUP, OJO_DER_INF, cierreDer)
    cerrar(P, OJO_IZQ_SUP, OJO_IZQ_INF, cierreIzq)
    centroDeOjo(P, C_DER, CONTORNO_DER)
    centroDeOjo(P, C_IZQ, CONTORNO_IZQ)
  }

  private fun cerrar(P: FloatArray, sup: IntArray, inf: IntArray, c: Float) {
    if (c <= 0f) return
    val f = 0.9f * c.coerceAtMost(1f)
    for (j in 1 until sup.size - 1) {
      val s = sup[j]; val i = inf[j]
      P[2 * s] += (P[2 * i] - P[2 * s]) * f
      P[2 * s + 1] += (P[2 * i + 1] - P[2 * s + 1]) * f
    }
  }

  private fun centroDeOjo(P: FloatArray, cv: Int, cont: IntArray) {
    var x = 0.0; var y = 0.0
    for (k in cont) { x += P[2 * k]; y += P[2 * k + 1] }
    P[2 * cv] = (x / cont.size).toFloat(); P[2 * cv + 1] = (y / cont.size).toFloat()
  }

  /** Coordenadas de textura (0..1) de los V vértices en la foto: sus 468 puntos (px de ancho × alto) y los anillos. */
  fun uvs(puntosFoto: FloatArray, ancho: Int, alto: Int): FloatArray {
    val p = FloatArray(2 * V)
    posiciones(puntosFoto, p)
    for (v in 0 until V) {
      p[2 * v] = (p[2 * v] / ancho).coerceIn(0f, 1f)
      p[2 * v + 1] = (p[2 * v + 1] / alto).coerceIn(0f, 1f)
    }
    return p
  }

  /** Alfa por vértice de «Avatar»: todo opaco salvo el anillo 3 (borde que funde). */
  fun alfaAvatar(): FloatArray = FloatArray(V) { v -> if (v in N_CARA + 3 * N_OVALO until N_CARA + 4 * N_OVALO) 0f else 1f }

  /** Alfa por vértice de «Solo cara»: la cara opaca y el anillo 0 transparente (se usa con triCara). */
  fun alfaSoloCara(): FloatArray = FloatArray(V) { v -> if (v in N_CARA until N_CARA + 4 * N_OVALO) 0f else 1f }

  // ---------------------------------------------------------------- interior de la boca

  /** Alto visible de los dientes de arriba y de abajo, en anchos de boca. */
  const val DIENTES_SUP = 0.17f
  const val DIENTES_INF = 0.12f
  /** Cuánto se meten los dientes por debajo del labio (para que no quede rendija), en anchos de boca. */
  const val DIENTES_BAJO_LABIO = 0.03f

  /**
   * Dientes sintéticos (prueba del dueño: «solo un hueco oscuro»): dos tiras de 2 × 11 puntos pegadas al labio
   * interior de arriba y al de abajo, que crecen hacia dentro de la boca con su anchura. Fila 0 = en el labio (v = 0
   * de la textura, la encía), fila 1 = el filo (v = 1). Se pintan ANTES que la cara: fuera del hueco de la boca las
   * tapa la propia cara opaca, así que solo se ven entre los labios.
   */
  fun dientes(P: FloatArray, sup: FloatArray, inf: FloatArray) {
    val ax = P[2 * 308] - P[2 * 78]; val ay = P[2 * 308 + 1] - P[2 * 78 + 1]
    val ancho = hypot(ax, ay).takeIf { it > 1e-3f } ?: return
    // normal «hacia el mentón»: perpendicular a la boca, con el signo que apunta del labio de arriba (13) al mentón (152)
    var nx = -ay / ancho; var ny = ax / ancho
    if (nx * (P[2 * 152] - P[2 * 13]) + ny * (P[2 * 152 + 1] - P[2 * 13 + 1]) < 0) { nx = -nx; ny = -ny }
    val n = LABIO_INT_SUP.size
    for (j in 0 until n) {
      val u = 2f * j / (n - 1) - 1f
      val estrecha = 1f - 0.6f * u * u // los de los lados se ven menos
      val s = LABIO_INT_SUP[j]; val i = LABIO_INT_INF[j]
      val sx = P[2 * s] - nx * ancho * DIENTES_BAJO_LABIO; val sy = P[2 * s + 1] - ny * ancho * DIENTES_BAJO_LABIO
      sup[2 * j] = sx; sup[2 * j + 1] = sy
      sup[2 * (n + j)] = sx + nx * ancho * DIENTES_SUP * estrecha
      sup[2 * (n + j) + 1] = sy + ny * ancho * DIENTES_SUP * estrecha
      val ix = P[2 * i] + nx * ancho * DIENTES_BAJO_LABIO; val iy = P[2 * i + 1] + ny * ancho * DIENTES_BAJO_LABIO
      inf[2 * j] = ix; inf[2 * j + 1] = iy
      inf[2 * (n + j)] = ix - nx * ancho * DIENTES_INF * estrecha
      inf[2 * (n + j) + 1] = iy - ny * ancho * DIENTES_INF * estrecha
    }
  }
}

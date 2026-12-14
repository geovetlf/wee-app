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
   * cabeza, centros de ojo. `escala` (ajuste del usuario, 1 = tal cual) agranda la cabeza alrededor del centro del óvalo.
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
    // Ajuste de tamaño de la persona: solo la cabeza (anillos 1–3); la cara se queda en sus puntos (revisión experta H).
    // nunca más pequeña que la real: con < 1 el anillo 1 se metería dentro del óvalo y asomaría el pelo real
    val escala = escala.coerceAtLeast(1f)
    if (escala != 1f) {
      for (v in N_CARA + N_OVALO until N_CARA + 4 * N_OVALO) {
        out[2 * v] = (cx + (out[2 * v] - cx) * escala).toFloat()
        out[2 * v + 1] = (cy + (out[2 * v + 1] - cy) * escala).toFloat()
      }
    }
  }

  /**
   * Refuerzo del parpadeo (el detector a veces no cierra del todo los puntos): el párpado de arriba baja hacia el de
   * abajo una fracción del hueco que queda (nunca lo cruza). `cierre*` = 0..1 de [cierreDeOjoVivo].
   */
  /** Apertura de cada ojo (alto medio entre párpados / ancho entre comisuras): [derecho, izquierdo]. */
  fun aperturaOjos(P: FloatArray): FloatArray = floatArrayOf(apertura(P, OJO_DER_SUP, OJO_DER_INF), apertura(P, OJO_IZQ_SUP, OJO_IZQ_INF))

  private fun apertura(P: FloatArray, sup: IntArray, inf: IntArray): Float {
    val a = sup.first(); val b = sup.last()
    val ancho = kotlin.math.hypot(P[2 * b] - P[2 * a], P[2 * b + 1] - P[2 * a + 1])
    if (ancho < 1e-3f) return 0f
    var s = 0f
    for (j in 1 until sup.size - 1) s += kotlin.math.hypot(P[2 * inf[j]] - P[2 * sup[j]], P[2 * inf[j] + 1] - P[2 * sup[j] + 1])
    return s / (sup.size - 2) / ancho
  }

  /**
   * Ojo ABIERTO con la apertura de la FOTO (prueba real b1e69b3e; excepción explícita a «la forma se adapta a quien
   * graba», solo para la apertura vertical): en un selfi en contrapicado la apertura en vivo es estrecha y el avatar
   * parecía dormido. Los párpados de cada ojo se separan o se juntan alrededor de su punto medio hasta la apertura de la
   * foto (factor acotado 0,6–1,8); el cierre en vivo ([cerrarOjos]) se aplica después sobre esa apertura.
   */
  fun abrirComoLaFoto(P: FloatArray, objetivo: FloatArray?) {
    if (objetivo == null) return
    abrir(P, OJO_DER_SUP, OJO_DER_INF, objetivo[0]); abrir(P, OJO_IZQ_SUP, OJO_IZQ_INF, objetivo[1])
  }

  private fun abrir(P: FloatArray, sup: IntArray, inf: IntArray, objetivo: Float) {
    val a = apertura(P, sup, inf)
    if (a < 1e-3f || objetivo <= 0f) return
    val k = (objetivo / a).coerceIn(0.6f, 1.8f)
    for (j in 1 until sup.size - 1) {
      val s = sup[j]; val i = inf[j]
      val mx = (P[2 * s] + P[2 * i]) / 2; val my = (P[2 * s + 1] + P[2 * i + 1]) / 2
      P[2 * s] = mx + (P[2 * s] - mx) * k; P[2 * s + 1] = my + (P[2 * s + 1] - my) * k
      P[2 * i] = mx + (P[2 * i] - mx) * k; P[2 * i + 1] = my + (P[2 * i + 1] - my) * k
    }
  }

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


  // ---------------------------------------------------------------- interior de la boca

  /** Alto visible de los dientes de arriba y de abajo, en anchos de boca. */
  const val DIENTES_SUP = 0.17f
  const val DIENTES_INF = 0.12f
  /** Cuánto se meten los dientes por debajo del labio (para que no quede rendija), en anchos de boca. */
  const val DIENTES_BAJO_LABIO = 0.03f
  /** Fracción del hueco central de la boca (13–14) que pueden ocupar los de arriba y los de abajo. */
  const val HUECO_SUP = 0.6f
  const val HUECO_INF = 0.35f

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
    // Con la boca apenas entreabierta los dientes no llenan el hueco (revisión experta H): como mucho una parte de él.
    val hueco = hypot(P[2 * 14] - P[2 * 13], P[2 * 14 + 1] - P[2 * 13 + 1])
    val altoSup = minOf(DIENTES_SUP * ancho, HUECO_SUP * hueco)
    val altoInf = minOf(DIENTES_INF * ancho, HUECO_INF * hueco)
    for (j in 0 until n) {
      val u = 2f * j / (n - 1) - 1f
      val estrecha = 1f - 0.6f * u * u // los de los lados se ven menos
      val s = LABIO_INT_SUP[j]; val i = LABIO_INT_INF[j]
      val sx = P[2 * s] - nx * ancho * DIENTES_BAJO_LABIO; val sy = P[2 * s + 1] - ny * ancho * DIENTES_BAJO_LABIO
      sup[2 * j] = sx; sup[2 * j + 1] = sy
      sup[2 * (n + j)] = sx + nx * (ancho * DIENTES_BAJO_LABIO + altoSup * estrecha)
      sup[2 * (n + j) + 1] = sy + ny * (ancho * DIENTES_BAJO_LABIO + altoSup * estrecha)
      val ix = P[2 * i] + nx * ancho * DIENTES_BAJO_LABIO; val iy = P[2 * i + 1] + ny * ancho * DIENTES_BAJO_LABIO
      inf[2 * j] = ix; inf[2 * j + 1] = iy
      inf[2 * (n + j)] = ix - nx * (ancho * DIENTES_BAJO_LABIO + altoInf * estrecha)
      inf[2 * (n + j) + 1] = iy - ny * (ancho * DIENTES_BAJO_LABIO + altoInf * estrecha)
    }
  }

  // ---------------------------------------------------------------- párpado cerrado (revisión experta D)

  /**
   * Polígono del párpado cerrado de un ojo: su contorno ANTES de cerrar (llamar antes de [cerrarOjos]), agrandado ×1,18
   * a lo largo del ojo y ×1,3 en vertical, más el centro al final. Se pinta encima de la cara con la piel de la foto
   * entre el ojo y la ceja (uvParpado*) y la sombra del pliegue: así un ojo cerrado es un párpado y no la textura del
   * ojo abierto aplastada en una raya.
   */
  fun parpado(P: FloatArray, cont: IntArray, out: FloatArray) {
    val n = cont.size
    var mx = 0.0; var my = 0.0
    for (k in cont) { mx += P[2 * k]; my += P[2 * k + 1] }
    mx /= n; my /= n
    // eje del ojo: de una comisura a la otra (la otra comisura es el último punto del párpado de arriba)
    // contorno = párpado de arriba (9 puntos, de comisura a comisura) + el de abajo sin las comisuras; igual en los dos ojos
    require(cont.size == OJO_DER_SUP.size + OJO_DER_INF.size - 2 && OJO_IZQ_SUP.size == OJO_DER_SUP.size) { "eye contour" }
    val c1 = OJO_DER_SUP.size - 1 // la otra comisura (los dos ojos tienen 9 puntos arriba)
    var ex = (P[2 * cont[c1]] - P[2 * cont[0]]).toDouble(); var ey = (P[2 * cont[c1] + 1] - P[2 * cont[0] + 1]).toDouble()
    val el = hypot(ex, ey).takeIf { it > 1e-6 } ?: 1.0
    ex /= el; ey /= el
    for (i in 0 until n) {
      val dx = P[2 * cont[i]] - mx; val dy = P[2 * cont[i] + 1] - my
      val a = dx * ex + dy * ey; val b = -dx * ey + dy * ex
      out[2 * i] = (mx + a * 1.18 * ex - b * 1.3 * ey).toFloat()
      out[2 * i + 1] = (my + a * 1.18 * ey + b * 1.3 * ex).toFloat()
    }
    out[2 * n] = mx.toFloat(); out[2 * n + 1] = my.toFloat()
  }

  /** Opacidad del párpado cerrado según el cierre 0..1 (como la v2: aparece del 55 % al 92 %). */
  fun alfaParpado(cierre: Float): Float = remap(cierre.toDouble(), 0.55, 0.92).toFloat()

  // ---------------------------------------------------------------- caras traseras (revisión experta E)

  /**
   * Copia a `out` los triángulos de `tri` que miran a la cámara en `P` (mismo sentido que en la foto: orientarTriangulos
   * los dejó con producto vectorial ≥ 0 en la imagen) y devuelve cuántos índices hay. Los plegados por un giro grande
   * se quitan. Red de seguridad: si menos de la mitad miran a la cámara (puntos raros), se devuelven TODOS: nunca se
   * deja de tapar la cara. `espejo` = los puntos están reflejados respecto a la foto (determinante de la
   * transformación análisis → salida negativo); hoy nunca: el espejo de la frontal se aplica solo al pintar.
   */
  /** De espaldas: la cabeza segmentada casi no tiene piel de cara (< 5 %). */
  fun deEspaldas(fraccionCara: Float): Boolean = fraccionCara < 0.05f

  fun deFrente(P: FloatArray, tri: ShortArray, out: ShortArray, espejo: Boolean = false): Int {
    var n = 0
    var t = 0
    while (t + 2 < tri.size) {
      val a = tri[t].toInt() and 0xffff; val b = tri[t + 1].toInt() and 0xffff; val c = tri[t + 2].toInt() and 0xffff
      val cr = (P[2 * b] - P[2 * a]) * (P[2 * c + 1] - P[2 * a + 1]) - (P[2 * b + 1] - P[2 * a + 1]) * (P[2 * c] - P[2 * a])
      if (if (espejo) cr <= 0f else cr >= 0f) { out[n] = tri[t]; out[n + 1] = tri[t + 1]; out[n + 2] = tri[t + 2]; n += 3 }
      t += 3
    }
    if (2 * n < tri.size) { System.arraycopy(tri, 0, out, 0, tri.size); return tri.size }
    return n
  }

  // ---------------------------------------------------------------- cuello provisional (revisión 3b1d13e4-4)

  /** Línea de la mandíbula, de una oreja a la otra pasando por el mentón (152). */
  val MANDIBULA = intArrayOf(172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397)
  /** Filas del cuello en radios del óvalo bajo la mandíbula: opaca hasta CUELLO_OPACO, se funde hasta CUELLO_FIN. */
  // Solo la sombra de la mandíbula (revisión 32d87a12-1): debajo sigue la piel real recoloreada al tono del avatar.
  const val CUELLO_OPACO = 0.12
  const val CUELLO_FIN = 0.25
  val N_CUELLO = 3 * MANDIBULA.size

  /**
   * Cuello del avatar mientras no haya cuerpo: 3 filas de la mandíbula hacia abajo (la fila 0 un poco por dentro de la
   * cara para solapar). Sirve igual para los puntos en vivo (posiciones) y para los de la foto (uv). `out` = 2·N_CUELLO.
   */
  fun cuello(pts: FloatArray, out: FloatArray) {
    var cx = 0.0; var cy = 0.0
    for (k in OVALO) { cx += pts[2 * k]; cy += pts[2 * k + 1] }
    cx /= OVALO.size; cy /= OVALO.size
    var r = 0.0
    for (k in OVALO) r += hypot(pts[2 * k] - cx, pts[2 * k + 1] - cy)
    r /= OVALO.size
    var ax = (pts[2 * 152] - pts[2 * 10]).toDouble(); var ay = (pts[2 * 152 + 1] - pts[2 * 10 + 1]).toDouble()
    val al = hypot(ax, ay).takeIf { it > 1e-6 } ?: 1.0
    ax /= al; ay /= al // hacia abajo
    val n = MANDIBULA.size
    val mx = pts[2 * 152].toDouble(); val my = pts[2 * 152 + 1].toDouble()
    for (j in 0 until n) {
      val k = MANDIBULA[j]
      val x = pts[2 * k] + (cx - pts[2 * k]) * 0.06; val y = pts[2 * k + 1] + (cy - pts[2 * k + 1]) * 0.06
      out[2 * j] = x.toFloat(); out[2 * j + 1] = y.toFloat()
      // el cuello es más estrecho que la mandíbula: hacia la vertical del mentón
      val lx = x - mx; val ly = y - my
      val lat = lx * -ay + ly * ax // componente lateral
      for ((fila, prof) in listOf(1 to CUELLO_OPACO, 2 to CUELLO_FIN)) {
        val estrecha = 0.62
        val bx = mx + (-ay) * lat * estrecha + ax * prof * r
        val by = my + ax * lat * estrecha + ay * prof * r
        out[2 * (fila * n + j)] = bx.toFloat(); out[2 * (fila * n + j) + 1] = by.toFloat()
      }
    }
  }

  /** Alfa del cuello por vértice: opaco en las dos primeras filas, transparente en la última. */
  fun alfaCuello(): FloatArray = FloatArray(N_CUELLO) { v -> if (v < 2 * MANDIBULA.size) 1f else 0f }

  /** Triángulos del cuello: dos tiras entre las 3 filas. */
  fun triCuello(): ShortArray {
    val n = MANDIBULA.size
    val idx = ArrayList<Short>()
    for (f in 0 until 2) for (j in 0 until n - 1) {
      val a = f * n + j; val b = a + 1; val c = a + n; val d = c + 1
      idx.add(a.toShort()); idx.add(c.toShort()); idx.add(b.toShort())
      idx.add(b.toShort()); idx.add(c.toShort()); idx.add(d.toShort())
    }
    return idx.toShortArray()
  }
}

package expo.modules.avatarenvivo

/*
 * Avatar en vivo — geometría cámara ↔ puntos, Kotlin puro (revisión experta P0-2 y R8). Probada en MapeoCamaraTest.
 *
 *  - cropRect: CameraX recorta con el ViewPort 9:16 tanto el análisis (ImageProxy.cropRect) como la vista previa
 *    (TransformationInfo.cropRect). Si el detector mirase el búfer entero y el motor pintase otro recorte, los puntos
 *    caerían desplazados y con otra escala. Los dos usan ahora EL recorte.
 *  - Sincronía: la cámara llega antes que los puntos (la detección tarda 1–2 fotogramas). El motor guarda los últimos
 *    fotogramas de cámara y pinta el que tiene la marca de tiempo de los puntos.
 */
object MapeoCamara {

  /**
   * Transformación afín del búfer de análisis (ancho × alto, y hacia abajo) al «fotograma derecho»: recorta
   * [cl, ct, cw, ch] y gira `grados` en sentido horario. Devuelve [a, b, tx, c, d, ty] (x' = a·x + b·y + tx,
   * y' = c·x + d·y + ty, el orden de android.graphics.Matrix.setValues) y el tamaño derecho en `tam`.
   */
  fun afinDerecho(cl: Int, ct: Int, cw: Int, ch: Int, grados: Int, tam: IntArray): FloatArray {
    val g = ((grados % 360) + 360) % 360
    val girado = g == 90 || g == 270
    tam[0] = if (girado) ch else cw
    tam[1] = if (girado) cw else ch
    // primero se traslada el recorte al origen: (x − cl, y − ct); luego el giro horario dentro de cw × ch
    val (a, b, c, d, tx, ty) = when (g) {
      90 -> Seis(0f, -1f, 1f, 0f, ch.toFloat(), 0f)    // x' = ch − y, y' = x
      180 -> Seis(-1f, 0f, 0f, -1f, cw.toFloat(), ch.toFloat())
      270 -> Seis(0f, 1f, -1f, 0f, 0f, cw.toFloat())   // x' = y, y' = cw − x
      else -> Seis(1f, 0f, 0f, 1f, 0f, 0f)
    }
    // componer con la traslación del recorte
    val txT = tx - a * cl - b * ct
    val tyT = ty - c * cl - d * ct
    return floatArrayOf(a, b, txT, c, d, tyT)
  }

  private data class Seis(val a: Float, val b: Float, val c: Float, val d: Float, val tx: Float, val ty: Float)

  /** Recorte válido dentro del búfer (si no hay o es raro, el búfer entero): [l, t, w, h]. */
  fun recorteValido(l: Int, t: Int, r: Int, b: Int, ancho: Int, alto: Int): IntArray {
    val l2 = l.coerceIn(0, ancho); val t2 = t.coerceIn(0, alto)
    val r2 = r.coerceIn(l2, ancho); val b2 = b.coerceIn(t2, alto)
    return if (r2 - l2 < 2 || b2 - t2 < 2) intArrayOf(0, 0, ancho, alto) else intArrayOf(l2, t2, r2 - l2, b2 - t2)
  }

  /**
   * u_matTex del fondo SIN la matriz del SurfaceTexture (prueba real b1e69b3e: la cámara salía girada 90°). Con
   * CameraX ≥ 1.4 la superficie puede llevar la orientación de la cámara dentro de getTransformMatrix
   * (TransformationInfo.hasCameraTransform) y sumarle rotationDegrees la giraba dos veces. El contenido del búfer está
   * siempre en la orientación del sensor (la transformación es solo metadato), y en la textura OES el píxel (x, y) del
   * búfer está en (x/ancho, y/alto). Así que la cadena se calcula entera aquí, con la MISMA geometría que el detector
   * (afinDerecho con el recorte y el giro de la vista previa):
   *   (u, v) del cuadro lógico (v hacia abajo) → center-crop a la proporción lógica dentro del fotograma derecho de la
   *   vista previa → inversa de afinDerecho → píxel del búfer → coordenada de textura.
   * `recorte` = [l, t, w, h] en px del búfer, o null (entero). Devuelve mat4 en columna mayor.
   */
  fun matrizBuffer(
    bufAncho: Int, bufAlto: Int, rotacion: Int, lw: Int, lh: Int, recorte: IntArray?, m: FloatArray, espejoU: Boolean = false,
  ) {
    val bw = bufAncho.coerceAtLeast(1); val bh = bufAlto.coerceAtLeast(1)
    val r = recorte ?: intArrayOf(0, 0, bw, bh)
    val tam = IntArray(2)
    val af = afinDerecho(r[0], r[1], r[2], r[3], rotacion, tam)
    val tw = tam[0].toFloat(); val th = tam[1].toFloat()
    // zona visible del fotograma derecho: center-crop a lw:lh
    var vw = tw; var vh = th
    if (lw > 0 && lh > 0 && tw > 0f && th > 0f) {
      val al = lw.toFloat() / lh; val ar = tw / th
      if (ar > al) vw = th * al else vh = tw / al
    }
    val ox = (tw - vw) / 2f; val oy = (th - vh) / 2f
    // inversa de la afín [a b tx; c d ty] (un giro de 90° múltiplo: determinante ±1)
    val a = af[0]; val b = af[1]; val tx = af[2]; val c = af[3]; val d = af[4]; val ty = af[5]
    val det = a * d - b * c
    val ia = d / det; val ib = -b / det; val ic = -c / det; val id = a / det
    fun tex(u0: Float, v: Float, out: FloatArray) {
      val u = if (espejoU) 1f - u0 else u0
      val px = ox + u * vw; val py = oy + v * vh
      val x = ia * (px - tx) + ib * (py - ty); val y = ic * (px - tx) + id * (py - ty)
      out[0] = x / bw; out[1] = y / bh
    }
    val p0 = FloatArray(2); val pu = FloatArray(2); val pv = FloatArray(2)
    tex(0f, 0f, p0); tex(1f, 0f, pu); tex(0f, 1f, pv)
    java.util.Arrays.fill(m, 0f)
    m[0] = pu[0] - p0[0]; m[1] = pu[1] - p0[1]
    m[4] = pv[0] - p0[0]; m[5] = pv[1] - p0[1]
    m[12] = p0[0]; m[13] = p0[1]
    m[10] = 1f; m[15] = 1f
  }

  /**
   * u_matTex del fondo: (u, v) del cuadro lógico (v hacia abajo) → coordenada de textura del SurfaceTexture.
   * Cadena: recorte center-crop a la proporción lógica dentro del RECORTE de la vista previa (girado) → v hacia
   * arriba → giro antihorario `rotacion` alrededor del centro → recorte de la vista previa dentro del búfer →
   * matriz del SurfaceTexture `st` (columna mayor). `recorte` = [l, t, w, h] en px del búfer, o null (entero).
   */
  fun matrizTextura(
    bufAncho: Int, bufAlto: Int, rotacion: Int, lw: Int, lh: Int, recorte: IntArray?, st: FloatArray, m: FloatArray,
  ) {
    val k = (((rotacion % 360) + 360) % 360) / 90
    val par = k % 2 == 0
    val cl = recorte?.get(0) ?: 0; val ct = recorte?.get(1) ?: 0
    val cw = recorte?.get(2) ?: bufAncho; val ch = recorte?.get(3) ?: bufAlto
    val rw = (if (par) cw else ch).toFloat()
    val rh = (if (par) ch else cw).toFloat()
    var fx = 1f; var fy = 1f
    if (rw > 0f && rh > 0f && lw > 0 && lh > 0) {
      val ar = rw / rh
      val al = lw.toFloat() / lh.toFloat()
      if (ar > al) fx = al / ar else fy = ar / al
    }
    val co = when (k) { 0 -> 1f; 2 -> -1f; else -> 0f }
    val si = when (k) { 1 -> 1f; 3 -> -1f; else -> 0f }
    // A1: recorte y paso a «v hacia arriba»
    val a1 = fx; val b1 = 0f; val x1 = 0.5f - 0.5f * fx
    val c1 = 0f; val d1 = -fy; val y1 = 0.5f + 0.5f * fy
    // A2: giro antihorario alrededor del centro
    val a2 = co; val b2 = -si; val x2 = 0.5f - 0.5f * co + 0.5f * si
    val c2 = si; val d2 = co; val y2 = 0.5f - 0.5f * si - 0.5f * co
    // B = A2 ∘ A1
    val ba = a2 * a1 + b2 * c1; val bb = a2 * b1 + b2 * d1; val bx = a2 * x1 + b2 * y1 + x2
    val bc = c2 * a1 + d2 * c1; val bd = c2 * b1 + d2 * d1; val by = c2 * x1 + d2 * y1 + y2
    // AC: recorte de la vista previa en el búfer (s, t con t hacia arriba)
    val bw = bufAncho.coerceAtLeast(1).toFloat(); val bh = bufAlto.coerceAtLeast(1).toFloat()
    val sa = cw / bw; val sx = cl / bw
    val sd = ch / bh; val sy = 1f - (ct + ch) / bh
    val ca = sa * ba; val cb = sa * bb; val cx = sa * bx + sx
    val cc = sd * bc; val cd = sd * bd; val cy = sd * by + sy
    // A3: matriz del SurfaceTexture
    val a3 = st[0]; val b3 = st[4]; val x3 = st[12]
    val c3 = st[1]; val d3 = st[5]; val y3 = st[13]
    java.util.Arrays.fill(m, 0f)
    m[0] = a3 * ca + b3 * cc; m[4] = a3 * cb + b3 * cd; m[12] = a3 * cx + b3 * cy + x3
    m[1] = c3 * ca + d3 * cc; m[5] = c3 * cb + d3 * cd; m[13] = c3 * cx + d3 * cy + y3
    m[10] = 1f; m[15] = 1f
  }

  /** Diferencia máxima entre la marca de los puntos y la del fotograma pintado para considerarlos el mismo. */
  const val TOLERANCIA_NS = 25_000_000L

  /**
   * Hueco del anillo de fotogramas de cámara que corresponde a `objetivo` (marca de los puntos). `ts[i]` = marca del
   * hueco i (0 = vacío). Si ninguno está a menos de [TOLERANCIA_NS] (relojes distintos, puntos demasiado viejos o
   * sin marca), el más reciente (`ultimo`): nunca peor que antes.
   */
  fun elegirHueco(ts: LongArray, ultimo: Int, objetivo: Long): Int {
    if (objetivo == 0L) return ultimo
    var mejor = -1; var dMejor = Long.MAX_VALUE
    for (i in ts.indices) {
      if (ts[i] == 0L) continue
      val d = kotlin.math.abs(ts[i] - objetivo)
      if (d < dMejor) { dMejor = d; mejor = i }
    }
    return if (mejor >= 0 && dMejor <= TOLERANCIA_NS) mejor else ultimo
  }

  /**
   * Similitud (escala, giro y traslación) por mínimos cuadrados que lleva los puntos `de` a `a` (los dos 2·n):
   * a ≈ [p −q; q p]·de + t. `out` = [p, q, tx, ty]. Sirve para llevar la máscara de la cabeza (segmentada en un
   * fotograma) al fotograma que se pinta (revisión 3b1d13e4-1).
   */
  fun similitud(de: FloatArray, a: FloatArray, out: FloatArray) {
    val n = minOf(de.size, a.size) / 2
    var mx = 0.0; var my = 0.0; var nx = 0.0; var ny = 0.0
    for (i in 0 until n) { mx += de[2 * i]; my += de[2 * i + 1]; nx += a[2 * i]; ny += a[2 * i + 1] }
    mx /= n; my /= n; nx /= n; ny /= n
    var ss = 0.0; var sp = 0.0; var sq = 0.0
    for (i in 0 until n) {
      val sx = de[2 * i] - mx; val sy = de[2 * i + 1] - my
      val dx = a[2 * i] - nx; val dy = a[2 * i + 1] - ny
      ss += sx * sx + sy * sy; sp += sx * dx + sy * dy; sq += sx * dy - sy * dx
    }
    val p = if (ss > 1e-9) sp / ss else 1.0
    val q = if (ss > 1e-9) sq / ss else 0.0
    out[0] = p.toFloat(); out[1] = q.toFloat()
    out[2] = (nx - (p * mx - q * my)).toFloat(); out[3] = (ny - (q * mx + p * my)).toFloat()
  }

  /**
   * mat3 (columna mayor, para glUniformMatrix3fv) que lleva la uv del cuadro pintado (lw × lh) a la uv de la máscara
   * con la similitud `sim` en px: q = sim(p). Identidad si `sim` es null.
   */
  fun matrizDeMascara(sim: FloatArray?, lw: Int, lh: Int, m: FloatArray) {
    java.util.Arrays.fill(m, 0f)
    if (sim == null || lw <= 0 || lh <= 0) { m[0] = 1f; m[4] = 1f; m[8] = 1f; return }
    val p = sim[0]; val q = sim[1]
    val r = lw.toFloat() / lh
    m[0] = p; m[1] = q * r; m[2] = 0f
    m[3] = -q / r; m[4] = p; m[5] = 0f
    m[6] = sim[2] / lw; m[7] = sim[3] / lh; m[8] = 1f
  }

  /** Resultado de [mejorGiro]: el giro verdadero más probable del búfer, su error y el del segundo candidato. */
  class Orientacion(val giro: Int, val espejo: Boolean, val error: Float, val segundo: Float) {
    val clara: Boolean get() = error < 0.6f * segundo
  }

  /**
   * Autocomprobación de la orientación del fondo (prueba real b1e69b3e). `pintado` = miniatura w × h del fondo tal
   * y como se pinta con matrizBuffer(rotConf, espejoConf); `analisis` = miniatura del fotograma derecho del análisis,
   * del mismo instante. Para cada giro candidato R se predice el fondo pintado desde el análisis (cuadro → búfer por
   * la matriz configurada → fotograma derecho con R) y se mide 1 − correlación (insensible a la exposición). El fondo
   * está bien cuando el mejor es R = rotConf, sin espejo, y claro frente al segundo.
   */
  fun mejorGiro(
    pintado: FloatArray, analisis: FloatArray, w: Int, h: Int,
    bufAncho: Int, bufAlto: Int, recorte: IntArray?, rotConf: Int, espejoConf: Boolean, lw: Int, lh: Int,
  ): Orientacion {
    val m = FloatArray(16)
    matrizBuffer(bufAncho, bufAlto, rotConf, lw, lh, recorte, m, espejoConf)
    val r = recorte ?: intArrayOf(0, 0, bufAncho, bufAlto)
    val tam = IntArray(2)
    val res = ArrayList<Triple<Int, Boolean, Float>>()
    val b = FloatArray(w * h)
    // 8 hipótesis: 4 giros × búfer de la vista previa espejado o no respecto al del análisis (algunas frontales)
    for (g in intArrayOf(0, 90, 180, 270)) for (esp in booleanArrayOf(false, true)) {
      val af = afinDerecho(r[0], r[1], r[2], r[3], g, tam)
      for (y in 0 until h) for (x in 0 until w) {
        val u = (x + 0.5f) / w; val v = (y + 0.5f) / h
        val bx = (m[0] * u + m[4] * v + m[12]) * bufAncho; val by = (m[1] * u + m[5] * v + m[13]) * bufAlto
        val px0 = (af[0] * bx + af[1] * by + af[2]) / tam[0]; val py = (af[3] * bx + af[4] * by + af[5]) / tam[1]
        val px = if (esp) 1f - px0 else px0
        val sx = (px * w).toInt().coerceIn(0, w - 1); val sy = (py * h).toInt().coerceIn(0, h - 1)
        b[y * w + x] = analisis[sy * w + sx]
      }
      res.add(Triple(g, esp, 1f - correlacion(pintado, b)))
    }
    res.sortBy { it.third }
    return Orientacion(res[0].first, res[0].second, res[0].third, res[1].third)
  }

  /** ¿El fondo configurado está verificado? El mejor giro es el configurado, sin espejo, y claro. */
  fun verificada(o: Orientacion, rotConf: Int, espejoConf: Boolean): Boolean =
    o.clara && o.giro == rotConf && o.espejo == espejoConf

  private fun correlacion(a: FloatArray, b: FloatArray): Float {
    var ma = 0.0; var mb = 0.0
    for (i in a.indices) { ma += a[i]; mb += b[i] }
    ma /= a.size; mb /= b.size
    var sab = 0.0; var saa = 0.0; var sbb = 0.0
    for (i in a.indices) { val da = a[i] - ma; val db = b[i] - mb; sab += da * db; saa += da * da; sbb += db * db }
    return if (saa < 1e-9 || sbb < 1e-9) 0f else (sab / Math.sqrt(saa * sbb)).toFloat()
  }

  /** Corrección: con un resultado claro, el fondo pasa a pintarse con el giro y el espejo medidos. */
  fun corregir(rotActual: Int, espejoActual: Boolean, o: Orientacion): Pair<Int, Boolean> =
    if (o.clara) o.giro to o.espejo else rotActual to espejoActual
}

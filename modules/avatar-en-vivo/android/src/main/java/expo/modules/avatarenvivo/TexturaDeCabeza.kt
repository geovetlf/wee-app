package expo.modules.avatarenvivo

import expo.modules.avatarenvivo.Geometria.N_OVALO
import expo.modules.avatarenvivo.Geometria.OVALO
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/*
 * Textura de la cabeza del avatar (una vez, al cargar la foto del Perfil Weë). Prueba del dueño, 2026-12-14: alrededor
 * del avatar se veía el FONDO de su foto (estantería, ventana) y un halo borroso.
 *
 * La malla de [Intercambio] pinta, alrededor de la cara, un contorno con forma de cabeza. Lo que cae ahí en la foto es
 * pelo, orejas… o fondo. Aquí se separa (sin IA, coste 0) y lo que es FONDO dentro de la cabeza se RELLENA con el pelo
 * (o la piel) más cercano de la propia foto, así la cabeza del avatar es siempre «pelo coherente» y nunca estantería:
 *  1. Muestras: pelo y piel justo alrededor de la frente y en la cara; fondo, en una banda POR FUERA de la cabeza.
 *  2. Unos pocos colores representativos de cada lado (k-medias en RGB). Un color de «persona» que se parece demasiado
 *     a uno del fondo se descarta: en la duda, se rellena (un relleno no enseña la foto, el fondo sí).
 *  3. Cada píxel de la zona va al lado más cercano; se limpia la máscara (5 × 5: motas y huecos) y solo vale la persona que
 *     está unida a la cara (un trozo de estantería oscura suelto no cuenta).
 *  4. Relleno desde lo más cercano que sí es persona (búsqueda en anchura) y difuminado de lo rellenado.
 * Fuera de la zona no se toca nada (la malla no llega ahí).
 *
 * Kotlin puro sobre ARGB en IntArray: probado en TexturaDeCabezaTest.
 */
object TexturaDeCabeza {

  /** Hasta dónde se prepara la textura más allá del contorno opaco (cubre el borde que funde con margen). */
  const val MARGEN_ZONA = 0.16f
  /** Banda del fondo, por fuera de la zona: de MARGEN_ZONA a este factor extra. */
  const val BANDA_FONDO = 0.45f
  /** Dos colores a menos de esto (RGB, 0..255) se consideran el mismo: el de la persona se descarta. */
  const val DIST_AMBIGUA = 28.0

  class Resultado(
    /** Píxeles listos (ARGB, opacos en la zona). */
    val px: IntArray,
    /** Píxeles de la zona que eran fondo y se han rellenado. */
    val rellenados: Int,
    /** Píxeles de la zona que se conservan de la foto (persona). */
    val conservados: Int,
  )

  /**
   * Forma de la cabeza en una imagen, a partir de sus 468 puntos (px): para cada píxel, su radio relativo al óvalo
   * (`rho` = 1 en el borde de la cara) y el factor del contorno de la cabeza en esa dirección. Tabla de 720 ángulos.
   */
  class Forma(puntos: FloatArray) {
    val cx: Double
    val cy: Double
    private val ux: Double
    private val uy: Double
    private val radio = DoubleArray(BINS)
    private val contorno = DoubleArray(BINS)

    init {
      var x = 0.0; var y = 0.0
      for (k in OVALO) { x += puntos[2 * k]; y += puntos[2 * k + 1] }
      cx = x / N_OVALO; cy = y / N_OVALO
      var ax = (puntos[2 * 10] - puntos[2 * 152]).toDouble(); var ay = (puntos[2 * 10 + 1] - puntos[2 * 152 + 1]).toDouble()
      val al = hypot(ax, ay).takeIf { it > 1e-6 } ?: 1.0
      ax /= al; ay /= al
      ux = ax; uy = ay
      // vértices del óvalo por ángulo; el radio y el factor se interpolan entre los dos vecinos
      val ang = DoubleArray(N_OVALO); val rad = DoubleArray(N_OVALO); val fac = DoubleArray(N_OVALO)
      for (j in 0 until N_OVALO) {
        val k = OVALO[j]
        val dx = puntos[2 * k] - cx; val dy = puntos[2 * k + 1] - cy
        ang[j] = atan2(dy, dx); rad[j] = max(1.0, hypot(dx, dy))
        fac[j] = Intercambio.factorCabeza((dx * ux + dy * uy) / rad[j])
      }
      val orden = (0 until N_OVALO).sortedBy { ang[it] }
      for (b in 0 until BINS) {
        val a = -PI + (b + 0.5) * 2 * PI / BINS
        var i1 = orden.indexOfFirst { ang[it] >= a }
        if (i1 < 0) i1 = 0
        val j1 = orden[i1]; val j0 = orden[(i1 - 1 + N_OVALO) % N_OVALO]
        var a0 = ang[j0]; var a1 = ang[j1]
        if (a0 > a) a0 -= 2 * PI
        if (a1 < a) a1 += 2 * PI
        val f = if (a1 - a0 > 1e-9) (a - a0) / (a1 - a0) else 0.0
        radio[b] = rad[j0] + (rad[j1] - rad[j0]) * f
        contorno[b] = fac[j0] + (fac[j1] - fac[j0]) * f
      }
    }

    private fun bin(x: Double, y: Double): Int {
      val a = atan2(y - cy, x - cx)
      return min(BINS - 1, max(0, floor((a + PI) / (2 * PI) * BINS).toInt()))
    }

    /** Radio relativo al óvalo: ≤ 1 dentro de la cara. */
    fun rho(x: Double, y: Double): Double = hypot(x - cx, y - cy) / radio[bin(x, y)]

    /** Factor del contorno opaco de la cabeza en la dirección de (x, y). */
    fun contorno(x: Double, y: Double): Double = contorno[bin(x, y)]

    /** Coseno con «arriba» de la cara (1 encima de la frente, −1 en el mentón). */
    fun arriba(x: Double, y: Double): Double {
      val d = hypot(x - cx, y - cy).takeIf { it > 1e-6 } ?: return 0.0
      return ((x - cx) * ux + (y - cy) * uy) / d
    }

    /** Radio máximo (px) del óvalo en cualquier dirección. */
    fun radioMaximo(): Double = radio.max()

    fun contornoMaximo(): Double = contorno.max()

    companion object { const val BINS = 720 }
  }

  // códigos de la máscara
  private const val FUERA = 0
  private const val CARA = 1
  private const val ZONA = 2
  private const val PERSONA = 3
  private const val FONDO = 4
  /** Zona transparente (fuera de la foto, en el margen del lienzo, o PNG con transparencia): fondo sin clasificar. */
  private const val FONDO_FIJO = 5

  /** Prepara la textura: `px` ARGB de ancho × alto (no se modifica) y los 468 puntos de la cara en px de esa imagen. */
  fun preparar(px: IntArray, ancho: Int, alto: Int, puntos: FloatArray): Resultado {
    val out = px.copyOf()
    val f = Forma(puntos)
    val alcance = f.radioMaximo() * (f.contornoMaximo() + MARGEN_ZONA + BANDA_FONDO)
    val x0 = max(0, floor(f.cx - alcance).toInt()); val x1 = min(ancho - 1, ceil(f.cx + alcance).toInt())
    val y0 = max(0, floor(f.cy - alcance).toInt()); val y1 = min(alto - 1, ceil(f.cy + alcance).toInt())
    if (x1 <= x0 || y1 <= y0) return Resultado(out, 0, 0)
    val bw = x1 - x0 + 1; val bh = y1 - y0 + 1
    val m = IntArray(bw * bh)

    // 1) zonas y muestras
    val muestrasPelo = ArrayList<Int>(); val muestrasPiel = ArrayList<Int>(); val muestrasFondo = ArrayList<Int>()
    for (y in y0..y1) for (x in x0..x1) {
      val xd = x + 0.5; val yd = y + 0.5
      val r = f.rho(xd, yd)
      val c = f.contorno(xd, yd)
      val i = (y - y0) * bw + (x - x0)
      val col = px[y * ancho + x]
      val transparente = (col ushr 24) < 16
      when {
        r <= 1.0 -> {
          m[i] = CARA
          if (!transparente && r in 0.55..0.9 && (x + y) % 3 == 0) muestrasPiel.add(col)
        }
        r <= c + MARGEN_ZONA -> {
          m[i] = if (transparente) FONDO_FIJO else ZONA
          val t = f.arriba(xd, yd)
          if (!transparente && t > 0.35 && r < 1.0 + 0.3 * (c - 1.0) && (x + y) % 2 == 0) muestrasPelo.add(col)
        }
        else -> {
          m[i] = FUERA
          if (!transparente && r <= c + MARGEN_ZONA + BANDA_FONDO && f.arriba(xd, yd) > -0.35 && (x + y) % 2 == 0) muestrasFondo.add(col)
        }
      }
    }

    // 2) colores representativos
    val fondo = kMedias(muestrasFondo, 4).map { it.first }
    // El color principal del pelo nunca se descarta (si no, una melena que sale de la banda del fondo se rellenaría
    // con piel); los demás colores de la persona, si se confunden con el fondo, sí.
    val pelo = kMedias(muestrasPelo, 3)
    val principal = pelo.maxByOrNull { it.second }?.first
    val persona = (pelo.map { it.first } + kMedias(muestrasPiel, 2).map { it.first })
      .filter { p -> p == principal || fondo.none { b -> dist(p, b) < DIST_AMBIGUA } }

    // 3) clasificación de la zona
    for (i in m.indices) {
      if (m[i] != ZONA) continue
      val col = px[(y0 + i / bw) * ancho + x0 + i % bw]
      val dp = persona.minOfOrNull { dist(col, it) } ?: Double.MAX_VALUE
      val df = fondo.minOfOrNull { dist(col, it) } ?: Double.MAX_VALUE
      m[i] = if (dp <= df) PERSONA else FONDO // empate: persona (el color principal del pelo)
    }
    mayoria(m, bw, bh)
    unirALaCara(m, bw, bh)
    for (i in m.indices) if (m[i] == FONDO_FIJO) m[i] = FONDO

    // 4) relleno desde la persona más cercana (o, si no queda persona, desde el borde de la cara)
    var conservados = 0
    val cola = IntArray(bw * bh)
    var cab = 0; var fin = 0
    for (i in m.indices) if (m[i] == PERSONA) { cola[fin++] = i; conservados++ }
    if (fin == 0) {
      for (i in m.indices) if (m[i] == CARA && tocaA(m, bw, bh, i, FONDO)) cola[fin++] = i
    }
    val rellenado = BooleanArray(bw * bh)
    var rellenados = 0
    while (cab < fin) {
      val i = cola[cab++]
      val col = out[(y0 + i / bw) * ancho + x0 + i % bw]
      val x = i % bw; val y = i / bw
      for (d in 0 until 4) {
        val nx = x + DX[d]; val ny = y + DY[d]
        if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue
        val n = ny * bw + nx
        if (m[n] != FONDO || rellenado[n]) continue
        rellenado[n] = true
        out[(y0 + ny) * ancho + x0 + nx] = col
        rellenados++
        cola[fin++] = n
      }
    }
    if (rellenados > 0) {
      repeat(2) { difuminar(out, ancho, x0, y0, bw, bh, rellenado) }
    }
    return Resultado(out, rellenados, conservados)
  }

  /** Foto puesta en un lienzo más grande (transparente fuera) para que la cabeza entera quepa: `puntos` ya movidos. */
  class Lienzo(val px: IntArray, val ancho: Int, val alto: Int, val puntos: FloatArray)

  /**
   * Revisión experta A: en un retrato ajustado (el pelo toca el borde) la cúpula de la cabeza se sale de la foto y sus
   * uv se aplastaban contra la fila 0 (franja estirada). Se amplía el lienzo con un margen transparente lo justo para
   * que quepa la zona de la cabeza; [preparar] rellena esa parte con el pelo de la foto.
   */
  fun conMargen(px: IntArray, ancho: Int, alto: Int, puntos: FloatArray): Lienzo {
    val f = Forma(puntos)
    val alc = f.radioMaximo() * (f.contornoMaximo() + MARGEN_ZONA + 0.02)
    val izq = max(0, ceil(alc - f.cx).toInt()); val arr = max(0, ceil(alc - f.cy).toInt())
    val der = max(0, ceil(f.cx + alc - ancho).toInt()); val aba = max(0, ceil(f.cy + alc - alto).toInt())
    val w2 = ancho + izq + der; val h2 = alto + arr + aba
    val p2 = FloatArray(puntos.size) { i -> puntos[i] + if (i % 2 == 0) izq else arr }
    if (izq == 0 && arr == 0 && der == 0 && aba == 0) return Lienzo(px, ancho, alto, p2)
    val out = IntArray(w2 * h2) // 0 = transparente
    for (y in 0 until alto) System.arraycopy(px, y * ancho, out, (y + arr) * w2 + izq, ancho)
    return Lienzo(out, w2, h2, p2)
  }

  private val DX = intArrayOf(1, -1, 0, 0)
  private val DY = intArrayOf(0, 0, 1, -1)

  private fun tocaA(m: IntArray, bw: Int, bh: Int, i: Int, valor: Int): Boolean {
    val x = i % bw; val y = i / bw
    for (d in 0 until 4) {
      val nx = x + DX[d]; val ny = y + DY[d]
      if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue
      if (m[ny * bw + nx] == valor) return true
    }
    return false
  }

  /** Limpieza 5 × 5 entre PERSONA y FONDO dentro de la zona: quita motas de persona y tapa huecos del pelo. */
  private fun mayoria(m: IntArray, bw: Int, bh: Int) {
    val integral = IntArray((bw + 1) * (bh + 1))
    val zona = IntArray((bw + 1) * (bh + 1))
    for (y in 0 until bh) {
      var fila = 0; var filaZ = 0
      for (x in 0 until bw) {
        val v = m[y * bw + x]
        if (v == PERSONA) fila++
        if (v == PERSONA || v == FONDO) filaZ++
        integral[(y + 1) * (bw + 1) + x + 1] = integral[y * (bw + 1) + x + 1] + fila
        zona[(y + 1) * (bw + 1) + x + 1] = zona[y * (bw + 1) + x + 1] + filaZ
      }
    }
    fun suma(a: IntArray, xa: Int, ya: Int, xb: Int, yb: Int) =
      a[(yb + 1) * (bw + 1) + xb + 1] - a[ya * (bw + 1) + xb + 1] - a[(yb + 1) * (bw + 1) + xa] + a[ya * (bw + 1) + xa]
    val nuevo = m.copyOf()
    for (y in 0 until bh) for (x in 0 until bw) {
      val i = y * bw + x
      if (m[i] != PERSONA && m[i] != FONDO) continue
      val xa = max(0, x - 2); val xb = min(bw - 1, x + 2); val ya = max(0, y - 2); val yb = min(bh - 1, y + 2)
      val p = suma(integral, xa, ya, xb, yb); val z = suma(zona, xa, ya, xb, yb)
      // Solo se corrige lo que está claro (motas sueltas y huecos dentro del pelo); el borde se queda como estaba.
      if (m[i] == PERSONA && 10 * p < 3 * z) nuevo[i] = FONDO
      else if (m[i] == FONDO && 10 * p > 8 * z) nuevo[i] = PERSONA
    }
    System.arraycopy(nuevo, 0, m, 0, m.size)
  }

  /** La persona que no está unida a la cara (4-vecindad) pasa a fondo. */
  private fun unirALaCara(m: IntArray, bw: Int, bh: Int) {
    val visto = BooleanArray(m.size)
    val cola = IntArray(m.size)
    var cab = 0; var fin = 0
    for (i in m.indices) if (m[i] == CARA) { visto[i] = true; cola[fin++] = i }
    while (cab < fin) {
      val i = cola[cab++]
      val x = i % bw; val y = i / bw
      for (d in 0 until 4) {
        val nx = x + DX[d]; val ny = y + DY[d]
        if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue
        val n = ny * bw + nx
        if (visto[n] || m[n] != PERSONA) continue
        visto[n] = true; cola[fin++] = n
      }
    }
    for (i in m.indices) if (m[i] == PERSONA && !visto[i]) m[i] = FONDO
  }

  /** Caja 5 × 5 solo sobre lo rellenado (las rayas del relleno se vuelven textura suave). */
  private fun difuminar(px: IntArray, ancho: Int, x0: Int, y0: Int, bw: Int, bh: Int, sel: BooleanArray) {
    val copia = IntArray(bw * bh) { i -> px[(y0 + i / bw) * ancho + x0 + i % bw] }
    for (y in 0 until bh) for (x in 0 until bw) {
      val i = y * bw + x
      if (!sel[i]) continue
      var r = 0; var g = 0; var b = 0; var n = 0
      for (yy in max(0, y - 2)..min(bh - 1, y + 2)) for (xx in max(0, x - 2)..min(bw - 1, x + 2)) {
        val c = copia[yy * bw + xx]
        if ((c ushr 24) < 16) continue // fuera de la foto (lienzo con margen): no oscurece el borde
        r += (c shr 16) and 0xff; g += (c shr 8) and 0xff; b += c and 0xff; n++
      }
      if (n == 0) continue
      px[(y0 + y) * ancho + x0 + x] = (0xff shl 24) or ((r / n) shl 16) or ((g / n) shl 8) or (b / n)
    }
  }

  private fun dist(a: Int, b: Int): Double {
    val dr = ((a shr 16) and 0xff) - ((b shr 16) and 0xff)
    val dg = ((a shr 8) and 0xff) - ((b shr 8) and 0xff)
    val db = (a and 0xff) - (b and 0xff)
    return Math.sqrt((dr * dr + dg * dg + db * db).toDouble())
  }

  /** k-medias en RGB (determinista: semillas repartidas por luminancia). Devuelve (color ARGB, muestras). */
  internal fun kMedias(muestras: List<Int>, k: Int): List<Pair<Int, Int>> {
    if (muestras.isEmpty()) return emptyList()
    val paso = max(1, muestras.size / 3000)
    val s = muestras.filterIndexed { i, _ -> i % paso == 0 }
      .sortedBy { c -> 3 * ((c shr 16) and 0xff) + 6 * ((c shr 8) and 0xff) + (c and 0xff) }
    val n = min(k, s.size)
    val cr = DoubleArray(n); val cg = DoubleArray(n); val cb = DoubleArray(n)
    for (j in 0 until n) {
      val c = s[((j + 0.5) * s.size / n).toInt().coerceAtMost(s.size - 1)]
      cr[j] = ((c shr 16) and 0xff).toDouble(); cg[j] = ((c shr 8) and 0xff).toDouble(); cb[j] = (c and 0xff).toDouble()
    }
    val sr = DoubleArray(n); val sg = DoubleArray(n); val sb = DoubleArray(n); val cu = IntArray(n)
    repeat(8) {
      java.util.Arrays.fill(sr, 0.0); java.util.Arrays.fill(sg, 0.0); java.util.Arrays.fill(sb, 0.0); java.util.Arrays.fill(cu, 0)
      for (c in s) {
        val r = ((c shr 16) and 0xff).toDouble(); val g = ((c shr 8) and 0xff).toDouble(); val b = (c and 0xff).toDouble()
        var mej = 0; var md = Double.MAX_VALUE
        for (j in 0 until n) {
          val d = (r - cr[j]) * (r - cr[j]) + (g - cg[j]) * (g - cg[j]) + (b - cb[j]) * (b - cb[j])
          if (d < md) { md = d; mej = j }
        }
        sr[mej] += r; sg[mej] += g; sb[mej] += b; cu[mej]++
      }
      for (j in 0 until n) if (cu[j] > 0) { cr[j] = sr[j] / cu[j]; cg[j] = sg[j] / cu[j]; cb[j] = sb[j] / cu[j] }
    }
    return (0 until n).filter { cu[it] > 0 }.map { j ->
      Pair((0xff shl 24) or (cr[j].toInt().coerceIn(0, 255) shl 16) or (cg[j].toInt().coerceIn(0, 255) shl 8) or cb[j].toInt().coerceIn(0, 255), cu[j])
    }
  }
}

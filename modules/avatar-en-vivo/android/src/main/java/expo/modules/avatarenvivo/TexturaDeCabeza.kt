package expo.modules.avatarenvivo

import expo.modules.avatarenvivo.Geometria.N_OVALO
import expo.modules.avatarenvivo.Geometria.OVALO
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin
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
    val ux: Double
    val uy: Double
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
    // 5) Revisión experta (P0): el relleno por color copia el borde del pelo en rayas. Donde se puede, cada píxel
    //    rellenado toma un trozo REAL de pelo, reflejado hacia dentro sobre el borde de la cabeza: textura de rizo.
    //    El relleno por color queda solo donde no hay pelo que reflejar, y solo eso se difumina.
    val banda = BANDA_REFLEJO * f.radioMaximo()
    val fuente = IntArray(2)
    val esPelo = { x: Int, y: Int ->
      x in x0..x1 && y in y0..y1 && m[(y - y0) * bw + (x - x0)] == PERSONA && f.rho(x + 0.5, y + 0.5) > 1.0
    }
    for (i in m.indices) {
      if (!rellenado[i]) continue
      val x = x0 + i % bw; val y = y0 + i / bw
      if (fuenteReflejada(f, x, y, banda, esPelo, null, fuente)) {
        out[y * ancho + x] = px[fuente[1] * ancho + fuente[0]] or (0xff shl 24)
        rellenado[i] = false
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

  /** Grosor (en radios del óvalo) de la banda de pelo de la que se toman los trozos reflejados. */
  const val BANDA_REFLEJO = 0.15

  /**
   * Trozo real de pelo para (x, y): se recorre el rayo desde (x, y) hacia el centro de la cara hasta el primer píxel de
   * pelo B (`esPelo`) y se toma el que está a la misma profundidad por DENTRO de B (reflejo), plegado a una banda de
   * `banda` px y con un desfase tangencial estable de ±4 px (sin patrones repetidos). false si el rayo llega a la cara
   * sin encontrar pelo, o si `alEntrar` (opcional) dice que el primer píxel dentro de la foto no es pelo.
   */
  fun fuenteReflejada(
    f: Forma, x: Int, y: Int, banda: Double, esPelo: (Int, Int) -> Boolean, alEntrar: ((Int, Int) -> Boolean?)?, out: IntArray,
    ruido: (Int, Int) -> Double = ::ruidoSuave,
  ): Boolean {
    val px = x + 0.5; val py = y + 0.5
    val dx = px - f.cx; val dy = py - f.cy
    val d = hypot(dx, dy)
    if (d < 2.0) return false
    val ux = dx / d; val uy = dy / d
    var t = 0.0
    var bx = 0; var by = 0
    var encontrado = false
    var dentroVisto = false
    while (t < d) {
      t += 1.0
      val qx = px - ux * t; val qy = py - uy * t
      if (f.rho(qx, qy) <= 1.0) return false
      val ix = floor(qx).toInt(); val iy = floor(qy).toInt()
      if (alEntrar != null && !dentroVisto) {
        val r = alEntrar(ix, iy)
        if (r != null) { dentroVisto = true; if (!r) return false }
      }
      if (esPelo(ix, iy)) { bx = ix; by = iy; encontrado = true; break }
    }
    if (!encontrado) return false
    val b2 = max(2.0, banda)
    val pliegue = floor(t / b2).toInt()
    var s = t % (2 * b2)
    if (s > b2) s = 2 * b2 - s
    // desfase tangencial SUAVE (revisión b3b98c97): ruido de valor por bloques de 8 px interpolado, más un salto por
    // pliegue para que los reflejos sucesivos no repitan el mismo trozo (anillos). Por píxel daba «arena».
    val jt = ruido(x, y) * 4.0 + pliegue * 5.0
    val sx = floor(bx + 0.5 - ux * s - uy * jt).toInt(); val sy = floor(by + 0.5 - uy * s + ux * jt).toInt()
    return when {
      esPelo(sx, sy) -> { out[0] = sx; out[1] = sy; true }
      else -> { out[0] = bx; out[1] = by; true } // al menos el pelo del borde (nunca fondo)
    }
  }

  private fun hashBloque(bx: Int, by: Int): Double = (((bx * 73856093) xor (by * 19349663)) and 0xffff) / 65535.0 * 2 - 1

  /** Ruido de valor −1..1 por bloques de 8 px, interpolado bilinealmente (continuo de un píxel al siguiente). */
  fun ruidoSuave(x: Int, y: Int): Double {
    val fx = x / 8.0; val fy = y / 8.0
    val bx = floor(fx).toInt(); val by = floor(fy).toInt()
    val tx = fx - bx; val ty = fy - by
    val a = hashBloque(bx, by) * (1 - tx) + hashBloque(bx + 1, by) * tx
    val b = hashBloque(bx, by + 1) * (1 - tx) + hashBloque(bx + 1, by + 1) * tx
    return a * (1 - ty) + b * ty
  }

  /**
   * Foto ya recortada por su segmentación y puesta en el lienzo con margen: si el pelo TOCA el borde de la foto
   * (retrato ajustado), la cabeza sigue fuera de ella; se completa el margen dentro del contorno de la cabeza con
   * trozos de pelo reflejados. Si el pelo acaba antes del borde, no se inventa nada. `foto` = [izq, arr, ancho, alto]
   * de la foto dentro del lienzo. Devuelve los píxeles completados.
   */
  /** Desfase por píxel (el de antes de ec43d1c9): solo como control negativo de las pruebas de coherencia. */
  internal fun ruidoPorPixel(x: Int, y: Int): Double = (((((x * 73856093) xor (y * 19349663)) and 0xff) % 9) - 4.0) / 4.0

  /**
   * Nuca (revisión ec43d1c9-475a05a2-017eb9ee-1): copia de la textura con el óvalo de la cara relleno con pelo
   * reflejado hacia DENTRO desde el anillo de pelo (rayo del centro hacia fuera hasta el primer pelo; la profundidad
   * se pliega en la banda de pelo, con el mismo desfase suave). Sirve para pintar la cabeza entera de espaldas sin la
   * cara y sin un hueco en medio. Si casi no hay pelo (foto calva), el óvalo se rellena con `piel`.
   * Devuelve cuántos píxeles del óvalo salieron de pelo.
   */
  fun rellenarOvaloConPelo(px: IntArray, ancho: Int, alto: Int, puntos: FloatArray, piel: Int, cat: ByteArray? = null): Int {
    val f = Forma(puntos)
    val src = px.copyOf()
    val rmax = f.radioMaximo()
    val banda = max(2.0, BANDA_REFLEJO * rmax)
    // Revisión 25ccf21a-1: pelo DE VERDAD. Con las categorías de la foto, solo PELO (nunca el cuello, la barba de
    // piel ni las orejas, que también son opacos); sin ellas, solo lo de la mitad de arriba de la cabeza.
    val conCat = cat != null && cat.size == ancho * alto
    val pelo = BooleanArray(ancho * alto)
    for (y in 0 until alto) for (x in 0 until ancho) {
      val i = y * ancho + x
      if ((src[i] ushr 24) < 200 || f.rho(x + 0.5, y + 0.5) <= BORDE_NUCA) continue
      pelo[i] = if (conCat) cat!![i].toInt() == MascaraDeCabeza.PELO else f.arriba(x + 0.5, y + 0.5) > 0.15
    }
    val x0 = max(0, (f.cx - 1.1 * rmax).toInt()); val x1 = min(ancho - 1, (f.cx + 1.1 * rmax).toInt())
    val y0 = max(0, (f.cy - 1.1 * rmax).toInt()); val y1 = min(alto - 1, (f.cy + 1.1 * rmax).toInt())
    val dentro = IntArray((x1 - x0 + 1).coerceAtLeast(0) * (y1 - y0 + 1).coerceAtLeast(0))
    val origen = IntArray(dentro.size)
    var nd = 0
    var conPelo = 0
    // «arriba» de la cara: los rayos sin categorías se limitan a ±75° de ahí (nunca hacia la barbilla)
    val ax = f.ux; val ay = f.uy
    val cos75 = cos(Math.toRadians(75.0))
    for (y in y0..y1) for (x in x0..x1) {
      if (f.rho(x + 0.5, y + 0.5) > BORDE_NUCA) continue
      val i = y * ancho + x
      dentro[nd] = i; origen[nd] = -1
      var dx = x + 0.5 - f.cx; var dy = y + 0.5 - f.cy
      var d = hypot(dx, dy)
      if (d < 1.0) { dx = ax; dy = ay; d = 1.0 }
      var ux = dx / d; var uy = dy / d
      if (!conCat && ux * ax + uy * ay < cos75) {
        // inclinar hacia arriba hasta el límite de 75°, por el lado del píxel
        val lado = if (ux * -ay + uy * ax >= 0) 1.0 else -1.0
        val s75 = sin(Math.toRadians(75.0))
        ux = ax * cos75 + (-ay) * s75 * lado; uy = ay * cos75 + ax * s75 * lado
      }
      var t = 0.0; var bx = -1; var by = -1
      for (intento in 0..1) {
        if (intento == 1) { if (bx >= 0) break; ux = ax; uy = ay; t = 0.0 }
        while (t < 2.5 * rmax) {
          t += 1.0
          val ix = floor(x + 0.5 + ux * t).toInt(); val iy = floor(y + 0.5 + uy * t).toInt()
          if (ix !in 0 until ancho || iy !in 0 until alto) break
          if (pelo[iy * ancho + ix]) { bx = ix; by = iy; break }
        }
      }
      if (bx >= 0) {
        val pl = floor(t / banda).toInt()
        var s = t % (2 * banda)
        if (s > banda) s = 2 * banda - s
        val jt = ruidoSuave(x, y) * 4.0 + pl * 5.0
        val sx = floor(bx + 0.5 + ux * s - uy * jt).toInt(); val sy = floor(by + 0.5 + uy * s + ux * jt).toInt()
        origen[nd] = if (sx in 0 until ancho && sy in 0 until alto && pelo[sy * ancho + sx]) sy * ancho + sx else by * ancho + bx
        conPelo++
      }
      nd++
    }
    val calva = nd == 0 || conPelo < 0.3 * nd
    val pielOpaca = piel or (0xff shl 24)
    for (k in 0 until nd) {
      val o = origen[k]
      px[dentro[k]] = if (calva || o < 0) pielOpaca else (src[o] or (0xff shl 24))
    }
    return if (calva) 0 else conPelo
  }

  /** Radio (en radios del óvalo) hasta donde llega la cara en la nuca; más allá empieza el pelo de la foto. */
  const val BORDE_NUCA = 1.05

  fun completarMargen(l: Lienzo, foto: IntArray, ruido: (Int, Int) -> Double = ::ruidoSuave): Int {
    val f = Forma(l.puntos)
    val (fx0, fy0, fw, fh) = foto
    val fx1 = fx0 + fw - 1; val fy1 = fy0 + fh - 1
    if (fx0 == 0 && fy0 == 0 && fw == l.ancho && fh == l.alto) return 0
    val enFoto = { x: Int, y: Int -> x in fx0..fx1 && y in fy0..fy1 }
    val esPelo = { x: Int, y: Int -> enFoto(x, y) && (l.px[y * l.ancho + x] ushr 24) >= 200 && f.rho(x + 0.5, y + 0.5) > 1.0 }
    // el primer píxel de la foto que cruza el rayo tiene que ser (casi) pelo: si no, el pelo no tocaba el borde
    val alEntrar = { x: Int, y: Int -> if (enFoto(x, y)) (l.px[y * l.ancho + x] ushr 24) >= 128 else null }
    val banda = BANDA_REFLEJO * f.radioMaximo()
    val fuente = IntArray(2)
    val copia = l.px.copyOf()
    var n = 0
    for (y in 0 until l.alto) for (x in 0 until l.ancho) {
      if (enFoto(x, y)) continue
      val xd = x + 0.5; val yd = y + 0.5
      val r = f.rho(xd, yd)
      if (r <= 1.0 || r > f.contorno(xd, yd) + Intercambio.BORDE + 0.02) continue
      if (fuenteReflejada(f, x, y, banda, esPelo, alEntrar, fuente, ruido)) {
        l.px[y * l.ancho + x] = copia[fuente[1] * l.ancho + fuente[0]]
        n++
      }
    }
    return n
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

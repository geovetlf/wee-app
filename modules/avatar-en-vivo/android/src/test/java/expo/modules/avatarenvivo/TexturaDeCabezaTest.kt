package expo.modules.avatarenvivo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.sqrt

/*
 * Prueba del dueño (2026-12-14): alrededor del avatar salían la estantería y la ventana de su foto. TexturaDeCabeza
 * sustituye por su propio pelo lo que es fondo dentro de la cabeza del avatar y no toca nada más.
 */
class TexturaDeCabezaTest {

  private val PIEL = rgb(212, 162, 132)
  private val PELO = rgb(46, 33, 27)
  private val PARED = rgb(214, 204, 182)
  private val LIBRO = rgb(150, 110, 70)
  private val VENTANA = rgb(180, 205, 232)

  private fun rgb(r: Int, g: Int, b: Int) = (0xff shl 24) or (r shl 16) or (g shl 8) or b

  private fun dist(a: Int, b: Int): Double {
    val dr = ((a shr 16) and 0xff) - ((b shr 16) and 0xff)
    val dg = ((a shr 8) and 0xff) - ((b shr 8) and 0xff)
    val db = (a and 0xff) - (b and 0xff)
    return sqrt((dr * dr + dg * dg + db * db).toDouble())
  }

  private fun ruido(x: Int, y: Int, c: Int): Int {
    val n = ((x * 73856093) xor (y * 19349663)) and 7
    return rgb(((c shr 16) and 0xff) - n, ((c shr 8) and 0xff) - n, (c and 0xff) - n)
  }

  private class Foto(val px: IntArray, val w: Int, val h: Int, val puntos: FloatArray, val forma: TexturaDeCabeza.Forma)

  /** Un retrato sintético: cara, pelo corto sobre la frente y, alrededor, pared con estantería y ventana. */
  private fun foto(pelo: Double = 0.45): Foto {
    val caso = Fixtures.leer("avatar-preparado-caso1.json").getJSONObject("salidaEsperada")
    val w = caso.getInt("ancho"); val h = caso.getInt("alto")
    val v = Fixtures.floats(caso.getJSONArray("vertices"))
    val puntos = v.copyOf(2 * Geometria.N_CARA)
    val f = TexturaDeCabeza.Forma(puntos)
    val px = IntArray(w * h) { i ->
      val x = i % w; val y = i / w
      val xd = x + 0.5; val yd = y + 0.5
      val r = f.rho(xd, yd)
      val c = when {
        r <= 1.0 -> PIEL
        f.arriba(xd, yd) > 0.15 && r <= 1.0 + pelo * (f.contorno(xd, yd) - 1.0) -> PELO
        x > w * 0.75 -> VENTANA
        (x / 40) % 3 == 0 -> LIBRO
        else -> PARED
      }
      ruido(x, y, c)
    }
    return Foto(px, w, h, puntos, f)
  }

  @Test
  fun dentroDeLaCabezaNoQuedaFondoDeLaFoto() {
    val ft = foto()
    val r = TexturaDeCabeza.preparar(ft.px, ft.w, ft.h, ft.puntos)
    assertTrue("se rellenó el fondo", r.rellenados > 1000)
    var fondo = 0; var total = 0
    for (y in 0 until ft.h) for (x in 0 until ft.w) {
      val xd = x + 0.5; val yd = y + 0.5
      val rho = ft.forma.rho(xd, yd)
      // todo lo que pinta la malla: hasta el borde que funde
      if (rho <= 1.0 || rho > ft.forma.contorno(xd, yd) + Intercambio.BORDE) continue
      total++
      val c = r.px[y * ft.w + x]
      if (listOf(PARED, LIBRO, VENTANA).any { dist(c, it) < 13.0 }) fondo++ // el ruido de la foto es < 13
    }
    assertTrue("hay zona", total > 1000)
    assertEquals("píxeles de fondo dentro de la cabeza", 0, fondo)
  }

  @Test
  fun noTocaLaCaraNiElPeloNiLoDeFuera() {
    val ft = foto()
    val r = TexturaDeCabeza.preparar(ft.px, ft.w, ft.h, ft.puntos)
    var cambiosCara = 0; var cambiosFuera = 0; var pelo = 0; var cambiosPelo = 0
    for (y in 0 until ft.h) for (x in 0 until ft.w) {
      val i = y * ft.w + x
      val xd = x + 0.5; val yd = y + 0.5
      val rho = ft.forma.rho(xd, yd)
      val cambia = r.px[i] != ft.px[i]
      when {
        rho <= 1.0 -> if (cambia) cambiosCara++
        rho > ft.forma.contorno(xd, yd) + TexturaDeCabeza.MARGEN_ZONA + 0.02 -> if (cambia) cambiosFuera++
        dist(ft.px[i], PELO) < 20 -> { pelo++; if (cambia) cambiosPelo++ }
      }
    }
    assertEquals("cara intacta", 0, cambiosCara)
    assertEquals("fuera de la cabeza intacto", 0, cambiosFuera)
    assertTrue("pelo de la foto casi intacto ($cambiosPelo de $pelo)", cambiosPelo < pelo * 0.03)
  }

  @Test
  fun elRellenoEsPeloNoPiel() {
    val ft = foto()
    val r = TexturaDeCabeza.preparar(ft.px, ft.w, ft.h, ft.puntos)
    // encima de la cabeza (donde la foto tenía pared) el relleno es del color del pelo
    var n = 0; var peloN = 0
    for (y in 0 until ft.h) for (x in 0 until ft.w) {
      val xd = x + 0.5; val yd = y + 0.5
      if (ft.forma.arriba(xd, yd) < 0.8) continue
      val rho = ft.forma.rho(xd, yd)
      val c = ft.forma.contorno(xd, yd)
      if (rho < 1.0 + 0.6 * (c - 1.0) || rho > c) continue
      n++
      if (dist(r.px[y * ft.w + x], PELO) < 30) peloN++
    }
    assertTrue("zona sobre la cabeza", n > 200)
    assertTrue("relleno de pelo ($peloN de $n)", peloN > n * 0.95)
  }

  @Test
  fun unaFotoSinFondoDistinguibleNoRompe() {
    // fondo del mismo color que el pelo: el pelo principal no se descarta y no se inventa nada raro
    val ft = foto()
    val px = IntArray(ft.px.size) { i ->
      val x = i % ft.w; val y = i / ft.w
      if (ft.forma.rho(x + 0.5, y + 0.5) <= 1.0) ft.px[i] else ruido(x, y, PELO)
    }
    val r = TexturaDeCabeza.preparar(px, ft.w, ft.h, ft.puntos)
    assertEquals(px.size, r.px.size)
    assertTrue(r.conservados > 0)
  }

  @Test
  fun retratoAjustadoSinFranjaEstirada() {
    // revisión experta A: la foto recortada justo por encima del pelo; la cúpula se sale de la imagen
    val ft = foto(pelo = 0.9)
    val f = ft.forma
    val corte = maxOf(0, (f.cy - 1.15 * f.radioMaximo()).toInt())
    val h = ft.h - corte
    val px = IntArray(ft.w * h) { i -> ft.px[(i / ft.w + corte) * ft.w + i % ft.w] }
    val pts = FloatArray(ft.puntos.size) { i -> if (i % 2 == 1) ft.puntos[i] - corte else ft.puntos[i] }
    val l = TexturaDeCabeza.conMargen(px, ft.w, h, pts)
    assertTrue("hay margen arriba", l.alto > h)
    val uv = Intercambio.uvs(l.puntos, l.ancho, l.alto)
    for (v in Geometria.N_CARA until Intercambio.C_DER) {
      assertTrue("uv sin aplastar en $v", uv[2 * v] > 0f && uv[2 * v] < 1f && uv[2 * v + 1] > 0f && uv[2 * v + 1] < 1f)
    }
    val r = TexturaDeCabeza.preparar(l.px, l.ancho, l.alto, l.puntos)
    // lo que pinta la malla por encima de la foto está relleno (opaco) y no es una sola fila repetida
    val lf = TexturaDeCabeza.Forma(l.puntos)
    var huecos = 0; val vistos = HashSet<Int>()
    val arr = l.puntos[1] - pts[1]
    for (y in 0 until arr.toInt()) for (x in 0 until l.ancho) {
      val rho = lf.rho(x + 0.5, y + 0.5)
      if (rho <= 1.0 || rho > lf.contorno(x + 0.5, y + 0.5) + Intercambio.BORDE) continue
      val c = r.px[y * l.ancho + x]
      if ((c ushr 24) < 255) huecos++
      vistos.add(c)
    }
    assertEquals("sin huecos transparentes dentro de la cabeza", 0, huecos)
    assertTrue("no es una franja de un color", vistos.size > 3)
  }

  // ---------------------------------------------------------------- revisión experta: rizos, no rayas

  /** Rizo sintético: pelo con un patrón de alta frecuencia (dos tonos) que depende de x e y. */
  /** Rizo sintético coherente: periodo de 8–14 px con transiciones suaves (autocorrelación a 1 px ≥ 0,8). */
  private fun rizo(x: Int, y: Int): Int {
    val v = 0.5 + 0.32 * Math.sin(2 * Math.PI * (x / 12.0 + y / 9.0)) + 0.18 * Math.sin(2 * Math.PI * (x / 14.0 - y / 11.0))
    val k = v.coerceIn(0.0, 1.0)
    return rgb((40 + 52 * k).toInt(), (28 + 38 * k).toInt(), (22 + 28 * k).toInt())
  }

  /** Varianza local (vecinos horizontales, los dos marcados) de los píxeles marcados. */
  private fun varianzaLocal(px: IntArray, w: Int, cuales: List<Int>): Double {
    var sum = 0.0; var n = 0
    val set = cuales.toHashSet()
    for (i in cuales) {
      // solo pares dentro del conjunto: el salto pelo→pared del borde no es «detalle»
      if (i % w == w - 1 || (i + 1) !in set) continue
      val d = dist(px[i], px[i + 1]); sum += d * d; n++
    }
    return if (n == 0) 0.0 else sum / n
  }

  /** Correlación (Pearson, luminancia) entre cada píxel y su vecino de la derecha. */
  private fun autocorrelacion(px: IntArray, w: Int, cuales: List<Int>): Double {
    fun lum(c: Int) = 0.3 * ((c shr 16) and 0xff) + 0.59 * ((c shr 8) and 0xff) + 0.11 * (c and 0xff)
    val set = cuales.toHashSet()
    val a = ArrayList<Double>(); val b = ArrayList<Double>()
    for (i in cuales) if (i % w != w - 1 && (i + 1) in set) { a.add(lum(px[i])); b.add(lum(px[i + 1])) }
    if (a.size < 10) return 0.0
    val ma = a.average(); val mb = b.average()
    var sab = 0.0; var saa = 0.0; var sbb = 0.0
    for (k in a.indices) { sab += (a[k] - ma) * (b[k] - mb); saa += (a[k] - ma) * (a[k] - ma); sbb += (b[k] - mb) * (b[k] - mb) }
    return if (saa < 1e-9 || sbb < 1e-9) 0.0 else sab / Math.sqrt(saa * sbb)
  }

  private class Rizado(val px: IntArray, val cat: ByteArray, val w: Int, val h: Int, val puntos: FloatArray, val f: TexturaDeCabeza.Forma)

  /** Cabeza rizada que toca el borde de arriba (recortada), fondo de pared con una barra NEGRA del color del pelo. */
  private fun rizado(): Rizado {
    val caso = Fixtures.leer("avatar-preparado-caso1.json").getJSONObject("salidaEsperada")
    val w0 = caso.getInt("ancho"); val h0 = caso.getInt("alto")
    val v = Fixtures.floats(caso.getJSONArray("vertices"))
    val p0 = v.copyOf(2 * Geometria.N_CARA)
    val f0 = TexturaDeCabeza.Forma(p0)
    val corte = maxOf(0, (f0.cy - 1.3 * f0.radioMaximo()).toInt())
    val h = h0 - corte
    val puntos = FloatArray(p0.size) { i -> if (i % 2 == 1) p0[i] - corte else p0[i] }
    val f = TexturaDeCabeza.Forma(puntos)
    val px = IntArray(w0 * h); val cat = ByteArray(w0 * h)
    for (y in 0 until h) for (x in 0 until w0) {
      val xd = x + 0.5; val yd = y + 0.5
      val r = f.rho(xd, yd)
      val i = y * w0 + x
      when {
        r <= 1.0 -> { px[i] = PIEL; cat[i] = MascaraDeCabeza.PIEL_CARA.toByte() }
        f.arriba(xd, yd) > 0.1 && r <= 1.0 + 0.8 * (f.contorno(xd, yd) - 1.0) -> { px[i] = rizo(x, y); cat[i] = MascaraDeCabeza.PELO.toByte() }
        x in (f.cx + 1.45 * f.radioMaximo()).toInt()..(f.cx + 1.6 * f.radioMaximo()).toInt() -> px[i] = rgb(40, 28, 22) // estantería negra
        else -> px[i] = PARED
      }
    }
    return Rizado(px, cat, w0, h, puntos, f)
  }

  @Test
  fun elMargenSeCompletaConRizosYNoConRayas() {
    val z = rizado()
    val recortada = MascaraDeCabeza.recortarFoto(z.px, z.w, z.h, z.puntos, z.cat)!!
    val l = TexturaDeCabeza.conMargen(recortada, z.w, z.h, z.puntos)
    val izq = (l.puntos[0] - z.puntos[0]).toInt(); val arr = (l.puntos[1] - z.puntos[1]).toInt()
    assertTrue("hay margen arriba", arr > 0)
    val n = TexturaDeCabeza.completarMargen(l, intArrayOf(izq, arr, z.w, z.h))
    assertTrue("se completó el margen: $n", n > 500)
    val lf = TexturaDeCabeza.Forma(l.puntos)
    val completados = ArrayList<Int>(); val pelo = ArrayList<Int>()
    for (y in 0 until l.alto) for (x in 0 until l.ancho) {
      val i = y * l.ancho + x
      val enFoto = x >= izq && x < izq + z.w && y >= arr && y < arr + z.h
      if (!enFoto && (l.px[i] ushr 24) == 255) completados.add(i)
      if (enFoto && z.cat[(y - arr) * z.w + (x - izq)].toInt() == MascaraDeCabeza.PELO && lf.rho(x + 0.5, y + 0.5) < 1.3) pelo.add(i)
    }
    // sin «arena»: la autocorrelación a 1 px del relleno es ≥ 70 % de la del pelo (revisión b3b98c97); con el desfase
    // por píxel de antes (control negativo, en la misma prueba) queda < 40 %
    val cR = autocorrelacion(l.px, l.ancho, completados); val cP = autocorrelacion(l.px, l.ancho, pelo)
    assertTrue("el rizo sintético es coherente: $cP", cP >= 0.8)
    assertTrue("autocorrelación del relleno $cR ≥ 70 % de la del pelo $cP", cR >= 0.7 * cP)
    val ln = TexturaDeCabeza.conMargen(recortada, z.w, z.h, z.puntos)
    TexturaDeCabeza.completarMargen(ln, intArrayOf(izq, arr, z.w, z.h), TexturaDeCabeza::ruidoPorPixel)
    val cN = autocorrelacion(ln.px, ln.ancho, completados)
    assertTrue("control negativo (desfase por píxel) $cN < 40 % de $cP", cN < 0.4 * cP)
    val vRelleno = varianzaLocal(l.px, l.ancho, completados)
    val vPelo = varianzaLocal(l.px, l.ancho, pelo)
    assertTrue("varianza del relleno ${vRelleno.toInt()} ≥ 50 % de la del pelo ${vPelo.toInt()}", vRelleno >= 0.5 * vPelo)
  }

  @Test
  fun conSegmentacionLaEstanteriaNegraNoEsPelo() {
    val z = rizado()
    val recortada = MascaraDeCabeza.recortarFoto(z.px, z.w, z.h, z.puntos, z.cat)!!
    val x0 = (z.f.cx + 1.47 * z.f.radioMaximo()).toInt(); val x1 = (z.f.cx + 1.58 * z.f.radioMaximo()).toInt()
    var opacos = 0
    for (y in 0 until z.h) for (x in x0..x1) if ((recortada[y * z.w + x] ushr 24) > 0) opacos++
    assertEquals("píxeles de la barra negra conservados", 0, opacos)
  }

  @Test
  fun sinSegmentacionElRellenoTambienEsRizo() {
    val z = rizado()
    val l = TexturaDeCabeza.conMargen(z.px, z.w, z.h, z.puntos)
    val r = TexturaDeCabeza.preparar(l.px, l.ancho, l.alto, l.puntos)
    val lf = TexturaDeCabeza.Forma(l.puntos)
    val arr = (l.puntos[1] - z.puntos[1]).toInt()
    val rell = ArrayList<Int>()
    for (y in 0 until arr) for (x in 0 until l.ancho) {
      val rho = lf.rho(x + 0.5, y + 0.5)
      if (rho > 1.0 && rho <= lf.contorno(x + 0.5, y + 0.5)) rell.add(y * l.ancho + x)
    }
    assertTrue(rell.size > 200)
    val pelo = ArrayList<Int>()
    val izq = (l.puntos[0] - z.puntos[0]).toInt()
    for (y in arr until arr + z.h) for (x in izq until izq + z.w) {
      if (z.cat[(y - arr) * z.w + (x - izq)].toInt() == MascaraDeCabeza.PELO) pelo.add(y * l.ancho + x)
    }
    assertTrue("rizo y no rayas", varianzaLocal(r.px, l.ancho, rell) >= 0.5 * varianzaLocal(r.px, l.ancho, pelo))
  }

  @Test
  fun deEspaldasLaNucaEsPeloSinHuecoNiCara() {
    val z = rizado()
    val recortada = MascaraDeCabeza.recortarFoto(z.px, z.w, z.h, z.puntos, z.cat)!!
    val l = TexturaDeCabeza.conMargen(recortada, z.w, z.h, z.puntos)
    val nuca = l.px.copyOf()
    val n = TexturaDeCabeza.rellenarOvaloConPelo(nuca, l.ancho, l.alto, l.puntos, PIEL)
    assertTrue("pelo en el óvalo: $n", n > 0)
    val f = TexturaDeCabeza.Forma(l.puntos)
    var huecos = 0; var piel = 0; var total = 0
    for (y in 0 until l.alto) for (x in 0 until l.ancho) {
      if (f.rho(x + 0.5, y + 0.5) > 1.0) continue
      val c = nuca[y * l.ancho + x]
      total++
      if ((c ushr 24) < 255) huecos++
      if ((c and 0xffffff) == (PIEL and 0xffffff)) piel++
    }
    assertEquals("huecos en la nuca", 0, huecos)
    assertTrue("la cara no aparece: $piel de $total", piel < total / 50)
    // calva: sin pelo alrededor, el óvalo es piel del avatar (nunca transparente)
    val calva = IntArray(l.px.size) { i -> if (f.rho(i % l.ancho + 0.5, i / l.ancho + 0.5) <= 1.0) PIEL else 0 }
    assertEquals(0, TexturaDeCabeza.rellenarOvaloConPelo(calva, l.ancho, l.alto, l.puntos, PIEL))
    for (i in calva.indices) if (f.rho(i % l.ancho + 0.5, i / l.ancho + 0.5) <= 1.0) assertEquals(255, calva[i] ushr 24)
  }

  @Test
  fun laNucaNoTomaElCuelloNiLasOrejas() {
    val w = 400; val h = 480
    val p0 = Fixtures.floats(Fixtures.leer("avatar-preparado-caso1.json").getJSONObject("salidaEsperada").getJSONArray("vertices"))
    val f0 = TexturaDeCabeza.Forma(p0.copyOf(2 * Geometria.N_CARA))
    // la cara del caso, escalada y centrada en el lienzo
    val k = 110.0 / f0.radioMaximo()
    val puntos = FloatArray(2 * Geometria.N_CARA) { i -> if (i % 2 == 0) (200 + (p0[i] - f0.cx) * k).toFloat() else (220 + (p0[i] - f0.cy) * k).toFloat() }
    val f = TexturaDeCabeza.Forma(puntos)
    val CUELLO = rgb(230, 180, 150); val OREJA = rgb(225, 170, 140)
    val px = IntArray(w * h); val cat = ByteArray(w * h)
    for (y in 0 until h) for (x in 0 until w) {
      val xd = x + 0.5; val yd = y + 0.5; val i = y * w + x
      val r = f.rho(xd, yd); val up = f.arriba(xd, yd)
      when {
        r <= 1.0 -> { px[i] = PIEL; cat[i] = MascaraDeCabeza.PIEL_CARA.toByte() }
        r <= 1.35 && up > 0.0 -> { px[i] = rizo(x, y); cat[i] = MascaraDeCabeza.PELO.toByte() }
        r <= 1.2 && kotlin.math.abs(up) <= 0.3 -> { px[i] = OREJA; cat[i] = MascaraDeCabeza.PIEL_CARA.toByte() }
        up < -0.6 && kotlin.math.abs(xd - f.cx) < 0.45 * f.radioMaximo() -> { px[i] = CUELLO; cat[i] = MascaraDeCabeza.PIEL_CUERPO.toByte() }
      }
    }
    for (conCat in listOf(true, false)) {
      val nuca = px.copyOf()
      val n = TexturaDeCabeza.rellenarOvaloConPelo(nuca, w, h, puntos, PIEL, if (conCat) cat else null)
      assertTrue("pelo en la nuca ($conCat): $n", n > 0)
      var malos = 0
      for (i in nuca.indices) {
        if (f.rho(i % w + 0.5, i / w + 0.5) > 1.0) continue
        val c = nuca[i] and 0xffffff
        if (c == CUELLO and 0xffffff || c == OREJA and 0xffffff || c == PIEL and 0xffffff) malos++
      }
      assertEquals("nuca con cuello, orejas o cara (categorías: $conCat)", 0, malos)
    }
  }

  @Test
  fun prepararLaNucaEsRapida() {
    // presupuesto en el teléfono: < 600 ms con las dos texturas; aquí solo se registra (la JVM no es el Z Flip3)
    val z = rizado()
    val recortada = MascaraDeCabeza.recortarFoto(z.px, z.w, z.h, z.puntos, z.cat)!!
    val l = TexturaDeCabeza.conMargen(recortada, z.w, z.h, z.puntos)
    val t0 = System.nanoTime()
    TexturaDeCabeza.rellenarOvaloConPelo(l.px.copyOf(), l.ancho, l.alto, l.puntos, PIEL)
    println("nuca ${l.ancho}x${l.alto}: ${(System.nanoTime() - t0) / 1_000_000} ms")
  }
}

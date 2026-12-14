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
}

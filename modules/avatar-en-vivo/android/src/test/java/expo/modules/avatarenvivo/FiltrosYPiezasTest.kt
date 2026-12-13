package expo.modules.avatarenvivo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

/** Filtros de color (LUT horneada) y cargador genérico de piezas (lectura y colocación). */
class FiltrosYPiezasTest {

  // ---------------------------------------------------------------- filtros
  @Test
  fun elCatalogoTieneOriginalPrimeroYLosDiezFiltros() {
    val ids = FiltrosDeColor.CATALOGO.keys.toList()
    assertEquals(
      listOf("original", "natural", "dorado", "lima", "noche", "bn", "cine", "vintage", "vivo", "pastel", "verano"),
      ids,
    )
    assertTrue(FiltrosDeColor.de("original").esIdentidad)
    for (id in ids.drop(1)) assertFalse(id, FiltrosDeColor.de(id).esIdentidad)
  }

  @Test
  fun unIdDesconocidoEsOriginalNuncaUnError() {
    assertSame(FiltrosDeColor.de("original"), FiltrosDeColor.de("no-existe"))
    assertSame(FiltrosDeColor.de("original"), FiltrosDeColor.de(null))
  }

  @Test
  fun laLutDeOriginalEsLaIdentidad() {
    val n = 8
    val lut = FiltrosDeColor.hornearLut(FiltrosDeColor.de("original"), n)
    assertEquals(n * n * n * 4, lut.size)
    for (g in 0 until n) for (b in 0 until n) for (r in 0 until n) {
      val i = 4 * (g * n * n + b * n + r)
      val esperado = { c: Int -> Math.round(c * 255f / (n - 1)) }
      assertEquals(esperado(r), lut[i].toInt() and 255)
      assertEquals(esperado(g), lut[i + 1].toInt() and 255)
      assertEquals(esperado(b), lut[i + 2].toInt() and 255)
      assertEquals(255, lut[i + 3].toInt() and 255)
    }
  }

  @Test
  fun blancoYNegroDaGrisesYDoradoCalienta() {
    val s = FloatArray(3)
    FiltrosDeColor.aplicar(FiltrosDeColor.de("bn"), 0.8f, 0.3f, 0.1f, s)
    assertEquals(s[0], s[1], 1e-6f); assertEquals(s[1], s[2], 1e-6f)
    FiltrosDeColor.aplicar(FiltrosDeColor.de("dorado"), 0.5f, 0.5f, 0.5f, s)
    assertTrue("rojo > azul en un gris con Dorado", s[0] > s[2] + 0.05f)
    FiltrosDeColor.aplicar(FiltrosDeColor.de("noche"), 0.5f, 0.5f, 0.5f, s)
    assertTrue("azul > rojo en un gris con Noche", s[2] > s[0] + 0.05f)
  }

  @Test
  fun ningunFiltroSaleDeRango() {
    val s = FloatArray(3)
    for ((id, a) in FiltrosDeColor.CATALOGO) for (r in 0..4) for (g in 0..4) for (b in 0..4) {
      FiltrosDeColor.aplicar(a, r / 4f, g / 4f, b / 4f, s)
      for (c in s) assertTrue(id, c in 0f..1f)
    }
  }

  @Test
  fun vintageDesvaneceLosNegros() {
    val s = FloatArray(3)
    FiltrosDeColor.aplicar(FiltrosDeColor.de("vintage"), 0f, 0f, 0f, s)
    assertTrue(s.all { it > 0.05f })
  }

  // ---------------------------------------------------------------- piezas: lectura
  private fun pieza(vararg kv: Pair<String, Any?>) = mapOf("id" to "prueba", "tipo" to "cara", "imagen" to "file:///x.png", "ancla" to "ojos") + kv

  @Test
  fun leeUnaPiezaDeCaraConValoresPorDefecto() {
    val p = LectorDePiezas.leer(listOf(pieza())).single()
    assertEquals(TipoDePieza.CARA, p.tipo)
    assertEquals(AnclaDePieza.OJOS, p.ancla)
    assertEquals(0.5f, p.centroX); assertEquals(0.5f, p.centroY)
    assertEquals(1f, p.ancho); assertEquals(1f, p.opacidad)
  }

  @Test
  fun descartaLoQueNoValeSinRomper() {
    val l = LectorDePiezas.leer(listOf(
      "no es un mapa",
      pieza("id" to "Mal Id"),
      pieza("tipo" to "holograma"),
      pieza("imagen" to "  "),
      pieza("ancla" to "codo"),
      pieza("id" to "buena"),
      mapOf("id" to "marco-a", "tipo" to "marco", "imagen" to "file:///m1.png"),
      mapOf("id" to "marco-b", "tipo" to "marco", "imagen" to "file:///m2.png"),
    ))
    assertEquals(listOf("buena", "marco-a"), l.map { it.id })
    assertTrue(LectorDePiezas.leer(null).isEmpty())
  }

  @Test
  fun recortaNumerosYTopeDePiezas() {
    val p = LectorDePiezas.leer(listOf(pieza("ancho" to 99, "centro" to listOf(-1, 3), "opacidad" to Double.NaN))).single()
    assertEquals(4f, p.ancho); assertEquals(0f, p.centroX); assertEquals(1f, p.centroY); assertEquals(1f, p.opacidad)
    val muchas = (0 until 20).map { pieza("id" to "p$it") }
    assertEquals(LectorDePiezas.MAX_PIEZAS, LectorDePiezas.leer(muchas).size)
    val s = LectorDePiezas.leer(listOf(mapOf("id" to "s", "tipo" to "sticker", "imagen" to "file:///s.png"))).single()
    assertEquals(0.3f, s.ancho); assertEquals(AnclaDePieza.CABEZA, s.ancla)
  }

  // ---------------------------------------------------------------- piezas: colocación
  /** Una cara sintética: ojos en (300, 400) y (420, 400), mejillas a 360 ± 100, frente arriba. */
  private fun caraSintetica(girar: Double = 0.0): FloatArray {
    val U = FloatArray(2 * Geometria.N_CARA)
    fun pon(i: Int, x: Double, y: Double) {
      // gira alrededor de (360, 450)
      val dx = x - 360; val dy = y - 450
      U[2 * i] = (360 + dx * Math.cos(girar) - dy * Math.sin(girar)).toFloat()
      U[2 * i + 1] = (450 + dx * Math.sin(girar) + dy * Math.cos(girar)).toFloat()
    }
    for (i in 0 until Geometria.N_CARA) pon(i, 360.0, 450.0)
    pon(33, 300.0, 400.0); pon(133, 340.0, 400.0); pon(362, 380.0, 400.0); pon(263, 420.0, 400.0)
    pon(234, 260.0, 430.0); pon(454, 460.0, 430.0)
    pon(10, 360.0, 300.0); pon(151, 360.0, 340.0)
    return U
  }

  @Test
  fun unaPiezaDeOjosQuedaCentradaEntreLosOjosConElAnchoDeLaCara() {
    val p = LectorDePiezas.leer(listOf(pieza())).single()
    val q = FloatArray(8)
    assertTrue(ColocacionDePiezas.cara(caraSintetica(), p, 0.5f, 0f, q))
    val cx = (q[0] + q[2] + q[4] + q[6]) / 4; val cy = (q[1] + q[3] + q[5] + q[7]) / 4
    assertEquals(360f, cx, 1e-3f); assertEquals(400f, cy, 1e-3f)
    assertEquals(200f, q[2] - q[0], 1e-3f) // ancho de cara 200 px
    assertEquals(100f, q[5] - q[1], 1e-3f) // aspecto 0,5
  }

  @Test
  fun elCentroDeLaImagenCaeSobreElAnclaYGiraConLaCabeza() {
    // centro en la parte de abajo de la imagen (un sombrero apoyado en la coronilla)
    val p = LectorDePiezas.leer(listOf(pieza("ancla" to "coronilla", "centro" to listOf(0.5, 1.0)))).single()
    val q = FloatArray(8)
    assertTrue(ColocacionDePiezas.cara(caraSintetica(), p, 1f, 0f, q))
    assertEquals(300f, (q[5] + q[7]) / 2, 1e-3f) // el borde de abajo de la imagen sobre el punto 10
    assertTrue(q[1] < 300f)
    // cabeza inclinada 30°: el borde de arriba de la pieza se inclina igual
    val g = Math.toRadians(30.0)
    assertTrue(ColocacionDePiezas.cara(caraSintetica(g), p, 1f, 0f, q))
    val ang = Math.atan2((q[3] - q[1]).toDouble(), (q[2] - q[0]).toDouble())
    assertEquals(g, ang, 1e-3)
  }

  @Test
  fun sobreLaCabezaQuedaPorEncimaDeLaCoronillaYGirarDeLadoLaEstrecha() {
    val sobre = LectorDePiezas.leer(listOf(pieza("ancla" to "sobre-cabeza"))).single()
    val coron = LectorDePiezas.leer(listOf(pieza("ancla" to "coronilla"))).single()
    val a = FloatArray(8); val b = FloatArray(8)
    ColocacionDePiezas.cara(caraSintetica(), sobre, 1f, 0f, a)
    ColocacionDePiezas.cara(caraSintetica(), coron, 1f, 0f, b)
    assertEquals(60f, b[1] - a[1], 1e-3f) // 0,3 × 200 px más arriba
    ColocacionDePiezas.cara(caraSintetica(), coron, 1f, 60f, a)
    assertTrue(abs(a[2] - a[0]) < abs(b[2] - b[0]))
    assertNotEquals(a[0], b[0])
  }

  @Test
  fun stickerYMarcoEnElFotogramaDeSalida() {
    val s = LectorDePiezas.leer(listOf(mapOf("id" to "s", "tipo" to "sticker", "imagen" to "f", "posicion" to listOf(0.25, 0.75), "ancho" to 0.5))).single()
    val q = FloatArray(8)
    ColocacionDePiezas.sticker(s, 1f, 720, 1280, q)
    assertEquals(180f, (q[0] + q[6]) / 2, 1e-3f); assertEquals(960f, (q[1] + q[7]) / 2, 1e-3f)
    assertEquals(360f, q[2] - q[0], 1e-3f)
    ColocacionDePiezas.marco(720, 1280, q)
    assertEquals(listOf(0f, 0f, 720f, 0f, 0f, 1280f, 720f, 1280f), q.toList())
  }

  @Test
  fun sinPuntosSuficientesNoSeColoca() {
    val p = LectorDePiezas.leer(listOf(pieza())).single()
    assertFalse(ColocacionDePiezas.cara(FloatArray(10), p, 1f, 0f, FloatArray(8)))
    assertFalse(ColocacionDePiezas.cara(FloatArray(2 * Geometria.N_CARA), p, 1f, 0f, FloatArray(8)))
  }
}

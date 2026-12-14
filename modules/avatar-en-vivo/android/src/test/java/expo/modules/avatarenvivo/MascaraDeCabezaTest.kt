package expo.modules.avatarenvivo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.hypot

/*
 * Revisión experta P0-4/P0-5: la cabeza real se tapa por su segmentación (no por una cúpula fija) y la foto del
 * avatar se recorta por la suya. Escena sintética a partir de la cara del fixture (720×1280) reducida a la máscara.
 */
class MascaraDeCabezaTest {

  private class Escena(val cat: ByteArray, val w: Int, val h: Int, val puntos: FloatArray, val cx: Double, val cy: Double, val r: Double)

  /**
   * Máscara de categorías: óvalo = piel de la cara, un moño alto (pelo) hasta 2,6 radios por encima, cuerpo (ropa)
   * debajo, una mano (piel del cuerpo) a un lado y, lejos, una «cabeza» de pelo suelta que no es de esta persona.
   */
  private fun escena(escala: Float = 0.25f, moño: Double = 2.6): Escena {
    val caso = Fixtures.leer("avatar-preparado-caso1.json").getJSONObject("salidaEsperada")
    val w = (caso.getInt("ancho") * escala).toInt(); val h = (caso.getInt("alto") * escala).toInt()
    val v = Fixtures.floats(caso.getJSONArray("vertices"))
    val puntos = FloatArray(2 * Geometria.N_CARA) { v[it] * escala }
    var cx = 0.0; var cy = 0.0
    for (k in Geometria.OVALO) { cx += puntos[2 * k]; cy += puntos[2 * k + 1] }
    cx /= Geometria.OVALO.size; cy /= Geometria.OVALO.size
    var r = 0.0
    for (k in Geometria.OVALO) r += hypot(puntos[2 * k] - cx, puntos[2 * k + 1] - cy)
    r /= Geometria.OVALO.size
    val oval = FloatArray(2 * Geometria.OVALO.size) { i -> puntos[2 * Geometria.OVALO[i / 2] + i % 2] }
    val cat = ByteArray(w * h) { i ->
      val x = i % w + 0.5; val y = i / w + 0.5
      val c = when {
        MascaraDeCabeza.dentroDe(oval, x, y) -> MascaraDeCabeza.PIEL_CARA
        // moño: columna de pelo encima de la cabeza
        y < cy && y > cy - moño * r && kotlin.math.abs(x - cx) < 0.7 * r -> MascaraDeCabeza.PELO
        hypot(x - cx, y - cy) < 1.15 * r && y < cy + 0.2 * r -> MascaraDeCabeza.PELO
        y > cy + 1.3 * r -> MascaraDeCabeza.ROPA
        x < cx - 1.9 * r && x > cx - 2.5 * r && y > cy && y < cy + 0.6 * r -> MascaraDeCabeza.PIEL_CUERPO
        hypot(x - (w - 0.1 * w), y - 0.08 * h) < 0.5 * r -> MascaraDeCabeza.PELO
        else -> MascaraDeCabeza.FONDO
      }
      c.toByte()
    }
    return Escena(cat, w, h, puntos, cx, cy, r)
  }

  private fun l(out: ByteArray, i: Int) = out[2 * i].toInt() and 0xff
  private fun a(out: ByteArray, i: Int) = out[2 * i + 1].toInt() and 0xff

  @Test
  fun tapaLaCabezaRealEnteraConSuMoño() {
    val e = escena()
    val out = ByteArray(2 * e.w * e.h)
    MascaraDeCabeza.construir(e.cat, e.w, e.h, e.puntos, out)
    var sin = 0
    for (i in 0 until e.w * e.h) {
      val c = e.cat[i].toInt()
      val x = i % e.w + 0.5; val y = i / e.w + 0.5
      val deEsta = (c == MascaraDeCabeza.PELO || c == MascaraDeCabeza.PIEL_CARA) && hypot(x - e.cx, y - e.cy) < 2.75 * e.r // el moño llega a 2,69 r; la cabeza del rincón empieza a ~3 r
      if (deEsta && l(out, i) == 0) sin++
    }
    assertEquals("píxeles de la cabeza real sin tapar", 0, sin)
  }

  @Test
  fun noTapaLaEscenaNiElCuerpoNiOtraCabeza() {
    val e = escena()
    val out = ByteArray(2 * e.w * e.h)
    MascaraDeCabeza.construir(e.cat, e.w, e.h, e.puntos, out)
    val dT = kotlin.math.max(1, Math.round(MascaraDeCabeza.DILATA_TAPAR * e.r).toInt()) + 1
    var mal = 0; var lejos = 0
    for (i in 0 until e.w * e.h) {
      if (l(out, i) == 0) continue
      val c = e.cat[i].toInt()
      if (c == MascaraDeCabeza.PELO || c == MascaraDeCabeza.PIEL_CARA) {
        if (hypot(i % e.w - e.cx, i / e.w - e.cy) > 2.8 * e.r) lejos++ // la «cabeza» suelta del rincón
        continue
      }
      // lo demás tapado solo puede ser el borde de la dilatación junto a la cabeza
      var cerca = false
      for (yy in -dT..dT) for (xx in -dT..dT) {
        val x = i % e.w + xx; val y = i / e.w + yy
        if (x < 0 || y < 0 || x >= e.w || y >= e.h) continue
        val cc = e.cat[y * e.w + x].toInt()
        if (cc == MascaraDeCabeza.PELO || cc == MascaraDeCabeza.PIEL_CARA) cerca = true
      }
      if (!cerca) mal++
    }
    assertEquals("se tapó escena, ropa o mano lejos de la cabeza", 0, mal)
    assertEquals("se tapó la cabeza de otra persona", 0, lejos)
  }

  @Test
  fun laPlacaDelFondoNuncaRecibeLaCabeza() {
    val e = escena()
    val out = ByteArray(2 * e.w * e.h)
    MascaraDeCabeza.construir(e.cat, e.w, e.h, e.puntos, out)
    var fondoSeguro = 0
    for (i in 0 until e.w * e.h) {
      if (a(out, i) == 0) continue
      fondoSeguro++
      assertEquals("solo fondo alimenta la placa", MascaraDeCabeza.FONDO, e.cat[i].toInt())
      assertEquals("y nunca lo que se tapa", 0, l(out, i))
    }
    assertTrue(fondoSeguro > e.w * e.h / 4)
  }

  @Test
  fun sinCaraSeTapaSuCabezaYNoLaDeOtros() {
    val e = escena()
    val out = ByteArray(2 * e.w * e.h)
    val cab = MascaraDeCabeza.construir(e.cat, e.w, e.h, null, out, ultima = floatArrayOf(e.cx.toFloat(), e.cy.toFloat()))
    assertNotNull(cab)
    for (i in 0 until e.w * e.h) {
      val c = e.cat[i].toInt()
      val d = hypot(i % e.w + 0.5 - e.cx, i / e.w + 0.5 - e.cy)
      if ((c == MascaraDeCabeza.PELO || c == MascaraDeCabeza.PIEL_CARA) && d < 2.75 * e.r) assertEquals("su cabeza", 255, l(out, i))
      if (c == MascaraDeCabeza.PELO && d > 3.3 * e.r) assertEquals("la cabeza de otro", 0, l(out, i))
      if (a(out, i) != 0) { assertEquals(MascaraDeCabeza.FONDO, c); assertEquals(0, l(out, i)) }
    }
    assertEquals(e.cx, cab!!.cx.toDouble(), 0.6 * e.r)
  }

  @Test
  fun laMelenaSeTapaYElCuelloSeRecolorea() {
    val e = escena()
    val cat = e.cat.copyOf()
    // melena: pelo a los lados hasta 2,8 r bajo el centro; cuello: piel del cuerpo bajo el mentón
    for (y in 0 until e.h) for (x in 0 until e.w) {
      val dx = x + 0.5 - e.cx; val dy = y + 0.5 - e.cy
      if (kotlin.math.abs(dx) in 0.9 * e.r..1.3 * e.r && dy > 0 && dy < 2.8 * e.r) cat[y * e.w + x] = MascaraDeCabeza.PELO.toByte()
      if (kotlin.math.abs(dx) < 0.4 * e.r && dy > 0.95 * e.r && dy < 2.0 * e.r && cat[y * e.w + x].toInt() != MascaraDeCabeza.PIEL_CARA)
        cat[y * e.w + x] = MascaraDeCabeza.PIEL_CUERPO.toByte()
    }
    val out = ByteArray(2 * e.w * e.h)
    val piel = ByteArray(e.w * e.h)
    MascaraDeCabeza.construir(cat, e.w, e.h, e.puntos, out, piel = piel)
    var sinTapar = 0
    for (i in 0 until e.w * e.h) {
      val c = cat[i].toInt()
      val dy = i / e.w + 0.5 - e.cy
      if (c == MascaraDeCabeza.PELO && dy > 0 && l(out, i) == 0) sinTapar++
      // el cuello real no se borra (nada de fondo entre la cabeza y el pecho): o lo tapa el borde de la cabeza o se recolorea
      if (c == MascaraDeCabeza.PIEL_CUERPO && dy < 2.0 * e.r && kotlin.math.abs(i % e.w + 0.5 - e.cx) < 0.4 * e.r && l(out, i) == 0) {
        assertEquals("cuello recoloreado", 255, piel[i].toInt() and 0xff)
        assertEquals("el cuello no alimenta la placa", 0, a(out, i))
      }
    }
    assertEquals("melena real sin tapar", 0, sinTapar)
  }

  @Test
  fun laFotoSeRecortaPorSuSegmentacion() {
    val e = escena(escala = 0.5f, moño = 1.2)
    val px = IntArray(e.w * e.h) { 0xff808080.toInt() }
    val out = MascaraDeCabeza.recortarFoto(px, e.w, e.h, e.puntos, e.cat)
    assertNotNull(out)
    out!!
    var fondoOpaco = 0; var cabezaTransparente = 0
    for (i in 0 until e.w * e.h) {
      val al = out[i] ushr 24
      val c = e.cat[i].toInt()
      val x = i % e.w; val y = i / e.w
      // lejos del borde (el borde suave ocupa 2 px)
      var borde = false
      for (yy in -3..3) for (xx in -3..3) {
        val xx2 = x + xx; val yy2 = y + yy
        if (xx2 < 0 || yy2 < 0 || xx2 >= e.w || yy2 >= e.h) continue
        val c2 = e.cat[yy2 * e.w + xx2].toInt()
        val cab2 = c2 == MascaraDeCabeza.PELO || c2 == MascaraDeCabeza.PIEL_CARA
        val cab = c == MascaraDeCabeza.PELO || c == MascaraDeCabeza.PIEL_CARA
        if (cab2 != cab) borde = true
      }
      if (borde || hypot(x - e.cx, y - e.cy) > 3.0 * e.r) continue
      if ((c == MascaraDeCabeza.FONDO || c == MascaraDeCabeza.ROPA) && al > 0) fondoOpaco++
      if ((c == MascaraDeCabeza.PELO || c == MascaraDeCabeza.PIEL_CARA) && al < 255) cabezaTransparente++
    }
    assertEquals("fondo o ropa de la foto opacos", 0, fondoOpaco)
    assertEquals("cabeza de la foto transparente", 0, cabezaTransparente)
  }

  @Test
  fun unaIlustracionQueLaSegmentacionNoReconoceVuelveAlRecortePorColor() {
    val e = escena(escala = 0.5f)
    val todoFondo = ByteArray(e.w * e.h) // el segmentador no ve a nadie en el dibujo
    assertNull(MascaraDeCabeza.recortarFoto(IntArray(e.w * e.h), e.w, e.h, e.puntos, todoFondo))
  }

  @Test
  fun dilatarEsCuadrado() {
    val w = 9; val h = 7
    val m = BooleanArray(w * h); m[3 * w + 4] = true
    val d = MascaraDeCabeza.dilatar(m, w, h, 2)
    for (y in 0 until h) for (x in 0 until w) {
      assertEquals("($x,$y)", kotlin.math.abs(x - 4) <= 2 && kotlin.math.abs(y - 3) <= 2, d[y * w + x])
    }
  }

  @Test
  fun laPlacaSeReiniciaSoloSiElFondoCambia() {
    val w = 144; val h = 256
    val cat = ByteArray(w * h) // todo fondo salvo una persona en el centro
    for (y in 80 until 256) for (x in 40 until 104) cat[y * w + x] = MascaraDeCabeza.PIEL_CARA.toByte()
    fun escena(desp: Int, persona: Int) = IntArray(w * h) { i ->
      val x = i % w; val y = i / w
      if (cat[i].toInt() != MascaraDeCabeza.FONDO) 0xff000000.toInt() or (persona * 0x010101)
      else { val g = (((x + desp) / 12 + y / 12) % 2) * 160 + 40; 0xff000000.toInt() or (g * 0x010101) }
    }
    fun mini(px: IntArray): Pair<FloatArray, BooleanArray> {
      val l = FloatArray(MascaraDeCabeza.MINI_W * MascaraDeCabeza.MINI_H); val f = BooleanArray(l.size)
      MascaraDeCabeza.miniatura(px, cat, w, h, l, f); return l to f
    }
    val a = mini(escena(0, 100))
    val quieto = mini(escena(0, 220)) // la persona se mueve o cambia; el fondo no
    val movido = mini(escena(9, 100)) // la cámara se desplaza
    assertTrue(MascaraDeCabeza.cambioDeFondo(a.first, a.second, quieto.first, quieto.second) < MascaraDeCabeza.UMBRAL_MOVIDA)
    assertTrue(MascaraDeCabeza.cambioDeFondo(a.first, a.second, movido.first, movido.second) > MascaraDeCabeza.UMBRAL_MOVIDA)
    assertEquals(-1f, MascaraDeCabeza.cambioDeFondo(null, null, a.first, a.second), 0f)
  }

  @Test
  fun elBordeDeLaMascaraEsUnaRampaYNoUnPeldano() {
    val w = 40; val h = 40
    val out = ByteArray(2 * w * h)
    for (y in 0 until h) for (x in 0 until w) if (hypot(x - 20.0, y - 20.0) < 10.0) out[2 * (y * w + x)] = -1
    val antes = ByteArray(out.size).also { System.arraycopy(out, 0, it, 0, out.size) }
    MascaraDeCabeza.suavizarBorde(out, w, h)
    for (i in 0 until w * h) if (antes[2 * i].toInt() != 0) assertEquals("lo tapado sigue tapado", 255, out[2 * i].toInt() and 0xff)
    // fila central hacia la derecha: valores intermedios en el borde (rampa de varios px)
    val fila = (20 until w).map { out[2 * (20 * w + it)].toInt() and 0xff }
    val intermedios = fila.count { it in 20..235 }
    assertTrue("rampa: $fila", intermedios >= 2)
  }
}

package expo.modules.avatarenvivo

import org.junit.Assert.assertEquals
import org.junit.Test

/*
 * Pruebas de Deformador (Deformador.kt) frente al fixture deformar-caso1.json, calculado con deformar() de la PoC
 * (poc/avatar-en-vivo/js/malla.js). Tolerancia 1e-3 px en las posiciones y en la opacidad de los párpados.
 */
class DeformadorTest {

  private val tolerancia = 1e-3

  private fun malla(): AvatarPreparadoNativo.Malla {
    val caso = Fixtures.leer("avatar-preparado-caso1.json")
    val avatar = LectorDeAvatar.leer(Fixtures.aMapa(caso.getJSONObject("salidaEsperada")))
    return avatar as AvatarPreparadoNativo.Malla
  }

  @Test
  fun deformarCoincideConLaPoc() {
    val f = Fixtures.leer("deformar-caso1.json")
    val e = f.getJSONObject("entrada")
    val esperado = f.getJSONObject("salidaEsperada")

    val t = e.getJSONObject("T0")
    val t0 = Similitud(t.getDouble("c"), t.getDouble("s"), t.getDouble("tx"), t.getDouble("ty"))
    val g = e.getJSONObject("gestos")

    val deformador = Deformador(malla())
    deformador.deformar(
      Fixtures.floats(e.getJSONArray("U")),
      Fixtures.floats(e.getJSONArray("Nu")),
      t0,
      g.getDouble("cierreDer").toFloat(),
      g.getDouble("cierreIzq").toFloat(),
      g.getDouble("guinada").toFloat(),
      e.getDouble("intensidad").toFloat(),
    )

    val P = esperado.getJSONArray("P")
    assertEquals("número de coordenadas de P", P.length(), deformador.P.size)
    for (i in 0 until P.length()) {
      assertEquals("P[$i]", P.getDouble(i), deformador.P[i].toDouble(), tolerancia)
    }
  }

  @Test
  fun parpadosCoincidenConLaPoc() {
    val f = Fixtures.leer("deformar-caso1.json")
    val e = f.getJSONObject("entrada")
    val parpados = f.getJSONObject("salidaEsperada").getJSONArray("parpados")

    val t = e.getJSONObject("T0")
    val g = e.getJSONObject("gestos")
    val deformador = Deformador(malla())
    deformador.deformar(
      Fixtures.floats(e.getJSONArray("U")),
      Fixtures.floats(e.getJSONArray("Nu")),
      Similitud(t.getDouble("c"), t.getDouble("s"), t.getDouble("tx"), t.getDouble("ty")),
      g.getDouble("cierreDer").toFloat(),
      g.getDouble("cierreIzq").toFloat(),
      g.getDouble("guinada").toFloat(),
      e.getDouble("intensidad").toFloat(),
    )

    for (w in 0 until parpados.length()) {
      val p = parpados.getJSONObject(w)
      val pts = p.getJSONArray("pts")
      // parpadoPos guarda los n puntos del contorno y, al final, su centro: solo se comparan los n puntos.
      for (i in 0 until pts.length()) {
        assertEquals("párpado $w pts[$i]", pts.getDouble(i), deformador.parpadoPos[w][i].toDouble(), tolerancia)
      }
      assertEquals("alfa del párpado $w", p.getDouble("alfa"), deformador.parpadoAlfa[w].toDouble(), tolerancia)
    }
  }

  @Test
  fun ajustarRecuperaT0DelFixture() {
    // T0 = ajustar(A, Nu, RIGIDOS): comprobamos que la similitud de Kotlin coincide con la de la PoC.
    val f = Fixtures.leer("deformar-caso1.json")
    val e = f.getJSONObject("entrada")
    val caso = Fixtures.leer("avatar-preparado-caso1.json").getJSONObject("salidaEsperada")
    val A = Fixtures.floats(caso.getJSONArray("vertices"))
    val Nu = Fixtures.floats(e.getJSONArray("Nu"))

    val calculado = ajustar(A, Nu, Geometria.RIGIDOS)
    val t = e.getJSONObject("T0")
    assertEquals("c", t.getDouble("c"), calculado.c, tolerancia)
    assertEquals("s", t.getDouble("s"), calculado.s, tolerancia)
    assertEquals("tx", t.getDouble("tx"), calculado.tx, tolerancia)
    assertEquals("ty", t.getDouble("ty"), calculado.ty, tolerancia)
  }
}

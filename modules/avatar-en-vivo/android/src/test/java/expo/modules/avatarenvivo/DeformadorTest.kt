package expo.modules.avatarenvivo

import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/*
 * Pruebas de Deformador v2 (Deformador.kt) frente a deformar-caso1.json, calculado con deformar() de la PoC
 * (poc/avatar-en-vivo/js/malla.js): P, Zn, boca, dientesSup/Inf y párpados. Tolerancia 1e-3 px (1e-4 en Zn y alfa).
 */
class DeformadorTest {

  private val tolerancia = 1e-3
  private val toleranciaNormalizada = 1e-4

  private fun malla(): AvatarPreparadoNativo.Malla {
    val caso = Fixtures.leer("avatar-preparado-caso1.json")
    val avatar = LectorDeAvatar.leer(Fixtures.aMapa(caso.getJSONObject("salidaEsperada")))
    return avatar as AvatarPreparadoNativo.Malla
  }

  /** Deforma con la entrada del fixture y devuelve el deformador ya calculado. */
  private fun deformado(): Deformador {
    val e = Fixtures.leer("deformar-caso1.json").getJSONObject("entrada")
    val t = e.getJSONObject("T0")
    val g = e.getJSONObject("gestos")
    val pose = e.getJSONObject("pose")
    val deformador = Deformador(malla())
    deformador.deformar(
      Fixtures.floats(e.getJSONArray("U")),
      Fixtures.floats(e.getJSONArray("Nu")),
      Fixtures.floats(e.getJSONArray("NuZ")),
      Similitud(t.getDouble("c"), t.getDouble("s"), t.getDouble("tx"), t.getDouble("ty")),
      g.getDouble("cierreDer").toFloat(),
      g.getDouble("cierreIzq").toFloat(),
      e.getDouble("intensidad").toFloat(),
      pose.getDouble("guinada"),
      pose.getDouble("cabeceo"),
    )
    return deformador
  }

  private fun esperado() = Fixtures.leer("deformar-caso1.json").getJSONObject("salidaEsperada")

  private fun comparar(nombre: String, esperado: JSONArray, real: FloatArray, tol: Double, n: Int = esperado.length()) {
    for (i in 0 until n) {
      assertEquals("$nombre[$i]", esperado.getDouble(i), real[i].toDouble(), tol)
    }
  }

  @Test
  fun posicionesCoincidenConLaPoc() {
    val P = esperado().getJSONArray("P")
    val deformador = deformado()
    assertEquals("número de coordenadas de P", P.length(), deformador.P.size)
    comparar("P", P, deformador.P, tolerancia)
  }

  @Test
  fun profundidadNormalizadaCoincideConLaPoc() {
    val zn = esperado().getJSONArray("Zn")
    val deformador = deformado()
    assertEquals("número de vértices de Zn", zn.length(), deformador.Zn.size)
    comparar("Zn", zn, deformador.Zn, toleranciaNormalizada)
  }

  @Test
  fun bocaCoincideConLaPoc() {
    val boca = esperado().getJSONArray("boca")
    val deformador = deformado()
    assertEquals("número de coordenadas de boca", boca.length(), deformador.bocaPos.size)
    comparar("boca", boca, deformador.bocaPos, tolerancia)
  }

  @Test
  fun cavidadCoincideConLaPoc() {
    val cav = esperado().getJSONArray("cavidad")
    val deformador = deformado()
    assertEquals("número de coordenadas de cavidad", cav.length(), deformador.cavidad.size)
    comparar("cavidad", cav, deformador.cavidad, tolerancia)
  }

  @Test
  fun dientesCoincidenConLaPoc() {
    val f = esperado()
    val deformador = deformado()
    val sup = f.getJSONArray("dientesSup")
    val inf = f.getJSONArray("dientesInf")
    assertEquals("número de coordenadas de dientesSup", sup.length(), deformador.dientesSup.size)
    assertEquals("número de coordenadas de dientesInf", inf.length(), deformador.dientesInf.size)
    comparar("dientesSup", sup, deformador.dientesSup, tolerancia)
    comparar("dientesInf", inf, deformador.dientesInf, tolerancia)
  }

  @Test
  fun parpadosCoincidenConLaPoc() {
    val parpados = esperado().getJSONArray("parpados")
    val deformador = deformado()
    for (w in 0 until parpados.length()) {
      val p = parpados.getJSONObject(w)
      // parpadoPos guarda los n puntos del contorno y, al final, su centro: solo se comparan los n puntos.
      comparar("párpado $w pts", p.getJSONArray("pts"), deformador.parpadoPos[w], tolerancia)
      assertEquals("alfa del párpado $w", p.getDouble("alfa"), deformador.parpadoAlfa[w].toDouble(), toleranciaNormalizada)
    }
  }

  @Test
  fun ajustarRecuperaT0DelFixture() {
    // T0 = ajustar(A, Nu, RIGIDOS): comprobamos que la similitud de Kotlin coincide con la de la PoC.
    val e = Fixtures.leer("deformar-caso1.json").getJSONObject("entrada")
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

  @Test
  fun giroAvatarForzadoSustituyeAlDerivadoDeLaPose() {
    // Con pose 0 y giroAvatar = [0, 0] el avatar no gira: Zn queda igual que sin giroAvatar.
    val e = Fixtures.leer("deformar-caso1.json").getJSONObject("entrada")
    val t = e.getJSONObject("T0")
    val g = e.getJSONObject("gestos")
    val args = { d: Deformador, giro: DoubleArray? ->
      d.deformar(
        Fixtures.floats(e.getJSONArray("U")), Fixtures.floats(e.getJSONArray("Nu")), Fixtures.floats(e.getJSONArray("NuZ")),
        Similitud(t.getDouble("c"), t.getDouble("s"), t.getDouble("tx"), t.getDouble("ty")),
        g.getDouble("cierreDer").toFloat(), g.getDouble("cierreIzq").toFloat(), e.getDouble("intensidad").toFloat(),
        0.0, 0.0, giro,
      )
    }
    val a = Deformador(malla()).also { args(it, null) }
    val b = Deformador(malla()).also { args(it, doubleArrayOf(0.0, 0.0)) }
    for (i in a.Zn.indices) assertEquals("Zn[$i]", a.Zn[i].toDouble(), b.Zn[i].toDouble(), 1e-6)
    for (i in a.P.indices) assertEquals("P[$i]", a.P[i].toDouble(), b.P[i].toDouble(), 1e-3)
  }

  @Test
  fun mirandoHaciaAbajoElOjoNoSeQuedaEntrecerradoPeroParpadea() {
    val p = ParpadoAdaptativo()
    var c = 0f
    repeat(150) { c = p.cierre(0.35f) } // 5 s mirando hacia abajo, sin parpadear
    assertTrue("abierto: $c", c < 0.05f)
    // parpadeo: 0,35 → 0,85 durante 6 fotogramas
    var max = 0f
    repeat(6) { max = maxOf(max, p.cierre(0.85f)) }
    assertTrue("cerrado en el parpadeo: $max", max > 0.95f)
    repeat(3) { c = p.cierre(0.35f) }
    assertTrue("se vuelve a abrir: $c", c < 0.05f)
    // un ojo cerrado sostenido sigue cerrado
    val q = ParpadoAdaptativo()
    q.cierre(0.1f)
    repeat(300) { c = q.cierre(0.95f) }
    assertTrue("cerrado sostenido: $c", c > 0.9f)
  }

  @Test
  fun laAperturaEsLaDeLaFotoConLasVariacionesDeLaPersonaEncima() {
    val a = AperturaRelativa()
    val foto = 0.30f
    var o = 0f
    repeat(200) { o = a.objetivo(0.18f, foto, 0f) } // contrapicado: ojo estrecho estable en vivo
    assertEquals("en reposo, la apertura de la foto", foto, o, 0.01f)
    o = a.objetivo(0.12f, foto, 0f) // entrecierra (sonrisa): un tercio menos
    assertTrue("entrecerrar se conserva: $o", o < foto * 0.75f)
    o = a.objetivo(0.26f, foto, 0f) // sorpresa
    assertTrue("abrir mucho se conserva: $o", o > foto * 1.3f)
    val antes = a.objetivo(0.18f, foto, 0f)
    o = a.objetivo(0.02f, foto, 0.95f) // parpadeo: la razón se congela (el cierre va aparte)
    assertEquals(antes, o, 1e-6f)
  }
}

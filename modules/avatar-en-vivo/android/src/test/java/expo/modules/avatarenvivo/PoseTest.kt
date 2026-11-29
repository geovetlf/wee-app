package expo.modules.avatarenvivo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/*
 * Pruebas de la pose pseudo-3D (Deformador.kt: centroRigido, girar, estimarPose, limiteSuave) frente a
 * pose-casos.json, calculado con estimarPose() de la PoC (poc/avatar-en-vivo/js/malla.js). Los casos giran la neutra
 * con girar() y una similitud en el plano; la pose recuperada debe coincidir con la de la PoC (1e-4 rad) y con la
 * verdad (±0,5°).
 */
class PoseTest {

  private val toleranciaRad = 1e-4

  @Test
  fun estimarPoseCoincideConLaPocYRecuperaLaPoseReal() {
    val casos = Fixtures.leer("pose-casos.json").getJSONArray("casos")
    assertTrue("debería haber casos", casos.length() > 0)
    for (i in 0 until casos.length()) {
      val caso = casos.getJSONObject(i)
      val nombre = caso.getString("nombre")
      val e = caso.getJSONObject("entrada")
      val pose = estimarPose(
        Fixtures.floats(e.getJSONArray("Nu")),
        Fixtures.floats(e.getJSONArray("NuZ")),
        Fixtures.floats(e.getJSONArray("U")),
        null,
      )
      val s = caso.getJSONObject("salida")
      assertEquals("$nombre: guiñada vs PoC", s.getDouble("guinada"), pose.guinada, toleranciaRad)
      assertEquals("$nombre: cabeceo vs PoC", s.getDouble("cabeceo"), pose.cabeceo, toleranciaRad)

      val verdad = caso.getJSONObject("verdadGrados")
      assertEquals("$nombre: guiñada real (°)", verdad.getDouble("guinada"), Math.toDegrees(pose.guinada), 0.5)
      assertEquals("$nombre: cabeceo real (°)", verdad.getDouble("cabeceo"), Math.toDegrees(pose.cabeceo), 0.5)
    }
  }

  @Test
  fun girarConAnguloCeroEsLaIdentidad() {
    val caso = Fixtures.leer("pose-casos.json").getJSONArray("casos").getJSONObject(0).getJSONObject("entrada")
    val Nu = Fixtures.floats(caso.getJSONArray("Nu"))
    val NuZ = Fixtures.floats(caso.getJSONArray("NuZ"))
    val c = centroRigido(Nu, NuZ)
    val out = FloatArray(Nu.size)
    val outZ = FloatArray(NuZ.size)
    girar(Nu, NuZ, Geometria.N_CARA, null, c, 0.0, 0.0, out, outZ)
    for (i in Nu.indices) assertEquals("x[$i]", Nu[i].toDouble(), out[i].toDouble(), 1e-3)
    for (k in NuZ.indices) assertEquals("z[$k]", (NuZ[k] - c[2]).toDouble(), outZ[k].toDouble(), 1e-3)
  }

  @Test
  fun limiteSuaveSeParecealIdentidadYNuncaPasaDelLimite() {
    val l = Geometria.LIMITE_GUINADA
    assertEquals(0.0, limiteSuave(0.0, l), 1e-12)
    assertEquals(0.01, limiteSuave(0.01, l), 1e-5) // casi lineal para ángulos pequeños
    for (x in listOf(0.5, 1.2, 3.0, 10.0, -3.0)) {
      assertTrue("|limiteSuave($x)| ≤ L", Math.abs(limiteSuave(x, l)) <= l + 1e-12)
    }
    assertEquals(-limiteSuave(0.7, l), limiteSuave(-0.7, l), 1e-12)
  }
}

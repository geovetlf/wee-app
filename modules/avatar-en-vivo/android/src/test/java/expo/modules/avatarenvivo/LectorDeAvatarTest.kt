package expo.modules.avatarenvivo

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/*
 * Pruebas de LectorDeAvatar: acepta el avatar preparado del caso1 (salidaEsperada de avatar-preparado-caso1.json)
 * y rechaza entradas rotas con ErrorAvatar(AVATAR_INVALIDO). Cada caso roto parte de un JSON nuevo.
 */
class LectorDeAvatarTest {

  private fun casoSano(): JSONObject =
    Fixtures.leer("avatar-preparado-caso1.json").getJSONObject("salidaEsperada")

  @Test
  fun aceptaElAvatarDelCaso1() {
    val avatar = LectorDeAvatar.leer(Fixtures.aMapa(casoSano()))

    assertTrue("debería ser una malla", avatar is AvatarPreparadoNativo.Malla)
    val malla = avatar as AvatarPreparadoNativo.Malla
    assertEquals(720, malla.ancho)
    assertEquals(1280, malla.alto)
    assertEquals(2 * 614, malla.vertices.size)
    assertEquals(malla.vertices.size, malla.uv.size)
    assertEquals(612, malla.cDer)
    assertEquals(613, malla.cIzq)
    // campos de la v2
    assertEquals(614, malla.z.size)
    assertEquals(casoSano().getDouble("radio"), malla.radio.toDouble(), 1e-3)
    assertEquals(casoSano().getInt("nTriCara"), malla.nTriCara)
    assertEquals(casoSano().getJSONArray("triBoca").length(), malla.triBoca.size)
    assertEquals(34, malla.uvParpadoDer.size)
    assertEquals(34, malla.uvParpadoIzq.size)
    assertEquals(44, malla.uvDientesSup.size)
    assertEquals(44, malla.uvDientesInf.size)
  }

  @Test
  fun rechazaVersionNoSoportada() {
    // un v1 guardado se vuelve a preparar: el lector solo acepta la versión 2
    rechazado(casoSano().apply { put("version", 1) })
    rechazado(casoSano().apply { put("version", 3) })
  }

  @Test
  fun rechazaZDeLongitudDistinta() {
    val caso = casoSano()
    val z = caso.getJSONArray("z")
    val recortado = JSONArray()
    for (i in 0 until z.length() - 1) recortado.put(z.get(i))
    caso.put("z", recortado)
    rechazado(caso)
  }

  @Test
  fun rechazaCamposNuevosAusentesOMalFormados() {
    rechazado(casoSano().apply { remove("z") })
    rechazado(casoSano().apply { remove("radio") })
    rechazado(casoSano().apply { put("radio", 0) })
    rechazado(casoSano().apply { put("nTriCara", 1) }) // no es múltiplo de 3
    rechazado(casoSano().apply { put("nTriCara", getJSONArray("triCara").length() + 3) }) // más que los índices
    rechazado(casoSano().apply { put("uvDientesSup", JSONArray(listOf(0.1, 0.2))) })
    rechazado(casoSano().apply { put("uvParpadoDer", JSONArray(listOf(0.1, 0.2))) })
    rechazado(casoSano().apply { put("triBoca", JSONArray(listOf(0, 1, 20))) }) // el índice local máximo es 19
  }

  @Test
  fun rechazaUvDeLongitudDistinta() {
    val caso = casoSano()
    val uv = caso.getJSONArray("uv")
    val recortado = JSONArray()
    for (i in 0 until uv.length() - 1) recortado.put(uv.get(i))
    caso.put("uv", recortado)
    rechazado(caso)
  }

  @Test
  fun rechazaIndiceDeTrianguloFueraDeRango() {
    val caso = casoSano()
    val v = caso.getJSONArray("vertices").length() / 2
    caso.getJSONArray("triCara").put(0, v) // el índice válido máximo es v − 1
    rechazado(caso)
  }

  @Test
  fun rechazaColorDePielFueraDeRango() {
    val caso = casoSano()
    caso.getJSONArray("piel").put(0, 300) // componentes de 0 a 255
    rechazado(caso)
  }

  private fun rechazado(caso: JSONObject) {
    try {
      LectorDeAvatar.leer(Fixtures.aMapa(caso))
      fail("debería rechazar el avatar roto")
    } catch (e: ErrorAvatar) {
      assertEquals(CodigoError.AVATAR_INVALIDO, e.codigo)
    }
  }
}

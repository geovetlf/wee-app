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
  }

  @Test
  fun rechazaVersionNoSoportada() {
    val caso = casoSano().apply { put("version", 2) }
    rechazado(caso)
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

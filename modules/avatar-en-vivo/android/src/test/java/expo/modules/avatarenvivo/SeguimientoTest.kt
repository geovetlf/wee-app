package expo.modules.avatarenvivo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/*
 * Pruebas de Seguimiento (Seguimiento.kt) frente a seguimiento-caso1.json: 20 resultados sintéticos (4 sin cara),
 * con el estado esperado de la copia JS fiel de detectar() de poc/avatar-en-vivo/js/app.js.
 */
class SeguimientoTest {

  private val tolerancia = 1e-3

  @Test
  fun seguimientoCoincideConLaPocFotogramaAFotograma() {
    val f = Fixtures.leer("seguimiento-caso1.json")
    val fotogramas = f.getJSONArray("fotogramas")
    val sinCaraEsperado = f.getJSONArray("sinCaraPorFotograma")
    val ancho = f.getInt("ancho")
    val alto = f.getInt("alto")

    val seguimiento = Seguimiento()
    seguimiento.suavizado = f.getDouble("suavizado").toFloat()

    for (i in 0 until fotogramas.length()) {
      val fr = fotogramas.getJSONObject(i)
      val puntos = if (fr.isNull("puntos")) null else Fixtures.floats(fr.getJSONArray("puntos"))
      val blendshapes = HashMap<String, Float>()
      fr.optJSONObject("blendshapes")?.let { bs ->
        for (nombre in bs.keys()) blendshapes[nombre] = bs.getDouble(nombre).toFloat()
      }
      val resultado = ResultadoDeCara(
        tiempoNs = 0L,
        ancho = ancho,
        alto = alto,
        puntos = puntos,
        blendshapes = blendshapes,
        guinada = fr.getDouble("guinada").toFloat(),
        cabeceo = 0f,
        alabeo = 0f,
        msDeteccion = 0f,
      )
      val estado = seguimiento.procesar(resultado)
      assertEquals("sinCara en el fotograma $i", sinCaraEsperado.getInt(i), estado.sinCara)
    }

    // Estado final: U, Nu, blendshapes, guiñada y sinCara.
    val esperado = f.getJSONObject("salidaEsperada")
    val estado = requireNotNull(seguimiento.ultimo) { "sin estado final" }

    val U = esperado.getJSONArray("U")
    val puntos = estado.puntos
    assertNotNull("U no debería ser null", puntos)
    assertEquals("tamaño de U", U.length(), puntos!!.size)
    for (i in 0 until U.length()) assertEquals("U[$i]", U.getDouble(i), puntos[i].toDouble(), tolerancia)

    if (esperado.isNull("Nu")) {
      assertNull("Nu debería ser null", estado.neutros)
    } else {
      val Nu = esperado.getJSONArray("Nu")
      val neutros = estado.neutros
      assertNotNull("Nu no debería ser null", neutros)
      assertEquals("tamaño de Nu", Nu.length(), neutros!!.size)
      for (i in 0 until Nu.length()) assertEquals("Nu[$i]", Nu.getDouble(i), neutros[i].toDouble(), tolerancia)
    }

    val bs = esperado.getJSONObject("blendshapes")
    assertEquals("nº de blendshapes", bs.length(), estado.blendshapes.size)
    for (nombre in bs.keys()) {
      assertEquals("blendshape $nombre", bs.getDouble(nombre), estado.blendshapes[nombre]!!.toDouble(), tolerancia)
    }

    assertEquals("guiñada final", esperado.getDouble("guinada"), estado.guinada.toDouble(), tolerancia)
    assertEquals("sinCara final", esperado.getInt("sinCara"), estado.sinCara)
  }
}

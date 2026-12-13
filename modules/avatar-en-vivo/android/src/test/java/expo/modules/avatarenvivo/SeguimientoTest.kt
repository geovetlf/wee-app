package expo.modules.avatarenvivo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/*
 * Pruebas de Seguimiento v2 (Seguimiento.kt) frente a seguimiento-caso1.json: 20 resultados sintéticos (3 sin cara),
 * con el estado esperado de la copia JS fiel de detectar() de poc/avatar-en-vivo/js/app.js v2 (U, Nu, NuZ, pose
 * pseudo-3D suavizada 0,4/0,6, blendshapes, sinCara).
 */
class SeguimientoTest {

  private val tolerancia = 1e-3
  private val toleranciaRad = 1e-4

  @Test
  fun seguimientoCoincideConLaPocFotogramaAFotograma() {
    val f = Fixtures.leer("seguimiento-caso1.json")
    val fotogramas = f.getJSONArray("fotogramas")
    val porFotograma = f.getJSONArray("porFotograma")
    val ancho = f.getInt("ancho")
    val alto = f.getInt("alto")

    val seguimiento = Seguimiento()
    seguimiento.suavizado = f.getDouble("suavizado").toFloat()
    seguimiento.parpadeoRapido = false // paridad con la PoC v2

    for (i in 0 until fotogramas.length()) {
      val fr = fotogramas.getJSONObject(i)
      val conCara = fr.optString("tipo") == "cara"
      val puntos = if (conCara) Fixtures.floats(fr.getJSONArray("puntos")) else null
      val profundidad = if (conCara) Fixtures.floats(fr.getJSONArray("profundidad")) else null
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
        guinada = fr.optDouble("guinadaMatriz", 0.0).toFloat(),
        cabeceo = 0f,
        alabeo = 0f,
        msDeteccion = 0f,
        profundidad = profundidad,
      )
      val estado = seguimiento.procesar(resultado)
      val esp = porFotograma.getJSONObject(i)
      assertEquals("sinCara en el fotograma $i", esp.getInt("sinCara"), estado.sinCara)
      assertEquals("calibrado en el fotograma $i", esp.getBoolean("calibrado"), estado.neutros != null)
      if (esp.isNull("pose")) {
        assertEquals("poseGuinada sin pose en el fotograma $i", 0.0, estado.poseGuinada.toDouble(), 0.0)
        assertEquals("poseCabeceo sin pose en el fotograma $i", 0.0, estado.poseCabeceo.toDouble(), 0.0)
      } else {
        val p = esp.getJSONObject("pose")
        assertEquals("poseGuinada en el fotograma $i", p.getDouble("guinada"), estado.poseGuinada.toDouble(), toleranciaRad)
        assertEquals("poseCabeceo en el fotograma $i", p.getDouble("cabeceo"), estado.poseCabeceo.toDouble(), toleranciaRad)
      }
    }

    // Estado final: U, Nu, NuZ, pose, blendshapes, guiñada y sinCara.
    val esperado = f.getJSONObject("esperado")
    val estado = requireNotNull(seguimiento.ultimo) { "sin estado final" }

    val U = esperado.getJSONArray("U")
    val puntos = estado.puntos
    assertNotNull("U no debería ser null", puntos)
    assertEquals("tamaño de U", U.length(), puntos!!.size)
    for (i in 0 until U.length()) assertEquals("U[$i]", U.getDouble(i), puntos[i].toDouble(), tolerancia)

    if (esperado.isNull("Nu")) {
      assertNull("Nu debería ser null", estado.neutros)
      assertNull("NuZ debería ser null", estado.neutrosZ)
    } else {
      val Nu = esperado.getJSONArray("Nu")
      val neutros = estado.neutros
      assertNotNull("Nu no debería ser null", neutros)
      assertEquals("tamaño de Nu", Nu.length(), neutros!!.size)
      for (i in 0 until Nu.length()) assertEquals("Nu[$i]", Nu.getDouble(i), neutros[i].toDouble(), tolerancia)

      val NuZ = esperado.getJSONArray("NuZ")
      val neutrosZ = estado.neutrosZ
      assertNotNull("NuZ no debería ser null", neutrosZ)
      assertEquals("tamaño de NuZ", NuZ.length(), neutrosZ!!.size)
      for (i in 0 until NuZ.length()) assertEquals("NuZ[$i]", NuZ.getDouble(i), neutrosZ[i].toDouble(), tolerancia)
    }

    val pose = esperado.getJSONObject("pose")
    assertEquals("guiñada de pose final", pose.getDouble("guinada"), estado.poseGuinada.toDouble(), toleranciaRad)
    assertEquals("cabeceo de pose final", pose.getDouble("cabeceo"), estado.poseCabeceo.toDouble(), toleranciaRad)

    val bs = esperado.getJSONObject("bs")
    assertEquals("nº de blendshapes", bs.length(), estado.blendshapes.size)
    for (nombre in bs.keys()) {
      assertEquals("blendshape $nombre", bs.getDouble(nombre), estado.blendshapes[nombre]!!.toDouble(), tolerancia)
    }

    assertEquals("guiñada final (matriz, modo simple)", esperado.getDouble("guinada"), estado.guinada.toDouble(), tolerancia)
    assertEquals("sinCara final", esperado.getInt("sinCara"), estado.sinCara)
  }

  @Test
  fun recalibrarBorraNeutraYPose() {
    val f = Fixtures.leer("seguimiento-caso1.json")
    val fotogramas = f.getJSONArray("fotogramas")
    val seguimiento = Seguimiento()
    seguimiento.suavizado = f.getDouble("suavizado").toFloat()
    seguimiento.parpadeoRapido = false // paridad con la PoC v2
    for (i in 0 until fotogramas.length()) {
      val fr = fotogramas.getJSONObject(i)
      if (fr.optString("tipo") != "cara") continue
      seguimiento.procesar(
        ResultadoDeCara(
          0L, f.getInt("ancho"), f.getInt("alto"), Fixtures.floats(fr.getJSONArray("puntos")), emptyMap(), 0f, 0f, 0f, 0f,
          Fixtures.floats(fr.getJSONArray("profundidad")),
        ),
      )
    }
    assertNotNull(seguimiento.ultimo?.neutros)
    seguimiento.recalibrar()
    val e = requireNotNull(seguimiento.ultimo)
    assertNull(e.neutros)
    assertNull(e.neutrosZ)
    assertEquals(0.0, e.poseGuinada.toDouble(), 0.0)
    assertEquals(0.0, e.poseCabeceo.toDouble(), 0.0)
  }
}

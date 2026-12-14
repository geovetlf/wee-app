package expo.modules.avatarenvivo

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/* Revisión experta P0-2 (recorte de CameraX en detector y motor) y R8 (cámara del mismo instante que los puntos). */
class MapeoCamaraTest {

  private fun aplicar(af: FloatArray, x: Float, y: Float) = floatArrayOf(af[0] * x + af[1] * y + af[2], af[3] * x + af[4] * y + af[5])

  @Test
  fun derechoSinRecorteEsElGiroDeSiempre() {
    val tam = IntArray(2)
    // 90°: (x, y) → (alto − y, x), como Matrix.setRotate(90) + postTranslate(alto, 0)
    val af = MapeoCamara.afinDerecho(0, 0, 1280, 720, 90, tam)
    assertArrayEquals(intArrayOf(720, 1280), tam)
    assertArrayEquals(floatArrayOf(720f, 0f), aplicar(af, 0f, 0f), 0f)
    assertArrayEquals(floatArrayOf(0f, 1280f), aplicar(af, 1280f, 720f), 0f)
    val a270 = MapeoCamara.afinDerecho(0, 0, 1280, 720, 270, tam)
    assertArrayEquals(floatArrayOf(0f, 1280f), aplicar(a270, 0f, 0f), 0f)
    val a0 = MapeoCamara.afinDerecho(0, 0, 640, 480, 0, tam)
    assertArrayEquals(floatArrayOf(10f, 20f), aplicar(a0, 10f, 20f), 0f)
  }

  @Test
  fun conRecorteLasEsquinasDelRecorteSonLasDelDerecho() {
    val tam = IntArray(2)
    // búfer 1280×960 (4:3) recortado a 16:9 en el centro: [0, 120, 1280, 720]
    for (g in intArrayOf(0, 90, 180, 270)) {
      val af = MapeoCamara.afinDerecho(0, 120, 1280, 720, g, tam)
      val esquinas = listOf(floatArrayOf(0f, 120f), floatArrayOf(1280f, 120f), floatArrayOf(0f, 840f), floatArrayOf(1280f, 840f))
      for (e in esquinas) {
        val p = aplicar(af, e[0], e[1])
        assertEquals("x en el borde ($g°)", true, p[0] == 0f || p[0] == tam[0].toFloat())
        assertEquals("y en el borde ($g°)", true, p[1] == 0f || p[1] == tam[1].toFloat())
      }
      // el centro del recorte va al centro del derecho
      val c = aplicar(af, 640f, 480f)
      assertArrayEquals(floatArrayOf(tam[0] / 2f, tam[1] / 2f), c, 1e-3f)
    }
  }

  @Test
  fun recorteRaroEsElBuferEntero() {
    assertArrayEquals(intArrayOf(0, 0, 640, 480), MapeoCamara.recorteValido(0, 0, 0, 0, 640, 480))
    assertArrayEquals(intArrayOf(0, 60, 640, 360), MapeoCamara.recorteValido(0, 60, 640, 420, 640, 480))
    assertArrayEquals(intArrayOf(10, 0, 630, 480), MapeoCamara.recorteValido(10, -5, 9999, 9999, 640, 480))
  }

  private val identidad = FloatArray(16).also { it[0] = 1f; it[5] = 1f; it[10] = 1f; it[15] = 1f }

  private fun tex(m: FloatArray, u: Float, v: Float) = floatArrayOf(m[0] * u + m[4] * v + m[12], m[1] * u + m[5] * v + m[13])

  @Test
  fun matrizSinRecorteNiGiroEsVoltearV() {
    val m = FloatArray(16)
    MapeoCamara.matrizTextura(720, 1280, 0, 720, 1280, null, identidad, m)
    assertArrayEquals(floatArrayOf(0f, 1f), tex(m, 0f, 0f), 1e-6f)
    assertArrayEquals(floatArrayOf(1f, 0f), tex(m, 1f, 1f), 1e-6f)
  }

  @Test
  fun matrizConRecorteLlevaElCuadroAlRecorte() {
    // búfer 1280×960 apaisado girado 90°; la vista previa recortada a [160, 0, 960, 960]… y luego al 9:16 lógico
    val m = FloatArray(16)
    val rec = intArrayOf(0, 120, 1280, 720)
    MapeoCamara.matrizTextura(1280, 960, 90, 720, 1280, rec, identidad, m)
    // el centro del cuadro va al centro del recorte (en s, t con t hacia arriba)
    val c = tex(m, 0.5f, 0.5f)
    assertArrayEquals(floatArrayOf(640f / 1280f, 1f - 480f / 960f), c, 1e-5f)
    // todas las esquinas del cuadro caen dentro del recorte
    for (uv in listOf(0f to 0f, 1f to 0f, 0f to 1f, 1f to 1f)) {
      val p = tex(m, uv.first, uv.second)
      val x = p[0] * 1280f; val y = (1f - p[1]) * 960f
      assertEquals(true, x >= -1e-3f && x <= 1280.001f && y >= 119.999f && y <= 840.001f)
    }
    // un recorte centrado equivale al center-crop de antes; uno descentrado (arriba del búfer) no
    val m2 = FloatArray(16)
    MapeoCamara.matrizTextura(1280, 960, 90, 720, 1280, null, identidad, m2)
    assertArrayEquals(m2, m, 1e-6f)
    val m3 = FloatArray(16)
    MapeoCamara.matrizTextura(1280, 960, 90, 720, 1280, intArrayOf(0, 0, 1280, 720), identidad, m3)
    val c3 = tex(m3, 0.5f, 0.5f)
    assertArrayEquals(floatArrayOf(0.5f, 1f - 360f / 960f), c3, 1e-5f)
  }

  @Test
  fun eligeElFotogramaDeLosPuntos() {
    val ts = longArrayOf(1_000_000_000L, 1_033_000_000L, 1_066_000_000L, 1_100_000_000L)
    assertEquals(1, MapeoCamara.elegirHueco(ts, 3, 1_033_500_000L))
    assertEquals(3, MapeoCamara.elegirHueco(ts, 3, 5_000_000_000L)) // reloj distinto: el último
    assertEquals(3, MapeoCamara.elegirHueco(ts, 3, 0L))
    assertEquals(2, MapeoCamara.elegirHueco(longArrayOf(0L, 0L, 7L, 0L), 2, 9L))
  }

  @Test
  fun similitudRecuperaElMovimientoYLaMatrizLlevaLaUv() {
    val de = floatArrayOf(10f, 10f, 30f, 10f, 30f, 40f, 10f, 40f)
    // giro de 10°, escala 1,2 y traslación (5, -3)
    val c = Math.cos(Math.toRadians(10.0)) * 1.2; val sn = Math.sin(Math.toRadians(10.0)) * 1.2
    val a = FloatArray(8) { i -> val x = de[i - i % 2]; val y = de[i - i % 2 + 1]; if (i % 2 == 0) (c * x - sn * y + 5).toFloat() else (sn * x + c * y - 3).toFloat() }
    val sim = FloatArray(4)
    MapeoCamara.similitud(de, a, sim)
    assertEquals(c.toFloat(), sim[0], 1e-4f); assertEquals(sn.toFloat(), sim[1], 1e-4f)
    assertEquals(5f, sim[2], 1e-3f); assertEquals(-3f, sim[3], 1e-3f)
    // la mat3 en uv hace lo mismo que la similitud en px
    val lw = 720; val lh = 1280
    val m = FloatArray(9)
    MapeoCamara.matrizDeMascara(sim, lw, lh, m)
    val u = 0.3f; val v = 0.6f
    val mu = m[0] * u + m[3] * v + m[6]; val mv = m[1] * u + m[4] * v + m[7]
    val px = u * lw; val py = v * lh
    assertEquals(((c * px - sn * py + 5) / lw).toFloat(), mu, 1e-5f)
    assertEquals(((sn * px + c * py - 3) / lh).toFloat(), mv, 1e-5f)
  }

  /** Un punto del búfer → fotograma derecho del DETECTOR (afinDerecho) → cuadro lógico; y del cuadro lógico → búfer
   *  por la matriz de la VISTA PREVIA. Tienen que caer en el mismo píxel del búfer: la cara real queda donde los puntos. */
  private fun comprobarVistaPreviaYDetector(bw: Int, bh: Int, rot: Int, crop: IntArray?) {
    val r = crop ?: intArrayOf(0, 0, bw, bh)
    val tam = IntArray(2)
    val af = MapeoCamara.afinDerecho(r[0], r[1], r[2], r[3], rot, tam)
    val lw = tam[0]; val lh = tam[1] // el cuadro lógico es el fotograma derecho del detector
    val m = FloatArray(16)
    MapeoCamara.matrizBuffer(bw, bh, rot, lw, lh, crop, m)
    for ((x, y) in listOf(r[0] + 10f to r[1] + 20f, r[0] + r[2] * 0.7f to r[1] + r[3] * 0.3f, r[0] + r[2] - 5f to r[1] + r[3] - 9f)) {
      val px = af[0] * x + af[1] * y + af[2]; val py = af[3] * x + af[4] * y + af[5]
      val u = px / lw; val v = py / lh
      val s = m[0] * u + m[4] * v + m[12]; val t = m[1] * u + m[5] * v + m[13]
      assertEquals("rot $rot x", x, s * bw, 0.05f)
      assertEquals("rot $rot y", y, t * bh, 0.05f)
    }
  }

  @Test
  fun laVistaPreviaYElDetectorVenLoMismoEnCualquierOrientacion() {
    // sensor 270 (frontal del Z Flip3) y 90 (trasera), y los otros giros; búfer apaisado; con y sin recorte 9:16
    for (rot in listOf(0, 90, 180, 270)) {
      comprobarVistaPreviaYDetector(1920, 1080, rot, null)
      comprobarVistaPreviaYDetector(1920, 1080, rot, intArrayOf(0, 0, 1920, 1080))
      comprobarVistaPreviaYDetector(1440, 1080, rot, intArrayOf(116, 0, 1208, 1080).let { intArrayOf(it[0], it[1], it[2] - it[0], it[3] - it[1]) })
    }
  }

  @Test
  fun conLaFrontalA270LaParteDeArribaDeLaPantallaEsElLadoDerechoDelBufer() {
    // giro horario de 270° (= 90° antihorario): la fila de arriba del fotograma derecho sale de la columna derecha del búfer
    val m = FloatArray(16)
    MapeoCamara.matrizBuffer(1920, 1080, 270, 1080, 1920, null, m)
    val s = m[0] * 0.5f + m[4] * 0f + m[12]; val t = m[1] * 0.5f + m[5] * 0f + m[13]
    assertEquals(1f, s, 1e-4f); assertEquals(0.5f, t, 1e-4f)
    // y la vista no depende de la matriz del SurfaceTexture: ni girada ni sin girar
  }

  // ---------------------------------------------------------------- autocomprobación de la orientación

  private val MW = MascaraDeCabeza.MINI_W
  private val MH = MascaraDeCabeza.MINI_H

  /** Escena del búfer (px del búfer): asimétrica en todas las direcciones (degradado + mancha descentrada). */
  private fun escenaBufer(x: Float, y: Float, bw: Int, bh: Int): Float {
    val u = x / bw; val v = y / bh
    val mancha = Math.exp(-(((u - 0.3) * (u - 0.3) + (v - 0.25) * (v - 0.25)) / 0.01)).toFloat()
    return 0.3f * u + 0.15f * v + 0.6f * mancha
  }

  /** Miniatura del ANÁLISIS: fotograma derecho (afinDerecho con el giro verdadero) promediado por celdas. */
  private fun miniAnalisis(bw: Int, bh: Int, rot: Int, espejado: Boolean = false): FloatArray {
    val tam = IntArray(2)
    val af = MapeoCamara.afinDerecho(0, 0, bw, bh, rot, tam)
    val a = af[0]; val b = af[1]; val tx = af[2]; val c = af[3]; val d = af[4]; val ty = af[5]
    val det = a * d - b * c
    val out = FloatArray(MW * MH)
    for (cy in 0 until MH) for (cx in 0 until MW) {
      var s = 0f
      for (k in 0 until 16) {
        val fx = (cx + (k % 4 + 0.5f) / 4) / MW
        val px = (if (espejado) 1f - fx else fx) * tam[0]; val py = (cy + (k / 4 + 0.5f) / 4) / MH * tam[1]
        val x = (d * (px - tx) - b * (py - ty)) / det; val y = (-c * (px - tx) + a * (py - ty)) / det
        s += escenaBufer(x, y, bw, bh)
      }
      out[cy * MW + cx] = s / 16
    }
    return out
  }

  /** Miniatura del FONDO PINTADO con unos parámetros de matrizBuffer (lógico = fotograma derecho del análisis). */
  private fun miniPintado(bw: Int, bh: Int, rotVerdadera: Int, rot: Int, espejo: Boolean): FloatArray {
    val par = rotVerdadera % 180 == 0
    val lw = if (par) bw else bh; val lh = if (par) bh else bw
    val m = FloatArray(16)
    MapeoCamara.matrizBuffer(bw, bh, rot, lw, lh, null, m, espejo)
    val out = FloatArray(MW * MH)
    for (cy in 0 until MH) for (cx in 0 until MW) {
      var s = 0f
      for (k in 0 until 16) {
        val u = (cx + (k % 4 + 0.5f) / 4) / MW; val v = (cy + (k / 4 + 0.5f) / 4) / MH
        val ts = m[0] * u + m[4] * v + m[12]; val tt = m[1] * u + m[5] * v + m[13]
        s += escenaBufer(ts * bw, tt * bh, bw, bh)
      }
      out[cy * MW + cx] = s / 16
    }
    return out
  }

  @Test
  fun laAutocomprobacionReconoceElFondoBienOrientado() {
    for (rot in listOf(90, 270)) {
      val (lw, lh) = 360 to 640
      val o = MapeoCamara.mejorGiro(miniPintado(640, 360, rot, rot, false), miniAnalisis(640, 360, rot), MW, MH, 640, 360, null, rot, false, lw, lh)
      assertTrue("rot $rot: ${o.giro} ${o.error}/${o.segundo}", MapeoCamara.verificada(o, rot, false))
    }
  }

  @Test
  fun laAutocomprobacionCorrigeCualquierGiroOEspejoEquivocado() {
    // sensor frontal (270) y trasero (90); el fondo configurado con cualquier giro (doble, ausente, de más) ± espejo
    for (verdadera in listOf(90, 270)) for (conf in listOf(0, 90, 180, 270)) for (esp in listOf(false, true)) {
      var r = conf; var e = esp
      // como en el motor: se comprueba, se corrige y se vuelve a comprobar (con una corrección basta)
      var ok = false
      for (intento in 0 until 2) {
        val o = MapeoCamara.mejorGiro(miniPintado(640, 360, verdadera, r, e), miniAnalisis(640, 360, verdadera), MW, MH, 640, 360, null, r, e, 360, 640)
        if (MapeoCamara.verificada(o, r, e)) { ok = true; break }
        val c = MapeoCamara.corregir(r, e, o); r = c.first; e = c.second
      }
      assertTrue("verdadera $verdadera, configurada $conf espejo $esp → $r $e", ok)
      assertEquals("giro final", verdadera, r)
      assertEquals("espejo final", false, e)
    }
  }

  @Test
  fun conLaVistaPreviaEspejadaRespectoAlAnalisisTambienSeVerifica() {
    // algunas frontales con HAL propia entregan el búfer de la vista previa espejado respecto al del análisis
    for (verdadera in listOf(90, 270)) for (conf in listOf(0, 90, 180, 270)) for (esp in listOf(false, true)) {
      var r = conf; var e = esp
      var ok = false
      for (intento in 0 until 2) {
        val o = MapeoCamara.mejorGiro(miniPintado(640, 360, verdadera, r, e), miniAnalisis(640, 360, verdadera, espejado = true), MW, MH, 640, 360, null, r, e, 360, 640)
        if (MapeoCamara.verificada(o, r, e)) { ok = true; break }
        val c = MapeoCamara.corregir(r, e, o); r = c.first; e = c.second
      }
      assertTrue("espejada: verdadera $verdadera, configurada $conf espejo $esp → $r $e", ok)
      assertEquals(verdadera, r)
      assertEquals("se corrige con espejo", true, e)
    }
  }
}

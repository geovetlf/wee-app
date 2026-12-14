package expo.modules.avatarenvivo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

/*
 * Prueba del dueño en su teléfono y su corrección (2026-12-13): en «Avatar» la escena real se ve COMPLETA y nítida y
 * solo cambia la cara («si estoy en la Torre Eiffel… solamente cambia mi rostro por el de mi avatar»); la cara real
 * no aparece nunca; con la mano delante, el avatar no se deforma con puntos basura y vuelve suave.
 */
class ComposicionYOclusionTest {

  private fun malla(): AvatarPreparadoNativo.Malla {
    val caso = Fixtures.leer("avatar-preparado-caso1.json")
    return LectorDeAvatar.leer(Fixtures.aMapa(caso.getJSONObject("salidaEsperada"))) as AvatarPreparadoNativo.Malla
  }

  @Test
  fun elColorDeLaFotoSeIgualaALaEscenaSinPasarse() {
    val neutro = Composicion.tinte(null, floatArrayOf(0.5f, 0.5f, 0.5f))
    for (c in neutro) assertEquals(1f, c, 0f)
    val igual = Composicion.tinte(floatArrayOf(0.6f, 0.5f, 0.4f), floatArrayOf(0.6f, 0.5f, 0.4f))
    for (c in igual) assertEquals(1f, c, 1e-6f)
    // escena oscura y cálida: la foto baja y se calienta, pero acotado
    val noche = Composicion.tinte(floatArrayOf(0.25f, 0.15f, 0.05f), floatArrayOf(0.7f, 0.55f, 0.45f))
    for (c in noche) assertTrue("acotado: $c", c >= 1f + (Composicion.TINTE_MIN - 1f) * Composicion.FUERZA_TINTE - 1e-6f && c < 1f)
    assertTrue("más rojo que azul", noche[0] >= noche[2])
  }

  @Test
  fun colorMedioLeeLaPielEnLosPuntos() {
    val p = FloatArray(2 * 468) { 5f }
    val c = Composicion.colorMedio(p, 10, 10) { _, _ -> 0xff336699.toInt() }!!
    assertEquals(0x33 / 255f, c[0], 1e-6f); assertEquals(0x66 / 255f, c[1], 1e-6f); assertEquals(0x99 / 255f, c[2], 1e-6f)
    assertNull("fuera del cuadro", Composicion.colorMedio(FloatArray(2 * 468) { -1f }, 10, 10) { _, _ -> 0 })
  }

  // ------------------------------------------------------------ nunca la cara real

  @Test
  fun alPerderLaCaraElAvatarLaSigueTapandoYLuegoLaGrabacionVaEnNegro() {
    for (n in 0..Composicion.MARGEN_SIN_CARA) {
      assertTrue("sigue cubierta con $n sin cara", Composicion.caraCubierta(n))
      assertFalse(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = Composicion.caraCubierta(n), modo = ModoAvatar.AVATAR, orientacionVerificada = true))
    }
    val n = Composicion.MARGEN_SIN_CARA + 1
    assertFalse(Composicion.caraCubierta(n))
    assertTrue("pasado el margen, negro (nunca la cara real)",
      MotorGL.soloNegroEnGrabacion(hayAvatarPintado = Composicion.caraCubierta(n), modo = ModoAvatar.AVATAR, orientacionVerificada = true))
  }

  // ------------------------------------------------------------ (B) oclusión (mano delante)

  private fun neutra(): Pair<FloatArray, FloatArray> {
    val c = Fixtures.leer("pose-casos.json").getJSONArray("casos").getJSONObject(0).getJSONObject("entrada")
    return Fixtures.floats(c.getJSONArray("Nu")) to Fixtures.floats(c.getJSONArray("NuZ"))
  }

  private fun ancho(p: FloatArray) = hypot((p[2 * 234] - p[2 * 454]).toDouble(), (p[2 * 234 + 1] - p[2 * 454 + 1]).toDouble())

  private fun similitud(p: FloatArray, esc: Double, ang: Double, tx: Double, ty: Double) = FloatArray(p.size).also { o ->
    val c = esc * cos(ang); val s = esc * sin(ang)
    for (k in 0 until p.size / 2) {
      o[2 * k] = (c * p[2 * k] - s * p[2 * k + 1] + tx).toFloat()
      o[2 * k + 1] = (s * p[2 * k] + c * p[2 * k + 1] + ty).toFloat()
    }
  }

  private fun resultado(p: FloatArray, z: FloatArray, bs: Map<String, Float> = emptyMap()) = ResultadoDeCara(
    tiempoNs = 0L, ancho = 720, alto = 1280, puntos = p, blendshapes = bs,
    guinada = 0f, cabeceo = 0f, alabeo = 0f, msDeteccion = 0f, profundidad = z,
  )

  @Test
  fun caraNormalGiradaOConLaBocaAbiertaNoEsOclusion() {
    val (nu, nuZ) = neutra()
    val s = Seguimiento()
    assertFalse("la propia neutra", s.esOclusion(nu, nuZ, nu))
    assertFalse("más cerca, inclinada y desplazada", s.esOclusion(nu, nuZ, similitud(nu, 1.25, 0.2, 40.0, -30.0)))
    val girada = FloatArray(nu.size)
    girar(nu, nuZ, 468, null, centroRigido(nu, nuZ), 0.45, 0.2, girada, null)
    assertFalse("girada 26° y cabeceo 11°", s.esOclusion(nu, nuZ, girada))
    // boca muy abierta: barbilla y labio inferior bajan un 30 % del ancho de la cara
    val w = ancho(nu)
    val boca = nu.copyOf()
    for (k in intArrayOf(152, 148, 176, 149, 150, 377, 400, 378, 379, 17, 84, 314, 14, 87, 317, 178, 402)) boca[2 * k + 1] += (0.3 * w).toFloat()
    assertFalse("boca muy abierta", s.esOclusion(nu, nuZ, boca))
  }

  @Test
  fun puntosBasuraPorUnaManoSonOclusion() {
    val (nu, nuZ) = neutra()
    val s = Seguimiento()
    val w = ancho(nu)
    val rnd = java.util.Random(7)
    // mano delante de los ojos: los rígidos saltan
    val ojos = nu.copyOf()
    for (k in intArrayOf(33, 133, 362, 263, 168, 6, 197, 195, 10, 151, 9)) {
      ojos[2 * k] += ((rnd.nextDouble() - 0.5) * 0.4 * w).toFloat()
      ojos[2 * k + 1] += ((rnd.nextDouble() - 0.5) * 0.4 * w).toFloat()
    }
    assertTrue("rígidos rotos", s.esOclusion(nu, nuZ, ojos))
    // mano delante de la boca: la parte de abajo de la cara se desparrama
    val boca = nu.copyOf()
    val yNariz = nu[2 * 1 + 1]
    for (k in 0 until 468) if (nu[2 * k + 1] > yNariz) {
      boca[2 * k] += ((rnd.nextDouble() - 0.5) * 1.6 * w).toFloat()
      boca[2 * k + 1] += ((rnd.nextDouble() - 0.5) * 1.6 * w).toFloat()
    }
    assertTrue("mitad de abajo desparramada", s.esOclusion(nu, nuZ, boca))
  }

  @Test
  fun conOclusionElAvatarSeCongelaYVuelveSuave() {
    val (nu, nuZ) = neutra()
    val s = Seguimiento()
    repeat(20) { s.procesar(resultado(nu, nuZ)) } // calibra (15) y estabiliza
    val antes = s.ultimo!!.puntos!!.copyOf()
    // fotograma con la mano: se descarta, los puntos no cambian
    val basura = nu.copyOf().also { b -> for (k in intArrayOf(33, 133, 362, 263, 168, 6, 10, 151)) b[2 * k] += (0.5 * ancho(nu)).toFloat() }
    val e = s.procesar(resultado(basura, nuZ))
    assertTrue(s.ultimoOcluido)
    assertEquals("sigue habiendo cara (el avatar no desaparece)", 0, e.sinCara)
    for (i in antes.indices) assertEquals("U congelado [$i]", antes[i].toDouble(), e.puntos!![i].toDouble(), 1e-6)
    // vuelve la cara, 30 px más allá: el primer paso es suave (≤ 20 %), no un salto
    val vuelta = similitud(nu, 1.0, 0.0, 30.0, 0.0)
    val e2 = s.procesar(resultado(vuelta, nuZ))
    assertFalse(s.ultimoOcluido)
    val paso = e2.puntos!![2 * 168] - antes[2 * 168]
    assertTrue("paso suave tras la oclusión ($paso)", paso > 0f && paso <= 30f * 0.2f + 1e-3f)
  }

  @Test
  fun elParpadeoSeVe() {
    // Con eyeBlink 0,45 (un parpadeo real que el suavizado dejaba a medias) el ojo queda cerrado del todo.
    assertEquals(1f, cierreDeOjoVivo(0.45f), 1e-6f)
    assertEquals(0f, cierreDeOjoVivo(0.05f), 1e-6f)
    // y el blendshape del parpadeo sube de golpe (no 0,4·previo + 0,6·nuevo)
    val (nu, nuZ) = neutra()
    val s = Seguimiento()
    s.procesar(resultado(nu, nuZ, mapOf("eyeBlinkLeft" to 0f)))
    val e = s.procesar(resultado(nu, nuZ, mapOf("eyeBlinkLeft" to 0.7f)))
    assertEquals(0.7f, e.blendshapes["eyeBlinkLeft"]!!, 1e-6f)
  }

  @Test
  fun unTatuajeDeRayasDe8PxPierdeSuForma() {
    // rayas de 8 px (periodo 16) de luminancia 0,3 / 0,7 sobre la piel del cuello, en vertical y en horizontal
    for (vertical in listOf(true, false)) {
      fun lum(x: Float, y: Float): Float = if ((Math.floor((if (vertical) x else y) / 8.0).toInt() and 1) == 0) 0.3f else 0.7f
      var mn = 1f; var mx = 0f
      for (p in 0 until 32) {
        val r = Composicion.luzDePiel(lum = { dx, dy -> lum(p + 0.5f + dx, p + 0.5f + dy) })
        mn = minOf(mn, r); mx = maxOf(mx, r)
      }
      assertTrue("contraste ${mx - mn} < 15 % del original 0,4", (mx - mn) < 0.15f * 0.4f)
    }
    // la luz grande se conserva: un degradado lineal pasa igual
    val r = Composicion.luzDePiel(lum = { dx, _ -> 0.5f + 0.001f * dx })
    assertEquals(0.5f, r, 1e-4f)
  }

  @Test
  fun elBordePielCamisaNoTieneHalo() {
    // piel (0,6) a la izquierda de x = 0; camisa negra (0,05) a la derecha
    val lum = { x: Float -> if (x < 0f) 0.6f else 0.05f }
    val piel = { x: Float -> if (x < 0f) 1f else 0f }
    val centro = Composicion.luzDePiel({ dx, _ -> lum(-40f + dx) }, { dx, _ -> piel(-40f + dx) })
    val borde = Composicion.luzDePiel({ dx, _ -> lum(-4f + dx) }, { dx, _ -> piel(-4f + dx) })
    assertTrue("a 4 px del borde $borde frente a $centro", kotlin.math.abs(borde - centro) < 0.08f * centro)
    // sin ponderar sí habría halo (control)
    val sinPeso = Composicion.luzDePiel(lum = { dx, _ -> lum(-4f + dx) })
    assertTrue(kotlin.math.abs(sinPeso - centro) > 0.08f * centro)
  }

  @Test
  fun enUnaZonaDePielPequenaManaLaLuzMedia() {
    // un dedo: solo la muestra (−4, −4) es piel; con detalle fino 0,9 en el píxel y media de la piel 0,5
    val r = Composicion.luzDePiel(
      lum = { dx, dy -> if (dx == 0f && dy == 0f) 0.9f else 0.2f },
      piel = { dx, dy -> if (dx == -4f && dy == -4f) 1f else 0f },
      media = 0.5f,
    )
    assertEquals(0.5f * 0.7f + 0.9f * 0.3f, r, 1e-5f)
  }

  @Test
  fun sinPlacaNuncaHayUnColorPlanoDeRelleno() {
    // 1) el shader no tiene ningún color constante de relleno (vec3 con solo números)
    val literal = Regex("""vec3\(\s*-?[0-9.]+\s*(,\s*-?[0-9.]+\s*){0,2}\)""")
    val enFondo = literal.findAll(Shaders.FRAG_FONDO).map { it.value }
      .filterNot { it.replace(" ", "") == "vec3(0.299,0.587,0.114)" } // pesos de luminancia, no un color
      .toList()
    assertTrue("colores constantes en FRAG_FONDO: $enFondo", enFondo.isEmpty())
    // 2) el relleno sin placa sale del fondo REAL de fuera de la cabeza: en un fotograma sintético (degradado de
    //    fondo, cabeza en el centro), los píxeles tapados toman colores del fondo, variados y nunca de la cabeza
    val lw = 360; val lh = 640
    val cab = floatArrayOf(0.5f, 0.4f, 0.12f, lw.toFloat() / lh)
    fun enCabeza(u: Float, v: Float) = kotlin.math.hypot((u - cab[0]) * cab[3], v - cab[1]) < 1.6f * cab[2]
    fun fondo(u: Float, v: Float) = (u * 200).toInt() * 256 + (v * 200).toInt() // color distinto en cada sitio
    val colores = HashSet<Int>()
    val q = FloatArray(2)
    var tapados = 0
    for (y in 0 until lh step 4) for (x in 0 until lw step 4) {
      val u = (x + 0.5f) / lw; val v = (y + 0.5f) / lh
      if (!enCabeza(u, v)) continue
      tapados++
      Composicion.puntoDeRelleno(u, v, cab, q)
      assertTrue("el relleno no sale de la cabeza ($u, $v) → (${q[0]}, ${q[1]})", !enCabeza(q[0], q[1]))
      colores.add(fondo(q[0], q[1]))
    }
    assertTrue("relleno variado: ${colores.size} colores en $tapados píxeles", colores.size > tapados / 10)
  }
}

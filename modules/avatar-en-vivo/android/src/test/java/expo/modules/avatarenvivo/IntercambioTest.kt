package expo.modules.avatarenvivo

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

/*
 * Prueba del dueño en su Z Flip3 (2026-12-14): el avatar era más grande que su cabeza, estaba más abajo, arrastraba el
 * fondo y el busto de la foto y el pelo real asomaba encima. Sustitución de rostro alineada (Intercambio): la cara va
 * EXACTAMENTE en los puntos en vivo y la cabeza del avatar, con forma de cabeza, tapa la cabeza real.
 */
class IntercambioTest {

  private fun malla(): AvatarPreparadoNativo.Malla {
    val caso = Fixtures.leer("avatar-preparado-caso1.json")
    return LectorDeAvatar.leer(Fixtures.aMapa(caso.getJSONObject("salidaEsperada"))) as AvatarPreparadoNativo.Malla
  }

  /** Los 468 puntos de la foto movidos por una similitud (la persona en otro sitio, otro tamaño y la cabeza ladeada). */
  private fun enVivo(a: FloatArray, esc: Double, ang: Double, tx: Double, ty: Double): FloatArray {
    val c = cos(ang) * esc; val s = sin(ang) * esc
    return FloatArray(2 * Geometria.N_CARA) { i ->
      val x = a[2 * (i / 2)].toDouble(); val y = a[2 * (i / 2) + 1].toDouble()
      (if (i % 2 == 0) c * x - s * y + tx else s * x + c * y + ty).toFloat()
    }
  }

  private fun anillo(P: FloatArray, r: Int): FloatArray =
    FloatArray(2 * Geometria.N_OVALO) { i -> P[2 * (Geometria.N_CARA + r * Geometria.N_OVALO + i / 2) + i % 2] }

  /** Punto dentro de un polígono (par-impar). */
  private fun dentro(pol: FloatArray, x: Double, y: Double): Boolean {
    val n = pol.size / 2
    var d = false
    var j = n - 1
    for (i in 0 until n) {
      val xi = pol[2 * i]; val yi = pol[2 * i + 1]; val xj = pol[2 * j]; val yj = pol[2 * j + 1]
      if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d
      j = i
    }
    return d
  }

  @Test
  fun laCaraVaExactamenteEnLosPuntosEnVivo() {
    val U = enVivo(malla().vertices, 0.61, 0.35, 140.0, -60.0)
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P)
    for (i in 0 until 2 * Geometria.N_CARA) assertEquals("vértice ${i / 2}", U[i], P[i], 0f)
  }

  @Test
  fun misLaEscalaPosicionYGiroQueLaCaraReal() {
    val A = malla().vertices
    val base = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(A, base)
    val esc = 0.47; val ang = -0.4; val tx = 300.0; val ty = 90.0
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(enVivo(A, esc, ang, tx, ty), P)
    val c = cos(ang) * esc; val s = sin(ang) * esc
    for (v in 0 until Intercambio.V) {
      val x = base[2 * v].toDouble(); val y = base[2 * v + 1].toDouble()
      assertEquals("x $v", c * x - s * y + tx, P[2 * v].toDouble(), 0.05)
      assertEquals("y $v", s * x + c * y + ty, P[2 * v + 1].toDouble(), 0.05)
    }
  }

  @Test
  fun laCabezaDelAvatarTapaElPeloYLasOrejasReales() {
    val U = enVivo(malla().vertices, 0.8, 0.25, 50.0, 40.0)
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P)
    val cabeza = anillo(P, 2)
    var cx = 0.0; var cy = 0.0
    for (k in Geometria.OVALO) { cx += U[2 * k]; cy += U[2 * k + 1] }
    cx /= Geometria.N_OVALO; cy /= Geometria.N_OVALO
    // «arriba» de la cara y radio hasta lo alto de la frente
    val ux = (U[2 * 10] - U[2 * 152]).toDouble(); val uy = (U[2 * 10 + 1] - U[2 * 152 + 1]).toDouble()
    val ul = hypot(ux, uy)
    val rArriba = hypot(U[2 * 10] - cx, U[2 * 10 + 1] - cy)
    // pelo real hasta 0,9 radios por encima de la frente: tapado
    for (f in doubleArrayOf(0.3, 0.6, 0.9)) {
      val x = U[2 * 10] + ux / ul * rArriba * f; val y = U[2 * 10 + 1] + uy / ul * rArriba * f
      assertTrue("pelo a $f radios sobre la frente", dentro(cabeza, x, y))
    }
    // orejas: 0,2 radios por fuera de los lados de la cara (234 y 454)
    for (k in intArrayOf(234, 454)) {
      val dx = U[2 * k] - cx; val dy = U[2 * k + 1] - cy; val d = hypot(dx, dy)
      assertTrue("oreja junto a $k", dentro(cabeza, U[2 * k] + dx / d * d * 0.2, U[2 * k + 1] + dy / d * d * 0.2))
    }
    // la cara entera queda dentro del contorno opaco
    for (k in 0 until Geometria.N_CARA) assertTrue("punto $k", dentro(cabeza, U[2 * k].toDouble(), U[2 * k + 1].toDouble()))
  }

  @Test
  fun noArrastraElBustoNiElFondoDeLaFoto() {
    val A = malla().vertices
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(A, P)
    var cx = 0.0; var cy = 0.0
    for (k in Geometria.OVALO) { cx += A[2 * k]; cy += A[2 * k + 1] }
    cx /= Geometria.N_OVALO; cy /= Geometria.N_OVALO
    val rMenton = hypot(A[2 * 152] - cx, A[2 * 152 + 1] - cy)
    val borde = anillo(P, 3)
    // bajo el mentón el borde que funde no pasa de 1,2 radios (antes 1,45 en círculo: cuello, ropa y fondo)
    val j = Geometria.OVALO.indexOf(152)
    assertTrue("mentón", hypot(borde[2 * j] - cx, borde[2 * j + 1] - cy) <= 1.2 * rMenton)
    // el borde que funde es estrecho: menos de 0,1 radios por fuera del contorno opaco, en todas las direcciones
    val cabeza = anillo(P, 2)
    for (i in 0 until Geometria.N_OVALO) {
      val k = Geometria.OVALO[i]
      val r = hypot(A[2 * k] - cx, A[2 * k + 1] - cy)
      val ancho = hypot(borde[2 * i] - cabeza[2 * i], borde[2 * i + 1] - cabeza[2 * i + 1])
      assertTrue("borde estrecho $i", ancho <= 0.1 * r)
    }
    // anillos ordenados hacia fuera (sin pliegues)
    for (i in 0 until Geometria.N_OVALO) {
      var prev = hypot(A[2 * Geometria.OVALO[i]] - cx, A[2 * Geometria.OVALO[i] + 1] - cy)
      for (r in 0 until 4) {
        val v = Geometria.N_CARA + r * Geometria.N_OVALO + i
        val d = hypot(P[2 * v] - cx, P[2 * v + 1] - cy)
        assertTrue("anillo $r en $i", d >= prev - 1e-3)
        prev = d
      }
    }
  }

  @Test
  fun alfasYTriangulosDeCadaModo() {
    val m = malla()
    val av = Intercambio.alfaAvatar()
    for (v in 0 until Intercambio.V) {
      val anillo = if (v in Geometria.N_CARA until Geometria.N_CARA + 4 * Geometria.N_OVALO) (v - Geometria.N_CARA) / Geometria.N_OVALO else -1
      assertEquals("avatar $v", if (anillo == 3) 0f else 1f, av[v], 0f)
    }
    // «Avatar» llega hasta el borde que funde
    assertTrue(m.triCabeza.any { it.toInt() >= Geometria.N_CARA + 3 * Geometria.N_OVALO && it.toInt() < Intercambio.C_DER })
    for (i in m.triCabeza) assertTrue(i.toInt() < Intercambio.V)
    val uv = Intercambio.uvs(m.vertices, m.ancho, m.alto)
    for (x in uv) assertTrue("uv en 0..1", x in 0f..1f)
    for (k in 0 until Geometria.N_CARA) assertEquals(m.uv[2 * k], uv[2 * k], 1e-5f)
  }

  @Test
  fun elParpadeoCierraSinCruzarElParpado() {
    val U = malla().vertices.copyOf(2 * Geometria.N_CARA)
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P)
    val antes = P.copyOf()
    Intercambio.cerrarOjos(P, 1f, 0f)
    for (j in 1 until Geometria.OJO_DER_SUP.size - 1) {
      val s = Geometria.OJO_DER_SUP[j]; val i = Geometria.OJO_DER_INF[j]
      val hueco0 = antes[2 * i + 1] - antes[2 * s + 1]
      val hueco1 = P[2 * i + 1] - P[2 * s + 1]
      assertTrue("se cierra $j", kotlin.math.abs(hueco1) < kotlin.math.abs(hueco0) * 0.2 + 1e-3)
      assertTrue("no cruza $j", hueco0 * hueco1 >= 0)
    }
    // el ojo izquierdo, sin cierre, no se mueve
    for (k in Geometria.OJO_IZQ_SUP) assertEquals(antes[2 * k + 1], P[2 * k + 1], 0f)
  }

  @Test
  fun losDientesSalenDelLabioHaciaDentroDeLaBoca() {
    val U = enVivo(malla().vertices, 1.0, 0.3, 0.0, 0.0)
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P)
    val sup = FloatArray(44); val inf = FloatArray(44)
    Intercambio.dientes(P, sup, inf)
    val ancho = hypot(P[2 * 308] - P[2 * 78], P[2 * 308 + 1] - P[2 * 78 + 1])
    // hacia el mentón
    val mx = (P[2 * 152] - P[2 * 13]).toDouble(); val my = (P[2 * 152 + 1] - P[2 * 13 + 1]).toDouble()
    val ml = hypot(mx, my)
    val j = 5 // centro
    val dsx = (sup[2 * (11 + j)] - sup[2 * j]).toDouble(); val dsy = (sup[2 * (11 + j) + 1] - sup[2 * j + 1]).toDouble()
    val dix = (inf[2 * (11 + j)] - inf[2 * j]).toDouble(); val diy = (inf[2 * (11 + j) + 1] - inf[2 * j + 1]).toDouble()
    val hueco = hypot(P[2 * 14] - P[2 * 13], P[2 * 14 + 1] - P[2 * 13 + 1])
    val bajo = Intercambio.DIENTES_BAJO_LABIO * ancho
    assertEquals("alto de arriba", (bajo + minOf(Intercambio.DIENTES_SUP * ancho, Intercambio.HUECO_SUP * hueco)).toDouble(), hypot(dsx, dsy), 0.01)
    assertEquals("alto de abajo", (bajo + minOf(Intercambio.DIENTES_INF * ancho, Intercambio.HUECO_INF * hueco)).toDouble(), hypot(dix, diy), 0.01)
    assertTrue("los de arriba bajan hacia el mentón", dsx * mx + dsy * my > 0.9 * hypot(dsx, dsy) * ml)
    assertTrue("los de abajo suben", dix * mx + diy * my < -0.9 * hypot(dix, diy) * ml)
  }

  @Test
  fun conLaBocaApenasAbiertaLosDientesNoLlenanElHueco() {
    val U = malla().vertices.copyOf(2 * Geometria.N_CARA)
    // labio de abajo a 2 px del de arriba en el centro
    U[2 * 14] = U[2 * 13]; U[2 * 14 + 1] = U[2 * 13 + 1] + 2f
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P)
    val sup = FloatArray(44); val inf = FloatArray(44)
    Intercambio.dientes(P, sup, inf)
    val ancho = hypot(P[2 * 308] - P[2 * 78], P[2 * 308 + 1] - P[2 * 78 + 1])
    val j = 5
    val alto = hypot(sup[2 * (11 + j)] - sup[2 * j], sup[2 * (11 + j) + 1] - sup[2 * j + 1]) - Intercambio.DIENTES_BAJO_LABIO * ancho
    assertTrue("dientes de arriba ≤ 1,2 px: $alto", alto <= 1.2f + 1e-3f)
  }

  @Test
  fun laEscalaDelUsuarioNoMueveLaCara() {
    val U = malla().vertices.copyOf(2 * Geometria.N_CARA)
    val P1 = FloatArray(2 * Intercambio.V); val P2 = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P1); Intercambio.posiciones(U, P2, 1.3f)
    for (i in 0 until 2 * (Geometria.N_CARA + Geometria.N_OVALO)) assertEquals(P1[i], P2[i], 0f)
    assertTrue((Geometria.N_CARA + Geometria.N_OVALO until Intercambio.C_DER).any { P1[2 * it] != P2[2 * it] })
  }

  @Test
  fun ojoCerradoLlevaParpado() {
    val U = malla().vertices.copyOf(2 * Geometria.N_CARA)
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P)
    val pol = FloatArray(2 * (Geometria.CONTORNO_DER.size + 1))
    Intercambio.parpado(P, Geometria.CONTORNO_DER, pol)
    assertEquals(1f, Intercambio.alfaParpado(1f), 0f)
    assertEquals(0f, Intercambio.alfaParpado(0.3f), 0f)
    val contorno = pol.copyOf(2 * Geometria.CONTORNO_DER.size)
    // el polígono agrandado cubre todo el ojo (cada punto del contorno, un poco hacia dentro)
    val cx = pol[2 * Geometria.CONTORNO_DER.size]; val cy = pol[2 * Geometria.CONTORNO_DER.size + 1]
    for (k in Geometria.CONTORNO_DER) {
      val x = cx + (P[2 * k] - cx) * 0.99; val y = cy + (P[2 * k + 1] - cy) * 0.99
      assertTrue("punto $k del ojo", dentro(contorno, x, y))
    }
  }

  @Test
  fun losTriangulosPlegadosNoTapanYLaCaraNuncaDesaparece() {
    val m = malla()
    val U = m.vertices.copyOf(2 * Geometria.N_CARA)
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P)
    val out = ShortArray(m.triCabeza.size)
    // de frente: todos los triángulos se pintan (están orientados en la foto)
    val n = Intercambio.deFrente(P, m.triCabeza, out)
    assertTrue("casi todos de frente: $n de ${m.triCabeza.size}", n >= m.triCabeza.size * 0.98)
    // espejo total (puntos raros): red de seguridad, se pintan todos
    val Pm = FloatArray(P.size) { i -> if (i % 2 == 0) -P[i] else P[i] }
    assertEquals(m.triCabeza.size, Intercambio.deFrente(Pm, m.triCabeza, out))
  }

  @Test
  fun laEscalaNuncaEncogeLaCabezaPorDentroDeLaCara() {
    val U = malla().vertices.copyOf(2 * Geometria.N_CARA)
    val P = FloatArray(2 * Intercambio.V); val P1 = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P, 0.8f); Intercambio.posiciones(U, P1, 1f)
    assertArrayEquals(P1, P, 0f)
  }

  @Test
  fun deFrenteConEspejoCuentaLoMismo() {
    val m = malla()
    val U = m.vertices.copyOf(2 * Geometria.N_CARA)
    val P = FloatArray(2 * Intercambio.V)
    Intercambio.posiciones(U, P)
    val out = ShortArray(m.triCabeza.size)
    val n = Intercambio.deFrente(P, m.triCabeza, out)
    val Pm = FloatArray(P.size) { i -> if (i % 2 == 0) -P[i] else P[i] }
    assertEquals(n, Intercambio.deFrente(Pm, m.triCabeza, out, espejo = true))
  }

  @Test
  fun elModoViejoSoloCaraEsAvatar() {
    assertEquals(ModoAvatar.AVATAR, ModoAvatar.deJs("cara"))
    assertEquals(ModoAvatar.AVATAR, ModoAvatar.deJs("loquesea"))
    assertEquals(ModoAvatar.AVATAR, ModoAvatar.deJs(null))
    assertEquals(ModoAvatar.OFF, ModoAvatar.deJs("off"))
  }

  @Test
  fun elCuelloSaleDeLaMandibulaHaciaAbajoYMasEstrecho() {
    val U = malla().vertices.copyOf(2 * Geometria.N_CARA)
    val c = FloatArray(2 * Intercambio.N_CUELLO)
    Intercambio.cuello(U, c)
    val n = Intercambio.MANDIBULA.size
    val mentonY = U[2 * 152 + 1]
    for (j in 0 until n) {
      assertTrue("fila 1 bajo el mentón", c[2 * (n + j) + 1] > mentonY)
      assertTrue("fila 2 más abajo", c[2 * (2 * n + j) + 1] > c[2 * (n + j) + 1])
    }
    val anchoMand = c[2 * (n - 1)] - c[0]
    val anchoCuello = c[2 * (2 * n - 1)] - c[2 * n]
    assertTrue("más estrecho que la mandíbula", kotlin.math.abs(anchoCuello) < kotlin.math.abs(anchoMand))
    assertEquals(4 * 3 * (n - 1), Intercambio.triCuello().size)
  }

  @Test
  fun deEspaldasConMenosDel5PorCientoDePielDeCara() {
    assertTrue(Intercambio.deEspaldas(0.02f)); assertFalse(Intercambio.deEspaldas(0.3f))
  }

  @Test
  fun elOjoAbiertoTomaLaAperturaDeLaFoto() {
    val P = malla().vertices.copyOf(2 * Geometria.N_CARA)
    val foto = Intercambio.aperturaOjos(P)
    // en vivo, ojos estrechados (contrapicado): los párpados a la mitad de su separación
    val vivo = P.copyOf()
    Intercambio.abrirComoLaFoto(vivo, floatArrayOf(foto[0] * 0.5f, foto[1] * 0.5f)) // simula el ojo estrecho
    val estrecho = Intercambio.aperturaOjos(vivo)
    assertTrue(estrecho[0] < foto[0] * 0.7f)
    Intercambio.abrirComoLaFoto(vivo, foto)
    val abierto = Intercambio.aperturaOjos(vivo)
    assertEquals(foto[0], abierto[0], foto[0] * 0.02f)
    assertEquals(foto[1], abierto[1], foto[1] * 0.02f)
  }
}

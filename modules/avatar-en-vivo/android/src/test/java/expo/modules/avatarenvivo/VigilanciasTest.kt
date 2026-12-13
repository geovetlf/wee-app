package expo.modules.avatarenvivo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Auditoría correctiva, ronda 2: B-6 (calor) y B-7 (de dónde se descargan imágenes). */
class VigilanciasTest {

  // ---------------------------------------------------------------- B-6
  @Test
  fun conCalorSeverOMasBaja15FpsYSuspendeLaDeteccion() {
    for (s in listOf(3, 4, 5, 6)) {
      val p = PoliticaTermica.de(s)
      assertEquals(15, p.fpsMaximo)
      assertFalse(p.detectar)
      assertTrue(p.caliente)
    }
  }

  @Test
  fun sinCalorSeveroTodoNormal() {
    for (s in listOf(0, 1, 2)) {
      val p = PoliticaTermica.de(s)
      assertEquals(FPS_SALIDA, p.fpsMaximo)
      assertTrue(p.detectar)
      assertFalse(p.caliente)
    }
  }

  @Test
  fun aQuinceFpsSeSaltanLosFotogramasQueLleganAntes() {
    val ms = 1_000_000L
    assertTrue(PoliticaTermica.tocaPintar(100 * ms, 0L, 15))
    assertFalse(PoliticaTermica.tocaPintar(133 * ms, 100 * ms, 15)) // 33 ms después: no
    assertTrue(PoliticaTermica.tocaPintar(166 * ms, 100 * ms, 15)) // 66 ms: sí
    assertTrue(PoliticaTermica.tocaPintar(133 * ms, 100 * ms, 30)) // sin tope, todos
  }

  // ---------------------------------------------------------------- B-7
  private val storage = "https://firebasestorage.googleapis.com/v0/b/get-wee.firebasestorage.app/o/users%2Fu1%2Fa.png?alt=media&token=x"

  @Test
  fun aceptaElStorageDeWee() {
    assertTrue(HostsDeWee.permitida(storage))
    assertTrue(HostsDeWee.permitida("https://firebasestorage.googleapis.com/v0/b/get-wee.appspot.com/o/x.png?alt=media"))
    assertTrue(HostsDeWee.permitida("https://storage.googleapis.com/get-wee.firebasestorage.app/users/u1/a.png"))
  }

  @Test
  fun rechazaOtrosHostsCubosYFormas() {
    for (u in listOf(
      "https://firebasestorage.googleapis.com/v0/b/otro-proyecto.appspot.com/o/x.png",
      "https://storage.googleapis.com/otro-cubo/x.png",
      "https://evil.example.com/v0/b/get-wee.firebasestorage.app/o/x.png",
      "https://firebasestorage.googleapis.com.evil.com/v0/b/get-wee.firebasestorage.app/o/x.png",
      "http://firebasestorage.googleapis.com/v0/b/get-wee.firebasestorage.app/o/x.png",
      "https://user@firebasestorage.googleapis.com/v0/b/get-wee.firebasestorage.app/o/x.png",
      "https://firebasestorage.googleapis.com:8443/v0/b/get-wee.firebasestorage.app/o/x.png",
      "https://lh3.googleusercontent.com/a/foto",
      "https://abcdef0123456789abcdef0123456789.r2.cloudflarestorage.com/wee-media/x.png",
      "no es una url",
      "",
    )) assertFalse(u, HostsDeWee.permitida(u))
  }

  @Test
  fun lasRedireccionesSoloSeSiguenDentroDeWee() {
    val otra = "https://storage.googleapis.com/get-wee.firebasestorage.app/users/u1/b.png"
    assertEquals(otra, HostsDeWee.siguiente(storage, otra))
    assertNull(HostsDeWee.siguiente(storage, "https://evil.example.com/x.png"))
    assertNull(HostsDeWee.siguiente(storage, "http://storage.googleapis.com/get-wee.firebasestorage.app/x.png"))
    assertNull(HostsDeWee.siguiente(storage, null))
    assertNull(HostsDeWee.siguiente(storage, "  "))
    // relativa: se resuelve contra la actual y sigue en el cubo de Weë
    assertEquals(
      "https://firebasestorage.googleapis.com/v0/b/get-wee.firebasestorage.app/o/otro.png",
      HostsDeWee.siguiente(storage, "/v0/b/get-wee.firebasestorage.app/o/otro.png"),
    )
    // relativa que sale del cubo
    assertNull(HostsDeWee.siguiente(storage, "/v0/b/otro.appspot.com/o/x.png"))
  }
}

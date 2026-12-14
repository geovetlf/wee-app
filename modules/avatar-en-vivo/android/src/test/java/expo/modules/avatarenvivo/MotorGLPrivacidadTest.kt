package expo.modules.avatarenvivo

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Nunca la cara real (auditoría correctiva, ronda 2; actualizada el 2026-12-13): con filtro, la escena real se ve
 * entera, pero si no hay avatar tapando la cara el fotograma GRABADO va en negro. La cara perdida dentro del margen
 * sigue cubierta (ComposicionYOclusionTest).
 */
class MotorGLPrivacidadTest {
  @Test
  fun sinAvatarPintadoLaGrabacionVaEnNegro() {
    assertTrue(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = false, modo = ModoAvatar.AVATAR, orientacionVerificada = true))
  }

  @Test
  fun conAvatarPintadoSeGrabaLaEscena() {
    assertFalse(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = true, modo = ModoAvatar.AVATAR, orientacionVerificada = true))
  }

  @Test
  fun sinFiltroElegidoAManoGrabaLaCamara() {
    assertFalse(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = false, modo = ModoAvatar.OFF, orientacionVerificada = true))
  }

  @Test
  fun laGrabacionNoCongelaElAvatarMasDe200ms() {
    // revisión experta R9: la vista previa aguanta MARGEN_SIN_CARA; la grabación solo MARGEN_SIN_CARA_GRABACION
    assertTrue(Composicion.MARGEN_SIN_CARA_GRABACION < Composicion.MARGEN_SIN_CARA)
    for (n in 0..Composicion.MARGEN_SIN_CARA_GRABACION) assertTrue(Composicion.caraCubiertaEnGrabacion(n))
    val n = Composicion.MARGEN_SIN_CARA_GRABACION + 1
    assertTrue(Composicion.caraCubierta(n))
    assertTrue(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = Composicion.caraCubiertaEnGrabacion(n), modo = ModoAvatar.AVATAR, orientacionVerificada = true))
  }

  @Test
  fun sinOrientacionVerificadaLaGrabacionVaEnNegro() {
    // prueba real b1e69b3e: el fondo girado enseñaba la cara real con el avatar «pintado» al lado
    assertTrue(MotorGL.soloNegroEnGrabacion(true, ModoAvatar.AVATAR, orientacionVerificada = false))
    assertFalse(MotorGL.soloNegroEnGrabacion(true, ModoAvatar.AVATAR, orientacionVerificada = true))
    assertTrue(MotorGL.soloNegroEnGrabacion(false, ModoAvatar.AVATAR, orientacionVerificada = true))
    // «Sin filtro» elegido a mano sigue siendo la cámara tal cual
    assertFalse(MotorGL.soloNegroEnGrabacion(false, ModoAvatar.OFF, orientacionVerificada = false))
  }
}

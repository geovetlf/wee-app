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
    assertTrue(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = false, modo = ModoAvatar.AVATAR))
    assertTrue(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = false, modo = ModoAvatar.CARA))
  }

  @Test
  fun conAvatarPintadoSeGrabaLaEscena() {
    assertFalse(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = true, modo = ModoAvatar.AVATAR))
    assertFalse(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = true, modo = ModoAvatar.CARA))
  }

  @Test
  fun sinFiltroElegidoAManoGrabaLaCamara() {
    assertFalse(MotorGL.soloNegroEnGrabacion(hayAvatarPintado = false, modo = ModoAvatar.OFF))
  }
}

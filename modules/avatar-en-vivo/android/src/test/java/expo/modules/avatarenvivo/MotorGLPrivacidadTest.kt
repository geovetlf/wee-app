package expo.modules.avatarenvivo

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** La grabación nunca lleva la cámara cruda cuando no se pinta avatar (auditoría correctiva, ronda 2). */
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

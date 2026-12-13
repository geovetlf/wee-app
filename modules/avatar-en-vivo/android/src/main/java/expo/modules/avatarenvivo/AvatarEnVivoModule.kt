package expo.modules.avatarenvivo

/*
 * Módulo Expo «AvatarEnVivo» (autolinking local desde modules/). API: src/AvatarEnVivo.types.ts. Pieza 0 (coordinador).
 */

import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaCodecList
import android.media.MediaFormat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AvatarEnVivoModule : Module() {

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AvatarEnVivo")

    Function("estaDisponible") { disponible() }

    AsyncFunction("detectarAvatar") { uri: String, promesa: Promise ->
      try {
        val bmp = CargadorDeImagen.cargar(context, uri)
        val d = DeteccionDeImagen.detectar(context, bmp)
        val puntos = d.puntos
        if (puntos == null) {
          promesa.resolve(mapOf("tipo" to "sin-cara", "ancho" to d.ancho, "alto" to d.alto, "transparente" to d.transparente))
        } else {
          promesa.resolve(
            mapOf(
              "tipo" to "cara",
              "ancho" to d.ancho,
              "alto" to d.alto,
              "puntos" to puntos.map { it.toDouble() },
              "profundidad" to (d.profundidad ?: FloatArray(puntos.size / 2)).map { it.toDouble() },
              "piel" to (d.piel ?: intArrayOf(214, 170, 140)).toList(),
              "pestana" to (d.pestana ?: intArrayOf(40, 28, 24)).toList(),
              "transparente" to d.transparente,
            )
          )
        }
      } catch (e: ErrorAvatar) {
        promesa.reject(e.codigo.js, e.message, e)
      } catch (e: Throwable) {
        promesa.reject(CodigoError.DETECTOR_NO_DISPONIBLE.js, e.message, e)
      }
    }

    View(AvatarEnVivoView::class) {
      Events("onEstado", "onError")

      Prop("activa") { v: AvatarEnVivoView, activa: Boolean -> v.fijarActiva(activa) }
      Prop("camara") { v: AvatarEnVivoView, camara: String? -> v.fijarCamara(camara) }
      Prop("modo") { v: AvatarEnVivoView, modo: String? -> v.fijarModo(modo) }
      Prop("avatar") { v: AvatarEnVivoView, avatar: Map<String, Any?>? -> v.fijarAvatar(avatar) }
      Prop("imagenAvatar") { v: AvatarEnVivoView, uri: String? -> v.fijarImagenAvatar(uri) }
      Prop("intensidad") { v: AvatarEnVivoView, x: Double? -> v.fijarIntensidad(x) }
      Prop("escala") { v: AvatarEnVivoView, x: Double? -> v.fijarEscala(x) }
      // Filtros gratis del Weël (todo en la GPU; también en el MP4)
      Prop("filtro") { v: AvatarEnVivoView, id: String? -> v.fijarFiltro(id) }
      Prop("retoque") { v: AvatarEnVivoView, x: Double? -> v.fijarRetoque(x) }
      Prop("piezas") { v: AvatarEnVivoView, piezas: List<Map<String, Any?>>? -> v.fijarPiezas(piezas) }

      AsyncFunction("grabar") { v: AvatarEnVivoView, opciones: Map<String, Any?>?, promesa: Promise -> v.grabar(opciones, promesa) }
      AsyncFunction("pararGrabacion") { v: AvatarEnVivoView -> v.pararGrabacion() }
      AsyncFunction("recalibrar") { v: AvatarEnVivoView -> v.recalibrar() }

      OnViewDestroys { v: AvatarEnVivoView -> v.destruir() }
    }
  }

  /** OpenGL ES 3 (holgura: el motor usa ES 2), alguna cámara y un codificador H.264. */
  private fun disponible(): Boolean = try {
    val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val gles3 = am.deviceConfigurationInfo.reqGlEsVersion >= 0x30000
    val camara = context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
    val avc = MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos.any { info ->
      info.isEncoder && info.supportedTypes.any { it.equals(MediaFormat.MIMETYPE_VIDEO_AVC, ignoreCase = true) }
    }
    gles3 && camara && avc
  } catch (_: Throwable) {
    false
  }
}

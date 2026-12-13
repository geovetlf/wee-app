// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Módulo Expo «AvatarEnVivo» (iOS). API JS común: src/AvatarEnVivo.types.ts. Mismos nombres que en Android:
//   estaDisponible(), detectarAvatar(uri)  +  vista <AvatarEnVivoView> con props, eventos y funciones grabar / pararGrabacion / recalibrar.
// Las firmas de la Expo Modules API están escritas de memoria de docs.expo.dev/modules; las dudas llevan «VERIFICAR».

import ExpoModulesCore
import AVFoundation
import OpenGLES

/// Error con código estable para JS (el `detalle` es técnico, en inglés, sin datos de la cara).
final class ErrorAvatarExpo: Exception {
  private let codigoJs: String
  private let detalleJs: String
  init(_ e: ErrorAvatar) {
    codigoJs = e.codigo.js
    detalleJs = e.detalle ?? e.codigo.js
    super.init() // VERIFICAR: init designado de Exception (file:line:function: con valores por defecto)
  }
  override var reason: String { return detalleJs }   // VERIFICAR: `reason` es sobrescribible
  override var code: String { return codigoJs }      // VERIFICAR: `code` es sobrescribible
}

public class AvatarEnVivoModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AvatarEnVivo")

    // true si el dispositivo tiene lo necesario (OpenGL ES, cámara, modelo del detector). Sin red, sin permisos.
    Function("estaDisponible") { () -> Bool in
      return AvatarEnVivoModule.comprobarDisponible()
    }

    // Detecta la cara en la imagen del avatar (modo IMAGE). No guarda nada ni sale del teléfono.
    AsyncFunction("detectarAvatar") { (uri: String) -> [String: Any] in
      do {
        return try DeteccionDeImagen.detectar(uri: uri)
      } catch let e as ErrorAvatar {
        throw ErrorAvatarExpo(e)
      }
    }

    View(AvatarEnVivoView.self) {
      Events("onEstado", "onError")

      Prop("activa") { (view: AvatarEnVivoView, valor: Bool?) in
        view.activa = valor ?? false
      }
      Prop("camara") { (view: AvatarEnVivoView, valor: String?) in
        view.camaraFrontal = (valor != "trasera")
      }
      Prop("modo") { (view: AvatarEnVivoView, valor: String?) in
        view.modo = ModoAvatar.deJs(valor)
      }
      Prop("avatar") { (view: AvatarEnVivoView, valor: [String: Any]?) in // VERIFICAR: Dictionary opcional como prop
        view.avatarDict = valor
        view.avatarSucio = true
      }
      Prop("imagenAvatar") { (view: AvatarEnVivoView, valor: String?) in
        view.imagenAvatar = valor
        view.avatarSucio = true
      }
      Prop("intensidad") { (view: AvatarEnVivoView, valor: Double?) in
        view.intensidad = valor ?? 1.1
      }
      Prop("escala") { (view: AvatarEnVivoView, valor: Double?) in
        view.escala = valor ?? 1
      }

      // Se aplica una vez, con todas las props de la tanda ya fijadas. VERIFICAR: OnViewDidUpdateProps existe en esta versión de expo-modules-core.
      OnViewDidUpdateProps { (view: AvatarEnVivoView) in
        view.alActualizarProps()
      }

      AsyncFunction("grabar") { (view: AvatarEnVivoView, opciones: [String: Any]?, promise: Promise) in
        view.grabar(opciones, promise)
      }
      AsyncFunction("pararGrabacion") { (view: AvatarEnVivoView, promise: Promise) in
        view.pararGrabacion(promise)
      }
      AsyncFunction("recalibrar") { (view: AvatarEnVivoView) in
        view.recalibrar()
      }
    }
  }

  static func comprobarDisponible() -> Bool {
    guard EAGLContext(api: .openGLES2) != nil else { return false }
    guard AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) != nil
            || AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) != nil else { return false }
    return DetectorMediaPipeIOS.rutaDelModelo() != nil
  }
}

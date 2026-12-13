// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Cámara iOS: AVCaptureSession 1280×720 con salida de vídeo BGRA y, si hay permiso, de audio.
// La conexión de vídeo entrega los fotogramas YA EN VERTICAL (720×1280) y SIN espejo: el espejo de la frontal
// se aplica solo al pintar (u_espejo = -1). Los permisos los pide la pantalla con expo-camera; aquí solo se comprueban.

import Foundation
import AVFoundation

final class CamaraAV: NSObject, CamaraDeAvatar, AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {
  private let sesion = AVCaptureSession()
  private let colaSesion = DispatchQueue(label: "avatar-sesion")
  private let colaVideo = DispatchQueue(label: "avatar-video", qos: .userInteractive)
  private let colaAudio = DispatchQueue(label: "avatar-audio", qos: .userInitiated)
  private let salidaVideo = AVCaptureVideoDataOutput()
  private let salidaAudio = AVCaptureAudioDataOutput()

  // Solo se tocan en colaSesion (salvo los manejadores, que se fijan antes de arrancar).
  private var entradaVideo: AVCaptureDeviceInput?
  private var entradaAudio: AVCaptureDeviceInput?
  private var observadores: [NSObjectProtocol] = []

  private var alVideo: ((CMSampleBuffer) -> Void)?
  private var alAudio: ((CMSampleBuffer) -> Void)?
  private var alFallar: ((ErrorAvatar) -> Void)?

  private let candado = NSLock()
  private var _tieneAudio = false
  var tieneAudio: Bool {
    candado.lock(); defer { candado.unlock() }
    return _tieneAudio
  }
  private func fijarTieneAudio(_ v: Bool) { candado.lock(); _tieneAudio = v; candado.unlock() }

  // ---------------------------------------------------------------- API

  func iniciar(frontal: Bool,
               alVideo: @escaping (CMSampleBuffer) -> Void,
               alAudio: @escaping (CMSampleBuffer) -> Void,
               alFallar: @escaping (ErrorAvatar) -> Void) {
    colaSesion.async { [self] in
      self.alVideo = alVideo
      self.alAudio = alAudio
      self.alFallar = alFallar

      guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else {
        alFallar(ErrorAvatar(.sinPermisoCamara)); return
      }
      guard configurarVideo(frontal: frontal) else { return }
      configurarAudio()
      observar()
      if !sesion.isRunning { sesion.startRunning() }
    }
  }

  func cambiar(frontal: Bool) {
    colaSesion.async { [self] in
      guard sesion.isRunning || entradaVideo != nil else { return }
      _ = configurarVideo(frontal: frontal)
    }
  }

  func parar() {
    colaSesion.async { [self] in
      for o in observadores { NotificationCenter.default.removeObserver(o) }
      observadores = []
      if sesion.isRunning { sesion.stopRunning() }
      salidaVideo.setSampleBufferDelegate(nil, queue: nil)
      salidaAudio.setSampleBufferDelegate(nil, queue: nil)
      sesion.beginConfiguration()
      for i in sesion.inputs { sesion.removeInput(i) }
      for o in sesion.outputs { sesion.removeOutput(o) }
      sesion.commitConfiguration()
      entradaVideo = nil
      entradaAudio = nil
      fijarTieneAudio(false)
      alVideo = nil; alAudio = nil; alFallar = nil
    }
  }

  // ---------------------------------------------------------------- configuración (siempre en colaSesion)

  /// (Re)configura la entrada de vídeo y la conexión. Devuelve false (tras avisar) si no se pudo.
  private func configurarVideo(frontal: Bool) -> Bool {
    guard let dispositivo = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: frontal ? .front : .back),
          let entrada = try? AVCaptureDeviceInput(device: dispositivo) else {
      alFallar?(ErrorAvatar(.camaraOcupada, "no-camera-device")); return false
    }
    sesion.beginConfiguration()
    if let vieja = entradaVideo { sesion.removeInput(vieja); entradaVideo = nil }
    guard sesion.canAddInput(entrada) else {
      sesion.commitConfiguration()
      alFallar?(ErrorAvatar(.camaraOcupada, "cannot-add-input")); return false
    }
    sesion.addInput(entrada)
    entradaVideo = entrada
    if sesion.canSetSessionPreset(.hd1280x720) { sesion.sessionPreset = .hd1280x720 }

    if !sesion.outputs.contains(salidaVideo) {
      salidaVideo.alwaysDiscardsLateVideoFrames = true
      salidaVideo.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
      salidaVideo.setSampleBufferDelegate(self, queue: colaVideo)
      if sesion.canAddOutput(salidaVideo) { sesion.addOutput(salidaVideo) }
      else {
        sesion.commitConfiguration()
        alFallar?(ErrorAvatar(.camaraOcupada, "cannot-add-output")); return false
      }
    }
    sesion.commitConfiguration()

    // 30 fps si el formato activo los admite (fijar un valor no admitido lanza una excepción de Objective-C).
    if dispositivo.activeFormat.videoSupportedFrameRateRanges.contains(where: { $0.minFrameRate <= 30 && 30 <= $0.maxFrameRate }) {
      do {
        try dispositivo.lockForConfiguration()
        dispositivo.activeVideoMinFrameDuration = CMTime(value: 1, timescale: CMTimeScale(FPS_SALIDA))
        dispositivo.activeVideoMaxFrameDuration = CMTime(value: 1, timescale: CMTimeScale(FPS_SALIDA))
        dispositivo.unlockForConfiguration()
      } catch {}
    }
    configurarConexion()
    return true
  }

  /// Vertical y SIN espejo (el espejo se hace al pintar).
  private func configurarConexion() {
    guard let c = salidaVideo.connection(with: .video) else { return }
    if #available(iOS 17.0, *) {
      if c.isVideoRotationAngleSupported(90) { c.videoRotationAngle = 90 }
    } else {
      if c.isVideoOrientationSupported { c.videoOrientation = .portrait }
    }
    if c.isVideoMirroringSupported {
      c.automaticallyAdjustsVideoMirroring = false
      c.isVideoMirrored = false
    }
  }

  /// Micrófono solo si ya hay permiso: sin él se graba sin audio (no es un error).
  private func configurarAudio() {
    guard entradaAudio == nil, AVCaptureDevice.authorizationStatus(for: .audio) == .authorized,
          let mic = AVCaptureDevice.default(for: .audio), let entrada = try? AVCaptureDeviceInput(device: mic) else {
      return
    }
    sesion.beginConfiguration()
    if sesion.canAddInput(entrada) {
      sesion.addInput(entrada)
      entradaAudio = entrada
      salidaAudio.setSampleBufferDelegate(self, queue: colaAudio)
      if sesion.canAddOutput(salidaAudio) { sesion.addOutput(salidaAudio); fijarTieneAudio(true) }
    }
    sesion.commitConfiguration()
  }

  private func observar() {
    guard observadores.isEmpty else { return }
    let centro = NotificationCenter.default
    observadores.append(centro.addObserver(forName: .AVCaptureSessionWasInterrupted, object: sesion, queue: nil) { [weak self] n in
      // Solo «cámara ocupada» (otra app la usa); las demás interrupciones (llamada, segundo plano) se reanudan solas.
      if let r = n.userInfo?[AVCaptureSessionInterruptionReasonKey] as? Int,
         AVCaptureSession.InterruptionReason(rawValue: r) == .videoDeviceInUseByAnotherClient {
        self?.alFallar?(ErrorAvatar(.camaraOcupada, "in-use-by-another-client"))
      }
    })
    observadores.append(centro.addObserver(forName: .AVCaptureSessionRuntimeError, object: sesion, queue: nil) { [weak self] _ in
      self?.alFallar?(ErrorAvatar(.camaraOcupada, "runtime-error"))
    })
  }

  // ---------------------------------------------------------------- delegados

  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    if output === salidaVideo { alVideo?(sampleBuffer) } else { alAudio?(sampleBuffer) }
  }
}

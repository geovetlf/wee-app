// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Grabador iOS: AVAssetWriter MP4 con H.264 720×1280 a 6 Mbit/s + AAC-LC 48 kHz mono 128 kbit/s.
// Vídeo y audio llevan sellos del MISMO reloj (el reloj del host de la AVCaptureSession): el primer pts de vídeo
// es el cero del archivo (startSession en ese instante) y el audio anterior a él se descarta.
// Tope de 30 s: cuando pts − pts0 ≥ maxSegundos se para solo (porTope = true). Sin audio si no hay permiso.

import Foundation
import AVFoundation
import CoreMedia
import CoreVideo

final class GrabadorAV: GrabadorDeVideo {
  private let cola = DispatchQueue(label: "avatar-grabador", qos: .userInitiated)
  private let candado = NSLock()

  // Estado de la cola `cola`.
  private var escritor: AVAssetWriter?
  private var entradaVideo: AVAssetWriterInput?
  private var entradaAudio: AVAssetWriterInput?
  private var adaptador: AVAssetWriterInputPixelBufferAdaptor?
  private var t0: CMTime?
  private var ultimoPts: CMTime = .zero
  private var huboAudio = false
  private var terminado = false
  private var archivo: URL?
  private var ancho = ANCHO_SALIDA
  private var alto = ALTO_SALIDA
  private var maxSegundos = MAX_SEGUNDOS_WEEL

  // Estado compartido (candado).
  private var aceptando = false
  private var pendientes = 0
  private var _segundos: Float = 0
  private var _alTerminar: ((Result<ResultadoDeGrabacionNativo, ErrorAvatar>) -> Void)?

  var alTerminar: ((Result<ResultadoDeGrabacionNativo, ErrorAvatar>) -> Void)? {
    get { candado.lock(); defer { candado.unlock() }; return _alTerminar }
    set { candado.lock(); _alTerminar = newValue; candado.unlock() }
  }

  var segundos: Float {
    candado.lock(); defer { candado.unlock() }
    return _segundos
  }

  // ---------------------------------------------------------------- preparar / iniciar

  func preparar(archivo: URL, ancho: Int, alto: Int, maxSegundos: Int, conAudio: Bool) throws {
    self.archivo = archivo
    self.ancho = ancho
    self.alto = alto
    self.maxSegundos = max(1, min(MAX_SEGUNDOS_WEEL, maxSegundos))
    try? FileManager.default.removeItem(at: archivo)

    let e: AVAssetWriter
    do { e = try AVAssetWriter(outputURL: archivo, fileType: .mp4) }
    catch { throw ErrorAvatar(.grabacionFallida, "writer-init") }
    e.shouldOptimizeForNetworkUse = false // moov al final, no fragmentado, con la duración

    // Vídeo: H.264 High, 6 Mbit/s, I cada 1 s (30 fotogramas). Los píxeles ya van derechos: sin transform.
    let ajustesVideo: [String: Any] = [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: ancho,
      AVVideoHeightKey: alto,
      AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: 6_000_000,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        AVVideoMaxKeyFrameIntervalKey: FPS_SALIDA,
        AVVideoExpectedSourceFrameRateKey: FPS_SALIDA,
        AVVideoAllowFrameReorderingKey: false,
      ] as [String: Any],
    ]
    let ev = AVAssetWriterInput(mediaType: .video, outputSettings: ajustesVideo)
    ev.expectsMediaDataInRealTime = true
    guard e.canAdd(ev) else { throw ErrorAvatar(.grabacionFallida, "cannot-add-video-input") }
    e.add(ev)

    let ad = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: ev, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: ancho,
      kCVPixelBufferHeightKey as String: alto,
      kCVPixelBufferOpenGLESCompatibilityKey as String: true,
      kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any](),
    ])

    // Audio: AAC-LC 48 kHz mono 128 kbit/s. Se le entregan los CMSampleBuffer de la captura tal cual (el escritor los codifica).
    var ea: AVAssetWriterInput?
    if conAudio {
      let ajustesAudio: [String: Any] = [
        AVFormatIDKey: kAudioFormatMPEG4AAC,
        AVSampleRateKey: 48_000,
        AVNumberOfChannelsKey: 1,
        AVEncoderBitRateKey: 128_000,
      ]
      let a = AVAssetWriterInput(mediaType: .audio, outputSettings: ajustesAudio)
      a.expectsMediaDataInRealTime = true
      if e.canAdd(a) { e.add(a); ea = a }
    }

    guard e.startWriting() else { throw ErrorAvatar(.grabacionFallida, "start-writing") }
    escritor = e
    entradaVideo = ev
    entradaAudio = ea
    adaptador = ad
  }

  func iniciar() {
    candado.lock(); aceptando = true; candado.unlock()
  }

  func crearBuffer() -> CVPixelBuffer? {
    if let pool = adaptador?.pixelBufferPool {
      var pb: CVPixelBuffer?
      if CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb) == kCVReturnSuccess { return pb }
    }
    // Respaldo: la piscina del adaptador puede no estar lista aún. Un buffer suelto, con los mismos atributos.
    var pb: CVPixelBuffer?
    let atributos: [String: Any] = [
      kCVPixelBufferOpenGLESCompatibilityKey as String: true,
      kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any](),
    ]
    CVPixelBufferCreate(nil, ancho, alto, kCVPixelFormatType_32BGRA, atributos as CFDictionary, &pb)
    return pb
  }

  // ---------------------------------------------------------------- entrada de datos

  func añadirVideo(_ buffer: CVPixelBuffer, pts: CMTime) {
    candado.lock()
    guard aceptando, pendientes < 3 else { candado.unlock(); return } // si el escritor va atrasado, se descarta el fotograma
    pendientes += 1
    candado.unlock()
    cola.async { [self] in
      escribirVideo(buffer, pts)
      candado.lock(); pendientes -= 1; candado.unlock()
    }
  }

  func añadirAudio(_ sampleBuffer: CMSampleBuffer) {
    candado.lock(); let ok = aceptando; candado.unlock()
    guard ok else { return }
    cola.async { [self] in
      guard !terminado, let t0 = t0, let ea = entradaAudio, let e = escritor, e.status == .writing,
            ea.isReadyForMoreMediaData else { return }
      // El audio anterior al primer fotograma de vídeo no entra: el archivo empieza en el cero del vídeo.
      let p = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
      if CMTimeCompare(p, t0) < 0 { return }
      if ea.append(sampleBuffer) { huboAudio = true }
    }
  }

  func parar() {
    candado.lock(); aceptando = false; candado.unlock()
    cola.async { [self] in finalizar(porTope: false) }
  }

  // ---------------------------------------------------------------- cola del grabador

  private func escribirVideo(_ pb: CVPixelBuffer, _ pts: CMTime) {
    guard !terminado, let e = escritor, e.status == .writing, let ev = entradaVideo, let ad = adaptador else { return }
    if t0 == nil {
      t0 = pts
      e.startSession(atSourceTime: pts) // primer pts de vídeo = cero del archivo
    }
    guard ev.isReadyForMoreMediaData else { return }
    if CMTimeCompare(pts, ultimoPts) < 0 && t0 != pts { return } // sellos que retroceden: se descartan
    if !ad.append(pb, withPresentationTime: pts) {
      fallar("append-video")
      return
    }
    ultimoPts = pts
    let s = Float(CMTimeGetSeconds(CMTimeSubtract(pts, t0 ?? pts)))
    candado.lock(); _segundos = s; candado.unlock()
    if s >= Float(maxSegundos) {
      candado.lock(); aceptando = false; candado.unlock()
      finalizar(porTope: true)
    }
  }

  private func fallar(_ motivo: String) {
    guard !terminado else { return }
    terminado = true
    candado.lock(); aceptando = false; candado.unlock()
    escritor?.cancelWriting()
    if let a = archivo { try? FileManager.default.removeItem(at: a) }
    avisar(.failure(ErrorAvatar(.grabacionFallida, motivo)))
  }

  private func finalizar(porTope: Bool) {
    guard !terminado else { return }
    terminado = true
    candado.lock(); aceptando = false; candado.unlock()
    guard let e = escritor, let ev = entradaVideo, let t0 = t0, e.status == .writing else {
      // Sin ningún fotograma (se paró antes del primero): no hay vídeo que entregar.
      escritor?.cancelWriting()
      if let a = archivo { try? FileManager.default.removeItem(at: a) }
      avisar(.failure(ErrorAvatar(.grabacionFallida, "no-frames")))
      return
    }
    let fin = ultimoPts
    ev.markAsFinished()
    entradaAudio?.markAsFinished()
    e.endSession(atSourceTime: fin)
    e.finishWriting { [self] in
      cola.async { [self] in
        if e.status == .completed, let a = archivo {
          let ms = Int64((CMTimeGetSeconds(CMTimeSubtract(fin, t0)) * 1000).rounded())
          avisar(.success(ResultadoDeGrabacionNativo(ruta: a.path, duracionMs: ms, ancho: ancho, alto: alto,
                                                     conAudio: huboAudio, porTope: porTope)))
        } else {
          if let a = archivo { try? FileManager.default.removeItem(at: a) }
          avisar(.failure(ErrorAvatar(.grabacionFallida, "finish-writing")))
        }
      }
    }
  }

  private func avisar(_ r: Result<ResultadoDeGrabacionNativo, ErrorAvatar>) {
    candado.lock(); let f = _alTerminar; _alTerminar = nil; candado.unlock()
    f?(r)
  }
}

// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Detección con MediaPipe Tasks Vision (pod MediaPipeTasksVision):
//  - DetectorMediaPipeIOS: FaceLandmarker en .liveStream (blendshapes + matrices de transformación), GPU y si no CPU.
//  - DeteccionDeImagen: FaceLandmarker en .image sobre la imagen del avatar, con el muestreo de piel y pestaña de capas.js.
// Todo en el dispositivo: ningún punto de la cara se registra ni sale del teléfono.
//
// Las firmas de la API de MediaPipe iOS están escritas de memoria de la documentación oficial
// (ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/ios); cada duda lleva «VERIFICAR».

import Foundation
import UIKit
import CoreMedia
import CoreVideo
import MediaPipeTasksVision

final class DetectorMediaPipeIOS: NSObject, DetectorDeCara, FaceLandmarkerLiveStreamDelegate {

  // ---------------------------------------------------------------- modelo y delegado compartido

  private static let candadoEstatico = NSLock()
  private static var _delegadoElegido: String?
  /// El delegado con el que de verdad se creó el detector en vivo. La detección de la IMAGEN usa EL MISMO
  /// (en la web, mezclar GPU y CPU colgaba el detector).
  static var delegadoElegido: String? {
    get { candadoEstatico.lock(); defer { candadoEstatico.unlock() }; return _delegadoElegido }
    set { candadoEstatico.lock(); _delegadoElegido = newValue; candadoEstatico.unlock() }
  }

  /// face_landmarker.task viaja suelto en el bundle de la app (lo copia CocoaPods: ver el podspec).
  static func rutaDelModelo() -> String? {
    if let p = Bundle.main.path(forResource: "face_landmarker", ofType: "task") { return p }
    if let p = Bundle(for: DetectorMediaPipeIOS.self).path(forResource: "face_landmarker", ofType: "task") { return p }
    return nil
  }

  /// Opciones comunes (confianzas 0,4 las tres; una cara).
  fileprivate static func crearOpciones(ruta: String, delegado: String, modo: RunningMode) -> FaceLandmarkerOptions {
    let o = FaceLandmarkerOptions()
    o.baseOptions.modelAssetPath = ruta
    o.baseOptions.delegate = (delegado == "GPU") ? .GPU : .CPU // VERIFICAR: BaseOptions.delegate (enum Delegate { .CPU, .GPU })
    o.runningMode = modo
    o.numFaces = 1
    o.minFaceDetectionConfidence = 0.4
    o.minFacePresenceConfidence = 0.4
    o.minTrackingConfidence = 0.4
    // En la PoC web solo el modo VIDEO pide blendshapes y matrices; el de imagen no las necesita.
    o.outputFaceBlendshapes = (modo == .liveStream)
    o.outputFacialTransformationMatrixes = (modo == .liveStream)
    return o
  }

  // ---------------------------------------------------------------- detector en vivo

  private(set) var delegado: String = "—"
  var alResultado: ((ResultadoDeCara) -> Void)?

  private var landmarker: FaceLandmarker?
  private let candado = NSLock()
  private var inicios: [Int: CFTimeInterval] = [:]
  private var tamanos: [Int: (Int, Int)] = [:]
  private var ultimoMs = -1

  /// Crea el FaceLandmarker (GPU primero y CPU si falla). Lanza `.detectorNoDisponible` si ninguno arranca.
  func abrir() throws {
    guard let ruta = DetectorMediaPipeIOS.rutaDelModelo() else { throw ErrorAvatar(.detectorNoDisponible, "model-missing") }
    for d in ["GPU", "CPU"] {
      do {
        let o = DetectorMediaPipeIOS.crearOpciones(ruta: ruta, delegado: d, modo: .liveStream)
        o.faceLandmarkerLiveStreamDelegate = self // VERIFICAR: nombre de la propiedad del delegado de streaming
        landmarker = try FaceLandmarker(options: o)
        delegado = d
        DetectorMediaPipeIOS.delegadoElegido = d
        return
      } catch {
        continue
      }
    }
    throw ErrorAvatar(.detectorNoDisponible, "landmarker-init")
  }

  func analizar(_ sampleBuffer: CMSampleBuffer) {
    guard let l = landmarker, let pb = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    // Marca de tiempo monótona creciente en ms (reloj del host) para detectAsync.
    let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
    let ms = Int((CMTimeGetSeconds(pts) * 1000).rounded())
    candado.lock()
    if ms <= ultimoMs { candado.unlock(); return }
    ultimoMs = ms
    inicios[ms] = CACurrentMediaTime()
    tamanos[ms] = (CVPixelBufferGetWidth(pb), CVPixelBufferGetHeight(pb))
    if inicios.count > 16 { // detectAsync descarta fotogramas si va ocupado: limpiar los que no volverán
      for k in inicios.keys where k < ms - 2000 { inicios[k] = nil; tamanos[k] = nil }
    }
    candado.unlock()
    do {
      // El fotograma ya viene derecho (la conexión lo gira): orientación .up.
      let imagen = try MPImage(sampleBuffer: sampleBuffer, orientation: .up) // VERIFICAR: MPImage(sampleBuffer:orientation:)
      try l.detectAsync(image: imagen, timestampInMilliseconds: ms)          // VERIFICAR: detectAsync(image:timestampInMilliseconds:)
    } catch {
      candado.lock(); inicios[ms] = nil; tamanos[ms] = nil; candado.unlock()
    }
  }

  func cerrar() {
    landmarker = nil
    alResultado = nil
    candado.lock(); inicios = [:]; tamanos = [:]; candado.unlock()
  }

  // VERIFICAR: firma exacta de FaceLandmarkerLiveStreamDelegate.
  func faceLandmarker(_ faceLandmarker: FaceLandmarker,
                      didFinishDetection result: FaceLandmarkerResult?,
                      timestampInMilliseconds: Int,
                      error: Error?) {
    candado.lock()
    let t0 = inicios.removeValue(forKey: timestampInMilliseconds)
    let tam = tamanos.removeValue(forKey: timestampInMilliseconds)
    candado.unlock()
    guard error == nil, let result = result, let (ancho, alto) = tam, let salida = alResultado else { return }
    let ms = Float(((CACurrentMediaTime() - (t0 ?? CACurrentMediaTime())) * 1000))

    // Sin cara en este fotograma.
    guard let cara = result.faceLandmarks.first, cara.count >= Geo.nCara else {
      salida(ResultadoDeCara(tiempoMs: timestampInMilliseconds, ancho: ancho, alto: alto, puntos: nil, profundidad: nil, blendshapes: [:],
                             guinada: 0, cabeceo: 0, alabeo: 0, tienePose: false, msDeteccion: ms))
      return
    }
    // Puntos normalizados × (ancho, alto) del fotograma derecho = píxeles directamente. Sin espejo.
    // v2: profundidad = z normalizada × ancho (px), igual que `L[k].z * W` de app.js.
    var puntos = [Float](repeating: 0, count: 2 * Geo.nCara)
    var profundidad = [Float](repeating: 0, count: Geo.nCara)
    for k in 0..<Geo.nCara {
      puntos[2 * k] = Float(Double(cara[k].x) * Double(ancho))
      puntos[2 * k + 1] = Float(Double(cara[k].y) * Double(alto))
      profundidad[k] = Float(Double(cara[k].z) * Double(ancho))
    }
    var bs: [String: Float] = [:]
    if let primero = result.faceBlendshapes.first { // VERIFICAR: faceBlendshapes: [Classifications]
      for c in primero.categories { // VERIFICAR: Classifications.categories: [ResultCategory]
        if let n = c.categoryName { bs[n] = c.score }
      }
    }
    // Pose con las fórmulas de app.js sobre m = facialTransformationMatrixes[0] (16 floats, orden de MediaPipe).
    var guinada: Float = 0, cabeceo: Float = 0, alabeo: Float = 0
    var tienePose = false
    if let m = result.facialTransformationMatrixes.first?.data, m.count >= 16 { // VERIFICAR: TransformMatrix.data: [Float]
      (guinada, cabeceo, alabeo) = DetectorMediaPipeIOS.pose(m)
      tienePose = true
    }
    salida(ResultadoDeCara(tiempoMs: timestampInMilliseconds, ancho: ancho, alto: alto, puntos: puntos, profundidad: profundidad, blendshapes: bs,
                           guinada: guinada, cabeceo: cabeceo, alabeo: alabeo, tienePose: tienePose, msDeteccion: ms))
  }

  /// n = hypot(m0,m1,m2); guiñada = asin(clamp(−m2/n))·180/π; cabeceo = atan2(m6, m10)·180/π; alabeo = atan2(m1, m0)·180/π.
  static func pose(_ m: [Float]) -> (Float, Float, Float) {
    var n = hypot(hypot(Double(m[0]), Double(m[1])), Double(m[2]))
    if n == 0 { n = 1 }
    let g = asin(max(-1, min(1, -Double(m[2]) / n))) * 180 / .pi
    let c = atan2(Double(m[6]), Double(m[10])) * 180 / .pi
    let a = atan2(Double(m[1]), Double(m[0])) * 180 / .pi
    return (Float(g), Float(c), Float(a))
  }
}

// ---------------------------------------------------------------- detección de la imagen del avatar

enum DeteccionDeImagen {
  /// Reduce a 768 px de lado mayor, detecta sobre gris #9a9a9a y muestrea piel / pestaña / transparencia sobre la imagen
  /// SIN el gris (como capas.js). Crea y cierra su landmarker en cada llamada (se usa una vez al crear el Perfil Weë).
  /// Devuelve el diccionario que espera `DeteccionDeAvatar` de AvatarEnVivo.types.ts. Bloquea: fuera del hilo principal.
  static func detectar(uri: String) throws -> [String: Any] {
    let imagen = try CargadorDeImagen.cargar(uri: uri, maxLado: 768)
    let W = imagen.ancho, H = imagen.alto
    let transparente = tieneTransparencia(imagen)

    guard let ruta = DetectorMediaPipeIOS.rutaDelModelo() else { throw ErrorAvatar(.detectorNoDisponible, "model-missing") }
    guard let cg = imagen.sobreGris().comoCGImage() else { throw ErrorAvatar(.avatarInvalido, "image-cgimage") }
    let ui = UIImage(cgImage: cg, scale: 1, orientation: .up)

    // MISMO delegado que el detector en vivo si ya existe; si no, GPU y luego CPU.
    let candidatos = DetectorMediaPipeIOS.delegadoElegido.map { [$0] } ?? ["GPU", "CPU"]
    var resultado: FaceLandmarkerResult?
    var hecho = false
    for d in candidatos {
      do {
        let opciones = DetectorMediaPipeIOS.crearOpciones(ruta: ruta, delegado: d, modo: .image)
        let l = try FaceLandmarker(options: opciones)
        let mp = try MPImage(uiImage: ui)       // VERIFICAR: MPImage(uiImage:)
        resultado = try l.detect(image: mp)     // VERIFICAR: FaceLandmarker.detect(image:)
        hecho = true
        break
      } catch {
        continue
      }
    }
    guard hecho else { throw ErrorAvatar(.detectorNoDisponible, "image-detect") }

    guard let cara = resultado?.faceLandmarks.first, cara.count >= Geo.nCara else {
      return ["tipo": "sin-cara", "ancho": W, "alto": H, "transparente": transparente]
    }
    var A = [Float](repeating: 0, count: 2 * Geo.nCara)
    var Z = [Float](repeating: 0, count: Geo.nCara) // v2: z × W (px), como `L[k].z * W` de prepararAvatar
    for k in 0..<Geo.nCara {
      A[2 * k] = Float(Double(cara[k].x) * Double(W))
      A[2 * k + 1] = Float(Double(cara[k].y) * Double(H))
      Z[k] = Float(Double(cara[k].z) * Double(W))
    }
    let piel = muestrearPiel(imagen, A, Geo.puntosPiel, radio: 4)
    let pestana = muestrearPestana(imagen, A, Geo.puntosPestana)
    return [
      "tipo": "cara", "ancho": W, "alto": H,
      "puntos": A.map { Double($0) },
      "profundidad": Z.map { Double($0) },
      "piel": piel, "pestana": pestana,
      "transparente": transparente,
    ]
  }

  /// true si hay píxeles con alfa < 250 (muestreo cada 97 píxeles, como tieneTransparencia de app.js).
  static func tieneTransparencia(_ img: ImagenRGBA) -> Bool {
    var p = 0
    let total = img.ancho * img.alto
    while p < total {
      if img.datos[p * 4 + 3] < 250 { return true }
      p += 97
    }
    return false
  }

  /// JS Math.round: el .5 sube.
  private static func redondear(_ v: Float) -> Int { return Int((Double(v) + 0.5).rounded(.down)) }

  /// Color medio de piel alrededor de unos puntos (ventana 2r×2r desde max(0, x−r), ignorando alfa < 200).
  static func muestrearPiel(_ img: ImagenRGBA, _ A: [Float], _ indices: [Int], radio: Int) -> [Int] {
    var r = 0.0, g = 0.0, b = 0.0
    var n = 0
    for k in indices {
      let x = redondear(A[2 * k]), y = redondear(A[2 * k + 1])
      let x0 = max(0, x - radio), y0 = max(0, y - radio)
      for yy in y0..<(y0 + 2 * radio) where yy < img.alto {
        for xx in x0..<(x0 + 2 * radio) where xx < img.ancho {
          let p = img.pixel(xx, yy)
          if p.a < 200 { continue }
          r += p.r; g += p.g; b += p.b; n += 1
        }
      }
    }
    if n == 0 { return [214, 170, 140] }
    return [Int(r / Double(n)), Int(g / Double(n)), Int(b / Double(n))]
  }

  /// Color más oscuro (luminancia 0,3R+0,59G+0,11B) cerca de los puntos de la pestaña (ventana x−2..x+2, y−3..y+2).
  static func muestrearPestana(_ img: ImagenRGBA, _ A: [Float], _ indices: [Int]) -> [Int] {
    var mejor = [40, 28, 24]
    var lum = 1e9
    for k in indices {
      let x = redondear(A[2 * k]), y = redondear(A[2 * k + 1])
      let x0 = max(0, x - 2), y0 = max(0, y - 3)
      for yy in y0..<(y0 + 6) where yy < img.alto {
        for xx in x0..<(x0 + 5) where xx < img.ancho {
          let p = img.pixel(xx, yy)
          let l = p.r * 0.3 + p.g * 0.59 + p.b * 0.11
          if p.a > 200 && l < lum { lum = l; mejor = [Int(p.r), Int(p.g), Int(p.b)] }
        }
      }
    }
    return mejor
  }
}

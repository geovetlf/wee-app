// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// LectorDeAvatar: lee y VALIDA el formato «avatar preparado» v2 (PLANO-V2 § 2; un v1 se rechaza y se vuelve a preparar) que llega de JS como Dictionary.
// Si algo no valida → ErrorAvatar(.avatarInvalido) y la vista pinta la cámara sin filtro.
// CargadorDeImagen: decodifica la imagen del avatar (file:// o https:// del Storage de Weë) a RGBA premultiplicado.

import Foundation
import UIKit

enum LectorDeAvatar {
  static let version = 2

  static func leer(_ d: [String: Any]) throws -> AvatarPreparadoNativo {
    guard let v = entero(d["version"]), v == version else { throw invalido("version") }
    guard let ancho = entero(d["ancho"]), let alto = entero(d["alto"]), ancho > 0, alto > 0 else { throw invalido("size") }
    guard let tipo = d["tipo"] as? String else { throw invalido("tipo") }

    switch tipo {
    case "simple":
      guard let bocaY = numero(d["bocaY"]), bocaY.isFinite else { throw invalido("bocaY") }
      guard let recorte = (d["recorteOvalo"] as? Bool) ?? (d["recorteOvalo"] as? NSNumber)?.boolValue else { throw invalido("recorteOvalo") }
      return .simple(AvatarSimple(ancho: ancho, alto: alto, bocaY: Float(min(1, max(0, bocaY))), recorteOvalo: recorte))

    case "malla":
      guard let vertices = floats(d["vertices"]), let uv = floats(d["uv"]),
            let alfaCara = floats(d["alfaCara"]), let alfaCabeza = floats(d["alfaCabeza"]),
            let triCaraD = floats(d["triCara"]), let triCabezaD = floats(d["triCabeza"]) else { throw invalido("arrays") }
      // V = 468 + 4×36 + 2 = 614 (el deformador lee hasta el vértice 613).
      let minV = Geo.nCara + Geo.anillos.count * Geo.ovalo.count + 2
      guard vertices.count % 2 == 0 else { throw invalido("vertices-par") }
      let V = vertices.count / 2
      guard V >= minV, V <= 65535 else { throw invalido("V") }
      guard uv.count == 2 * V else { throw invalido("uv") }
      guard alfaCara.count == V, alfaCabeza.count == V else { throw invalido("alfa") }
      guard triCaraD.count % 3 == 0, triCabezaD.count % 3 == 0, !triCaraD.isEmpty, !triCabezaD.isEmpty else { throw invalido("tri") }
      guard let triCara = indices(triCaraD, V), let triCabeza = indices(triCabezaD, V) else { throw invalido("indices") }
      guard let cDer = entero(d["cDer"]), let cIzq = entero(d["cIzq"]),
            cDer >= 0, cDer < V, cIzq >= 0, cIzq < V else { throw invalido("centros") }
      guard let piel = rgb(d["piel"]), let pestana = rgb(d["pestana"]) else { throw invalido("rgb") }
      guard vertices.allSatisfy({ $0.isFinite }), uv.allSatisfy({ $0.isFinite }) else { throw invalido("finito") }

      // ---- campos nuevos de la v2 ----
      guard let z = floats(d["z"]), z.count == V, z.allSatisfy({ $0.isFinite }) else { throw invalido("z") }
      guard let radio = numero(d["radio"]), radio.isFinite, radio > 0 else { throw invalido("radio") }
      // nTriCara: múltiplo de 3 y no mayor que ninguna de las dos listas de triángulos.
      guard let nTriCara = entero(d["nTriCara"]), nTriCara >= 0, nTriCara % 3 == 0,
            nTriCara <= triCara.count, nTriCara <= triCabeza.count else { throw invalido("nTriCara") }
      // triBoca: índices LOCALES a BOCA_INT (0..19).
      let nBoca = Geo.bocaInt.count
      guard let triBocaD = floats(d["triBoca"]), triBocaD.count % 3 == 0, !triBocaD.isEmpty,
            let triBoca = indices(triBocaD, nBoca) else { throw invalido("triBoca") }
      let nUvParpado = 2 * (Geo.contornoDer.count + 1) // 16 del contorno + centro = 34
      guard let uvParpadoDer = floats(d["uvParpadoDer"]), uvParpadoDer.count == nUvParpado, uvParpadoDer.allSatisfy({ $0.isFinite }),
            let uvParpadoIzq = floats(d["uvParpadoIzq"]), uvParpadoIzq.count == nUvParpado, uvParpadoIzq.allSatisfy({ $0.isFinite })
      else { throw invalido("uvParpado") }
      let nUvDientes = 4 * Geo.labioIntSup.count // 2 filas × 11 puntos × 2 = 44
      guard let uvDientesSup = floats(d["uvDientesSup"]), uvDientesSup.count == nUvDientes, uvDientesSup.allSatisfy({ $0.isFinite }),
            let uvDientesInf = floats(d["uvDientesInf"]), uvDientesInf.count == nUvDientes, uvDientesInf.allSatisfy({ $0.isFinite })
      else { throw invalido("uvDientes") }

      return .malla(AvatarMalla(ancho: ancho, alto: alto, vertices: vertices, uv: uv,
                                triCara: triCara, triCabeza: triCabeza, alfaCara: alfaCara, alfaCabeza: alfaCabeza,
                                cDer: cDer, cIzq: cIzq, piel: piel, pestana: pestana,
                                z: z, radio: radio, nTriCara: nTriCara, triBoca: triBoca,
                                uvParpadoDer: uvParpadoDer, uvParpadoIzq: uvParpadoIzq,
                                uvDientesSup: uvDientesSup, uvDientesInf: uvDientesInf))
    default:
      throw invalido("tipo-desconocido")
    }
  }

  // ---------- utilidades de conversión (JS → Swift: llegan como NSNumber / Double / Int) ----------

  private static func invalido(_ motivo: String) -> ErrorAvatar { return ErrorAvatar(.avatarInvalido, "avatar-format:\(motivo)") }

  private static func numero(_ v: Any?) -> Double? {
    if let n = v as? NSNumber { return n.doubleValue }
    if let d = v as? Double { return d }
    if let i = v as? Int { return Double(i) }
    return nil
  }

  private static func entero(_ v: Any?) -> Int? {
    guard let d = numero(v), d.isFinite, d == d.rounded(), abs(d) < 1e9 else { return nil }
    return Int(d)
  }

  private static func floats(_ v: Any?) -> [Float]? {
    guard let a = v as? [Any] else { return nil }
    var out = [Float](); out.reserveCapacity(a.count)
    for e in a { guard let d = numero(e) else { return nil }; out.append(Float(d)) }
    return out
  }

  private static func indices(_ a: [Float], _ V: Int) -> [UInt16]? {
    var out = [UInt16](); out.reserveCapacity(a.count)
    for f in a {
      guard f == f.rounded(), f >= 0, Int(f) < V else { return nil }
      out.append(UInt16(f))
    }
    return out
  }

  private static func rgb(_ v: Any?) -> [Int]? {
    guard let a = floats(v), a.count == 3 else { return nil }
    return a.map { Int(min(255, max(0, $0))) }
  }
}

// ---------------------------------------------------------------- imágenes

enum CargadorDeImagen {

  /// Decodifica `uri` (file://, https:// del Storage de Weë o ruta de archivo) y la reduce a `maxLado` px como mucho.
  /// Bloquea: llamar SIEMPRE fuera del hilo principal. La única red posible es bajar la imagen del avatar de la persona
  /// (nunca se envía nada de la cara).
  static func cargar(uri: String, maxLado: Int) throws -> ImagenRGBA {
    let datos = try leerDatos(uri)
    guard let ui = UIImage(data: datos) else { throw ErrorAvatar(.avatarInvalido, "image-decode") }
    let w0 = Int((ui.size.width * ui.scale).rounded()), h0 = Int((ui.size.height * ui.scale).rounded())
    guard w0 > 0, h0 > 0 else { throw ErrorAvatar(.avatarInvalido, "image-size") }
    let f = min(1.0, Double(maxLado) / Double(max(w0, h0)))
    let W = max(1, Int((Double(w0) * f).rounded())), H = max(1, Int((Double(h0) * f).rounded()))

    let espacio = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                              space: espacio, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
      throw ErrorAvatar(.avatarInvalido, "image-context")
    }
    ctx.interpolationQuality = .high
    // UIKit espera el origen arriba-izquierda: se voltea el contexto para que UIImage.draw respete la orientación EXIF.
    ctx.translateBy(x: 0, y: CGFloat(H))
    ctx.scaleBy(x: 1, y: -1)
    UIGraphicsPushContext(ctx)
    ui.draw(in: CGRect(x: 0, y: 0, width: W, height: H))
    UIGraphicsPopContext()

    var out = [UInt8](repeating: 0, count: W * H * 4)
    if let base = ctx.data {
      out.withUnsafeMutableBytes { $0.copyMemory(from: UnsafeRawBufferPointer(start: base, count: W * H * 4)) }
    }
    return ImagenRGBA(ancho: W, alto: H, datos: out)
  }

  private static func leerDatos(_ uri: String) throws -> Data {
    if let url = URL(string: uri), let esquema = url.scheme?.lowercased() {
      switch esquema {
      case "file":
        do { return try Data(contentsOf: url) } catch { throw ErrorAvatar(.avatarInvalido, "image-read") }
      case "http", "https":
        return try descargar(url)
      default:
        throw ErrorAvatar(.avatarInvalido, "image-scheme")
      }
    }
    do { return try Data(contentsOf: URL(fileURLWithPath: uri)) } catch { throw ErrorAvatar(.avatarInvalido, "image-read") }
  }

  private static func descargar(_ url: URL) throws -> Data {
    var peticion = URLRequest(url: url)
    peticion.timeoutInterval = 20
    let semaforo = DispatchSemaphore(value: 0)
    var resultado: Data?
    URLSession.shared.dataTask(with: peticion) { datos, respuesta, error in
      if error == nil, let http = respuesta as? HTTPURLResponse, (200..<300).contains(http.statusCode) { resultado = datos }
      semaforo.signal()
    }.resume()
    _ = semaforo.wait(timeout: .now() + 25)
    guard let d = resultado else { throw ErrorAvatar(.avatarInvalido, "image-download") }
    return d
  }
}

extension ImagenRGBA {
  /// La imagen compuesta sobre un gris opaco (#9a9a9a) para detectar: las zonas transparentes serían negras.
  /// (premultiplicado sobre opaco: c_sal = c + gris·(1 − a)).
  func sobreGris(_ gris: Int = 0x9a) -> ImagenRGBA {
    var out = datos
    var i = 0
    while i < out.count {
      let a = Int(out[i + 3])
      let resto = gris * (255 - a) / 255
      out[i] = UInt8(min(255, Int(out[i]) + resto))
      out[i + 1] = UInt8(min(255, Int(out[i + 1]) + resto))
      out[i + 2] = UInt8(min(255, Int(out[i + 2]) + resto))
      out[i + 3] = 255
      i += 4
    }
    return ImagenRGBA(ancho: ancho, alto: alto, datos: out)
  }

  /// CGImage (RGBA premultiplicado) para entregar a MediaPipe.
  func comoCGImage() -> CGImage? {
    let espacio = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
    guard let prov = CGDataProvider(data: Data(datos) as CFData) else { return nil }
    return CGImage(width: ancho, height: alto, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: ancho * 4,
                   space: espacio, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                   provider: prov, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
  }

  /// Píxel SIN premultiplicar (como getImageData de Canvas). Fuera de la imagen: transparente.
  func pixel(_ x: Int, _ y: Int) -> (r: Double, g: Double, b: Double, a: Int) {
    guard x >= 0, y >= 0, x < ancho, y < alto else { return (0, 0, 0, 0) }
    let i = (y * ancho + x) * 4
    let a = Int(datos[i + 3])
    if a == 0 { return (0, 0, 0, 0) }
    if a == 255 { return (Double(datos[i]), Double(datos[i + 1]), Double(datos[i + 2]), 255) }
    let k = 255.0 / Double(a)
    return (min(255, Double(datos[i]) * k), min(255, Double(datos[i + 1]) * k), min(255, Double(datos[i + 2]) * k), a)
  }
}

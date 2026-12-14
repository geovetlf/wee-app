// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Capas de ojo cerrado e interior de boca, SIN IA (coste 0), v2. Port de poc/avatar-en-vivo/js/capas.js con CoreGraphics:
// texturaSombraParpado(piel, pestana) 64×64 y texturaBoca() 128×64, idénticas al Canvas 2D de la PoC.
// Los bitmaps salen con ALFA PREMULTIPLICADO y la fila 0 = arriba (v = 0), como los que sube la PoC a WebGL.

import Foundation
import CoreGraphics

enum CapasSinIA {

  // ---------- helpers ----------

  /// Lienzo RGBA premultiplicado con el origen ARRIBA-IZQUIERDA (como Canvas 2D). La memoria queda con la fila 0 arriba.
  private static func lienzo(_ w: Int, _ h: Int, _ dibujar: (CGContext) -> Void) -> ImagenRGBA {
    let espacio = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                              space: espacio, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
      return ImagenRGBA(ancho: w, alto: h, datos: [UInt8](repeating: 0, count: w * h * 4))
    }
    ctx.translateBy(x: 0, y: CGFloat(h))
    ctx.scaleBy(x: 1, y: -1)
    dibujar(ctx)
    var datos = [UInt8](repeating: 0, count: w * h * 4)
    if let base = ctx.data {
      datos.withUnsafeMutableBytes { $0.copyMemory(from: UnsafeRawBufferPointer(start: base, count: w * h * 4)) }
    }
    return ImagenRGBA(ancho: w, alto: h, datos: datos)
  }

  /// rgb(c, f) de capas.js: cada canal = min(255, c·f) truncado.
  private static func rgb(_ c: [Int], _ f: Double = 1) -> CGColor {
    func canal(_ v: Int) -> CGFloat { return CGFloat(Int(min(255.0, Double(v) * f))) / 255.0 }
    return CGColor(srgbRed: canal(c[0]), green: canal(c[1]), blue: canal(c[2]), alpha: 1)
  }

  private static func hex(_ r: Int, _ g: Int, _ b: Int, _ a: CGFloat = 1) -> CGColor {
    return CGColor(srgbRed: CGFloat(r) / 255, green: CGFloat(g) / 255, blue: CGFloat(b) / 255, alpha: a)
  }

  // ---------- texturas (v2) ----------

  /// JS Math.round: el .5 sube.
  private static func redondear(_ v: Double) -> Int { return Int((v + 0.5).rounded(.down)) }

  /// Capa que va ENCIMA del párpado hecho con la piel de la foto (v2): sombra suave en el pliegue (arriba), un poco de
  /// sombra junto a las pestañas y la línea de pestañas cerca del borde de abajo. Fuera de eso es transparente, así que
  /// la piel que se ve es la de la propia foto. Port de texturaSombraParpado de capas.js (64×64).
  /// Coordenadas: v=0 párpado superior, v=1 párpado inferior.
  static func texturaSombraParpado(piel: [Int], pestana: [Int]) -> ImagenRGBA {
    return lienzo(64, 64) { ctx in
      let espacio = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
      // rgba(40,20,15, a) con los 5 topes de capas.js
      let sombra: [CGColor] = [0.30, 0, 0, 0.22, 0.05].map { hex(40, 20, 15, CGFloat($0)) }
      if let g = CGGradient(colorsSpace: espacio, colors: sombra as CFArray, locations: [0, 0.32, 0.7, 0.86, 1]) {
        ctx.saveGState()
        ctx.clip(to: CGRect(x: 0, y: 0, width: 64, height: 64))
        ctx.drawLinearGradient(g, start: CGPoint(x: 0, y: 0), end: CGPoint(x: 0, y: 64),
                               options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        ctx.restoreGState()
      }
      // Pestañas: el color muestreado suele salir de la sombra (casi negro): se mezcla con la piel oscurecida.
      let lp = (0..<3).map { redondear(Double(pestana[$0]) * 0.7 + Double(piel[$0]) * 0.5 * 0.3) }
      ctx.setStrokeColor(hex(lp[0], lp[1], lp[2], 0.9))
      ctx.setLineWidth(3)
      ctx.setLineCap(.round)
      ctx.beginPath()
      ctx.move(to: CGPoint(x: 3, y: 52))
      ctx.addQuadCurve(to: CGPoint(x: 61, y: 52), control: CGPoint(x: 32, y: 60))
      ctx.strokePath()
    }
  }

  /// Cavidad de la boca (v2): SOLO fondo oscuro degradado y la lengua. Los dientes ya no se dibujan: si la foto los enseña
  /// en reposo, salen de la propia foto (bandas pegadas a cada labio). Port de texturaBoca de capas.js (128×64).
  /// v=0 labio superior, v=1 labio inferior.
  static func texturaBoca() -> ImagenRGBA {
    return lienzo(128, 64) { ctx in
      let espacio = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
      // fondo: gradiente radial #2a0b0e → #120405, centro (64,30), radios 4 → 72
      if let g = CGGradient(colorsSpace: espacio,
                            colors: [hex(0x2a, 0x0b, 0x0e), hex(0x12, 0x04, 0x05)] as CFArray,
                            locations: [0, 1]) {
        ctx.saveGState()
        ctx.clip(to: CGRect(x: 0, y: 0, width: 128, height: 64))
        ctx.drawRadialGradient(g, startCenter: CGPoint(x: 64, y: 30), startRadius: 4,
                               endCenter: CGPoint(x: 64, y: 30), endRadius: 72,
                               options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        ctx.restoreGState()
      }
      // lengua, al fondo y abajo, poco saturada: elipse centro (64,70), radios 42 × 22, gradiente radial #8a3a41 → #4a1a1e (4 → 44)
      if let gl = CGGradient(colorsSpace: espacio,
                             colors: [hex(0x8a, 0x3a, 0x41), hex(0x4a, 0x1a, 0x1e)] as CFArray,
                             locations: [0, 1]) {
        ctx.saveGState()
        ctx.addEllipse(in: CGRect(x: 64 - 42, y: 70 - 22, width: 84, height: 44))
        ctx.clip()
        ctx.drawRadialGradient(gl, startCenter: CGPoint(x: 64, y: 70), startRadius: 4,
                               endCenter: CGPoint(x: 64, y: 70), endRadius: 44,
                               options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        ctx.restoreGState()
      }
    }
  }

  // ---------- coordenadas de textura e índices ----------

  /// Coordenadas de textura del interior de la boca para el contorno BOCA_INT (+ centro).
  static func uvBoca(_ nSup: Int, _ nInf: Int) -> [Float] {
    var uv: [Float] = []
    for j in 0..<nSup { uv.append(Float(j) / Float(nSup - 1)); uv.append(0.02) }
    var j = nInf - 1
    while j >= 1 { uv.append(Float(j) / Float(nInf)); uv.append(0.98); j -= 1 } // inferior, de vuelta
    uv.append(0.5); uv.append(0.5)
    return uv
  }

  /// Coordenadas de textura del párpado para el contorno del ojo (+ centro).
  static func uvParpado(_ nSup: Int, _ nInfInterior: Int) -> [Float] {
    var uv: [Float] = []
    for j in 0..<nSup { uv.append(Float(j) / Float(nSup - 1)); uv.append(0) }
    var j = nInfInterior
    while j >= 1 { uv.append(Float(j) / Float(nInfInterior + 1)); uv.append(1); j -= 1 }
    uv.append(0.5); uv.append(0.6)
    return uv
  }

  /// Índices de un abanico (centro = último vértice).
  static func abanico(_ n: Int) -> [UInt16] {
    var idx: [UInt16] = []
    for i in 0..<n { idx.append(UInt16(n)); idx.append(UInt16(i)); idx.append(UInt16((i + 1) % n)) }
    return idx
  }
}

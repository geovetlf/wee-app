// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Capas de ojo cerrado e interior de boca, SIN IA (coste 0). Port de poc/avatar-en-vivo/js/capas.js con CoreGraphics:
// texturaParpado(piel, pestana) 64×64 y texturaBoca() 128×64, idénticas al Canvas 2D de la PoC.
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

  // ---------- texturas ----------

  /// Textura del párpado cerrado: piel con un poco de sombra arriba y la línea de pestañas en el tercio inferior.
  /// Coordenadas de textura: v=0 párpado superior, v=1 párpado inferior.
  static func texturaParpado(piel: [Int], pestana: [Int]) -> ImagenRGBA {
    return lienzo(64, 64) { ctx in
      let espacio = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
      if let g = CGGradient(colorsSpace: espacio,
                            colors: [rgb(piel, 0.9), rgb(piel, 1.0), rgb(piel, 0.95)] as CFArray,
                            locations: [0, 0.6, 1]) {
        ctx.saveGState()
        ctx.clip(to: CGRect(x: 0, y: 0, width: 64, height: 64))
        ctx.drawLinearGradient(g, start: CGPoint(x: 0, y: 0), end: CGPoint(x: 0, y: 64),
                               options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        ctx.restoreGState()
      }
      ctx.setStrokeColor(rgb(pestana))
      ctx.setLineWidth(5)
      ctx.setLineCap(.round)
      ctx.beginPath()
      ctx.move(to: CGPoint(x: 2, y: 40))
      ctx.addQuadCurve(to: CGPoint(x: 62, y: 40), control: CGPoint(x: 32, y: 52))
      ctx.strokePath()
    }
  }

  /// Textura genérica y estilizada del interior de la boca: fondo oscuro, dientes de arriba, lengua.
  /// v=0 labio superior, v=1 labio inferior.
  static func texturaBoca() -> ImagenRGBA {
    return lienzo(128, 64) { ctx in
      let espacio = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
      // fondo: gradiente radial #4a1418 → #22070a, centro (64,36), radios 4 → 70
      if let g = CGGradient(colorsSpace: espacio,
                            colors: [hex(0x4a, 0x14, 0x18), hex(0x22, 0x07, 0x0a)] as CFArray,
                            locations: [0, 1]) {
        ctx.saveGState()
        ctx.clip(to: CGRect(x: 0, y: 0, width: 128, height: 64))
        ctx.drawRadialGradient(g, startCenter: CGPoint(x: 64, y: 36), startRadius: 4,
                               endCenter: CGPoint(x: 64, y: 36), endRadius: 70,
                               options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        ctx.restoreGState()
      }
      // lengua: elipse centro (64,66), radios 40 × 22
      ctx.setFillColor(hex(0xa8, 0x43, 0x4c))
      ctx.fillEllipse(in: CGRect(x: 24, y: 44, width: 80, height: 44))
      // dientes de arriba
      ctx.setFillColor(hex(0xee, 0xea, 0xe2))
      ctx.beginPath()
      ctx.move(to: CGPoint(x: 18, y: 0))
      ctx.addLine(to: CGPoint(x: 110, y: 0))
      ctx.addQuadCurve(to: CGPoint(x: 18, y: 0), control: CGPoint(x: 64, y: 26))
      ctx.fillPath()
      // separaciones entre dientes
      ctx.setStrokeColor(hex(120, 100, 90, 0.35))
      ctx.setLineWidth(1)
      var x = 34
      while x <= 94 {
        ctx.beginPath()
        ctx.move(to: CGPoint(x: x, y: 0))
        ctx.addLine(to: CGPoint(x: CGFloat(x), y: CGFloat(9) - CGFloat(abs(x - 64)) / 12))
        ctx.strokePath()
        x += 12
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

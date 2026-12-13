// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Geometría de la malla: índices de MediaPipe Face Mesh y ajuste de similitud 2D.
// Port exacto de poc/avatar-en-vivo/js/malla.js (constantes copiadas TAL CUAL). Todo en píxeles SIN espejar.

import Foundation

enum Geo {
  static let nCara = 468 // sin los 10 puntos del iris

  // Ojo derecho DE LA PERSONA (a la izquierda de la imagen) y ojo izquierdo.
  // sup e inf van de la misma comisura a la otra, para emparejarlos por índice.
  static let ojoDerSup = [33, 246, 161, 160, 159, 158, 157, 173, 133]
  static let ojoDerInf = [33, 7, 163, 144, 145, 153, 154, 155, 133]
  static let ojoIzqSup = [263, 466, 388, 387, 386, 385, 384, 398, 362]
  static let ojoIzqInf = [263, 249, 390, 373, 374, 380, 381, 382, 362]
  static let labioIntSup = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308]
  static let labioIntInf = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308]
  static let labioExt = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 146, 91, 181, 84, 17, 314, 405, 321, 375]
  static let ovalo = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
  static let cejas = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46, 336, 296, 334, 293, 300, 276, 283, 282, 295, 285]
  // Puntos que casi no se mueven con los gestos: sirven para separar «pose» de «gesto».
  static let rigidos = [33, 133, 362, 263, 168, 6, 197, 195, 10, 151, 9, 109, 338, 234, 454, 127, 356, 8]

  // CONTORNO_DER = [...OJO_DER.sup, ...OJO_DER.inf.slice(1, -1).reverse()]
  static let contornoDer: [Int] = ojoDerSup + Array(ojoDerInf.dropFirst().dropLast().reversed())
  static let contornoIzq: [Int] = ojoIzqSup + Array(ojoIzqInf.dropFirst().dropLast().reversed())
  static let bocaInt: [Int] = labioIntSup + Array(labioIntInf.dropFirst().dropLast().reversed())

  // Anillos alrededor del óvalo (los vértices ya vienen en el avatar preparado; aquí solo cuentan R y nO).
  static let anillos: [Double] = [1.1, 1.45, 1.9, 2.4]
  static let pesoGestoAnillo: [Double] = [0.6, 0.3, 0.1, 0]

  // v2: giro pseudo-3D. El avatar gira como la persona hasta estos ángulos y luego se frena con suavidad (tanh).
  static let limiteGuinada: Double = 35 * .pi / 180
  static let limiteCabeceo: Double = 25 * .pi / 180
  /// Más allá de este giro de la persona, el gesto residual se amortigua (ya no es fiable).
  static let giroAmortigua: Double = 30 * .pi / 180

  /// Límite suave: igual que x para ángulos pequeños, nunca pasa de L.
  static func limiteSuave(_ x: Double, _ L: Double) -> Double { return L * tanh(x / L) }

  /// Índices de una tira entre dos filas de n puntos (fila 0 = 0..n-1, fila 1 = n..2n-1). Igual que tiraDeFilas de malla.js.
  static func tiraDeFilas(_ n: Int) -> [UInt16] {
    var idx: [UInt16] = []
    for j in 0..<(n - 1) {
      idx.append(UInt16(j)); idx.append(UInt16(n + j)); idx.append(UInt16(j + 1))
      idx.append(UInt16(j + 1)); idx.append(UInt16(n + j)); idx.append(UInt16(n + j + 1))
    }
    return idx
  }

  static let puntosPiel =[27, 257, 223, 443, 50, 280, 101, 330]
  static let puntosPestana = [159, 160, 158, 386, 385, 387]
  static let fotogramasCalibracion = 15

  /// Ganancia del gesto por punto: cejas amplificadas (1,5), labios un poco (1,15).
  static let gan: [Float] = {
    let cj = Set(cejas)
    let lb = Set(labioExt + labioIntSup + labioIntInf)
    return (0..<nCara).map { k in cj.contains(k) ? 1.5 : (lb.contains(k) ? 1.15 : 1) }
  }()
  static let esLabio: [Bool] = {
    let lb = Set(labioExt + labioIntSup + labioIntInf)
    return (0..<nCara).map { lb.contains($0) }
  }()

  static func remap(_ v: Double, _ a: Double, _ b: Double) -> Double {
    return min(1, max(0, (v - a) / (b - a)))
  }

  /// cierreDeOjo(blink) = remap(blink, 0.12, 0.6)
  static func cierreDeOjo(_ blink: Float) -> Float {
    return Float(remap(Double(blink), 0.12, 0.6))
  }
}

// ---------- Similitud 2D (escala + giro + traslación) ----------
struct Similitud {
  var c: Double
  var s: Double
  var tx: Double
  var ty: Double

  static let identidad = Similitud(c: 1, s: 0, tx: 0, ty: 0)

  @inline(__always) func x(_ x: Double, _ y: Double) -> Double { return c * x - s * y + tx }
  @inline(__always) func y(_ x: Double, _ y: Double) -> Double { return s * x + c * y + ty }

  /// T' = escala(f, centro c) ∘ T
  func escalarAlrededor(_ f: Double, _ cx: Double, _ cy: Double) -> Similitud {
    return Similitud(c: c * f, s: s * f, tx: (tx - cx) * f + cx, ty: (ty - cy) * f + cy)
  }
}

/// Ajuste de similitud src → dst sobre los índices `idx` (mínimos cuadrados, igual que `ajustar` de malla.js).
func ajustar(_ src: [Float], _ dst: [Float], _ idx: [Int]) -> Similitud {
  var msx = 0.0, msy = 0.0, mdx = 0.0, mdy = 0.0
  let n = Double(idx.count)
  for k in idx {
    msx += Double(src[2 * k]); msy += Double(src[2 * k + 1])
    mdx += Double(dst[2 * k]); mdy += Double(dst[2 * k + 1])
  }
  msx /= n; msy /= n; mdx /= n; mdy /= n
  var a = 0.0, b = 0.0, v = 0.0
  for k in idx {
    let sx = Double(src[2 * k]) - msx, sy = Double(src[2 * k + 1]) - msy
    let dx = Double(dst[2 * k]) - mdx, dy = Double(dst[2 * k + 1]) - mdy
    a += sx * dx + sy * dy
    b += sx * dy - sy * dx
    v += sx * sx + sy * sy
  }
  let c = a / v, s = b / v
  return Similitud(c: c, s: s, tx: mdx - (c * msx - s * msy), ty: mdy - (s * msx + c * msy))
}

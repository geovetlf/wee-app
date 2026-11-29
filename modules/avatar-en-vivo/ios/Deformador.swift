// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Deformador: port exacto de deformar() de poc/avatar-en-vivo/js/malla.js.
// (ajustar, escalarAlrededor y cierreDeOjo viven en Geometria.swift.)
// Se usa en UN solo hilo (la cola GL del motor). Los búferes se reutilizan: sin asignaciones por fotograma.

import Foundation

final class Deformador {
  /// Posiciones en pantalla (px sin espejo) de todos los vértices, 2×V.
  private(set) var P: [Float] = []
  private var D: [Float] = []
  private var d = [Float](repeating: 0, count: 2 * Geo.nCara)

  /// Polígonos de los párpados cerrados: [derecho, izquierdo], cada uno 2×16 floats (px) y su alfa.
  private(set) var parpadoPts: [[Float]] = [
    [Float](repeating: 0, count: 2 * Geo.contornoDer.count),
    [Float](repeating: 0, count: 2 * Geo.contornoIzq.count),
  ]
  private(set) var parpadoAlfa: [Float] = [0, 0]

  /// Similitud neutro → fotograma actual de la persona (Tcur de la PoC).
  private(set) var tcur = Similitud.identidad

  /// Deforma la malla del avatar para un fotograma.
  /// U: puntos actuales de la persona (px, suavizados). Nu: neutros. T0: avatar → neutro de la persona.
  func deformar(_ m: AvatarMalla, U: [Float], Nu: [Float], T0: Similitud,
                cierreDer: Float, cierreIzq: Float, guinada: Float, intensidad: Float) {
    let V = m.vertices.count / 2
    if P.count != 2 * V {
      P = [Float](repeating: 0, count: 2 * V)
      D = [Float](repeating: 0, count: 2 * V)
    }
    let N = Geo.nCara
    let tc = ajustar(Nu, U, Geo.rigidos)
    let tinv = ajustar(U, Nu, Geo.rigidos)
    let yaw = Double(abs(guinada))
    let amort = yaw < 20 ? 1.0 : 20.0 / yaw // más allá de ±20° el gesto se amortigua
    let A = m.vertices

    for k in 0..<N {
      let ux = Double(U[2 * k]), uy = Double(U[2 * k + 1])
      let gx = tinv.x(ux, uy) - Double(Nu[2 * k])
      let gy = tinv.y(ux, uy) - Double(Nu[2 * k + 1])
      let g = Double(Geo.gan[k]) * Double(intensidad) * (Geo.esLabio[k] ? 1.0 : amort)
      d[2 * k] = Float(gx * g)
      d[2 * k + 1] = Float(gy * g)
      let x = Double(A[2 * k]), y = Double(A[2 * k + 1])
      D[2 * k] = Float(T0.x(x, y) + Double(d[2 * k]))
      D[2 * k + 1] = Float(T0.y(x, y) + Double(d[2 * k + 1]))
    }

    // Párpados: el cierre lo manda el blendshape, no el desplazamiento (los ojos del avatar suelen ser más grandes).
    let ojos: [([Int], [Int], Float)] = [
      (Geo.ojoDerSup, Geo.ojoDerInf, cierreDer),
      (Geo.ojoIzqSup, Geo.ojoIzqInf, cierreIzq),
    ]
    for (sup, inf, c) in ojos {
      for j in 1..<(sup.count - 1) {
        let s = sup[j], i = inf[j]
        let sx = T0.x(Double(A[2 * s]), Double(A[2 * s + 1])), sy = T0.y(Double(A[2 * s]), Double(A[2 * s + 1]))
        let ix = T0.x(Double(A[2 * i]), Double(A[2 * i + 1])), iy = T0.y(Double(A[2 * i]), Double(A[2 * i + 1]))
        let t = 0.82 * Double(c), t2 = 0.18 * Double(c)
        D[2 * s] = Float(sx + (ix - sx) * t); D[2 * s + 1] = Float(sy + (iy - sy) * t)
        D[2 * i] = Float(ix + (sx - ix) * t2); D[2 * i + 1] = Float(iy + (sy - iy) * t2)
      }
    }

    // Anillos: siguen al óvalo con parte de su gesto.
    let R = Geo.anillos.count, nO = Geo.ovalo.count
    for r in 0..<R {
      for j in 0..<nO {
        let v = N + r * nO + j, k = Geo.ovalo[j]
        let x = Double(A[2 * v]), y = Double(A[2 * v + 1])
        D[2 * v] = Float(T0.x(x, y) + Double(d[2 * k]) * Geo.pesoGestoAnillo[r])
        D[2 * v + 1] = Float(T0.y(x, y) + Double(d[2 * k + 1]) * Geo.pesoGestoAnillo[r])
      }
    }
    // Centros de ojo = media del contorno (ya deformado).
    for (cv, cont) in [(m.cDer, Geo.contornoDer), (m.cIzq, Geo.contornoIzq)] {
      var x = 0.0, y = 0.0
      for k in cont { x += Double(D[2 * k]); y += Double(D[2 * k + 1]) }
      D[2 * cv] = Float(x / Double(cont.count)); D[2 * cv + 1] = Float(y / Double(cont.count))
    }
    for v in 0..<V {
      P[2 * v] = Float(tc.x(Double(D[2 * v]), Double(D[2 * v + 1])))
      P[2 * v + 1] = Float(tc.y(Double(D[2 * v]), Double(D[2 * v + 1])))
    }
    tcur = tc

    // Párpados cerrados: polígono del ojo NEUTRO (sin el cierre), un poco más grande.
    let contornos: [([Int], Float)] = [(Geo.contornoDer, cierreDer), (Geo.contornoIzq, cierreIzq)]
    for (w, (cont, c)) in contornos.enumerated() {
      var mx = 0.0, my = 0.0
      for (i, k) in cont.enumerated() {
        let x = T0.x(Double(A[2 * k]), Double(A[2 * k + 1])), y = T0.y(Double(A[2 * k]), Double(A[2 * k + 1]))
        parpadoPts[w][2 * i] = Float(tc.x(x, y))
        parpadoPts[w][2 * i + 1] = Float(tc.y(x, y))
        mx += Double(parpadoPts[w][2 * i]); my += Double(parpadoPts[w][2 * i + 1])
      }
      mx /= Double(cont.count); my /= Double(cont.count)
      for i in 0..<cont.count {
        parpadoPts[w][2 * i] = Float(mx + (Double(parpadoPts[w][2 * i]) - mx) * 1.18)
        parpadoPts[w][2 * i + 1] = Float(my + (Double(parpadoPts[w][2 * i + 1]) - my) * 1.3)
      }
      parpadoAlfa[w] = Float(Geo.remap(Double(c), 0.55, 0.92))
    }
  }
}

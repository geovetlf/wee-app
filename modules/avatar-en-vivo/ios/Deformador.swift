// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Deformador v2 (realismo sin IA, PLANO-V2.md): port línea a línea de malla.js (centroRigido, girar, estimarPose,
// limiteSuave, deformar). La fuente de verdad es poc/avatar-en-vivo/js/malla.js; no se «mejora» nada aquí.
// (ajustar, escalarAlrededor y cierreDeOjo viven en Geometria.swift.)
// Los búferes de la PoC son Float32Array y aquí [Float]; los cálculos intermedios van en Double, como JS.
// Se usa en UN solo hilo (la cola GL del motor). Los búferes se reutilizan: sin asignaciones por fotograma.

import Foundation

/// Centro (x, y, z) de los puntos rígidos: alrededor de él se gira.
struct CentroRigido {
  var x: Double
  var y: Double
  var z: Double
}

/// Guiñada y cabeceo en RADIANES (Double, como los números de JS).
struct PoseAV {
  var guinada: Double
  var cabeceo: Double
  static let cero = PoseAV(guinada: 0, cabeceo: 0)
}

final class Deformador {
  // ---------------------------------------------------------------- pose pseudo-3D (malla.js)

  /// centroRigido(P, Z) de malla.js.
  static func centroRigido(_ P: [Float], _ Z: [Float]) -> CentroRigido {
    var x = 0.0, y = 0.0, z = 0.0
    for k in Geo.rigidos {
      x += Double(P[2 * k]); y += Double(P[2 * k + 1]); z += Double(Z[k])
    }
    let n = Double(Geo.rigidos.count)
    return CentroRigido(x: x / n, y: y / n, z: z / n)
  }

  /// girar(P, Z, n, idx, c, guinada, cabeceo, out, outZ) de malla.js: guiñada alrededor del eje vertical, luego cabeceo
  /// alrededor del horizontal, y proyección ortográfica. idx = nil → los n puntos. outZ vacío = no se escribe la z girada.
  static func girar(_ P: [Float], _ Z: [Float], _ n: Int, _ idx: [Int]?, _ c: CentroRigido,
                    _ guinada: Double, _ cabeceo: Double, _ out: inout [Float], _ outZ: inout [Float]) {
    let cy = cos(guinada), sy = sin(guinada), cp = cos(cabeceo), sp = sin(cabeceo)
    let conZ = !outZ.isEmpty
    func una(_ k: Int, _ out: inout [Float], _ outZ: inout [Float]) {
      let x = Double(P[2 * k]) - c.x, y = Double(P[2 * k + 1]) - c.y, z = Double(Z[k]) - c.z
      let x1 = cy * x + sy * z, z1 = -sy * x + cy * z
      let y2 = cp * y - sp * z1, z2 = sp * y + cp * z1
      out[2 * k] = Float(x1 + c.x); out[2 * k + 1] = Float(y2 + c.y)
      if conZ { outZ[k] = Float(z2) }
    }
    if let idx = idx {
      for k in idx { una(k, &out, &outZ) }
    } else {
      for k in 0..<n { una(k, &out, &outZ) }
    }
  }

  /// residuoPose de malla.js. Devuelve el error cuadrático y deja los residuos en `r`.
  private static func residuoPose(_ Nu: [Float], _ NuZ: [Float], _ c: CentroRigido, _ U: [Float],
                                  _ g: Double, _ p: Double, _ r: inout [Double], _ proy: inout [Float]) -> Double {
    var sinZ = [Float]()
    girar(Nu, NuZ, Geo.nCara, Geo.rigidos, c, g, p, &proy, &sinZ)
    let T = ajustar(proy, U, Geo.rigidos)
    var i = 0
    var e = 0.0
    for k in Geo.rigidos {
      let x = Double(proy[2 * k]), y = Double(proy[2 * k + 1])
      r[i] = T.x(x, y) - Double(U[2 * k]); r[i + 1] = T.y(x, y) - Double(U[2 * k + 1])
      e += r[i] * r[i] + r[i + 1] * r[i + 1]
      i += 2
    }
    return e
  }

  /// estimarPose(Nu, NuZ, U, previa) de malla.js: guiñada y cabeceo de la persona RESPECTO A SU NEUTRA, solo con sus puntos
  /// (Gauss-Newton de 3 pasos, derivada numérica). previa = nil → arranca en 0. Radianes.
  /// Coste: 3 × 3 giros de 18 puntos; los 936 floats de `proy` se reservan una vez por llamada.
  static func estimarPose(_ Nu: [Float], _ NuZ: [Float], _ U: [Float], _ previa: PoseAV?) -> PoseAV {
    let c = centroRigido(Nu, NuZ)
    var g = previa?.guinada ?? 0, p = previa?.cabeceo ?? 0
    let h = 0.01
    let n = 2 * Geo.rigidos.count
    var proy = [Float](repeating: 0, count: 2 * Geo.nCara)
    var res = [Double](repeating: 0, count: n)
    var resH = [Double](repeating: 0, count: n)
    var Jg = [Double](repeating: 0, count: n)
    var Jp = [Double](repeating: 0, count: n)
    for _ in 0..<3 {
      _ = residuoPose(Nu, NuZ, c, U, g, p, &res, &proy)
      _ = residuoPose(Nu, NuZ, c, U, g + h, p, &resH, &proy)
      for i in 0..<n { Jg[i] = (resH[i] - res[i]) / h }
      _ = residuoPose(Nu, NuZ, c, U, g, p + h, &resH, &proy)
      for i in 0..<n { Jp[i] = (resH[i] - res[i]) / h }
      var a = 0.0, b = 0.0, d = 0.0, ra = 0.0, rb = 0.0
      for i in 0..<n {
        a += Jg[i] * Jg[i]; b += Jg[i] * Jp[i]; d += Jp[i] * Jp[i]
        ra += Jg[i] * res[i]; rb += Jp[i] * res[i]
      }
      let lam = 1e-3 * (a + d) + 1e-9
      a += lam; d += lam
      let det = a * d - b * b
      if abs(det) < 1e-12 { break }
      let dg = (d * ra - b * rb) / det, dp = (a * rb - b * ra) / det
      g = max(-1.2, min(1.2, g - dg))
      p = max(-1.0, min(1.0, p - dp))
      if abs(dg) + abs(dp) < 1e-4 { break }
    }
    return PoseAV(guinada: g, cabeceo: p)
  }

  // ---------------------------------------------------------------- salidas de deformar (se reutilizan)

  /// Posiciones en pantalla (px sin espejo) de todos los vértices, 2×V.
  private(set) var P: [Float] = []
  /// Profundidad normalizada −1..1 por vértice (para el test de profundidad), V.
  private(set) var Zn: [Float] = []
  /// Cavidad de la boca: BOCA_INT (20 puntos) + centro, 2×21.
  private(set) var boca = [Float](repeating: 0, count: 2 * Geo.bocaInt.count + 2)
  /// Bandas de dientes de la foto: 2 filas × 11 puntos, 4×11 floats cada una.
  private(set) var dientesSup = [Float](repeating: 0, count: 4 * Geo.labioIntSup.count)
  private(set) var dientesInf = [Float](repeating: 0, count: 4 * Geo.labioIntSup.count)
  /// Tira de la cavidad: fila del labio interior de arriba y fila del de abajo, pareja j con j (malla.js).
  private(set) var cavidad = [Float](repeating: 0, count: 4 * Geo.labioIntSup.count)
  /// Polígonos de los párpados cerrados: [derecho, izquierdo], cada uno 2×16 floats (px) y su alfa.
  private(set) var parpadoPts: [[Float]] = [
    [Float](repeating: 0, count: 2 * Geo.contornoDer.count),
    [Float](repeating: 0, count: 2 * Geo.contornoIzq.count),
  ]
  private(set) var parpadoAlfa: [Float] = [0, 0]
  /// Similitud neutra girada → fotograma actual de la persona (Tcur de la PoC).
  private(set) var tcur = Similitud.identidad

  // Búferes de trabajo
  private var D: [Float] = []
  private var AR: [Float] = []
  private var ZR: [Float] = []
  private var NuP = [Float](repeating: 0, count: 2 * Geo.nCara)
  private var d = [Float](repeating: 0, count: 2 * Geo.nCara)
  private var sinZ = [Float]()

  /// Deforma la malla del avatar para un fotograma (deformar v2 de malla.js).
  /// U: puntos actuales de la persona (px, suavizados). Nu, NuZ: su neutra y la z de esa neutra. T0: avatar → neutra de la persona.
  /// pose: guiñada y cabeceo de la persona respecto a su neutra (estimarPose), en radianes.
  /// giroAvatar: SOLO pruebas (ángulos ya limitados que se aplican al avatar en vez de los derivados de pose); en la app es nil.
  func deformar(_ m: AvatarMalla, U: [Float], Nu: [Float], NuZ: [Float], T0: Similitud,
                cierreDer: Float, cierreIzq: Float, intensidad: Float, pose: PoseAV, giroAvatar: PoseAV? = nil) {
    let V = m.vertices.count / 2
    if P.count != 2 * V {
      P = [Float](repeating: 0, count: 2 * V)
      D = [Float](repeating: 0, count: 2 * V)
      AR = [Float](repeating: 0, count: 2 * V)
      ZR = [Float](repeating: 0, count: V)
      Zn = [Float](repeating: 0, count: V)
    }
    let N = Geo.nCara

    // 1) La neutra de la persona puesta en su pose actual: el gesto es lo que queda después.
    let cU = Deformador.centroRigido(Nu, NuZ)
    sinZ = []
    Deformador.girar(Nu, NuZ, N, nil, cU, pose.guinada, pose.cabeceo, &NuP, &sinZ)
    let tc = ajustar(NuP, U, Geo.rigidos)
    let tinv = ajustar(U, NuP, Geo.rigidos)
    let giro = max(abs(pose.guinada), abs(pose.cabeceo))
    let amort = giro < Geo.giroAmortigua ? 1.0 : Geo.giroAmortigua / giro

    // 2) El avatar girado en pseudo-3D, con límite suave.
    let gA = giroAvatar?.guinada ?? Geo.limiteSuave(pose.guinada, Geo.limiteGuinada)
    let pA = giroAvatar?.cabeceo ?? Geo.limiteSuave(pose.cabeceo, Geo.limiteCabeceo)
    let A = m.vertices
    let cA = Deformador.centroRigido(A, m.z)
    Deformador.girar(A, m.z, V, nil, cA, gA, pA, &AR, &ZR)

    for k in 0..<N {
      let ux = Double(U[2 * k]), uy = Double(U[2 * k + 1])
      let gx = tinv.x(ux, uy) - Double(NuP[2 * k])
      let gy = tinv.y(ux, uy) - Double(NuP[2 * k + 1])
      let g = Double(Geo.gan[k]) * Double(intensidad) * (Geo.esLabio[k] ? 1.0 : amort)
      d[2 * k] = Float(gx * g); d[2 * k + 1] = Float(gy * g)
      let x = Double(AR[2 * k]), y = Double(AR[2 * k + 1])
      D[2 * k] = Float(T0.x(x, y) + Double(d[2 * k]))
      D[2 * k + 1] = Float(T0.y(x, y) + Double(d[2 * k + 1]))
    }

    // Párpados: el cierre lo manda el blendshape, no el desplazamiento.
    let ojos: [([Int], [Int], Float)] = [
      (Geo.ojoDerSup, Geo.ojoDerInf, cierreDer),
      (Geo.ojoIzqSup, Geo.ojoIzqInf, cierreIzq),
    ]
    for (sup, inf, c) in ojos {
      for j in 1..<(sup.count - 1) {
        let s = sup[j], i = inf[j]
        let sx = T0.x(Double(AR[2 * s]), Double(AR[2 * s + 1])), sy = T0.y(Double(AR[2 * s]), Double(AR[2 * s + 1]))
        let ix = T0.x(Double(AR[2 * i]), Double(AR[2 * i + 1])), iy = T0.y(Double(AR[2 * i]), Double(AR[2 * i + 1]))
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
        let x = Double(AR[2 * v]), y = Double(AR[2 * v + 1])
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
      // Margen holgado (8 radios) y nunca en ±1, donde GL recorta el triángulo (malla.js v2).
      Zn[v] = Float(max(-0.95, min(0.95, (Double(ZR[v]) - cA.z) / (8 * m.radio))))
    }
    tcur = tc

    // 3) Dientes de la foto: cada mitad de la boca en reposo va pegada a su labio (sin estirarse).
    let nL = Geo.labioIntSup.count
    func lin(_ vx: Double, _ vy: Double) -> (Double, Double) {
      return (T0.c * vx - T0.s * vy, T0.s * vx + T0.c * vy)
    }
    for j in 0..<nL {
      let a = Geo.labioIntSup[j], b = Geo.labioIntInf[j]
      let mx = (Double(AR[2 * a]) + Double(AR[2 * b])) / 2, my = (Double(AR[2 * a + 1]) + Double(AR[2 * b + 1])) / 2
      let (ux, uy) = lin(mx - Double(AR[2 * a]), my - Double(AR[2 * a + 1]))
      let (lx, ly) = lin(mx - Double(AR[2 * b]), my - Double(AR[2 * b + 1]))
      let sx = Double(D[2 * a]) + ux, sy = Double(D[2 * a + 1]) + uy
      let ix = Double(D[2 * b]) + lx, iy = Double(D[2 * b + 1]) + ly
      dientesSup[2 * j] = P[2 * a]; dientesSup[2 * j + 1] = P[2 * a + 1]
      dientesSup[2 * (nL + j)] = Float(tc.x(sx, sy)); dientesSup[2 * (nL + j) + 1] = Float(tc.y(sx, sy))
      dientesInf[2 * j] = Float(tc.x(ix, iy)); dientesInf[2 * j + 1] = Float(tc.y(ix, iy))
      dientesInf[2 * (nL + j)] = P[2 * b]; dientesInf[2 * (nL + j) + 1] = P[2 * b + 1]
      cavidad[2 * j] = P[2 * a]; cavidad[2 * j + 1] = P[2 * a + 1]
      cavidad[2 * (nL + j)] = P[2 * b]; cavidad[2 * (nL + j) + 1] = P[2 * b + 1]
    }

    // 3b) Cavidad: contorno interior de los labios (+ centro).
    let nB = Geo.bocaInt.count
    var bx = 0.0, by = 0.0
    for k in Geo.bocaInt { bx += Double(P[2 * k]); by += Double(P[2 * k + 1]) }
    bx /= Double(nB); by /= Double(nB)
    for (i, k) in Geo.bocaInt.enumerated() { boca[2 * i] = P[2 * k]; boca[2 * i + 1] = P[2 * k + 1] }
    boca[2 * nB] = Float(bx); boca[2 * nB + 1] = Float(by)

    // 4) Párpados cerrados: polígono del ojo NEUTRO (girado, sin el cierre), un poco más grande.
    let contornos: [([Int], Float)] = [(Geo.contornoDer, cierreDer), (Geo.contornoIzq, cierreIzq)]
    for (w, (cont, c)) in contornos.enumerated() {
      var mx = 0.0, my = 0.0
      for (i, k) in cont.enumerated() {
        let x = T0.x(Double(AR[2 * k]), Double(AR[2 * k + 1])), y = T0.y(Double(AR[2 * k]), Double(AR[2 * k + 1]))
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

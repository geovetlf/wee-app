// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Seguimiento: port exacto de detectar() de poc/avatar-en-vivo/js/app.js (suavizado adaptativo, blendshapes,
// calibración de la postura neutra). Swift puro. procesar() y recalibrar() se pueden llamar desde hilos distintos.

import Foundation

final class SeguimientoIOS: SeguimientoDeCara {
  private let candado = NSLock()
  private var _suavizado: Float = 0.45

  private var U: [Float]?
  private var Nu: [Float]?
  private var acumulado: [Float]?
  private var nCal = 0
  private var bs: [String: Float] = [:]
  private var guinada: Float = 0
  private var sinCara = 99          // como st.sinCara = 99 al arrancar
  private var generacion = 0
  private var _ultimo: EstadoDeCara?

  var suavizado: Float {
    get { candado.lock(); defer { candado.unlock() }; return _suavizado }
    set { candado.lock(); defer { candado.unlock() }; _suavizado = min(0.9, max(0, newValue)) }
  }

  var ultimo: EstadoDeCara? {
    candado.lock(); defer { candado.unlock() }
    return _ultimo
  }

  func procesar(_ r: ResultadoDeCara) -> EstadoDeCara {
    candado.lock(); defer { candado.unlock() }
    let n = Geo.nCara

    guard let raw = r.puntos, raw.count >= 2 * n else {
      // Sin cara en este fotograma: solo cuenta (la PoC hace sinCara++ y vuelve).
      sinCara = min(sinCara + 1, 1_000_000)
      return publicar(r)
    }
    sinCara = 0

    // Suavizado adaptativo: poco movimiento → mucho suavizado (sin temblor); mucho movimiento → poco (sin retraso).
    if var u = U {
      var ancho = hypot(Double(raw[2 * 234] - raw[2 * 454]), Double(raw[2 * 234 + 1] - raw[2 * 454 + 1]))
      if ancho == 0 { ancho = 1 }
      var mov = 0.0
      for k in Geo.rigidos {
        mov += hypot(Double(raw[2 * k] - u[2 * k]), Double(raw[2 * k + 1] - u[2 * k + 1]))
      }
      mov /= Double(Geo.rigidos.count) * ancho
      let base = 1 - Double(_suavizado)
      let alfa = Float(min(1, base + mov * 12))
      for i in 0..<(2 * n) { u[i] += (raw[i] - u[i]) * alfa }
      U = u
    } else {
      U = Array(raw.prefix(2 * n))
    }

    // Blendshapes: s = s·0,4 + nuevo·0,6 (el primero = nuevo).
    for (nombre, puntuacion) in r.blendshapes {
      bs[nombre] = (bs[nombre] ?? puntuacion) * 0.4 + puntuacion * 0.6
    }
    if r.tienePose { guinada = r.guinada }

    // Calibración de la postura neutra: media de `raw` (no de U) de los 15 primeros fotogramas con cara.
    if Nu == nil {
      var acc = acumulado ?? [Float](repeating: 0, count: 2 * n)
      for i in 0..<(2 * n) { acc[i] += raw[i] }
      acumulado = acc
      nCal += 1
      if nCal >= Geo.fotogramasCalibracion {
        let c = Float(nCal)
        Nu = acc.map { $0 / c }
      }
    }
    return publicar(r)
  }

  /// Borra Nu, el acumulado y n, y sube `generacion` (el motor recalcula T0).
  func recalibrar() {
    candado.lock(); defer { candado.unlock() }
    Nu = nil; acumulado = nil; nCal = 0
    generacion += 1
  }

  /// reiniciarSeguimiento() de la PoC: al cambiar de cámara se olvida todo (también U y los gestos).
  func reiniciar() {
    candado.lock(); defer { candado.unlock() }
    U = nil; Nu = nil; acumulado = nil; nCal = 0
    bs = [:]; guinada = 0; sinCara = 99
    generacion += 1
  }

  // Siempre con el candado tomado.
  private func publicar(_ r: ResultadoDeCara) -> EstadoDeCara {
    let e = EstadoDeCara(ancho: r.ancho, alto: r.alto, puntos: U, neutros: Nu, blendshapes: bs,
                         guinada: guinada, sinCara: sinCara, generacion: generacion)
    _ultimo = e
    return e
  }
}

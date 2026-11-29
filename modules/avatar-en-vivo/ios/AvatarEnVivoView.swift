// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// La vista: coordinadora de las piezas iOS (cámara, detector, seguimiento, motor, grabador). Nadie más las une.
//
//   AVCaptureSession ─vídeo BGRA vertical─▶ [cola de la cámara] ─▶ DetectorMediaPipeIOS.analizar (LIVE_STREAM)
//                                                              └─▶ MotorGLES.fotograma ─▶ CAEAGLLayer (vista previa)
//                                                                                    └─▶ CVPixelBuffer ─▶ GrabadorAV
//   DetectorMediaPipeIOS ─ResultadoDeCara─▶ SeguimientoIOS ─EstadoDeCara─▶ MotorGLES.actualizarCara
//   AVCaptureSession ─audio─▶ GrabadorAV (mismo reloj del host)
//
// Permisos: los pide la pantalla con expo-camera; aquí solo se comprueban (sin cámara → onError sin-permiso-camara).
// Ningún texto visible: solo códigos de error. Ningún registro con puntos de la cara.

import ExpoModulesCore
import AVFoundation
import UIKit

/// Vista cuya capa es una CAEAGLLayer (la vista previa de OpenGL ES).
final class VistaGL: UIView {
  override class var layerClass: AnyClass { return CAEAGLLayer.self }
}

public class AvatarEnVivoView: ExpoView {
  // ---- eventos hacia JS (onEstado, onError) ----
  let onEstado = EventDispatcher()
  let onError = EventDispatcher()

  // ---- props (las fija el módulo; se aplican juntas en alActualizarProps) ----
  var activa = false
  var camaraFrontal = true
  var modo: ModoAvatar = .avatar
  var avatarDict: [String: Any]?
  var imagenAvatar: String?
  var intensidad: Double = 1.1
  var escala: Double = 1
  var avatarSucio = false

  // ---- piezas ----
  private let vistaGL = VistaGL()
  private var camara: CamaraAV?
  private var motor: MotorGLES?
  private var detector: DetectorMediaPipeIOS?
  private let seguimiento = SeguimientoIOS()
  private var temporizador: Timer?
  private var observadores: [NSObjectProtocol] = []

  private var activaAplicada = false
  private var frontalAplicada = true
  private var cargaGeneracion = 0
  private var ultimoTamano = CGSize.zero

  private let candado = NSLock()
  private var grabador: GrabadorAV?
  private var msAcumulados: Float = 0
  private var nMedidas = 0
  private var msUltimo: Float = 0
  private var caraAnterior = ""

  // ---------------------------------------------------------------- vida

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .black
    vistaGL.backgroundColor = .black
    addSubview(vistaGL)

    // iOS no deja usar la GPU en segundo plano: se pausa el pintado al salir y se reanuda al volver.
    let centro = NotificationCenter.default
    observadores.append(centro.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.motor?.pausar(true)
    })
    observadores.append(centro.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.motor?.pausar(false)
    })
  }

  deinit {
    for o in observadores { NotificationCenter.default.removeObserver(o) }
    detener()
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    vistaGL.frame = bounds
    ajustarCapa()
  }

  private func ajustarCapa() {
    guard let capa = vistaGL.layer as? CAEAGLLayer else { return }
    let escalaPantalla = window?.screen.scale ?? UIScreen.main.scale
    capa.contentsScale = escalaPantalla
    capa.isOpaque = true
    capa.drawableProperties = [
      kEAGLDrawablePropertyRetainedBacking: false,
      kEAGLDrawablePropertyColorFormat: kEAGLColorFormatRGBA8,
    ]
    guard let motor = motor, bounds.width > 0, bounds.height > 0 else { return }
    if bounds.size != ultimoTamano {
      ultimoTamano = bounds.size
      motor.fijarVistaPrevia(capa) // rehace el renderbuffer con el tamaño nuevo
    }
  }

  // ---------------------------------------------------------------- props

  /// Se llama una vez por tanda de props (OnViewDidUpdateProps en el módulo).
  func alActualizarProps() {
    motor?.fijarModo(modo)
    motor?.fijarAjustes(intensidad: Float(min(1.8, max(0.5, intensidad))), escala: Float(min(1.5, max(0.8, escala))))

    if activa != activaAplicada {
      activaAplicada = activa
      if activa { arrancar() } else { detener() }
    } else if activa, frontalAplicada != camaraFrontal {
      frontalAplicada = camaraFrontal
      seguimiento.reiniciar()
      motor?.fijarFrontal(camaraFrontal)
      camara?.cambiar(frontal: camaraFrontal)
    }
    if avatarSucio { recargarAvatar() }
  }

  // ---------------------------------------------------------------- arrancar / detener

  private func arrancar() {
    guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else {
      emitirError(ErrorAvatar(.sinPermisoCamara)); return
    }
    guard let motor = MotorGLES.crear() else {
      emitirError(ErrorAvatar(.noSoportado, "opengles-unavailable")); return
    }
    self.motor = motor
    motor.fijarModo(modo)
    motor.fijarAjustes(intensidad: Float(min(1.8, max(0.5, intensidad))), escala: Float(min(1.5, max(0.8, escala))))
    motor.fijarFrontal(camaraFrontal)
    frontalAplicada = camaraFrontal
    ultimoTamano = .zero
    ajustarCapa()

    // Si el detector no arranca, la cámara se ve igualmente sin filtro y se avisa.
    let det = DetectorMediaPipeIOS()
    do {
      try det.abrir()
      detector = det
    } catch let e as ErrorAvatar {
      emitirError(e)
    } catch {
      emitirError(ErrorAvatar(.detectorNoDisponible, "init"))
    }

    let seg = seguimiento
    seg.reiniciar()
    detector?.alResultado = { [weak self] r in
      let estado = seg.procesar(r)
      motor.actualizarCara(estado)
      self?.anotar(r.msDeteccion, estado)
    }

    let cam = CamaraAV()
    camara = cam
    let detectorLocal = detector
    cam.iniciar(
      frontal: camaraFrontal,
      alVideo: { sb in
        guard let pb = CMSampleBufferGetImageBuffer(sb) else { return }
        detectorLocal?.analizar(sb)
        motor.fotograma(pb, pts: CMSampleBufferGetPresentationTimeStamp(sb))
      },
      alAudio: { [weak self] sb in
        self?.grabadorActual()?.añadirAudio(sb)
      },
      alFallar: { [weak self] e in
        DispatchQueue.main.async { self?.emitirError(e) }
      })

    temporizador?.invalidate()
    temporizador = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.emitirEstado() }
    avatarSucio = true // hay motor nuevo: se (re)carga el avatar
    recargarAvatar()
  }

  private func detener() {
    temporizador?.invalidate()
    temporizador = nil
    if let g = grabadorActual() { g.parar() } // el archivo se cierra y la promesa de grabar se resuelve
    camara?.parar()
    camara = nil
    detector?.cerrar()
    detector = nil
    motor?.fijarVistaPrevia(nil)
    motor?.liberar()
    motor = nil
    cargaGeneracion += 1
  }

  // ---------------------------------------------------------------- avatar

  private func recargarAvatar() {
    avatarSucio = false
    cargaGeneracion += 1
    let gen = cargaGeneracion
    guard let motor = motor else { return } // se cargará al arrancar (avatarSucio vuelve a true)
    guard let dict = avatarDict else { motor.cargarAvatar(nil, imagen: nil); return }
    guard let uri = imagenAvatar, !uri.isEmpty else {
      motor.cargarAvatar(nil, imagen: nil)
      emitirError(ErrorAvatar(.avatarInvalido, "image-missing")); return
    }
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      do {
        let avatar = try LectorDeAvatar.leer(dict)
        let imagen = try CargadorDeImagen.cargar(uri: uri, maxLado: 1024)
        DispatchQueue.main.async {
          guard let self = self, gen == self.cargaGeneracion, let m = self.motor else { return }
          m.cargarAvatar(avatar, imagen: imagen)
        }
      } catch {
        let e = (error as? ErrorAvatar) ?? ErrorAvatar(.avatarInvalido, "load")
        DispatchQueue.main.async {
          guard let self = self, gen == self.cargaGeneracion else { return }
          self.motor?.cargarAvatar(nil, imagen: nil) // cámara sin filtro
          self.emitirError(e)
        }
      }
    }
  }

  // ---------------------------------------------------------------- grabación

  private func grabadorActual() -> GrabadorAV? {
    candado.lock(); defer { candado.unlock() }
    return grabador
  }

  func grabar(_ opciones: [String: Any]?, _ promise: Promise) {
    guard activa, let motor = motor, let camara = camara else {
      promise.reject(CodigoError.grabacionFallida.js, "camera-not-active"); return
    }
    candado.lock(); let yaGrabando = (grabador != nil); candado.unlock()
    if yaGrabando { promise.reject(CodigoError.yaGrabando.js, "already-recording"); return }

    let pedido = (opciones?["maxSegundos"] as? NSNumber)?.intValue ?? MAX_SEGUNDOS_WEEL
    let maxSegundos = min(MAX_SEGUNDOS_WEEL, max(1, pedido))
    let espejar = (opciones?["espejarGrabacion"] as? NSNumber)?.boolValue ?? true

    let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("avatar-en-vivo", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let archivo = dir.appendingPathComponent("weel-\(Int64(Date().timeIntervalSince1970 * 1000)).mp4")

    let g = GrabadorAV()
    do {
      // Sin permiso de micrófono (o sin entrada de audio en la sesión) graba sin audio: conAudio = false.
      try g.preparar(archivo: archivo, ancho: ANCHO_SALIDA, alto: ALTO_SALIDA, maxSegundos: maxSegundos, conAudio: camara.tieneAudio)
    } catch let e as ErrorAvatar {
      promise.reject(e.codigo.js, e.detalle ?? e.codigo.js); return
    } catch {
      promise.reject(CodigoError.grabacionFallida.js, "prepare"); return
    }
    g.alTerminar = { [weak self] r in
      DispatchQueue.main.async { self?.terminoGrabacion(r, promise) }
    }
    candado.lock(); grabador = g; candado.unlock()
    motor.fijarSalidaDeGrabacion(g, espejar: espejar)
    g.iniciar()
    emitirEstado()
  }

  func pararGrabacion(_ promise: Promise) {
    guard let g = grabadorActual() else { promise.reject(CodigoError.noGrabando.js, "not-recording"); return }
    g.parar() // la promesa de `grabar` se resuelve con el vídeo cuando se cierra el archivo
    promise.resolve()
  }

  func recalibrar() {
    seguimiento.recalibrar()
  }

  private func terminoGrabacion(_ r: Result<ResultadoDeGrabacionNativo, ErrorAvatar>, _ promise: Promise) {
    candado.lock(); grabador = nil; candado.unlock()
    motor?.fijarSalidaDeGrabacion(nil, espejar: true)
    switch r {
    case .success(let v):
      promise.resolve([
        "uri": URL(fileURLWithPath: v.ruta).absoluteString,
        "duracionMs": Int(v.duracionMs),
        "ancho": v.ancho,
        "alto": v.alto,
        "conAudio": v.conAudio,
        "porTope": v.porTope,
      ] as [String: Any])
    case .failure(let e):
      promise.reject(e.codigo.js, e.detalle ?? e.codigo.js)
    }
    emitirEstado()
  }

  // ---------------------------------------------------------------- eventos

  private func emitirError(_ e: ErrorAvatar) {
    var carga: [String: Any] = ["codigo": e.codigo.js]
    if let d = e.detalle { carga["detalle"] = d }
    onError(carga)
  }

  /// Acumula la latencia de detección y avisa (en main) cuando cambia el estado de la cara.
  private func anotar(_ ms: Float, _ estado: EstadoDeCara) {
    let cara = nombreDeCara(estado)
    candado.lock()
    msAcumulados += ms; nMedidas += 1; msUltimo = ms
    let cambio = (cara != caraAnterior)
    caraAnterior = cara
    candado.unlock()
    if cambio { DispatchQueue.main.async { [weak self] in self?.emitirEstado() } }
  }

  private func nombreDeCara(_ e: EstadoDeCara?) -> String {
    guard let e = e, e.puntos != nil, e.sinCara <= 8 else { return "sin-cara" }
    return e.neutros == nil ? "calibrando" : "detectada"
  }

  private func emitirEstado() {
    candado.lock()
    let ms = nMedidas > 0 ? msAcumulados / Float(nMedidas) : msUltimo
    msAcumulados = 0; nMedidas = 0
    let g = grabador
    candado.unlock()
    onEstado([
      "cara": nombreDeCara(seguimiento.ultimo),
      "fps": Double(motor?.fps ?? 0),
      "msDeteccion": Double(ms),
      "delegado": detector?.delegado == "GPU" ? "GPU" : "CPU",
      "grabando": g != nil,
      "segundos": Double(g?.segundos ?? 0),
    ])
  }
}

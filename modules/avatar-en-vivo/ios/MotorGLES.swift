// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Motor de render: OpenGL ES 2 (EAGLContext) en una cola propia («avatar-gl»). OpenGL ES está obsoleto en iOS
// (sigue funcionando); el plan a medio plazo es Metal con los mismos shaders traducidos a MSL.
//
//  - Fondo: el CVPixelBuffer BGRA de la cámara se vuelve textura 2D con CVOpenGLESTextureCache y se pinta con malla.frag.
//  - Avatar: port de pintarAvatar() y pintarSimple() de app.js, MISMO orden de pintado:
//    v2 (PLANO-V2 § 3): fondo → cavidad (abanico + triBoca) → dientes Sup/Inf → cara (profundidad) → anillos (profundidad)
//    → sin profundidad → por ojo: piel de la foto y sombra.
//  - Salidas: la vista previa (CAEAGLLayer, con center-crop si la proporción es otra) y, si hay grabación, un CVPixelBuffer
//    del codificador (720×1280) en el que se vuelve a pintar la misma escena. El espejo (u_espejo = -1) se aplica solo al pintar.
//  - Texturas con alfa premultiplicado y glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA).
//  - Si el motor sigue ocupado con un fotograma, descarta el siguiente (no se acumulan).

import Foundation
import UIKit
import OpenGLES
import CoreVideo
import CoreMedia
import QuartzCore

final class MotorGLES: NSObject, MotorDeAvatar {

  private let ctx: EAGLContext
  private let cola = DispatchQueue(label: "avatar-gl", qos: .userInteractive)
  private let ocupado = DispatchSemaphore(value: 1)

  // ---- estado compartido (candado) ----
  private let candado = NSLock()
  private var estado: EstadoDeCara?
  private var modo: ModoAvatar = .avatar
  private var intensidad: Float = 1.1
  private var escala: Float = 1
  private var frontal = true
  private var salida: GrabadorDeVideo?
  private var espejarGrabacion = true
  private var pausado = false
  private var _fps: Float = 0
  var fps: Float { candado.lock(); defer { candado.unlock() }; return _fps }

  // ---- estado de la cola GL ----
  private var programa: GLuint = 0
  private var locRes: GLint = -1, locEspejo: GLint = -1, locTex: GLint = -1
  private var locAlfa: GLint = -1, locOvalo: GLint = -1, locTexPx: GLint = -1
  private var vboPos: GLuint = 0, vboUv: GLuint = 0, vboAlfa: GLuint = 0, vboIdx: GLuint = 0, vboProf: GLuint = 0

  private var cacheTex: CVOpenGLESTextureCache?
  private var texFondoRef: CVOpenGLESTexture?

  private var texBoca: GLuint = 0
  private var texAvatar: GLuint = 0
  private var texParpado: GLuint = 0
  private var avatar: AvatarPreparadoNativo?
  private var imgAncho: Float = 1, imgAlto: Float = 1

  private var fboVista: GLuint = 0, rbVista: GLuint = 0
  private var rbProfVista: GLuint = 0 // v2: búfer de profundidad de 16 bits de la vista
  private var vistaAncho: GLint = 0, vistaAlto: GLint = 0
  private var hayVista = false
  private var fboGrab: GLuint = 0
  private var rbProfGrab: GLuint = 0  // v2: búfer de profundidad de 16 bits de la grabación
  private var profGrabAncho = 0, profGrabAlto = 0

  // T0 (avatar → neutro de la persona) con su caché
  private var t0Base: Similitud?
  private var t0Generacion = -1
  private let deformador = Deformador()

  // Geometría calculada por fotograma (se reutiliza para la vista y para la grabación)
  private enum Dibujo { case nada, malla, simple }
  private var dibujo: Dibujo = .nada
  private var dibujoCara = false                 // modo .cara (triCara/alfaCara) o .avatar (triCabeza/alfaCabeza)
  private var parpadoPos = [[Float]](repeating: [Float](repeating: 0, count: 2 * (Geo.contornoDer.count + 1)), count: 2)
  private var parpadoAlfa: [Float] = [0, 0]
  private var hayBocaSimple = false
  private var qBoca = [Float](repeating: 0, count: 8)
  private var qSup = [Float](repeating: 0, count: 8)
  private var qInf = [Float](repeating: 0, count: 8)
  private var uvSup: [Float] = [0, 0, 1, 0, 0, 0, 1, 0]
  private var uvInf: [Float] = [0, 0, 1, 0, 0, 1, 1, 1]

  // Constantes de la PoC
  private let uvBoca = CapasSinIA.uvBoca(11, 10)
  /// Tira de la cavidad (malla.js UV_CAVIDAD): fila de arriba v=0,02, fila de abajo v=0,98.
  private let uvCavidad: [Float] = (0..<11).flatMap { [Float($0) / 10, 0.02] } + (0..<11).flatMap { [Float($0) / 10, 0.98] }
  private let idxBoca = CapasSinIA.abanico(Geo.bocaInt.count)
  private let uvParpado = CapasSinIA.uvParpado(9, 7)
  private let idxParpado = CapasSinIA.abanico(Geo.contornoDer.count)
  private let idxDientes = Geo.tiraDeFilas(Geo.labioIntSup.count) // tiraDeFilas(11): 2 filas × 11 puntos
  private let quadUv: [Float] = [0, 0, 1, 0, 0, 1, 1, 1]
  private let quadIdx: [UInt16] = [0, 1, 2, 2, 1, 3]
  private let unos = [Float](repeating: 1, count: 4096)
  private var quadFondo = [Float](repeating: 0, count: 8)

  // fps
  private var cuadros = 0
  private var tFps = CACurrentMediaTime()

  // ---------------------------------------------------------------- vida

  private init(contexto: EAGLContext) {
    self.ctx = contexto
    super.init()
  }

  /// nil si el dispositivo no tiene OpenGL ES 2 o los shaders no compilan (la vista lo traduce a `no-soportado`).
  static func crear() -> MotorGLES? {
    guard let c = EAGLContext(api: .openGLES2) else { return nil }
    let m = MotorGLES(contexto: c)
    var ok = false
    m.cola.sync { ok = m.inicializarGL() }
    return ok ? m : nil
  }

  private func inicializarGL() -> Bool {
    EAGLContext.setCurrent(ctx)
    guard let vs = compilar(GLenum(GL_VERTEX_SHADER), Shaders.mallaVert),
          let fs = compilar(GLenum(GL_FRAGMENT_SHADER), Shaders.mallaFrag) else { return false }
    let p = glCreateProgram()
    glAttachShader(p, vs); glAttachShader(p, fs)
    glBindAttribLocation(p, 0, "a_pos")
    glBindAttribLocation(p, 1, "a_uv")
    glBindAttribLocation(p, 2, "a_alfa")
    glBindAttribLocation(p, 3, "a_prof")
    glLinkProgram(p)
    var ok: GLint = 0
    glGetProgramiv(p, GLenum(GL_LINK_STATUS), &ok)
    glDeleteShader(vs); glDeleteShader(fs)
    guard ok != 0 else { glDeleteProgram(p); return false }
    programa = p
    locRes = glGetUniformLocation(p, "u_res"); locEspejo = glGetUniformLocation(p, "u_espejo")
    locTex = glGetUniformLocation(p, "u_tex"); locAlfa = glGetUniformLocation(p, "u_alfa")
    locOvalo = glGetUniformLocation(p, "u_ovalo"); locTexPx = glGetUniformLocation(p, "u_texPx")

    var b: [GLuint] = [0, 0, 0, 0, 0]
    glGenBuffers(5, &b)
    vboPos = b[0]; vboUv = b[1]; vboAlfa = b[2]; vboIdx = b[3]; vboProf = b[4]

    guard CVOpenGLESTextureCacheCreate(kCFAllocatorDefault, nil, ctx, nil, &cacheTex) == kCVReturnSuccess else { return false }
    texBoca = crearTextura(CapasSinIA.texturaBoca())
    glGenFramebuffers(1, &fboGrab)
    return true
  }

  func liberar() {
    cola.sync { [self] in
      EAGLContext.setCurrent(ctx)
      glFinish()
      borrarVista()
      if fboGrab != 0 { glDeleteFramebuffers(1, &fboGrab); fboGrab = 0 }
      if rbProfGrab != 0 { glDeleteRenderbuffers(1, &rbProfGrab); rbProfGrab = 0; profGrabAncho = 0; profGrabAlto = 0 }
      borrarTexturasDeAvatar()
      if texBoca != 0 { glDeleteTextures(1, &texBoca); texBoca = 0 }
      var b = [vboPos, vboUv, vboAlfa, vboIdx, vboProf]
      glDeleteBuffers(5, &b)
      if programa != 0 { glDeleteProgram(programa); programa = 0 }
      texFondoRef = nil
      if let c = cacheTex { CVOpenGLESTextureCacheFlush(c, 0) }
      cacheTex = nil
      EAGLContext.setCurrent(nil)
    }
  }

  /// Al pasar a segundo plano iOS prohíbe usar la GPU: se para el pintado y se espera a que termine lo pendiente.
  func pausar(_ p: Bool) {
    candado.lock(); pausado = p; candado.unlock()
    if p { cola.sync { EAGLContext.setCurrent(self.ctx); glFinish() } }
  }

  // ---------------------------------------------------------------- ajustes (cualquier hilo)

  func fijarModo(_ modo: ModoAvatar) { candado.lock(); self.modo = modo; candado.unlock() }
  func fijarAjustes(intensidad: Float, escala: Float) {
    candado.lock(); self.intensidad = intensidad; self.escala = escala; candado.unlock()
  }
  func fijarFrontal(_ frontal: Bool) { candado.lock(); self.frontal = frontal; candado.unlock() }
  func actualizarCara(_ estado: EstadoDeCara) { candado.lock(); self.estado = estado; candado.unlock() }
  func fijarSalidaDeGrabacion(_ grabador: GrabadorDeVideo?, espejar: Bool) {
    candado.lock(); salida = grabador; espejarGrabacion = espejar; candado.unlock()
  }

  // ---------------------------------------------------------------- vista previa

  func fijarVistaPrevia(_ capa: CAEAGLLayer?) {
    cola.async { [self] in
      EAGLContext.setCurrent(ctx)
      borrarVista()
      guard let capa = capa, programa != 0 else { return }
      glGenFramebuffers(1, &fboVista)
      glGenRenderbuffers(1, &rbVista)
      glBindFramebuffer(GLenum(GL_FRAMEBUFFER), fboVista)
      glBindRenderbuffer(GLenum(GL_RENDERBUFFER), rbVista)
      // VERIFICAR: renderbufferStorage(_:from:) desde un hilo que no es main (suele funcionar; si no, hacerlo en main).
      guard ctx.renderbufferStorage(Int(GL_RENDERBUFFER), from: capa) else { borrarVista(); return }
      glFramebufferRenderbuffer(GLenum(GL_FRAMEBUFFER), GLenum(GL_COLOR_ATTACHMENT0), GLenum(GL_RENDERBUFFER), rbVista)
      glGetRenderbufferParameteriv(GLenum(GL_RENDERBUFFER), GLenum(GL_RENDERBUFFER_WIDTH), &vistaAncho)
      glGetRenderbufferParameteriv(GLenum(GL_RENDERBUFFER), GLenum(GL_RENDERBUFFER_HEIGHT), &vistaAlto)
      if glCheckFramebufferStatus(GLenum(GL_FRAMEBUFFER)) != GLenum(GL_FRAMEBUFFER_COMPLETE) || vistaAncho <= 0 || vistaAlto <= 0 {
        borrarVista(); return
      }
      // v2: búfer de profundidad de 16 bits del tamaño del color (el test de profundidad del giro pseudo-3D).
      glGenRenderbuffers(1, &rbProfVista)
      glBindRenderbuffer(GLenum(GL_RENDERBUFFER), rbProfVista)
      glRenderbufferStorage(GLenum(GL_RENDERBUFFER), GLenum(GL_DEPTH_COMPONENT16), vistaAncho, vistaAlto)
      glFramebufferRenderbuffer(GLenum(GL_FRAMEBUFFER), GLenum(GL_DEPTH_ATTACHMENT), GLenum(GL_RENDERBUFFER), rbProfVista)
      glBindRenderbuffer(GLenum(GL_RENDERBUFFER), rbVista) // el de color vuelve a estar activo (presentRenderbuffer)
      if glCheckFramebufferStatus(GLenum(GL_FRAMEBUFFER)) != GLenum(GL_FRAMEBUFFER_COMPLETE) { borrarVista(); return }
      hayVista = true
    }
  }

  private func borrarVista() {
    hayVista = false
    if fboVista != 0 { glDeleteFramebuffers(1, &fboVista); fboVista = 0 }
    if rbVista != 0 { glDeleteRenderbuffers(1, &rbVista); rbVista = 0 }
    if rbProfVista != 0 { glDeleteRenderbuffers(1, &rbProfVista); rbProfVista = 0 }
    vistaAncho = 0; vistaAlto = 0
  }

  // ---------------------------------------------------------------- avatar

  func cargarAvatar(_ avatar: AvatarPreparadoNativo?, imagen: ImagenRGBA?) {
    cola.async { [self] in
      EAGLContext.setCurrent(ctx)
      borrarTexturasDeAvatar()
      t0Base = nil
      self.avatar = nil
      guard let avatar = avatar, let imagen = imagen, programa != 0 else { return }
      texAvatar = crearTextura(imagen)
      imgAncho = Float(imagen.ancho); imgAlto = Float(imagen.alto)
      if case .malla(let m) = avatar {
        texParpado = crearTextura(CapasSinIA.texturaSombraParpado(piel: m.piel, pestana: m.pestana))
      }
      self.avatar = avatar
    }
  }

  private func borrarTexturasDeAvatar() {
    if texAvatar != 0 { glDeleteTextures(1, &texAvatar); texAvatar = 0 }
    if texParpado != 0 { glDeleteTextures(1, &texParpado); texParpado = 0 }
  }

  // ---------------------------------------------------------------- fotograma

  func fotograma(_ pixelBuffer: CVPixelBuffer, pts: CMTime) {
    candado.lock(); let en = pausado; candado.unlock()
    if en { return }
    guard ocupado.wait(timeout: .now()) == .success else { return } // sigue con el anterior: se descarta este
    cola.async { [self] in
      defer { ocupado.signal() }
      pintarFotograma(pixelBuffer, pts)
    }
  }

  private func pintarFotograma(_ pb: CVPixelBuffer, _ pts: CMTime) {
    guard programa != 0, let cache = cacheTex else { return }
    EAGLContext.setCurrent(ctx)
    let W = CVPixelBufferGetWidth(pb), H = CVPixelBufferGetHeight(pb)
    guard W > 0, H > 0 else { return }

    // Instantánea del estado compartido
    candado.lock()
    let est = estado, mod = modo, inten = intensidad, esc = escala, fr = frontal
    let grab = salida, espejarGrab = espejarGrabacion
    candado.unlock()

    // Fondo: textura 2D BGRA del buffer de cámara.
    texFondoRef = nil
    CVOpenGLESTextureCacheFlush(cache, 0)
    var ref: CVOpenGLESTexture?
    let r = CVOpenGLESTextureCacheCreateTextureFromImage(kCFAllocatorDefault, cache, pb, nil, GLenum(GL_TEXTURE_2D),
                                                         GL_RGBA, GLsizei(W), GLsizei(H), GLenum(GL_BGRA),
                                                         GLenum(GL_UNSIGNED_BYTE), 0, &ref)
    guard r == kCVReturnSuccess, let tex = ref else { return }
    texFondoRef = tex
    let nombreFondo = CVOpenGLESTextureGetName(tex)
    glBindTexture(CVOpenGLESTextureGetTarget(tex), nombreFondo)
    parametrosDeTextura()

    let fw = Float(W), fh = Float(H)
    quadFondo = [0, 0, fw, 0, 0, fh, fw, fh]
    calcularGeometria(est, mod, inten, esc, W, H)

    // 1) vista previa (siempre en espejo con la frontal)
    if hayVista {
      glBindFramebuffer(GLenum(GL_FRAMEBUFFER), fboVista)
      let v = cubrir(W, H, Int(vistaAncho), Int(vistaAlto))
      dibujarEscena(W, H, espejo: fr, vx: v.x, vy: v.y, vw: v.w, vh: v.h, fondo: nombreFondo)
      glBindRenderbuffer(GLenum(GL_RENDERBUFFER), rbVista)
      _ = ctx.presentRenderbuffer(Int(GL_RENDERBUFFER))
    }

    // 2) grabación: la misma escena en un buffer del codificador
    if let g = grab, let rpb = g.crearBuffer() {
      var refG: CVOpenGLESTexture?
      let rw = CVPixelBufferGetWidth(rpb), rh = CVPixelBufferGetHeight(rpb)
      let rg = CVOpenGLESTextureCacheCreateTextureFromImage(kCFAllocatorDefault, cache, rpb, nil, GLenum(GL_TEXTURE_2D),
                                                            GL_RGBA, GLsizei(rw), GLsizei(rh), GLenum(GL_BGRA),
                                                            GLenum(GL_UNSIGNED_BYTE), 0, &refG)
      if rg == kCVReturnSuccess, let texG = refG {
        glBindTexture(CVOpenGLESTextureGetTarget(texG), CVOpenGLESTextureGetName(texG))
        parametrosDeTextura()
        glBindFramebuffer(GLenum(GL_FRAMEBUFFER), fboGrab)
        asegurarProfundidadDeGrabacion(rw, rh)
        glFramebufferTexture2D(GLenum(GL_FRAMEBUFFER), GLenum(GL_COLOR_ATTACHMENT0), GLenum(GL_TEXTURE_2D),
                               CVOpenGLESTextureGetName(texG), 0)
        if glCheckFramebufferStatus(GLenum(GL_FRAMEBUFFER)) == GLenum(GL_FRAMEBUFFER_COMPLETE) {
          let v = cubrir(W, H, rw, rh)
          dibujarEscena(W, H, espejo: fr && espejarGrab, vx: v.x, vy: v.y, vw: v.w, vh: v.h, fondo: nombreFondo,
                        grabando: true, modoActual: mod)
          glFlush() // VERIFICAR: glFlush basta antes de que el codificador lea el IOSurface (si no, glFinish)
          g.añadirVideo(rpb, pts: pts)
        }
        glFramebufferTexture2D(GLenum(GL_FRAMEBUFFER), GLenum(GL_COLOR_ATTACHMENT0), GLenum(GL_TEXTURE_2D), 0, 0)
      }
    }

    // fps del último segundo
    cuadros += 1
    let ahora = CACurrentMediaTime()
    if ahora - tFps >= 1 {
      candado.lock(); _fps = Float(Double(cuadros) / (ahora - tFps)); candado.unlock()
      cuadros = 0; tFps = ahora
    }
  }

  /// Rectángulo (viewport) que CUBRE la superficie vw×vh con el fotograma W×H (center-crop). Puede salirse de la superficie.
  private func cubrir(_ W: Int, _ H: Int, _ vw: Int, _ vh: Int) -> (x: GLint, y: GLint, w: GLsizei, h: GLsizei) {
    let s = max(Double(vw) / Double(W), Double(vh) / Double(H))
    let w = Int((Double(W) * s).rounded()), h = Int((Double(H) * s).rounded())
    return (GLint((vw - w) / 2), GLint((vh - h) / 2), GLsizei(w), GLsizei(h))
  }

  // ---------------------------------------------------------------- geometría (port de pintarAvatar / pintarSimple)

  private func calcularGeometria(_ est: EstadoDeCara?, _ mod: ModoAvatar, _ inten: Float, _ esc: Float, _ W: Int, _ H: Int) {
    dibujo = .nada
    guard let av = avatar, let e = est, let U = e.puntos, e.sinCara <= 8, mod != .off else { return }
    dibujoCara = (mod == .cara)

    switch av {
    case .malla(let m):
      guard let Nu = e.neutros, let NuZ = e.neutrosZ else { t0Base = nil; return } // calibrando: nada (y T0 se recalcula al terminar)
      if t0Base == nil || t0Generacion != e.generacion {
        t0Base = ajustar(m.vertices, Nu, Geo.rigidos)
        t0Generacion = e.generacion
      }
      var cx = 0.0, cy = 0.0
      for k in Geo.rigidos { cx += Double(Nu[2 * k]); cy += Double(Nu[2 * k + 1]) }
      let n = Double(Geo.rigidos.count)
      let T0 = t0Base!.escalarAlrededor(Double(esc), cx / n, cy / n)
      let cierreDer = Geo.cierreDeOjo(e.blendshapes["eyeBlinkRight"] ?? 0)
      let cierreIzq = Geo.cierreDeOjo(e.blendshapes["eyeBlinkLeft"] ?? 0)
      // v2: la pose 3D (radianes, ya suavizada) viene del seguimiento; sin giroAvatar (es solo de pruebas).
      deformador.deformar(m, U: U, Nu: Nu, NuZ: NuZ, T0: T0, cierreDer: cierreDer, cierreIzq: cierreIzq,
                          intensidad: inten, pose: PoseAV(guinada: e.poseGuinada, cabeceo: e.poseCabeceo))
      // La cavidad (deformador.boca), los dientes y la profundidad (Zn) los entrega el deformador tal cual.
      // 3) párpados cerrados: contorno + centro (media)
      for w in 0..<2 {
        parpadoAlfa[w] = deformador.parpadoAlfa[w]
        let pts = deformador.parpadoPts[w]
        let np = pts.count / 2
        var x = 0.0, y = 0.0
        for i in 0..<np {
          parpadoPos[w][2 * i] = pts[2 * i]; parpadoPos[w][2 * i + 1] = pts[2 * i + 1]
          x += Double(pts[2 * i]); y += Double(pts[2 * i + 1])
        }
        parpadoPos[w][2 * np] = Float(x / Double(np)); parpadoPos[w][2 * np + 1] = Float(y / Double(np))
      }
      dibujo = .malla

    case .simple(let s):
      calcularSimple(s, U, e, mod, esc)
      dibujo = .simple
    }
  }

  /// Modo simple: el avatar entero como recorte que sigue posición, escala, giro y apertura de boca (la parte de abajo baja como un títere).
  private func calcularSimple(_ a: AvatarSimple, _ U: [Float], _ e: EstadoDeCara, _ mod: ModoAvatar, _ esc: Float) {
    var cx = 0.0, cy = 0.0
    for k in Geo.ovalo { cx += Double(U[2 * k]); cy += Double(U[2 * k + 1]) }
    cx /= Double(Geo.ovalo.count); cy /= Double(Geo.ovalo.count)
    let anchoCara = hypot(Double(U[2 * 454] - U[2 * 234]), Double(U[2 * 454 + 1] - U[2 * 234 + 1]))
    let ang = atan2(Double(U[2 * 263 + 1] - U[2 * 33 + 1]), Double(U[2 * 263] - U[2 * 33]))
    let sx = 0.8 + 0.2 * cos(Double(e.guinada) * .pi / 180)
    let w = anchoCara * (mod == .cara ? 1.2 : 1.75) * Double(esc)
    let h = w * Double(a.alto) / Double(a.ancho)
    let m = Double(a.bocaY)
    let baja = Geo.remap(Double(e.blendshapes["jawOpen"] ?? 0), 0.04, 0.6) * h * 0.13
    let c = cos(ang), s = sin(ang)
    func tr(_ x: Double, _ y: Double) -> (Float, Float) {
      return (Float(cx + (x * sx) * c - y * s), Float(cy + (x * sx) * s + y * c))
    }
    func quad(_ out: inout [Float], _ x0: Double, _ y0: Double, _ x1: Double, _ y1: Double) {
      let a = tr(x0, y0), b = tr(x1, y0), cc = tr(x0, y1), d = tr(x1, y1)
      out = [a.0, a.1, b.0, b.1, cc.0, cc.1, d.0, d.1]
    }
    let yb = (m - 0.5) * h
    hayBocaSimple = baja > 1
    if hayBocaSimple { quad(&qBoca, -0.2 * w, yb - 0.012 * h, 0.2 * w, yb + baja + 0.012 * h) }
    quad(&qSup, -w / 2, -h / 2, w / 2, yb)
    quad(&qInf, -w / 2, yb + baja, w / 2, h / 2 + baja)
    let mf = Float(m)
    uvSup = [0, 0, 1, 0, 0, mf, 1, mf]
    uvInf = [0, mf, 1, mf, 0, 1, 1, 1]
  }

  // ---------------------------------------------------------------- dibujo

  /// PRIVACIDAD (auditoría correctiva, ronda 2; igual que MotorGL.soloNegroEnGrabacion en Android): sin avatar
  /// pintado, el fotograma GRABADO va en negro —nunca la cámara cruda—, salvo «Sin filtro» elegido a mano.
  static func soloNegroEnGrabacion(hayAvatarPintado: Bool, modo: ModoAvatar) -> Bool {
    return !hayAvatarPintado && modo != .off
  }

  private func dibujarEscena(_ W: Int, _ H: Int, espejo: Bool, vx: GLint, vy: GLint, vw: GLsizei, vh: GLsizei, fondo: GLuint,
                             grabando: Bool = false, modoActual: ModoAvatar = .avatar) {
    glViewport(vx, vy, vw, vh)
    glUseProgram(programa)
    glUniform1i(locTex, 0)
    glUniform2f(locRes, GLfloat(W), GLfloat(H))
    glUniform1f(locEspejo, espejo ? -1 : 1)
    glClearColor(0, 0, 0, 1)
    glClearDepthf(1)
    glDepthMask(GLboolean(GL_TRUE)) // el borrado de profundidad exige escritura activa
    glClear(GLbitfield(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT))
    tresD(false)
    glEnable(GLenum(GL_BLEND))
    glBlendFunc(GLenum(GL_ONE), GLenum(GL_ONE_MINUS_SRC_ALPHA))

    var hayAvatar = true
    if case .nada = dibujo { hayAvatar = false }
    if grabando && MotorGLES.soloNegroEnGrabacion(hayAvatarPintado: hayAvatar, modo: modoActual) { return }

    // fondo
    malla(tex: fondo, pos: quadFondo, uv: quadUv, alfa: nil, idx: quadIdx)

    switch dibujo {
    case .nada:
      break
    case .malla:
      guard case .malla(let m)? = avatar else { return }
      // Orden de pintado de la v2 (PLANO-V2 § 3), igual que pintarAvatar() de app.js:
      // 2) cavidad: abanico desde el centro (caso normal) + los triángulos del hueco (si el contorno se dobla al girar)
      malla(tex: texBoca, pos: deformador.boca, uv: uvBoca, alfa: nil, idx: idxBoca)
      malla(tex: texBoca, pos: deformador.cavidad, uv: uvCavidad, alfa: nil, idx: idxDientes)
      malla(tex: texBoca, pos: deformador.boca, uv: uvBoca, alfa: nil, idx: m.triBoca)
      // 3) dientes de la propia foto, cada mitad pegada a su labio (solo se ven por el hueco de la boca)
      malla(tex: texAvatar, pos: deformador.dientesSup, uv: m.uvDientesSup, alfa: nil, idx: idxDientes)
      malla(tex: texAvatar, pos: deformador.dientesInf, uv: m.uvDientesInf, alfa: nil, idx: idxDientes)
      // 4) y 5) el avatar deformado con profundidad, SIN descarte de caras traseras: PRIMERO la cara y DESPUÉS los
      // anillos (sus bordes transparentes no deben escribir profundidad antes que la cara); Zn decide qué tapa a qué.
      let tris = dibujoCara ? m.triCara : m.triCabeza
      let alfa = dibujoCara ? m.alfaCara : m.alfaCabeza
      let nC = m.nTriCara
      tresD(true)
      malla(tex: texAvatar, pos: deformador.P, uv: m.uv, alfa: alfa, idx: tris, prof: deformador.Zn,
            desde: 0, cuenta: nC)
      malla(tex: texAvatar, pos: deformador.P, uv: m.uv, alfa: alfa, idx: tris, prof: deformador.Zn,
            desde: nC, cuenta: tris.count - nC)
      // 6) se quita la profundidad
      tresD(false)
      // 7) párpados cerrados, encima: por cada ojo, la piel de la foto y luego la sombra del pliegue y las pestañas
      for w in 0..<2 where parpadoAlfa[w] >= 0.01 {
        malla(tex: texAvatar, pos: parpadoPos[w], uv: w == 0 ? m.uvParpadoDer : m.uvParpadoIzq, alfa: nil, idx: idxParpado,
              alfaGlobal: parpadoAlfa[w])
        malla(tex: texParpado, pos: parpadoPos[w], uv: uvParpado, alfa: nil, idx: idxParpado, alfaGlobal: parpadoAlfa[w])
      }
    case .simple:
      guard case .simple(let s)? = avatar else { return }
      if hayBocaSimple { malla(tex: texBoca, pos: qBoca, uv: quadUv, alfa: nil, idx: quadIdx) }
      malla(tex: texAvatar, pos: qSup, uv: uvSup, alfa: nil, idx: quadIdx, ovalo: s.recorteOvalo)
      malla(tex: texAvatar, pos: qInf, uv: uvInf, alfa: nil, idx: quadIdx, ovalo: s.recorteOvalo)
    }
  }

  /// Activa o no el modo 3D (tresD de render.js): test de profundidad LEQUAL con escritura. Nunca hay descarte de caras
  /// traseras (la app llama a tresD(true, false) y el descarte solo existe como opción de prueba en la PoC).
  private func tresD(_ on: Bool) {
    glDisable(GLenum(GL_CULL_FACE))
    if on {
      glEnable(GLenum(GL_DEPTH_TEST)); glDepthFunc(GLenum(GL_LEQUAL)); glDepthMask(GLboolean(GL_TRUE))
    } else {
      glDisable(GLenum(GL_DEPTH_TEST))
    }
  }

  /// Búfer de profundidad de 16 bits del framebuffer de grabación, del tamaño del buffer del codificador.
  /// Se crea una vez y se rehace solo si cambia el tamaño. Con fboGrab ya enlazado.
  private func asegurarProfundidadDeGrabacion(_ w: Int, _ h: Int) {
    if rbProfGrab != 0 && profGrabAncho == w && profGrabAlto == h { return }
    if rbProfGrab == 0 { glGenRenderbuffers(1, &rbProfGrab) }
    glBindRenderbuffer(GLenum(GL_RENDERBUFFER), rbProfGrab)
    glRenderbufferStorage(GLenum(GL_RENDERBUFFER), GLenum(GL_DEPTH_COMPONENT16), GLsizei(w), GLsizei(h))
    glFramebufferRenderbuffer(GLenum(GL_FRAMEBUFFER), GLenum(GL_DEPTH_ATTACHMENT), GLenum(GL_RENDERBUFFER), rbProfGrab)
    profGrabAncho = w; profGrabAlto = h
  }

  /// Pinta una malla: pos en px, uv 0..1, alfa por vértice (o nil = 1), profundidad por vértice (o nil = 0, atributo
  /// desactivado con valor constante). Igual que Pintor.malla de render.js. `desde`/`cuenta` = tramo de `idx` a pintar
  /// (en índices, no en bytes): equivale al `tris.subarray(...)` de la PoC.
  private func malla(tex: GLuint, pos: [Float], uv: [Float], alfa: [Float]?, idx: [UInt16],
                     alfaGlobal: Float = 1, ovalo: Bool = false, prof: [Float]? = nil,
                     desde: Int = 0, cuenta: Int? = nil) {
    let n = pos.count / 2
    glActiveTexture(GLenum(GL_TEXTURE0))
    glBindTexture(GLenum(GL_TEXTURE_2D), tex)

    glBindBuffer(GLenum(GL_ARRAY_BUFFER), vboPos)
    pos.withUnsafeBytes { glBufferData(GLenum(GL_ARRAY_BUFFER), $0.count, $0.baseAddress, GLenum(GL_DYNAMIC_DRAW)) }
    glEnableVertexAttribArray(0)
    glVertexAttribPointer(0, 2, GLenum(GL_FLOAT), GLboolean(GL_FALSE), 0, nil)

    glBindBuffer(GLenum(GL_ARRAY_BUFFER), vboUv)
    uv.withUnsafeBytes { glBufferData(GLenum(GL_ARRAY_BUFFER), $0.count, $0.baseAddress, GLenum(GL_DYNAMIC_DRAW)) }
    glEnableVertexAttribArray(1)
    glVertexAttribPointer(1, 2, GLenum(GL_FLOAT), GLboolean(GL_FALSE), 0, nil)

    glBindBuffer(GLenum(GL_ARRAY_BUFFER), vboAlfa)
    if let a = alfa {
      a.withUnsafeBytes { glBufferData(GLenum(GL_ARRAY_BUFFER), $0.count, $0.baseAddress, GLenum(GL_DYNAMIC_DRAW)) }
    } else {
      unos.withUnsafeBytes { glBufferData(GLenum(GL_ARRAY_BUFFER), min(n, 4096) * 4, $0.baseAddress, GLenum(GL_DYNAMIC_DRAW)) }
    }
    glEnableVertexAttribArray(2)
    glVertexAttribPointer(2, 1, GLenum(GL_FLOAT), GLboolean(GL_FALSE), 0, nil)

    if let p = prof {
      glBindBuffer(GLenum(GL_ARRAY_BUFFER), vboProf)
      p.withUnsafeBytes { glBufferData(GLenum(GL_ARRAY_BUFFER), $0.count, $0.baseAddress, GLenum(GL_DYNAMIC_DRAW)) }
      glEnableVertexAttribArray(3)
      glVertexAttribPointer(3, 1, GLenum(GL_FLOAT), GLboolean(GL_FALSE), 0, nil)
    } else {
      glDisableVertexAttribArray(3)
      glVertexAttrib1f(3, 0)
    }

    glBindBuffer(GLenum(GL_ELEMENT_ARRAY_BUFFER), vboIdx)
    idx.withUnsafeBytes { glBufferData(GLenum(GL_ELEMENT_ARRAY_BUFFER), $0.count, $0.baseAddress, GLenum(GL_DYNAMIC_DRAW)) }

    glUniform1f(locAlfa, alfaGlobal)
    glUniform1f(locOvalo, ovalo ? 1 : 0)
    glUniform2f(locTexPx, imgAncho, imgAlto)
    let n2 = cuenta ?? (idx.count - desde)
    guard n2 > 0 else { return }
    // Con un búfer de índices enlazado, el último argumento es un desplazamiento en BYTES (2 por UInt16).
    glDrawElements(GLenum(GL_TRIANGLES), GLsizei(n2), GLenum(GL_UNSIGNED_SHORT), UnsafeRawPointer(bitPattern: desde * 2))
  }

  // ---------------------------------------------------------------- utilidades GL

  private func compilar(_ tipo: GLenum, _ fuente: String) -> GLuint? {
    let s = glCreateShader(tipo)
    fuente.withCString { c in
      var p: UnsafePointer<GLchar>? = c
      glShaderSource(s, 1, &p, nil)
    }
    glCompileShader(s)
    var ok: GLint = 0
    glGetShaderiv(s, GLenum(GL_COMPILE_STATUS), &ok)
    if ok == 0 { glDeleteShader(s); return nil }
    return s
  }

  private func parametrosDeTextura() {
    glTexParameteri(GLenum(GL_TEXTURE_2D), GLenum(GL_TEXTURE_WRAP_S), GL_CLAMP_TO_EDGE)
    glTexParameteri(GLenum(GL_TEXTURE_2D), GLenum(GL_TEXTURE_WRAP_T), GL_CLAMP_TO_EDGE)
    glTexParameteri(GLenum(GL_TEXTURE_2D), GLenum(GL_TEXTURE_MIN_FILTER), GL_LINEAR)
    glTexParameteri(GLenum(GL_TEXTURE_2D), GLenum(GL_TEXTURE_MAG_FILTER), GL_LINEAR)
  }

  /// Textura RGBA con alfa premultiplicado (fila 0 = arriba = v 0).
  private func crearTextura(_ img: ImagenRGBA) -> GLuint {
    var t: GLuint = 0
    glGenTextures(1, &t)
    glBindTexture(GLenum(GL_TEXTURE_2D), t)
    parametrosDeTextura()
    glPixelStorei(GLenum(GL_UNPACK_ALIGNMENT), 1)
    img.datos.withUnsafeBytes {
      glTexImage2D(GLenum(GL_TEXTURE_2D), 0, GL_RGBA, GLsizei(img.ancho), GLsizei(img.alto), 0,
                   GLenum(GL_RGBA), GLenum(GL_UNSIGNED_BYTE), $0.baseAddress)
    }
    return t
  }
}

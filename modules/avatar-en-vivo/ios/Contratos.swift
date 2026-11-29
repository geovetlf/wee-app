// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Avatar en vivo — CONTRATOS entre las piezas iOS (PLANO.md § 6). Espejo de android/.../Contratos.kt:
// mismas piezas, mismos tipos, mismos códigos de error.
//
// Convención de coordenadas (la misma que la PoC web y Android):
//  - «Fotograma derecho» = el fotograma de la cámara ya rotado para verse de pie (retrato), SIN espejo.
//    En iOS lo entrega así la propia AVCaptureConnection (videoRotationAngle 90 / videoOrientation .portrait).
//  - Los puntos de la cara van en PÍXELES de ese fotograma derecho (origen arriba-izquierda).
//  - La salida (vista previa y vídeo) tiene la proporción del fotograma derecho (9:16).
//  - El espejo de la cámara frontal se aplica SOLO al pintar (uniform u_espejo = -1).

import Foundation
import AVFoundation
import CoreMedia
import CoreVideo
import QuartzCore

// ---------------------------------------------------------------- comunes

enum ModoAvatar: String {
  case avatar, cara, off
  /// El valor por defecto es `.avatar`, como en Android.
  static func deJs(_ s: String?) -> ModoAvatar { s.flatMap { ModoAvatar(rawValue: $0) } ?? .avatar }
}

/// Mismos códigos que CodigoDeError en AvatarEnVivo.types.ts.
enum CodigoError: String {
  case sinPermisoCamara = "sin-permiso-camara"
  case sinPermisoMicrofono = "sin-permiso-microfono"
  case camaraOcupada = "camara-ocupada"
  case detectorNoDisponible = "detector-no-disponible"
  case avatarInvalido = "avatar-invalido"
  case grabacionFallida = "grabacion-fallida"
  case yaGrabando = "ya-grabando"
  case noGrabando = "no-grabando"
  case noSoportado = "no-soportado"

  var js: String { rawValue }
}

/// El `detalle` es técnico, en inglés, y NUNCA lleva puntos de la cara.
struct ErrorAvatar: Error {
  let codigo: CodigoError
  let detalle: String?
  init(_ codigo: CodigoError, _ detalle: String? = nil) {
    self.codigo = codigo
    self.detalle = detalle
  }
}

/// Tamaño de salida de la vista previa y del vídeo de un Weël: vertical 9:16.
let ANCHO_SALIDA = 720
let ALTO_SALIDA = 1280
let FPS_SALIDA = 30
let MAX_SEGUNDOS_WEEL = 30

// ---------------------------------------------------------------- Cámara (AVFoundation)

/// Cámara: AVCaptureSession con salida de vídeo BGRA 1280×720 (entregada ya en vertical) y, si hay permiso, audio.
protocol CamaraDeAvatar: AnyObject {
  /// `alVideo` y `alAudio` se llaman en las colas de la cámara (no en main). Los buffers son del sistema: no retenerlos más de lo necesario.
  func iniciar(frontal: Bool,
               alVideo: @escaping (CMSampleBuffer) -> Void,
               alAudio: @escaping (CMSampleBuffer) -> Void,
               alFallar: @escaping (ErrorAvatar) -> Void)
  /// Cambia de cámara sin cerrar la sesión.
  func cambiar(frontal: Bool)
  func parar()
  /// true si la sesión lleva micrófono (había permiso al arrancar).
  var tieneAudio: Bool { get }
}

// ---------------------------------------------------------------- Detección (MediaPipe)

/// Un resultado del Face Landmarker en LIVE_STREAM, ya en el fotograma derecho.
final class ResultadoDeCara {
  /// Marca de tiempo del fotograma (ms, reloj del host).
  let tiempoMs: Int
  /// Tamaño del fotograma derecho (p. ej. 720×1280).
  let ancho: Int
  let alto: Int
  /// 468 puntos × 2 en px del fotograma derecho, sin espejo. nil = sin cara en este fotograma.
  let puntos: [Float]?
  /// categoryName de MediaPipe (eyeBlinkLeft, eyeBlinkRight, jawOpen, …) → puntuación 0..1, SIN suavizar.
  let blendshapes: [String: Float]
  /// Grados, con las MISMAS fórmulas que app.js sobre facialTransformationMatrixes (PLANO § 5.2).
  let guinada: Float
  let cabeceo: Float
  let alabeo: Float
  /// v2: 468 floats, `z × ancho` del fotograma derecho en px (z de MediaPipe; negativo = hacia la cámara). nil = sin cara.
  let profundidad: [Float]?
  /// false si MediaPipe no devolvió matriz en este fotograma: el seguimiento conserva la pose anterior (como app.js).
  /// (Campo extra respecto a Contratos.kt: allí la pose llega siempre; aquí se evita pisarla con ceros.)
  let tienePose: Bool
  let msDeteccion: Float

  init(tiempoMs: Int, ancho: Int, alto: Int, puntos: [Float]?, profundidad: [Float]?, blendshapes: [String: Float],
       guinada: Float, cabeceo: Float, alabeo: Float, tienePose: Bool, msDeteccion: Float) {
    self.tiempoMs = tiempoMs; self.ancho = ancho; self.alto = alto; self.puntos = puntos; self.profundidad = profundidad
    self.blendshapes = blendshapes; self.guinada = guinada; self.cabeceo = cabeceo; self.alabeo = alabeo
    self.tienePose = tienePose; self.msDeteccion = msDeteccion
  }
}

/// Estado del seguimiento que consume el motor. Inmutable: Seguimiento publica uno nuevo por resultado.
final class EstadoDeCara {
  let ancho: Int
  let alto: Int
  /// Puntos suavizados (U de la PoC), 2×468 px. nil si nunca hubo cara.
  let puntos: [Float]?
  /// Postura neutra (Nu), media de los primeros 15 fotogramas con cara. nil mientras calibra.
  let neutros: [Float]?
  /// v2: z (px) de la postura neutra (NuZ), media de la z cruda de los mismos 15 fotogramas. nil mientras calibra.
  let neutrosZ: [Float]?
  /// Blendshapes suavizados: s = s·0,4 + nuevo·0,6.
  let blendshapes: [String: Float]
  /// Grados, de la matriz de MediaPipe: solo lo usa el modo simple.
  let guinada: Float
  /// v2: pose 3D respecto a la neutra (estimarPose, ya suavizada 0,4 / 0,6), en RADIANES y en Double (como la PoC).
  let poseGuinada: Double
  let poseCabeceo: Double
  /// Fotogramas seguidos sin cara (la PoC deja de pintar el avatar cuando > 8).
  let sinCara: Int
  /// Sube cada vez que se recalibra o cambia la cámara: el motor recalcula T0 cuando cambia.
  let generacion: Int

  init(ancho: Int, alto: Int, puntos: [Float]?, neutros: [Float]?, neutrosZ: [Float]?, blendshapes: [String: Float],
       guinada: Float, poseGuinada: Double, poseCabeceo: Double, sinCara: Int, generacion: Int) {
    self.ancho = ancho; self.alto = alto; self.puntos = puntos; self.neutros = neutros; self.neutrosZ = neutrosZ
    self.blendshapes = blendshapes; self.guinada = guinada; self.poseGuinada = poseGuinada; self.poseCabeceo = poseCabeceo
    self.sinCara = sinCara; self.generacion = generacion
  }
}

/// Port EXACTO de detectar() de app.js (suavizado adaptativo + calibración). Swift puro.
protocol SeguimientoDeCara: AnyObject {
  /// suavizado de la PoC (0..0,9, por defecto 0,45): alfa = min(1, (1 − suavizado) + mov·12).
  var suavizado: Float { get set }
  func procesar(_ r: ResultadoDeCara) -> EstadoDeCara
  func recalibrar()
  var ultimo: EstadoDeCara? { get }
}

/// Detector en vivo. La detección de la IMAGEN del avatar es `DeteccionDeImagen` (misma pieza, otro archivo de uso).
protocol DetectorDeCara: AnyObject {
  /// "GPU" o "CPU" (el que de verdad se creó; GPU primero y CPU si falla).
  var delegado: String { get }
  /// Se llama en el hilo de resultados de MediaPipe.
  var alResultado: ((ResultadoDeCara) -> Void)? { get set }
  /// Se llama en la cola de la cámara con cada fotograma (BGRA, ya vertical).
  func analizar(_ sampleBuffer: CMSampleBuffer)
  func cerrar()
}

// ---------------------------------------------------------------- Avatar preparado y capas

/// Imagen decodificada: RGBA 8 bits, ALFA PREMULTIPLICADO, fila 0 = arriba.
struct ImagenRGBA {
  let ancho: Int
  let alto: Int
  var datos: [UInt8]
}

/// El formato «avatar preparado» leído del JSON (ver AvatarPreparado en TS).
struct AvatarMalla {
  let ancho: Int
  let alto: Int
  let vertices: [Float]
  let uv: [Float]
  let triCara: [UInt16]
  let triCabeza: [UInt16]
  let alfaCara: [Float]
  let alfaCabeza: [Float]
  let cDer: Int
  let cIzq: Int
  let piel: [Int]
  let pestana: [Int]
  // ---- v2 (PLANO-V2 § 2) ----
  /// z de cada vértice en px (V números).
  let z: [Float]
  /// Radio medio del óvalo en px.
  let radio: Double
  /// Los primeros nTriCara índices de triCara/triCabeza son la CARA; el resto, las tiras de anillos.
  let nTriCara: Int
  /// Triángulos del hueco de la boca, con índices LOCALES a BOCA_INT (0..19).
  let triBoca: [UInt16]
  /// 34 números cada uno: 16 del contorno + centro.
  let uvParpadoDer: [Float]
  let uvParpadoIzq: [Float]
  /// 44 números cada uno: 2 filas × 11.
  let uvDientesSup: [Float]
  let uvDientesInf: [Float]
}

struct AvatarSimple {
  let ancho: Int
  let alto: Int
  let bocaY: Float
  let recorteOvalo: Bool
}

enum AvatarPreparadoNativo {
  case malla(AvatarMalla)
  case simple(AvatarSimple)
}

// ---------------------------------------------------------------- Render (OpenGL ES 2)

/// El MOTOR: cola GL propia, EAGLContext ES2, fondo BGRA por CVOpenGLESTextureCache, malla del avatar y capas.
/// Pinta cada fotograma de cámara en la vista previa (CAEAGLLayer) y, si hay grabación, en un CVPixelBuffer del codificador.
protocol MotorDeAvatar: AnyObject {
  /// Capa de la vista (nil la suelta). El tamaño se toma de la capa (bounds × contentsScale).
  func fijarVistaPrevia(_ capa: CAEAGLLayer?)
  /// El avatar preparado (ya validado) y su imagen decodificada. nil = sin avatar.
  func cargarAvatar(_ avatar: AvatarPreparadoNativo?, imagen: ImagenRGBA?)
  func fijarModo(_ modo: ModoAvatar)
  func fijarAjustes(intensidad: Float, escala: Float)
  func fijarFrontal(_ frontal: Bool)
  func actualizarCara(_ estado: EstadoDeCara)
  /// Mientras `grabador` no sea nil, el motor pinta cada fotograma también en un buffer suyo (ANCHO_SALIDA×ALTO_SALIDA)
  /// y se lo entrega con el pts del fotograma de cámara (reloj del host).
  func fijarSalidaDeGrabacion(_ grabador: GrabadorDeVideo?, espejar: Bool)
  /// Fotograma de cámara (BGRA vertical). Si el motor sigue ocupado con el anterior, lo descarta.
  func fotograma(_ pixelBuffer: CVPixelBuffer, pts: CMTime)
  var fps: Float { get }
  func liberar()
}

// ---------------------------------------------------------------- Grabación (AVAssetWriter)

struct ResultadoDeGrabacionNativo {
  let ruta: String
  let duracionMs: Int64
  let ancho: Int
  let alto: Int
  let conAudio: Bool
  let porTope: Bool
}

/// H.264 (High, 6 Mbit/s, 30 fps, I cada 1 s) + AAC-LC 48 kHz mono 128 kbit/s → MP4 (moov al final, con duración).
/// El audio y el vídeo comparten el reloj del host (CMClockGetHostTimeClock) porque salen de la MISMA AVCaptureSession;
/// el primer pts de vídeo es el cero del archivo. Si `conAudio` es false (sin permiso) graba solo vídeo.
protocol GrabadorDeVideo: AnyObject {
  func preparar(archivo: URL, ancho: Int, alto: Int, maxSegundos: Int, conAudio: Bool) throws
  func iniciar()
  /// Buffer BGRA del tamaño de salida, compatible con OpenGL ES, del pool del codificador. nil si no hay.
  func crearBuffer() -> CVPixelBuffer?
  /// El motor entrega el fotograma ya pintado. Se escribe en la cola del grabador (no bloquea).
  func añadirVideo(_ buffer: CVPixelBuffer, pts: CMTime)
  func añadirAudio(_ sampleBuffer: CMSampleBuffer)
  /// Se llama UNA vez cuando el archivo está cerrado (por parar() o por llegar al tope). Cualquier hilo.
  var alTerminar: ((Result<ResultadoDeGrabacionNativo, ErrorAvatar>) -> Void)? { get set }
  func parar()
  /// Segundos grabados hasta ahora.
  var segundos: Float { get }
}

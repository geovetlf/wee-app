package expo.modules.avatarenvivo

/*
 * Avatar en vivo — CONTRATOS entre las piezas Android (PLANO.md § 5). Este archivo es del coordinador:
 * las piezas IMPLEMENTAN estas firmas y no las cambian sin avisar (si una firma no basta, se añade, no se rompe).
 *
 * Convención de coordenadas (la misma que la PoC web):
 *  - «Fotograma derecho» = el fotograma de la cámara ya rotado para verse de pie (retrato), SIN espejo.
 *  - Los puntos de la cara van en PÍXELES de ese fotograma derecho (origen arriba-izquierda).
 *  - La salida (vista previa y vídeo) tiene el MISMO tamaño y proporción que el fotograma derecho (9:16).
 *  - El espejo de la cámara frontal se aplica SOLO al pintar (uniform u_espejo = -1).
 */

import android.graphics.Bitmap
import android.view.Surface
import androidx.camera.core.ImageProxy

// ---------------------------------------------------------------- comunes

/** Decisión del dueño (2026-12-14): Avatar (toda la persona) o Sin filtro. «Solo cara» se retiró. */
enum class ModoAvatar(val js: String) {
  AVATAR("avatar"), OFF("off");
  /** "cara" (modo retirado el 2026-12-14) y cualquier valor desconocido = AVATAR: nunca un modo sin interfaz. */
  companion object { fun deJs(s: String?) = if (s == "off") OFF else AVATAR }
}

/** Mismos códigos que CodigoDeError en AvatarEnVivo.types.ts. */
enum class CodigoError(val js: String) {
  SIN_PERMISO_CAMARA("sin-permiso-camara"),
  SIN_PERMISO_MICROFONO("sin-permiso-microfono"),
  CAMARA_OCUPADA("camara-ocupada"),
  DETECTOR_NO_DISPONIBLE("detector-no-disponible"),
  AVATAR_INVALIDO("avatar-invalido"),
  GRABACION_FALLIDA("grabacion-fallida"),
  YA_GRABANDO("ya-grabando"),
  NO_GRABANDO("no-grabando"),
  NO_SOPORTADO("no-soportado"),
}

class ErrorAvatar(val codigo: CodigoError, detalle: String? = null, causa: Throwable? = null) :
  Exception(detalle ?: codigo.js, causa)

/** Tamaño de salida de la vista previa y del vídeo de un Weël: vertical 9:16. */
const val ANCHO_SALIDA = 720
const val ALTO_SALIDA = 1280
const val FPS_SALIDA = 30
const val MAX_SEGUNDOS_WEEL = 30

// ---------------------------------------------------------------- Pieza 1 · Cámara (CameraX)

/**
 * Lo implementa el MOTOR (pieza 3). La cámara le pide una superficie para la vista previa de CameraX.
 * El motor crea, en su hilo GL, una textura OES + SurfaceTexture con `setDefaultBufferSize(anchoBuffer, altoBuffer)`
 * y entrega la Surface por `listo` (puede llamarse desde otro hilo). `anchoBuffer × altoBuffer` es el tamaño del
 * buffer del SENSOR (normalmente apaisado: p. ej. 1280×720).
 */
interface DestinoDeVistaPrevia {
  fun pedirSuperficie(anchoBuffer: Int, altoBuffer: Int, listo: (Surface) -> Unit)
  /**
   * Rotación horaria (0/90/180/270) que hay que aplicar al buffer para verlo derecho, y si viene de la frontal.
   * Sale de SurfaceRequest.TransformationInfo.rotationDegrees. Puede cambiar en caliente (girar el teléfono).
   */
  fun fijarOrientacion(rotacionGrados: Int, frontal: Boolean)
  /** Recorte del ViewPort dentro del buffer (TransformationInfo.cropRect, px del buffer). Revisión experta P0-2. */
  fun fijarRecorte(izquierda: Int, arriba: Int, derecha: Int, abajo: Int) {}
  /**
   * CameraX ya no usa ESTA superficie (al parar o cambiar de cámara): el motor suelta exactamente esa.
   * Al cambiar de cámara el aviso de la vieja puede llegar DESPUÉS de haber creado la nueva: nunca se suelta
   * la actual por un aviso de otra (eso dejaba la cámara nueva con «Surface was abandoned»).
   */
  fun superficieLiberada(superficie: Surface)
}

/** Lo implementa el DETECTOR (pieza 2). Debe cerrar `imagen` (imagen.close()) SIEMPRE, también si falla. */
fun interface AnalizadorDeFotogramas {
  fun analizar(imagen: ImageProxy)
}

/**
 * Pieza 1. CameraX con dos casos de uso: Preview → DestinoDeVistaPrevia y ImageAnalysis → AnalizadorDeFotogramas
 * (STRATEGY_KEEP_ONLY_LATEST, RGBA_8888). Los DOS con ResolutionSelector 16:9 y objetivo 1280×720, para que el
 * recorte del sensor sea el mismo y los puntos del análisis caigan encima de la vista previa.
 * Usa su PROPIO LifecycleOwner (LifecycleRegistry) para abrir/cerrar la cámara cuando lo pide la vista, no el de la Activity.
 */
interface CamaraDeAvatar {
  fun iniciar(frontal: Boolean, destino: DestinoDeVistaPrevia, analizador: AnalizadorDeFotogramas, alFallar: (ErrorAvatar) -> Unit)
  /** Cambia de cámara sin soltar el motor. */
  fun cambiar(frontal: Boolean)
  fun parar()
}

// ---------------------------------------------------------------- Pieza 2 · Detección (MediaPipe)

/** Un resultado del Face Landmarker en LIVE_STREAM, ya en el fotograma derecho. */
class ResultadoDeCara(
  /** Marca de tiempo del fotograma (ImageProxy.imageInfo.timestamp, ns). */
  val tiempoNs: Long,
  /** Tamaño del fotograma derecho (p. ej. 720×1280). */
  val ancho: Int,
  val alto: Int,
  /** 468 puntos × 2 en px del fotograma derecho, sin espejo. null = sin cara en este fotograma. */
  val puntos: FloatArray?,
  /** categoryName de MediaPipe (eyeBlinkLeft, eyeBlinkRight, jawOpen, …) → puntuación 0..1, SIN suavizar. */
  val blendshapes: Map<String, Float>,
  /** Grados, con las MISMAS fórmulas que app.js sobre facialTransformationMatrixes (ver PLANO.md § 5.2). */
  val guinada: Float,
  val cabeceo: Float,
  val alabeo: Float,
  val msDeteccion: Float,
  /** v2: z de MediaPipe de los 468 puntos, en px (z × ancho del fotograma derecho). null = no disponible. */
  val profundidad: FloatArray? = null,
  /** Color medio de la piel de la cara en este fotograma (r, g, b en 0..1; Composicion.colorMedio). null = sin dato. */
  val colorCara: FloatArray? = null,
)

/**
 * Estado del seguimiento que consume el motor: puntos suavizados, postura neutra calibrada y gestos suavizados.
 * Inmutable: Seguimiento publica uno nuevo por resultado (el motor coge el último, sin bloquear).
 */
class EstadoDeCara(
  val ancho: Int,
  val alto: Int,
  /** Puntos suavizados (U de la PoC), 2×468 px. null si nunca hubo cara. */
  val puntos: FloatArray?,
  /** Postura neutra (Nu), media de los primeros 15 fotogramas con cara. null mientras calibra. */
  val neutros: FloatArray?,
  /** Blendshapes suavizados: s = s·0,4 + nuevo·0,6. */
  val blendshapes: Map<String, Float>,
  val guinada: Float,
  /** Fotogramas seguidos sin cara (la PoC deja de pintar el avatar cuando > 8). */
  val sinCara: Int,
  /** Sube cada vez que se recalibra o cambia la cámara: el motor recalcula T0 cuando cambia. */
  val generacion: Int,
  /** v2: z (px) de la postura neutra (NuZ): media de la z cruda de los 15 fotogramas de calibración. */
  val neutrosZ: FloatArray? = null,
  /** v2: guiñada de la persona respecto a su neutra (estimarPose, suavizada 0,4/0,6), en RADIANES. */
  val poseGuinada: Float = 0f,
  /** v2: cabeceo de la persona respecto a su neutra, en RADIANES. */
  val poseCabeceo: Float = 0f,
  /** Color medio de la piel de la persona, suavizado (r, g, b en 0..1), para igualar la luz del avatar. */
  val colorCara: FloatArray? = null,
  /** Marca de tiempo (ns, la de ImageProxy) del fotograma del que salen los puntos: el motor pinta la cámara de ESE
   *  fotograma (revisión experta R8). 0 = desconocida. */
  val tiempoNs: Long = 0L,
)

/** Pieza 2. Port EXACTO de detectar() de app.js (suavizado adaptativo + calibración). Kotlin puro, sin Android. */
interface SeguimientoDeCara {
  /** suavizado de la PoC (0..0,9, por defecto 0,45): alfa = min(1, (1 − suavizado) + mov·12). */
  var suavizado: Float
  fun procesar(r: ResultadoDeCara): EstadoDeCara
  fun recalibrar()
  val ultimo: EstadoDeCara?
}

/** Pieza 2. Detector en vivo + detección de la imagen del avatar. */
interface DetectorDeCara : AnalizadorDeFotogramas {
  /** "GPU" o "CPU" (el que de verdad se creó; GPU primero y CPU si falla). */
  val delegado: String
  /** Se llama en el hilo de resultados de MediaPipe. */
  var alResultado: ((ResultadoDeCara) -> Unit)?
  /** Segmentación de la persona del mismo fotograma (si el segmentador está disponible). Hilo de análisis. */
  var alSegmentar: ((SegmentacionDePersona) -> Unit)?
    get() = null
    set(_) {}
  /** Pose del cuerpo (33 puntos), solo si se pidió (hay capa de cuerpo). Hilo de análisis. */
  var alPose: ((PoseDeCuerpo) -> Unit)?
    get() = null
    set(_) {}
  fun cerrar()
}

// ---------------------------------------------------------------- Pieza 2b · Persona entera (2026-12-14)

/**
 * Segmentación multiclase de la persona (selfie_multiclass_256x256, Apache 2.0) de un fotograma, en el fotograma
 * derecho REDUCIDO a ancho × alto (misma proporción), sin espejo. Categorías: MascaraDeCabeza.FONDO…OTROS.
 * Decisión del dueño (2026-12-14): en Avatar se sustituye a TODA la persona; hoy la cabeza (MascaraDeCabeza) y, más
 * adelante, el cuerpo con la capa de cuerpo del paquete de avatar ([CapaDeCuerpo]).
 */
/** Ancho de la segmentación en vivo (el modelo trabaja a 256×256; 144×256 conserva el 9:16). */
const val ANCHO_SEGMENTACION = 144

class SegmentacionDePersona(
  val tiempoNs: Long, val ancho: Int, val alto: Int, val categorias: ByteArray,
  /** La cámara se movió desde la segmentación anterior (el fondo seguro cambió): la placa del fondo ya no vale. */
  val fondoMovido: Boolean = false,
  /** Giro (grados horarios) con que el ANÁLISIS puso derecho este fotograma: la única fuente de verdad del giro. */
  val rotacion: Int = -1,
  /** Miniatura de luminancia MINI_W × MINI_H del fotograma derecho entero (autocomprobación de la orientación). */
  val mini: FloatArray? = null,
)

/** Pose Landmarker (33 puntos de BlazePose, Apache 2.0) en px del fotograma derecho, sin espejo. */
class PoseDeCuerpo(
  val tiempoNs: Long, val ancho: Int, val alto: Int,
  /** 33 × 2 px. */
  val puntos: FloatArray,
  /** 33 valores 0..1. */
  val visibilidad: FloatArray,
)

/**
 * PUNTO DE EXTENSIÓN del cuerpo (aún sin implementar: lo diseña la fase de ficha del avatar). El «paquete de avatar»
 * aportará una capa de cuerpo que el motor pinta en el hilo GL ENTRE el fondo (con la persona real borrada por la
 * segmentación) y la cabeza del avatar. Recibe la pose del cuerpo y la segmentación del mismo instante.
 */
interface CapaDeCuerpo {
  /** Hilo GL, contexto actual, viewport ya puesto en el cuadro lógico ancho × alto. */
  fun pintar(ancho: Int, alto: Int, espejo: Boolean, pose: PoseDeCuerpo?, segmentacion: SegmentacionDePersona?)
  /** Hilo GL: liberar texturas y programas. */
  fun liberar()
}

/** Pieza 2. Lo que devuelve la detección sobre la imagen del avatar (ver DeteccionDeAvatar en TS). */
class DeteccionNativa(
  val ancho: Int,
  val alto: Int,
  /** 936 números en px, o null si no hay cara. */
  val puntos: FloatArray?,
  val piel: IntArray?,
  val pestana: IntArray?,
  val transparente: Boolean,
  /** v2: z de MediaPipe de los 468 puntos, en px (z × ancho de la imagen reducida). null si no hay cara. */
  val profundidad: FloatArray? = null,
)

// ---------------------------------------------------------------- Pieza 3 · Render (OpenGL ES)

/**
 * Pieza 3. El MOTOR: hilo GL propio (HandlerThread «avatar-gl»), contexto EGL con EGL_RECORDABLE_ANDROID,
 * textura OES de la cámara, malla del avatar y capas. Pinta cada fotograma de cámara (onFrameAvailable) en la
 * superficie de vista previa y, si hay grabación, en la superficie del codificador con su marca de tiempo.
 */
interface MotorDeAvatar : DestinoDeVistaPrevia {
  /** Superficie de la vista (TextureView). null la suelta. Tamaño en px de la vista. */
  fun fijarVistaPrevia(superficie: Surface?, ancho: Int, alto: Int)
  /** El avatar preparado (ya validado) y su imagen decodificada (ARGB_8888, premultiplicada). null = sin avatar. */
  fun cargarAvatar(avatar: AvatarPreparadoNativo?, imagen: Bitmap?)
  fun fijarModo(modo: ModoAvatar)
  fun fijarAjustes(intensidad: Float, escala: Float)
  /** Último estado del seguimiento (cualquier hilo; el motor guarda una referencia atómica). */
  fun actualizarCara(estado: EstadoDeCara)
  /** Última segmentación de la persona (cualquier hilo). */
  fun actualizarSegmentacion(s: SegmentacionDePersona) {}
  /** Última pose del cuerpo (cualquier hilo). */
  fun actualizarPose(p: PoseDeCuerpo) {}
  /** Capa de cuerpo del paquete de avatar (null = ninguna, hoy siempre). */
  fun fijarCapaDeCuerpo(capa: CapaDeCuerpo?) {}
  /** Segmenta la FOTO del avatar (hilo de preparación de la textura). null = sin segmentador: recorte por color. */
  fun fijarSegmentadorDeFoto(segmentar: ((Bitmap) -> ByteArray?)?) {}
  /** HUD de depuración en la vista previa (nunca en la grabación): puntos de la cara y contorno de la máscara. */
  fun fijarDepuracion(activa: Boolean) {}
  /** ¿La orientación del fondo está verificada? Mientras no, la grabación va en negro. */
  val orientacionLista: Boolean get() = true
  /** Aviso (en el hilo GL) cuando la orientación pasa a verificada o deja de estarlo. */
  fun fijarAlVerificarOrientacion(f: ((Boolean) -> Unit)?) {}
  /**
   * Superficie de entrada del codificador (pieza 4). Mientras no sea null, el motor pinta cada fotograma también
   * ahí, a ANCHO_SALIDA×ALTO_SALIDA, con eglPresentationTimeANDROID(pts) donde pts está en el reloj de
   * System.nanoTime() (el mismo que usa el audio). Tras pintar llama a `alPintar(pts)`.
   */
  fun fijarSalidaDeGrabacion(superficie: Surface?, espejar: Boolean, alPintar: ((ptsNs: Long) -> Unit)?)
  /** fps de pintado del último segundo. */
  val fps: Float
  fun liberar()
}

/** Pieza 3. El formato «avatar preparado» leído del JSON (ver AvatarPreparado en TS). */
sealed class AvatarPreparadoNativo {
  abstract val ancho: Int
  abstract val alto: Int
  class Malla(
    override val ancho: Int, override val alto: Int,
    val vertices: FloatArray, val uv: FloatArray,
    val triCara: ShortArray, val triCabeza: ShortArray,
    val alfaCara: FloatArray, val alfaCabeza: FloatArray,
    val cDer: Int, val cIzq: Int,
    val piel: IntArray, val pestana: IntArray,
    /** v2: z de cada vértice (px). */
    val z: FloatArray,
    /** v2: radio medio del óvalo (px). */
    val radio: Float,
    /** v2: los primeros nTriCara índices de triCara/triCabeza son la CARA; el resto, las tiras de anillos. */
    val nTriCara: Int,
    /** v2: triángulos del hueco de la boca, índices locales 0..19 a BOCA_INT. */
    val triBoca: ShortArray,
    /** v2: uv del párpado de la foto (16 del contorno + centro = 34 números). */
    val uvParpadoDer: FloatArray, val uvParpadoIzq: FloatArray,
    /** v2: uv de las bandas de dientes de la foto (2 filas × 11 = 44 números). */
    val uvDientesSup: FloatArray, val uvDientesInf: FloatArray,
  ) : AvatarPreparadoNativo()
  class Simple(override val ancho: Int, override val alto: Int, val bocaY: Float, val recorteOvalo: Boolean) : AvatarPreparadoNativo()
}

// ---------------------------------------------------------------- Pieza 4 · Grabación (MediaCodec + MediaMuxer)

class ResultadoDeGrabacionNativo(
  val ruta: String,
  val duracionMs: Long,
  val ancho: Int,
  val alto: Int,
  val conAudio: Boolean,
  val porTope: Boolean,
)

/**
 * Pieza 4. H.264 (AVC, perfil High si hay y si no Baseline, 6 Mbit/s, 30 fps, I cada 1 s) por superficie de entrada +
 * AAC-LC 48 kHz mono 128 kbit/s desde AudioRecord (MIC, o CAMCORDER si existe) → MediaMuxer MPEG_4 (moov al final,
 * con duración). El audio y el vídeo comparten el reloj System.nanoTime(); el primer pts de vídeo es el cero.
 * Si no hay permiso de micrófono graba sin audio (conAudio = false) en vez de fallar.
 */
interface GrabadorDeVideo {
  /** Prepara codificadores y devuelve la superficie de entrada (se la pasa la vista al motor). */
  fun preparar(archivo: java.io.File, ancho: Int, alto: Int, maxSegundos: Int): Surface
  fun iniciar()
  /** El motor llama aquí tras pintar cada fotograma en la superficie (para el tope y el contador). */
  fun fotogramaPintado(ptsNs: Long)
  /** Se llama UNA vez cuando el archivo está cerrado (por parar() o por llegar al tope). Cualquier hilo. */
  var alTerminar: ((Result<ResultadoDeGrabacionNativo>) -> Unit)?
  fun parar()
  /** Segundos grabados hasta ahora. */
  val segundos: Float
}

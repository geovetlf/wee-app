package expo.modules.avatarenvivo

import android.graphics.Bitmap
import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLUtils
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.util.Log
import android.view.Surface
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.ShortBuffer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin

/*
 * Avatar en vivo — MOTOR de render (PLANO.md § 5.3). Hilo GL propio «avatar-gl», EGL14 con EGL_RECORDABLE_ANDROID
 * y búfer de profundidad de 16 bits (v2: giro pseudo-3D), GLES 2.0. Pinta cada fotograma de la cámara (onFrameAvailable → updateTexImage): fondo OES + avatar (port de
 * pintarAvatar/pintarSimple de app.js) en la vista previa y, si hay grabación, en la superficie del codificador.
 *
 * Reglas de hilos: TODO el estado GL/EGL se toca solo en el hilo GL. Los métodos públicos pueden llamarse desde
 * cualquier hilo: publican por @Volatile/AtomicReference o encolan en el hilo GL. Soltar una superficie
 * (fijarVistaPrevia(null), fijarSalidaDeGrabacion(null)) ESPERA a que el hilo GL la haya destruido, para que el
 * dueño pueda liberarla justo después sin carreras.
 */
class MotorGL : MotorDeAvatar {

  /** Aviso de errores no recuperables del motor (EGL/shaders). El coordinador puede engancharlo; no es del contrato. */
  @Volatile var alFallar: ((ErrorAvatar) -> Unit)? = null

  // ---------------------------------------------------------------- estado compartido (cualquier hilo)

  private val hilo = HandlerThread("avatar-gl").apply { start() }
  private val h = Handler(hilo.looper)
  private val liberado = AtomicBoolean(false)
  /** Hilo de la textura de la cabeza (lento, una vez por avatar) y contador de cargas (gana la última). */
  private val preparador = java.util.concurrent.Executors.newSingleThreadExecutor { r -> Thread(r, "avatar-textura") }
  private val cargas = java.util.concurrent.atomic.AtomicInteger(0)

  private val estado = AtomicReference<EstadoDeCara?>(null)
  @Volatile private var modo = ModoAvatar.AVATAR
  @Volatile private var intensidad = 1.1f
  @Volatile private var escala = 1f
  @Volatile private var rotacion = 0
  @Volatile private var frontal = false
  @Volatile private var fpsMedido = 0f

  override val fps: Float get() = fpsMedido

  // ---------------------------------------------------------------- estado del hilo GL

  // EGL
  private var dpy: EGLDisplay = EGL14.EGL_NO_DISPLAY
  private var ctx: EGLContext = EGL14.EGL_NO_CONTEXT
  private var cfg: EGLConfig? = null
  private var sPbuf: EGLSurface = EGL14.EGL_NO_SURFACE
  private var sPrev: EGLSurface = EGL14.EGL_NO_SURFACE
  private var sRec: EGLSurface = EGL14.EGL_NO_SURFACE
  private var actual: EGLSurface? = null
  private var glListo = false
  /** false si el dispositivo no ofreció ninguna config EGL con profundidad: el avatar se pinta sin test de profundidad. */
  private var hayProfundidad = true
  private var errorDeFotogramaAvisado = false

  // Superficies de salida
  private var objPrev: Surface? = null
  private var prevAncho = 0
  private var prevAlto = 0
  private var objRec: Surface? = null
  private var recEspejar = false
  private var alPintar: ((Long) -> Unit)? = null
  private val dim = IntArray(1)

  // Programas
  private class Prog(val id: Int) {
    val res = GLES20.glGetUniformLocation(id, "u_res")
    val espejo = GLES20.glGetUniformLocation(id, "u_espejo")
    val tex = GLES20.glGetUniformLocation(id, "u_tex")
    val alfa = GLES20.glGetUniformLocation(id, "u_alfa")
    val ovalo = GLES20.glGetUniformLocation(id, "u_ovalo")
    val texPx = GLES20.glGetUniformLocation(id, "u_texPx")
    val matTex = GLES20.glGetUniformLocation(id, "u_matTex")
    val tinte = GLES20.glGetUniformLocation(id, "u_tinte")
    val masc = GLES20.glGetUniformLocation(id, "u_masc")
    val placa = GLES20.glGetUniformLocation(id, "u_placa")
    val conMasc = GLES20.glGetUniformLocation(id, "u_conMasc")
    val matMasc = GLES20.glGetUniformLocation(id, "u_matMasc")
    val mascPiel = GLES20.glGetUniformLocation(id, "u_mascPiel")
    val pielMedia = GLES20.glGetUniformLocation(id, "u_pielMedia")
    val pielAvatar = GLES20.glGetUniformLocation(id, "u_pielAvatar")
    val pasoPiel = GLES20.glGetUniformLocation(id, "u_pasoPiel")
    val cabeza = GLES20.glGetUniformLocation(id, "u_cabeza")
    val hud = GLES20.glGetUniformLocation(id, "u_hud")
    val ovaloEm = GLES20.glGetUniformLocation(id, "u_ovaloEm")
  }
  private var pMalla: Prog? = null
  private var pOes: Prog? = null
  private var pFondo: Prog? = null
  private var pPlaca: Prog? = null

  // Persona real (2026-12-14, revisión experta P0-3/P0-4): anillo de fotogramas de cámara (para pintar el del mismo
  // instante que los puntos), máscara de la cabeza real (segmentación) y placa del fondo para rellenarla.
  private val texAnillo = IntArray(N_ANILLO)
  private val fboAnillo = IntArray(N_ANILLO)
  private val tsAnillo = LongArray(N_ANILLO)
  private var anilloW = 0
  private var anilloH = 0
  private var ultimoAnillo = 0
  /** Hueco del anillo que se pinta este fotograma; -1 = sin anillo (se pinta la cámara directamente, como antes). */
  private var huecoPintar = -1
  private var relojesDistintos = false
  private var texPlaca = 0
  private var fboPlaca = 0
  private var placaFrontal: Boolean? = null
  private var texMasc = 0
  private var texPiel = 0
  private var pielBytes = ByteArray(0)
  private var pielBuf: ByteBuffer? = null
  private var mascW = 0
  private var mascH = 0
  private var mascBytes = ByteArray(0)
  private var mascBuf: ByteBuffer? = null
  private var mascNs = 0L
  private val segPend = AtomicReference<SegmentacionDePersona?>(null)
  private var segUlt: SegmentacionDePersona? = null
  private val poseUlt = AtomicReference<PoseDeCuerpo?>(null)
  @Volatile private var capaCuerpo: CapaDeCuerpo? = null
  @Volatile private var segmentarFoto: ((Bitmap) -> ByteArray?)? = null
  // Máscara del mismo instante (revisión 3b1d13e4-1): historial de puntos por marca de tiempo; óvalo del instante de
  // la segmentación (px lógicos) para llevar la máscara al fotograma pintado; máscara de emergencia si caduca.
  private val historial = arrayOfNulls<Pair<Long, FloatArray>>(8)
  private var historialI = 0
  private var historialW = 0
  private var historialH = 0
  private var ovaloSeg: FloatArray? = null
  private val ovaloAhora = FloatArray(2 * Geometria.N_OVALO)
  private val simMasc = FloatArray(4)
  private val matMasc = FloatArray(9)
  private var mascEmergencia = false
  // Sin cara (revisión 5971d517-1): cabeza segmentada de referencia con la última cara y la de ahora.
  private var refCabeza: MascaraDeCabeza.Cabeza? = null
  private var refU: FloatArray? = null
  private var cabezaPerdida: MascaraDeCabeza.Cabeza? = null
  private var ultimaCara: FloatArray? = null
  private val uPerdida = FloatArray(2 * Geometria.N_CARA)
  /** De espaldas (revisión 32d87a12-2): sin cara y casi sin piel de cara en la cabeza → solo el pelo del avatar. */
  private var soloPelo = false
  // cuello provisional
  private val cuelloArr = FloatArray(2 * Intercambio.N_CUELLO)
  private val bCuello = bufF(2 * Intercambio.N_CUELLO)
  private var bUvCuello: FloatBuffer? = null
  private val bAlfaCuello = bufF(Intercambio.N_CUELLO).also { it.cargar(Intercambio.alfaCuello()) }
  private val idxCuello = Intercambio.triCuello().let { t -> bufS(t.size).also { it.cargar(t) } }
  private val nIdxCuello = Intercambio.triCuello().size

  // Cámara
  private var texOes = 0
  private var stCam: SurfaceTexture? = null
  private var surfCam: Surface? = null
  /** Superficies de cámaras anteriores que CameraX aún no ha devuelto (cambio de cámara): se sueltan al devolverlas. */
  private val retiradas = ArrayList<Triple<Surface, SurfaceTexture, Int>>()
  private var bufAncho = 0
  private var bufAlto = 0
  private val matSt = FloatArray(16)
  private val matTex = FloatArray(16)

  // Tamaño lógico (fotograma derecho) y fondo
  private var lw = ANCHO_SALIDA
  private var lh = ALTO_SALIDA
  private var lwFondo = -1
  private var lhFondo = -1
  private val fondoArr = FloatArray(8)

  // Avatar
  private var av: AvatarPreparadoNativo? = null
  private var texAv = 0
  private var texNuca = 0
  // Orientación del fondo (prueba real b1e69b3e): el giro sale del ANÁLISIS y se verifica con miniaturas.
  @Volatile private var rotAnalisis = -1
  private var rotFondo = -1
  private var espejoFondo = false
  @Volatile private var orientacionVerificada = false
  private var comprobadaNs = 0L
  private val rotAnillo = IntArray(N_ANILLO)
  private val espAnillo = BooleanArray(N_ANILLO)
  private var fboMini = 0
  private var texMini = 0
  private val miniBuf: ByteBuffer = ByteBuffer.allocateDirect(MINI_LADO_X * MINI_LADO_Y * 4).order(ByteOrder.nativeOrder())
  private val miniPintado = FloatArray(MascaraDeCabeza.MINI_W * MascaraDeCabeza.MINI_H)
  // periodo medido de la segmentación (antigüedad máxima de la máscara relativa a él)
  private val periodosSeg = LongArray(16)
  private var nPeriodos = 0
  private var ultimaSegNs = 0L
  // centro de la cabeza segmentada respecto al del óvalo (relleno radial centrado en la máscara)
  private var desplCabezaU = 0f
  private var desplCabezaV = 0f
  // apertura de los ojos de la foto (alto/ancho), para el ojo abierto
  private var aperturaFoto: FloatArray? = null
  // HUD de depuración (solo vista previa)
  @Volatile private var hud = false
  private var hudNs = 0L
  private var hudFrames = 0
  private var hudMs = 0f
  private var texHud = 0
  /** Centro y radio de la cabeza en uv (relleno sin placa). */
  private val cabezaUv = floatArrayOf(0.5f, 0.4f, 0.15f)
  private var texBoca = 0
  private var texW = 1
  private var texH = 1
  // Sustitución de rostro (Intercambio, 2026-12-14): la malla va EXACTAMENTE en los puntos en vivo; la textura es la
  // foto del Perfil Weë con el fondo de alrededor de la cabeza sustituido por su pelo (TexturaDeCabeza).
  private val posV = FloatArray(2 * Intercambio.V)
  private val tmpV = DoubleArray(4)
  private var bP: FloatBuffer? = null
  private var bUv: FloatBuffer? = null
  private var bAlfaAvatar: FloatBuffer? = null
  private var bTriAvatar: ShortBuffer? = null
  private var nTriAvatar = 0
  private var triFrente = ShortArray(0)
  private var bTriFrente: ShortBuffer = bufS(0)
  private var nTriFrente = 0
  private var bTriBoca: ShortBuffer? = null
  private var nTriBoca = 0
  private var texDientes = 0
  private var texParp = 0
  private var bUvParpDer: FloatBuffer? = null
  private var bUvParpIzq: FloatBuffer? = null
  private var colorFoto: FloatArray? = null
  private val tinteAct = floatArrayOf(1f, 1f, 1f)

  // Qué pintar este fotograma (se calcula una vez y se pinta en cada superficie)
  private var plan = PLAN_NADA
  private var planOvalo = false
  private var planBoca = false
  /** Fotogramas seguidos sin cara del estado con el que se calculó el plan (margen corto de la grabación). */
  private var sinCaraPlan = 0

  // Búferes directos reutilizados (arrays de vértices del lado cliente; sin VBO)
  private val bBoca = bufF(2 * (Geometria.BOCA_INT.size + 1))
  private val bUvBoca = bufF(CapasSinIA.UV_BOCA.size).also { it.cargar(CapasSinIA.UV_BOCA) }
  private val idxBoca = Geometria.BOCA_INT.size.let { n -> bufS(3 * n).also { it.cargar(CapasSinIA.abanico(n)) } }
  private val bDientesSup = bufF(4 * Geometria.LABIO_INT_SUP.size)
  private val bCavidad = bufF(4 * Geometria.LABIO_INT_SUP.size)
  private val bUvCavidad = bufF(CapasSinIA.UV_CAVIDAD.size).also { it.cargar(CapasSinIA.UV_CAVIDAD) }
  private val bDientesInf = bufF(4 * Geometria.LABIO_INT_SUP.size)
  private val bParp = arrayOf(bufF(2 * (Geometria.CONTORNO_DER.size + 1)), bufF(2 * (Geometria.CONTORNO_IZQ.size + 1)))
  private val parpArr = arrayOf(FloatArray(2 * (Geometria.CONTORNO_DER.size + 1)), FloatArray(2 * (Geometria.CONTORNO_IZQ.size + 1)))
  private val parpAlfa = FloatArray(2)
  private val parpDer = ParpadoAdaptativo()
  private val aperDer = AperturaRelativa()
  private val aperIzq = AperturaRelativa()
  private val objetivoOjos = FloatArray(2)
  private val parpIzq = ParpadoAdaptativo()
  private val bUvParp = bufF(CapasSinIA.UV_PARPADO.size).also { it.cargar(CapasSinIA.UV_PARPADO) }
  private val idxParp = Geometria.CONTORNO_DER.size.let { n -> bufS(3 * n).also { it.cargar(CapasSinIA.abanico(n)) } }
  private val dSup = FloatArray(4 * Geometria.LABIO_INT_SUP.size)
  private val dInf = FloatArray(4 * Geometria.LABIO_INT_SUP.size)
  private val cavArr = FloatArray(4 * Geometria.LABIO_INT_SUP.size)
  private val bocaArr = FloatArray(2 * (Geometria.BOCA_INT.size + 1))
  private val bUvDientes = Geometria.LABIO_INT_SUP.size.let { n ->
    bufF(4 * n).also { b -> b.cargar(FloatArray(4 * n) { i -> if (i % 2 == 0) ((i / 2) % n).toFloat() / (n - 1) else if (i < 2 * n) 0f else 1f }) }
  }
  private val idxDientes = Geometria.LABIO_INT_SUP.size.let { n -> bufS(6 * (n - 1)).also { it.cargar(CapasSinIA.tiraDeFilas(n)) } }
  private val bUnos = bufF(64).also { b -> b.cargar(FloatArray(64) { 1f }) }
  private val bQuadUv = bufF(8).also { it.cargar(floatArrayOf(0f, 0f, 1f, 0f, 0f, 1f, 1f, 1f)) }
  private val bQuadIdx = bufS(6).also { it.cargar(shortArrayOf(0, 1, 2, 2, 1, 3)) }
  private val bFondo = bufF(8)
  // modo simple
  private val qBoca = FloatArray(8)
  private val qSup = FloatArray(8)
  private val qInf = FloatArray(8)
  private val uvSup = FloatArray(8)
  private val uvInf = FloatArray(8)
  private val bQBoca = bufF(8)
  private val bQSup = bufF(8)
  private val bQInf = bufF(8)
  private val bUvSup = bufF(8)
  private val bUvInf = bufF(8)

  // fps
  private var cuadros = 0
  private var tFps = System.nanoTime()

  // ---------------------------------------------------------------- MotorDeAvatar: ajustes (cualquier hilo)

  override fun fijarModo(modo: ModoAvatar) { this.modo = modo }

  override fun fijarAjustes(intensidad: Float, escala: Float) {
    this.intensidad = intensidad
    this.escala = escala
  }

  override fun actualizarCara(estado: EstadoDeCara) {
    this.estado.set(estado)
    val u = estado.puntos
    if (u != null && estado.sinCara == 0 && estado.tiempoNs != 0L) synchronized(historial) {
      if (estado.ancho != historialW || estado.alto != historialH) { java.util.Arrays.fill(historial, null); historialW = estado.ancho; historialH = estado.alto }
      historial[historialI] = Pair(estado.tiempoNs, u)
      historialI = (historialI + 1) % historial.size
    }
  }

  private fun ultimoDelHistorial(): Long = synchronized(historial) { historial.filterNotNull().maxOfOrNull { it.first } ?: 0L }

  /** Puntos (px lógicos) del fotograma `ts` si están en el historial (±25 ms). */
  private fun puntosDe(ts: Long): FloatArray? = synchronized(historial) {
    historial.filterNotNull().minByOrNull { kotlin.math.abs(it.first - ts) }
      ?.takeIf { kotlin.math.abs(it.first - ts) <= MapeoCamara.TOLERANCIA_NS }?.second
  }
  override fun actualizarSegmentacion(s: SegmentacionDePersona) {
    val ahora = System.nanoTime()
    synchronized(periodosSeg) {
      if (ultimaSegNs != 0L) periodosSeg[nPeriodos++ % periodosSeg.size] = ahora - ultimaSegNs
      ultimaSegNs = ahora
      if (hud && nPeriodos > 0 && nPeriodos % 60 == 0) {
        val o = periodosSeg.sorted()
        Log.i(TAG, "HUD segmentation period p50=${o[o.size / 2] / 1_000_000} ms, mask max age=${edadMaxMascara0(o) / 1_000_000} ms, fps=${"%.1f".format(fpsMedido)}, verified=$orientacionVerificada")
      }
    }
    if (s.rotacion >= 0) rotAnalisis = s.rotacion
    segPend.set(s)
  }

  /** Antigüedad máxima de la máscara: 2,5 × la mediana del periodo de segmentación medido, entre 150 y 400 ms. */
  private fun edadMaxMascara(): Long = synchronized(periodosSeg) {
    val n = minOf(nPeriodos, periodosSeg.size)
    if (n < 4) return MASCARA_GRABACION_NS
    edadMaxMascara0(periodosSeg.copyOf(n).sorted())
  }

  private fun edadMaxMascara0(ordenados: List<Long>): Long =
    (ordenados[ordenados.size / 2] * 5 / 2).coerceIn(MASCARA_GRABACION_NS, MASCARA_MAX_NS)

  override fun fijarDepuracion(activa: Boolean) { hud = activa }

  @Volatile private var alVerificar: ((Boolean) -> Unit)? = null
  override val orientacionLista: Boolean get() = orientacionVerificada
  override fun fijarAlVerificarOrientacion(f: ((Boolean) -> Unit)?) { alVerificar = f }
  override fun actualizarPose(p: PoseDeCuerpo) { poseUlt.set(p) }
  override fun fijarCapaDeCuerpo(capa: CapaDeCuerpo?) {
    enGL { val vieja = capaCuerpo; capaCuerpo = capa; if (vieja !== capa) vieja?.liberar() }
  }
  override fun fijarSegmentadorDeFoto(segmentar: ((Bitmap) -> ByteArray?)?) { segmentarFoto = segmentar }

  /** Recorte del ViewPort en el buffer de la vista previa (l, t, r, b); ceros = buffer entero. */
  @Volatile private var recorteCam = IntArray(4)

  override fun fijarRecorte(izquierda: Int, arriba: Int, derecha: Int, abajo: Int) {
    recorteCam = intArrayOf(izquierda, arriba, derecha, abajo)
  }

  override fun fijarOrientacion(rotacionGrados: Int, frontal: Boolean) {
    this.rotacion = rotacionGrados
    this.frontal = frontal
  }

  // ---------------------------------------------------------------- MotorDeAvatar: superficies

  override fun fijarVistaPrevia(superficie: Surface?, ancho: Int, alto: Int) {
    if (superficie == null) enGLSincrono { aplicarVistaPrevia(null, ancho, alto) }
    else enGL { aplicarVistaPrevia(superficie, ancho, alto) }
  }

  override fun fijarSalidaDeGrabacion(superficie: Surface?, espejar: Boolean, alPintar: ((ptsNs: Long) -> Unit)?) {
    if (superficie == null) enGLSincrono { aplicarSalida(null, espejar, null) }
    else enGL { aplicarSalida(superficie, espejar, alPintar) }
  }

  override fun pedirSuperficie(anchoBuffer: Int, altoBuffer: Int, listo: (Surface) -> Unit) {
    // aquí y no en el hilo GL: CameraX puede dar el recorte de esta cámara antes de que corra el bloque de abajo
    recorteCam = IntArray(4)
    enGL {
      if (!glListo) throw ErrorAvatar(CodigoError.NO_SOPORTADO, "gl context not ready")
      asegurarContexto()
      retirarCamara()
      matStRegistrada = false
      rotFondo = -1; espejoFondo = false; comprobadaNs = 0L
      if (orientacionVerificada) { orientacionVerificada = false; alVerificar?.invoke(false) }
      val t = IntArray(1)
      GLES20.glGenTextures(1, t, 0)
      GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, t[0])
      GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
      GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
      GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
      GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
      val st = SurfaceTexture(t[0])
      st.setDefaultBufferSize(anchoBuffer, altoBuffer)
      val s = Surface(st)
      texOes = t[0]; stCam = st; surfCam = s
      bufAncho = anchoBuffer; bufAlto = altoBuffer
      st.setOnFrameAvailableListener(SurfaceTexture.OnFrameAvailableListener { origen ->
        if (!liberado.get() && origen === stCam) pintarFrame(origen)
      }, h)
      listo(s)
    }
  }

  override fun superficieLiberada(superficie: Surface) {
    enGL {
      if (superficie === surfCam) {
        liberarCamara()
      } else {
        val i = retiradas.indexOfFirst { it.first === superficie }
        if (i >= 0) soltarRetirada(retiradas.removeAt(i))
      }
    }
  }

  /** La cámara actual deja de pintarse, pero su superficie sigue viva hasta que CameraX la devuelva. */
  private fun retirarCamara() {
    val s = surfCam; val st = stCam
    if (s != null && st != null) {
      st.setOnFrameAvailableListener(null)
      retiradas.add(Triple(s, st, texOes))
      surfCam = null; stCam = null; texOes = 0
    } else {
      liberarCamara()
    }
  }

  private fun soltarRetirada(r: Triple<Surface, SurfaceTexture, Int>) {
    asegurarContexto()
    try { r.first.release() } catch (_: Throwable) {}
    try { r.second.release() } catch (_: Throwable) {}
    borrarTextura(r.third)
  }

  // ---------------------------------------------------------------- MotorDeAvatar: avatar

  override fun cargarAvatar(avatar: AvatarPreparadoNativo?, imagen: Bitmap?) {
    val gen = cargas.incrementAndGet()
    // Decisión del dueño (2026-12-13/14) y revisión experta R5: en Avatar nunca se pega la foto entera. Una
    // imagen sin cara detectable (tipo «simple») NUNCA se pega entera: no hay avatar (la grabación va en negro).
    if (avatar !is AvatarPreparadoNativo.Malla || imagen == null) {
      enGL { if (gen == cargas.get()) aplicarAvatar(null, null) }
      return
    }
    // Copia propia: el que llama puede reciclar su bitmap al volver; la copia también convierte HARDWARE → ARGB_8888.
    val copia = try { imagen.copy(Bitmap.Config.ARGB_8888, false) } catch (t: Throwable) { null }
    if (copia == null) { enGL { if (gen == cargas.get()) aplicarAvatar(null, null) }; return }
    // La textura de la cabeza tarda (150–400 ms): fuera del hilo GL, que sigue pintando la cámara (revisión experta C).
    try {
      preparador.execute {
        var lista: TexturaLista? = null
        var entregada = false
        try {
          val t0 = System.nanoTime()
          lista = if (gen == cargas.get() && !liberado.get()) prepararTexturaDeCabeza(avatar, copia) else { copia.recycle(); null }
          Log.i(TAG, "head texture prepared in ${(System.nanoTime() - t0) / 1_000_000} ms") // presupuesto: < 600 ms en el Z Flip3
          if (!liberado.get()) {
            val l = lista
            enGL { if (gen == cargas.get()) aplicarAvatar(avatar, l) else l?.reciclar() }
            entregada = true
          }
        } finally {
          // interrumpida (shutdownNow), motor liberado o carga superada: nada queda sin reciclar
          if (!entregada) { lista?.reciclar(); if (!copia.isRecycled && lista?.bmp !== copia) copia.recycle() }
        }
      }
    } catch (_: java.util.concurrent.RejectedExecutionException) {
      copia.recycle() // motor liberado
    }
  }

  override fun liberar() {
    if (!liberado.compareAndSet(false, true)) return
    val espera = CountDownLatch(1)
    val encolado = h.post {
      try { limpiar() } catch (t: Throwable) { Log.w(TAG, "release failed: ${t.javaClass.simpleName}") }
      espera.countDown()
      hilo.quitSafely()
    }
    preparador.shutdownNow()
    if (!encolado) { hilo.quitSafely(); return }
    if (Looper.myLooper() !== hilo.looper) espera.await(ESPERA_MS, TimeUnit.MILLISECONDS)
  }

  // ---------------------------------------------------------------- hilos

  private fun enGL(bloque: () -> Unit) {
    if (liberado.get()) return
    h.post {
      if (liberado.get()) return@post
      try { bloque() } catch (t: Throwable) { fallo(t) }
    }
  }

  private fun enGLSincrono(bloque: () -> Unit) {
    if (liberado.get()) return
    if (Looper.myLooper() === hilo.looper) {
      try { bloque() } catch (t: Throwable) { fallo(t) }
      return
    }
    val espera = CountDownLatch(1)
    val encolado = h.post {
      try { if (!liberado.get()) bloque() } catch (t: Throwable) { fallo(t) } finally { espera.countDown() }
    }
    if (encolado) espera.await(ESPERA_MS, TimeUnit.MILLISECONDS)
  }

  private fun fallo(t: Throwable) {
    Log.w(TAG, "gl failure: ${t.javaClass.simpleName}: ${t.message}")
    val e = t as? ErrorAvatar ?: ErrorAvatar(CodigoError.NO_SOPORTADO, "gl failure: ${t.javaClass.simpleName}", t)
    alFallar?.invoke(e)
  }

  // ---------------------------------------------------------------- EGL

  private fun iniciarEgl() {
    dpy = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    if (dpy == EGL14.EGL_NO_DISPLAY) throw ErrorAvatar(CodigoError.NO_SOPORTADO, "no egl display")
    val ver = IntArray(2)
    if (!EGL14.eglInitialize(dpy, ver, 0, ver, 1)) throw ErrorAvatar(CodigoError.NO_SOPORTADO, "egl init failed")
    cfg = elegirConfigCompleta()
    ctx = EGL14.eglCreateContext(dpy, cfg, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
    if (ctx == EGL14.EGL_NO_CONTEXT) throw ErrorAvatar(CodigoError.NO_SOPORTADO, "egl context failed")
    // pbuffer 1×1 para tener contexto actual cuando no hay vista previa (si no se puede, contexto sin superficie)
    sPbuf = EGL14.eglCreatePbufferSurface(dpy, cfg, intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0)
    if (!hacerActual(sPbuf)) throw ErrorAvatar(CodigoError.NO_SOPORTADO, "egl make current failed")

    pOes = crearPrograma(Shaders.FRAG_OES)
    pMalla = crearPrograma(Shaders.FRAG_MALLA)
    // Fondo con la persona borrada: si el dispositivo no compila estos dos, se pinta la cámara como antes.
    try {
      pFondo = crearPrograma(Shaders.FRAG_FONDO)
      pPlaca = crearPrograma(Shaders.FRAG_PLACA)
    } catch (t: Throwable) {
      Log.w(TAG, "background programs not available: ${t.message}")
      pFondo = null; pPlaca = null
    }
    GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
    GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
    GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, 0)
    for (i in 0..2) GLES20.glEnableVertexAttribArray(i)
    // a_prof (atributo 3): desactivado con valor constante 0 salvo cuando se pinta con profundidad.
    GLES20.glDisableVertexAttribArray(3)
    GLES20.glVertexAttrib1f(3, 0f)
    GLES20.glEnable(GLES20.GL_BLEND)
    GLES20.glBlendFunc(GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA)
    GLES20.glDisable(GLES20.GL_DEPTH_TEST)
    GLES20.glDisable(GLES20.GL_CULL_FACE) // sin descarte de caras traseras: la profundidad decide qué tapa a qué
    GLES20.glDepthFunc(GLES20.GL_LEQUAL)
    GLES20.glDepthMask(true)
    glListo = true
  }

  /**
   * Prefiere profundidad 16 + RECORDABLE; si no existe, reintenta sin RECORDABLE (se anota: la grabación puede no
   * funcionar) y, como último recurso, sin profundidad (se pinta sin test de profundidad). Con pbuffer primero.
   */
  private fun elegirConfigCompleta(): EGLConfig {
    for (prof in booleanArrayOf(true, false)) {
      for (rec in booleanArrayOf(true, false)) {
        val c = elegirConfig(true, rec, prof) ?: elegirConfig(false, rec, prof) ?: continue
        if (!rec) Log.w(TAG, "no egl config with RECORDABLE (depth=$prof): recording may not work on this device")
        if (!prof) Log.w(TAG, "no egl config with a depth buffer: avatar drawn without depth test")
        hayProfundidad = prof
        return c
      }
    }
    throw ErrorAvatar(CodigoError.NO_SOPORTADO, "no egl config")
  }

  private fun elegirConfig(conPbuffer: Boolean, recordable: Boolean, profundidad: Boolean): EGLConfig? {
    val tipo = EGL14.EGL_WINDOW_BIT or (if (conPbuffer) EGL14.EGL_PBUFFER_BIT else 0)
    val a = ArrayList<Int>(24)
    a.addAll(listOf(
      EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
      EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
      EGL14.EGL_SURFACE_TYPE, tipo,
    ))
    if (recordable) a.addAll(listOf(EGL_RECORDABLE_ANDROID, 1))
    if (profundidad) a.addAll(listOf(EGL14.EGL_DEPTH_SIZE, 16))
    a.add(EGL14.EGL_NONE)
    val atrib = a.toIntArray()
    val configs = arrayOfNulls<EGLConfig>(1)
    val n = IntArray(1)
    if (!EGL14.eglChooseConfig(dpy, atrib, 0, configs, 0, 1, n, 0) || n[0] <= 0) return null
    return configs[0]
  }

  private fun hacerActual(s: EGLSurface): Boolean {
    if (actual == s) return true
    val ok = EGL14.eglMakeCurrent(dpy, s, s, ctx)
    if (ok) actual = s
    return ok
  }

  /** Deja el contexto actual (en la vista previa si existe, si no en el pbuffer) para crear/borrar objetos GL. */
  private fun asegurarContexto() {
    if (!hacerActual(if (sPrev != EGL14.EGL_NO_SURFACE) sPrev else sPbuf)) {
      throw ErrorAvatar(CodigoError.NO_SOPORTADO, "egl make current failed")
    }
  }

  private fun crearVentana(s: Surface): EGLSurface {
    val r = EGL14.eglCreateWindowSurface(dpy, cfg, s, intArrayOf(EGL14.EGL_NONE), 0)
    if (r == EGL14.EGL_NO_SURFACE) return r
    if (hacerActual(r)) EGL14.eglSwapInterval(dpy, 0)
    return r
  }

  private fun destruir(s: EGLSurface) {
    if (s == EGL14.EGL_NO_SURFACE) return
    if (actual == s) hacerActual(sPbuf)
    EGL14.eglDestroySurface(dpy, s)
  }

  private fun aplicarVistaPrevia(s: Surface?, w: Int, hh: Int) {
    if (s != null && s === objPrev && sPrev != EGL14.EGL_NO_SURFACE) { prevAncho = w; prevAlto = hh; return }
    destruir(sPrev); sPrev = EGL14.EGL_NO_SURFACE; objPrev = null
    if (s != null && s.isValid && glListo) {
      sPrev = crearVentana(s)
      if (sPrev == EGL14.EGL_NO_SURFACE) Log.w(TAG, "preview window surface failed: 0x${Integer.toHexString(EGL14.eglGetError())}")
      else { objPrev = s; prevAncho = w; prevAlto = hh }
    }
  }

  private fun aplicarSalida(s: Surface?, espejar: Boolean, cb: ((Long) -> Unit)?) {
    if (s == null || s !== objRec) {
      destruir(sRec); sRec = EGL14.EGL_NO_SURFACE; objRec = null
    }
    alPintar = cb
    recEspejar = espejar
    if (s != null && objRec == null && s.isValid && glListo) {
      sRec = crearVentana(s)
      if (sRec == EGL14.EGL_NO_SURFACE) {
        Log.w(TAG, "record window surface failed: 0x${Integer.toHexString(EGL14.eglGetError())}")
        throw ErrorAvatar(CodigoError.GRABACION_FALLIDA, "egl window surface for the encoder failed")
      }
      objRec = s
    }
  }

  // ---------------------------------------------------------------- GL: programas, texturas

  private fun crearPrograma(frag: String): Prog {
    val vs = compilar(GLES20.GL_VERTEX_SHADER, Shaders.VERT)
    val fs = compilar(GLES20.GL_FRAGMENT_SHADER, frag)
    val p = GLES20.glCreateProgram()
    GLES20.glAttachShader(p, vs)
    GLES20.glAttachShader(p, fs)
    GLES20.glBindAttribLocation(p, 0, "a_pos")
    GLES20.glBindAttribLocation(p, 1, "a_uv")
    GLES20.glBindAttribLocation(p, 2, "a_alfa")
    GLES20.glBindAttribLocation(p, 3, "a_prof")
    GLES20.glLinkProgram(p)
    val ok = IntArray(1)
    GLES20.glGetProgramiv(p, GLES20.GL_LINK_STATUS, ok, 0)
    GLES20.glDeleteShader(vs)
    GLES20.glDeleteShader(fs)
    if (ok[0] == 0) {
      val log = GLES20.glGetProgramInfoLog(p)
      GLES20.glDeleteProgram(p)
      throw ErrorAvatar(CodigoError.NO_SOPORTADO, "program link failed: $log")
    }
    return Prog(p)
  }

  private fun compilar(tipo: Int, fuente: String): Int {
    val s = GLES20.glCreateShader(tipo)
    GLES20.glShaderSource(s, fuente)
    GLES20.glCompileShader(s)
    val ok = IntArray(1)
    GLES20.glGetShaderiv(s, GLES20.GL_COMPILE_STATUS, ok, 0)
    if (ok[0] == 0) {
      val log = GLES20.glGetShaderInfoLog(s)
      GLES20.glDeleteShader(s)
      throw ErrorAvatar(CodigoError.NO_SOPORTADO, "shader compile failed: $log")
    }
    return s
  }

  /** Sube un Bitmap (premultiplicado) a una textura 2D nueva y lo recicla. */
  private fun subirTextura(bmp: Bitmap): Int {
    val t = IntArray(1)
    GLES20.glGenTextures(1, t, 0)
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, t[0])
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
    GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bmp, 0)
    bmp.recycle()
    return t[0]
  }

  private fun borrarTextura(t: Int) {
    if (t != 0) GLES20.glDeleteTextures(1, intArrayOf(t), 0)
  }

  private fun liberarCamara() {
    if (retiradas.isNotEmpty()) { val copia = ArrayList(retiradas); retiradas.clear(); copia.forEach { soltarRetirada(it) } }
    if (texOes != 0 || stCam != null) asegurarContexto()
    stCam?.setOnFrameAvailableListener(null)
    surfCam?.release(); surfCam = null
    stCam?.release(); stCam = null
    borrarTextura(texOes); texOes = 0
  }

  private fun liberarAvatarGl() {
    borrarTextura(texAv); texAv = 0
    borrarTextura(texNuca); texNuca = 0
    borrarTextura(texParp); texParp = 0; bUvParpDer = null; bUvParpIzq = null
    bUvCuello = null; refCabeza = null; refU = null; cabezaPerdida = null
    bP = null; bUv = null; bAlfaAvatar = null; bTriAvatar = null
    nTriAvatar = 0; bTriBoca = null; nTriBoca = 0; colorFoto = null
    av = null; plan = PLAN_NADA
  }

  /** Textura lista para subir: bitmap (con margen y sin el fondo de la foto), color de la piel y uv de cada vértice. */
  private class TexturaLista(val bmp: Bitmap, val color: FloatArray?, val uv: FloatArray) {
    var uvCuello: FloatArray? = null
    /** Cabeza de espaldas: la misma textura con el óvalo de la cara relleno de pelo (o de piel si es calva). */
    var nuca: Bitmap? = null
    var apertura: FloatArray? = null
    fun reciclar() { bmp.recycle(); nuca?.recycle() }
    /** Foto dentro del lienzo, en uv: [izquierda, arriba, ancho, alto]. Sin margen, la foto entera. */
    var uvFoto: FloatArray = floatArrayOf(0f, 0f, 1f, 1f)
  }

  private fun aplicarAvatar(avatar: AvatarPreparadoNativo.Malla?, lista: TexturaLista?) {
    if (!glListo) { lista?.reciclar(); return }
    asegurarContexto()
    liberarAvatarGl()
    if (avatar == null || lista == null) { lista?.reciclar(); return }
    tinteAct[0] = 1f; tinteAct[1] = 1f; tinteAct[2] = 1f
    if (texBoca == 0) texBoca = subirTextura(CapasSinIA.boca())
    if (texDientes == 0) texDientes = subirTextura(CapasSinIA.dientes())
    colorFoto = lista.color
    val vv = Intercambio.V
    bP = bufF(2 * vv)
    bUv = bufF(2 * vv).also { it.cargar(lista.uv) }
    bUvCuello = lista.uvCuello?.let { u -> bufF(u.size).also { it.cargar(u) } }
    bAlfaAvatar = bufF(vv).also { it.cargar(Intercambio.alfaAvatar()) }
    bTriAvatar = bufS(avatar.triCabeza.size).also { it.cargar(avatar.triCabeza) }
    triFrente = ShortArray(avatar.triCabeza.size); bTriFrente = bufS(avatar.triCabeza.size); nTriFrente = 0
    nTriAvatar = avatar.triCabeza.size
    bTriBoca = bufS(avatar.triBoca.size).also { it.cargar(avatar.triBoca) }
    nTriBoca = avatar.triBoca.size
    // Párpado cerrado (revisión experta D): piel de la foto entre el ojo y la ceja. Las uv guardadas están
    // normalizadas a la foto SIN margen: se pasan al lienzo con margen.
    val ux = lista.uvFoto[0]; val uy = lista.uvFoto[1]; val sx = lista.uvFoto[2]; val sy = lista.uvFoto[3]
    bUvParpDer = bufF(avatar.uvParpadoDer.size).also { it.cargar(FloatArray(avatar.uvParpadoDer.size) { i -> if (i % 2 == 0) ux + avatar.uvParpadoDer[i] * sx else uy + avatar.uvParpadoDer[i] * sy }) }
    bUvParpIzq = bufF(avatar.uvParpadoIzq.size).also { it.cargar(FloatArray(avatar.uvParpadoIzq.size) { i -> if (i % 2 == 0) ux + avatar.uvParpadoIzq[i] * sx else uy + avatar.uvParpadoIzq[i] * sy }) }
    texParp = subirTextura(CapasSinIA.texturaSombraParpado(avatar.piel, avatar.pestana))
    texW = lista.bmp.width; texH = lista.bmp.height
    texAv = subirTextura(lista.bmp)
    texNuca = lista.nuca?.let { subirTextura(it) } ?: 0
    aperturaFoto = lista.apertura
    av = avatar
  }

  /**
   * Foto del Perfil Weë → textura de la cabeza (TexturaDeCabeza), en el hilo «avatar-textura»: se reduce a
   * [LADO_TEXTURA] como mucho, se pone en un lienzo con margen transparente (la cúpula de la cabeza cabe entera aunque
   * el pelo toque el borde de la foto), se sustituye el fondo de alrededor de la cabeza por su pelo y se mide el color
   * de su piel. Recicla `bmp`. null = no hay avatar (la imagen no es la que se preparó).
   */
  private fun prepararTexturaDeCabeza(avatar: AvatarPreparadoNativo.Malla, bmp: Bitmap): TexturaLista? {
    var b = bmp
    try {
      val lado = max(b.width, b.height)
      if (lado > LADO_TEXTURA) {
        val f = LADO_TEXTURA.toFloat() / lado
        val r = Bitmap.createScaledBitmap(b, max(1, (b.width * f).roundToInt()), max(1, (b.height * f).roundToInt()), true)
        if (r !== b) { b.recycle(); b = r }
      }
      val w = b.width; val hh = b.height
      if (kotlin.math.abs(w.toFloat() / hh - avatar.ancho.toFloat() / avatar.alto) > 0.03f) {
        // No es la imagen que se preparó: pintarla saldría desalineado (revisión experta H). Sin avatar.
        Log.w(TAG, "avatar image aspect differs from the prepared avatar: not used")
        b.recycle()
        return null
      }
      val sx = w.toFloat() / avatar.ancho; val sy = hh.toFloat() / avatar.alto
      val pts = FloatArray(2 * Geometria.N_CARA) { i -> avatar.vertices[i] * (if (i % 2 == 0) sx else sy) }
      val px = IntArray(w * hh)
      b.getPixels(px, 0, w, 0, 0, w, hh)
      // Revisión experta P0-5: la foto se recorta por SU segmentación (cabeza opaca; fondo, cuello y ropa fuera). Si
      // no hay segmentador o no reconoce la cabeza (p. ej. una ilustración), el recorte por color de siempre.
      val cat = try { segmentarFoto?.invoke(b) } catch (t: Throwable) { null }
      b.recycle()
      val recortada = cat?.takeIf { it.size == w * hh }?.let { MascaraDeCabeza.recortarFoto(px, w, hh, pts, it) }
      Log.i(TAG, "head texture: ${if (recortada != null) "segmentation" else "color"}")
      val color = Composicion.colorMedio(pts, w, hh) { x, y -> px[y * w + x] }
      val lienzo = TexturaDeCabeza.conMargen(recortada ?: px, w, hh, pts)
      if (recortada != null) {
        // retrato ajustado: la cabeza sigue fuera de la foto; se completa con trozos de su pelo reflejados
        val izq0 = (lienzo.puntos[0] - pts[0]).roundToInt(); val arr0 = (lienzo.puntos[1] - pts[1]).roundToInt()
        TexturaDeCabeza.completarMargen(lienzo, intArrayOf(izq0, arr0, w, hh))
      }
      val final = if (recortada != null) lienzo.px else TexturaDeCabeza.preparar(lienzo.px, lienzo.ancho, lienzo.alto, lienzo.puntos).px
      val nuevo = Bitmap.createBitmap(final, lienzo.ancho, lienzo.alto, Bitmap.Config.ARGB_8888)
      val pxNuca = final.copyOf()
      val pielArgb = color?.let { c -> (0xff shl 24) or ((c[0] * 255).roundToInt().coerceIn(0, 255) shl 16) or ((c[1] * 255).roundToInt().coerceIn(0, 255) shl 8) or (c[2] * 255).roundToInt().coerceIn(0, 255) } ?: 0xff8a6a55.toInt()
      // categorías de la foto en el lienzo (el margen completado con pelo reflejado es pelo): la nuca solo toma PELO
      val catLienzo = if (recortada != null && cat != null) {
        val izq1 = (lienzo.puntos[0] - pts[0]).roundToInt(); val arr1 = (lienzo.puntos[1] - pts[1]).roundToInt()
        ByteArray(lienzo.ancho * lienzo.alto) { i ->
          val x = i % lienzo.ancho - izq1; val y = i / lienzo.ancho - arr1
          if (x in 0 until w && y in 0 until hh) cat[y * w + x]
          else if ((final[i] ushr 24) >= 200) MascaraDeCabeza.PELO.toByte() else MascaraDeCabeza.FONDO.toByte()
        }
      } else null
      TexturaDeCabeza.rellenarOvaloConPelo(pxNuca, lienzo.ancho, lienzo.alto, lienzo.puntos, pielArgb, catLienzo)
      val bmpNuca = Bitmap.createBitmap(pxNuca, lienzo.ancho, lienzo.alto, Bitmap.Config.ARGB_8888)
      val izq = lienzo.puntos[0] - pts[0]; val arr = lienzo.puntos[1] - pts[1]
      val cu = FloatArray(2 * Intercambio.N_CUELLO)
      Intercambio.cuello(lienzo.puntos, cu)
      val nm = Intercambio.MANDIBULA.size
      for (k in 0 until Intercambio.N_CUELLO) {
        // donde la foto no tiene cuello (transparente o fuera), la uv de la mandíbula: nunca estirar el borde de la foto
        val x = cu[2 * k].roundToInt(); val y = cu[2 * k + 1].roundToInt()
        val opaco = x in 0 until lienzo.ancho && y in 0 until lienzo.alto && (final[y * lienzo.ancho + x] ushr 24) >= 200
        if (!opaco && k >= nm) { cu[2 * k] = cu[2 * (k % nm)]; cu[2 * k + 1] = cu[2 * (k % nm) + 1] }
      }
      for (k in 0 until Intercambio.N_CUELLO) { cu[2 * k] = (cu[2 * k] / lienzo.ancho).coerceIn(0f, 1f); cu[2 * k + 1] = (cu[2 * k + 1] / lienzo.alto).coerceIn(0f, 1f) }
      return TexturaLista(nuevo, color, Intercambio.uvs(lienzo.puntos, lienzo.ancho, lienzo.alto)).also {
        it.nuca = bmpNuca
        it.apertura = Intercambio.aperturaOjos(lienzo.puntos)
        it.uvCuello = if (recortada != null) cu else null // sin segmentación no hay cuello de la foto en la textura
        it.uvFoto = floatArrayOf(izq / lienzo.ancho, arr / lienzo.alto, w.toFloat() / lienzo.ancho, hh.toFloat() / lienzo.alto)
      }
    } catch (t: Throwable) {
      Log.w(TAG, "head texture failed: ${t.javaClass.simpleName}")
      // Nunca la foto con su fondo (revisión experta): sin textura preparada, sin avatar.
      if (!b.isRecycled) b.recycle()
      return null
    }
  }

  private fun limpiar() {
    if (glListo || dpy != EGL14.EGL_NO_DISPLAY) {
      try { hacerActual(sPbuf) } catch (_: Throwable) {}
    }
    if (glListo) {
      try {
        liberarCamara()
        liberarAvatarGl()
        borrarTextura(texBoca); texBoca = 0
        borrarTextura(texDientes); texDientes = 0
        liberarFondo()
        capaCuerpo?.let { try { it.liberar() } catch (_: Throwable) {} }; capaCuerpo = null
        pFondo?.let { GLES20.glDeleteProgram(it.id) }
        pPlaca?.let { GLES20.glDeleteProgram(it.id) }
        pOes?.let { GLES20.glDeleteProgram(it.id) }
        pMalla?.let { GLES20.glDeleteProgram(it.id) }
      } catch (_: Throwable) {}
    } else {
      stCam?.release(); surfCam?.release()
      retiradas.forEach { try { it.first.release(); it.second.release() } catch (_: Throwable) {} }
      retiradas.clear()
    }
    stCam = null; surfCam = null
    pOes = null; pMalla = null; pFondo = null; pPlaca = null; glListo = false
    if (dpy != EGL14.EGL_NO_DISPLAY) {
      EGL14.eglMakeCurrent(dpy, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
      actual = null
      for (s in arrayOf(sPrev, sRec, sPbuf)) if (s != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(dpy, s)
      sPrev = EGL14.EGL_NO_SURFACE; sRec = EGL14.EGL_NO_SURFACE; sPbuf = EGL14.EGL_NO_SURFACE
      if (ctx != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(dpy, ctx)
      ctx = EGL14.EGL_NO_CONTEXT
      EGL14.eglReleaseThread()
      EGL14.eglTerminate(dpy)
      dpy = EGL14.EGL_NO_DISPLAY
    }
    objPrev = null; objRec = null; alPintar = null
  }

  // ---------------------------------------------------------------- un fotograma

  private fun pintarFrame(st: SurfaceTexture) {
    if (!glListo) return
    try {
      asegurarContexto()
      st.updateTexImage()
      st.getTransformMatrix(matSt)
      calcularLogico()
      calcularMatriz()
      calcularPlan()
      try {
        prepararFondo(st.timestamp)
      } catch (t: Throwable) {
        // nunca tumba el pintado: sin anillo ni máscara, la cámara directa como antes
        Log.w(TAG, "background pass disabled: ${t.javaClass.simpleName} ${t.message}")
        liberarFondo(); pFondo = null; huecoPintar = -1
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
      }

      if (sPrev != EGL14.EGL_NO_SURFACE && hacerActual(sPrev)) {
        var w = consultar(sPrev, EGL14.EGL_WIDTH); var hh = consultar(sPrev, EGL14.EGL_HEIGHT)
        if (w <= 0) w = prevAncho
        if (hh <= 0) hh = prevAlto
        if (w > 0 && hh > 0) {
          dibujarEscena(w, hh, frontal)
          if (!EGL14.eglSwapBuffers(dpy, sPrev)) soltarSiMuerta(true)
        }
      }
      if (sRec != EGL14.EGL_NO_SURFACE && hacerActual(sRec)) {
        dibujarEscena(ANCHO_SALIDA, ALTO_SALIDA, recEspejar, grabando = true)
        val pts = System.nanoTime()
        EGLExt.eglPresentationTimeANDROID(dpy, sRec, pts)
        if (EGL14.eglSwapBuffers(dpy, sRec)) alPintar?.invoke(pts) else soltarSiMuerta(false)
      }
      contarFps()
    } catch (t: Throwable) {
      if (!errorDeFotogramaAvisado) {
        errorDeFotogramaAvisado = true
        fallo(t)
      }
    }
  }

  private fun consultar(s: EGLSurface, que: Int): Int {
    dim[0] = 0
    EGL14.eglQuerySurface(dpy, s, que, dim, 0)
    return dim[0]
  }

  /** Si un swap falla porque la superficie ya no existe (vista destruida), se descarta sin tumbar el motor. */
  private fun soltarSiMuerta(vistaPrevia: Boolean) {
    val e = EGL14.eglGetError()
    if (e == EGL14.EGL_BAD_SURFACE || e == EGL14.EGL_BAD_NATIVE_WINDOW) {
      if (vistaPrevia) { destruir(sPrev); sPrev = EGL14.EGL_NO_SURFACE; objPrev = null }
      else { destruir(sRec); sRec = EGL14.EGL_NO_SURFACE; objRec = null }
    } else if (e == EGL14.EGL_CONTEXT_LOST) {
      throw ErrorAvatar(CodigoError.NO_SOPORTADO, "egl context lost")
    }
  }

  private fun contarFps() {
    cuadros++
    val ahora = System.nanoTime()
    val dt = ahora - tFps
    if (dt >= 1_000_000_000L) {
      fpsMedido = cuadros * 1e9f / dt
      cuadros = 0
      tFps = ahora
    }
  }

  /** Tamaño lógico = fotograma derecho de la detección; si aún no hay, el buffer de la cámara girado. */
  private fun calcularLogico() {
    val e = estado.get()
    val par = (((rotacion % 360) + 360) % 360) / 90 % 2 == 0
    val rw = if (par) bufAncho else bufAlto
    val rh = if (par) bufAlto else bufAncho
    if (e != null && e.ancho > 0 && e.alto > 0) { lw = e.ancho; lh = e.alto }
    else if (rw > 0 && rh > 0) { lw = rw; lh = rh }
    else { lw = ANCHO_SALIDA; lh = ALTO_SALIDA }
    if (lw != lwFondo || lh != lhFondo) {
      lwFondo = lw; lhFondo = lh
      fondoArr[0] = 0f; fondoArr[1] = 0f
      fondoArr[2] = lw.toFloat(); fondoArr[3] = 0f
      fondoArr[4] = 0f; fondoArr[5] = lh.toFloat()
      fondoArr[6] = lw.toFloat(); fondoArr[7] = lh.toFloat()
      bFondo.cargar(fondoArr)
    }
  }

  /**
   * u_matTex = SurfaceTexture.getTransformMatrix() ∘ giro(−rotación) ∘ recorte center-crop, en coordenadas 2D:
   * (u, v) del cuadro de salida (v hacia abajo) → v hacia arriba → giro antihorario `rotacion` alrededor de 0,5
   * (deshace el giro horario que pide CameraX) → matriz del SurfaceTexture.
   */
  private fun calcularMatriz() {
    val r = recorteCam
    val rec = if (r[2] > r[0] && r[3] > r[1] && bufAncho > 0 && bufAlto > 0)
      MapeoCamara.recorteValido(r[0], r[1], r[2], r[3], bufAncho, bufAlto) else null
    // Sin la matriz del SurfaceTexture: puede traer ya la orientación de la cámara (hasCameraTransform) y se giraba
    // dos veces (prueba real b1e69b3e). Misma geometría que el detector (MapeoCamara.matrizBuffer).
    if (rotFondo < 0) rotFondo = if (rotAnalisis >= 0) rotAnalisis else rotacion
    MapeoCamara.matrizBuffer(bufAncho, bufAlto, rotFondo, lw, lh, rec, matTex, espejoFondo)
    if (!matStRegistrada) {
      matStRegistrada = true
      Log.i(TAG, "surface texture matrix ${matSt.take(2)} ${matSt.slice(4..5)} ${matSt.slice(12..13)} previewRot=$rotacion analysisRot=$rotAnalisis background=$rotFondo buf=${bufAncho}x$bufAlto crop=${rec?.toList()}")
    }
  }
  private var matStRegistrada = false

  // ---------------------------------------------------------------- persona real: anillo, máscara y placa

  /**
   * Una vez por fotograma de cámara, antes de pintar en las superficies:
   *  1. copia la cámara al anillo y elige el hueco con la marca de tiempo de los puntos (R8);
   *  2. si llegó una segmentación nueva, construye la máscara de la cabeza real (MascaraDeCabeza) y la sube;
   *  3. suma a la placa del fondo los píxeles de fondo seguro del fotograma de esa segmentación.
   */
  private fun prepararFondo(tsCam: Long) {
    val oes = pOes
    val pl = pPlaca
    if (pFondo == null || pl == null || oes == null || texOes == 0) { huecoPintar = -1; return }
    if (anilloW != lw || anilloH != lh) {
      liberarFondo()
      if (!crearFondo(lw, lh)) { liberarFondo(); pFondo = null; huecoPintar = -1; return }
    }
    if (placaFrontal != frontal) {
      // otra cámara: la placa del fondo ya no vale
      placaFrontal = frontal
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboPlaca)
      GLES20.glClearColor(0f, 0f, 0f, 0f)
      GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
      java.util.Arrays.fill(tsAnillo, 0L)
    }
    // 1) cámara → anillo
    val i = (ultimoAnillo + 1) % N_ANILLO
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboAnillo[i])
    GLES20.glViewport(0, 0, lw, lh)
    GLES20.glDisable(GLES20.GL_BLEND)
    dibujarCamaraDirecta(oes, 1f)
    GLES20.glEnable(GLES20.GL_BLEND)
    tsAnillo[i] = tsCam
    rotAnillo[i] = rotFondo; espAnillo[i] = espejoFondo
    ultimoAnillo = i
    val e = estado.get()
    val objetivo = e?.tiempoNs ?: 0L
    if (!relojesDistintos && objetivo != 0L && kotlin.math.abs(tsCam - objetivo) > 1_000_000_000L) {
      relojesDistintos = true
      Log.w(TAG, "camera and analysis timestamps use different clocks: painting the latest frame")
    }
    huecoPintar = if (relojesDistintos) i else MapeoCamara.elegirHueco(tsAnillo, i, objetivo)

    // 2) máscara del mismo instante que su segmentación (categorías y óvalo de sg.tiempoNs)
    var sg = segPend.get()
    // los puntos de ese fotograma llegan después que su segmentación (la cara es asíncrona): se espera hasta 100 ms
    if (sg != null && puntosDe(sg.tiempoNs) == null && ultimoDelHistorial() < sg.tiempoNs &&
      e != null && e.sinCara == 0 && tsCam - sg.tiempoNs < 100_000_000L) sg = null
    else if (sg != null) segPend.compareAndSet(sg, null)
    if (sg != null && sg.fondoMovido) {
      // la cámara se movió: lo acumulado del fondo ya no corresponde (revisión 32d87a12-3)
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboPlaca)
      GLES20.glClearColor(0f, 0f, 0f, 0f)
      GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
    }
    if (sg != null) comprobarOrientacion(sg, oes)
    if (sg != null) {
      segUlt = sg
      subirMascara(sg, e)
      // 3) placa: solo con el fotograma de esa segmentación (si ya no está en el anillo, no se arriesga)
      val h = if (relojesDistintos) i else MapeoCamara.elegirHueco(tsAnillo, -1, sg.tiempoNs)
      if (!mascEmergencia && h >= 0 && (relojesDistintos || kotlin.math.abs(tsAnillo[h] - sg.tiempoNs) <= MapeoCamara.TOLERANCIA_NS)) {
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboPlaca)
        GLES20.glViewport(0, 0, LADO_PLACA_X, LADO_PLACA_Y)
        GLES20.glUseProgram(pl.id)
        GLES20.glUniform2f(pl.res, lw.toFloat(), lh.toFloat())
        GLES20.glUniform1f(pl.espejo, 1f)
        GLES20.glUniform1i(pl.tex, 0)
        GLES20.glUniform1i(pl.masc, 1)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texMasc)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texAnillo[h])
        // caducidad (revisión 3b1d13e4-2): lo visto hace rato pesa menos; con el teléfono en la mano el fondo cambia
        GLES20.glBlendFunc(GLES20.GL_ZERO, GLES20.GL_CONSTANT_ALPHA)
        GLES20.glBlendColor(0f, 0f, 0f, CADUCIDAD_PLACA)
        GLES20.glUniform1f(pl.alfa, 0f)
        trazar(bFondo, bQuadUv, bUnos, bQuadIdx, 6)
        GLES20.glBlendFunc(GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA)
        GLES20.glUniform1f(pl.alfa, 0.3f)
        trazar(bFondo, bQuadUv, bUnos, bQuadIdx, 6)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texPlaca)
        GLES20.glGenerateMipmap(GLES20.GL_TEXTURE_2D)
      }
    }
    // máscara caducada con avatar pintándose: la de emergencia (óvalo de ahora muy dilatado); nunca la cámara sin tapar
    if (av != null && modo == ModoAvatar.AVATAR && e?.puntos != null && Composicion.caraCubierta(e.sinCara) &&
      (texMasc == 0 || System.nanoTime() - mascNs >= edadMaxMascara())) {
      subirEmergencia(e)
    }
    // llevar la máscara al fotograma pintado: similitud del óvalo de la segmentación al de ahora
    val os = ovaloSeg
    val U = e?.puntos
    if (os != null && U != null && !mascEmergencia && Composicion.caraCubierta(e.sinCara)) {
      for (j in 0 until Geometria.N_OVALO) { val k = Geometria.OVALO[j]; ovaloAhora[2 * j] = U[2 * k]; ovaloAhora[2 * j + 1] = U[2 * k + 1] }
      MapeoCamara.similitud(ovaloAhora, os, simMasc) // ahora → instante de la máscara
      MapeoCamara.matrizDeMascara(simMasc, lw, lh, matMasc)
    } else {
      MapeoCamara.matrizDeMascara(null, lw, lh, matMasc)
    }
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
  }

  /**
   * Red de seguridad de la orientación (prueba real b1e69b3e): al arrancar (cada 300 ms hasta verificarla) y luego
   * cada 2 s, el fotograma del anillo del instante de la segmentación se reduce a 72×128, se lee (≈ 37 KB) y se
   * compara con la miniatura del análisis en los 4 giros (MapeoCamara.mejorGiro). Con un desajuste claro se corrige;
   * mientras no esté verificada, la grabación va en negro. Un resultado dudoso (escena lisa) no cambia nada.
   */
  private fun comprobarOrientacion(sg: SegmentacionDePersona, oes: Prog) {
    val mini = sg.mini ?: return
    val ahora = System.nanoTime()
    if (ahora - comprobadaNs < (if (orientacionVerificada) 2_000_000_000L else 300_000_000L)) return
    val h = if (relojesDistintos) ultimoAnillo else MapeoCamara.elegirHueco(tsAnillo, -1, sg.tiempoNs)
    if (h < 0 || (!relojesDistintos && kotlin.math.abs(tsAnillo[h] - sg.tiempoNs) > MapeoCamara.TOLERANCIA_NS)) return
    val fo = pFondo ?: return
    comprobadaNs = ahora
    try {
      comprobarOrientacion0(sg, mini, h, fo)
    } finally {
      // nada del estado GL de la comprobación se queda puesto
      GLES20.glEnable(GLES20.GL_BLEND)
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
    }
  }

  private fun comprobarOrientacion0(sg: SegmentacionDePersona, mini: FloatArray, h: Int, fo: Prog) {
    if (fboMini == 0) {
      val t = IntArray(1); GLES20.glGenTextures(1, t, 0); texMini = t[0]
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texMini)
      parametrosLineales(false)
      GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, MINI_LADO_X, MINI_LADO_Y, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
      val f = IntArray(1); GLES20.glGenFramebuffers(1, f, 0); fboMini = f[0]
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboMini)
      GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, texMini, 0)
    }
    // el anillo se guarda con v volteada: el programa de la placa lo pinta derecho (sin máscara: alfa 1 en todo)
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboMini)
    GLES20.glViewport(0, 0, MINI_LADO_X, MINI_LADO_Y)
    GLES20.glDisable(GLES20.GL_BLEND)
    GLES20.glUseProgram(fo.id)
    GLES20.glUniform2f(fo.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(fo.espejo, 1f)
    GLES20.glUniform1i(fo.tex, 0)
    GLES20.glUniform1f(fo.conMasc, 0f)
    GLES20.glUniform4f(fo.hud, 0f, 0f, 0f, 0f)
    GLES20.glUniform4f(fo.ovaloEm, 0f, 0f, 0f, 0f)
    GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texAnillo[h])
    trazar(bFondo, bQuadUv, bUnos, bQuadIdx, 6)
    GLES20.glEnable(GLES20.GL_BLEND)
    miniBuf.clear()
    GLES20.glReadPixels(0, 0, MINI_LADO_X, MINI_LADO_Y, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, miniBuf)
    val mw = MascaraDeCabeza.MINI_W; val mh = MascaraDeCabeza.MINI_H
    val kx = MINI_LADO_X / mw; val ky = MINI_LADO_Y / mh
    java.util.Arrays.fill(miniPintado, 0f)
    for (y in 0 until MINI_LADO_Y) for (x in 0 until MINI_LADO_X) {
      val o = 4 * (y * MINI_LADO_X + x)
      val l = 0.299f * (miniBuf.get(o).toInt() and 0xff) + 0.587f * (miniBuf.get(o + 1).toInt() and 0xff) + 0.114f * (miniBuf.get(o + 2).toInt() and 0xff)
      val yl = MINI_LADO_Y - 1 - y // glReadPixels empieza por abajo
      miniPintado[(yl / ky) * mw + x / kx] += l / (kx * ky)
    }
    val r = recorteCam
    val rec = if (r[2] > r[0] && r[3] > r[1] && bufAncho > 0 && bufAlto > 0) MapeoCamara.recorteValido(r[0], r[1], r[2], r[3], bufAncho, bufAlto) else null
    val o = MapeoCamara.mejorGiro(miniPintado, mini, mw, mh, bufAncho, bufAlto, rec, rotAnillo[h], espAnillo[h], lw, lh)
    val bien = MapeoCamara.verificada(o, rotAnillo[h], espAnillo[h])
    if (bien) {
      if (!orientacionVerificada) {
        Log.i(TAG, "background orientation verified rot=${rotAnillo[h]} mirror=${espAnillo[h]} err=${"%.2f".format(o.error)}/${"%.2f".format(o.segundo)}")
        orientacionVerificada = true
        alVerificar?.invoke(true)
      }
    } else if (o.clara) {
      val c = MapeoCamara.corregir(rotFondo, espejoFondo, o)
      Log.w(TAG, "background orientation mismatch: painted rot=${rotAnillo[h]} mirror=${espAnillo[h]} measured rot=${o.giro} mirror=${o.espejo} err=${"%.2f".format(o.error)}/${"%.2f".format(o.segundo)}: corrected")
      rotFondo = c.first; espejoFondo = c.second
      if (orientacionVerificada) alVerificar?.invoke(false)
      orientacionVerificada = false
      comprobadaNs = 0L
    }
    // dudoso: nada cambia (una escena lisa no basta para decidir)
  }

  private fun mascaraFresca(edadNs: Long = edadMaxMascara()): Boolean = texMasc != 0 && System.nanoTime() - mascNs < edadNs

  private fun subirMascara(sg: SegmentacionDePersona, e: EstadoDeCara?, ptsFijos: FloatArray? = null, extraFijo: Int = 0) {
    val w = sg.ancho; val h = sg.alto
    val n = w * h
    if (sg.categorias.size < n || n == 0) return
    if (mascBytes.size != 2 * n) {
      mascBytes = ByteArray(2 * n)
      mascBuf = ByteBuffer.allocateDirect(2 * n).order(ByteOrder.nativeOrder())
    }
    val kx = w.toFloat() / lw.coerceAtLeast(1); val ky = h.toFloat() / lh.coerceAtLeast(1)
    // los puntos DEL INSTANTE de la segmentación (historial); si no están, ninguno: se tapa la cabeza segmentada
    // conectada a la última cara (nunca categorías de antes con el óvalo de ahora)
    if (ptsFijos != null) {
      MascaraDeCabeza.construir(sg.categorias, w, h, ptsFijos, mascBytes, extraFijo, null)
      subirBytes(w, h)
      return
    }
    val Useg = puntosDe(sg.tiempoNs)
    val pts = Useg?.let { u -> FloatArray(2 * Geometria.N_CARA) { k -> u[k] * (if (k % 2 == 0) kx else ky) } }
    // dilatación extra por el movimiento hasta el fotograma pintado
    var extra = 1
    val U = e?.puntos
    if (Useg != null && U != null) {
      val d = hypot((U[2 * 1] - Useg[2 * 1]) * kx, (U[2 * 1 + 1] - Useg[2 * 1 + 1]) * ky)
      extra += kotlin.math.ceil(d).toInt().coerceAtMost(12)
    }
    if (pielBytes.size != n) { pielBytes = ByteArray(n); pielBuf = ByteBuffer.allocateDirect(n).order(ByteOrder.nativeOrder()) }
    val cab = MascaraDeCabeza.construir(sg.categorias, w, h, pts, mascBytes, extra, ultimaCara, pielBytes)
    subirPiel(w, h)
    mascEmergencia = false
    if (Useg != null) {
      ovaloSeg = FloatArray(2 * Geometria.N_OVALO) { j -> Useg[2 * Geometria.OVALO[j / 2] + j % 2] }
      ultimaCara = floatArrayOf(Useg[2 * 1] * kx, Useg[2 * 1 + 1] * ky)
      if (cab != null) {
        refCabeza = cab; refU = Useg.copyOf()
        // relleno radial centrado en la cabeza segmentada (pelo incluido), no en el óvalo de la cara
        var ox = 0f; var oy = 0f
        for (k in Geometria.OVALO) { ox += Useg[2 * k]; oy += Useg[2 * k + 1] }
        ox /= Geometria.N_OVALO; oy /= Geometria.N_OVALO
        desplCabezaU = (cab.cx / w - ox / lw.coerceAtLeast(1)).coerceIn(-0.2f, 0.2f)
        desplCabezaV = (cab.cy / h - oy / lh.coerceAtLeast(1)).coerceIn(-0.2f, 0.2f)
      }
      cabezaPerdida = null
    } else {
      ovaloSeg = null
      cabezaPerdida = cab
    }
    subirBytes(w, h)
  }

  private fun subirPiel(w: Int, h: Int) {
    val b = pielBuf ?: return
    b.clear(); b.put(pielBytes); b.position(0)
    GLES20.glPixelStorei(GLES20.GL_UNPACK_ALIGNMENT, 1)
    if (texPiel == 0) { val t = IntArray(1); GLES20.glGenTextures(1, t, 0); texPiel = t[0] }
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texPiel)
    parametrosLineales(false)
    GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_LUMINANCE, w, h, 0, GLES20.GL_LUMINANCE, GLES20.GL_UNSIGNED_BYTE, b)
    GLES20.glPixelStorei(GLES20.GL_UNPACK_ALIGNMENT, 4)
  }

  /** Textura 1×1 a cero (para un sampler que no debe aportar nada). */
  private var texCero = 0
  private fun texVacia(): Int {
    if (texCero == 0) {
      val t = IntArray(1); GLES20.glGenTextures(1, t, 0); texCero = t[0]
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texCero)
      parametrosLineales(false)
      val b = ByteBuffer.allocateDirect(4)
      GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, 1, 1, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, b)
    }
    return texCero
  }

  private fun subirBytes(w: Int, h: Int) {
    MascaraDeCabeza.suavizarBorde(mascBytes, w, h)
    val b = mascBuf!!
    b.clear(); b.put(mascBytes); b.position(0)
    GLES20.glPixelStorei(GLES20.GL_UNPACK_ALIGNMENT, 1)
    if (texMasc == 0 || mascW != w || mascH != h) {
      borrarTextura(texMasc)
      val t = IntArray(1)
      GLES20.glGenTextures(1, t, 0)
      texMasc = t[0]; mascW = w; mascH = h
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texMasc)
      parametrosLineales(false)
      GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_LUMINANCE_ALPHA, w, h, 0, GLES20.GL_LUMINANCE_ALPHA, GLES20.GL_UNSIGNED_BYTE, b)
    } else {
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texMasc)
      GLES20.glTexSubImage2D(GLES20.GL_TEXTURE_2D, 0, 0, 0, w, h, GLES20.GL_LUMINANCE_ALPHA, GLES20.GL_UNSIGNED_BYTE, b)
    }
    GLES20.glPixelStorei(GLES20.GL_UNPACK_ALIGNMENT, 4)
    mascNs = System.nanoTime()
  }

  /** Máscara de emergencia: el óvalo de ahora dilatado 0,6 radios, sin categorías (no alimenta la placa). */
  private fun subirEmergencia(e: EstadoDeCara) {
    val U = e.puntos ?: return
    val w = if (mascW > 0) mascW else ANCHO_SEGMENTACION
    val h = if (mascH > 0) mascH else Math.max(1, Math.round(lh.toFloat() * w / lw.coerceAtLeast(1)))
    val kx = w.toFloat() / lw.coerceAtLeast(1); val ky = h.toFloat() / lh.coerceAtLeast(1)
    val pts = FloatArray(2 * Geometria.N_CARA) { k -> U[k] * (if (k % 2 == 0) kx else ky) }
    var r = 0.0
    var cx = 0.0; var cy = 0.0
    for (k in Geometria.OVALO) { cx += pts[2 * k]; cy += pts[2 * k + 1] }
    cx /= Geometria.N_OVALO; cy /= Geometria.N_OVALO
    for (k in Geometria.OVALO) r += hypot(pts[2 * k] - cx, pts[2 * k + 1] - cy)
    r /= Geometria.N_OVALO
    subirMascara(SegmentacionDePersona(0L, w, h, ByteArray(w * h)), null, pts, (0.6 * r).roundToInt())
    mascEmergencia = true
    ovaloSeg = null
  }

  private fun parametrosLineales(mip: Boolean) {
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, if (mip) GLES20.GL_LINEAR_MIPMAP_LINEAR else GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
  }

  /** Textura RGBA w × h con su framebuffer. null si el framebuffer no queda completo. */
  private fun texturaConFbo(w: Int, h: Int, mip: Boolean): IntArray? {
    val t = IntArray(1); val f = IntArray(1)
    GLES20.glGenTextures(1, t, 0)
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, t[0])
    parametrosLineales(mip)
    GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, w, h, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
    if (mip) GLES20.glGenerateMipmap(GLES20.GL_TEXTURE_2D)
    GLES20.glGenFramebuffers(1, f, 0)
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, f[0])
    GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, t[0], 0)
    val ok = GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) == GLES20.GL_FRAMEBUFFER_COMPLETE
    if (ok) { GLES20.glClearColor(0f, 0f, 0f, 0f); GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT) }
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
    if (!ok) {
      GLES20.glDeleteFramebuffers(1, f, 0); GLES20.glDeleteTextures(1, t, 0)
      return null
    }
    return intArrayOf(t[0], f[0])
  }

  private fun crearFondo(w: Int, h: Int): Boolean {
    for (i in 0 until N_ANILLO) {
      val tf = texturaConFbo(w, h, false) ?: return false
      texAnillo[i] = tf[0]; fboAnillo[i] = tf[1]; tsAnillo[i] = 0L
    }
    val pl = texturaConFbo(LADO_PLACA_X, LADO_PLACA_Y, true) ?: return false
    texPlaca = pl[0]; fboPlaca = pl[1]
    anilloW = w; anilloH = h; ultimoAnillo = 0; placaFrontal = frontal
    return true
  }

  private fun liberarFondo() {
    for (i in 0 until N_ANILLO) {
      if (fboAnillo[i] != 0) GLES20.glDeleteFramebuffers(1, intArrayOf(fboAnillo[i]), 0)
      borrarTextura(texAnillo[i]); texAnillo[i] = 0; fboAnillo[i] = 0; tsAnillo[i] = 0L
    }
    if (fboPlaca != 0) GLES20.glDeleteFramebuffers(1, intArrayOf(fboPlaca), 0)
    borrarTextura(texPlaca); texPlaca = 0; fboPlaca = 0
    borrarTextura(texMasc); texMasc = 0; mascW = 0; mascH = 0
    borrarTextura(texPiel); texPiel = 0; borrarTextura(texCero); texCero = 0
    if (fboMini != 0) GLES20.glDeleteFramebuffers(1, intArrayOf(fboMini), 0)
    borrarTextura(texMini); texMini = 0; fboMini = 0
    borrarTextura(texHud); texHud = 0
    anilloW = 0; anilloH = 0; huecoPintar = -1; placaFrontal = null
  }

  // ---------------------------------------------------------------- avatar: qué pintar

  private fun calcularPlan() {
    plan = PLAN_NADA
    val a = av ?: return
    if (texAv == 0) return
    val e = estado.get() ?: return
    val U0 = e.puntos ?: return
    // Cara perdida (mano, giro brusco, fuera de cuadro): el avatar SIGUE en la última postura durante el margen de
    // Composicion.caraCubierta, para que la cara real no asome; el seguimiento conserva U y gestos mientras tanto.
    sinCaraPlan = e.sinCara
    if (modo == ModoAvatar.OFF) return
    var U = U0
    var bs = e.blendshapes
    soloPelo = false
    if (!Composicion.caraCubierta(e.sinCara)) {
      // Revisión 5971d517-1: con la máscara vigente nunca una persona sin cabeza. El avatar sigue en su última
      // postura, llevado a la cabeza segmentada de ahora (centro y anchura frente a los de la última cara vista).
      val ref = refCabeza; val ru = refU; val cp = cabezaPerdida
      if (ref == null || ru == null || cp == null || !mascaraFresca(edadMaxMascara()) || mascEmergencia) return
      val sc = (cp.ancho / ref.ancho).coerceIn(0.7f, 1.4f)
      val kx = lw.toFloat() / mascW.coerceAtLeast(1); val ky = lh.toFloat() / mascH.coerceAtLeast(1)
      for (k in 0 until Geometria.N_CARA) {
        uPerdida[2 * k] = cp.cx * kx + (ru[2 * k] - ref.cx * kx) * sc
        uPerdida[2 * k + 1] = cp.cy * ky + (ru[2 * k + 1] - ref.cy * ky) * sc
      }
      U = uPerdida
      bs = emptyMap()
      soloPelo = Intercambio.deEspaldas(cp.fraccionCara)
      sinCaraPlan = 0
    }
    when (a) {
      is AvatarPreparadoNativo.Malla -> {
        val bp = bP ?: return
        // Malla foto → cámara: la cara en los puntos en vivo (misma escala, posición y giro), anillos con forma de cabeza.
        Intercambio.posiciones(U, posV, escala, tmpV)
        // sin gestos (cara perdida) no se toca la base
        val cDer = if (bs.isEmpty()) 0f else parpDer.cierre(bs["eyeBlinkRight"] ?: 0f)
        val cIzq = if (bs.isEmpty()) 0f else parpIzq.cierre(bs["eyeBlinkLeft"] ?: 0f)
        // apertura base de la foto con las variaciones de la persona encima (no el parpadeo, que va después)
        aperturaFoto?.let { af ->
          val vivo = Intercambio.aperturaOjos(posV)
          objetivoOjos[0] = if (bs.isEmpty()) af[0] else aperDer.objetivo(vivo[0], af[0], cDer)
          objetivoOjos[1] = if (bs.isEmpty()) af[1] else aperIzq.objetivo(vivo[1], af[1], cIzq)
          Intercambio.abrirComoLaFoto(posV, objetivoOjos)
        }
        // párpado cerrado: con el contorno del ojo ANTES de cerrarlo
        Intercambio.parpado(posV, Geometria.CONTORNO_DER, parpArr[0]); Intercambio.parpado(posV, Geometria.CONTORNO_IZQ, parpArr[1])
        parpAlfa[0] = Intercambio.alfaParpado(cDer); parpAlfa[1] = Intercambio.alfaParpado(cIzq)
        bParp[0].cargar(parpArr[0]); bParp[1].cargar(parpArr[1])
        Intercambio.cerrarOjos(posV, cDer, cIzq)
        Intercambio.dientes(posV, dSup, dInf)
        Intercambio.cuello(posV, cuelloArr); bCuello.cargar(cuelloArr)
        // Cavidad: contorno interior de los labios + centro, y la tira entre el labio de arriba y el de abajo.
        var mx = 0.0; var my = 0.0
        for (i in Geometria.BOCA_INT.indices) {
          val k = Geometria.BOCA_INT[i]
          bocaArr[2 * i] = posV[2 * k]; bocaArr[2 * i + 1] = posV[2 * k + 1]
          mx += posV[2 * k]; my += posV[2 * k + 1]
        }
        bocaArr[2 * Geometria.BOCA_INT.size] = (mx / Geometria.BOCA_INT.size).toFloat()
        bocaArr[2 * Geometria.BOCA_INT.size + 1] = (my / Geometria.BOCA_INT.size).toFloat()
        val nL = Geometria.LABIO_INT_SUP.size
        for (j in 0 until nL) {
          val s = Geometria.LABIO_INT_SUP[j]; val b = Geometria.LABIO_INT_INF[j]
          cavArr[2 * j] = posV[2 * s]; cavArr[2 * j + 1] = posV[2 * s + 1]
          cavArr[2 * (nL + j)] = posV[2 * b]; cavArr[2 * (nL + j) + 1] = posV[2 * b + 1]
        }
        // Luz y color de la escena, con suavizado (sin saltos de un fotograma a otro).
        val obj = Composicion.tinte(e.colorCara, colorFoto)
        for (i in 0..2) tinteAct[i] = tinteAct[i] * 0.9f + obj[i] * 0.1f
        bp.cargar(posV)
        av?.let { m -> if (m is AvatarPreparadoNativo.Malla) {
          nTriFrente = Intercambio.deFrente(posV, m.triCabeza, triFrente)
          bTriFrente.cargar(triFrente)
        } }
        bDientesSup.cargar(dSup)
        bDientesInf.cargar(dInf)
        bCavidad.cargar(cavArr)
        bBoca.cargar(bocaArr)
        plan = PLAN_MALLA
      }
      // Una imagen sin cara detectable nunca se pega entera (R5): cargarAvatar ya no la carga; por si acaso, nada.
      is AvatarPreparadoNativo.Simple -> return
    }
  }

  /** Modo simple: port de pintarSimple() — el avatar entero como recorte que sigue la cara, con apertura de boca. */
  private fun calcularSimple(a: AvatarPreparadoNativo.Simple, U: FloatArray, bs: Map<String, Float>, guinada: Float) {
    var sumX = 0.0; var sumY = 0.0
    for (k in Geometria.OVALO) { sumX += U[2 * k]; sumY += U[2 * k + 1] }
    val cx = sumX / Geometria.OVALO.size
    val cy = sumY / Geometria.OVALO.size
    val anchoCara = hypot((U[2 * 454] - U[2 * 234]).toDouble(), (U[2 * 454 + 1] - U[2 * 234 + 1]).toDouble())
    val ang = atan2((U[2 * 263 + 1] - U[2 * 33 + 1]).toDouble(), (U[2 * 263] - U[2 * 33]).toDouble())
    val sx = 0.8 + 0.2 * cos(guinada * PI / 180.0)
    val w = anchoCara * 1.75 * escala
    val hh = w * a.alto / a.ancho
    val m = a.bocaY.toDouble()
    val baja = remap((bs["jawOpen"] ?: 0f).toDouble(), 0.04, 0.6) * hh * 0.13
    val co = cos(ang)
    val si = sin(ang)
    val yb = (m - 0.5) * hh

    planBoca = baja > 1.0
    if (planBoca) {
      cuadrilatero(qBoca, cx, cy, sx, co, si, -0.2 * w, yb - 0.012 * hh, 0.2 * w, yb + baja + 0.012 * hh)
      bQBoca.cargar(qBoca)
    }
    cuadrilatero(qSup, cx, cy, sx, co, si, -w / 2, -hh / 2, w / 2, yb)
    cuadrilatero(qInf, cx, cy, sx, co, si, -w / 2, yb + baja, w / 2, hh / 2 + baja)
    val mf = m.toFloat()
    uvSup[0] = 0f; uvSup[1] = 0f; uvSup[2] = 1f; uvSup[3] = 0f; uvSup[4] = 0f; uvSup[5] = mf; uvSup[6] = 1f; uvSup[7] = mf
    uvInf[0] = 0f; uvInf[1] = mf; uvInf[2] = 1f; uvInf[3] = mf; uvInf[4] = 0f; uvInf[5] = 1f; uvInf[6] = 1f; uvInf[7] = 1f
    bQSup.cargar(qSup); bQInf.cargar(qInf); bUvSup.cargar(uvSup); bUvInf.cargar(uvInf)
    planOvalo = a.recorteOvalo
  }

  /**
   * quad() de pintarSimple: tr(x, y) = [cx + (x·sx)·cos − y·sin, cy + (x·sx)·sin + y·cos] en las esquinas
   * sup-izq, sup-der, inf-izq, inf-der.
   */
  private fun cuadrilatero(
    q: FloatArray, cx: Double, cy: Double, sx: Double, co: Double, si: Double,
    x0: Double, y0: Double, x1: Double, y1: Double,
  ) {
    q[0] = (cx + (x0 * sx) * co - y0 * si).toFloat(); q[1] = (cy + (x0 * sx) * si + y0 * co).toFloat()
    q[2] = (cx + (x1 * sx) * co - y0 * si).toFloat(); q[3] = (cy + (x1 * sx) * si + y0 * co).toFloat()
    q[4] = (cx + (x0 * sx) * co - y1 * si).toFloat(); q[5] = (cy + (x0 * sx) * si + y1 * co).toFloat()
    q[6] = (cx + (x1 * sx) * co - y1 * si).toFloat(); q[7] = (cy + (x1 * sx) * si + y1 * co).toFloat()
  }

  // ---------------------------------------------------------------- dibujo

  /** Pinta la escena (fondo + avatar) en la superficie actual de tamaño vw×vh con center-crop del cuadro lógico. */
  private fun dibujarEscena(vw: Int, vh: Int, espejo: Boolean, grabando: Boolean = false) {
    val oes = pOes ?: return
    val mal = pMalla ?: return
    val esc = max(vw.toFloat() / lw, vh.toFloat() / lh)
    val pw = (lw * esc).roundToInt()
    val ph = (lh * esc).roundToInt()
    GLES20.glViewport((vw - pw) / 2, (vh - ph) / 2, pw, ph)
    GLES20.glClearColor(0f, 0f, 0f, 1f)
    GLES20.glClearDepthf(1f)
    GLES20.glDepthMask(true) // sin esto el glClear no borraría la profundidad
    GLES20.glDisable(GLES20.GL_DEPTH_TEST)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
    val signo = if (espejo) -1f else 1f

    // 2026-12-13 (dueño): en «Avatar» y «Solo cara» la escena real se ve completa y nítida; lo único que se cambia es
    // la cara. Lo que NUNCA sale es la cara real: mientras se pinta avatar (también en la última postura, durante el
    // margen de Composicion.caraCubierta) la cubre; fuera de eso la grabación va en negro.
    // PRIVACIDAD (auditoría correctiva, ronda 2): si no hay avatar que pintar —antes de la primera detección, cara
    // perdida más de 8 fotogramas, avatar sin cargar o inválido— la GRABACIÓN no lleva la cámara cruda: el fotograma
    // queda en negro. Si no, el MP4 de un Weël del Perfil Weë enseñaría la cara real de la persona en cuanto girara la
    // cabeza o tapara la cara. La vista previa sí sigue viendo la cámara (la persona se ve a sí misma); lo que sale
    // del teléfono, no. Única excepción: «Sin filtro» elegido a mano (ver soloNegroEnGrabacion).
    // Persona completa (revisión experta 1): con la máscara de la persona vigente la cabeza real se rellena con el fondo
    // aunque se haya perdido la cara, así que el negro queda solo cuando tampoco hay máscara.
    // grabando: como mucho 250 ms de máscara (u_matMasc no compensa la guiñada) y, pasados 150 ms, además el óvalo de
    // emergencia unido a ella solo para tapar (revisión 6c6398e9-3)
    val edadMax = if (grabando) minOf(edadMaxMascara(), MASCARA_GRABANDO_NS) else edadMaxMascara()
    val reforzar = grabando && System.nanoTime() - mascNs > MASCARA_GRABACION_NS
    val cubierto = (plan != PLAN_NADA && Composicion.caraCubiertaEnGrabacion(sinCaraPlan)) || (av != null && mascaraFresca(edadMax))
    if (grabando && soloNegroEnGrabacion(cubierto, modo, orientacionVerificada)) return

    // 1) fondo: cámara del mismo instante que los puntos, con la cabeza real rellenada por el fondo (si hay máscara)
    val fo = pFondo
    if (fo != null && huecoPintar >= 0) {
      // con avatar cargado (aunque se haya perdido la cara: entonces la máscara tapa toda cabeza segmentada)
      val tapar = modo == ModoAvatar.AVATAR && av != null && mascaraFresca(edadMax) && texPlaca != 0
      GLES20.glUseProgram(fo.id)
      GLES20.glUniform2f(fo.res, lw.toFloat(), lh.toFloat())
      GLES20.glUniform1f(fo.espejo, signo)
      GLES20.glUniform1i(fo.tex, 0)
      GLES20.glUniform1i(fo.masc, 1)
      GLES20.glUniform1i(fo.placa, 2)
      GLES20.glUniform1f(fo.conMasc, if (tapar) 1f else 0f)
      GLES20.glUniformMatrix3fv(fo.matMasc, 1, false, matMasc, 0)
      GLES20.glUniform1i(fo.mascPiel, 3)
      GLES20.glUniform2f(fo.pasoPiel, 4f / lw.coerceAtLeast(1), 4f / lh.coerceAtLeast(1))
      estado.get()?.puntos?.let { U ->
        var cx = 0f; var cy = 0f
        for (k in Geometria.OVALO) { cx += U[2 * k]; cy += U[2 * k + 1] }
        cx /= Geometria.N_OVALO; cy /= Geometria.N_OVALO
        var r = 0f
        for (k in Geometria.OVALO) r += hypot(U[2 * k] - cx, U[2 * k + 1] - cy)
        r /= Geometria.N_OVALO
        cabezaUv[0] = cx / lw.coerceAtLeast(1); cabezaUv[1] = cy / lh.coerceAtLeast(1); cabezaUv[2] = r / lh.coerceAtLeast(1)
      }
      GLES20.glUniform4f(fo.cabeza, cabezaUv[0] + desplCabezaU, cabezaUv[1] + desplCabezaV, cabezaUv[2], lw.toFloat() / lh.coerceAtLeast(1))
      GLES20.glUniform4f(fo.hud, 1f, 0.2f, 0.9f, if (hud && !grabando) 1f else 0f)
      GLES20.glUniform4f(fo.ovaloEm, cabezaUv[0], cabezaUv[1], cabezaUv[2], if (reforzar && tapar) 1f else 0f)
      val pm = estado.get()?.colorCara; val pa = colorFoto
      val recolor = tapar && pm != null && pa != null && texPiel != 0 && !mascEmergencia
      GLES20.glUniform3f(fo.pielMedia, pm?.get(0) ?: 0.5f, pm?.get(1) ?: 0.4f, pm?.get(2) ?: 0.35f)
      GLES20.glUniform3f(fo.pielAvatar, pa?.get(0) ?: 0.5f, pa?.get(1) ?: 0.4f, pa?.get(2) ?: 0.35f)
      GLES20.glActiveTexture(GLES20.GL_TEXTURE3)
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, if (recolor) texPiel else texVacia())
      GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, if (tapar) texMasc else 0)
      GLES20.glActiveTexture(GLES20.GL_TEXTURE2)
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, if (tapar) texPlaca else 0)
      GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texAnillo[huecoPintar])
      trazar(bFondo, bQuadUv, bUnos, bQuadIdx, 6)
    } else {
      dibujarCamaraDirecta(oes, signo)
    }

    // Punto de extensión del cuerpo (fase de ficha): entre el fondo y la cabeza del avatar. Hoy no hay ninguna capa.
    if (modo == ModoAvatar.AVATAR && plan != PLAN_NADA) {
      capaCuerpo?.let { c ->
        try { c.pintar(lw, lh, espejo, poseUlt.get(), segUlt) } catch (t: Throwable) { Log.w(TAG, "body layer failed: ${t.message}") }
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
      }
    }

    if (plan != PLAN_NADA) pintarAvatar(mal, signo)
    if (hud && !grabando) pintarHud(mal, signo)
  }

  /** HUD: 12 puntos de la cara (amarillo de Weë) sobre todo. Si no caen en la cara real, se ve al instante. */
  private fun pintarHud(mal: Prog, signo: Float) {
    val U = estado.get()?.puntos ?: return
    if (texHud == 0) {
      val b = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888); b.eraseColor(0xFFF5B731.toInt())
      texHud = subirTextura(b)
    }
    val lado = 0.008f * lh
    for ((j, k) in PUNTOS_HUD.withIndex()) {
      val x = U[2 * k]; val y = U[2 * k + 1]
      hudArr[8 * j] = x - lado; hudArr[8 * j + 1] = y - lado; hudArr[8 * j + 2] = x + lado; hudArr[8 * j + 3] = y - lado
      hudArr[8 * j + 4] = x - lado; hudArr[8 * j + 5] = y + lado; hudArr[8 * j + 6] = x + lado; hudArr[8 * j + 7] = y + lado
    }
    bHud.cargar(hudArr)
    GLES20.glUseProgram(mal.id)
    GLES20.glUniform2f(mal.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(mal.espejo, signo)
    GLES20.glUniform3f(mal.tinte, 1f, 1f, 1f)
    capa(texHud, bHud, bHudUv, bHudUnos, bHudIdx, 6 * PUNTOS_HUD.size, 1f, false)
  }

  private val hudArr = FloatArray(8 * PUNTOS_HUD.size)
  private val bHud = bufF(8 * PUNTOS_HUD.size)
  private val bHudUv = bufF(8 * PUNTOS_HUD.size).also { it.cargar(FloatArray(8 * PUNTOS_HUD.size) { 0.5f }) }
  private val bHudUnos = bufF(4 * PUNTOS_HUD.size).also { it.cargar(FloatArray(4 * PUNTOS_HUD.size) { 1f }) }
  private val bHudIdx = bufS(6 * PUNTOS_HUD.size).also { b ->
    b.cargar(ShortArray(6 * PUNTOS_HUD.size) { i -> val q = i / 6; val o = intArrayOf(0, 1, 2, 2, 1, 3)[i % 6]; (4 * q + o).toShort() })
  }

  private fun dibujarCamaraDirecta(oes: Prog, signo: Float) {
    GLES20.glUseProgram(oes.id)
    GLES20.glUniform2f(oes.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(oes.espejo, signo)
    GLES20.glUniform1i(oes.tex, 0)
    GLES20.glUniformMatrix4fv(oes.matTex, 1, false, matTex, 0)
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texOes)
    trazar(bFondo, bQuadUv, bUnos, bQuadIdx, 6)
  }

  private fun pintarAvatar(mal: Prog, signo: Float) {
    // 2) avatar
    GLES20.glUseProgram(mal.id)
    GLES20.glUniform2f(mal.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(mal.espejo, signo)
    GLES20.glUniform1i(mal.tex, 0)
    GLES20.glUniform2f(mal.texPx, texW.toFloat(), texH.toFloat())
    if (plan == PLAN_MALLA) GLES20.glUniform3f(mal.tinte, tinteAct[0], tinteAct[1], tinteAct[2])
    else GLES20.glUniform3f(mal.tinte, 1f, 1f, 1f)
    if (plan == PLAN_MALLA && soloPelo) {
      // de espaldas: la cabeza ENTERA con la textura de nuca (el óvalo es pelo); ni cara, ni boca, ni párpados
      capa(if (texNuca != 0) texNuca else texAv, bP!!, bUv!!, bAlfaAvatar!!, bTriFrente, nTriFrente, 1f, false)
    } else if (plan == PLAN_MALLA) {
      // 2) interior de la boca (debajo de todo): cavidad con lengua, dientes de abajo y de arriba. Fuera del hueco
      //    entre los labios los tapa la cara, que es opaca.
      // cuello provisional (revisión 3b1d13e4-4): debajo de todo, con la piel del cuello de la foto
      bUvCuello?.let { capa(texAv, bCuello, it, bAlfaCuello, idxCuello, nIdxCuello, 1f, false) }
      capa(texBoca, bBoca, bUvBoca, bUnos, idxBoca, 3 * Geometria.BOCA_INT.size, 1f, false)
      capa(texBoca, bCavidad, bUvCavidad, bUnos, idxDientes, 6 * (Geometria.LABIO_INT_SUP.size - 1), 1f, false)
      capa(texBoca, bBoca, bUvBoca, bUnos, bTriBoca!!, nTriBoca, 1f, false)
      val nIdxDientes = 6 * (Geometria.LABIO_INT_SUP.size - 1)
      capa(texDientes, bDientesInf, bUvDientes, bUnos, idxDientes, nIdxDientes, 0.85f, false)
      capa(texDientes, bDientesSup, bUvDientes, bUnos, idxDientes, nIdxDientes, 1f, false)
      // 3) la cara (y en «Avatar» la cabeza con su pelo) de la foto, sin profundidad: la malla ya está donde está la
      //    cara real; el último anillo funde en un borde estrecho.
      // Revisión experta E: en giros grandes los triángulos del lado lejano se pliegan y pueden tapar la nariz. Se
      // descartan en la CPU (Intercambio.deFrente, por el sentido en la imagen; sin depender del espejo de GL).
      capa(texAv, bP!!, bUv!!, bAlfaAvatar!!, bTriFrente, nTriFrente, 1f, false)
      // 4) párpados cerrados: la piel de la foto y encima la sombra del pliegue y las pestañas (revisión experta D)
      val idxParpN = 3 * Geometria.CONTORNO_DER.size
      for (i in 0..1) {
        val a = parpAlfa[i]
        if (a < 0.01f) continue
        capa(texAv, bParp[i], (if (i == 0) bUvParpDer else bUvParpIzq)!!, bUnos, idxParp, idxParpN, a, false)
        capa(texParp, bParp[i], bUvParp, bUnos, idxParp, idxParpN, a, false)
      }
    } else {
      if (planBoca) capa(texBoca, bQBoca, bQuadUv, bUnos, bQuadIdx, 6, 1f, false)
      capa(texAv, bQSup, bUvSup, bUnos, bQuadIdx, 6, 1f, planOvalo)
      capa(texAv, bQInf, bUvInf, bUnos, bQuadIdx, 6, 1f, planOvalo)
    }
  }

  private fun capa(
    tex: Int, pos: FloatBuffer, uv: FloatBuffer, alfa: FloatBuffer, idx: ShortBuffer, n: Int,
    alfaGlobal: Float, ovalo: Boolean, prof: FloatBuffer? = null,
  ) {
    val mal = pMalla ?: return
    if (n <= 0) return
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, tex)
    GLES20.glUniform1f(mal.alfa, alfaGlobal)
    GLES20.glUniform1f(mal.ovalo, if (ovalo) 1f else 0f)
    trazar(pos, uv, alfa, idx, n, prof)
  }

  /** `prof` = profundidad normalizada por vértice (atributo a_prof) o null = desactivado, valor constante 0. */
  private fun trazar(pos: FloatBuffer, uv: FloatBuffer, alfa: FloatBuffer, idx: ShortBuffer, n: Int, prof: FloatBuffer? = null) {
    GLES20.glVertexAttribPointer(0, 2, GLES20.GL_FLOAT, false, 0, pos)
    GLES20.glVertexAttribPointer(1, 2, GLES20.GL_FLOAT, false, 0, uv)
    GLES20.glVertexAttribPointer(2, 1, GLES20.GL_FLOAT, false, 0, alfa)
    if (prof != null) {
      GLES20.glEnableVertexAttribArray(3)
      GLES20.glVertexAttribPointer(3, 1, GLES20.GL_FLOAT, false, 0, prof)
    } else {
      GLES20.glDisableVertexAttribArray(3)
    }
    GLES20.glDrawElements(GLES20.GL_TRIANGLES, n, GLES20.GL_UNSIGNED_SHORT, idx)
  }

  // ---------------------------------------------------------------- utilidades de búferes

  private fun bufF(n: Int): FloatBuffer = ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
  private fun bufS(n: Int): ShortBuffer = ByteBuffer.allocateDirect(n * 2).order(ByteOrder.nativeOrder()).asShortBuffer()

  private fun FloatBuffer.cargar(src: FloatArray) { clear(); put(src, 0, src.size); position(0) }
  private fun ShortBuffer.cargar(src: ShortArray) { clear(); put(src, 0, src.size); position(0) }

  // ---------------------------------------------------------------- arranque (al final: todo lo de arriba ya existe)

  init {
    enGL { iniciarEgl() }
  }

  companion object {
    /**
     * ¿El fotograma GRABADO debe ir en negro? Sí, siempre que no se pinte avatar, salvo que la persona haya elegido
     * «Sin filtro» a mano. Pura y probada en MotorGLPrivacidadTest.
     */
    fun soloNegroEnGrabacion(hayAvatarPintado: Boolean, modo: ModoAvatar, orientacionVerificada: Boolean): Boolean =
      modo != ModoAvatar.OFF && (!hayAvatarPintado || !orientacionVerificada)

    private const val TAG = "AvatarGL"
    /** Lado mayor de la textura del avatar (de sobra para una cara a pantalla completa). */
    private const val LADO_TEXTURA = 1024
    private const val EGL_RECORDABLE_ANDROID = 0x3142
    private const val ESPERA_MS = 1500L
    private const val PLAN_NADA = 0
    private const val PLAN_MALLA = 1
    private const val PLAN_SIMPLE = 2
    private const val N_ANILLO = 4
    /** Edad máxima de la máscara para grabar sin cara (segmentación cada 2 fotogramas a 15–30 fps). */
    private const val MASCARA_GRABACION_NS = 150_000_000L
    private const val MASCARA_MAX_NS = 400_000_000L
    private const val MASCARA_GRABANDO_NS = 250_000_000L
    /** Frente, barbilla, nariz, comisuras de ojos y boca, labio, mejillas. */
    private val PUNTOS_HUD = intArrayOf(10, 152, 1, 33, 133, 362, 263, 61, 291, 13, 234, 454)
    /** Miniatura del fondo para la autocomprobación (se promedia a MINI_W × MINI_H en la CPU). */
    private const val MINI_LADO_X = 72
    private const val MINI_LADO_Y = 128
    /** Lo que queda de la placa del fondo en cada actualización (revisión 3b1d13e4-2). */
    private const val CADUCIDAD_PLACA = 0.97f
    /** Placa del fondo: potencia de dos (mipmaps en GLES 2), 9:16 aproximado. */
    private const val LADO_PLACA_X = 512
    private const val LADO_PLACA_Y = 1024
  }
}

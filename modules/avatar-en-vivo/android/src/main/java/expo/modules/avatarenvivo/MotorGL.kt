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

  private val estado = AtomicReference<EstadoDeCara?>(null)
  @Volatile private var modo = ModoAvatar.AVATAR
  @Volatile private var intensidad = 1.1f
  @Volatile private var escala = 1f
  @Volatile private var rotacion = 0
  @Volatile private var frontal = false
  @Volatile private var fpsMedido = 0f
  // Filtros gratis del Weël
  @Volatile private var retoque = 0f
  @Volatile private var fpsMaximo = FPS_SALIDA
  @Volatile private var conCalor = false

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
    // retoque (FRAG_OES_PIEL) y pase final (FRAG_POST); -1 en los programas que no los tienen (glUniform los ignora)
    val mascara = GLES20.glGetUniformLocation(id, "u_mascara")
    val retoque = GLES20.glGetUniformLocation(id, "u_retoque")
    val paso = GLES20.glGetUniformLocation(id, "u_paso")
    val rango = GLES20.glGetUniformLocation(id, "u_rango")
    val lut = GLES20.glGetUniformLocation(id, "u_lut")
    val lutN = GLES20.glGetUniformLocation(id, "u_lutN")
    val grano = GLES20.glGetUniformLocation(id, "u_grano")
    val vineta = GLES20.glGetUniformLocation(id, "u_vineta")
    val tiempo = GLES20.glGetUniformLocation(id, "u_tiempo")
  }
  private var pMalla: Prog? = null
  private var pOes: Prog? = null
  private var pOesPiel: Prog? = null
  private var pPost: Prog? = null

  /*
   * Filtros (2026-12). La escena (cámara + retoque + avatar + efectos en la cara) se pinta UNA vez por fotograma en
   * un FBO del tamaño lógico, sin espejo; después, el pase final (filtro de color, viñeta, grano) la lleva a cada
   * superficie —vista previa y codificador— con su recorte y su espejo, y encima van marco y stickers. Así lo que se
   * ve es lo que se graba, y el avatar se pinta una vez aunque se grabe.
   */
  private var fbo = 0
  private var texEscena = 0
  private var rbProf = 0
  private var fboAncho = 0
  private var fboAlto = 0
  private var fboMasc = 0
  private var texMasc = 0
  private var mascAncho = 0
  private var mascAlto = 0
  private var texLut = 0
  private var lutActiva = false
  private var granoFiltro = 0f
  private var vinetaFiltro = 0f
  private var texBlanco = 0
  private var texNegro = 0
  private var anchoCaraRetoque = 0f
  private var tUltimoPintado = 0L
  private val t0 = System.nanoTime()
  private class PiezaGl(val p: PiezaNativa, val tex: Int, val aspecto: Float)
  private var piezasGl: List<PiezaGl> = emptyList()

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
  private var texParp = 0
  private var texBoca = 0
  private var texW = 1
  private var texH = 1
  private var def: Deformador? = null
  private var bP: FloatBuffer? = null
  private var bUv: FloatBuffer? = null
  private var bAlfaCara: FloatBuffer? = null
  private var bAlfaCabeza: FloatBuffer? = null
  private var bZn: FloatBuffer? = null
  private var bUvParpDer: FloatBuffer? = null
  private var bUvParpIzq: FloatBuffer? = null
  private var bUvDientesSup: FloatBuffer? = null
  private var bUvDientesInf: FloatBuffer? = null
  private var bTriBoca: ShortBuffer? = null
  private var nTriBoca = 0
  // Triángulos de la cara (los primeros nTriCara índices) y de las tiras de anillos (el resto), de cada variante.
  private var bFaceDeCara: ShortBuffer? = null
  private var bAnilloDeCara: ShortBuffer? = null
  private var bFaceDeCabeza: ShortBuffer? = null
  private var bAnilloDeCabeza: ShortBuffer? = null
  private var nFaceDeCara = 0
  private var nAnilloDeCara = 0
  private var nFaceDeCabeza = 0
  private var nAnilloDeCabeza = 0
  // Modo «Avatar» (2026-12-13): cámara real completa + SOLO la cara de la foto con borde suave (Composicion).
  private var bAlfaAvatar: FloatBuffer? = null
  private var bAnilloDeAvatar: ShortBuffer? = null
  private var nAnilloDeAvatar = 0
  private var colorFoto: FloatArray? = null
  private val tinteAct = floatArrayOf(1f, 1f, 1f)
  private val giroVivo = DoubleArray(2)

  // T0 (avatar → neutro) cacheado
  private var generacion = Int.MIN_VALUE
  private var t0Base: Similitud? = null
  private var t0Esc: Similitud? = null
  private var t0Escala = Float.NaN

  // Qué pintar este fotograma (se calcula una vez y se pinta en cada superficie)
  private var plan = PLAN_NADA
  private var planCara = false
  private var planOvalo = false
  private var planBoca = false

  // Búferes directos reutilizados (arrays de vértices del lado cliente; sin VBO)
  private val bBoca = bufF(2 * (Geometria.BOCA_INT.size + 1))
  private val bParp = arrayOf(bufF(2 * (Geometria.CONTORNO_DER.size + 1)), bufF(2 * (Geometria.CONTORNO_IZQ.size + 1)))
  private val bUvBoca = bufF(CapasSinIA.UV_BOCA.size).also { it.cargar(CapasSinIA.UV_BOCA) }
  private val bUvParp = bufF(CapasSinIA.UV_PARPADO.size).also { it.cargar(CapasSinIA.UV_PARPADO) }
  private val idxBoca = Geometria.BOCA_INT.size.let { n -> bufS(3 * n).also { it.cargar(CapasSinIA.abanico(n)) } }
  private val idxParp = Geometria.CONTORNO_DER.size.let { n -> bufS(3 * n).also { it.cargar(CapasSinIA.abanico(n)) } }
  private val bDientesSup = bufF(4 * Geometria.LABIO_INT_SUP.size)
  private val bCavidad = bufF(4 * Geometria.LABIO_INT_SUP.size)
  private val bUvCavidad = bufF(CapasSinIA.UV_CAVIDAD.size).also { it.cargar(CapasSinIA.UV_CAVIDAD) }
  private val bDientesInf = bufF(4 * Geometria.LABIO_INT_SUP.size)
  private val idxDientes = Geometria.LABIO_INT_SUP.size.let { n -> bufS(6 * (n - 1)).also { it.cargar(CapasSinIA.tiraDeFilas(n)) } }
  private val bUnos = bufF(64).also { b -> b.cargar(FloatArray(64) { 1f }) }
  private val bQuadUv = bufF(8).also { it.cargar(floatArrayOf(0f, 0f, 1f, 0f, 0f, 1f, 1f, 1f)) }
  private val bQuadIdx = bufS(6).also { it.cargar(shortArrayOf(0, 1, 2, 2, 1, 3)) }
  private val bFondo = bufF(8)
  /** uv del FBO de la escena: su fila de arriba (y lógica 0) está en t = 1. */
  private val bQuadUvFbo = bufF(8).also { it.cargar(floatArrayOf(0f, 1f, 1f, 1f, 0f, 0f, 1f, 0f)) }
  private val qPieza = FloatArray(8)
  private val bPieza = bufF(8)
  // Máscara de la cara para el retoque: el óvalo en blanco y, encima, ojos, cejas y boca en negro (abanicos).
  private val mascBlanco = arrayOf(Geometria.OVALO)
  private val mascNegro: Array<IntArray> = arrayOf(
    Geometria.CONTORNO_DER, Geometria.CONTORNO_IZQ,
    Geometria.CEJAS.copyOfRange(0, 10), Geometria.CEJAS.copyOfRange(10, 20),
    Geometria.LABIO_EXT.copyOfRange(0, 11) + Geometria.LABIO_EXT.copyOfRange(11, 20).reversedArray(),
  )
  /** Cuánto se agranda cada zona negra alrededor de su centro (pestañas, pelo de la ceja, borde del labio). */
  private val mascNegroEscala = floatArrayOf(1.35f, 1.35f, 1.2f, 1.2f, 1.08f)
  private val mascArr = FloatArray(2 * (Geometria.OVALO.size + 1))
  private val bMasc = bufF(2 * (Geometria.OVALO.size + 1))
  /** uv de la máscara (textura 1×1: da igual cuál) y alfa 1, con sitio para el abanico más grande. */
  private val bUvMasc = bufF(2 * (Geometria.OVALO.size + 1))
  private val bAlfaMasc = bufF(Geometria.OVALO.size + 1).also { b -> b.cargar(FloatArray(Geometria.OVALO.size + 1) { 1f }) }
  private val idxMasc = HashMap<Int, ShortBuffer>()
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

  override fun actualizarCara(estado: EstadoDeCara) { this.estado.set(estado) }

  override fun fijarOrientacion(rotacionGrados: Int, frontal: Boolean) {
    this.rotacion = rotacionGrados
    this.frontal = frontal
  }

  // ---------------------------------------------------------------- MotorDeAvatar: filtros gratis (cualquier hilo)

  override fun fijarFiltro(id: String?) {
    val a = FiltrosDeColor.de(id)
    // La tabla se hornea fuera del hilo GL (32³ colores, unos ms) y se sube en él.
    val lut = if (a.esIdentidad) null else FiltrosDeColor.hornearLut(a)
    enGL { aplicarFiltro(a, lut) }
  }

  override fun fijarRetoque(intensidad: Float) { retoque = intensidad.coerceIn(0f, 1f) }

  override fun cargarPiezas(piezas: List<Pair<PiezaNativa, Bitmap>>) {
    val copias = piezas.mapNotNull { (p, bmp) ->
      try { bmp.copy(Bitmap.Config.ARGB_8888, false)?.let { p to it } } catch (_: Throwable) { null }
    }
    enGL { aplicarPiezas(copias) }
  }

  override fun fijarPoliticaTermica(politica: PoliticaTermica.Politica) {
    fpsMaximo = politica.fpsMaximo
    conCalor = politica.caliente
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
    enGL {
      if (!glListo) throw ErrorAvatar(CodigoError.NO_SOPORTADO, "gl context not ready")
      asegurarContexto()
      retirarCamara()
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
    // Copia propia: el que llama puede reciclar su bitmap al volver; la copia también convierte HARDWARE → ARGB_8888.
    val copia = try { imagen?.copy(Bitmap.Config.ARGB_8888, false) } catch (t: Throwable) { null }
    if (avatar != null && copia == null) {
      // sin imagen no hay nada que pintar: se trata como «sin avatar»
      enGL { aplicarAvatar(null, null) }
      return
    }
    enGL { aplicarAvatar(avatar, copia) }
  }

  override fun liberar() {
    if (!liberado.compareAndSet(false, true)) return
    val espera = CountDownLatch(1)
    val encolado = h.post {
      try { limpiar() } catch (t: Throwable) { Log.w(TAG, "release failed: ${t.javaClass.simpleName}") }
      espera.countDown()
      hilo.quitSafely()
    }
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
    pOesPiel = crearPrograma(Shaders.FRAG_OES_PIEL)
    pPost = crearPrograma(Shaders.FRAG_POST)
    texBlanco = texturaDeColor(-1)
    texNegro = texturaDeColor(0xFF000000.toInt())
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
    borrarTextura(texParp); texParp = 0
    def = null; bP = null; bUv = null; bAlfaCara = null; bAlfaCabeza = null; bZn = null
    bUvParpDer = null; bUvParpIzq = null; bUvDientesSup = null; bUvDientesInf = null; bTriBoca = null
    bFaceDeCara = null; bAnilloDeCara = null; bFaceDeCabeza = null; bAnilloDeCabeza = null
    bAlfaAvatar = null; bAnilloDeAvatar = null; nAnilloDeAvatar = 0; colorFoto = null
    av = null; t0Base = null; t0Esc = null; plan = PLAN_NADA
  }

  private fun aplicarAvatar(avatar: AvatarPreparadoNativo?, bmp: Bitmap?) {
    if (!glListo) { bmp?.recycle(); return }
    asegurarContexto()
    liberarAvatarGl()
    if (avatar == null || bmp == null) { bmp?.recycle(); return }
    texW = bmp.width; texH = bmp.height
    colorFoto = (avatar as? AvatarPreparadoNativo.Malla)?.let { m ->
      Composicion.colorMedio(m.vertices, bmp.width, bmp.height) { x, y -> bmp.getPixel(x, y) }
    }
    tinteAct[0] = 1f; tinteAct[1] = 1f; tinteAct[2] = 1f
    texAv = subirTextura(bmp)
    if (texBoca == 0) texBoca = subirTextura(CapasSinIA.boca())
    when (avatar) {
      is AvatarPreparadoNativo.Malla -> {
        def = Deformador(avatar)
        val vv = avatar.vertices.size / 2
        bP = bufF(2 * vv)
        bUv = bufF(2 * vv).also { it.cargar(avatar.uv) }
        bAlfaCara = bufF(vv).also { it.cargar(avatar.alfaCara) }
        bAlfaCabeza = bufF(vv).also { it.cargar(avatar.alfaCabeza) }
        bZn = bufF(vv)
        bUvParpDer = bufF(avatar.uvParpadoDer.size).also { it.cargar(avatar.uvParpadoDer) }
        bUvParpIzq = bufF(avatar.uvParpadoIzq.size).also { it.cargar(avatar.uvParpadoIzq) }
        bUvDientesSup = bufF(avatar.uvDientesSup.size).also { it.cargar(avatar.uvDientesSup) }
        bUvDientesInf = bufF(avatar.uvDientesInf.size).also { it.cargar(avatar.uvDientesInf) }
        bTriBoca = bufS(avatar.triBoca.size).also { it.cargar(avatar.triBoca) }
        nTriBoca = avatar.triBoca.size
        val nc = avatar.nTriCara
        bFaceDeCara = bufS(nc).also { it.cargar(avatar.triCara.copyOfRange(0, nc)) }
        bAnilloDeCara = bufS(avatar.triCara.size - nc).also { it.cargar(avatar.triCara.copyOfRange(nc, avatar.triCara.size)) }
        bFaceDeCabeza = bufS(nc).also { it.cargar(avatar.triCabeza.copyOfRange(0, nc)) }
        bAnilloDeCabeza = bufS(avatar.triCabeza.size - nc).also { it.cargar(avatar.triCabeza.copyOfRange(nc, avatar.triCabeza.size)) }
        nFaceDeCara = nc; nAnilloDeCara = avatar.triCara.size - nc
        nFaceDeCabeza = nc; nAnilloDeCabeza = avatar.triCabeza.size - nc
        bAlfaAvatar = bufF(vv).also { it.cargar(Composicion.alfaAvatar(vv)) }
        val anillosAv = Composicion.anillosDeAvatar(avatar.triCabeza, nc)
        bAnilloDeAvatar = bufS(anillosAv.size).also { it.cargar(anillosAv) }
        nAnilloDeAvatar = anillosAv.size
        texParp = subirTextura(CapasSinIA.texturaSombraParpado(avatar.piel, avatar.pestana))
      }
      is AvatarPreparadoNativo.Simple -> {}
    }
    av = avatar
    t0Base = null; t0Esc = null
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
        borrarFbo()
        if (fboMasc != 0) GLES20.glDeleteFramebuffers(1, intArrayOf(fboMasc), 0)
        fboMasc = 0
        for (t in intArrayOf(texMasc, texLut, texBlanco, texNegro)) borrarTextura(t)
        texMasc = 0; texLut = 0; texBlanco = 0; texNegro = 0
        piezasGl.forEach { borrarTextura(it.tex) }
        piezasGl = emptyList()
        pOes?.let { GLES20.glDeleteProgram(it.id) }
        pMalla?.let { GLES20.glDeleteProgram(it.id) }
        pOesPiel?.let { GLES20.glDeleteProgram(it.id) }
        pPost?.let { GLES20.glDeleteProgram(it.id) }
      } catch (_: Throwable) {}
    } else {
      stCam?.release(); surfCam?.release()
      retiradas.forEach { try { it.first.release(); it.second.release() } catch (_: Throwable) {} }
      retiradas.clear()
    }
    stCam = null; surfCam = null
    pOes = null; pMalla = null; pOesPiel = null; pPost = null; glListo = false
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
      // B-6: con calor se pinta a 15 fps (el fotograma se consume igual con updateTexImage).
      val ahora = System.nanoTime()
      if (!PoliticaTermica.tocaPintar(ahora, tUltimoPintado, fpsMaximo)) return
      tUltimoPintado = ahora
      calcularLogico()
      calcularMatriz()
      calcularPlan()
      asegurarFbo(lw, lh)
      pintarEscena()

      if (sPrev != EGL14.EGL_NO_SURFACE && hacerActual(sPrev)) {
        var w = consultar(sPrev, EGL14.EGL_WIDTH); var hh = consultar(sPrev, EGL14.EGL_HEIGHT)
        if (w <= 0) w = prevAncho
        if (hh <= 0) hh = prevAlto
        if (w > 0 && hh > 0) {
          componer(w, hh, frontal)
          if (!EGL14.eglSwapBuffers(dpy, sPrev)) soltarSiMuerta(true)
        }
      }
      if (sRec != EGL14.EGL_NO_SURFACE && hacerActual(sRec)) {
        componer(ANCHO_SALIDA, ALTO_SALIDA, recEspejar, grabando = true)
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
    val k = (((rotacion % 360) + 360) % 360) / 90
    val par = k % 2 == 0
    val rw = (if (par) bufAncho else bufAlto).toFloat()
    val rh = (if (par) bufAlto else bufAncho).toFloat()
    var fx = 1f; var fy = 1f
    if (rw > 0f && rh > 0f) {
      val ar = rw / rh
      val al = lw.toFloat() / lh.toFloat()
      if (ar > al) fx = al / ar else fy = ar / al
    }
    val co = when (k) { 0 -> 1f; 2 -> -1f; else -> 0f }
    val si = when (k) { 1 -> 1f; 3 -> -1f; else -> 0f }
    // A1: recorte y paso a «v hacia arriba»
    val a1 = fx; val b1 = 0f; val x1 = 0.5f - 0.5f * fx
    val c1 = 0f; val d1 = -fy; val y1 = 0.5f + 0.5f * fy
    // A2: giro antihorario alrededor del centro
    val a2 = co; val b2 = -si; val x2 = 0.5f - 0.5f * co + 0.5f * si
    val c2 = si; val d2 = co; val y2 = 0.5f - 0.5f * si - 0.5f * co
    // B = A2 ∘ A1
    val ba = a2 * a1 + b2 * c1; val bb = a2 * b1 + b2 * d1; val bx = a2 * x1 + b2 * y1 + x2
    val bc = c2 * a1 + d2 * c1; val bd = c2 * b1 + d2 * d1; val by = c2 * x1 + d2 * y1 + y2
    // A3: matriz del SurfaceTexture (columna mayor)
    val a3 = matSt[0]; val b3 = matSt[4]; val x3 = matSt[12]
    val c3 = matSt[1]; val d3 = matSt[5]; val y3 = matSt[13]
    // C = A3 ∘ B
    val m = matTex
    java.util.Arrays.fill(m, 0f)
    m[0] = a3 * ba + b3 * bc; m[4] = a3 * bb + b3 * bd; m[12] = a3 * bx + b3 * by + x3
    m[1] = c3 * ba + d3 * bc; m[5] = c3 * bb + d3 * bd; m[13] = c3 * bx + d3 * by + y3
    m[10] = 1f; m[15] = 1f
  }

  // ---------------------------------------------------------------- avatar: qué pintar

  private fun calcularPlan() {
    plan = PLAN_NADA
    val a = av ?: return
    if (texAv == 0) return
    val e = estado.get() ?: return
    val U = e.puntos ?: return
    // Cara perdida (mano, giro brusco, fuera de cuadro): el avatar SIGUE en la última postura durante el margen de
    // Composicion.caraCubierta, para que la cara real no asome; el seguimiento conserva U y gestos mientras tanto.
    if (!Composicion.caraCubierta(e.sinCara) || modo == ModoAvatar.OFF) return
    if (e.generacion != generacion) { generacion = e.generacion; t0Base = null; t0Esc = null }
    planCara = modo == ModoAvatar.CARA
    val bs = e.blendshapes
    when (a) {
      is AvatarPreparadoNativo.Malla -> {
        val Nu = e.neutros ?: return
        val NuZ = e.neutrosZ ?: return
        val d = def ?: return
        val bp = bP ?: return
        var base = t0Base
        if (base == null) { base = ajustar(a.vertices, Nu, Geometria.RIGIDOS); t0Base = base; t0Esc = null }
        val esc = escala
        var t0 = t0Esc
        if (t0 == null || esc != t0Escala) {
          var cx = 0.0; var cy = 0.0
          for (k in Geometria.RIGIDOS) { cx += Nu[2 * k]; cy += Nu[2 * k + 1] }
          cx /= Geometria.RIGIDOS.size; cy /= Geometria.RIGIDOS.size
          t0 = escalarAlrededor(base, esc.toDouble(), cx, cy)
          t0Esc = t0; t0Escala = esc
        }
        // Giro efectivo más bajo que el de la v2: a partir de ahí la cara se estiraba en lugar de girar.
        giroVivo[0] = limiteSuave(e.poseGuinada.toDouble(), GIRO_VIVO_GUINADA)
        giroVivo[1] = limiteSuave(e.poseCabeceo.toDouble(), GIRO_VIVO_CABECEO)
        d.deformar(
          U, Nu, NuZ, t0,
          cierreDeOjoVivo(bs["eyeBlinkRight"] ?: 0f), cierreDeOjoVivo(bs["eyeBlinkLeft"] ?: 0f),
          intensidad, e.poseGuinada.toDouble(), e.poseCabeceo.toDouble(), giroVivo,
        )
        // Luz y color de la escena, con suavizado (sin saltos de un fotograma a otro).
        val obj = Composicion.tinte(e.colorCara, colorFoto)
        for (i in 0..2) tinteAct[i] = tinteAct[i] * 0.9f + obj[i] * 0.1f
        bp.cargar(d.P)
        bZn?.cargar(d.Zn)
        bDientesSup.cargar(d.dientesSup)
        bCavidad.cargar(d.cavidad)
        bDientesInf.cargar(d.dientesInf)
        bBoca.cargar(d.bocaPos)
        bParp[0].cargar(d.parpadoPos[0])
        bParp[1].cargar(d.parpadoPos[1])
        plan = PLAN_MALLA
      }
      is AvatarPreparadoNativo.Simple -> {
        calcularSimple(a, U, bs, e.guinada)
        plan = PLAN_SIMPLE
      }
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
    val w = anchoCara * (if (planCara) 1.2 else 1.75) * escala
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

  /**
   * La ESCENA en el FBO (tamaño lógico, sin espejo): cámara (con retoque de piel si toca), avatar y efectos en la cara.
   * Se pinta una vez por fotograma y la reparten `componer` a la vista previa y al codificador.
   */
  private fun pintarEscena() {
    val oes0 = pOes ?: return
    // ¿Retoque? Solo sobre la cara REAL de la cámara: con el avatar encima no se ve, y con calor la detección está
    // suspendida (la máscara estaría vieja). La máscara se pinta antes, en su propio FBO.
    val retocar = retoque > 0.004f && !conCalor && plan == PLAN_NADA && pintarMascara()
    val oes = if (retocar) (pOesPiel ?: oes0) else oes0

    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
    GLES20.glViewport(0, 0, fboAncho, fboAlto)
    GLES20.glClearColor(0f, 0f, 0f, 1f)
    GLES20.glClearDepthf(1f)
    GLES20.glDepthMask(true) // sin esto el glClear no borraría la profundidad
    GLES20.glDisable(GLES20.GL_DEPTH_TEST)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)

    // 1) fondo: cámara
    GLES20.glUseProgram(oes.id)
    GLES20.glUniform2f(oes.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(oes.espejo, 1f)
    GLES20.glUniform1i(oes.tex, 0)
    GLES20.glUniformMatrix4fv(oes.matTex, 1, false, matTex, 0)
    if (retocar) {
      val r = (anchoCaraRetoque * 0.014f).coerceIn(1.5f, 8f)
      val sigma = 0.05f + 0.07f * retoque
      GLES20.glUniform2f(oes.paso, r / lw, r / lh)
      GLES20.glUniform1f(oes.rango, 1f / (2f * sigma * sigma))
      GLES20.glUniform1f(oes.retoque, retoque)
      GLES20.glUniform1i(oes.mascara, 1)
      GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texMasc)
      GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
    }
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texOes)
    trazar(bFondo, bQuadUv, bUnos, bQuadIdx, 6)

    // 2) avatar y 3) efectos en la cara
    if (plan != PLAN_NADA) dibujarAvatar()
    dibujarPiezasDeCara()
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
  }

  /**
   * Lleva la escena a la superficie actual (vw×vh, center-crop del cuadro lógico) con el filtro de color, y encima el
   * marco y los stickers (sin espejo: son de la pantalla, no de la cara).
   */
  private fun componer(vw: Int, vh: Int, espejo: Boolean, grabando: Boolean = false) {
    val post = pPost ?: return
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
    val esc = max(vw.toFloat() / lw, vh.toFloat() / lh)
    val pw = (lw * esc).roundToInt()
    val ph = (lh * esc).roundToInt()
    GLES20.glViewport((vw - pw) / 2, (vh - ph) / 2, pw, ph)
    GLES20.glClearColor(0f, 0f, 0f, 1f)
    GLES20.glDisable(GLES20.GL_DEPTH_TEST)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)

    // 2026-12-13 (dueño): en «Avatar» y «Solo cara» la escena real se ve completa y nítida; lo único que se cambia es
    // la cara. Lo que NUNCA sale es la cara real: mientras se pinta avatar (también en la última postura, durante el
    // margen de Composicion.caraCubierta) la cubre; fuera de eso la grabación va en negro.
    // PRIVACIDAD (auditoría correctiva, ronda 2): si no hay avatar que pintar —antes de la primera detección, cara
    // perdida más de 8 fotogramas, avatar sin cargar o inválido— la GRABACIÓN no lleva la cámara cruda: el fotograma
    // queda en negro. Si no, el MP4 de un Weël del Perfil Weë enseñaría la cara real de la persona en cuanto girara la
    // cabeza o tapara la cara. La vista previa sí sigue viendo la cámara (la persona se ve a sí misma); lo que sale
    // del teléfono, no. Única excepción: «Sin filtro» elegido a mano (ver soloNegroEnGrabacion). Ni filtro, ni
    // marco, ni stickers: negro.
    if (grabando && soloNegroEnGrabacion(plan != PLAN_NADA, modo)) return

    GLES20.glUseProgram(post.id)
    GLES20.glUniform2f(post.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(post.espejo, if (espejo) -1f else 1f)
    GLES20.glUniform1i(post.tex, 0)
    GLES20.glUniform1f(post.lutN, if (lutActiva) FiltrosDeColor.N_LUT.toFloat() else 0f)
    GLES20.glUniform1f(post.grano, granoFiltro)
    GLES20.glUniform1f(post.vineta, vinetaFiltro)
    GLES20.glUniform1f(post.tiempo, ((System.nanoTime() - t0) / 1e9 % 100.0).toFloat())
    if (lutActiva) {
      GLES20.glUniform1i(post.lut, 1)
      GLES20.glActiveTexture(GLES20.GL_TEXTURE1)
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texLut)
      GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
    }
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texEscena)
    trazar(bFondo, bQuadUvFbo, bUnos, bQuadIdx, 6)

    dibujarPiezasDePantalla()
  }

  /** El avatar en la escena (FBO, sin espejo). Port de pintarAvatar/pintarSimple de app.js. */
  private fun dibujarAvatar() {
    val mal = pMalla ?: return
    GLES20.glUseProgram(mal.id)
    GLES20.glUniform2f(mal.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(mal.espejo, 1f)
    GLES20.glUniform1i(mal.tex, 0)
    GLES20.glUniform2f(mal.texPx, texW.toFloat(), texH.toFloat())
    if (plan == PLAN_MALLA) GLES20.glUniform3f(mal.tinte, tinteAct[0], tinteAct[1], tinteAct[2])
    else GLES20.glUniform3f(mal.tinte, 1f, 1f, 1f)
    if (plan == PLAN_MALLA) {
      val d = def ?: return
      // 2) cavidad de la boca (fondo oscuro con lengua): abanico y, además, los triángulos del hueco (por si el
      //    contorno se dobla al girar). Sin profundidad: va debajo de todo.
      capa(texBoca, bBoca, bUvBoca, bUnos, idxBoca, 3 * Geometria.BOCA_INT.size, 1f, false)
      capa(texBoca, bCavidad, bUvCavidad, bUnos, idxDientes, 6 * (Geometria.LABIO_INT_SUP.size - 1), 1f, false)
      capa(texBoca, bBoca, bUvBoca, bUnos, bTriBoca!!, nTriBoca, 1f, false)
      // 3) dientes de la propia foto, cada mitad pegada a su labio (solo se ven por el hueco de la boca)
      val nIdxDientes = 6 * (Geometria.LABIO_INT_SUP.size - 1)
      capa(texAv, bDientesSup, bUvDientesSup!!, bUnos, idxDientes, nIdxDientes, 1f, false)
      capa(texAv, bDientesInf, bUvDientesInf!!, bUnos, idxDientes, nIdxDientes, 1f, false)
      // 4) y 5) PRIMERO la cara y DESPUÉS pelo y cuello (malla.js/app.js v2: los bordes transparentes de los anillos
      //    no deben escribir profundidad antes que la cara), con profundidad LEQUAL y sin descarte
      val zn = if (hayProfundidad) bZn else null
      if (hayProfundidad) GLES20.glEnable(GLES20.GL_DEPTH_TEST)
      if (planCara) {
        capa(texAv, bP!!, bUv!!, bAlfaCara!!, bFaceDeCara!!, nFaceDeCara, 1f, false, zn)
        capa(texAv, bP!!, bUv!!, bAlfaCara!!, bAnilloDeCara!!, nAnilloDeCara, 1f, false, zn)
      } else {
        // «Avatar»: la cara de la foto con un poco de frente, pelo cercano y mandíbula, opaca hasta 1,1 radios y
        // fundida hasta 1,45 sobre la cámara real (Composicion). Ya no se arrastra el fondo de la foto.
        capa(texAv, bP!!, bUv!!, bAlfaAvatar!!, bFaceDeCabeza!!, nFaceDeCabeza, 1f, false, zn)
        capa(texAv, bP!!, bUv!!, bAlfaAvatar!!, bAnilloDeAvatar!!, nAnilloDeAvatar, 1f, false, zn)
      }
      // 6) se quita la profundidad
      GLES20.glDisable(GLES20.GL_DEPTH_TEST)
      // 7) párpados cerrados: la piel de la foto (uvParpado*) y encima la sombra del pliegue y las pestañas
      val idxParpN = 3 * Geometria.CONTORNO_DER.size
      for (i in 0..1) {
        val a = d.parpadoAlfa[i]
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

  // ---------------------------------------------------------------- filtros gratis: FBO, máscara, LUT, piezas

  /** FBO de la escena del tamaño lógico, con profundidad (giro pseudo-3D del avatar). Se rehace si cambia el tamaño. */
  private fun asegurarFbo(w: Int, h: Int) {
    if (fbo != 0 && w == fboAncho && h == fboAlto) return
    borrarFbo()
    val ids = IntArray(1)
    GLES20.glGenTextures(1, ids, 0); texEscena = ids[0]
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texEscena)
    parametrosDeTextura()
    GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, w, h, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
    GLES20.glGenFramebuffers(1, ids, 0); fbo = ids[0]
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
    GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, texEscena, 0)
    GLES20.glGenRenderbuffers(1, ids, 0); rbProf = ids[0]
    GLES20.glBindRenderbuffer(GLES20.GL_RENDERBUFFER, rbProf)
    GLES20.glRenderbufferStorage(GLES20.GL_RENDERBUFFER, GLES20.GL_DEPTH_COMPONENT16, w, h)
    GLES20.glFramebufferRenderbuffer(GLES20.GL_FRAMEBUFFER, GLES20.GL_DEPTH_ATTACHMENT, GLES20.GL_RENDERBUFFER, rbProf)
    hayProfundidad = true
    if (GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) != GLES20.GL_FRAMEBUFFER_COMPLETE) {
      // Sin profundidad: el avatar se pinta sin test de profundidad (como con una config EGL sin profundidad).
      GLES20.glFramebufferRenderbuffer(GLES20.GL_FRAMEBUFFER, GLES20.GL_DEPTH_ATTACHMENT, GLES20.GL_RENDERBUFFER, 0)
      GLES20.glDeleteRenderbuffers(1, intArrayOf(rbProf), 0); rbProf = 0
      hayProfundidad = false
      Log.w(TAG, "scene fbo without depth")
    }
    val estadoFbo = GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER)
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
    if (estadoFbo != GLES20.GL_FRAMEBUFFER_COMPLETE) {
      borrarFbo()
      throw ErrorAvatar(CodigoError.NO_SOPORTADO, "scene fbo incomplete: 0x${Integer.toHexString(estadoFbo)}")
    }
    fboAncho = w; fboAlto = h
  }

  private fun borrarFbo() {
    if (fbo != 0) GLES20.glDeleteFramebuffers(1, intArrayOf(fbo), 0)
    if (rbProf != 0) GLES20.glDeleteRenderbuffers(1, intArrayOf(rbProf), 0)
    borrarTextura(texEscena)
    fbo = 0; rbProf = 0; texEscena = 0; fboAncho = 0; fboAlto = 0
  }

  private fun parametrosDeTextura() {
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
  }

  /** Textura 1×1 de un color ARGB (para pintar la máscara con el programa de la malla). */
  private fun texturaDeColor(argb: Int): Int {
    val ids = IntArray(1)
    GLES20.glGenTextures(1, ids, 0)
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, ids[0])
    parametrosDeTextura()
    val px = ByteBuffer.allocateDirect(4).order(ByteOrder.nativeOrder())
    px.put((argb shr 16 and 255).toByte()).put((argb shr 8 and 255).toByte()).put((argb and 255).toByte()).put((argb ushr 24).toByte())
    px.position(0)
    GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, 1, 1, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, px)
    return ids[0]
  }

  /**
   * Máscara de la cara para el retoque, a un cuarto de resolución (el filtrado lineal al leerla difumina el borde):
   * óvalo en blanco y ojos, cejas y boca en negro. false si ahora no hay cara.
   */
  private fun pintarMascara(): Boolean {
    val mal = pMalla ?: return false
    val e = estado.get() ?: return false
    val U = e.puntos ?: return false
    if (e.sinCara > 8 || U.size < 2 * Geometria.N_CARA) return false
    anchoCaraRetoque = hypot((U[2 * 454] - U[2 * 234]).toDouble(), (U[2 * 454 + 1] - U[2 * 234 + 1]).toDouble()).toFloat()
    val mw = max(64, lw / 4); val mh = max(64, lh / 4)
    if (fboMasc == 0 || mw != mascAncho || mh != mascAlto) {
      if (fboMasc != 0) GLES20.glDeleteFramebuffers(1, intArrayOf(fboMasc), 0)
      borrarTextura(texMasc)
      val ids = IntArray(1)
      GLES20.glGenTextures(1, ids, 0); texMasc = ids[0]
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texMasc)
      parametrosDeTextura()
      GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, mw, mh, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
      GLES20.glGenFramebuffers(1, ids, 0); fboMasc = ids[0]
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboMasc)
      GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, texMasc, 0)
      val ok = GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) == GLES20.GL_FRAMEBUFFER_COMPLETE
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
      if (!ok) {
        GLES20.glDeleteFramebuffers(1, intArrayOf(fboMasc), 0); borrarTextura(texMasc)
        fboMasc = 0; texMasc = 0
        return false
      }
      mascAncho = mw; mascAlto = mh
    }
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboMasc)
    GLES20.glViewport(0, 0, mascAncho, mascAlto)
    GLES20.glClearColor(0f, 0f, 0f, 1f)
    GLES20.glDisable(GLES20.GL_DEPTH_TEST)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
    GLES20.glDisable(GLES20.GL_BLEND)
    GLES20.glUseProgram(mal.id)
    GLES20.glUniform3f(mal.tinte, 1f, 1f, 1f) // FRAG_MALLA lleva el tinte del avatar (092b4f01): aquí, sin cambio de color
    GLES20.glUniform2f(mal.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(mal.espejo, 1f)
    GLES20.glUniform1i(mal.tex, 0)
    GLES20.glUniform1f(mal.alfa, 1f)
    GLES20.glUniform1f(mal.ovalo, 0f)
    for (c in mascBlanco) abanicoDeMascara(U, c, 1f, texBlanco)
    for (i in mascNegro.indices) abanicoDeMascara(U, mascNegro[i], mascNegroEscala[i], texNegro)
    GLES20.glEnable(GLES20.GL_BLEND)
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
    return true
  }

  /** Abanico desde el centro de un contorno, agrandado `escala` veces alrededor de ese centro. */
  private fun abanicoDeMascara(U: FloatArray, contorno: IntArray, escala: Float, tex: Int) {
    val n = contorno.size
    var cx = 0f; var cy = 0f
    for (k in contorno) { cx += U[2 * k]; cy += U[2 * k + 1] }
    cx /= n; cy /= n
    for (i in 0 until n) {
      val k = contorno[i]
      mascArr[2 * i] = cx + (U[2 * k] - cx) * escala
      mascArr[2 * i + 1] = cy + (U[2 * k + 1] - cy) * escala
    }
    mascArr[2 * n] = cx; mascArr[2 * n + 1] = cy
    bMasc.clear(); bMasc.put(mascArr, 0, 2 * (n + 1)); bMasc.position(0)
    val idx = idxMasc.getOrPut(n) { bufS(3 * n).also { it.cargar(CapasSinIA.abanico(n)) } }
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, tex)
    trazar(bMasc, bUvMasc, bAlfaMasc, idx, 3 * n)
  }

  /** En el hilo GL: el filtro elegido (la tabla ya horneada; null = sin tabla). */
  private fun aplicarFiltro(a: AjusteDeColor, lut: ByteArray?) {
    if (!glListo) return
    asegurarContexto()
    granoFiltro = a.grano
    vinetaFiltro = a.vineta
    if (lut == null) { lutActiva = false; return }
    if (texLut == 0) {
      val ids = IntArray(1)
      GLES20.glGenTextures(1, ids, 0); texLut = ids[0]
    }
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texLut)
    parametrosDeTextura()
    val n = FiltrosDeColor.N_LUT
    val buf = ByteBuffer.allocateDirect(lut.size).order(ByteOrder.nativeOrder())
    buf.put(lut).position(0)
    GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, n * n, n, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, buf)
    lutActiva = true
  }

  /** En el hilo GL: cambia las piezas (borra las texturas viejas y sube las nuevas; los bitmaps se reciclan). */
  private fun aplicarPiezas(nuevas: List<Pair<PiezaNativa, Bitmap>>) {
    if (!glListo) { nuevas.forEach { it.second.recycle() }; return }
    asegurarContexto()
    piezasGl.forEach { borrarTextura(it.tex) }
    piezasGl = nuevas.map { (p, bmp) ->
      val aspecto = bmp.height.toFloat() / max(1, bmp.width)
      PiezaGl(p, subirTextura(bmp), aspecto)
    }
  }

  /** Efectos en la cara: en la escena (siguen a la cara y se espejan con ella). */
  private fun dibujarPiezasDeCara() {
    if (piezasGl.none { it.p.tipo == TipoDePieza.CARA }) return
    val mal = pMalla ?: return
    val e = estado.get() ?: return
    val U = e.puntos ?: return
    if (e.sinCara > 8) return
    GLES20.glUseProgram(mal.id)
    GLES20.glUniform3f(mal.tinte, 1f, 1f, 1f) // FRAG_MALLA lleva el tinte del avatar (092b4f01): aquí, sin cambio de color
    GLES20.glUniform2f(mal.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(mal.espejo, 1f)
    GLES20.glUniform1i(mal.tex, 0)
    GLES20.glUniform1f(mal.ovalo, 0f)
    for (pg in piezasGl) {
      if (pg.p.tipo != TipoDePieza.CARA) continue
      if (!ColocacionDePiezas.cara(U, pg.p, pg.aspecto, e.guinada, qPieza)) continue
      bPieza.cargar(qPieza)
      capa(pg.tex, bPieza, bQuadUv, bUnos, bQuadIdx, 6, pg.p.opacidad, false)
    }
  }

  /** Marco y stickers: encima del filtro, sin espejo, en el cuadro lógico (el recorte de cada superficie los ajusta). */
  private fun dibujarPiezasDePantalla() {
    if (piezasGl.none { it.p.tipo != TipoDePieza.CARA }) return
    val mal = pMalla ?: return
    GLES20.glUseProgram(mal.id)
    GLES20.glUniform3f(mal.tinte, 1f, 1f, 1f) // FRAG_MALLA lleva el tinte del avatar (092b4f01): aquí, sin cambio de color
    GLES20.glUniform2f(mal.res, lw.toFloat(), lh.toFloat())
    GLES20.glUniform1f(mal.espejo, 1f)
    GLES20.glUniform1i(mal.tex, 0)
    GLES20.glUniform1f(mal.ovalo, 0f)
    // primero el marco, luego los stickers (que pueden ir encima del marco)
    for (tipo in arrayOf(TipoDePieza.MARCO, TipoDePieza.STICKER)) for (pg in piezasGl) {
      if (pg.p.tipo != tipo) continue
      if (tipo == TipoDePieza.MARCO) ColocacionDePiezas.marco(lw, lh, qPieza)
      else ColocacionDePiezas.sticker(pg.p, pg.aspecto, lw, lh, qPieza)
      bPieza.cargar(qPieza)
      capa(pg.tex, bPieza, bQuadUv, bUnos, bQuadIdx, 6, pg.p.opacidad, false)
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
    fun soloNegroEnGrabacion(hayAvatarPintado: Boolean, modo: ModoAvatar): Boolean =
      !hayAvatarPintado && modo != ModoAvatar.OFF

    private const val TAG = "AvatarGL"
    private const val EGL_RECORDABLE_ANDROID = 0x3142
    private const val ESPERA_MS = 1500L
    private const val PLAN_NADA = 0
    private const val PLAN_MALLA = 1
    private const val PLAN_SIMPLE = 2
  }
}

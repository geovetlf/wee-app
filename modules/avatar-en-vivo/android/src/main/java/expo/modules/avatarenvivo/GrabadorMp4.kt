package expo.modules.avatarenvivo

/*
 * Avatar en vivo — PIEZA 4 · Grabación (MediaCodec + AudioRecord + MediaMuxer). PLANO.md § 5.1 y § 5.4.
 *
 * Graba en MP4 lo que pinta el motor (pieza 3) en la superficie de entrada del codificador H.264, con el sonido
 * del micrófono en AAC-LC, hasta MAX_SEGUNDOS_WEEL. MP4 NO fragmentado: MediaMuxer escribe el moov con la duración
 * al cerrar (en la web el MP4 de Chrome salía fragmentado y sin duración; aquí no).
 *
 * Hilos:
 *  - «avatar-rec-video»: drena el codificador de vídeo (desde preparar(), para que el motor nunca se bloquee
 *    pintando en una superficie que nadie consume; lo pintado antes de iniciar() se descarta).
 *  - «avatar-rec-audio»: lee AudioRecord, codifica AAC y drena (desde iniciar()).
 *  - «avatar-rec-fin»: cierra todo cuando se para (parar() no bloquea: puede llamarse desde el hilo GL).
 *
 * Reloj común: System.nanoTime(). El pts de vídeo lo pone el motor (eglPresentationTimeANDROID) y llega en µs al
 * buffer de salida; el del audio se calcula al leer cada bloque (ver bucleAudio). El cero del archivo es el primer
 * pts de VÍDEO escrito (un fotograma clave); el audio anterior se descarta. Pts estrictamente crecientes por pista.
 *
 * El muxer se arranca cuando están los formatos de salida de las dos pistas (o solo el de vídeo si no hay audio) y
 * ya hay un primer fotograma; hasta entonces las muestras codificadas se guardan COPIADAS en memoria.
 *
 * Sin textos visibles, sin red; registros técnicos en inglés y sin datos personales.
 */

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.Surface
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.util.concurrent.atomic.AtomicBoolean

class GrabadorMp4(private val context: Context) : GrabadorDeVideo {

  override var alTerminar: ((Result<ResultadoDeGrabacionNativo>) -> Unit)? = null

  /** Una muestra codificada guardada (copiada) mientras el muxer no puede escribirla. */
  private class Muestra(val pista: Int, val datos: ByteArray, val ptsUs: Long, val flags: Int)

  // ---------------------------------------------------------------- configuración
  private var archivo: File? = null
  private var ancho = 0
  private var alto = 0
  private var maxSegundos = MAX_SEGUNDOS_WEEL
  private var frecuencia = 48_000

  // ---------------------------------------------------------------- recursos (se liberan siempre en liberarTodo)
  private var codecVideo: MediaCodec? = null
  private var superficie: Surface? = null
  private var codecAudio: MediaCodec? = null
  private var grabadoraAudio: AudioRecord? = null
  private var muxer: MediaMuxer? = null
  private var hiloVideo: Thread? = null
  private var hiloAudio: Thread? = null

  // ---------------------------------------------------------------- estado entre hilos
  private val preparando = AtomicBoolean(false)
  @Volatile private var preparado = false
  private val iniciarLlamado = AtomicBoolean(false)
  @Volatile private var iniciado = false
  @Volatile private var tInicioNs = Long.MAX_VALUE
  private val pararLlamado = AtomicBoolean(false)
  @Volatile private var parando = false
  @Volatile private var tParadaNs = 0L
  /** Nada con pts ≥ tFinNs entra en el archivo (tope exacto o momento de parar). */
  @Volatile private var tFinNs = Long.MAX_VALUE
  @Volatile private var porTope = false
  private val entregado = AtomicBoolean(false)

  // Lo escribe solo el hilo GL (fotogramaPintado); lo leen los demás.
  @Volatile private var primerPintadoNs = -1L
  @Volatile private var ultimoPintadoNs = -1L
  @Volatile private var pintados = 0

  // ---------------------------------------------------------------- estado del muxer (todo bajo `cerrojo`)
  private val cerrojo = Any()
  @Volatile private var audioActivo = false
  private var formatoVideo: MediaFormat? = null
  private var formatoAudio: MediaFormat? = null
  private var pistaVideo = -1
  private var pistaAudio = -1
  private var muxerIniciado = false
  private var videoPts0Us = -1L
  private var ultimoVideoRelUs = -1L
  private var ultimoAudioRelUs = -1L
  private var muestrasVideo = 0L
  private var muestrasAudio = 0L
  /** Muestras con pts YA relativo al cero del archivo, esperando a que arranque el muxer. */
  private val pendientes = ArrayList<Muestra>()
  /** Audio codificado con pts ABSOLUTO, esperando a conocer el primer pts de vídeo. */
  private val audioPrevio = ArrayList<Muestra>()
  private var errorFatal: Throwable? = null
  private val infoEscritura = MediaCodec.BufferInfo()
  private var trabajo: ByteBuffer? = null

  override val segundos: Float
    get() {
      val p0 = primerPintadoNs
      val u = ultimoPintadoNs
      return if (p0 < 0 || u < p0) 0f else (u - p0) / 1e9f
    }

  // ================================================================ API del contrato

  override fun preparar(archivo: File, ancho: Int, alto: Int, maxSegundos: Int): Surface {
    if (!preparando.compareAndSet(false, true)) throw ErrorAvatar(CodigoError.YA_GRABANDO, "already prepared")
    if (ancho <= 0 || alto <= 0 || ancho % 2 != 0 || alto % 2 != 0) {
      pararLlamado.set(true)
      throw ErrorAvatar(CodigoError.GRABACION_FALLIDA, "invalid size ${ancho}x$alto")
    }
    this.archivo = archivo
    this.ancho = ancho
    this.alto = alto
    this.maxSegundos = maxSegundos.coerceIn(1, MAX_SEGUNDOS_WEEL)
    try {
      archivo.parentFile?.mkdirs()
      if (archivo.exists()) archivo.delete()

      val video = crearCodificadorDeVideo(ancho, alto)
      codecVideo = video
      val sup = video.createInputSurface()
      superficie = sup

      prepararAudio() // nunca lanza: si falla, se graba sin audio

      muxer = MediaMuxer(archivo.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      // Sin metadato de rotación: los píxeles ya van derechos (PLANO § 5.4).

      video.start()
      hiloVideo = Thread({ bucleVideo(video) }, "avatar-rec-video").also { it.start() }
      preparado = true
      return sup
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "prepare failed: ${t.javaClass.simpleName}: ${t.message}")
      pararLlamado.set(true)
      entregado.set(true) // preparar() falla de forma síncrona: no hay alTerminar
      liberarTodo()
      borrarArchivos()
      throw (t as? ErrorAvatar) ?: ErrorAvatar(CodigoError.GRABACION_FALLIDA, "prepare failed: ${t.javaClass.simpleName}", t)
    }
  }

  override fun iniciar() {
    if (!preparado) throw ErrorAvatar(CodigoError.NO_GRABANDO, "not prepared")
    if (pararLlamado.get()) throw ErrorAvatar(CodigoError.NO_GRABANDO, "already stopped")
    if (!iniciarLlamado.compareAndSet(false, true)) throw ErrorAvatar(CodigoError.YA_GRABANDO)

    // Audio primero, para que esté caliente cuando llegue el primer fotograma (lo anterior se descarta).
    val ar = grabadoraAudio
    val ca = codecAudio
    if (audioActivo && ar != null && ca != null) {
      try {
        ar.startRecording()
        if (ar.recordingState != AudioRecord.RECORDSTATE_RECORDING) throw IllegalStateException("AudioRecord not recording")
        hiloAudio = Thread({ bucleAudio(ar, ca) }, "avatar-rec-audio").also { it.start() }
      } catch (t: Throwable) {
        Log.w(ETIQUETA, "audio start failed, recording without audio: ${t.javaClass.simpleName}")
        synchronized(cerrojo) { desactivarAudioLocked() }
      }
    }

    tInicioNs = System.nanoTime()
    iniciado = true

    // El codificador lleva encendido desde preparar(): se pide un fotograma clave para empezar el archivo ya.
    try {
      codecVideo?.setParameters(Bundle().apply { putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0) })
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "sync frame request failed: ${t.javaClass.simpleName}")
    }
  }

  override fun fotogramaPintado(ptsNs: Long) {
    // Hilo GL: barato y sin bloquear.
    if (!iniciado || pararLlamado.get() || ptsNs < tInicioNs) return
    if (primerPintadoNs < 0) primerPintadoNs = ptsNs
    ultimoPintadoNs = ptsNs
    pintados++
    val topeNs = maxSegundos * 1_000_000_000L
    if (ptsNs - primerPintadoNs >= topeNs) pararCon(tope = true, finNs = primerPintadoNs + topeNs)
  }

  override fun parar() {
    pararCon(tope = false, finNs = System.nanoTime())
  }

  // ================================================================ parada y cierre

  private fun pararCon(tope: Boolean, finNs: Long) {
    if (!pararLlamado.compareAndSet(false, true)) return // idempotente
    if (!preparado) {
      // Nunca se preparó (o preparar falló y ya avisó lanzando).
      liberarTodo()
      entregar(Result.failure(ErrorAvatar(CodigoError.NO_GRABANDO, "not prepared")))
      return
    }
    porTope = tope
    tFinNs = finNs
    tParadaNs = System.nanoTime()
    parando = true
    try {
      codecVideo?.signalEndOfInputStream()
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "signalEndOfInputStream failed: ${t.javaClass.simpleName}")
    }
    Thread({ finalizar() }, "avatar-rec-fin").start()
  }

  private fun finalizar() {
    var resultado: Result<ResultadoDeGrabacionNativo> =
      Result.failure(ErrorAvatar(CodigoError.GRABACION_FALLIDA, "not finished"))
    try {
      esperar(hiloAudio, 3_000L)
      if (hiloAudio?.isAlive == true) {
        // Desbloquea un read() atascado.
        try { grabadoraAudio?.stop() } catch (ignorada: Throwable) {}
        esperar(hiloAudio, 1_000L)
      }
      esperar(hiloVideo, 5_000L)

      var calculadoMs = 0L
      var conAudio = false
      synchronized(cerrojo) {
        val fatal = errorFatal
        if (fatal != null) throw fatal
        if (!muxerIniciado || muestrasVideo == 0L) throw ErrorAvatar(CodigoError.GRABACION_FALLIDA, "no frames")
        val intervaloUs = if (muestrasVideo > 1) ultimoVideoRelUs / (muestrasVideo - 1) else 1_000_000L / FPS_SALIDA
        val finVideoUs = ultimoVideoRelUs + intervaloUs
        val finAudioUs = if (muestrasAudio > 0) ultimoAudioRelUs + 1024L * 1_000_000L / frecuencia else 0L
        calculadoMs = maxOf(finVideoUs, finAudioUs) / 1000L
        conAudio = pistaAudio >= 0 && muestrasAudio > 0
        val mx = muxer ?: throw ErrorAvatar(CodigoError.GRABACION_FALLIDA, "muxer missing")
        muxer = null
        try {
          mx.stop() // aquí MediaMuxer escribe el moov con la duración
        } finally {
          try { mx.release() } catch (ignorada: Throwable) {}
        }
      }
      liberarCodificadores()

      val f = archivo!!
      // Faststart: si el moov quedó al final, se pasa delante (solo si el resultado se puede leer; si no, se deja).
      try {
        moverMoovAlPrincipio(f.absolutePath) { tmp -> duracionDelArchivoMs(tmp) > 0 }
      } catch (t: Throwable) {
        Log.w(ETIQUETA, "faststart skipped: ${t.javaClass.simpleName}")
      }
      val leidoMs = duracionDelArchivoMs(f)
      if (leidoMs <= 0) Log.w(ETIQUETA, "duration not readable from file, using computed value")
      val duracionMs = if (leidoMs > 0) leidoMs else calculadoMs

      resultado = Result.success(ResultadoDeGrabacionNativo(f.absolutePath, duracionMs, ancho, alto, conAudio, porTope))
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "recording failed: ${t.javaClass.simpleName}: ${t.message}")
      liberarTodo()
      borrarArchivos()
      resultado = Result.failure(
        (t as? ErrorAvatar) ?: ErrorAvatar(CodigoError.GRABACION_FALLIDA, "${t.javaClass.simpleName}: ${t.message}", t)
      )
    } finally {
      liberarTodo()
    }
    entregar(resultado)
  }

  private fun entregar(r: Result<ResultadoDeGrabacionNativo>) {
    if (!entregado.compareAndSet(false, true)) return
    try {
      alTerminar?.invoke(r)
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "alTerminar threw: ${t.javaClass.simpleName}")
    }
  }

  private fun esperar(hilo: Thread?, ms: Long) {
    if (hilo == null || hilo === Thread.currentThread()) return
    try { hilo.join(ms) } catch (ignorada: InterruptedException) { Thread.currentThread().interrupt() }
  }

  private fun liberarCodificadores() {
    codecVideo?.let { c ->
      try { c.stop() } catch (ignorada: Throwable) {}
      try { c.release() } catch (ignorada: Throwable) {}
    }
    codecVideo = null
    superficie?.let { try { it.release() } catch (ignorada: Throwable) {} }
    superficie = null
    codecAudio?.let { c ->
      try { c.stop() } catch (ignorada: Throwable) {}
      try { c.release() } catch (ignorada: Throwable) {}
    }
    codecAudio = null
    grabadoraAudio?.let { a ->
      try { if (a.recordingState == AudioRecord.RECORDSTATE_RECORDING) a.stop() } catch (ignorada: Throwable) {}
      try { a.release() } catch (ignorada: Throwable) {}
    }
    grabadoraAudio = null
  }

  /** Libera TODO, también si hubo errores. Idempotente. */
  private fun liberarTodo() {
    liberarCodificadores()
    synchronized(cerrojo) {
      muxer?.let { mx ->
        // release() de un muxer arrancado intenta stop(): puede lanzar si no tiene muestras.
        try { mx.release() } catch (ignorada: Throwable) {}
      }
      muxer = null
      pendientes.clear()
      audioPrevio.clear()
      trabajo = null
    }
  }

  private fun borrarArchivos() {
    val f = archivo ?: return
    try { f.delete() } catch (ignorada: Throwable) {}
    try { File(f.absolutePath + SUFIJO_TEMPORAL).delete() } catch (ignorada: Throwable) {}
  }

  private fun registrarError(t: Throwable) {
    Log.w(ETIQUETA, "fatal: ${t.javaClass.simpleName}: ${t.message}")
    synchronized(cerrojo) { if (errorFatal == null) errorFatal = t }
  }

  private fun hayErrorFatal(): Boolean = synchronized(cerrojo) { errorFatal != null }

  // ================================================================ vídeo

  private fun crearCodificadorDeVideo(ancho: Int, alto: Int): MediaCodec {
    val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
    val niveles: List<MediaCodecInfo.CodecProfileLevel> = try {
      codec.codecInfo.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).profileLevels?.toList() ?: emptyList()
    } catch (ignorada: Throwable) {
      emptyList()
    }
    val maxHigh = niveles.filter { it.profile == MediaCodecInfo.CodecProfileLevel.AVCProfileHigh }.maxOfOrNull { it.level }
    val maxBaseline = niveles.filter { it.profile == MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline }.maxOfOrNull { it.level }

    // Intentos en orden: High (si lo anuncia) → Baseline → lo que el codificador quiera por defecto.
    val intentos = ArrayList<Pair<Int, Int>?>()
    if (maxHigh != null) intentos.add(Pair(MediaCodecInfo.CodecProfileLevel.AVCProfileHigh, elegirNivel(maxHigh)))
    if (maxBaseline != null) intentos.add(Pair(MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline, elegirNivel(maxBaseline)))
    intentos.add(null)

    var ultimo: Throwable? = null
    for (perfil in intentos) {
      try {
        codec.configure(formatoDeVideo(ancho, alto, perfil), null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        Log.i(ETIQUETA, "video encoder ${codec.name} profile=${perfil?.first ?: "default"}")
        return codec
      } catch (t: Throwable) {
        ultimo = t
        try { codec.reset() } catch (ignorada: Throwable) {}
      }
    }
    try { codec.release() } catch (ignorada: Throwable) {}
    throw ultimo ?: IllegalStateException("video encoder configure failed")
  }

  /** 720×1280 a 30 fps es justo nivel 3.1; no se anuncia un nivel mayor del necesario (reproductores antiguos). */
  private fun elegirNivel(max: Int): Int =
    if (max >= MediaCodecInfo.CodecProfileLevel.AVCLevel31) MediaCodecInfo.CodecProfileLevel.AVCLevel31 else max

  private fun formatoDeVideo(ancho: Int, alto: Int, perfil: Pair<Int, Int>?): MediaFormat =
    MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, ancho, alto).apply {
      setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
      setInteger(MediaFormat.KEY_BIT_RATE, BITRATE_VIDEO)
      setInteger(MediaFormat.KEY_FRAME_RATE, FPS_SALIDA)
      setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
      if (perfil != null) {
        setInteger(MediaFormat.KEY_PROFILE, perfil.first)
        setInteger(MediaFormat.KEY_LEVEL, perfil.second)
      }
      // Sin fotogramas B: pts de salida monótonos (en el orden de decodificación = orden de presentación).
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0)
    }

  private fun bucleVideo(codec: MediaCodec) {
    val info = MediaCodec.BufferInfo()
    try {
      while (true) {
        if (hayErrorFatal()) break
        val idx = codec.dequeueOutputBuffer(info, ESPERA_CODEC_US)
        if (idx == MediaCodec.INFO_TRY_AGAIN_LATER) {
          if (parando) {
            val espera = System.nanoTime() - tParadaNs
            // Sin fotogramas el EOS puede no llegar nunca en algunos codificadores.
            if (pintados == 0 && espera > 300_000_000L) break
            if (espera > 3_000_000_000L) { Log.w(ETIQUETA, "video EOS timeout"); break }
          }
          continue
        }
        if (idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          alFormato(PISTA_VIDEO, codec.outputFormat)
          continue
        }
        if (idx < 0) continue // INFO_OUTPUT_BUFFERS_CHANGED (obsoleto) u otros
        val fin = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
        try {
          val buf = codec.getOutputBuffer(idx)
          if (buf != null) alSalirVideo(buf, info)
        } finally {
          codec.releaseOutputBuffer(idx, false)
        }
        if (fin) break
      }
    } catch (t: Throwable) {
      registrarError(t)
    }
    if (hayErrorFatal()) parar()
  }

  private fun alSalirVideo(buf: ByteBuffer, info: MediaCodec.BufferInfo) {
    if ((info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0 || info.size <= 0) return // el csd va en el formato
    if (!iniciado) return
    val ptsNs = info.presentationTimeUs * 1000L
    if (ptsNs < tInicioNs || ptsNs >= tFinNs) return // pintado antes de iniciar o después del tope/parada
    val clave = (info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0
    synchronized(cerrojo) {
      if (errorFatal != null) return
      if (videoPts0Us < 0) {
        if (!clave) return // el archivo empieza en un fotograma clave
        videoPts0Us = info.presentationTimeUs
        // Ya hay cero: el audio que esperaba se coloca (lo anterior al cero se descarta).
        val previo = ArrayList(audioPrevio)
        audioPrevio.clear()
        for (m in previo) procesarAudioLocked(ByteBuffer.wrap(m.datos), 0, m.datos.size, m.ptsUs)
      }
      var rel = info.presentationTimeUs - videoPts0Us
      if (rel <= ultimoVideoRelUs) rel = ultimoVideoRelUs + 1
      ultimoVideoRelUs = rel
      muestrasVideo++
      entregarLocked(PISTA_VIDEO, buf, info.offset, info.size, rel, if (clave) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
      // Seguro: si el formato de audio no llega en 3 s, se sigue sin audio en vez de acumular vídeo en memoria.
      if (!muxerIniciado && audioActivo && formatoAudio == null && rel >= 3_000_000L) {
        Log.w(ETIQUETA, "audio format never arrived, recording without audio")
        desactivarAudioLocked()
      }
      intentarArrancarMuxerLocked()
    }
  }

  // ================================================================ audio

  private fun prepararAudio() {
    audioActivo = false
    val permiso = context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    if (!permiso) {
      Log.i(ETIQUETA, "no RECORD_AUDIO permission, recording without audio")
      return
    }
    val ar = crearAudioRecord() ?: run {
      Log.w(ETIQUETA, "AudioRecord unavailable, recording without audio")
      return
    }
    var ca: MediaCodec? = null
    try {
      val fmt = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, frecuencia, 1).apply {
        setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
        setInteger(MediaFormat.KEY_BIT_RATE, BITRATE_AUDIO)
        setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16_384)
      }
      ca = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
      ca.configure(fmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      ca.start()
      grabadoraAudio = ar
      codecAudio = ca
      audioActivo = true
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "AAC encoder unavailable, recording without audio: ${t.javaClass.simpleName}")
      ca?.let { c -> try { c.release() } catch (ignorada: Throwable) {} }
      try { ar.release() } catch (ignorada: Throwable) {}
    }
  }

  /** CAMCORDER (afinado para vídeo) y si no MIC; 48 kHz y si no 44,1 kHz. Mono PCM16. */
  @SuppressLint("MissingPermission")
  private fun crearAudioRecord(): AudioRecord? {
    for (fuente in intArrayOf(MediaRecorder.AudioSource.CAMCORDER, MediaRecorder.AudioSource.MIC)) {
      for (hz in intArrayOf(48_000, 44_100)) {
        val minimo = AudioRecord.getMinBufferSize(hz, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        if (minimo <= 0) continue
        // Medio segundo de colchón como mínimo: un parón del hilo no pierde muestras.
        val tam = maxOf(minimo * 4, hz)
        val ar = try {
          AudioRecord(fuente, hz, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, tam)
        } catch (ignorada: Throwable) {
          null
        } ?: continue
        if (ar.state != AudioRecord.STATE_INITIALIZED) {
          try { ar.release() } catch (ignorada: Throwable) {}
          continue
        }
        frecuencia = hz
        Log.i(ETIQUETA, "audio source=$fuente rate=$hz")
        return ar
      }
    }
    return null
  }

  /**
   * Lee bloques de 1024 muestras y les pone pts en el reloj de System.nanoTime():
   *  - estimado = instante en que vuelve read() − duración del bloque;
   *  - el primer bloque ANCLA la línea de tiempo y después se avanza por muestras contadas (sin deriva ni jitter);
   *  - si la línea va ADELANTADA más de 50 ms respecto al estimado, se re-ancla (sin solapar el bloque anterior);
   *  - si va ATRASADA más de 50 ms durante toda una ventana de ~0,5 s (se perdieron muestras: desbordamiento),
   *    se re-ancla hacia delante. Se usa el MÍNIMO de la ventana para no confundir con un atasco que luego se
   *    recupera leyendo de golpe lo acumulado (ahí el conteo de muestras es el correcto).
   */
  private fun bucleAudio(ar: AudioRecord, codec: MediaCodec) {
    val info = MediaCodec.BufferInfo()
    val bloque = ByteArray(MUESTRAS_POR_BLOQUE * 2)
    var anclaNs = -1L
    var muestrasAcum = 0L
    var finAnteriorNs = Long.MIN_VALUE
    var minVentanaNs = Long.MAX_VALUE
    var bloquesVentana = 0
    var fallos = 0
    try {
      while (!parando) {
        if (hayErrorFatal()) return
        val n = ar.read(bloque, 0, bloque.size)
        if (n <= 0) {
          if (++fallos > 50) throw IllegalStateException("AudioRecord read error $n")
          continue
        }
        fallos = 0
        val ahora = System.nanoTime()
        val muestras = n / 2
        val durNs = muestras * 1_000_000_000L / frecuencia
        val estimado = ahora - durNs
        if (anclaNs < 0) {
          anclaNs = estimado
          muestrasAcum = 0
        }
        var pts = anclaNs + muestrasAcum * 1_000_000_000L / frecuencia
        val desv = estimado - pts
        if (desv < -DERIVA_MAX_NS) {
          pts = maxOf(estimado, finAnteriorNs)
          anclaNs = pts - muestrasAcum * 1_000_000_000L / frecuencia
          minVentanaNs = Long.MAX_VALUE
          bloquesVentana = 0
        } else {
          if (desv < minVentanaNs) minVentanaNs = desv
          if (++bloquesVentana >= BLOQUES_VENTANA) {
            if (minVentanaNs > DERIVA_MAX_NS) {
              anclaNs += minVentanaNs
              pts += minVentanaNs
              Log.w(ETIQUETA, "audio re-anchored (+${minVentanaNs / 1_000_000} ms)")
            }
            minVentanaNs = Long.MAX_VALUE
            bloquesVentana = 0
          }
        }
        if (pts < finAnteriorNs) pts = finAnteriorNs
        muestrasAcum += muestras
        finAnteriorNs = pts + durNs
        encolarAudio(codec, bloque, n, (pts + AJUSTE_AUDIO_NS) / 1000L, info)
        drenarAudio(codec, info, hastaEos = false)
      }
      enviarEosAudio(codec, (maxOf(finAnteriorNs, 0L) + AJUSTE_AUDIO_NS) / 1000L, info)
      drenarAudio(codec, info, hastaEos = true)
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "audio thread stopped: ${t.javaClass.simpleName}: ${t.message}")
      synchronized(cerrojo) { desactivarAudioLocked() }
    } finally {
      try { ar.stop() } catch (ignorada: Throwable) {}
    }
  }

  private fun encolarAudio(codec: MediaCodec, datos: ByteArray, n: Int, ptsUs: Long, info: MediaCodec.BufferInfo) {
    var off = 0
    var intentos = 0
    while (off < n) {
      val idx = codec.dequeueInputBuffer(ESPERA_CODEC_US)
      if (idx < 0) {
        drenarAudio(codec, info, hastaEos = false)
        if (++intentos > 100) { Log.w(ETIQUETA, "audio block dropped"); return }
        continue
      }
      val ib = codec.getInputBuffer(idx)
      if (ib == null) {
        codec.queueInputBuffer(idx, 0, 0, ptsUs, 0)
        return
      }
      ib.clear()
      val trozo = minOf(n - off, ib.remaining()) and 1.inv() // múltiplo de 2 bytes (PCM16)
      if (trozo <= 0) {
        codec.queueInputBuffer(idx, 0, 0, ptsUs, 0)
        return
      }
      ib.put(datos, off, trozo)
      codec.queueInputBuffer(idx, 0, trozo, ptsUs + (off / 2) * 1_000_000L / frecuencia, 0)
      off += trozo
    }
  }

  private fun enviarEosAudio(codec: MediaCodec, ptsUs: Long, info: MediaCodec.BufferInfo) {
    val limite = System.nanoTime() + 1_000_000_000L
    while (System.nanoTime() < limite) {
      val idx = codec.dequeueInputBuffer(ESPERA_CODEC_US)
      if (idx >= 0) {
        codec.queueInputBuffer(idx, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
        return
      }
      drenarAudio(codec, info, hastaEos = false)
    }
  }

  private fun drenarAudio(codec: MediaCodec, info: MediaCodec.BufferInfo, hastaEos: Boolean) {
    val limite = System.nanoTime() + 2_000_000_000L
    while (true) {
      val idx = codec.dequeueOutputBuffer(info, if (hastaEos) ESPERA_CODEC_US else 0L)
      when {
        idx == MediaCodec.INFO_TRY_AGAIN_LATER -> if (!hastaEos || System.nanoTime() > limite) return
        idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> alFormato(PISTA_AUDIO, codec.outputFormat)
        idx >= 0 -> {
          val fin = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
          try {
            val buf = codec.getOutputBuffer(idx)
            if (buf != null && (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && info.size > 0) {
              synchronized(cerrojo) { procesarAudioLocked(buf, info.offset, info.size, info.presentationTimeUs) }
            }
          } finally {
            codec.releaseOutputBuffer(idx, false)
          }
          if (fin) return
        }
      }
    }
  }

  /** ptsAbsUs en el reloj de System.nanoTime() (µs). */
  private fun procesarAudioLocked(buf: ByteBuffer, offset: Int, size: Int, ptsAbsUs: Long) {
    if (!audioActivo || errorFatal != null) return
    if (videoPts0Us < 0) {
      // Aún no hay cero: se guarda copiado. Tope ~13 s de AAC por si el vídeo tardara.
      audioPrevio.add(Muestra(PISTA_AUDIO, copiar(buf, offset, size), ptsAbsUs, 0))
      if (audioPrevio.size > MAX_AUDIO_PREVIO) audioPrevio.removeAt(0)
      return
    }
    if (ptsAbsUs < videoPts0Us) return // anterior al primer fotograma
    if (ptsAbsUs * 1000L >= tFinNs) return // después del tope o de parar
    var rel = ptsAbsUs - videoPts0Us
    if (rel <= ultimoAudioRelUs) rel = ultimoAudioRelUs + 1
    ultimoAudioRelUs = rel
    muestrasAudio++
    entregarLocked(PISTA_AUDIO, buf, offset, size, rel, 0)
  }

  /** Sin audio a partir de aquí. Si el muxer ya arrancó con pista de audio, esa pista se queda con lo grabado. */
  private fun desactivarAudioLocked() {
    if (!audioActivo || muxerIniciado) return
    audioActivo = false
    formatoAudio = null
    pendientes.removeAll { it.pista == PISTA_AUDIO }
    audioPrevio.clear()
    muestrasAudio = 0
    ultimoAudioRelUs = -1L
    intentarArrancarMuxerLocked()
  }

  // ================================================================ muxer

  private fun alFormato(pista: Int, fmt: MediaFormat) {
    synchronized(cerrojo) {
      if (muxerIniciado) {
        Log.w(ETIQUETA, "output format changed after muxer start (track $pista), ignored")
        return
      }
      if (pista == PISTA_VIDEO) formatoVideo = fmt else if (audioActivo) formatoAudio = fmt
      intentarArrancarMuxerLocked()
    }
  }

  /** Arranca el muxer cuando hay formato de vídeo, de audio (si hay audio) y un primer fotograma; vacía lo guardado. */
  private fun intentarArrancarMuxerLocked() {
    if (muxerIniciado || errorFatal != null) return
    val fv = formatoVideo ?: return
    if (videoPts0Us < 0) return
    val fa = formatoAudio
    if (audioActivo && fa == null) return
    val mx = muxer ?: return
    try {
      pistaVideo = mx.addTrack(fv)
      pistaAudio = if (audioActivo && fa != null) mx.addTrack(fa) else -1
      mx.start()
      muxerIniciado = true
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "muxer start failed: ${t.javaClass.simpleName}")
      errorFatal = t
      return
    }
    val lista = ArrayList(pendientes)
    pendientes.clear()
    for (m in lista) {
      if (m.pista == PISTA_AUDIO && pistaAudio < 0) continue
      entregarLocked(m.pista, ByteBuffer.wrap(m.datos), 0, m.datos.size, m.ptsUs, m.flags)
    }
  }

  /** Escribe en el muxer (sincronizado por `cerrojo`) o, si aún no arrancó, guarda una copia. */
  private fun entregarLocked(pista: Int, buf: ByteBuffer, offset: Int, size: Int, ptsRelUs: Long, flags: Int) {
    if (errorFatal != null) return
    if (!muxerIniciado) {
      pendientes.add(Muestra(pista, copiar(buf, offset, size), ptsRelUs, flags))
      return
    }
    val real = if (pista == PISTA_VIDEO) pistaVideo else pistaAudio
    if (real < 0) return
    try {
      val directo: ByteBuffer
      val off: Int
      if (buf.isDirect) {
        directo = buf
        off = offset
      } else {
        directo = bufferDeTrabajo(size)
        directo.put(buf.array(), buf.arrayOffset() + offset, size)
        off = 0
      }
      directo.clear()
      directo.limit(off + size)
      directo.position(off)
      infoEscritura.set(off, size, ptsRelUs, flags)
      muxer!!.writeSampleData(real, directo, infoEscritura)
    } catch (t: Throwable) {
      Log.w(ETIQUETA, "writeSampleData failed: ${t.javaClass.simpleName}")
      errorFatal = t
    }
  }

  private fun bufferDeTrabajo(size: Int): ByteBuffer {
    val actual = trabajo
    val b = if (actual != null && actual.capacity() >= size) actual else ByteBuffer.allocateDirect(maxOf(size, 64 * 1024))
    trabajo = b
    b.clear()
    return b
  }

  private fun copiar(buf: ByteBuffer, offset: Int, size: Int): ByteArray {
    val copia = ByteArray(size)
    val dup = buf.duplicate()
    dup.clear()
    dup.limit(offset + size)
    dup.position(offset)
    dup.get(copia)
    return copia
  }

  companion object {
    private const val ETIQUETA = "AvatarGrabador"
    private const val BITRATE_VIDEO = 6_000_000
    private const val BITRATE_AUDIO = 128_000
    private const val PISTA_VIDEO = 0
    private const val PISTA_AUDIO = 1
    private const val ESPERA_CODEC_US = 10_000L
    /** 1024 muestras = una trama AAC (21,3 ms a 48 kHz). */
    private const val MUESTRAS_POR_BLOQUE = 1024
    private const val DERIVA_MAX_NS = 50_000_000L
    /** ~0,5 s de bloques para decidir que se perdieron muestras. */
    private const val BLOQUES_VENTANA = 24
    private const val MAX_AUDIO_PREVIO = 600
    /**
     * Corrección fija del audio respecto al vídeo (ns, + = el audio suena más tarde). 0 hasta medirlo en el
     * teléfono con una prueba de palmada: la latencia de la cámara al pintado suele ser mayor que la del micrófono.
     */
    private const val AJUSTE_AUDIO_NS = 0L
    internal const val SUFIJO_TEMPORAL = ".faststart"

    /** Duración que declara el archivo (lee el moov). -1 si no se puede leer. */
    internal fun duracionDelArchivoMs(f: File): Long {
      val r = MediaMetadataRetriever()
      return try {
        r.setDataSource(f.absolutePath)
        r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: -1L
      } catch (ignorada: Throwable) {
        -1L
      } finally {
        try { r.release() } catch (ignorada: Throwable) {}
      }
    }
  }
}

// ==================================================================== faststart

/**
 * «Faststart»: si el `moov` está DESPUÉS de los `mdat`, lo pasa delante (para que un reproductor pueda empezar sin
 * leer el final del archivo) sumando su tamaño a cada offset de `stco`/`co64`. Kotlin/Java puro (probable en tests).
 *
 * Es conservadora: ante cualquier cosa que no sea el caso sencillo de MediaMuxer (un moov, todos los mdat antes que
 * él, un offset que no apunte dentro de los mdat, un stco que desbordaría 32 bits…) NO toca nada y devuelve false.
 * Escribe un temporal, lo pasa por `validar` y solo entonces sustituye al original (rename en la misma carpeta).
 * true = el archivo queda con el moov delante (ya lo estaba o se movió).
 */
internal fun moverMoovAlPrincipio(ruta: String, validar: (File) -> Boolean = { true }): Boolean {
  val original = File(ruta)
  val temporal = File(ruta + GrabadorMp4.SUFIJO_TEMPORAL)
  try {
    RandomAccessFile(original, "r").use { raf ->
      val largo = raf.length()
      val cajas = CajasMp4.leerNivelSuperior(raf, largo) ?: return false
      val moovs = cajas.filter { it.tipo == "moov" }
      if (moovs.size != 1) return false
      val moov = moovs[0]
      val mdats = cajas.filter { it.tipo == "mdat" }
      if (mdats.isEmpty()) return false
      val primerMdat = mdats.minOf { it.inicio }
      if (moov.inicio < primerMdat) return true // ya está delante
      if (mdats.any { it.inicio > moov.inicio }) return false
      if (moov.tam > 64L * 1024 * 1024) return false

      val bytes = ByteArray(moov.tam.toInt())
      raf.seek(moov.inicio)
      raf.readFully(bytes)
      if (!CajasMp4.desplazarOffsets(bytes, 0, bytes.size, moov.tam, primerMdat)) return false

      FileOutputStream(temporal).use { salida ->
        val destino = salida.channel
        val origen = raf.channel
        CajasMp4.copiar(origen, 0, primerMdat, destino)
        val b = ByteBuffer.wrap(bytes)
        while (b.hasRemaining()) destino.write(b)
        CajasMp4.copiar(origen, primerMdat, moov.inicio - primerMdat, destino)
        val finMoov = moov.inicio + moov.tam
        CajasMp4.copiar(origen, finMoov, largo - finMoov, destino)
        salida.fd.sync()
      }
      if (temporal.length() != largo) {
        temporal.delete()
        return false
      }
    }
    if (!validar(temporal) || !temporal.renameTo(original)) {
      temporal.delete()
      return false
    }
    return true
  } catch (ignorada: Throwable) {
    temporal.delete()
    return false
  }
}

private object CajasMp4 {
  class Caja(val tipo: String, val inicio: Long, val tam: Long)

  private val CONTENEDORES = setOf("moov", "trak", "mdia", "minf", "stbl")

  fun leerNivelSuperior(raf: RandomAccessFile, largo: Long): List<Caja>? {
    val lista = ArrayList<Caja>()
    val cab = ByteArray(16)
    var pos = 0L
    while (pos < largo) {
      if (largo - pos < 8) return null
      raf.seek(pos)
      raf.readFully(cab, 0, 8)
      var tam = u32(cab, 0)
      val tipo = String(cab, 4, 4, Charsets.US_ASCII)
      var cabecera = 8L
      if (tam == 1L) {
        if (largo - pos < 16) return null
        raf.readFully(cab, 8, 8)
        tam = u64(cab, 8)
        cabecera = 16L
      } else if (tam == 0L) {
        tam = largo - pos
      }
      if (tam < cabecera || tam > largo - pos) return null
      lista += Caja(tipo, pos, tam)
      pos += tam
    }
    return lista
  }

  /** Recorre las cajas de [ini, fin) de `b` y suma `desp` a cada offset de stco/co64. false = no es seguro. */
  fun desplazarOffsets(b: ByteArray, ini: Int, fin: Int, desp: Long, umbral: Long): Boolean {
    var pos = ini
    while (pos < fin) {
      if (fin - pos < 8) return false
      var tam = u32(b, pos)
      val tipo = String(b, pos + 4, 4, Charsets.US_ASCII)
      var cab = 8
      if (tam == 1L) {
        if (fin - pos < 16) return false
        tam = u64(b, pos + 8)
        cab = 16
      } else if (tam == 0L) {
        tam = (fin - pos).toLong()
      }
      if (tam < cab || tam > (fin - pos).toLong()) return false
      val finCaja = pos + tam.toInt()
      when (tipo) {
        in CONTENEDORES -> if (!desplazarOffsets(b, pos + cab, finCaja, desp, umbral)) return false
        "stco" -> {
          val base = pos + cab + 4 // versión + flags
          if (base + 4 > finCaja) return false
          val n = u32(b, base)
          if (n > (finCaja - base - 4) / 4) return false
          for (i in 0 until n.toInt()) {
            val p = base + 4 + i * 4
            val off = u32(b, p)
            if (off < umbral) return false
            val nuevo = off + desp
            if (nuevo > 0xFFFFFFFFL) return false
            put32(b, p, nuevo)
          }
        }
        "co64" -> {
          val base = pos + cab + 4
          if (base + 4 > finCaja) return false
          val n = u32(b, base)
          if (n > (finCaja - base - 4) / 8) return false
          for (i in 0 until n.toInt()) {
            val p = base + 4 + i * 8
            val off = u64(b, p)
            if (off < umbral) return false
            put64(b, p, off + desp)
          }
        }
      }
      pos = finCaja
    }
    return pos == fin
  }

  fun copiar(origen: FileChannel, desde: Long, cuenta: Long, destino: FileChannel) {
    var hecho = 0L
    var vacios = 0
    while (hecho < cuenta) {
      val n = origen.transferTo(desde + hecho, cuenta - hecho, destino)
      if (n <= 0) {
        if (++vacios > 8) throw java.io.IOException("transferTo stalled")
      } else {
        vacios = 0
        hecho += n
      }
    }
  }

  private fun u32(b: ByteArray, p: Int): Long =
    ((b[p].toLong() and 0xFF) shl 24) or ((b[p + 1].toLong() and 0xFF) shl 16) or
      ((b[p + 2].toLong() and 0xFF) shl 8) or (b[p + 3].toLong() and 0xFF)

  private fun u64(b: ByteArray, p: Int): Long = (u32(b, p) shl 32) or u32(b, p + 4)

  private fun put32(b: ByteArray, p: Int, v: Long) {
    b[p] = (v ushr 24).toByte()
    b[p + 1] = (v ushr 16).toByte()
    b[p + 2] = (v ushr 8).toByte()
    b[p + 3] = v.toByte()
  }

  private fun put64(b: ByteArray, p: Int, v: Long) {
    put32(b, p, v ushr 32)
    put32(b, p + 4, v and 0xFFFFFFFFL)
  }
}

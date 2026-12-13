package expo.modules.avatarenvivo

import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

/*
 * PIEZAS de la cámara del Weël: efectos en la cara, stickers y marcos. Las DIBUJA EL DUEÑO (LISTA-PARA-DISENAR.md);
 * esto es solo el CARGADOR GENÉRICO que las coloca, igual para todas: una imagen PNG con transparencia y unos pocos
 * números que dicen dónde va. Ninguna pieza está escrita aquí.
 *
 *  · 'cara'    → sigue la cabeza. Se ancla a un punto de la cara (ANCLAS) y `centro` dice qué punto de la imagen cae
 *                encima (el «punto rojo» del diseño). `ancho` en anchos de cara. Gira con la cabeza y se estrecha al
 *                girarla de lado, como el avatar simple.
 *  · 'sticker' → fijo en la pantalla: `posicion` (0..1) del centro, `ancho` en fracción del ancho del vídeo, `rotacion`.
 *  · 'marco'   → cubre el vídeo entero (diseño 1080×1920 con el centro transparente). Como mucho uno.
 *
 * Kotlin puro (sin android.*): LectorDePiezas y ColocacionDePiezas se prueban en la JVM (PiezasTest).
 * Mismo contrato que `PiezaColocada` en src/AvatarEnVivo.types.ts.
 */

enum class TipoDePieza(val js: String) {
  CARA("cara"), STICKER("sticker"), MARCO("marco");
  companion object { fun deJs(s: Any?) = values().firstOrNull { it.js == s } }
}

/** Puntos de la cara a los que se puede anclar una pieza (índices de MediaPipe Face Mesh). */
enum class AnclaDePieza(val js: String) {
  /** Entre los dos ojos (gafas, antifaz). */
  OJOS("ojos"),
  /** Centro de la frente. */
  FRENTE("frente"),
  /** Parte alta de la frente, donde empieza el pelo (sombreros, gorros, coronas, orejas). */
  CORONILLA("coronilla"),
  /** Por encima de la cabeza (aureola). */
  SOBRE_CABEZA("sobre-cabeza"),
  /** Punta de la nariz. */
  NARIZ("nariz"),
  /** Entre la nariz y el labio superior (bigote). */
  LABIO("labio"),
  /** Barbilla. */
  BARBILLA("barbilla"),
  /** A la altura de las mejillas, centrado (pecas, brillos: una pieza que abarca las dos). */
  MEJILLAS("mejillas"),
  /** Centro de la cara (lo que va alrededor de la cabeza). */
  CABEZA("cabeza");
  companion object { fun deJs(s: Any?) = values().firstOrNull { it.js == s } }
}

class PiezaNativa(
  val id: String,
  val tipo: TipoDePieza,
  val imagen: String,
  val ancla: AnclaDePieza,
  /** Punto de la imagen (0..1) que cae sobre el ancla. */
  val centroX: Float,
  val centroY: Float,
  /** 'cara': anchos de cara; 'sticker': fracción del ancho del vídeo; 'marco': no se usa. */
  val ancho: Float,
  /** 'sticker': centro en el vídeo (0..1). */
  val posX: Float,
  val posY: Float,
  /** 'sticker': grados, sentido horario. */
  val rotacion: Float,
  val opacidad: Float,
)

object LectorDePiezas {
  /** Tope de piezas a la vez: cada una es una textura y un dibujo más por fotograma. */
  const val MAX_PIEZAS = 8
  private val ID = Regex("^[a-z0-9][a-z0-9-]{0,63}$")

  /**
   * Lee la lista que llega de JS. Lo que no vale se DESCARTA (nunca rompe la cámara): sin id válido, tipo desconocido,
   * sin imagen o un segundo marco. Los números se recortan a rangos sanos.
   */
  fun leer(lista: List<*>?): List<PiezaNativa> {
    if (lista == null) return emptyList()
    val sal = ArrayList<PiezaNativa>()
    var hayMarco = false
    for (e in lista) {
      if (sal.size >= MAX_PIEZAS) break
      val m = e as? Map<*, *> ?: continue
      val id = m["id"] as? String ?: continue
      if (!ID.matches(id)) continue
      val tipo = TipoDePieza.deJs(m["tipo"]) ?: continue
      val imagen = (m["imagen"] as? String)?.trim().orEmpty()
      if (imagen.isEmpty()) continue
      if (tipo == TipoDePieza.MARCO) { if (hayMarco) continue; hayMarco = true }
      val ancla = if (tipo == TipoDePieza.CARA) (AnclaDePieza.deJs(m["ancla"]) ?: continue) else AnclaDePieza.CABEZA
      val centro = par(m["centro"], 0.5f, 0.5f)
      val pos = par(m["posicion"], 0.5f, 0.5f)
      val anchoPorDefecto = if (tipo == TipoDePieza.STICKER) 0.3f else 1f
      sal.add(
        PiezaNativa(
          id = id, tipo = tipo, imagen = imagen, ancla = ancla,
          centroX = centro.first.coerceIn(0f, 1f), centroY = centro.second.coerceIn(0f, 1f),
          ancho = num(m["ancho"], anchoPorDefecto).coerceIn(0.05f, if (tipo == TipoDePieza.CARA) 4f else 1.5f),
          posX = pos.first.coerceIn(0f, 1f), posY = pos.second.coerceIn(0f, 1f),
          rotacion = num(m["rotacion"], 0f).coerceIn(-360f, 360f),
          opacidad = num(m["opacidad"], 1f).coerceIn(0f, 1f),
        )
      )
    }
    return sal
  }

  private fun num(v: Any?, def: Float): Float {
    val f = (v as? Number)?.toFloat() ?: return def
    return if (f.isFinite()) f else def
  }

  private fun par(v: Any?, dx: Float, dy: Float): Pair<Float, Float> {
    val l = v as? List<*> ?: return dx to dy
    if (l.size != 2) return dx to dy
    return num(l[0], dx) to num(l[1], dy)
  }
}

object ColocacionDePiezas {
  /**
   * Las 4 esquinas (sup-izq, sup-der, inf-izq, inf-der; px del fotograma derecho, sin espejo) de una pieza de CARA.
   * `aspecto` = alto/ancho de su imagen; `guinada` en grados (EstadoDeCara.guinada). false si los puntos no sirven.
   */
  fun cara(U: FloatArray, p: PiezaNativa, aspecto: Float, guinada: Float, q: FloatArray): Boolean {
    if (U.size < 2 * Geometria.N_CARA) return false
    val anchoCara = hypot((U[2 * 454] - U[2 * 234]).toDouble(), (U[2 * 454 + 1] - U[2 * 234 + 1]).toDouble())
    if (!(anchoCara > 1.0)) return false
    val ang = atan2((U[2 * 263 + 1] - U[2 * 33 + 1]).toDouble(), (U[2 * 263] - U[2 * 33]).toDouble())
    val co = cos(ang); val si = sin(ang)
    // «arriba» de la cara en coordenadas de imagen (y hacia abajo): perpendicular al eje de los ojos.
    val arribaX = si; val arribaY = -co
    val (ax0, ay0) = punto(U, p.ancla)
    var ax = ax0; var ay = ay0
    if (p.ancla == AnclaDePieza.SOBRE_CABEZA) { ax += arribaX * 0.3 * anchoCara; ay += arribaY * 0.3 * anchoCara }
    val sx = 0.8 + 0.2 * cos(guinada * Math.PI / 180.0)
    val w = p.ancho * anchoCara
    val h = w * aspecto
    val x0 = -p.centroX * w * sx; val x1 = (1 - p.centroX) * w * sx
    val y0 = -p.centroY * h; val y1 = (1 - p.centroY) * h
    esquinas(q, ax, ay, co, si, x0, y0, x1, y1)
    return true
  }

  /** Esquinas de un sticker en px del fotograma de salida lw×lh. */
  fun sticker(p: PiezaNativa, aspecto: Float, lw: Int, lh: Int, q: FloatArray) {
    val w = p.ancho * lw.toDouble()
    val h = w * aspecto
    val a = p.rotacion * Math.PI / 180.0
    esquinas(q, p.posX * lw.toDouble(), p.posY * lh.toDouble(), cos(a), sin(a), -w / 2, -h / 2, w / 2, h / 2)
  }

  /** El marco cubre el fotograma entero. */
  fun marco(lw: Int, lh: Int, q: FloatArray) {
    q[0] = 0f; q[1] = 0f; q[2] = lw.toFloat(); q[3] = 0f
    q[4] = 0f; q[5] = lh.toFloat(); q[6] = lw.toFloat(); q[7] = lh.toFloat()
  }

  /** El ancla de la pieza en px (sin el desplazamiento de SOBRE_CABEZA). */
  fun punto(U: FloatArray, a: AnclaDePieza): Pair<Double, Double> {
    fun px(i: Int) = U[2 * i].toDouble()
    fun py(i: Int) = U[2 * i + 1].toDouble()
    fun medio(vararg idx: Int): Pair<Double, Double> {
      var x = 0.0; var y = 0.0
      for (i in idx) { x += px(i); y += py(i) }
      return x / idx.size to y / idx.size
    }
    return when (a) {
      AnclaDePieza.OJOS -> medio(33, 133, 362, 263)
      AnclaDePieza.FRENTE -> medio(151)
      AnclaDePieza.CORONILLA, AnclaDePieza.SOBRE_CABEZA -> medio(10)
      AnclaDePieza.NARIZ -> medio(1)
      AnclaDePieza.LABIO -> medio(164)
      AnclaDePieza.BARBILLA -> medio(152)
      AnclaDePieza.MEJILLAS -> medio(50, 280)
      AnclaDePieza.CABEZA -> medio(*Geometria.OVALO)
    }
  }

  /** tr(x, y) = [cx + x·cos − y·sin, cy + x·sin + y·cos] en sup-izq, sup-der, inf-izq, inf-der (como cuadrilatero). */
  private fun esquinas(q: FloatArray, cx: Double, cy: Double, co: Double, si: Double, x0: Double, y0: Double, x1: Double, y1: Double) {
    q[0] = (cx + x0 * co - y0 * si).toFloat(); q[1] = (cy + x0 * si + y0 * co).toFloat()
    q[2] = (cx + x1 * co - y0 * si).toFloat(); q[3] = (cy + x1 * si + y0 * co).toFloat()
    q[4] = (cx + x0 * co - y1 * si).toFloat(); q[5] = (cy + x0 * si + y1 * co).toFloat()
    q[6] = (cx + x1 * co - y1 * si).toFloat(); q[7] = (cy + x1 * si + y1 * co).toFloat()
  }
}

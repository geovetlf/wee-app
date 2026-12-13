package expo.modules.avatarenvivo

import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/*
 * FILTROS DE COLOR del Weël (decisión del dueño, 2026-11-29: lo primero de los filtros gratis). Todo en el teléfono:
 * cada filtro es un puñado de AJUSTES (exposición, balance, contraste, saturación, virado…) que se HORNEAN una vez en
 * una tabla 3D de color (LUT, tira de N×N×N) y la GPU la aplica a cada píxel en el último pase (Shaders.FRAG_POST).
 * El grano y la viñeta dependen de la posición del píxel, así que van como uniformes aparte, no en la tabla.
 *
 * Kotlin puro (sin android.*): se prueba en la JVM (FiltrosDeColorTest).
 *
 * Los IDENTIFICADORES viajan desde JS (`constants/filtrosWeel.ts`) y son estables: no se traducen ni se renombran.
 * Los NOMBRES que lee la persona viven en i18n (`weelCamera.filter.<id>`); aquí no hay ni un texto de interfaz.
 * Nombres e ideas de tono: propuesta de LISTA-PARA-DISENAR.md § 1, a falta de que el dueño los confirme.
 */

/** Ajustes de un filtro. Todos a 0 = sin cambios. */
class AjusteDeColor(
  /** Pasos de diafragma: el color se multiplica por 2^exposicion. */
  val exposicion: Float = 0f,
  /** −1..1. Positivo = curva en S (más contraste); negativo = hacia el gris medio. */
  val contraste: Float = 0f,
  /** −1..1. −1 = gris. */
  val saturacion: Float = 0f,
  /** −1..1. Como la saturación, pero sobre todo en los colores apagados (respeta la piel). */
  val vida: Float = 0f,
  /** −1 (frío, azul) .. 1 (cálido, ámbar). */
  val temperatura: Float = 0f,
  /** −1 (verde) .. 1 (magenta). */
  val tinte: Float = 0f,
  /** 0..0,3. Levanta los negros (aspecto desvaído). */
  val desvaido: Float = 0f,
  /** Color que se suma en las sombras (RGB, −0,2..0,2). */
  val sombras: FloatArray = CERO,
  /** Color que se suma en las luces (RGB, −0,2..0,2). */
  val luces: FloatArray = CERO,
  /** Blanco y negro (luminancia Rec. 709). */
  val monocromo: Boolean = false,
  /** 0..1. Grano animado (shader). */
  val grano: Float = 0f,
  /** 0..1. Oscurecimiento de las esquinas (shader). */
  val vineta: Float = 0f,
) {
  /** true si la tabla de color no cambia nada (el pase final se salta la LUT). */
  val esIdentidad: Boolean
    get() = exposicion == 0f && contraste == 0f && saturacion == 0f && vida == 0f && temperatura == 0f &&
      tinte == 0f && desvaido == 0f && !monocromo && sombras.all { it == 0f } && luces.all { it == 0f }

  companion object {
    private val CERO = floatArrayOf(0f, 0f, 0f)
  }
}

object FiltrosDeColor {
  /** Lado de la tabla: 32 niveles por canal → textura de 1024×32 (potencia de dos, cabe en cualquier GPU). */
  const val N_LUT = 32

  /** El filtro que no toca nada. Es el valor por defecto y lo que se usa con un id desconocido. */
  const val ORIGINAL = "original"

  /**
   * Catálogo en el ORDEN en que se ofrecen. Debe tener exactamente los mismos ids que `FILTROS_DE_COLOR` en
   * `constants/filtrosWeel.ts` (lo comprueba `__tests__/filtros-weel.test.mjs`).
   */
  val CATALOGO: LinkedHashMap<String, AjusteDeColor> = linkedMapOf(
    ORIGINAL to AjusteDeColor(),
    // 1 · Sin cambios, solo un poco más de vida.
    "natural" to AjusteDeColor(exposicion = 0.04f, contraste = 0.08f, vida = 0.18f),
    // 2 · Cálido, atardecer, con un toque dorado (#F5B731).
    "dorado" to AjusteDeColor(
      temperatura = 0.45f, tinte = 0.04f, contraste = 0.06f, saturacion = 0.05f,
      sombras = floatArrayOf(0.03f, 0.012f, -0.02f), luces = floatArrayOf(0.06f, 0.04f, -0.03f), vineta = 0.15f,
    ),
    // 3 · Luz suave de cielo nublado.
    "lima" to AjusteDeColor(exposicion = 0.08f, contraste = -0.14f, saturacion = -0.12f, temperatura = -0.08f, desvaido = 0.05f),
    // 4 · Azul frío, contraste alto.
    "noche" to AjusteDeColor(
      exposicion = -0.08f, contraste = 0.32f, saturacion = -0.1f, temperatura = -0.5f,
      sombras = floatArrayOf(-0.02f, 0f, 0.06f), vineta = 0.25f,
    ),
    // 5 · Clásico, contraste suave.
    "bn" to AjusteDeColor(contraste = 0.12f, desvaido = 0.03f, monocromo = true),
    // 6 · Tonos de película: sombras verdosas y piel cálida.
    "cine" to AjusteDeColor(
      contraste = 0.18f, saturacion = -0.08f,
      sombras = floatArrayOf(-0.02f, 0.04f, 0.035f), luces = floatArrayOf(0.06f, 0.03f, -0.03f), vineta = 0.2f,
    ),
    // 7 · Desvaído, como foto antigua, con grano.
    "vintage" to AjusteDeColor(
      contraste = -0.08f, saturacion = -0.3f, temperatura = 0.25f, desvaido = 0.12f,
      sombras = floatArrayOf(0.04f, 0.02f, 0f), grano = 0.35f, vineta = 0.3f,
    ),
    // 8 · Colores intensos para comida y viajes.
    "vivo" to AjusteDeColor(contraste = 0.15f, saturacion = 0.3f, vida = 0.3f),
    // 9 · Suave y claro.
    "pastel" to AjusteDeColor(exposicion = 0.12f, contraste = -0.18f, saturacion = -0.25f, desvaido = 0.1f, luces = floatArrayOf(0.02f, 0f, 0.03f)),
    // 10 · Brillante, cálido, piel bronceada.
    "verano" to AjusteDeColor(
      exposicion = 0.1f, contraste = 0.08f, saturacion = 0.15f, vida = 0.1f, temperatura = 0.3f,
      luces = floatArrayOf(0.04f, 0.02f, 0f),
    ),
  )

  /** El ajuste de un id; un id desconocido (o null) = ORIGINAL, nunca un error. */
  fun de(id: String?): AjusteDeColor = CATALOGO[id] ?: CATALOGO.getValue(ORIGINAL)

  /** Aplica el ajuste a un color 0..1 y escribe el resultado (0..1) en `sal`. La MISMA cuenta que hornea la LUT. */
  fun aplicar(a: AjusteDeColor, r0: Float, g0: Float, b0: Float, sal: FloatArray) {
    // 1) exposición
    val e = 2f.pow(a.exposicion)
    var r = r0 * e; var g = g0 * e; var b = b0 * e
    // 2) balance de blancos: temperatura (rojo ↔ azul) y tinte (verde ↔ magenta)
    r *= 1f + 0.12f * a.temperatura
    b *= 1f - 0.12f * a.temperatura
    g *= 1f - 0.08f * a.tinte
    // 3) contraste alrededor del gris medio
    r = contrastar(r, a.contraste); g = contrastar(g, a.contraste); b = contrastar(b, a.contraste)
    // 4) saturación y vida
    var l = luma(r, g, b)
    if (a.monocromo) {
      r = l; g = l; b = l
    } else if (a.saturacion != 0f || a.vida != 0f) {
      val mx = max(r, max(g, b)); val mn = min(r, min(g, b))
      val satActual = if (mx > 1e-5f) (mx - mn) / mx else 0f
      val k = 1f + a.saturacion + a.vida * (1f - satActual)
      r = l + (r - l) * k; g = l + (g - l) * k; b = l + (b - l) * k
    }
    // 5) virado: color en sombras y en luces
    l = luma(r, g, b).coerceIn(0f, 1f)
    val ps = (1f - l) * (1f - l)
    val pl = l * l
    r += a.sombras[0] * ps + a.luces[0] * pl
    g += a.sombras[1] * ps + a.luces[1] * pl
    b += a.sombras[2] * ps + a.luces[2] * pl
    // 6) desvaído: los negros no llegan a negro
    val d = a.desvaido
    r = d + r * (1f - d); g = d + g * (1f - d); b = d + b * (1f - d)
    sal[0] = r.coerceIn(0f, 1f); sal[1] = g.coerceIn(0f, 1f); sal[2] = b.coerceIn(0f, 1f)
  }

  /**
   * Hornea la LUT en RGBA de 8 bits: textura de (n·n)×n donde el texel (b·n + r, g) guarda el color de entrada
   * (r, g, b)/(n−1) ya transformado. El shader interpola dentro de la casilla (lineal de la GPU) y entre casillas de azul.
   */
  fun hornearLut(a: AjusteDeColor, n: Int = N_LUT): ByteArray {
    require(n in 2..64) { "lut size" }
    val ancho = n * n
    val bytes = ByteArray(ancho * n * 4)
    val sal = FloatArray(3)
    val paso = 1f / (n - 1)
    for (g in 0 until n) for (b in 0 until n) for (r in 0 until n) {
      aplicar(a, r * paso, g * paso, b * paso, sal)
      val i = 4 * (g * ancho + b * n + r)
      bytes[i] = aByte(sal[0]); bytes[i + 1] = aByte(sal[1]); bytes[i + 2] = aByte(sal[2]); bytes[i + 3] = -1
    }
    return bytes
  }

  private fun aByte(x: Float): Byte = (x * 255f).roundToInt().coerceIn(0, 255).toByte()

  private fun luma(r: Float, g: Float, b: Float) = 0.2126f * r + 0.7152f * g + 0.0722f * b

  /** Positivo: mezcla hacia una curva en S (smoothstep). Negativo: hacia el gris medio. Sin salirse de 0..1. */
  private fun contrastar(x0: Float, c: Float): Float {
    val x = x0.coerceIn(0f, 1f)
    if (c == 0f) return x
    return if (c > 0f) {
      val s = x * x * (3f - 2f * x)
      x + (s - x) * c
    } else {
      x + (0.5f - x) * (-c) * 0.5f
    }
  }
}

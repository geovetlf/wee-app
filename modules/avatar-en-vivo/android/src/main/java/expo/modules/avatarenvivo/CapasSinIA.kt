package expo.modules.avatarenvivo

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader

/*
 * Avatar en vivo — capas de ojo cerrado e interior de boca, SIN IA (coste 0). Port de poc/avatar-en-vivo/js/capas.js
 * (texturaSombraParpado, texturaBoca v2, uvBoca, uvParpado, abanico). Los Bitmap de Android son ARGB_8888 premultiplicado.
 */
object CapasSinIA {
  /** Coordenadas de textura del interior de la boca para BOCA_INT (11 sup + 9 inf de vuelta) + centro: 21 puntos. */
  val UV_BOCA: FloatArray = uvBoca(11, 10)
  /** Tira de la cavidad (malla.js UV_CAVIDAD): fila de arriba v=0,02, fila de abajo v=0,98. */
  val UV_CAVIDAD: FloatArray = FloatArray(44).also { uv -> for (j in 0 until 11) { uv[2 * j] = j / 10f; uv[2 * j + 1] = 0.02f; uv[2 * (11 + j)] = j / 10f; uv[2 * (11 + j) + 1] = 0.98f } }

  /** Coordenadas de textura del párpado para el contorno del ojo (9 sup + 7 inf de vuelta) + centro: 17 puntos. */
  val UV_PARPADO: FloatArray = uvParpado(9, 7)

  private fun uvBoca(nSup: Int, nInf: Int): FloatArray {
    val uv = ArrayList<Float>()
    for (j in 0 until nSup) { uv.add(j.toFloat() / (nSup - 1)); uv.add(0.02f) }
    for (j in nInf - 1 downTo 1) { uv.add(j.toFloat() / nInf); uv.add(0.98f) } // inferior, de vuelta
    uv.add(0.5f); uv.add(0.5f)
    return uv.toFloatArray()
  }

  private fun uvParpado(nSup: Int, nInfInterior: Int): FloatArray {
    val uv = ArrayList<Float>()
    for (j in 0 until nSup) { uv.add(j.toFloat() / (nSup - 1)); uv.add(0f) }
    for (j in nInfInterior downTo 1) { uv.add(j.toFloat() / (nInfInterior + 1)); uv.add(1f) }
    uv.add(0.5f); uv.add(0.6f)
    return uv.toFloatArray()
  }

  /** Índices de un abanico (centro = último vértice, índice n). */
  fun abanico(n: Int): ShortArray {
    val idx = ShortArray(3 * n)
    for (i in 0 until n) {
      idx[3 * i] = n.toShort(); idx[3 * i + 1] = i.toShort(); idx[3 * i + 2] = ((i + 1) % n).toShort()
    }
    return idx
  }

  /** Índices de una tira entre dos filas de n puntos (fila 0 = 0..n-1, fila 1 = n..2n-1). Port de tiraDeFilas(). */
  fun tiraDeFilas(n: Int): ShortArray {
    val idx = ShortArray(6 * (n - 1))
    var o = 0
    for (j in 0 until n - 1) {
      idx[o++] = j.toShort(); idx[o++] = (n + j).toShort(); idx[o++] = (j + 1).toShort()
      idx[o++] = (j + 1).toShort(); idx[o++] = (n + j).toShort(); idx[o++] = (n + j + 1).toShort()
    }
    return idx
  }

  /** Math.round de JS (los .5 suben). */
  private fun redondear(v: Double): Int = Math.floor(v + 0.5).toInt()

  /** Alfa 0..1 del canvas → 0..255 (el canvas redondea). */
  private fun alfa(a: Double): Int = redondear(a * 255.0)

  /**
   * Capa que va ENCIMA del párpado hecho con la piel de la foto (v2): sombra suave en el pliegue (arriba), un poco
   * de sombra junto a las pestañas y la línea de pestañas cerca del borde de abajo. Fuera de eso es transparente,
   * así que la piel que se ve es la de la propia foto. 64×64; v=0 párpado superior, v=1 párpado inferior.
   * Port de texturaSombraParpado() de capas.js.
   */
  fun texturaSombraParpado(piel: IntArray, pestana: IntArray): Bitmap {
    val bmp = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val relleno = Paint(Paint.ANTI_ALIAS_FLAG)
    relleno.shader = LinearGradient(
      0f, 0f, 0f, 64f,
      intArrayOf(
        Color.argb(alfa(0.30), 40, 20, 15), Color.argb(0, 40, 20, 15), Color.argb(0, 40, 20, 15),
        Color.argb(alfa(0.22), 40, 20, 15), Color.argb(alfa(0.05), 40, 20, 15),
      ),
      floatArrayOf(0f, 0.32f, 0.7f, 0.86f, 1f), Shader.TileMode.CLAMP,
    )
    c.drawRect(0f, 0f, 64f, 64f, relleno)
    // Pestañas: el color muestreado suele salir de la sombra (casi negro): se mezcla con la piel oscurecida.
    val lp = IntArray(3) { redondear(pestana[it] * 0.7 + piel[it] * 0.5 * 0.3) }
    val trazo = Paint(Paint.ANTI_ALIAS_FLAG)
    trazo.style = Paint.Style.STROKE
    trazo.color = Color.argb(alfa(0.9), lp[0], lp[1], lp[2])
    trazo.strokeWidth = 3f
    trazo.strokeCap = Paint.Cap.ROUND
    val curva = Path()
    curva.moveTo(3f, 52f)
    curva.quadTo(32f, 60f, 61f, 52f)
    c.drawPath(curva, trazo)
    return bmp
  }

  /**
   * Cavidad de la boca (v2, 128×64): SOLO fondo oscuro degradado y la lengua. Los dientes ya no se dibujan: si la
   * foto los enseña en reposo, salen de la propia foto (bandas pegadas a cada labio). v=0 labio superior, v=1 inferior.
   * Port de texturaBoca() de capas.js.
   */
  fun boca(): Bitmap {
    val bmp = Bitmap.createBitmap(128, 64, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    // Degradado radial del canvas: centro (64,30), radio interior 4 (color 0) y exterior 72 (color 1).
    val c0 = Color.parseColor("#2a0b0e")
    val c1 = Color.parseColor("#120405")
    p.shader = RadialGradient(64f, 30f, 72f, intArrayOf(c0, c0, c1), floatArrayOf(0f, 4f / 72f, 1f), Shader.TileMode.CLAMP)
    c.drawRect(0f, 0f, 128f, 64f, p)
    // lengua, al fondo y abajo, poco saturada: degradado centro (64,70), radios 4 → 44
    val l0 = Color.parseColor("#8a3a41")
    val l1 = Color.parseColor("#4a1a1e")
    p.shader = RadialGradient(64f, 70f, 44f, intArrayOf(l0, l0, l1), floatArrayOf(0f, 4f / 44f, 1f), Shader.TileMode.CLAMP)
    c.drawOval(RectF(64f - 42f, 70f - 22f, 64f + 42f, 70f + 22f), p)
    return bmp
  }
}

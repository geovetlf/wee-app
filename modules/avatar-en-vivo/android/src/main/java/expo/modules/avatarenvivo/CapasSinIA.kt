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
 * (texturaParpado, texturaBoca, uvBoca, uvParpado, abanico). Los Bitmap de Android son ARGB_8888 premultiplicado.
 */
object CapasSinIA {
  /** Coordenadas de textura del interior de la boca para BOCA_INT (11 sup + 9 inf de vuelta) + centro: 21 puntos. */
  val UV_BOCA: FloatArray = uvBoca(11, 10)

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

  /** rgb(c·f) con el mismo truncado que `| 0` de la PoC. */
  private fun rgb(c: IntArray, f: Double = 1.0): Int = Color.rgb(
    minOf(255.0, c[0] * f).toInt(), minOf(255.0, c[1] * f).toInt(), minOf(255.0, c[2] * f).toInt(),
  )

  /**
   * Textura del párpado cerrado (64×64): piel con un poco de sombra arriba y la línea de pestañas en el tercio
   * inferior. Coordenadas: v=0 párpado superior, v=1 inferior.
   */
  fun parpado(piel: IntArray, pestana: IntArray): Bitmap {
    val bmp = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val relleno = Paint(Paint.ANTI_ALIAS_FLAG)
    relleno.shader = LinearGradient(
      0f, 0f, 0f, 64f,
      intArrayOf(rgb(piel, 0.9), rgb(piel, 1.0), rgb(piel, 0.95)),
      floatArrayOf(0f, 0.6f, 1f), Shader.TileMode.CLAMP,
    )
    c.drawRect(0f, 0f, 64f, 64f, relleno)
    val trazo = Paint(Paint.ANTI_ALIAS_FLAG)
    trazo.style = Paint.Style.STROKE
    trazo.color = rgb(pestana)
    trazo.strokeWidth = 5f
    trazo.strokeCap = Paint.Cap.ROUND
    val curva = Path()
    curva.moveTo(2f, 40f)
    curva.quadTo(32f, 52f, 62f, 40f)
    c.drawPath(curva, trazo)
    return bmp
  }

  /**
   * Textura genérica y estilizada del interior de la boca (128×64): fondo oscuro, dientes de arriba, lengua.
   * v=0 labio superior, v=1 labio inferior.
   */
  fun boca(): Bitmap {
    val bmp = Bitmap.createBitmap(128, 64, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    // Degradado radial del canvas: centro (64,36), radio interior 4 (color 0) y exterior 70 (color 1).
    val c0 = Color.parseColor("#4a1418")
    val c1 = Color.parseColor("#22070a")
    p.shader = RadialGradient(64f, 36f, 70f, intArrayOf(c0, c0, c1), floatArrayOf(0f, 4f / 70f, 1f), Shader.TileMode.CLAMP)
    c.drawRect(0f, 0f, 128f, 64f, p)
    p.shader = null
    // lengua
    p.style = Paint.Style.FILL
    p.color = Color.parseColor("#a8434c")
    c.drawOval(RectF(64f - 40f, 66f - 22f, 64f + 40f, 66f + 22f), p)
    // dientes de arriba
    p.color = Color.parseColor("#eeeae2")
    val dientes = Path()
    dientes.moveTo(18f, 0f)
    dientes.lineTo(110f, 0f)
    dientes.quadTo(64f, 26f, 18f, 0f)
    dientes.close()
    c.drawPath(dientes, p)
    // separaciones entre dientes: rgba(120,100,90,0.35), 1 px
    p.style = Paint.Style.STROKE
    p.strokeWidth = 1f
    p.color = Color.argb(89, 120, 100, 90)
    var x = 34
    while (x <= 94) {
      c.drawLine(x.toFloat(), 0f, x.toFloat(), 9f - Math.abs(x - 64) / 12f, p)
      x += 12
    }
    return bmp
  }
}

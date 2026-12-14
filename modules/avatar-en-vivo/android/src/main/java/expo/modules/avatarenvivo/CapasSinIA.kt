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
   * Cavidad de la boca (2026-12-13, tras la prueba del dueño: «agujero oscuro plano»). 128×64; v=0 labio superior,
   * v=1 inferior. Capas, todas sintéticas y sutiles: fondo con degradado (más claro al centro, oscuro en las
   * comisuras y bajo cada labio = sombra interior que suaviza el borde), una franja de dientes superiores apenas
   * marcada bajo el labio de arriba y la lengua abajo. Coste 0, sin IA.
   */
  fun boca(): Bitmap {
    val w = 128f; val h = 64f
    val bmp = Bitmap.createBitmap(128, 64, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    // 1) fondo: interior cálido al centro (L* ≈ 25–30, nunca negro: 2026-12-14, «hueco oscuro»), más hondo en las comisuras
    p.shader = RadialGradient(64f, 34f, 70f,
      intArrayOf(Color.parseColor("#6a2c2e"), Color.parseColor("#4a1c1e"), Color.parseColor("#2a0e10")),
      floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
    c.drawRect(0f, 0f, w, h, p)
    // 2) lengua: abajo, rosada y apagada, con un brillo central muy leve
    p.shader = RadialGradient(64f, 66f, 46f,
      intArrayOf(Color.parseColor("#b0545b"), Color.parseColor("#8a3a41"), Color.parseColor("#4a1a1e")),
      floatArrayOf(0f, 0.45f, 1f), Shader.TileMode.CLAMP)
    c.drawOval(RectF(64f - 46f, 66f - 24f, 64f + 46f, 66f + 24f), p)
    // 3) dientes superiores: franja marfil suave bajo el labio de arriba que se apaga hacia abajo y hacia las comisuras
    val dientes = Bitmap.createBitmap(128, 64, Bitmap.Config.ARGB_8888)
    val cd = Canvas(dientes)
    val pd = Paint(Paint.ANTI_ALIAS_FLAG)
    pd.shader = LinearGradient(0f, 0f, 0f, 16f,
      intArrayOf(Color.argb(alfa(0.72), 226, 219, 206), Color.argb(alfa(0.55), 214, 205, 190), Color.argb(0, 214, 205, 190)),
      floatArrayOf(0f, 0.6f, 1f), Shader.TileMode.CLAMP)
    cd.drawRoundRect(RectF(22f, -6f, 106f, 16f), 8f, 8f, pd)
    // separaciones entre dientes, muy tenues
    val sep = Paint(Paint.ANTI_ALIAS_FLAG)
    sep.color = Color.argb(alfa(0.18), 90, 70, 60)
    sep.strokeWidth = 1.2f
    for (x in floatArrayOf(40f, 52f, 64f, 76f, 88f)) cd.drawLine(x, 0f, x, 10f, sep)
    // las comisuras se comen los dientes de los lados
    val lados = Paint(Paint.ANTI_ALIAS_FLAG)
    lados.shader = LinearGradient(0f, 0f, w, 0f,
      intArrayOf(Color.argb(255, 0, 0, 0), Color.argb(0, 0, 0, 0), Color.argb(0, 0, 0, 0), Color.argb(255, 0, 0, 0)),
      floatArrayOf(0.12f, 0.32f, 0.68f, 0.88f), Shader.TileMode.CLAMP)
    lados.xfermode = android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.DST_OUT)
    cd.drawRect(0f, 0f, w, h, lados)
    c.drawBitmap(dientes, 0f, 0f, null)
    dientes.recycle()
    // 4) sombra interior: bajo cada labio y en las comisuras (borde suave, sin línea dura)
    val sombra = Paint(Paint.ANTI_ALIAS_FLAG)
    sombra.shader = LinearGradient(0f, 0f, 0f, h,
      intArrayOf(Color.argb(alfa(0.55), 10, 2, 3), Color.argb(0, 10, 2, 3), Color.argb(0, 10, 2, 3), Color.argb(alfa(0.5), 10, 2, 3)),
      floatArrayOf(0f, 0.12f, 0.86f, 1f), Shader.TileMode.CLAMP)
    c.drawRect(0f, 0f, w, h, sombra)
    sombra.shader = LinearGradient(0f, 0f, w, 0f,
      intArrayOf(Color.argb(alfa(0.7), 10, 2, 3), Color.argb(0, 10, 2, 3), Color.argb(0, 10, 2, 3), Color.argb(alfa(0.7), 10, 2, 3)),
      floatArrayOf(0f, 0.18f, 0.82f, 1f), Shader.TileMode.CLAMP)
    c.drawRect(0f, 0f, w, h, sombra)
    return bmp
  }

  /**
   * Dientes sintéticos (prueba del dueño, 2026-12-14: «la boca es solo un hueco oscuro»). 256×64; u = de una comisura a
   * la otra, v = 0 la encía (pegada al labio), v = 1 el filo. Seis dientes visibles marfil, los centrales más anchos,
   * con su sombra entre uno y otro, la sombra del labio arriba, el filo un poco translúcido y los de los lados
   * oscurecidos (quedan dentro de la boca). Los usa Intercambio.dientes para la fila de arriba y la de abajo. Coste 0.
   */
  fun dientes(): Bitmap {
    val w = 256f; val h = 64f
    val bmp = Bitmap.createBitmap(256, 64, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    // anchos relativos de los dientes, de una comisura a la otra (premolares, canino, lateral, central ×2, …)
    val anchos = floatArrayOf(0.7f, 0.8f, 0.85f, 0.9f, 1.15f, 1.15f, 0.9f, 0.85f, 0.8f, 0.7f)
    val total = anchos.sum()
    var x = 0f
    for (i in anchos.indices) {
      val dw = anchos[i] / total * w
      val largo = h * (if (i == 4 || i == 5) 1f else if (i == 3 || i == 6) 0.93f else 0.86f)
      p.shader = LinearGradient(0f, 0f, 0f, largo,
        intArrayOf(Color.rgb(214, 202, 182), Color.rgb(238, 232, 218), Color.rgb(228, 224, 214)),
        floatArrayOf(0f, 0.45f, 1f), Shader.TileMode.CLAMP)
      c.drawRoundRect(RectF(x + 1.2f, -12f, x + dw - 1.2f, largo), dw * 0.32f, dw * 0.32f, p)
      x += dw
    }
    p.shader = null
    // sombra del labio sobre la encía
    val sombra = Paint(Paint.ANTI_ALIAS_FLAG)
    sombra.shader = LinearGradient(0f, 0f, 0f, h * 0.35f,
      intArrayOf(Color.argb(alfa(0.55), 60, 25, 25), Color.argb(0, 60, 25, 25)), null, Shader.TileMode.CLAMP)
    sombra.xfermode = android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.SRC_ATOP)
    c.drawRect(0f, 0f, w, h, sombra)
    // los de los lados, más hondos y en sombra
    sombra.shader = LinearGradient(0f, 0f, w, 0f,
      intArrayOf(Color.argb(alfa(0.8), 40, 14, 14), Color.argb(0, 40, 14, 14), Color.argb(0, 40, 14, 14), Color.argb(alfa(0.8), 40, 14, 14)),
      floatArrayOf(0f, 0.3f, 0.7f, 1f), Shader.TileMode.CLAMP)
    c.drawRect(0f, 0f, w, h, sombra)
    return bmp
  }
}

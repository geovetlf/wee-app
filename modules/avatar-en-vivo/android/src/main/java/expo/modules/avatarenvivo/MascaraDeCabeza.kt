package expo.modules.avatarenvivo

import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/*
 * Avatar en vivo — máscara de la CABEZA REAL a partir de la segmentación de la persona (revisión experta P0-4,
 * ESPECIFICACION § 1.1-3/4). Kotlin puro, sin Android: probada en MascaraDeCabezaTest.
 *
 * Decisión del dueño (2026-12-13/14): en Avatar el entorno real se ve completo y NADA de la cabeza real asoma. La
 * cúpula geométrica de Intercambio no basta (un moño o un afro sobresalen; un pelo corto deja «pelo» del avatar encima
 * de la escena). Con la segmentación multiclase (selfie_multiclass_256x256: 0 fondo, 1 pelo, 2 piel del cuerpo,
 * 3 piel de la cara, 4 ropa, 5 otros/accesorios) se sabe dónde está de verdad la cabeza de esta persona:
 *  - L (tapar): pelo + piel de la cara + accesorios conectados a la cara de los puntos, dentro de una zona alrededor
 *    de la cabeza, más el óvalo de la cara aunque el segmentador lo pierda, dilatado. El motor rellena eso con el
 *    fondo real (placa) antes de pintar el avatar encima.
 *  - A (fondo seguro): solo píxeles de fondo lejos de la cabeza. Son los únicos que alimentan la placa del fondo,
 *    para que la cabeza real nunca entre en ella (si entrara, el relleno la volvería a enseñar).
 *
 * Salida LUMINANCE_ALPHA (2 bytes por píxel, fila 0 = arriba del fotograma derecho), del tamaño de la máscara.
 */
object MascaraDeCabeza {
  const val FONDO = 0
  const val PELO = 1
  const val PIEL_CUERPO = 2
  const val PIEL_CARA = 3
  const val ROPA = 4
  const val OTROS = 5

  /** Zona donde puede haber cabeza, en radios del óvalo: lejos de la cara solo cuenta lo que no está debajo. */
  const val ZONA = 3.2
  const val ZONA_CERCA = 1.6
  /** Dilatación de lo que se tapa (radios) y de lo que NO alimenta la placa del fondo (radios). */
  const val DILATA_TAPAR = 0.12
  const val DILATA_FONDO = 0.35
  /** Sin cara no hay radio: dilatación fija en px de la máscara (144 de ancho). */
  const val DILATA_SIN_CARA = 3
  /** Cuello real tapado bajo el mentón, en radios (provisional hasta el cuerpo del avatar). */
  const val CUELLO = 1.2
  /** Hasta dónde (radios) se recolorea la piel real del cuerpo alrededor de la cara. */
  const val ZONA_PIEL = 4.0

  /**
   * `cat` = categoría por píxel (ancho × alto); `puntos` = 468 puntos de la cara EN PÍXELES DE LA MÁSCARA, o null
   * si no hay cara (entonces se tapa toda cabeza segmentada). `out` = 2 × ancho × alto bytes.
   */
  /** La cabeza real tapada (sin dilatar), en px de la máscara: centro y anchura. */
  /**
   * Reinicio de la placa sin giroscopio (revisión 32d87a12-3): miniatura de luminancia 18×32 del fotograma en vivo
   * contra la anterior, solo en celdas que son fondo en las dos. Devuelve el error medio (0..255) o −1 si no hay
   * fondo comparable. Barato: ~600 celdas por segmentación.
   */
  fun cambioDeFondo(ant: FloatArray?, antFondo: BooleanArray?, ahora: FloatArray, ahoraFondo: BooleanArray): Float {
    if (ant == null || antFondo == null || ant.size != ahora.size) return -1f
    var s = 0.0; var n = 0
    for (k in ahora.indices) if (antFondo[k] && ahoraFondo[k]) { s += Math.abs(ahora[k] - ant[k]); n++ }
    return if (n < ahora.size / 10) -1f else (s / n).toFloat()
  }

  const val MINI_W = 18
  const val MINI_H = 32
  /** Error medio de luminancia (0..255) a partir del cual la cámara se dio por movida. */
  const val UMBRAL_MOVIDA = 18f

  /** Miniatura: luminancia media por celda y si la celda es fondo (≥ 90 % de píxeles de FONDO). */
  fun miniatura(px: IntArray, cat: ByteArray, w: Int, h: Int, lum: FloatArray, fondo: BooleanArray) {
    val sum = DoubleArray(MINI_W * MINI_H); val cnt = IntArray(MINI_W * MINI_H); val fon = IntArray(MINI_W * MINI_H)
    for (y in 0 until h) for (x in 0 until w) {
      val c = (y * MINI_H / h) * MINI_W + x * MINI_W / w
      val p = px[y * w + x]
      sum[c] += 0.299 * ((p shr 16) and 0xff) + 0.587 * ((p shr 8) and 0xff) + 0.114 * (p and 0xff)
      cnt[c]++
      if (cat[y * w + x].toInt() == FONDO) fon[c]++
    }
    for (c in lum.indices) { lum[c] = if (cnt[c] == 0) 0f else (sum[c] / cnt[c]).toFloat(); fondo[c] = cnt[c] > 0 && fon[c] * 10 >= cnt[c] * 9 }
  }

  /**
   * Borde sin escalera (prueba real b1e69b3e): la máscara es de 144×256 y en pantalla cada píxel son ~7 px, así que
   * el borde binario salía en peldaños. Se dilata 2 px el canal L (tapar) y se pasa dos veces una caja de 3×3: lo que
   * ya se tapaba sigue a 255 y el borde es una rampa de ~4 px de máscara (suave también al ampliarla). El canal A
   * (fondo seguro) no se toca.
   */
  fun suavizarBorde(out: ByteArray, w: Int, h: Int) {
    val n = w * h
    var a = IntArray(n) { out[2 * it].toInt() and 0xff }
    repeat(2) {
      val b = IntArray(n)
      for (y in 0 until h) for (x in 0 until w) {
        var m = 0
        for (dy in -1..1) for (dx in -1..1) {
          val xx = x + dx; val yy = y + dy
          if (xx in 0 until w && yy in 0 until h) m = max(m, a[yy * w + xx])
        }
        b[y * w + x] = m
      }
      a = b
    }
    repeat(2) {
      val b = IntArray(n)
      for (y in 0 until h) for (x in 0 until w) {
        var s = 0; var c = 0
        for (dy in -1..1) for (dx in -1..1) {
          val xx = x + dx; val yy = y + dy
          if (xx in 0 until w && yy in 0 until h) { s += a[yy * w + xx]; c++ }
        }
        b[y * w + x] = (s + c / 2) / c
      }
      a = b
    }
    for (i in 0 until n) out[2 * i] = a[i].toByte()
  }

  class Cabeza(val cx: Float, val cy: Float, val ancho: Float) {
    /** Parte de la cabeza que es piel de la cara (≈ 0 de espaldas). */
    var fraccionCara: Float = 1f
  }

  private fun fraccion(cat: ByteArray, m: BooleanArray, c: Int): Float {
    var t = 0; var k = 0
    for (i in m.indices) if (m[i]) { t++; if (cat[i].toInt() == c) k++ }
    return if (t == 0) 0f else k.toFloat() / t
  }

  /**
   * `extra` = px de dilatación añadidos (movimiento entre la segmentación y el fotograma pintado). `ultima` = centro
   * (px de la máscara) de la última cara vista, solo para el caso sin puntos. Devuelve la cabeza tapada o null.
   */
  fun construir(
    cat: ByteArray, ancho: Int, alto: Int, puntos: FloatArray?, out: ByteArray, extra: Int = 0, ultima: FloatArray? = null,
    piel: ByteArray? = null, cuelloEnTapar: Boolean = false,
  ): Cabeza? {
    if (piel != null) java.util.Arrays.fill(piel, 0, minOf(piel.size, ancho * alto), 0.toByte())
    val n = ancho * alto
    require(cat.size >= n && out.size >= 2 * n)
    if (puntos == null) {
      // Sin cara (giro, mano, fuera de cuadro): se tapa la cabeza segmentada de ESTA persona —la componente más cercana
      // a la última cara vista, o la mayor— (revisiones expertas 5971d517-1/2). Las demás personas no se tocan.
      val cab = BooleanArray(n) { val c = cat[it].toInt(); c == PELO || c == PIEL_CARA || c == OTROS }
      val elegida = componenteMasCercana(cab, ancho, alto, ultima)
      val d = DILATA_SIN_CARA + extra
      val d1 = dilatar(elegida ?: BooleanArray(n), ancho, alto, d)
      val d2 = dilatar(cab, ancho, alto, 3 * d)
      for (i in 0 until n) {
        out[2 * i] = if (d1[i]) -1 else 0
        out[2 * i + 1] = if (!d2[i] && cat[i].toInt() == FONDO) -1 else 0
      }
      return elegida?.let { e -> cabezaDe(e, ancho, alto)?.also { it.fraccionCara = fraccion(cat, e, PIEL_CARA) } }
    }
    // geometría de la cara: centro y radio medio del óvalo, «arriba» = 152 → 10
    var cx = 0.0; var cy = 0.0
    for (k in Geometria.OVALO) { cx += puntos[2 * k]; cy += puntos[2 * k + 1] }
    cx /= Geometria.OVALO.size; cy /= Geometria.OVALO.size
    var r = 0.0
    for (k in Geometria.OVALO) r += hypot(puntos[2 * k] - cx, puntos[2 * k + 1] - cy)
    r = max(1.0, r / Geometria.OVALO.size)
    var ux = (puntos[2 * 10] - puntos[2 * 152]).toDouble(); var uy = (puntos[2 * 10 + 1] - puntos[2 * 152 + 1]).toDouble()
    val ul = hypot(ux, uy).takeIf { it > 1e-6 } ?: 1.0
    ux /= ul; uy /= ul

    val m = ByteArray(n) // 1 = cabeza candidata, 2 = óvalo de la cara
    val oval = FloatArray(2 * Geometria.OVALO.size) { i -> puntos[2 * Geometria.OVALO[i / 2] + i % 2] }
    val x0 = max(0, (cx - ZONA * r).toInt()); val x1 = min(ancho - 1, (cx + ZONA * r).toInt() + 1)
    val y0 = max(0, (cy - ZONA * r).toInt()); val y1 = min(alto - 1, (cy + ZONA * r).toInt() + 1)
    for (y in y0..y1) for (x in x0..x1) {
      val dx = x + 0.5 - cx; val dy = y + 0.5 - cy
      val d = hypot(dx, dy)
      if (d > ZONA * r) continue
      val i = y * ancho + x
      if (d < 1.3 * r && dentroDe(oval, x + 0.5, y + 0.5)) { m[i] = 2; continue }
      val c = cat[i].toInt()
      val abajo = (dx * ux + dy * uy) / d
      // cuello real (provisional hasta el cuerpo del avatar, revisión 3b1d13e4-4): piel del cuerpo bajo el mentón
      // En vivo el cuello real NO se borra: se recolorea al tono del avatar (`piel`, revisión 32d87a12-1); en la foto
      // del avatar (cuelloEnTapar) se conserva para su cuello.
      val cuello = cuelloEnTapar && c == PIEL_CUERPO && abajo < -0.3 && d < (1.0 + CUELLO) * r
      if (c != PELO && c != PIEL_CARA && c != OTROS && !cuello) continue
      // debajo de la barbilla y lejos: mano u objeto, no cabeza. La melena SÍ se tapa (revisión 3b1d13e4-3).
      if (c != PELO && !cuello && d > ZONA_CERCA * r && abajo < -0.5) continue
      m[i] = 1
    }
    // solo lo conectado a la cara (fuera manos sueltas, otras personas, objetos del color del pelo)
    val cola = IntArray(n); var cab = 0; var fin = 0
    val vis = BooleanArray(n)
    for (i in 0 until n) if (m[i].toInt() == 2) { vis[i] = true; cola[fin++] = i }
    if (fin == 0) {
      // óvalo fuera de la máscara o degenerado: el centro como semilla si cae dentro
      val ic = cy.roundToInt().coerceIn(0, alto - 1) * ancho + cx.roundToInt().coerceIn(0, ancho - 1)
      vis[ic] = true; cola[fin++] = ic
    }
    while (cab < fin) {
      val i = cola[cab++]
      val x = i % ancho; val y = i / ancho
      if (x > 0) { val j = i - 1; if (!vis[j] && m[j].toInt() != 0) { vis[j] = true; cola[fin++] = j } }
      if (x < ancho - 1) { val j = i + 1; if (!vis[j] && m[j].toInt() != 0) { vis[j] = true; cola[fin++] = j } }
      if (y > 0) { val j = i - ancho; if (!vis[j] && m[j].toInt() != 0) { vis[j] = true; cola[fin++] = j } }
      if (y < alto - 1) { val j = i + ancho; if (!vis[j] && m[j].toInt() != 0) { vis[j] = true; cola[fin++] = j } }
    }
    val tapar = BooleanArray(n) { vis[it] }
    val dT = max(1, (DILATA_TAPAR * r).roundToInt()) + extra
    val dF = max(dT + 1, (DILATA_FONDO * r).roundToInt())
    val t1 = dilatar(tapar, ancho, alto, dT)
    val t2 = dilatar(tapar, ancho, alto, dF)
    for (i in 0 until n) {
      out[2 * i] = if (t1[i]) -1 else 0
      out[2 * i + 1] = if (!t2[i] && cat[i].toInt() == FONDO) -1 else 0
    }
    // piel real del cuerpo cerca de esta persona (cuello, escote, manos): se recolorea, nunca se borra
    if (piel != null) for (y in max(0, (cy - ZONA_PIEL * r).toInt())..min(alto - 1, (cy + ZONA_PIEL * r).toInt()))
      for (x in max(0, (cx - ZONA_PIEL * r).toInt())..min(ancho - 1, (cx + ZONA_PIEL * r).toInt())) {
        val i = y * ancho + x
        if (cat[i].toInt() == PIEL_CUERPO && !t1[i]) piel[i] = -1
      }
    // la máscara es de 144×256 y sale bilineal: 1 px más hacia la ropa o el fondo vecinos, para que el borde no deje
    // una franja de piel real con su color (revisión ec43d1c9-475a05a2-017eb9ee-2). La cabeza tapada no se toca.
    if (piel != null) {
      val orig = piel.copyOf(ancho * alto)
      for (y in 0 until alto) for (x in 0 until ancho) {
        val i = y * ancho + x
        if (orig[i].toInt() != 0 || t1[i]) continue
        if ((x > 0 && orig[i - 1].toInt() != 0) || (x < ancho - 1 && orig[i + 1].toInt() != 0) ||
          (y > 0 && orig[i - ancho].toInt() != 0) || (y < alto - 1 && orig[i + ancho].toInt() != 0)) piel[i] = -1
      }
    }
    return cabezaDe(tapar, ancho, alto)?.also { it.fraccionCara = fraccion(cat, tapar, PIEL_CARA) }
  }

  /** Centro y anchura de lo marcado. null si no hay nada. */
  fun cabezaDe(m: BooleanArray, ancho: Int, alto: Int): Cabeza? {
    var sx = 0.0; var sy = 0.0; var c = 0; var x0 = ancho; var x1 = -1
    for (i in 0 until ancho * alto) if (m[i]) {
      val x = i % ancho; sx += x + 0.5; sy += i / ancho + 0.5; c++
      if (x < x0) x0 = x; if (x > x1) x1 = x
    }
    return if (c == 0) null else Cabeza((sx / c).toFloat(), (sy / c).toFloat(), (x1 - x0 + 1).toFloat())
  }

  /** La componente (4-conexa) de `m` que contiene o está más cerca de `p`; sin `p`, la mayor. null si no hay. */
  fun componenteMasCercana(m: BooleanArray, ancho: Int, alto: Int, p: FloatArray?): BooleanArray? {
    val n = ancho * alto
    val et = IntArray(n) { -1 }
    val cola = IntArray(n)
    var mejor = -1; var mejorVal = Double.MAX_VALUE
    var k = 0
    for (s in 0 until n) {
      if (!m[s] || et[s] >= 0) continue
      var cab = 0; var fin = 0
      cola[fin++] = s; et[s] = k
      var tam = 0; var dMin = Double.MAX_VALUE
      while (cab < fin) {
        val i = cola[cab++]; tam++
        val x = i % ancho; val y = i / ancho
        if (p != null) dMin = minOf(dMin, hypot(x + 0.5 - p[0], y + 0.5 - p[1]))
        if (x > 0 && m[i - 1] && et[i - 1] < 0) { et[i - 1] = k; cola[fin++] = i - 1 }
        if (x < ancho - 1 && m[i + 1] && et[i + 1] < 0) { et[i + 1] = k; cola[fin++] = i + 1 }
        if (y > 0 && m[i - ancho] && et[i - ancho] < 0) { et[i - ancho] = k; cola[fin++] = i - ancho }
        if (y < alto - 1 && m[i + ancho] && et[i + ancho] < 0) { et[i + ancho] = k; cola[fin++] = i + ancho }
      }
      val v = if (p != null) dMin else -tam.toDouble()
      if (tam >= 4 && v < mejorVal) { mejorVal = v; mejor = k }
      k++
    }
    if (mejor < 0) return null
    return BooleanArray(n) { et[it] == mejor }
  }

  /** Dilatación cuadrada de radio `d` (separable: filas y luego columnas, con suma deslizante). */
  fun dilatar(m: BooleanArray, w: Int, h: Int, d: Int): BooleanArray {
    val tmp = BooleanArray(w * h)
    for (y in 0 until h) {
      var cuenta = 0
      for (x in 0 until min(w, d)) if (m[y * w + x]) cuenta++
      for (x in 0 until w) {
        val entra = x + d; val sale = x - d - 1
        if (entra < w && m[y * w + entra]) cuenta++
        if (sale >= 0 && m[y * w + sale]) cuenta--
        tmp[y * w + x] = cuenta > 0
      }
    }
    val out = BooleanArray(w * h)
    for (x in 0 until w) {
      var cuenta = 0
      for (y in 0 until min(h, d)) if (tmp[y * w + x]) cuenta++
      for (y in 0 until h) {
        val entra = y + d; val sale = y - d - 1
        if (entra < h && tmp[entra * w + x]) cuenta++
        if (sale >= 0 && tmp[sale * w + x]) cuenta--
        out[y * w + x] = cuenta > 0
      }
    }
    return out
  }

  /** Punto dentro de un polígono (par-impar). `pol` = x0, y0, x1, y1… */
  fun dentroDe(pol: FloatArray, x: Double, y: Double): Boolean {
    var dentro = false
    val n = pol.size / 2
    var j = n - 1
    for (i in 0 until n) {
      val xi = pol[2 * i]; val yi = pol[2 * i + 1]; val xj = pol[2 * j]; val yj = pol[2 * j + 1]
      if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) dentro = !dentro
      j = i
    }
    return dentro
  }

  // ---------------------------------------------------------------- la foto del avatar (revisión experta P0-5 / A)

  /**
   * Recorte de la foto por SU segmentación: la cabeza del avatar (pelo + piel de la cara + accesorios conectados a su
   * cara, y el óvalo siempre) queda opaca; el resto —fondo de la foto, cuello, ropa— transparente, con un borde suave
   * de ~2 px. `px` ARGB (se devuelve otro array), `cat` del mismo tamaño. null = la segmentación no reconoce la cabeza
   * (menos de la mitad del óvalo es cara o pelo: típico de una ilustración): quien llama usa el recorte por color.
   */
  fun recortarFoto(px: IntArray, ancho: Int, alto: Int, puntos: FloatArray, cat: ByteArray): IntArray? {
    val n = ancho * alto
    val oval = FloatArray(2 * Geometria.OVALO.size) { i -> puntos[2 * Geometria.OVALO[i / 2] + i % 2] }
    // ¿reconoce la segmentación esta cara?
    var dentro = 0; var bien = 0
    var minX = ancho; var maxX = 0; var minY = alto; var maxY = 0
    for (k in Geometria.OVALO) {
      minX = min(minX, puntos[2 * k].toInt()); maxX = max(maxX, puntos[2 * k].toInt())
      minY = min(minY, puntos[2 * k + 1].toInt()); maxY = max(maxY, puntos[2 * k + 1].toInt())
    }
    for (y in max(0, minY)..min(alto - 1, maxY)) for (x in max(0, minX)..min(ancho - 1, maxX)) {
      if (!dentroDe(oval, x + 0.5, y + 0.5)) continue
      dentro++
      val c = cat[y * ancho + x].toInt()
      if (c == PIEL_CARA || c == PELO || c == OTROS) bien++
    }
    if (dentro == 0 || bien * 2 < dentro) return null
    val m = ByteArray(n)
    val masc = ByteArray(2 * n)
    construir(cat, ancho, alto, puntos, masc, cuelloEnTapar = true)
    // `construir` deja en L la cabeza dilatada; aquí se quiere la cabeza sin dilatar casi nada: se recalcula con
    // dilatación mínima a partir del mismo criterio (L dilatado ∩ categorías de cabeza, más el óvalo).
    for (i in 0 until n) {
      val c = cat[i].toInt()
      if (masc[2 * i].toInt() != 0 && (c == PELO || c == PIEL_CARA || c == OTROS || c == PIEL_CUERPO)) m[i] = 1
    }
    for (y in max(0, minY)..min(alto - 1, maxY)) for (x in max(0, minX)..min(ancho - 1, maxX)) {
      if (dentroDe(oval, x + 0.5, y + 0.5)) m[y * ancho + x] = 1
    }
    // borde suave: media 5×5 de la máscara binaria
    val out = IntArray(n)
    for (y in 0 until alto) for (x in 0 until ancho) {
      var s = 0; var c = 0
      for (yy in max(0, y - 2)..min(alto - 1, y + 2)) for (xx in max(0, x - 2)..min(ancho - 1, x + 2)) { s += m[yy * ancho + xx]; c++ }
      val a = (255 * s + c / 2) / c
      val col = px[y * ancho + x]
      val a0 = (col ushr 24) and 0xff
      out[y * ancho + x] = ((a * a0 / 255) shl 24) or (col and 0xffffff)
    }
    return out
  }
}

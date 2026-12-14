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

  /**
   * `cat` = categoría por píxel (ancho × alto); `puntos` = 468 puntos de la cara EN PÍXELES DE LA MÁSCARA, o null
   * si no hay cara (entonces se tapa toda cabeza segmentada). `out` = 2 × ancho × alto bytes.
   */
  fun construir(cat: ByteArray, ancho: Int, alto: Int, puntos: FloatArray?, out: ByteArray) {
    val n = ancho * alto
    require(cat.size >= n && out.size >= 2 * n)
    if (puntos == null) {
      // Sin cara (giro, mano, fuera de cuadro): se tapa TODA cabeza segmentada (pelo, piel de la cara, accesorios),
      // dilatada; así la grabación no necesita ir en negro mientras haya máscara (revisión experta 1).
      val cab = BooleanArray(n) { val c = cat[it].toInt(); c == PELO || c == PIEL_CARA || c == OTROS }
      val d1 = dilatar(cab, ancho, alto, DILATA_SIN_CARA)
      val d2 = dilatar(cab, ancho, alto, 3 * DILATA_SIN_CARA)
      for (i in 0 until n) {
        out[2 * i] = if (d1[i]) -1 else 0
        out[2 * i + 1] = if (!d2[i] && cat[i].toInt() == FONDO) -1 else 0
      }
      return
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
      if (c != PELO && c != PIEL_CARA && c != OTROS) continue
      if (d > ZONA_CERCA * r && (dx * ux + dy * uy) / d < -0.5) continue // debajo de la barbilla y lejos: cuerpo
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
    val dT = max(1, (DILATA_TAPAR * r).roundToInt())
    val dF = max(dT + 1, (DILATA_FONDO * r).roundToInt())
    val t1 = dilatar(tapar, ancho, alto, dT)
    val t2 = dilatar(tapar, ancho, alto, dF)
    for (i in 0 until n) {
      out[2 * i] = if (t1[i]) -1 else 0
      out[2 * i + 1] = if (!t2[i] && cat[i].toInt() == FONDO) -1 else 0
    }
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
    construir(cat, ancho, alto, puntos, masc)
    // `construir` deja en L la cabeza dilatada; aquí se quiere la cabeza sin dilatar casi nada: se recalcula con
    // dilatación mínima a partir del mismo criterio (L dilatado ∩ categorías de cabeza, más el óvalo).
    for (i in 0 until n) {
      val c = cat[i].toInt()
      if (masc[2 * i].toInt() != 0 && (c == PELO || c == PIEL_CARA || c == OTROS)) m[i] = 1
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

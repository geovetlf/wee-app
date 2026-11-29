// Geometría de la malla: índices de MediaPipe Face Mesh (478 puntos),
// triangulación, ajuste de similitud 2D, pose pseudo-3D y deformación del avatar.
// Todo en píxeles de imagen SIN espejar; el espejo se aplica solo al pintar.
//
// v2 (2026-11-29, realismo sin IA): profundidad por vértice (z de MediaPipe), giro pseudo-3D con
// límite suave, dientes de la propia foto pegados a cada labio y párpado hecho con la piel de la foto.
// ESTE ARCHIVO ES LA REFERENCIA: prepararAvatar.ts, Deformador.kt y Deformador.swift lo copian línea a línea.

export const N_CARA = 468; // sin los 10 puntos del iris

// Ojo derecho DE LA PERSONA (a la izquierda de la imagen) y ojo izquierdo.
// sup e inf van de la misma comisura a la otra, para emparejarlos por índice.
export const OJO_DER = { sup: [33, 246, 161, 160, 159, 158, 157, 173, 133], inf: [33, 7, 163, 144, 145, 153, 154, 155, 133] };
export const OJO_IZQ = { sup: [263, 466, 388, 387, 386, 385, 384, 398, 362], inf: [263, 249, 390, 373, 374, 380, 381, 382, 362] };
export const LABIO_INT_SUP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
export const LABIO_INT_INF = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];
const LABIO_EXT = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 146, 91, 181, 84, 17, 314, 405, 321, 375];
export const OVALO = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const CEJAS = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46, 336, 296, 334, 293, 300, 276, 283, 282, 295, 285];
// Borde inferior de cada ceja (para saber dónde está la piel del párpado de la foto).
export const CEJA_INF_DER = [46, 53, 52, 65, 55];
export const CEJA_INF_IZQ = [276, 283, 282, 295, 285];
// Puntos que casi no se mueven con los gestos: sirven para separar «pose» de «gesto».
export const RIGIDOS = [33, 133, 362, 263, 168, 6, 197, 195, 10, 151, 9, 109, 338, 234, 454, 127, 356, 8];

export const CONTORNO_DER = [...OJO_DER.sup, ...OJO_DER.inf.slice(1, -1).reverse()];
export const CONTORNO_IZQ = [...OJO_IZQ.sup, ...OJO_IZQ.inf.slice(1, -1).reverse()];
export const BOCA_INT = [...LABIO_INT_SUP, ...LABIO_INT_INF.slice(1, -1).reverse()];

const SET_LABIO_INT = new Set([...LABIO_INT_SUP, ...LABIO_INT_INF]);
const SET_LABIOS = new Set([...LABIO_EXT, ...SET_LABIO_INT]);
const SET_CEJAS = new Set(CEJAS);

// Anillos alrededor del óvalo (en múltiplos del radio del óvalo) para que pelo,
// orejas y cuello del avatar acompañen a la cara.
export const ANILLOS = [1.1, 1.45, 1.9, 2.4];
const PESO_GESTO_ANILLO = [0.6, 0.3, 0.1, 0];
// Profundidad extra de cada anillo, en radios del óvalo (el pelo y el cuello quedan DETRÁS de la cara).
export const PROF_ANILLO = [0.12, 0.35, 0.65, 1.0];

// Giro pseudo-3D: el avatar gira como la persona hasta estos ángulos y luego se frena con suavidad (tanh).
export const LIMITE_GUINADA = 35 * Math.PI / 180;
export const LIMITE_CABECEO = 25 * Math.PI / 180;
// Más allá de este giro de la persona, el gesto residual se amortigua (ya no es fiable).
const GIRO_AMORTIGUA = 30 * Math.PI / 180;
// Párpado de la foto: banda de piel entre el párpado y la ceja (fracciones de la distancia ojo-ceja).
export const PARPADO_BANDA_ALTA = 0.62;
export const PARPADO_BANDA_BAJA = 0.18;

/** Triángulos de la teselación canónica a partir de sus aristas (3-cliques). */
export function triangulosDeTeselacion(conexiones) {
  const vecinos = Array.from({ length: N_CARA }, () => new Set());
  for (const { start, end } of conexiones) {
    if (start >= N_CARA || end >= N_CARA) continue;
    vecinos[start].add(end); vecinos[end].add(start);
  }
  const tris = [];
  for (let a = 0; a < N_CARA; a++) {
    for (const b of vecinos[a]) {
      if (b <= a) continue;
      for (const c of vecinos[b]) {
        if (c <= b || !vecinos[a].has(c)) continue;
        // el hueco de la boca se queda vacío: por ahí se ven los dientes de la foto y la cavidad
        if (SET_LABIO_INT.has(a) && SET_LABIO_INT.has(b) && SET_LABIO_INT.has(c)) continue;
        tris.push(a, b, c);
      }
    }
  }
  return tris;
}

/**
 * Los triángulos del HUECO de la boca (los que triangulosDeTeselacion deja fuera), con índices LOCALES a BOCA_INT
 * (0..19). La cavidad se pinta con ellos: rellena exactamente el hueco aunque el contorno se doble al girar.
 */
export function triangulosDeBoca(conexiones) {
  const pos = new Map(BOCA_INT.map((k, i) => [k, i]));
  const vecinos = Array.from({ length: N_CARA }, () => new Set());
  for (const { start, end } of conexiones) {
    if (start >= N_CARA || end >= N_CARA) continue;
    vecinos[start].add(end); vecinos[end].add(start);
  }
  const tris = [];
  for (let a = 0; a < N_CARA; a++) {
    if (!pos.has(a)) continue;
    for (const b of vecinos[a]) {
      if (b <= a || !pos.has(b)) continue;
      for (const c of vecinos[b]) {
        if (c <= b || !pos.has(c) || !vecinos[a].has(c)) continue;
        tris.push(pos.get(a), pos.get(b), pos.get(c));
      }
    }
  }
  return new Uint16Array(tris);
}

/**
 * Orienta cada triángulo con producto cruzado ≥ 0 en coordenadas de imagen (x a la derecha, y hacia abajo).
 * Así, al girar, los triángulos que se dan la vuelta (lado lejano) se descartan con el «face culling».
 */
export function orientarTriangulos(tris, A) {
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i], b = tris[i + 1], c = tris[i + 2];
    const cr = (A[2 * b] - A[2 * a]) * (A[2 * c + 1] - A[2 * a + 1]) - (A[2 * b + 1] - A[2 * a + 1]) * (A[2 * c] - A[2 * a]);
    if (cr < 0) { tris[i + 1] = c; tris[i + 2] = b; }
  }
  return tris;
}

// ---------- Similitud 2D (escala + giro + traslación) ----------
export function ajustar(src, dst, idx) {
  let msx = 0, msy = 0, mdx = 0, mdy = 0;
  const n = idx.length;
  for (const k of idx) { msx += src[2 * k]; msy += src[2 * k + 1]; mdx += dst[2 * k]; mdy += dst[2 * k + 1]; }
  msx /= n; msy /= n; mdx /= n; mdy /= n;
  let a = 0, b = 0, v = 0;
  for (const k of idx) {
    const sx = src[2 * k] - msx, sy = src[2 * k + 1] - msy;
    const dx = dst[2 * k] - mdx, dy = dst[2 * k + 1] - mdy;
    a += sx * dx + sy * dy; b += sx * dy - sy * dx; v += sx * sx + sy * sy;
  }
  const c = a / v, s = b / v;
  return { c, s, tx: mdx - (c * msx - s * msy), ty: mdy - (s * msx + c * msy) };
}
const ax = (T, x, y) => T.c * x - T.s * y + T.tx;
const ay = (T, x, y) => T.s * x + T.c * y + T.ty;
export function escalarAlrededor(T, f, cx, cy) {
  // T' = escala(f, centro c) ∘ T
  return { c: T.c * f, s: T.s * f, tx: (T.tx - cx) * f + cx, ty: (T.ty - cy) * f + cy };
}

// ---------- Pose pseudo-3D ----------
/** Centro (x, y, z) de los puntos rígidos: alrededor de él se gira. */
export function centroRigido(P, Z) {
  let x = 0, y = 0, z = 0;
  for (const k of RIGIDOS) { x += P[2 * k]; y += P[2 * k + 1]; z += Z[k]; }
  const n = RIGIDOS.length;
  return { x: x / n, y: y / n, z: z / n };
}

/**
 * Gira (guiñada alrededor del eje vertical, luego cabeceo alrededor del horizontal) y proyecta en ortográfica.
 * idx = lista de índices o null (todos los n puntos). outZ (opcional) recibe la z girada.
 */
export function girar(P, Z, n, idx, c, guinada, cabeceo, out, outZ) {
  const cy = Math.cos(guinada), sy = Math.sin(guinada), cp = Math.cos(cabeceo), sp = Math.sin(cabeceo);
  const una = (k) => {
    const x = P[2 * k] - c.x, y = P[2 * k + 1] - c.y, z = Z[k] - c.z;
    const x1 = cy * x + sy * z, z1 = -sy * x + cy * z;
    const y2 = cp * y - sp * z1, z2 = sp * y + cp * z1;
    out[2 * k] = x1 + c.x; out[2 * k + 1] = y2 + c.y;
    if (outZ) outZ[k] = z2;
  };
  if (idx) for (const k of idx) una(k); else for (let k = 0; k < n; k++) una(k);
}

const _proy = new Float32Array(2 * N_CARA);
const _res = new Float64Array(2 * RIGIDOS.length);
const _resH = new Float64Array(2 * RIGIDOS.length);
function residuoPose(Nu, NuZ, c, U, g, p, r) {
  girar(Nu, NuZ, N_CARA, RIGIDOS, c, g, p, _proy, null);
  const T = ajustar(_proy, U, RIGIDOS);
  let i = 0, e = 0;
  for (const k of RIGIDOS) {
    const x = _proy[2 * k], y = _proy[2 * k + 1];
    r[i] = ax(T, x, y) - U[2 * k]; r[i + 1] = ay(T, x, y) - U[2 * k + 1];
    e += r[i] * r[i] + r[i + 1] * r[i + 1];
    i += 2;
  }
  return e;
}

/**
 * Estima la guiñada y el cabeceo de la persona RESPECTO A SU POSTURA NEUTRA, solo con sus puntos:
 * Gauss-Newton (3 pasos, derivada numérica) sobre el error de proyectar la neutra girada (con su z) y
 * ajustarla por similitud a los puntos actuales. Mismo resultado en web, Android e iOS (no depende de la
 * matriz de MediaPipe, cuyo orden cambia entre plataformas). previa = {guinada, cabeceo} o null. Radianes.
 */
export function estimarPose(Nu, NuZ, U, previa) {
  const c = centroRigido(Nu, NuZ);
  let g = previa ? previa.guinada : 0, p = previa ? previa.cabeceo : 0;
  const h = 0.01, n = _res.length;
  for (let it = 0; it < 3; it++) {
    residuoPose(Nu, NuZ, c, U, g, p, _res);
    const Jg = new Float64Array(n), Jp = new Float64Array(n);
    residuoPose(Nu, NuZ, c, U, g + h, p, _resH);
    for (let i = 0; i < n; i++) Jg[i] = (_resH[i] - _res[i]) / h;
    residuoPose(Nu, NuZ, c, U, g, p + h, _resH);
    for (let i = 0; i < n; i++) Jp[i] = (_resH[i] - _res[i]) / h;
    let a = 0, b = 0, d = 0, ra = 0, rb = 0;
    for (let i = 0; i < n; i++) {
      a += Jg[i] * Jg[i]; b += Jg[i] * Jp[i]; d += Jp[i] * Jp[i];
      ra += Jg[i] * _res[i]; rb += Jp[i] * _res[i];
    }
    const lam = 1e-3 * (a + d) + 1e-9;
    a += lam; d += lam;
    const det = a * d - b * b;
    if (Math.abs(det) < 1e-12) break;
    const dg = (d * ra - b * rb) / det, dp = (a * rb - b * ra) / det;
    g = Math.max(-1.2, Math.min(1.2, g - dg));
    p = Math.max(-1.0, Math.min(1.0, p - dp));
    if (Math.abs(dg) + Math.abs(dp) < 1e-4) break;
  }
  return { guinada: g, cabeceo: p };
}

/** Límite suave: igual que x para ángulos pequeños, nunca pasa de L. */
export const limiteSuave = (x, L) => L * Math.tanh(x / L);

// ---------- Preparación del avatar ----------
/** Radio medio del óvalo y su centro. */
function radioOvalo(A) {
  let cx = 0, cy = 0;
  for (const k of OVALO) { cx += A[2 * k]; cy += A[2 * k + 1]; }
  cx /= OVALO.length; cy /= OVALO.length;
  let r = 0;
  for (const k of OVALO) r += Math.hypot(A[2 * k] - cx, A[2 * k + 1] - cy);
  return { cx, cy, r: r / OVALO.length };
}

/**
 * Coordenadas de textura del párpado cerrado sacadas de la PIEL DE LA FOTO: la banda entre el párpado
 * superior y la ceja se estira hacia abajo sobre el ojo. Contorno (sup 9 + inf interior 7) + centro.
 * Arriba (sup) toma la piel a PARPADO_BANDA_ALTA de la distancia hacia la ceja; abajo (inf) la de justo
 * encima del párpado (PARPADO_BANDA_BAJA), así nunca entra el blanco del ojo ni la ceja.
 */
function uvParpadoDeFoto(A, W, H, ojo, cejaInf) {
  const n = ojo.sup.length;
  const c0 = ojo.sup[0], c1 = ojo.sup[n - 1];
  let ex = A[2 * c1] - A[2 * c0], ey = A[2 * c1 + 1] - A[2 * c0 + 1];
  const el = Math.hypot(ex, ey) || 1;
  ex /= el; ey /= el;
  let nx = -ey, ny = ex; // normal al eje del ojo
  let bx = 0, by = 0, ox = 0, oy = 0;
  for (const k of cejaInf) { bx += A[2 * k]; by += A[2 * k + 1]; }
  bx /= cejaInf.length; by /= cejaInf.length;
  for (const k of ojo.sup) { ox += A[2 * k]; oy += A[2 * k + 1]; }
  ox /= n; oy /= n;
  if ((bx - ox) * nx + (by - oy) * ny < 0) { nx = -nx; ny = -ny; } // la normal apunta a la ceja
  const dist = Math.max(1, (bx - ox) * nx + (by - oy) * ny);
  const alta = dist * PARPADO_BANDA_ALTA, baja = dist * PARPADO_BANDA_BAJA;
  const uv = [];
  const cl = (v) => Math.min(1, Math.max(0, v));
  for (let j = 0; j < n; j++) {
    const k = ojo.sup[j];
    uv.push(cl((A[2 * k] + nx * alta) / W), cl((A[2 * k + 1] + ny * alta) / H));
  }
  for (let j = n - 2; j >= 1; j--) { // inf interior, de vuelta: su pareja es sup[j]
    const k = ojo.sup[j];
    uv.push(cl((A[2 * k] + nx * baja) / W), cl((A[2 * k + 1] + ny * baja) / H));
  }
  let mu = 0, mv = 0;
  for (let i = 0; i < uv.length; i += 2) { mu += uv[i]; mv += uv[i + 1]; }
  uv.push(mu / (uv.length / 2), mv / (uv.length / 2));
  return new Float32Array(uv);
}

/** Coordenadas de textura de las bandas de dientes de la foto: fila del labio y fila media de la boca en reposo. */
function uvDientes(uv) {
  const sup = [], inf = [];
  const nL = LABIO_INT_SUP.length;
  for (let j = 0; j < nL; j++) { const k = LABIO_INT_SUP[j]; sup.push(uv[2 * k], uv[2 * k + 1]); }
  const media = [];
  for (let j = 0; j < nL; j++) {
    const a = LABIO_INT_SUP[j], b = LABIO_INT_INF[j];
    media.push((uv[2 * a] + uv[2 * b]) / 2, (uv[2 * a + 1] + uv[2 * b + 1]) / 2);
  }
  sup.push(...media);
  inf.push(...media);
  for (let j = 0; j < nL; j++) { const k = LABIO_INT_INF[j]; inf.push(uv[2 * k], uv[2 * k + 1]); }
  return { uvDientesSup: new Float32Array(sup), uvDientesInf: new Float32Array(inf) };
}

/** Coordenadas de textura de la tira de la cavidad: fila de arriba v=0,02, fila de abajo v=0,98. */
export const UV_CAVIDAD = (() => {
  const n = LABIO_INT_SUP.length, uv = [];
  for (let j = 0; j < n; j++) uv.push(j / (n - 1), 0.02);
  for (let j = 0; j < n; j++) uv.push(j / (n - 1), 0.98);
  return new Float32Array(uv);
})();

/** Índices de una tira entre dos filas de n puntos (fila 0 = 0..n-1, fila 1 = n..2n-1). */
export function tiraDeFilas(n) {
  const idx = [];
  for (let j = 0; j < n - 1; j++) idx.push(j, n + j, j + 1, j + 1, n + j, n + j + 1);
  return new Uint16Array(idx);
}

/**
 * Prepara la malla de un avatar cuya cara se ha detectado.
 * A468 = puntos del avatar en px; Z468 = su z de MediaPipe en px (z normalizada × W; negativo = hacia la cámara).
 */
export function construirMalla(A468, W, H, conexiones, Z468) {
  const R = ANILLOS.length, nO = OVALO.length;
  const V = N_CARA + R * nO + 2;
  const A = new Float32Array(2 * V);
  const Z = new Float32Array(V);
  A.set(A468.subarray(0, 2 * N_CARA));
  if (Z468) Z.set(Z468.subarray(0, N_CARA));
  const ov = radioOvalo(A);
  const cx = ov.cx, cy = ov.cy;
  for (let r = 0; r < R; r++) {
    for (let j = 0; j < nO; j++) {
      const k = OVALO[j], v = N_CARA + r * nO + j;
      A[2 * v] = Math.min(W, Math.max(0, cx + (A[2 * k] - cx) * ANILLOS[r]));
      A[2 * v + 1] = Math.min(H, Math.max(0, cy + (A[2 * k + 1] - cy) * ANILLOS[r]));
      Z[v] = Z[k] + PROF_ANILLO[r] * ov.r;
    }
  }
  const cDer = N_CARA + R * nO, cIzq = cDer + 1;
  for (const [cv, cont] of [[cDer, CONTORNO_DER], [cIzq, CONTORNO_IZQ]]) {
    let x = 0, y = 0, z = 0;
    for (const k of cont) { x += A[2 * k]; y += A[2 * k + 1]; z += Z[k]; }
    A[2 * cv] = x / cont.length; A[2 * cv + 1] = y / cont.length; Z[cv] = z / cont.length;
  }
  const uv = new Float32Array(2 * V);
  for (let v = 0; v < V; v++) { uv[2 * v] = A[2 * v] / W; uv[2 * v + 1] = A[2 * v + 1] / H; }

  const cara = triangulosDeTeselacion(conexiones);
  for (const [cv, cont] of [[cDer, CONTORNO_DER], [cIzq, CONTORNO_IZQ]]) {
    for (let i = 0; i < cont.length; i++) cara.push(cv, cont[i], cont[(i + 1) % cont.length]);
  }
  const tira = (L1, L2, out) => {
    for (let j = 0; j < nO; j++) {
      const j2 = (j + 1) % nO;
      out.push(L1[j], L2[j], L1[j2], L1[j2], L2[j], L2[j2]);
    }
  };
  const anillo = (r) => OVALO.map((_, j) => N_CARA + r * nO + j);
  const soloCara = [...cara];
  tira(OVALO, anillo(0), soloCara);
  const cabeza = [...cara];
  tira(OVALO, anillo(0), cabeza);
  for (let r = 0; r < R - 1; r++) tira(anillo(r), anillo(r + 1), cabeza);
  orientarTriangulos(soloCara, A);
  orientarTriangulos(cabeza, A);

  const alfaCara = new Float32Array(V).fill(1);
  const alfaCabeza = new Float32Array(V).fill(1);
  for (let j = 0; j < nO; j++) {
    alfaCara[N_CARA + j] = 0;                     // borde difuminado de «solo cara»
    alfaCabeza[N_CARA + (R - 1) * nO + j] = 0;    // último anillo transparente
  }
  return {
    V, A, Z, uv, W, H, radio: ov.r,
    // Los primeros nTriCara índices de triCara y triCabeza son la CARA (teselación + ojos): solo a esos se les
    // aplica el descarte de caras traseras. Las tiras de pelo y cuello (anillos, a veces recortados contra el
    // borde de la imagen) se pintan sin descarte, detrás por profundidad.
    nTriCara: cara.length,
    triBoca: triangulosDeBoca(conexiones),
    triCara: new Uint16Array(soloCara), triCabeza: new Uint16Array(cabeza),
    alfaCara, alfaCabeza, cDer, cIzq,
    uvParpadoDer: uvParpadoDeFoto(A, W, H, OJO_DER, CEJA_INF_DER),
    uvParpadoIzq: uvParpadoDeFoto(A, W, H, OJO_IZQ, CEJA_INF_IZQ),
    ...uvDientes(uv),
  };
}

/** Lista de pesos de gesto por punto (cejas amplificadas, labios un poco). */
function ganancia(k) {
  if (SET_CEJAS.has(k)) return 1.5;
  if (SET_LABIOS.has(k)) return 1.15;
  return 1;
}
const GAN = Float32Array.from({ length: N_CARA }, (_, k) => ganancia(k));

const remap = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));

/**
 * Deforma la malla del avatar para un fotograma.
 * U: puntos actuales de la persona (px, suavizados). Nu, NuZ: su postura neutra (px) y la z de esa neutra.
 * T0: avatar → neutra de la persona. gestos: { cierreDer, cierreIzq }. pose: { guinada, cabeceo } de la
 * persona respecto a su neutra (estimarPose), en radianes. giroAvatar (solo pruebas): {guinada, cabeceo} ya
 * limitado que se aplica al avatar en vez del derivado de pose (para medir el giro con una cara de prueba que no gira).
 * Devuelve en `out`: P (posiciones en pantalla, px sin espejo), Zn (profundidad normalizada −1..1 para el
 * test de profundidad), boca (cavidad ampliada + centro), dientesSup/dientesInf (bandas de dientes de la foto),
 * parpados y Tcur.
 */
export function deformar(m, U, Nu, NuZ, T0, gestos, intensidad, pose, out, giroAvatar = null) {
  const P = out.P || (out.P = new Float32Array(2 * m.V));
  const D = out.D || (out.D = new Float32Array(2 * m.V));
  const AR = out.AR || (out.AR = new Float32Array(2 * m.V));
  const ZR = out.ZR || (out.ZR = new Float32Array(m.V));
  const Zn = out.Zn || (out.Zn = new Float32Array(m.V));
  const NuP = out.NuP || (out.NuP = new Float32Array(2 * N_CARA));
  const d = out.d || (out.d = new Float32Array(2 * N_CARA));

  // 1) La neutra de la persona puesta en su pose actual: el gesto es lo que queda después.
  const cU = centroRigido(Nu, NuZ);
  girar(Nu, NuZ, N_CARA, null, cU, pose.guinada, pose.cabeceo, NuP, null);
  const Tcur = ajustar(NuP, U, RIGIDOS);
  const Tinv = ajustar(U, NuP, RIGIDOS);
  const giro = Math.max(Math.abs(pose.guinada), Math.abs(pose.cabeceo));
  const amort = giro < GIRO_AMORTIGUA ? 1 : GIRO_AMORTIGUA / giro;

  // 2) El avatar girado en pseudo-3D, con límite suave.
  const gA = giroAvatar ? giroAvatar.guinada : limiteSuave(pose.guinada, LIMITE_GUINADA);
  const pA = giroAvatar ? giroAvatar.cabeceo : limiteSuave(pose.cabeceo, LIMITE_CABECEO);
  const A = m.A;
  const cA = centroRigido(A, m.Z);
  girar(A, m.Z, m.V, null, cA, gA, pA, AR, ZR);

  for (let k = 0; k < N_CARA; k++) {
    const ux = U[2 * k], uy = U[2 * k + 1];
    const gx = ax(Tinv, ux, uy) - NuP[2 * k];
    const gy = ay(Tinv, ux, uy) - NuP[2 * k + 1];
    const g = GAN[k] * intensidad * (SET_LABIOS.has(k) ? 1 : amort);
    d[2 * k] = gx * g; d[2 * k + 1] = gy * g;
    const x = AR[2 * k], y = AR[2 * k + 1];
    D[2 * k] = ax(T0, x, y) + d[2 * k];
    D[2 * k + 1] = ay(T0, x, y) + d[2 * k + 1];
  }
  // Párpados: el cierre lo manda el blendshape, no el desplazamiento.
  for (const [ojo, c] of [[OJO_DER, gestos.cierreDer], [OJO_IZQ, gestos.cierreIzq]]) {
    for (let j = 1; j < ojo.sup.length - 1; j++) {
      const s = ojo.sup[j], i = ojo.inf[j];
      const sx = ax(T0, AR[2 * s], AR[2 * s + 1]), sy = ay(T0, AR[2 * s], AR[2 * s + 1]);
      const ix = ax(T0, AR[2 * i], AR[2 * i + 1]), iy = ay(T0, AR[2 * i], AR[2 * i + 1]);
      const t = 0.82 * c, t2 = 0.18 * c;
      D[2 * s] = sx + (ix - sx) * t; D[2 * s + 1] = sy + (iy - sy) * t;
      D[2 * i] = ix + (sx - ix) * t2; D[2 * i + 1] = iy + (sy - iy) * t2;
    }
  }
  // Anillos: siguen al óvalo con parte de su gesto.
  const R = ANILLOS.length, nO = OVALO.length;
  for (let r = 0; r < R; r++) {
    for (let j = 0; j < nO; j++) {
      const v = N_CARA + r * nO + j, k = OVALO[j];
      const x = AR[2 * v], y = AR[2 * v + 1];
      D[2 * v] = ax(T0, x, y) + d[2 * k] * PESO_GESTO_ANILLO[r];
      D[2 * v + 1] = ay(T0, x, y) + d[2 * k + 1] * PESO_GESTO_ANILLO[r];
    }
  }
  for (const [cv, cont] of [[m.cDer, CONTORNO_DER], [m.cIzq, CONTORNO_IZQ]]) {
    let x = 0, y = 0;
    for (const k of cont) { x += D[2 * k]; y += D[2 * k + 1]; }
    D[2 * cv] = x / cont.length; D[2 * cv + 1] = y / cont.length;
  }
  for (let v = 0; v < m.V; v++) {
    P[2 * v] = ax(Tcur, D[2 * v], D[2 * v + 1]);
    P[2 * v + 1] = ay(Tcur, D[2 * v], D[2 * v + 1]);
    // Profundidad para el test de GL: margen holgado (8 radios) y nunca en ±1, donde GL recorta el triángulo.
    Zn[v] = Math.max(-0.95, Math.min(0.95, (ZR[v] - cA.z) / (8 * m.radio)));
  }
  out.Tcur = Tcur;

  // 3) Dientes de la foto: cada mitad de la boca en reposo va pegada a su labio (sin estirarse).
  //    Al abrir, entre las dos mitades aparece la cavidad; con la boca cerrada los tapa el labio.
  const nL = LABIO_INT_SUP.length;
  const dS = out.dientesSup || (out.dientesSup = new Float32Array(4 * nL));
  const dI = out.dientesInf || (out.dientesInf = new Float32Array(4 * nL));
  const lin = (vx, vy) => [T0.c * vx - T0.s * vy, T0.s * vx + T0.c * vy];
  for (let j = 0; j < nL; j++) {
    const a = LABIO_INT_SUP[j], b = LABIO_INT_INF[j];
    const mx = (AR[2 * a] + AR[2 * b]) / 2, my = (AR[2 * a + 1] + AR[2 * b + 1]) / 2;
    const [ux, uy] = lin(mx - AR[2 * a], my - AR[2 * a + 1]);
    const [lx, ly] = lin(mx - AR[2 * b], my - AR[2 * b + 1]);
    const sx = D[2 * a] + ux, sy = D[2 * a + 1] + uy;
    const ix = D[2 * b] + lx, iy = D[2 * b + 1] + ly;
    dS[2 * j] = P[2 * a]; dS[2 * j + 1] = P[2 * a + 1];
    dS[2 * (nL + j)] = ax(Tcur, sx, sy); dS[2 * (nL + j) + 1] = ay(Tcur, sx, sy);
    dI[2 * j] = ax(Tcur, ix, iy); dI[2 * j + 1] = ay(Tcur, ix, iy);
    dI[2 * (nL + j)] = P[2 * b]; dI[2 * (nL + j) + 1] = P[2 * b + 1];
  }

  // 3b) Cavidad: contorno interior de los labios (+ centro). Se pinta con m.triBoca (los mismos
  //     triángulos del hueco; con la teselación actual sale vacío) y además la tira «cavidad» de abajo.
  const nB = BOCA_INT.length;
  const boca = out.boca || (out.boca = new Float32Array(2 * nB + 2));
  let bx = 0, by = 0;
  for (const k of BOCA_INT) { bx += P[2 * k]; by += P[2 * k + 1]; }
  bx /= nB; by /= nB;
  BOCA_INT.forEach((k, i) => { boca[2 * i] = P[2 * k]; boca[2 * i + 1] = P[2 * k + 1]; });
  boca[2 * nB] = bx; boca[2 * nB + 1] = by;
  // Tira entre el labio interior de arriba y el de abajo (pareja j con j): cubre el hueco aunque el contorno se
  // doble al girar, donde el abanico desde el centro deja huecos. Se pinta con UV_CAVIDAD y tiraDeFilas(11).
  const cav = out.cavidad || (out.cavidad = new Float32Array(4 * nL));
  for (let j = 0; j < nL; j++) {
    const a = LABIO_INT_SUP[j], b = LABIO_INT_INF[j];
    cav[2 * j] = P[2 * a]; cav[2 * j + 1] = P[2 * a + 1];
    cav[2 * (nL + j)] = P[2 * b]; cav[2 * (nL + j) + 1] = P[2 * b + 1];
  }

  // 4) Párpados cerrados: polígono del ojo NEUTRO (girado, sin el cierre), un poco más grande.
  out.parpados = [[CONTORNO_DER, gestos.cierreDer], [CONTORNO_IZQ, gestos.cierreIzq]].map(([cont, c], i) => {
    const pts = (out.ptsParpado || (out.ptsParpado = [new Float32Array(2 * cont.length), new Float32Array(2 * cont.length)]))[i];
    let mx = 0, my = 0;
    cont.forEach((k, j) => {
      const x = ax(T0, AR[2 * k], AR[2 * k + 1]), y = ay(T0, AR[2 * k], AR[2 * k + 1]);
      pts[2 * j] = ax(Tcur, x, y); pts[2 * j + 1] = ay(Tcur, x, y);
      mx += pts[2 * j]; my += pts[2 * j + 1];
    });
    mx /= cont.length; my /= cont.length;
    for (let j = 0; j < cont.length; j++) {
      pts[2 * j] = mx + (pts[2 * j] - mx) * 1.18;
      pts[2 * j + 1] = my + (pts[2 * j + 1] - my) * 1.3;
    }
    return { pts, alfa: remap(c, 0.55, 0.92) };
  });
  return out;
}

export function cierreDeOjo(blink) { return remap(blink, 0.12, 0.6); }

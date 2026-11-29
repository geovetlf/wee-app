// Geometría de la malla: índices de MediaPipe Face Mesh (478 puntos),
// triangulación, ajuste de similitud 2D y deformación del avatar.
// Todo en píxeles de imagen SIN espejar; el espejo se aplica solo al pintar.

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
// Puntos que casi no se mueven con los gestos: sirven para separar «pose» de «gesto».
export const RIGIDOS = [33, 133, 362, 263, 168, 6, 197, 195, 10, 151, 9, 109, 338, 234, 454, 127, 356, 8];

export const CONTORNO_DER = [...OJO_DER.sup, ...OJO_DER.inf.slice(1, -1).reverse()];
export const CONTORNO_IZQ = [...OJO_IZQ.sup, ...OJO_IZQ.inf.slice(1, -1).reverse()];
export const BOCA_INT = [...LABIO_INT_SUP, ...LABIO_INT_INF.slice(1, -1).reverse()];

const SET_LABIO_INT = new Set([...LABIO_INT_SUP, ...LABIO_INT_INF]);
const SET_LABIOS = new Set([...LABIO_EXT, ...SET_LABIO_INT]);
const SET_CEJAS = new Set(CEJAS);
const SET_OJOS = new Set([...OJO_DER.sup, ...OJO_DER.inf, ...OJO_IZQ.sup, ...OJO_IZQ.inf]);

// Anillos alrededor del óvalo (en múltiplos del radio del óvalo) para que pelo,
// orejas y cuello del avatar acompañen a la cara.
export const ANILLOS = [1.1, 1.45, 1.9, 2.4];
const PESO_GESTO_ANILLO = [0.6, 0.3, 0.1, 0];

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
        // el hueco de la boca se queda vacío: por ahí se ve la capa del interior
        if (SET_LABIO_INT.has(a) && SET_LABIO_INT.has(b) && SET_LABIO_INT.has(c)) continue;
        tris.push(a, b, c);
      }
    }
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

/** Prepara la malla de un avatar cuya cara se ha detectado. A = puntos del avatar en px. */
export function construirMalla(A468, W, H, conexiones) {
  const R = ANILLOS.length, nO = OVALO.length;
  const V = N_CARA + R * nO + 2;
  const A = new Float32Array(2 * V);
  A.set(A468.subarray(0, 2 * N_CARA));
  let cx = 0, cy = 0;
  for (const k of OVALO) { cx += A[2 * k]; cy += A[2 * k + 1]; }
  cx /= nO; cy /= nO;
  for (let r = 0; r < R; r++) {
    for (let j = 0; j < nO; j++) {
      const k = OVALO[j], v = N_CARA + r * nO + j;
      A[2 * v] = Math.min(W, Math.max(0, cx + (A[2 * k] - cx) * ANILLOS[r]));
      A[2 * v + 1] = Math.min(H, Math.max(0, cy + (A[2 * k + 1] - cy) * ANILLOS[r]));
    }
  }
  const cDer = N_CARA + R * nO, cIzq = cDer + 1;
  for (const [cv, cont] of [[cDer, CONTORNO_DER], [cIzq, CONTORNO_IZQ]]) {
    let x = 0, y = 0;
    for (const k of cont) { x += A[2 * k]; y += A[2 * k + 1]; }
    A[2 * cv] = x / cont.length; A[2 * cv + 1] = y / cont.length;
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

  const alfaCara = new Float32Array(V).fill(1);
  const alfaCabeza = new Float32Array(V).fill(1);
  for (let j = 0; j < nO; j++) {
    alfaCara[N_CARA + j] = 0;                     // borde difuminado de «solo cara»
    alfaCabeza[N_CARA + (R - 1) * nO + j] = 0;    // último anillo transparente
  }
  return {
    V, A, uv, W, H,
    triCara: new Uint16Array(soloCara), triCabeza: new Uint16Array(cabeza),
    alfaCara, alfaCabeza, cDer, cIzq,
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
 * U: puntos actuales de la persona (px, suavizados). Nu: neutros de la persona.
 * T0: avatar → neutro de la persona. gestos: { cierreDer, cierreIzq, guinada }.
 * Devuelve las posiciones en pantalla (px sin espejo) de todos los vértices,
 * el polígono del interior de la boca y los párpados.
 */
export function deformar(m, U, Nu, T0, gestos, intensidad, out) {
  const P = out.P || (out.P = new Float32Array(2 * m.V));
  const D = out.D || (out.D = new Float32Array(2 * m.V));
  const d = out.d || (out.d = new Float32Array(2 * N_CARA));
  const Tcur = ajustar(Nu, U, RIGIDOS);
  const Tinv = ajustar(U, Nu, RIGIDOS);
  const yaw = Math.abs(gestos.guinada || 0);
  const amort = yaw < 20 ? 1 : 20 / yaw; // más allá de ±20° el gesto se amortigua
  const A = m.A;

  for (let k = 0; k < N_CARA; k++) {
    const ux = U[2 * k], uy = U[2 * k + 1];
    const gx = ax(Tinv, ux, uy) - Nu[2 * k];
    const gy = ay(Tinv, ux, uy) - Nu[2 * k + 1];
    const g = GAN[k] * intensidad * (SET_LABIOS.has(k) ? 1 : amort);
    d[2 * k] = gx * g; d[2 * k + 1] = gy * g;
    const x = A[2 * k], y = A[2 * k + 1];
    D[2 * k] = ax(T0, x, y) + d[2 * k];
    D[2 * k + 1] = ay(T0, x, y) + d[2 * k + 1];
  }
  // Párpados: el cierre lo manda el blendshape, no el desplazamiento (los ojos
  // del avatar suelen ser más grandes que los de la persona).
  for (const [ojo, c] of [[OJO_DER, gestos.cierreDer], [OJO_IZQ, gestos.cierreIzq]]) {
    for (let j = 1; j < ojo.sup.length - 1; j++) {
      const s = ojo.sup[j], i = ojo.inf[j];
      const sx = ax(T0, A[2 * s], A[2 * s + 1]), sy = ay(T0, A[2 * s], A[2 * s + 1]);
      const ix = ax(T0, A[2 * i], A[2 * i + 1]), iy = ay(T0, A[2 * i], A[2 * i + 1]);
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
      const x = A[2 * v], y = A[2 * v + 1];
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
  }
  out.Tcur = Tcur;
  // Párpados cerrados: polígono del ojo NEUTRO (sin el cierre), un poco más grande.
  out.parpados = [[CONTORNO_DER, gestos.cierreDer], [CONTORNO_IZQ, gestos.cierreIzq]].map(([cont, c]) => {
    const pts = new Float32Array(2 * cont.length);
    let mx = 0, my = 0;
    cont.forEach((k, i) => {
      const x = ax(T0, A[2 * k], A[2 * k + 1]), y = ay(T0, A[2 * k], A[2 * k + 1]);
      pts[2 * i] = ax(Tcur, x, y); pts[2 * i + 1] = ay(Tcur, x, y);
      mx += pts[2 * i]; my += pts[2 * i + 1];
    });
    mx /= cont.length; my /= cont.length;
    for (let i = 0; i < cont.length; i++) {
      pts[2 * i] = mx + (pts[2 * i] - mx) * 1.18;
      pts[2 * i + 1] = my + (pts[2 * i + 1] - my) * 1.3;
    }
    return { pts, alfa: remap(c, 0.55, 0.92) };
  });
  return out;
}

export function cierreDeOjo(blink) { return remap(blink, 0.12, 0.6); }

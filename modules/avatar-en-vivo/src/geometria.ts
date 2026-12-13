/**
 * Geometría de la malla del avatar: índices de MediaPipe Face Mesh (468 puntos), anillos alrededor
 * del óvalo y triangulación de la teselación. Port exacto de poc/avatar-en-vivo/js/malla.js (v2).
 *
 * Todo en píxeles de imagen SIN espejar; el espejo se aplica solo al pintar.
 * Sin dependencias: este módulo es TypeScript puro y no se importa desde React.
 * La PoC es la fuente de verdad: si cambia malla.js, se porta aquí línea a línea (mismas constantes).
 */

/** Arista no dirigida de la teselación: [inicio, fin], índices de punto. */
export type Arista = readonly [number, number];

/** Un contorno de ojo: arco superior e inferior que van de la misma comisura a la otra. */
export interface Ojo {
  readonly sup: readonly number[];
  readonly inf: readonly number[];
}

export const N_CARA = 468; // sin los 10 puntos del iris

// Ojo derecho DE LA PERSONA (a la izquierda de la imagen) y ojo izquierdo.
// sup e inf van de la misma comisura a la otra, para emparejarlos por índice.
export const OJO_DER: Ojo = {
  sup: [33, 246, 161, 160, 159, 158, 157, 173, 133],
  inf: [33, 7, 163, 144, 145, 153, 154, 155, 133],
};
export const OJO_IZQ: Ojo = {
  sup: [263, 466, 388, 387, 386, 385, 384, 398, 362],
  inf: [263, 249, 390, 373, 374, 380, 381, 382, 362],
};

export const LABIO_INT_SUP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
export const LABIO_INT_INF = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];
export const LABIO_EXT = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 146, 91, 181, 84, 17, 314, 405, 321, 375];

export const OVALO = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149,
  150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];

export const CEJAS = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46, 336, 296, 334, 293, 300, 276, 283, 282, 295, 285];
// Borde inferior de cada ceja (para saber dónde está la piel del párpado de la foto).
export const CEJA_INF_DER = [46, 53, 52, 65, 55];
export const CEJA_INF_IZQ = [276, 283, 282, 295, 285];

// Puntos que casi no se mueven con los gestos: sirven para separar «pose» de «gesto».
export const RIGIDOS = [33, 133, 362, 263, 168, 6, 197, 195, 10, 151, 9, 109, 338, 234, 454, 127, 356, 8];

export const CONTORNO_DER = [...OJO_DER.sup, ...OJO_DER.inf.slice(1, -1).reverse()];
export const CONTORNO_IZQ = [...OJO_IZQ.sup, ...OJO_IZQ.inf.slice(1, -1).reverse()];
export const BOCA_INT = [...LABIO_INT_SUP, ...LABIO_INT_INF.slice(1, -1).reverse()];

// Anillos alrededor del óvalo (en múltiplos del radio del óvalo) para que pelo,
// orejas y cuello del avatar acompañen a la cara.
export const ANILLOS = [1.1, 1.45, 1.9, 2.4];
export const PESO_GESTO_ANILLO = [0.6, 0.3, 0.1, 0];

/** Puntos de piel muestreados para el color de piel (capa sin IA). */
export const PUNTOS_PIEL = [27, 257, 223, 443, 50, 280, 101, 330];
/** Puntos de pestaña muestreados para el color más oscuro (capa sin IA). */
export const PUNTOS_PESTANA = [159, 160, 158, 386, 385, 387];

// Profundidad extra de cada anillo, en radios del óvalo (el pelo y el cuello quedan DETRÁS de la cara).
export const PROF_ANILLO = [0.12, 0.35, 0.65, 1.0];

// Giro pseudo-3D: el avatar gira como la persona hasta estos ángulos y luego se frena con suavidad (tanh).
export const LIMITE_GUINADA = (35 * Math.PI) / 180;
export const LIMITE_CABECEO = (25 * Math.PI) / 180;

// Párpado de la foto: banda de piel entre el párpado y la ceja (fracciones de la distancia ojo-ceja).
export const PARPADO_BANDA_ALTA = 0.62;
export const PARPADO_BANDA_BAJA = 0.18;

const SET_LABIO_INT = new Set<number>([...LABIO_INT_SUP, ...LABIO_INT_INF]);

/**
 * Triángulos de la teselación canónica a partir de sus aristas (3-cliques).
 *
 * El orden de salida depende del orden de inserción de los vecinos (Set de JS), igual que en la PoC:
 * no cambiar el recorrido, o los índices dejan de coincidir con los guardados en los Perfiles Weë.
 * El hueco de la boca (triángulos íntegramente sobre el labio interior) se deja vacío a propósito:
 * por ahí se ve la capa del interior de la boca.
 */
export function triangulosDeTeselacion(aristas: ReadonlyArray<Arista>): number[] {
  const vecinos: Set<number>[] = Array.from({ length: N_CARA }, () => new Set<number>());
  for (const [inicio, fin] of aristas) {
    if (inicio >= N_CARA || fin >= N_CARA) continue;
    vecinos[inicio].add(fin);
    vecinos[fin].add(inicio);
  }
  const tris: number[] = [];
  for (let a = 0; a < N_CARA; a++) {
    for (const b of vecinos[a]) {
      if (b <= a) continue;
      for (const c of vecinos[b]) {
        if (c <= b || !vecinos[a].has(c)) continue;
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
 * Port de triangulosDeBoca de malla.js; devuelve number[] (la PoC devuelve Uint16Array con los mismos valores).
 */
export function triangulosDeBoca(aristas: ReadonlyArray<Arista>): number[] {
  const pos = new Map<number, number>(BOCA_INT.map((k, i) => [k, i]));
  const vecinos: Set<number>[] = Array.from({ length: N_CARA }, () => new Set<number>());
  for (const [inicio, fin] of aristas) {
    if (inicio >= N_CARA || fin >= N_CARA) continue;
    vecinos[inicio].add(fin);
    vecinos[fin].add(inicio);
  }
  const tris: number[] = [];
  for (let a = 0; a < N_CARA; a++) {
    if (!pos.has(a)) continue;
    for (const b of vecinos[a]) {
      if (b <= a || !pos.has(b)) continue;
      for (const c of vecinos[b]) {
        if (c <= b || !pos.has(c) || !vecinos[a].has(c)) continue;
        tris.push(pos.get(a)!, pos.get(b)!, pos.get(c)!);
      }
    }
  }
  return tris;
}

/**
 * Orienta cada triángulo con producto cruzado ≥ 0 en coordenadas de imagen (x a la derecha, y hacia abajo).
 * Así, al girar, los triángulos que se dan la vuelta (lado lejano) se descartan con el «face culling».
 * Muta `tris` y lo devuelve (igual que la PoC). A = [x0, y0, x1, y1, …].
 */
export function orientarTriangulos(tris: number[], A: ArrayLike<number>): number[] {
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i], b = tris[i + 1], c = tris[i + 2];
    const cr = (A[2 * b] - A[2 * a]) * (A[2 * c + 1] - A[2 * a + 1]) - (A[2 * b + 1] - A[2 * a + 1]) * (A[2 * c] - A[2 * a]);
    if (cr < 0) {
      tris[i + 1] = c;
      tris[i + 2] = b;
    }
  }
  return tris;
}

/** Índices de una tira entre dos filas de n puntos (fila 0 = 0..n-1, fila 1 = n..2n-1). */
export function tiraDeFilas(n: number): Uint16Array {
  const idx: number[] = [];
  for (let j = 0; j < n - 1; j++) idx.push(j, n + j, j + 1, j + 1, n + j, n + j + 1);
  return new Uint16Array(idx);
}

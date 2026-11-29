/**
 * Geometría de la malla del avatar: índices de MediaPipe Face Mesh (468 puntos), anillos alrededor
 * del óvalo y triangulación de la teselación. Port exacto de poc/avatar-en-vivo/js/malla.js.
 *
 * Todo en píxeles de imagen SIN espejar; el espejo se aplica solo al pintar.
 * Sin dependencias: este módulo es TypeScript puro y no se importa desde React.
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

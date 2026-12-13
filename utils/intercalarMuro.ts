/*
 * DÓNDE VAN LA FILA DE WEËLS Y LAS SUGERENCIAS DENTRO DEL MURO (cabezal A, decisión del dueño del 2026-11-29).
 *
 *  · Una fila de portadas de Weëls cada ~10 publicaciones. Portadas fijas: el vídeo solo arranca al abrir el visor.
 *  · Un carrusel «Sugerencias para ti» cada ~15 publicaciones, como mucho 2 por sesión y nunca en el primer pantallazo.
 *  · NINGUNO va pegado a un titular de los motores: entre un bloque y un titular hay al menos 2 publicaciones (decisión
 *    previa: los titulares van limpios en el muro). Si el sitio que toca cae junto a uno, el bloque espera al siguiente
 *    sitio libre.
 *  · Dos bloques nunca seguidos: entre uno y otro, al menos 2 publicaciones.
 *
 * Pura y sin importaciones: la ejecuta functions/test/muro-filtros.test.mjs.
 */

export const CADA_WEELS = 10;
export const CADA_SUGERENCIAS = 15;
export const SUGERENCIAS_POR_SESION = 2;
/** Publicaciones mínimas entre un bloque y un titular, y entre dos bloques. */
export const DISTANCIA_MINIMA = 2;

export type PiezaDelMuro<P> =
  | { tipo: 'post'; post: P; clave: string }
  | { tipo: 'weels'; clave: string }
  | { tipo: 'sugerencias'; clave: string };

export interface OpcionesDelMuro<P> {
  esTitular: (p: P) => boolean;
  idDe: (p: P) => string;
  conWeels: boolean;
  conSugerencias: boolean;
  cadaWeels?: number;
  cadaSugerencias?: number;
  maxSugerencias?: number;
}

export const intercalarMuro = <P>(posts: readonly P[], o: OpcionesDelMuro<P>): PiezaDelMuro<P>[] => {
  const cadaW = o.cadaWeels ?? CADA_WEELS;
  const cadaS = o.cadaSugerencias ?? CADA_SUGERENCIAS;
  const maxS = o.maxSugerencias ?? SUGERENCIAS_POR_SESION;
  const piezas: PiezaDelMuro<P>[] = [];
  let siguienteW = cadaW;
  let siguienteS = cadaS;
  let sugerencias = 0;
  let filas = 0;
  let ultimoBloque = -Infinity;

  /* ¿Se puede poner un bloque ANTES de la publicación `i`? Sin titulares en las 2 de antes ni en las 2 de después. */
  const sitioLibre = (i: number) => {
    if (i - ultimoBloque < DISTANCIA_MINIMA) return false;
    for (let k = i - DISTANCIA_MINIMA; k < i + DISTANCIA_MINIMA; k++) {
      if (k >= 0 && k < posts.length && o.esTitular(posts[k])) return false;
    }
    return true;
  };

  posts.forEach((post, i) => {
    if (i > 0) {
      if (o.conWeels && i >= siguienteW && sitioLibre(i)) {
        piezas.push({ tipo: 'weels', clave: `weels-${filas++}` });
        ultimoBloque = i;
        siguienteW = i + cadaW;
      } else if (o.conSugerencias && sugerencias < maxS && i >= siguienteS && sitioLibre(i)) {
        piezas.push({ tipo: 'sugerencias', clave: `sugerencias-${sugerencias++}` });
        ultimoBloque = i;
        siguienteS = i + cadaS;
      }
    }
    piezas.push({ tipo: 'post', post, clave: o.idDe(post) || `post-${i}` });
  });
  return piezas;
};

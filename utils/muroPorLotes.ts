/*
 * EL MURO DE UNA LISTA DE AUTORES O DE COMUNIDADES, POR LOTES (cabezal A, decisión del dueño del 2026-11-29).
 *
 * Las pestañas «ËContacts/ẄContacts» y «Comunidades» del Home leen la MISMA colección `posts` que «Para ti», acotada a
 * una lista: los contactos de la cara puesta (`userId in […]`) o sus comunidades (`communityId in […]`). Firestore deja
 * como mucho 30 valores en un `in`, así que la lista se parte en lotes de 30 y cada lote es una consulta con su propio
 * cursor, ordenada por `createdAt` (índices `userId+createdAt` y `communityId+createdAt`, que ya existen).
 *
 * POR QUÉ ESCALA (10 M de personas): no hay fan-out en la escritura ni copias por lector. Cada página cuesta como mucho
 * `lotes × cuantos` lecturas, acotado por `LOTES_MAXIMOS` (300 autores o comunidades por página) sea cual sea el tamaño de
 * Weë. De cada lote se consume solo lo que entra en la página y el cursor avanza hasta lo consumido: lo que se pidió y no
 * se enseñó vuelve en la página siguiente, así que no se pierde ni se repite nada. Detalle en docs/MURO-FILTROS.md.
 *
 * Pura y sin importaciones: la ejecuta tal cual functions/test/muro-filtros.test.mjs.
 */

/** El máximo de valores que admite un `in` de Firestore. */
export const TAMANO_DE_LOTE = 30;
/** Cuántos lotes se consultan por página: 300 autores (o comunidades). Más allá, los primeros de la lista, que llega ordenada. */
export const LOTES_MAXIMOS = 10;

/** Quita vacíos y repetidos y parte en lotes de `tam`, como mucho `max` lotes. */
export const partirEnLotes = (ids: readonly (string | null | undefined)[], tam = TAMANO_DE_LOTE, max = LOTES_MAXIMOS): string[][] => {
  const unicos = [...new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  const lotes: string[][] = [];
  for (let i = 0; i < unicos.length && lotes.length < max; i += tam) lotes.push(unicos.slice(i, i + tam));
  return lotes;
};

/** Lo que devolvió UN lote en esta vuelta: sus documentos (más nuevos primero) y si pidió menos de los que cabían. */
export interface TandaDeLote<T> {
  docs: { item: T; ms: number }[];
  /** true si el lote trajo menos de `cuantos`: detrás de su cursor no queda nada. */
  corta: boolean;
}

export interface Fusion<T> {
  visibles: T[];
  /** Por lote, el índice del ÚLTIMO documento consumido (-1 si ninguno): ahí avanza su cursor. */
  ultimoConsumido: number[];
  /** Por lote, si ya no le queda nada (tanda corta y consumida entera). */
  agotado: boolean[];
  /** Queda muro detrás de algún lote. */
  hayMas: boolean;
}

/**
 * Junta las tandas de los lotes en una sola página, de más nuevo a más viejo, y dice hasta dónde avanzó cada lote.
 * Un lote que trajo `cuantos` puede tener más detrás aunque se haya consumido entero; uno corto, no.
 */
export const fusionarLotes = <T>(tandas: TandaDeLote<T>[], cuantos: number): Fusion<T> => {
  const todos: { item: T; ms: number; lote: number; i: number }[] = [];
  tandas.forEach((t, lote) => t.docs.forEach((d, i) => todos.push({ ...d, lote, i })));
  todos.sort((a, b) => b.ms - a.ms || a.lote - b.lote || a.i - b.i);
  const tomados = todos.slice(0, Math.max(0, cuantos));
  const ultimoConsumido = tandas.map(() => -1);
  for (const d of tomados) ultimoConsumido[d.lote] = Math.max(ultimoConsumido[d.lote], d.i);
  const agotado = tandas.map((t, lote) => t.corta && ultimoConsumido[lote] === t.docs.length - 1);
  return { visibles: tomados.map((d) => d.item), ultimoConsumido, agotado, hayMas: agotado.some((a) => !a) };
};

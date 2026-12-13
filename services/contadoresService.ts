import { collection, getDocs } from 'firebase/firestore';
import { db } from '../config/firebase';
import { conFragmentos, SumaDeFragmentos, sumarFragmentos, yaSumados } from '../utils/contadoresFragmentados';

/**
 * LEER LOS CONTADORES FRAGMENTADOS DE UNA PUBLICACIÓN (ronda 2 de la auditoría correctiva, A-5).
 *
 * `posts/{id}/contadores` tiene un documento por fragmento que se haya usado (ninguno si nadie interactuó; pocos en lo
 * normal; como mucho los que diga el servidor). Una lectura de la subcolección los trae todos. Para no pagarla dos veces
 * —la tarjeta y su `useVote` piden la misma publicación—, aquí hay una caché corta y una sola lectura en vuelo por
 * publicación. Si falla (sin red), contesta null y se enseña lo del post: un contador nunca rompe una pantalla.
 *
 * Coste: ~1 lectura por publicación mostrada (más una por fragmento usado). Es el precio de que un post viral no sea un
 * documento caliente; lo que queda por hacer cuando ese coste pese está en functions/src/social/fragmentos.ts.
 */
const VIDA_MS = 30_000;
const cache = new Map<string, { suma: SumaDeFragmentos; hasta: number }>();
const enVuelo = new Map<string, Promise<SumaDeFragmentos | null>>();

export const leerFragmentos = (postId: string): Promise<SumaDeFragmentos | null> => {
  if (!postId || !db) return Promise.resolve(null);
  const guardado = cache.get(postId);
  if (guardado && guardado.hasta > Date.now()) return Promise.resolve(guardado.suma);
  const ya = enVuelo.get(postId);
  if (ya) return ya;
  let consulta;
  try {
    consulta = collection(db, 'posts', postId, 'contadores');
  } catch {
    return Promise.resolve(null); // un id que no es de Firestore (una vista previa): no hay fragmentos que leer
  }
  const lectura = getDocs(consulta)
    .then((snap) => {
      const suma = sumarFragmentos(snap.docs.map((d) => d.data()));
      cache.set(postId, { suma, hasta: Date.now() + VIDA_MS });
      return suma;
    })
    .catch(() => null)
    .finally(() => { enVuelo.delete(postId); });
  enVuelo.set(postId, lectura);
  return lectura;
};

/** Tras votar: la próxima lectura vuelve a ir a Firestore (lo optimista de la pantalla ya enseña el voto). */
export const invalidarContadores = (postId: string): void => {
  cache.delete(postId);
};

/** Una publicación con sus contadores sumados; si no se pudieron leer, tal cual (sin marca: su tarjeta lo reintenta). */
export const conContadores = async <T extends { id?: string }>(post: T): Promise<T> => {
  if (!post?.id || yaSumados(post)) return post;
  return conFragmentos(post, await leerFragmentos(post.id));
};

/** Una página entera, en paralelo (las tandas del muro son de 15-20). Nunca falla: lo que no se lee va sin sumar. */
export const conContadoresEnLista = async <T extends { id?: string }>(posts: readonly T[]): Promise<T[]> =>
  Promise.all(posts.map((p) => conContadores(p).catch(() => p)));

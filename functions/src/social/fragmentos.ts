/**
 * LOS CONTADORES DE UNA PUBLICACIÓN, FUERA DE SU DOCUMENTO (ronda 2 de la auditoría correctiva, A-5, M-5 y B-2).
 *
 * Antes cada voto era un `increment` sobre `posts/{id}` escrito por la app (con unas reglas de cuadre que leían el post
 * y dos votos), y cada comentario o repost otro `increment` del servidor sobre el MISMO documento. Un post viral con más
 * de unas decenas de reacciones por segundo daba contención (`ABORTED`, «no se pudo votar») y el disparador, sin
 * reintentos, perdía cuentas en silencio. Ahora:
 *
 *   · el VOTO es la fuente de verdad: la app solo escribe `votes/{cuenta}_{post}` y no toca el post;
 *   · un disparador (`alEscribirVoto`, y los de comentarios y reposts) suma la diferencia a UN FRAGMENTO al azar de
 *
 *        posts/{postId}/contadores/{0..N-1}        (campos: agreementCount, disagreementCount, fireCount, laughCount,
 *                                                   comments, reposts)
 *
 *     así que N fragmentos aguantan N veces lo que aguanta un documento, y el documento del post deja de recibir
 *     escrituras por cada interacción;
 *   · LECTURA: lo que se enseña es lo que el post ya tenía (lo acumulado antes de este cambio, que no se migra ni se
 *     toca) MÁS la suma de sus fragmentos, sin bajar de cero (`totalesDeLaPublicacion`, y en la app
 *     `utils/contadoresFragmentados.ts`). Los fragmentos se crean al primer uso: un post sin interacciones no tiene
 *     ninguno, y uno normal tiene pocos;
 *   · IDEMPOTENCIA (B-2): Eventarc entrega «al menos una vez». La suma y la marca `contadoresAplicados/{event.id}` van en
 *     UN lote atómico con `create`: si el evento llega dos veces, el segundo `create` falla con ALREADY_EXISTS y no suma
 *     nada. Sin lecturas ni transacción: ninguna contención por la marca (ids de evento al azar). La marca caduca sola
 *     (`caducaEn`, política TTL declarada en firestore.indexes.json): Eventarc no reentrega pasados unos días;
 *   · REPOSTS ÚNICOS (M-5): un repost cuenta UNA vez por (cuenta, original), en `repostsUnicos/{cuenta}_{original}`
 *     (solo servidor). Un segundo repost del original desde la MISMA cara es un duplicado y se retira; desde otra cara de
 *     la misma cuenta se queda publicado pero no vuelve a sumar.
 *
 * ORDEN DE DESPLIEGUE (nada de esto está en producción; solo con decisión del dueño):
 *   1. `firestore.indexes.json` (exenciones de `contadores`, `contadoresAplicados`, `repostsUnicos` y la política TTL de
 *      `contadoresAplicados.caducaEn`): no rompe nada y tiene que estar antes de que se escriba el primer fragmento;
 *   2. las REGLAS (`firestore.rules`): cierran el post al cliente. Desde aquí la web publicada no puede votar (su lote
 *      voto+post se deniega y revierte lo optimista) hasta el paso 4; nada se cuenta dos veces;
 *   3. las Functions, en este orden y seguidas: `alEscribirVoto`, `alCrearComentario`, `alBorrarComentario`,
 *      `alCrearPublicacion`, `alBorrarPublicacion`, `medirVideoPublicado`, `agregarVistas`. Ninguna está en
 *      producción; con las reglas ya puestas, ningún voto llega a la vez por la app y por el disparador;
 *   4. la web (y las apps en su próxima versión): votan escribiendo solo el voto y leen los fragmentos.
 *   El hueco entre 2 y 4 son minutos en los que votar falla con «no se pudo votar»; si se prefiere no tenerlo, el paso 3
 *   puede ir antes del 2, pero entonces los votos de la web vieja cuentan dos veces durante ese hueco (en el post y en
 *   el fragmento). Lo acumulado antes en el post se queda y se sigue enseñando: no hay migración ni relleno.
 *
 * Sin IA y sin Credits.
 */

/** Los campos que viven en los fragmentos. `views` no: va por lotes (`agregarVistas`), una escritura por post y pasada. */
export const CAMPOS_FRAGMENTADOS = ['agreementCount', 'disagreementCount', 'fireCount', 'laughCount', 'comments', 'reposts'] as const;
export type CampoFragmentado = (typeof CAMPOS_FRAGMENTADOS)[number];
export type Delta = Partial<Record<CampoFragmentado, number>>;

export const SUBCOLECCION_DE_CONTADORES = 'contadores';
export const COLECCION_DE_EVENTOS = 'contadoresAplicados';
export const COLECCION_DE_REPOSTS = 'repostsUnicos';
/** Cuánto se guarda la marca de un evento ya aplicado (la política TTL la borra después). */
export const VIDA_DE_LA_MARCA_MS = 7 * 24 * 60 * 60 * 1000;

/** Fragmentos por publicación. Configurable con POST_COUNTER_SHARDS (1…100); 16 por defecto. */
export const FRAGMENTOS_POR_DEFECTO = 16;
export const fragmentosDePublicacion = (): number => {
  const n = Math.floor(Number(process.env.POST_COUNTER_SHARDS));
  return Number.isFinite(n) && n >= 1 && n <= 100 ? n : FRAGMENTOS_POR_DEFECTO;
};

/** La forma de un id de documento de Firestore que aceptamos de un dato escrito por la app. */
export const FORMA_DE_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** El contador que mueve cada tipo de voto (la regla de `votes` solo admite estos cuatro). */
export const CONTADOR_DE_VOTO: Readonly<Record<string, CampoFragmentado>> = {
  agree: 'agreementCount',
  disagree: 'disagreementCount',
  fire: 'fireCount',
  laugh: 'laughCount',
};

/**
 * Lo que cambia en los contadores cuando el voto de una cuenta pasa de `antes` a `despues` (tipos; '' o ausente = sin
 * voto). null si no cambia nada. Un tipo desconocido no mueve ningún contador.
 */
export const deltaDeVoto = (antes: unknown, despues: unknown): Delta | null => {
  const delta: Delta = {};
  const quitar = typeof antes === 'string' ? CONTADOR_DE_VOTO[antes] : undefined;
  const poner = typeof despues === 'string' ? CONTADOR_DE_VOTO[despues] : undefined;
  if (quitar === poner) return null;
  if (quitar) delta[quitar] = (delta[quitar] ?? 0) - 1;
  if (poner) delta[poner] = (delta[poner] ?? 0) + 1;
  return Object.keys(delta).length > 0 ? delta : null;
};

/** Un número entero de un dato guardado (los heredados pueden venir como texto o faltar). */
const entero = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);

/**
 * LO QUE SE ENSEÑA: lo acumulado en el post (antes de los fragmentos) más la suma de sus fragmentos, sin bajar de cero
 * (un contador heredado descuadrado y un borrado pueden dejar la suma por debajo).
 */
export const totalesDeLaPublicacion = (
  post: Record<string, unknown> | undefined | null,
  fragmentos: readonly (Record<string, unknown> | undefined)[],
): Record<CampoFragmentado, number> => {
  const out = {} as Record<CampoFragmentado, number>;
  for (const campo of CAMPOS_FRAGMENTADOS) {
    const suma = fragmentos.reduce((acc, f) => acc + entero(f?.[campo]), entero(post?.[campo]));
    out[campo] = Math.max(0, suma);
  }
  return out;
};

/* ── Lo mínimo de Firestore que esto necesita (las pruebas le dan una base en memoria) ────────────────── */

export interface RefMinima { id: string; collection(nombre: string): ColeccionMinima }
export interface ColeccionMinima { doc(id: string): RefMinima }
export interface LoteMinimo {
  create(ref: RefMinima, datos: Record<string, unknown>): unknown;
  set(ref: RefMinima, datos: Record<string, unknown>, opciones: { merge: boolean }): unknown;
  commit(): Promise<unknown>;
}
export interface DocMinimo { exists: boolean; data(): Record<string, any> | undefined }
export interface TxMinima {
  get(ref: RefMinima): Promise<DocMinimo>;
  set(ref: RefMinima, datos: Record<string, unknown>, opciones?: { merge: boolean }): unknown;
  delete(ref: RefMinima): unknown;
}
export interface BaseDeContadores {
  collection(nombre: string): ColeccionMinima;
  batch(): LoteMinimo;
  runTransaction<T>(fn: (tx: TxMinima) => Promise<T>): Promise<T>;
}
export interface Herramientas {
  increment: (n: number) => unknown;
  /** Una fecha para `caducaEn` (Timestamp de Firestore en producción). */
  fecha: (ms: number) => unknown;
  ahora?: () => number;
  /** [0, 1): qué fragmento toca. */
  azar?: () => number;
  fragmentos?: number;
}

export const YA_EXISTE = 6;
const codigoDe = (e: unknown): unknown => (e as { code?: unknown })?.code;
export const esYaExiste = (e: unknown): boolean => codigoDe(e) === YA_EXISTE || codigoDe(e) === 'already-exists' || codigoDe(e) === 'ALREADY_EXISTS';

/**
 * ¿Merece la pena reintentar? Solo lo pasajero (no disponible, abortado, plazo, cuota, interno). Un error permanente
 * (un dato imposible, un permiso) se registra y no se reintenta: con `retry: true` se reintentaría siete días.
 */
const PASAJEROS = new Set<unknown>([4, 8, 10, 13, 14, 'deadline-exceeded', 'resource-exhausted', 'aborted', 'internal', 'unavailable']);
export const esPasajero = (e: unknown): boolean => PASAJEROS.has(codigoDe(e));

const fragmentoAlAzar = (h: Herramientas): string => {
  const n = h.fragmentos ?? fragmentosDePublicacion();
  return String(Math.min(n - 1, Math.max(0, Math.floor((h.azar ?? Math.random)() * n))));
};

const actualizacionDe = (delta: Delta, h: Herramientas): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const campo of CAMPOS_FRAGMENTADOS) {
    const n = delta[campo];
    if (typeof n === 'number' && Number.isFinite(n) && n !== 0) out[campo] = h.increment(Math.trunc(n));
  }
  return out;
};

export type ResultadoDelDelta = 'aplicado' | 'repetido' | 'nada';

/**
 * SUMA UN DELTA A UN FRAGMENTO de la publicación, UNA vez por evento: la marca del evento (`create`) y la suma van en el
 * mismo lote atómico. Si el evento ya se aplicó, el lote entero falla con ALREADY_EXISTS y contesta 'repetido'. Lo demás
 * se relanza (quien llama decide si es pasajero).
 */
export async function aplicarDelta(
  db: BaseDeContadores,
  p: { eventoId: unknown; postId: unknown; delta: Delta | null; origen: string },
  h: Herramientas,
): Promise<ResultadoDelDelta> {
  if (typeof p.postId !== 'string' || !FORMA_DE_ID.test(p.postId)) return 'nada';
  if (typeof p.eventoId !== 'string' || p.eventoId.length === 0 || p.eventoId.length > 500 || p.eventoId.includes('/')) return 'nada';
  const actualizacion = p.delta ? actualizacionDe(p.delta, h) : {};
  if (Object.keys(actualizacion).length === 0) return 'nada';
  const ahora = (h.ahora ?? Date.now)();
  const lote = db.batch();
  lote.create(db.collection(COLECCION_DE_EVENTOS).doc(p.eventoId), {
    postId: p.postId,
    origen: p.origen,
    caducaEn: h.fecha(ahora + VIDA_DE_LA_MARCA_MS),
  });
  lote.set(db.collection('posts').doc(p.postId).collection(SUBCOLECCION_DE_CONTADORES).doc(fragmentoAlAzar(h)), actualizacion, { merge: true });
  try {
    await lote.commit();
    return 'aplicado';
  } catch (e) {
    if (esYaExiste(e)) return 'repetido';
    throw e;
  }
}

/* ── Reposts únicos por (cuenta, original) ─────────────────────────────────── */

/** El id del registro de un repost: la cuenta (o, si no se pudo resolver, la cara) y el original. */
export const idDeRepostUnico = (clave: string, originalPostId: string): string => `${clave}_${originalPostId}`;

export type ResultadoDelRepost = 'contado' | 'otraCara' | 'duplicado' | 'yaContado' | 'nada';

/**
 * REGISTRA UN REPOST, en una transacción sobre `repostsUnicos/{cuenta}_{original}` (una cuenta: sin contención):
 *   · el primero de la cuenta: guarda `{caras: {<cara>: <repostId>}}` y suma 1 a un fragmento del original → 'contado';
 *   · otra cara de la misma cuenta: la apunta, sin sumar → 'otraCara';
 *   · la misma cara con OTRO repost: es un duplicado (un bucle, una carrera) → 'duplicado' (quien llama lo retira);
 *   · el mismo repost otra vez (evento repetido): no hace nada → 'yaContado'.
 * La suma va dentro de la transacción: o se registra y se suma, o ninguna de las dos (idempotente sin marca de evento).
 */
export async function registrarRepost(
  db: BaseDeContadores,
  p: { clave: string; cara: string; repostId: string; originalPostId: unknown },
  h: Herramientas,
): Promise<ResultadoDelRepost> {
  if (typeof p.originalPostId !== 'string' || !FORMA_DE_ID.test(p.originalPostId)) return 'nada';
  if (!FORMA_DE_ID.test(p.clave) || !FORMA_DE_ID.test(p.cara) || !FORMA_DE_ID.test(p.repostId)) return 'nada';
  const original = p.originalPostId;
  const ref = db.collection(COLECCION_DE_REPOSTS).doc(idDeRepostUnico(p.clave, original));
  const fragmento = db.collection('posts').doc(original).collection(SUBCOLECCION_DE_CONTADORES).doc(fragmentoAlAzar(h));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const caras: Record<string, string> = snap.exists && snap.data()?.caras && typeof snap.data()?.caras === 'object' ? { ...snap.data()!.caras } : {};
    const yaEsta = caras[p.cara];
    if (yaEsta === p.repostId) return 'yaContado';
    if (typeof yaEsta === 'string') return 'duplicado';
    const primero = Object.keys(caras).length === 0;
    caras[p.cara] = p.repostId;
    tx.set(ref, { originalPostId: original, caras }, { merge: false });
    if (primero) tx.set(fragmento, { reposts: h.increment(1) }, { merge: true });
    return primero ? 'contado' : 'otraCara';
  });
}

export type ResultadoDeRetirarRepost = 'descontado' | 'quedanOtras' | 'noEra' | 'nada';

/**
 * RETIRA UN REPOST borrado. Solo si ese repost es el que el registro tiene para esa cara (un duplicado retirado no
 * descuenta nada). Si era la última cara de la cuenta, el registro se borra y el original pierde 1; si quedan otras caras,
 * el original lo sigue contando una vez. Idempotente: un evento repetido ya no encuentra el repost en el registro.
 */
export async function retirarRepost(
  db: BaseDeContadores,
  p: { clave: string; cara: string; repostId: string; originalPostId: unknown },
  h: Herramientas,
): Promise<ResultadoDeRetirarRepost> {
  if (typeof p.originalPostId !== 'string' || !FORMA_DE_ID.test(p.originalPostId)) return 'nada';
  if (!FORMA_DE_ID.test(p.clave) || !FORMA_DE_ID.test(p.cara) || !FORMA_DE_ID.test(p.repostId)) return 'nada';
  const original = p.originalPostId;
  const ref = db.collection(COLECCION_DE_REPOSTS).doc(idDeRepostUnico(p.clave, original));
  const publicacion = db.collection('posts').doc(original);
  const fragmento = publicacion.collection(SUBCOLECCION_DE_CONTADORES).doc(fragmentoAlAzar(h));
  return db.runTransaction(async (tx) => {
    const [snap, delOriginal] = await Promise.all([tx.get(ref), tx.get(publicacion)]);
    const caras: Record<string, string> = snap.exists && snap.data()?.caras && typeof snap.data()?.caras === 'object' ? { ...snap.data()!.caras } : {};
    if (caras[p.cara] !== p.repostId) return 'noEra';
    delete caras[p.cara];
    if (Object.keys(caras).length > 0) {
      tx.set(ref, { originalPostId: original, caras }, { merge: false });
      return 'quedanOtras';
    }
    tx.delete(ref);
    /* Si el original ya no existe, no se le deja un fragmento huérfano: no queda nada que descontar. */
    if (delOriginal.exists) tx.set(fragmento, { reposts: h.increment(-1) }, { merge: true });
    return 'descontado';
  });
}

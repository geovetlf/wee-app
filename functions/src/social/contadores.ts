/**
 * LOS CONTADORES DE LAS PUBLICACIONES LOS ESCRIBE EL SERVIDOR (auditoría correctiva 2026-11-29, A2 y M5).
 *
 * Antes la app movía `views`, `comments`, `reposts`, `likes`… de cualquier publicación (firestore.rules solo pedía
 * «de uno en uno»): un bucle de `increment(1)` inflaba el ranking y uno de `-1` hundía a un rival, y cada vista era
 * una escritura sobre el MISMO documento del post (contención y `ABORTED` en lo viral). Ahora:
 *
 *   · reacciones (`agreementCount`, `fireCount`…): siguen en la app, pero la regla exige que vayan en la MISMA
 *     escritura que el voto de esa cuenta (`reaccionesCuadranConMiVoto`). No pasan por aquí;
 *   · `comments`: `alCrearComentario` / `alBorrarComentario`, disparadores de `comments`;
 *   · `reposts`: `alCrearPublicacion` / `alBorrarPublicacion`, cuando la publicación es un repost;
 *   · `views`: la app manda LOTES a `postViewBatches` (services/vistasService.ts) y `agregarVistas`, cada 5 min,
 *     cuenta una vista por cuenta y publicación en cada pasada y la suma de UNA vez a `posts.views`;
 *   · `likes` y `shares`: nadie los escribe hoy (el «me gusta» heredado es de solo lectura); solo el servidor podría.
 *
 * Y el Weël (M5): `alCrearPublicacion` mide con el FFmpeg de Weë la duración de todo vídeo que se publica desde el
 * Storage de Weë; si pasa del tope (`MAX_WEEL_SEC`, 30 s, el mismo de la app) lo marca `videoFueraDeTope` (marca del
 * servidor: la app no puede ponerla ni quitarla) y le quita `isWeel`, y la sección Weëls deja de enseñarlo.
 *
 * Sin IA y sin Credits. Los disparadores no reintentan: un `increment` repetido contaría dos veces; perder una
 * cuenta por un fallo raro es preferible a inflarla. La resta no baja de cero (transacción: borrar es raro).
 */
import { onDocumentCreated, onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { sanitizeForLog } from '../engine/sanitize';
import { esDireccionDelStorageDeWee, objetoDelStorageDeWee } from '../engine/http';
import { MAX_WEEL_SEC } from '../creator/templates';
import { mediosDeWee } from '../wite/medios';

/** La forma de un id de documento de Firestore que aceptamos de un dato escrito por la app. */
export const FORMA_DE_ID = /^[A-Za-z0-9_-]{1,128}$/;
/** Medio segundo de margen, como la app: una grabación cortada a los 30 s por la cámara puede medir 30,2. */
export const MARGEN_DE_DURACION_SEC = 0.5;

const NO_EXISTE = 5;
const codigoDe = (e: unknown): unknown => (e as { code?: unknown })?.code;

/* ── Sumar y restar sin bajar de cero ─────────────────────────────────────── */

const sumar = async (postId: unknown, campo: 'comments' | 'reposts', cuanto: 1): Promise<void> => {
  if (typeof postId !== 'string' || !FORMA_DE_ID.test(postId)) return;
  try {
    await getFirestore().collection('posts').doc(postId).update({ [campo]: FieldValue.increment(cuanto) });
  } catch (e) {
    /* La publicación ya no existe: no hay nada que contar. */
    if (codigoDe(e) !== NO_EXISTE && codigoDe(e) !== 'not-found') console.error(`Contadores: no se pudo sumar ${campo}`, sanitizeForLog(e, 200));
  }
};

/** Lo que queda tras restar uno, sin bajar de cero (los contadores heredados pueden venir descuadrados). */
export const restarUno = (actual: unknown): number => Math.max(0, (Number.isFinite(Number(actual)) ? Math.trunc(Number(actual)) : 0) - 1);

const restar = async (postId: unknown, campo: 'comments' | 'reposts'): Promise<void> => {
  if (typeof postId !== 'string' || !FORMA_DE_ID.test(postId)) return;
  const db = getFirestore();
  const ref = db.collection('posts').doc(postId);
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      tx.update(ref, { [campo]: restarUno(snap.get(campo)) });
    });
  } catch (e) {
    console.error(`Contadores: no se pudo restar ${campo}`, sanitizeForLog(e, 200));
  }
};

/* ── Comentarios ──────────────────────────────────────────────────────────── */

export const alCrearComentario = onDocumentCreated({ document: 'comments/{commentId}', region: 'us-central1', retry: false }, async (event) => {
  await sumar(event.data?.get('postId'), 'comments', 1);
});

export const alBorrarComentario = onDocumentDeleted({ document: 'comments/{commentId}', region: 'us-central1', retry: false }, async (event) => {
  await restar(event.data?.get('postId'), 'comments');
});

/* ── Publicaciones: reposts y la duración del vídeo ───────────────────────── */

/**
 * ¿Hay que medir este vídeo? Solo si es del Storage de Weë —el cubo de Weë, en la carpeta de vídeos de
 * publicaciones o en la de una cuenta—: nunca se sale por la red con una dirección que no sea nuestra (SSRF).
 */
export const videoQueMedir = (url: unknown): string | null => {
  if (typeof url !== 'string' || url.length > 2048 || !esDireccionDelStorageDeWee(url)) return null;
  const objeto = objetoDelStorageDeWee(url);
  if (!objeto || objeto === 'fuera_del_cubo') return null;
  return objeto.path.startsWith('videos/posts/') || objeto.path.startsWith('users/') ? url : null;
};

/** La marca que deja el servidor cuando un vídeo pasa del tope; null si cabe o no se pudo medir. */
export const marcaDeDuracion = (duracionSec: number | undefined, maximoSec: number = MAX_WEEL_SEC): { duracionSec: number; maximoSec: number } | null =>
  typeof duracionSec === 'number' && Number.isFinite(duracionSec) && duracionSec > maximoSec + MARGEN_DE_DURACION_SEC
    ? { duracionSec: Math.round(duracionSec * 10) / 10, maximoSec }
    : null;

export const alCrearPublicacion = onDocumentCreated(
  { document: 'posts/{postId}', region: 'us-central1', retry: false, memory: '512MiB', timeoutSeconds: 60 },
  async (event) => {
    const datos = event.data?.data();
    if (!datos) return;
    if (datos.isRepost === true) await sumar(datos.originalPostId, 'reposts', 1);

    const url = videoQueMedir(datos.videoUrl);
    if (!url) return;
    try {
      const sonda = await mediosDeWee().sondear(url);
      const marca = marcaDeDuracion(sonda?.duracionSec);
      if (!marca) return;
      await event.data!.ref.update({ videoFueraDeTope: marca, isWeel: false });
    } catch (e) {
      if (codigoDe(e) !== NO_EXISTE) console.error('Contadores: no se pudo medir el vídeo de una publicación', sanitizeForLog(e, 200));
    }
  },
);

export const alBorrarPublicacion = onDocumentDeleted({ document: 'posts/{postId}', region: 'us-central1', retry: false }, async (event) => {
  if (event.data?.get('isRepost') === true) await restar(event.data.get('originalPostId'), 'reposts');
});

/* ── Vistas por lotes ─────────────────────────────────────────────────────── */

export const COLECCION_DE_LOTES = 'postViewBatches';
/** Cuántos lotes se leen por página, cuántas páginas por pasada y cuántos lotes de una misma cuenta cuentan. */
export const LOTES_POR_PAGINA = 1000;
export const PAGINAS_POR_PASADA = 10;
export const LOTES_POR_CUENTA_Y_PASADA = 20;

export interface LoteDeVistas { uid?: unknown; postIds?: unknown }

/**
 * CONTAR. Una vista por cuenta y publicación en cada pasada (un bucle de lotes con el mismo id no suma), solo ids con
 * forma de id, y como mucho `LOTES_POR_CUENTA_Y_PASADA` lotes de una misma cuenta (lo que pase de ahí no cuenta).
 */
export interface MemoriaDeLaPasada { vistas: Set<string>; lotesDe: Map<string, number> }
export const memoriaNueva = (): MemoriaDeLaPasada => ({ vistas: new Set(), lotesDe: new Map() });

/* `memoria` se comparte entre las páginas de una misma pasada: la cuenta no vuelve a sumar en la página siguiente. */
export const contarVistas = (
  lotes: readonly LoteDeVistas[], maxLotesPorCuenta: number = LOTES_POR_CUENTA_Y_PASADA, memoria: MemoriaDeLaPasada = memoriaNueva(),
): Map<string, number> => {
  const porPost = new Map<string, number>();
  const { vistas, lotesDe } = memoria;
  for (const lote of lotes) {
    if (typeof lote.uid !== 'string' || !lote.uid || !Array.isArray(lote.postIds)) continue;
    const n = (lotesDe.get(lote.uid) ?? 0) + 1;
    lotesDe.set(lote.uid, n);
    if (n > maxLotesPorCuenta) continue;
    for (const id of lote.postIds.slice(0, 50)) {
      if (typeof id !== 'string' || !FORMA_DE_ID.test(id)) continue;
      const clave = `${lote.uid}\u0000${id}`;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      porPost.set(id, (porPost.get(id) ?? 0) + 1);
    }
  }
  return porPost;
};

export interface ResumenDeVistas { lotes: number; publicaciones: number; vistas: number }

export const agregarLotesDeVistas = async (): Promise<ResumenDeVistas> => {
  const db = getFirestore();
  const resumen: ResumenDeVistas = { lotes: 0, publicaciones: 0, vistas: 0 };
  const memoria = memoriaNueva();
  for (let pagina = 0; pagina < PAGINAS_POR_PASADA; pagina++) {
    const snap = await db.collection(COLECCION_DE_LOTES).orderBy('createdAt').limit(LOTES_POR_PAGINA).get();
    if (snap.empty) break;
    const cuentas = contarVistas(snap.docs.map((d) => d.data() as LoteDeVistas), LOTES_POR_CUENTA_Y_PASADA, memoria);
    const escritor = db.bulkWriter();
    /* Una publicación borrada no se reintenta; lo demás, hasta tres veces. */
    escritor.onWriteError((e) => e.code !== NO_EXISTE && e.failedAttempts < 3);
    for (const [postId, n] of cuentas) {
      escritor.update(db.collection('posts').doc(postId), { views: FieldValue.increment(n) }).catch(() => undefined);
      resumen.vistas += n;
    }
    for (const d of snap.docs) escritor.delete(d.ref).catch(() => undefined);
    await escritor.close();
    resumen.lotes += snap.size;
    resumen.publicaciones += cuentas.size;
    if (snap.size < LOTES_POR_PAGINA) break;
  }
  return resumen;
};

export const agregarVistas = onSchedule(
  { schedule: 'every 5 minutes', region: 'us-central1', timeoutSeconds: 300, memory: '256MiB', maxInstances: 1 },
  async () => {
    const r = await agregarLotesDeVistas();
    if (r.lotes > 0) console.log('Vistas agregadas', JSON.stringify(r));
  },
);

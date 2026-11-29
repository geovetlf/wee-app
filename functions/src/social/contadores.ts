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
 *   · `views`: la app manda LOTES a `postViewBatches/{uid}_{ranura}` (services/vistasService.ts) y `agregarVistas`,
 *     cada minuto y por particiones en paralelo, cuenta una vista por cuenta y publicación en cada pasada y la suma
 *     de UNA vez a `posts.views` (capacidad e idempotencia: «Vistas por lotes», más abajo);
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
import { FieldPath, FieldValue, getFirestore } from 'firebase-admin/firestore';
import { sanitizeForLog } from '../engine/sanitize';
import { esDireccionDelStorageDeWee, objetoDelStorageDeWee, storageBucket } from '../engine/http';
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

/**
 * EL VÍDEO QUE SE BORRA CON SU PUBLICACIÓN (ronda 1 de la auditoría correctiva, L3). `videos/posts/<cara>/…` es
 * público, y antes se quedaba en el Storage después de borrar la publicación: quien guardó la dirección lo seguía
 * viendo. Solo se borra lo que es inequívocamente DE ESA publicación:
 *   · un objeto del cubo de Weë (nunca se sale a otro sitio), en `videos/posts/<autor de la publicación>/`, sin trucos;
 *   · y que ninguna otra publicación use la misma dirección (la app sube un archivo por publicación, pero una
 *     persona podría reutilizarla: entonces se queda).
 * El material de la cuenta (`users/<cuenta>/…`, lo creado con Weë AI) NO se toca: es de «Mis creaciones», no del post.
 * Devuelve la ruta que hay que borrar, o null.
 */
export const videoQueBorrar = (url: unknown, autor: unknown): string | null => {
  if (typeof autor !== 'string' || !FORMA_DE_ID.test(autor)) return null;
  if (typeof url !== 'string' || url.length > 2048 || !esDireccionDelStorageDeWee(url)) return null;
  const objeto = objetoDelStorageDeWee(url);
  if (!objeto || objeto === 'fuera_del_cubo') return null;
  const partes = objeto.path.split('/');
  if (partes.length !== 4 || partes[0] !== 'videos' || partes[1] !== 'posts' || partes[2] !== autor) return null;
  return /^[A-Za-z0-9._-]{1,200}$/.test(partes[3]) && !partes[3].startsWith('.') ? objeto.path : null;
};

export const alBorrarPublicacion = onDocumentDeleted({ document: 'posts/{postId}', region: 'us-central1', retry: false }, async (event) => {
  const datos = event.data?.data();
  if (!datos) return;
  if (datos.isRepost === true) await restar(datos.originalPostId, 'reposts');

  const ruta = videoQueBorrar(datos.videoUrl, datos.userId);
  if (!ruta) return;
  try {
    const otra = await getFirestore().collection('posts').where('videoUrl', '==', datos.videoUrl).limit(1).get();
    if (!otra.empty) return;
    /* Borrar es idempotente: si el disparador llega dos veces, el segundo no encuentra nada y no pasa nada. */
    await storageBucket().file(ruta).delete({ ignoreNotFound: true });
  } catch (e) {
    console.error('Contadores: no se pudo borrar el vídeo de una publicación borrada', sanitizeForLog(e, 200));
  }
});

/* ── Vistas por lotes ─────────────────────────────────────────────────────── */

/*
 * CÓMO SE CUENTAN LAS VISTAS (ronda 2 de la auditoría correctiva, M-1).
 *
 * El lote. La app manda `postViewBatches/{uid}_{ranura}` con `ranura` de 0 a 9 (services/vistasService.ts). La regla
 * solo deja CREAR esos diez ids, y nunca reescribirlos: una cuenta tiene como mucho DIEZ lotes en la cola, se ponga
 * como se ponga. Antes cada lote era un id al azar y una sola cuenta podía escribir decenas de miles por pasada y
 * llenarla antes de que entraran las vistas de los demás. Con esto la cola está acotada por diseño: ≤ 10 × cuentas
 * activas, sin TTL que mantener.
 *
 * Las particiones. El id empieza por el uid, que Firebase reparte al azar en [0-9A-Za-z]; esos 62 caracteres se
 * cortan en `PARTICIONES` rangos de id y cada pasada los recorre EN PARALELO, por páginas, ordenados por id (el índice
 * de `__name__`, que siempre existe). Ya no se ordena por `createdAt`: ese índice monótono era un punto caliente
 * (~500 escrituras/s para TODA la colección) y `firestore.indexes.json` lo exime, junto con `uid` y `postIds` (50
 * entradas de índice por lote que nadie consultaba). Los diez lotes de una cuenta salen seguidos (mismo prefijo), así
 * que la memoria de la pasada se puede podar a la última cuenta de cada página sin perder el «una vista por cuenta y
 * publicación».
 *
 * Idempotencia (Functions es at-least-once: una pasada se puede repetir, cruzar con otra o morir a medias):
 *   1. cada lote se BORRA con la precondición `lastUpdateTime` de cuando se leyó. Solo la pasada cuyo borrado lo
 *      quitó de verdad lo cuenta; otra pasada que lo leyó a la vez recibe FAILED_PRECONDITION/NOT_FOUND y no suma;
 *   2. se SUMA solo lo borrado, después de borrar (antes iban juntos en un BulkWriter y una pasada a medias sumaba otra
 *      vez en la siguiente);
 *   3. las sumas se juntan por publicación y salen cada `CADA_CUANTO_SE_SUMA_MS`: una publicación viral recibe como
 *      mucho una escritura cada pocos segundos, no una por página y partición.
 * Lo peor que puede pasar es PERDER las vistas de unos segundos (si la función muere entre borrar y sumar), nunca
 * contarlas dos veces: es lo que este archivo ya prefería.
 *
 * Capacidad (órdenes de magnitud; HIPÓTESIS hasta medir en producción con `Vistas agregadas`):
 *   · antes: 10 páginas × 1 000 lotes cada 5 min ≈ 33 lotes/s → saturaba con ~670 personas activas (1 lote/20 s);
 *   · ahora: 16 particiones en paralelo, páginas de 500, borrado y suma por BulkWriter con hasta 500 ops/s por
 *     partición, durante `PRESUPUESTO_MS` de cada minuto ≈ 16 × ~400 lotes/s × 50/60 ≈ 5 000 lotes/s sostenidos. La
 *     app manda como mucho un lote cada 20 s por persona activa (y nada si no ha visto nada nuevo), así que da para
 *     del orden de 100 000 personas mirando el muro a la vez, unas 150 veces lo de antes. Lo que limita es el
 *     escritor del borrado: más particiones o más instancias suben la cifra sin cambiar el modelo;
 *   · coste: 1 lectura + 1 borrado por lote, más una escritura por publicación cada `CADA_CUANTO_SE_SUMA_MS`;
 *   · a 10 M de personas a la vez (~500 000 lotes/s) Firestore no es el sitio de las vistas: el paso siguiente es
 *     mandarlas a Pub/Sub o Analytics/BigQuery y escribir aquí solo el agregado. No se adelanta.
 */
export const COLECCION_DE_LOTES = 'postViewBatches';
/** Cuántos lotes se leen por página y cuántos lotes de una misma cuenta cuentan en una pasada. */
export const LOTES_POR_PAGINA = 500;
export const LOTES_POR_CUENTA_Y_PASADA = 20;
/** Las ranuras de lote que tiene cada cuenta (la regla de `postViewBatches` deja crear exactamente estas). */
export const RANURAS_POR_CUENTA = 10;
/** En cuántos rangos de id se parte la cola, y cuánto dura como mucho una pasada (la función corre cada minuto). */
export const PARTICIONES = 16;
export const PRESUPUESTO_MS = 50_000;
export const CADA_CUANTO_SE_SUMA_MS = 5_000;
/** Tope de cada escritor por partición: lo bastante para vaciar una página por segundo sin calentar Firestore. */
export const OPS_POR_SEGUNDO_Y_PARTICION = 500;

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

/**
 * PODAR LA MEMORIA a una sola cuenta. Como los lotes salen ordenados por id y el id empieza por el uid, una cuenta que
 * ya quedó atrás no vuelve a aparecer en esta partición: se olvida, y la memoria no crece con la pasada.
 */
export const podarMemoria = (memoria: MemoriaDeLaPasada, uid: string | null): MemoriaDeLaPasada => {
  const nueva = memoriaNueva();
  if (!uid) return nueva;
  const prefijo = `${uid}\u0000`;
  for (const clave of memoria.vistas) if (clave.startsWith(prefijo)) nueva.vistas.add(clave);
  const lotes = memoria.lotesDe.get(uid);
  if (lotes !== undefined) nueva.lotesDe.set(uid, lotes);
  return nueva;
};

/** Los caracteres con los que empieza un uid de Firebase, en el orden en que Firestore compara los ids. */
const ALFABETO_DE_IDS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/**
 * LOS RANGOS DE ID de cada partición: `[desde, hasta)`. El primero no tiene suelo y el último no tiene techo, así que
 * entre todos cubren CUALQUIER id (también los lotes heredados con id al azar o algo que no empiece por [0-9A-Za-z]).
 */
export const rangosDeParticion = (n: number = PARTICIONES): { desde: string | null; hasta: string | null }[] => {
  const partes = Math.max(1, Math.min(n, ALFABETO_DE_IDS.length));
  const cortes: string[] = [];
  for (let i = 1; i < partes; i++) cortes.push(ALFABETO_DE_IDS[Math.floor((i * ALFABETO_DE_IDS.length) / partes)]);
  return Array.from({ length: partes }, (_, i) => ({ desde: i === 0 ? null : cortes[i - 1], hasta: i === partes - 1 ? null : cortes[i] }));
};

export interface ResumenDeVistas { lotes: number; publicaciones: number; vistas: number; noBorrados: number; particiones: number }

/**
 * El borrado no se reintenta si la precondición falla: quiere decir que otra pasada ya lo contó (o que el lote cambió,
 * y entonces lo cuenta la siguiente). `noBorrados` en el resumen son esos: no se suman aquí, y no se pierden.
 */
const PRECONDICION_FALLIDA = 9;

const PERMITIR_REINTENTO = (e: { code: unknown; failedAttempts: number }) =>
  e.code !== NO_EXISTE && e.code !== PRECONDICION_FALLIDA && e.failedAttempts < 3;

export const agregarLotesDeVistas = async (presupuestoMs: number = PRESUPUESTO_MS): Promise<ResumenDeVistas> => {
  const db = getFirestore();
  const lotes = db.collection(COLECCION_DE_LOTES);
  const fin = Date.now() + presupuestoMs;
  const resumen: ResumenDeVistas = { lotes: 0, publicaciones: 0, vistas: 0, noBorrados: 0, particiones: 0 };
  const tocadas = new Set<string>();
  let pendiente = new Map<string, number>();

  /* SUMAR lo ya borrado, juntado por publicación. Una publicación borrada no se reintenta; lo demás, hasta tres veces. */
  const sumarPendiente = async (): Promise<void> => {
    if (pendiente.size === 0) return;
    const ahora = pendiente;
    pendiente = new Map();
    const escritor = db.bulkWriter({ throttling: { initialOpsPerSecond: OPS_POR_SEGUNDO_Y_PARTICION, maxOpsPerSecond: OPS_POR_SEGUNDO_Y_PARTICION * 4 } });
    escritor.onWriteError((e) => e.code !== NO_EXISTE && e.failedAttempts < 3);
    for (const [postId, n] of ahora) {
      escritor.update(db.collection('posts').doc(postId), { views: FieldValue.increment(n) }).catch(() => undefined);
    }
    await escritor.close();
  };

  const particion = async (desde: string | null, hasta: string | null): Promise<void> => {
    let memoria = memoriaNueva();
    let cursor: string | null = null;
    while (Date.now() < fin) {
      let q = lotes.orderBy(FieldPath.documentId());
      if (desde !== null) q = q.where(FieldPath.documentId(), '>=', desde);
      if (hasta !== null) q = q.where(FieldPath.documentId(), '<', hasta);
      if (cursor !== null) q = q.startAfter(cursor);
      const snap = await q.limit(LOTES_POR_PAGINA).get();
      if (snap.empty) return;
      cursor = snap.docs[snap.docs.length - 1].id;

      /* 1) BORRAR con la precondición de cuando se leyó: solo cuenta quien lo quitó de verdad. */
      const borrador = db.bulkWriter({ throttling: { initialOpsPerSecond: OPS_POR_SEGUNDO_Y_PARTICION, maxOpsPerSecond: OPS_POR_SEGUNDO_Y_PARTICION } });
      borrador.onWriteError(PERMITIR_REINTENTO);
      const borrados = new Set<string>();
      for (const d of snap.docs) {
        borrador.delete(d.ref, { lastUpdateTime: d.updateTime })
          .then(() => { borrados.add(d.id); })
          .catch(() => { resumen.noBorrados++; });
      }
      await borrador.close();

      /* 2) CONTAR solo lo borrado, en el orden de la página (las ranuras de una cuenta salen seguidas). */
      const cuentas = contarVistas(
        snap.docs.filter((d) => borrados.has(d.id)).map((d) => d.data() as LoteDeVistas), LOTES_POR_CUENTA_Y_PASADA, memoria,
      );
      for (const [postId, n] of cuentas) {
        pendiente.set(postId, (pendiente.get(postId) ?? 0) + n);
        tocadas.add(postId);
        resumen.vistas += n;
      }
      resumen.lotes += borrados.size;
      const ultimo = snap.docs[snap.docs.length - 1].data() as LoteDeVistas;
      memoria = podarMemoria(memoria, typeof ultimo.uid === 'string' ? ultimo.uid : null);
      if (snap.size < LOTES_POR_PAGINA) return;
    }
  };

  /* 3) Las particiones en paralelo; las sumas salen cada pocos segundos mientras tanto y una última vez al final. */
  let corriendo = true;
  let despertar: () => void = () => undefined;
  const sumador = (async () => {
    while (corriendo) {
      await new Promise<void>((r) => { const t = setTimeout(r, CADA_CUANTO_SE_SUMA_MS); despertar = () => { clearTimeout(t); r(); }; });
      await sumarPendiente();
    }
  })();
  const rangos = rangosDeParticion();
  resumen.particiones = rangos.length;
  try {
    await Promise.all(rangos.map((r) => particion(r.desde, r.hasta).catch((e) => {
      console.error('Vistas: una partición no terminó', sanitizeForLog(e, 200));
    })));
  } finally {
    corriendo = false;
    despertar();
    await sumador;
    await sumarPendiente();
  }
  resumen.publicaciones = tocadas.size;
  return resumen;
};

export const agregarVistas = onSchedule(
  { schedule: 'every 1 minutes', region: 'us-central1', timeoutSeconds: 120, memory: '512MiB', maxInstances: 1 },
  async () => {
    const r = await agregarLotesDeVistas();
    if (r.lotes > 0 || r.noBorrados > 0) console.log('Vistas agregadas', JSON.stringify(r));
  },
);

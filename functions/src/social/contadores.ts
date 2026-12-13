/**
 * LOS CONTADORES DE LAS PUBLICACIONES LOS ESCRIBE EL SERVIDOR (auditoría correctiva 2026-11-29, A2 y M5; ronda 2, A-5,
 * M-1, M-5, B-2 y B-3).
 *
 * Antes la app movía `views`, `comments`, `reposts`, `likes`… de cualquier publicación, y cada interacción era una
 * escritura sobre el MISMO documento del post (contención y `ABORTED` en lo viral). Ahora el documento del post ya no
 * recibe una escritura por cada interacción:
 *
 *   · reacciones (`agreementCount`, `fireCount`…): la app escribe SOLO el voto (`votes/{cuenta}_{post}`); `alEscribirVoto`
 *     suma la diferencia a un fragmento de `posts/{id}/contadores/{0..N-1}` (social/fragmentos.ts);
 *   · `comments`: `alCrearComentario` / `alBorrarComentario`, al mismo sitio;
 *   · `reposts`: `alCrearPublicacion` / `alBorrarPublicacion`, únicos por (cuenta, original) (`repostsUnicos`);
 *   · `views`: la app manda LOTES a `postViewBatches/{uid}_{ranura}` (services/vistasService.ts) y `agregarVistas`,
 *     cada minuto y por particiones en paralelo, cuenta una vista por cuenta y publicación en cada pasada y la suma
 *     de UNA vez a `posts.views` (capacidad e idempotencia: «Vistas por lotes», más abajo);
 *   · `likes` y `shares`: nadie los escribe hoy (el «me gusta» heredado es de solo lectura); solo el servidor podría.
 *
 * Lo que se enseña es lo que el post ya tenía más la suma de sus fragmentos (`totalesDeLaPublicacion`; en la app,
 * utils/contadoresFragmentados.ts): no hay migración, lo acumulado antes se queda donde está.
 *
 * IDEMPOTENCIA (B-2). Los disparadores de contadores son «al menos una vez» y ahora REINTENTAN (`retry: true`): cada
 * suma lleva la marca de su evento (`contadoresAplicados/{event.id}`) en el mismo lote atómico, así que un duplicado o
 * un reintento no cuenta dos veces, y un fallo pasajero ya no pierde la cuenta. Solo se relanza lo pasajero
 * (`esPasajero`); un error permanente se registra y no se reintenta.
 *
 * INSTANCIAS (B-2 y B-3). Los disparadores sociales tienen su propio techo y atienden muchas peticiones por instancia
 * (`OPCIONES_DE_CONTADOR`): ya no comparten el techo global de 20 de una en una. El Weël (M5) lo mide con FFmpeg una
 * función APARTE, `medirVideoPublicado` (512 MiB, techo propio, una petición por instancia): una ráfaga de Weëls ya no
 * retrasa los comentarios ni los votos. Si pasa del tope (`MAX_WEEL_SEC`, 30 s, el mismo de la app) lo marca
 * `videoFueraDeTope` (marca del servidor: la app no puede ponerla ni quitarla), le quita `isWeel`, y la sección Weëls
 * deja de enseñarlo.
 *
 * Sin IA y sin Credits.
 */
import { onDocumentCreated, onDocumentDeleted, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { FieldPath, FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { sanitizeForLog } from '../engine/sanitize';
import { esDireccionDelStorageDeWee, objetoDelStorageDeWee, storageBucket } from '../engine/http';
import { MAX_WEEL_SEC } from '../creator/templates';
import { mediosDeWee } from '../wite/medios';
import { cuentaDeIdentidadLeida } from '../identity/compatibilidad';
import {
  aplicarDelta, BaseDeContadores, deltaDeVoto, esPasajero, FORMA_DE_ID, Herramientas, registrarRepost, retirarRepost,
  SUBCOLECCION_DE_CONTADORES,
} from './fragmentos';

export { FORMA_DE_ID } from './fragmentos';
/** Medio segundo de margen, como la app: una grabación cortada a los 30 s por la cámara puede medir 30,2. */
export const MARGEN_DE_DURACION_SEC = 0.5;

const NO_EXISTE = 5;
const codigoDe = (e: unknown): unknown => (e as { code?: unknown })?.code;

/**
 * LAS OPCIONES DE LOS DISPARADORES DE CONTADORES (B-2): reintentan (son idempotentes por `event.id`), una vCPU que
 * atiende hasta 40 eventos a la vez (son escrituras cortas que esperan a Firestore) y un techo propio de 50 instancias
 * ≈ 2 000 eventos en vuelo, en vez de 20 de uno en uno compartidos con todo Weë.
 */
export const OPCIONES_DE_CONTADOR = {
  region: 'us-central1',
  retry: true,
  memory: '256MiB',
  cpu: 1,
  concurrency: 40,
  maxInstances: 50,
  timeoutSeconds: 60,
} as const;

const herramientas = (): Herramientas => ({ increment: (n) => FieldValue.increment(n), fecha: (ms) => Timestamp.fromMillis(ms) });
const base = (): BaseDeContadores => getFirestore() as unknown as BaseDeContadores;

/** Relanza lo pasajero (el disparador reintenta) y registra lo demás (reintentarlo siete días no lo arreglaría). */
const siPasajeroRelanzar = (que: string, e: unknown): void => {
  if (esPasajero(e)) throw e;
  console.error(`Contadores: ${que}`, sanitizeForLog(e, 200));
};

/* ── Votos (reacciones) ───────────────────────────────────────────────────── */

/**
 * EL VOTO MUEVE SU CONTADOR, en el servidor (A-5). Crear, cambiar o quitar un voto de `votes/{id}` suma la diferencia
 * (`deltaDeVoto`) a un fragmento de la publicación. Quitar un voto de una publicación que ya no existe es limpieza: no
 * deja fragmentos huérfanos. Los votos heredados `hidi_<uid>_<post>` siguen moviendo su contador al cambiarlos o quitarlos.
 */
export const alEscribirVoto = onDocumentWritten({ document: 'votes/{voteId}', ...OPCIONES_DE_CONTADOR }, async (event) => {
  const antes = event.data?.before?.exists ? event.data.before.data() : undefined;
  const despues = event.data?.after?.exists ? event.data.after.data() : undefined;
  const postId = (despues ?? antes)?.postId;
  /* El voto no cambia de publicación (la regla lo impide); si llegara a cambiar, no se cuenta nada. */
  if (antes && despues && antes.postId !== despues.postId) return;
  const delta = deltaDeVoto(antes?.type, despues?.type);
  if (!delta || typeof postId !== 'string' || !FORMA_DE_ID.test(postId)) return;
  try {
    if (!despues && !(await getFirestore().collection('posts').doc(postId).get()).exists) return;
    await aplicarDelta(base(), { eventoId: event.id, postId, delta, origen: 'voto' }, herramientas());
  } catch (e) {
    siPasajeroRelanzar('no se pudo aplicar un voto', e);
  }
});

/* ── Comentarios ──────────────────────────────────────────────────────────── */

const contarComentario = async (eventoId: string, postId: unknown, n: 1 | -1): Promise<void> => {
  try {
    await aplicarDelta(base(), { eventoId, postId, delta: { comments: n }, origen: n > 0 ? 'comentario' : 'comentario-borrado' }, herramientas());
  } catch (e) {
    siPasajeroRelanzar('no se pudo contar un comentario', e);
  }
};

export const alCrearComentario = onDocumentCreated({ document: 'comments/{commentId}', ...OPCIONES_DE_CONTADOR }, async (event) => {
  await contarComentario(event.id, event.data?.get('postId'), 1);
});

export const alBorrarComentario = onDocumentDeleted({ document: 'comments/{commentId}', ...OPCIONES_DE_CONTADOR }, async (event) => {
  await contarComentario(event.id, event.data?.get('postId'), -1);
});

/* ── Publicaciones: reposts únicos ────────────────────────────────────────── */

/**
 * De qué cuenta es la cara que repostea (M-5). Se LEE (`cuentaDeIdentidadLeida`), nunca se deduce del prefijo; si no se
 * puede resolver (un Perfil Real antiguo con id automático), la clave es la propia cara: el repost sigue siendo único
 * por cara. La cuenta solo vive en `repostsUnicos`, que nadie lee desde la app.
 */
const claveDelRepost = async (cara: string): Promise<string> => {
  try {
    const cuenta = await cuentaDeIdentidadLeida(getFirestore() as never, cara);
    return typeof cuenta === 'string' && FORMA_DE_ID.test(cuenta) ? cuenta : cara;
  } catch {
    return cara;
  }
};

/** Retira el repost duplicado (solo esa publicación: ni activos ni el original). */
const retirarPublicacionDuplicada = async (ref: FirebaseFirestore.DocumentReference): Promise<void> => {
  await getFirestore().batch().delete(ref, { exists: true }).commit();
};

export const alCrearPublicacion = onDocumentCreated({ document: 'posts/{postId}', ...OPCIONES_DE_CONTADOR }, async (event) => {
  const datos = event.data?.data();
  if (!datos || datos.isRepost !== true || typeof datos.userId !== 'string' || !FORMA_DE_ID.test(datos.userId)) return;
  try {
    const r = await registrarRepost(base(), {
      clave: await claveDelRepost(datos.userId), cara: datos.userId, repostId: event.params.postId, originalPostId: datos.originalPostId,
    }, herramientas());
    /* Un segundo repost del mismo original desde la MISMA cara: se retira (no suma y no llena el muro). */
    if (r === 'duplicado') await retirarPublicacionDuplicada(event.data!.ref);
  } catch (e) {
    siPasajeroRelanzar('no se pudo registrar un repost', e);
  }
});

/* ── Publicaciones: la duración del vídeo (B-3: función aparte) ───────────── */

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

/**
 * MEDIR EL VÍDEO PUBLICADO, aparte de los contadores (B-3). FFmpeg necesita memoria y una CPU por vídeo: aquí tiene su
 * propio techo (10 instancias, una petición cada una) y no reintenta (medir dos veces no cuenta nada, pero un vídeo que
 * no se deja medir no se arregla reintentando). Una publicación sin vídeo sale enseguida.
 */
export const medirVideoPublicado = onDocumentCreated(
  { document: 'posts/{postId}', region: 'us-central1', retry: false, memory: '512MiB', timeoutSeconds: 60, maxInstances: 10, concurrency: 1 },
  async (event) => {
    const url = videoQueMedir(event.data?.get('videoUrl'));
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

/** Los fragmentos de una publicación borrada (son pocos: como mucho `POST_COUNTER_SHARDS`). Borrar es idempotente. */
const borrarFragmentos = async (postId: string): Promise<void> => {
  const db = getFirestore();
  const snap = await db.collection('posts').doc(postId).collection(SUBCOLECCION_DE_CONTADORES).limit(200).get();
  if (snap.empty) return;
  const lote = db.batch();
  for (const d of snap.docs) lote.delete(d.ref);
  await lote.commit();
};

export const alBorrarPublicacion = onDocumentDeleted({ document: 'posts/{postId}', ...OPCIONES_DE_CONTADOR }, async (event) => {
  const datos = event.data?.data();
  if (!datos) return;
  if (datos.isRepost === true && typeof datos.userId === 'string' && FORMA_DE_ID.test(datos.userId)) {
    try {
      await retirarRepost(base(), {
        clave: await claveDelRepost(datos.userId), cara: datos.userId, repostId: event.params.postId, originalPostId: datos.originalPostId,
      }, herramientas());
    } catch (e) {
      siPasajeroRelanzar('no se pudo retirar un repost', e);
    }
  }
  try {
    await borrarFragmentos(event.params.postId);
  } catch (e) {
    siPasajeroRelanzar('no se pudieron borrar los fragmentos de una publicación borrada', e);
  }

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
 *   · ronda 1: 10 páginas × 1 000 lotes cada 5 min ≈ 33 lotes/s → saturaba con ~670 personas activas (1 lote/20 s);
 *   · ronda 2, primer arreglo: 16 particiones, lotes de ≤50 ids cada 20 s ≈ 5 000 lotes/s ≈ 100 000 personas;
 *   · AHORA (M-1, cierre): lotes MÁS GRANDES y MENOS frecuentes por persona —hasta `MAX_IDS_POR_LOTE` (100) ids, uno cada
 *     60 s como mucho (services/vistasService.ts), o antes si se llena— y el doble de particiones (`PARTICIONES`, 32) en
 *     una instancia de 1 vCPU y 1 GiB. Cada partición borra con su propio escritor (≤ `OPS_POR_SEGUNDO_Y_PARTICION`),
 *     así que el techo teórico es 32 × 500 = 16 000 lotes/s; lo realista para UNA instancia (CPU y red) está entre
 *     5 000 y 10 000 lotes/s durante `PRESUPUESTO_MS` de cada minuto. Con un lote por persona y minuto, del orden de
 *     300 000 a 600 000 personas mirando el muro a la vez, y unas 6 veces menos documentos por vista que antes;
 *   · coste: 1 lectura + 1 borrado por lote (ahora de hasta 100 vistas), más una escritura por publicación cada
 *     `CADA_CUANTO_SE_SUMA_MS`;
 *   · CUÁNDO CAMBIAR DE MODELO. La pasada avisa cuando no le llega el minuto: `saturadas` en el resumen (particiones
 *     que acabaron por presupuesto y no por vaciarse) y el aviso «Vistas: cola saturada». Si sale en pasadas seguidas,
 *     la cola crece más deprisa de lo que se vacía y el siguiente escalón NO es otra vuelta de tuerca aquí: es sacar las
 *     vistas de Firestore —la app las manda a un endpoint que publica en Pub/Sub (o a Analytics con exportación a
 *     BigQuery), una agregación en streaming las cuenta por publicación y ventana, y aquí solo se escribe el agregado—.
 *     A 10 M de personas a la vez (~170 000 lotes/s aun con lotes de minuto) Firestore no es el sitio de las vistas.
 *     No se adelanta: exige infraestructura nueva (tema, permisos de publicación, la tubería) y decisión del dueño.
 */
export const COLECCION_DE_LOTES = 'postViewBatches';
/** Cuántos lotes se leen por página y cuántos lotes de una misma cuenta cuentan en una pasada. */
export const LOTES_POR_PAGINA = 500;
/** Cuántos ids lleva como mucho un lote (lo mismo que deja la regla de `postViewBatches` y que manda la app). */
export const MAX_IDS_POR_LOTE = 100;
export const LOTES_POR_CUENTA_Y_PASADA = 20;
/** Las ranuras de lote que tiene cada cuenta (la regla de `postViewBatches` deja crear exactamente estas). */
export const RANURAS_POR_CUENTA = 10;
/** En cuántos rangos de id se parte la cola, y cuánto dura como mucho una pasada (la función corre cada minuto). */
export const PARTICIONES = 32;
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
    for (const id of lote.postIds.slice(0, MAX_IDS_POR_LOTE)) {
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

/** `saturadas`: particiones que acabaron por presupuesto y no por vaciarse (la cola crece más deprisa de lo que se vacía). */
export interface ResumenDeVistas { lotes: number; publicaciones: number; vistas: number; noBorrados: number; particiones: number; saturadas: number }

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
  const resumen: ResumenDeVistas = { lotes: 0, publicaciones: 0, vistas: 0, noBorrados: 0, particiones: 0, saturadas: 0 };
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
    /* Se acabó el minuto con la partición aún llena: la cola va por delante. */
    resumen.saturadas++;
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
  { schedule: 'every 1 minutes', region: 'us-central1', timeoutSeconds: 120, memory: '1GiB', cpu: 1, maxInstances: 1 },
  async () => {
    const r = await agregarLotesDeVistas();
    if (r.lotes > 0 || r.noBorrados > 0) console.log('Vistas agregadas', JSON.stringify(r));
    if (r.saturadas > 0) console.warn('Vistas: cola saturada', JSON.stringify({ saturadas: r.saturadas, particiones: r.particiones, lotes: r.lotes }));
  },
);

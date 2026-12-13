/*
 * LOS CONTADORES Y EL VÍDEO DE UNA PUBLICACIÓN, EJECUTADOS CONTRA LAS REGLAS (auditoría correctiva 2026-11-29, A2 y M5).
 *
 *   A · (Ronda 2, A-5.) La app escribe SOLO el voto y nunca un contador del post: el servidor suma el voto a los
 *       fragmentos `posts/{id}/contadores`, públicos y que nadie escribe desde la app. Un voto por cuenta, y no se abre
 *       uno nuevo si ya está el heredado de la cara Weë (B-1). En los comentarios sigue el cuadre voto + contador.
 *   B · `views`, `likes`, `comments`, `shares` y `reposts` ya no los escribe la app (son del servidor); nacen a cero; el
 *       autor no los toca. Las vistas van por lotes a `postViewBatches`.
 *   C · El vídeo de una publicación (Weël incluido) es del Storage de Weë; `isWeel` solo con vídeo; `videoFueraDeTope`
 *       es marca del servidor.
 *
 * Necesita el emulador y Java 21, y SOLO corre contra un proyecto demo-*:
 *
 *   firebase emulators:exec --only firestore --project demo-wee "node functions/test/contadores-rules.emulator.mjs firestore.rules"
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { proyectoDeEmulador } from './_emulador.mjs';

const PROY = proyectoDeEmulador();
const host = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const base = `http://${host}/v1/projects/${PROY}/databases/(default)/documents`;
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const cargarReglas = async (contenido) => {
  const res = await fetch(`http://${host}/emulator/v1/projects/${PROY}:securityRules`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: contenido }] } }),
  });
  return res.status;
};

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sesion = (uid) => {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({
    iss: `https://securetoken.google.com/${PROY}`, aud: PROY, auth_time: now,
    user_id: uid, sub: uid, iat: now, exp: now + 3600,
    firebase: { identities: {}, sign_in_provider: 'custom' },
  }) + '.';
};
const v = (x) => {
  if (x === null || x === undefined) return { nullValue: null };
  if (x instanceof Date) return { timestampValue: x.toISOString() };
  if (typeof x === 'string') return { stringValue: x };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (Number.isInteger(x)) return { integerValue: String(x) };
  if (typeof x === 'number') return { doubleValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(v) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, y]) => [k, v(y)])) } };
};
const doc = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, x]) => [k, v(x)])) });
const autorizacion = (uid) => ({ Authorization: `Bearer ${uid ? sesion(uid) : 'owner'}`, 'Content-Type': 'application/json' });

const pedir = async (metodo, ruta, uid, body) => (await fetch(base + ruta, { method: metodo, headers: autorizacion(uid), ...(body ? { body: JSON.stringify(body) } : {}) })).status;
const sembrar = (ruta, datos) => pedir('PATCH', ruta, null, doc(datos));
const leerDoc = async (ruta) => {
  const r = await fetch(base + ruta, { headers: autorizacion(null) });
  if (r.status !== 200) return null;
  const j = await r.json();
  return Object.fromEntries(Object.entries(j.fields || {}).map(([k, x]) => [k, x.integerValue !== undefined ? Number(x.integerValue) : x.stringValue ?? x.booleanValue ?? x]));
};

/* UN LOTE, como `writeBatch` del cliente: todas las escrituras pasan juntas o ninguna. */
const nombre = (ruta) => `projects/${PROY}/databases/(default)/documents${ruta}`;
const lote = async (uid, escrituras) => (await fetch(`${base}:commit`, { method: 'POST', headers: autorizacion(uid), body: JSON.stringify({ writes: escrituras }) })).status;
const crearEn = (ruta, datos) => ({ update: { name: nombre(ruta), ...doc(datos) }, currentDocument: { exists: false } });
const cambiarEn = (ruta, datos) => ({ update: { name: nombre(ruta), ...doc(datos) }, updateMask: { fieldPaths: Object.keys(datos) }, currentDocument: { exists: true } });
const sumarEn = (ruta, cambios) => ({
  update: { name: nombre(ruta), fields: {} }, updateMask: { fieldPaths: [] },
  updateTransforms: Object.entries(cambios).map(([fieldPath, n]) => ({ fieldPath, increment: { integerValue: String(n) } })),
  currentDocument: { exists: true },
});
const borrarEn = (ruta) => ({ delete: nombre(ruta) });
/* Sin cabecera de autorización: `request.auth` es null (con 'owner' el emulador saltaría las reglas). */
const sinSesion = async (escrituras) => (await fetch(`${base}:commit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: escrituras }) })).status;
/* Una sola escritura suelta (un `updateDoc`/`setDoc` del cliente). */
const suelta = (uid, escritura) => lote(uid, [escritura]);

let failures = 0;
let n = 1;
const espera = async (texto, esperado, promesa) => {
  const status = await promesa;
  const ok = (status < 400) === (esperado === 'PERMITE');
  console.log(`${ok ? '✔' : '✘'} ${n++}) ${texto}${ok ? '' : ` — ${esperado} · HTTP ${status}`}`);
  if (!ok) failures++;
};
const check = (texto, cond, extra = '') => {
  console.log(`${cond ? '✔' : '✘'} ${n++}) ${texto}${cond || !extra ? '' : ` — ${extra}`}`);
  if (!cond) failures++;
};

const A = 'anaAAAAAAAAAAAAAAAAAAAAAAAA1';
const B = 'betoBBBBBBBBBBBBBBBBBBBBBBB2';
const WA = `hidi_${A}`;
const ahora = new Date();
const voto = (userId, postId, type) => ({ userId, postId, type, createdAt: ahora });

const estado = await cargarReglas(fs.readFileSync(process.argv[2] || path.join(RAIZ, 'firestore.rules'), 'utf8'));
if (estado !== 200) { console.error('✘ las reglas no compilaron:', estado); process.exit(1); }
console.log('reglas cargadas en el emulador\n');

const POST = (extra = {}) => ({ userId: B, content: 'hola', isPrivate: false, views: 0, likes: 0, comments: 0, shares: 0, reposts: 0, agreementCount: 0, disagreementCount: 0, fireCount: 0, laughCount: 0, createdAt: ahora, ...extra });
await sembrar('/posts/p1', POST());
await sembrar('/posts/p2', POST());

// ═══════════════════════════════════════════════════════════════════════════
console.log('── A · El voto es lo único que escribe la app; el contador lo mueve el servidor (ronda 2, A-5) ──');
// ═══════════════════════════════════════════════════════════════════════════
await espera('EL AGUJERO: sin voto, Ana no suma un Fuego a la publicación de Beto', 'DENIEGA', suelta(A, sumarEn('/posts/p1', { fireCount: 1 })));
await espera('ni resta un acuerdo (hundir a un rival)', 'DENIEGA', suelta(A, sumarEn('/posts/p1', { agreementCount: -1 })));
await espera('CONTROL: votar es escribir solo el voto, como voteService.vote', 'PERMITE', suelta(A, crearEn(`/votes/${A}_p1`, voto(A, 'p1', 'fire'))));
check('y la publicación NO se toca (el contador va a sus fragmentos, por el servidor)', (await leerDoc('/posts/p1'))?.fireCount === 0);
await espera('A-5: el lote viejo voto + increment sobre el post ya no entra (el post no recibe una escritura por voto)', 'DENIEGA',
  lote(B, [crearEn(`/votes/${B}_p1`, voto(B, 'p1', 'fire')), sumarEn('/posts/p1', { fireCount: 1 })]));
await espera('ni con el voto ya puesto, otro +1 suelto', 'DENIEGA', suelta(A, sumarEn('/posts/p1', { fireCount: 1 })));
await espera('un voto por cuenta: no se «vuelve a crear»', 'DENIEGA', suelta(A, crearEn(`/votes/${A}_p1`, voto(A, 'p1', 'fire'))));
await espera('ni a nombre de otra cuenta', 'DENIEGA', suelta(A, crearEn(`/votes/${B}_p2`, voto(B, 'p2', 'fire'))));
await espera('ni con otro id que el de la cuenta y la publicación', 'DENIEGA', suelta(A, crearEn(`/votes/${A}_p1_bis`, voto(A, 'p1', 'fire'))));
await espera('ni con un tipo que no existe', 'DENIEGA', suelta(B, crearEn(`/votes/${B}_p2`, voto(B, 'p2', 'love'))));
await espera('ni con campos de más (un voto lleva lo justo)', 'DENIEGA', suelta(B, crearEn(`/votes/${B}_p2`, { ...voto(B, 'p2', 'fire'), peso: 100 })));
await espera('CONTROL: cambiar Fuego por Risa es cambiar solo el tipo', 'PERMITE', suelta(A, cambiarEn(`/votes/${A}_p1`, { type: 'laugh' })));
await espera('pero no mudar el voto a otra publicación', 'DENIEGA', suelta(A, cambiarEn(`/votes/${A}_p1`, { postId: 'p2' })));
await espera('ni cambiar el voto de otra cuenta', 'DENIEGA', suelta(B, cambiarEn(`/votes/${A}_p1`, { type: 'agree' })));
await espera('ni borrarlo', 'DENIEGA', pedir('DELETE', `/votes/${A}_p1`, B));
await espera('CONTROL: quitar su voto es borrarlo, como removeVote', 'PERMITE', pedir('DELETE', `/votes/${A}_p1`, A));
const tras = await leerDoc('/posts/p1');
check('y los contadores del post siguen como estaban', tras?.fireCount === 0 && tras?.laughCount === 0 && tras?.agreementCount === 0, JSON.stringify(tras));
await espera('CONTROL: el autor reacciona en su propia publicación', 'PERMITE', suelta(B, crearEn(`/votes/${B}_p1`, voto(B, 'p1', 'fire'))));
await sembrar(`/votes/${WA}_p2`, voto(WA, 'p2', 'agree'));
await espera('B-1: con el voto heredado de la cara Weë, la cuenta NO abre un segundo voto (antes contaba dos veces)', 'DENIEGA', suelta(A, crearEn(`/votes/${A}_p2`, voto(A, 'p2', 'fire'))));
await espera('CONTROL: el heredado se cambia', 'PERMITE', suelta(A, cambiarEn(`/votes/${WA}_p2`, { type: 'fire' })));
await espera('CONTROL: y se retira', 'PERMITE', pedir('DELETE', `/votes/${WA}_p2`, A));
await espera('CONTROL: retirado, ya vota con el id de la cuenta', 'PERMITE', suelta(A, crearEn(`/votes/${A}_p2`, voto(A, 'p2', 'fire'))));
await sembrar(`/votes/${A}_px`, voto(A, 'noExiste', 'fire'));
await espera('el voto de una publicación que ya no existe se borra sin más (limpieza)', 'PERMITE', pedir('DELETE', `/votes/${A}_px`, A));
await espera('un voto en una publicación que no existe no se crea', 'DENIEGA', suelta(A, crearEn(`/votes/${A}_nada`, voto(A, 'nada', 'fire'))));

/* Los fragmentos: públicos y solo del servidor. Las marcas y el registro de reposts, solo del servidor. */
await sembrar('/posts/p1/contadores/0', { fireCount: 3, comments: 2 });
await espera('CONTROL: cualquiera lee los fragmentos de una publicación (son números, como el post)', 'PERMITE', pedir('GET', '/posts/p1/contadores', A));
await espera('y sin sesión también (la página pública)', 'PERMITE', (async () => (await fetch(base + '/posts/p1/contadores/0', { headers: { 'Content-Type': 'application/json' } })).status)());
await espera('pero nadie los escribe desde la app', 'DENIEGA', suelta(A, sumarEn('/posts/p1/contadores/0', { fireCount: 1 })));
await espera('ni crea uno', 'DENIEGA', suelta(A, crearEn('/posts/p1/contadores/7', { fireCount: 1000 })));
await espera('ni el autor de la publicación', 'DENIEGA', suelta(B, cambiarEn('/posts/p1/contadores/0', { fireCount: 1000 })));
await sembrar('/contadoresAplicados/ev1', { postId: 'p1', origen: 'voto' });
await sembrar(`/repostsUnicos/${A}_p1`, { originalPostId: 'p1', caras: { [A]: 'r1' } });
await espera('las marcas de evento no se leen', 'DENIEGA', pedir('GET', '/contadoresAplicados/ev1', A));
await espera('ni se escriben (así nadie impide que se cuente un evento)', 'DENIEGA', suelta(A, crearEn('/contadoresAplicados/ev2', { postId: 'p1' })));
await espera('el registro de reposts no se lee (lleva la cuenta de cada cara)', 'DENIEGA', pedir('GET', `/repostsUnicos/${A}_p1`, A));
await espera('ni se escribe', 'DENIEGA', suelta(A, cambiarEn(`/repostsUnicos/${A}_p1`, { caras: {} })));

// Comentarios
await sembrar('/comments/c1', { postId: 'p1', userId: B, content: 'hola', likes: 0, agreementCount: 0, disagreementCount: 0, createdAt: ahora });
await espera('comentarios: sin voto no se suma un acuerdo', 'DENIEGA', suelta(A, sumarEn('/comments/c1', { agreementCount: 1 })));
await espera('ni el voto entra sin su contador', 'DENIEGA', suelta(A, crearEn(`/commentVotes/comment_${A}_c1`, { userId: A, commentId: 'c1', type: 'agree', createdAt: ahora })));
await sembrar(`/commentVotes/comment_${WA}_c1`, { userId: WA, commentId: 'c1', type: 'agree', createdAt: ahora });
await sembrar('/comments/c1', { postId: 'p1', userId: B, content: 'hola', likes: 0, agreementCount: 1, disagreementCount: 0, createdAt: ahora });
await espera('B-1: con el voto heredado del comentario, la cuenta no abre un segundo (aunque mueva su contador)', 'DENIEGA',
  lote(A, [crearEn(`/commentVotes/comment_${A}_c1`, { userId: A, commentId: 'c1', type: 'agree', createdAt: ahora }), sumarEn('/comments/c1', { agreementCount: 1 })]));
await espera('CONTROL: el heredado se retira restando su acuerdo', 'PERMITE',
  lote(A, [borrarEn(`/commentVotes/comment_${WA}_c1`), sumarEn('/comments/c1', { agreementCount: -1 })]));
await espera('CONTROL: el voto del comentario y su contador en el mismo lote, como voteOnComment', 'PERMITE',
  lote(A, [crearEn(`/commentVotes/comment_${A}_c1`, { userId: A, commentId: 'c1', type: 'agree', createdAt: ahora }), sumarEn('/comments/c1', { agreementCount: 1 })]));
await espera('CONTROL: y cambiarlo moviendo los dos', 'PERMITE',
  lote(A, [cambiarEn(`/commentVotes/comment_${A}_c1`, { type: 'disagree' }), sumarEn('/comments/c1', { agreementCount: -1, disagreementCount: 1 })]));
await espera('los «me gusta» de un comentario son del servidor', 'DENIEGA', suelta(A, sumarEn('/comments/c1', { likes: 1 })));
await espera('y su autor tampoco mueve sus contadores', 'DENIEGA', suelta(B, cambiarEn('/comments/c1', { agreementCount: 50 })));
await espera('un comentario no nace con contadores inflados', 'DENIEGA', suelta(A, crearEn('/comments/c9', { postId: 'p1', userId: A, content: 'hola', likes: 900, createdAt: ahora })));
await espera('CONTROL: nace a cero', 'PERMITE', suelta(A, crearEn('/comments/c8', { postId: 'p1', userId: A, content: 'hola', likes: 0, createdAt: ahora })));

// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── B · Vistas, comentarios, reposts, «me gusta» y compartidos son del servidor ──');
// ═══════════════════════════════════════════════════════════════════════════
for (const campo of ['views', 'likes', 'comments', 'shares', 'reposts']) {
  await espera(`otra persona ya no suma «${campo}»`, 'DENIEGA', suelta(A, sumarEn('/posts/p1', { [campo]: 1 })));
}
await espera('ni el autor sube los suyos', 'DENIEGA', suelta(B, sumarEn('/posts/p1', { views: 1 })));
await espera('ni se pone 9 999 acuerdos editando su publicación', 'DENIEGA', suelta(B, cambiarEn('/posts/p1', { agreementCount: 9999 })));
await espera('CONTROL: el autor sigue editando su texto', 'PERMITE', suelta(B, cambiarEn('/posts/p1', { content: 'editado' })));
await espera('una publicación no nace con vistas', 'DENIEGA', suelta(A, crearEn('/posts/n1', { userId: A, content: 'hola', isPrivate: false, views: 1000000 })));
await espera('ni con reacciones', 'DENIEGA', suelta(A, crearEn('/posts/n2', { userId: A, content: 'hola', isPrivate: false, fireCount: 5 })));
await espera('CONTROL: nace con todo a cero, como el compositor', 'PERMITE', suelta(A, crearEn('/posts/n3', { userId: A, content: 'hola', isPrivate: false, views: 0, likes: 0, comments: 0, shares: 0, reposts: 0 })));

/* Ronda 2 (M-1): el lote va a `<uid>_<ranura>` (diez ranuras, 0-9) y solo se crea. Cada intento usa una ranura libre. */
let ranuraLibre = 0;
const loteDeVistas = (uid, ids, extra = {}, id = `${uid}_${ranuraLibre++ % 10}`, existe = false) => ({
  update: { name: nombre(`/postViewBatches/${id}`), ...doc({ uid, postIds: ids, ...extra }) },
  updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
  ...(existe ? {} : { currentDocument: { exists: false } }),
});
await espera('CONTROL: la app manda un lote de vistas suyo, con la hora del servidor', 'PERMITE', suelta(A, loteDeVistas(A, ['p1', 'p2'], {}, `${A}_0`)));
await espera('pero no a nombre de otra cuenta', 'DENIEGA', suelta(A, loteDeVistas(B, ['p1'], {}, `${A}_1`)));
await espera('ni con ids repetidos (inflar con el mismo post)', 'DENIEGA', suelta(A, loteDeVistas(A, ['p1', 'p1'], {}, `${A}_1`)));
await espera('ni vacío', 'DENIEGA', suelta(A, loteDeVistas(A, [], {}, `${A}_1`)));
await espera('ni con más de 100 (cierre de M-1: lotes más grandes, uno por minuto)', 'DENIEGA', suelta(A, loteDeVistas(A, Array.from({ length: 101 }, (_, i) => `p${i}`), {}, `${A}_1`)));
await espera('CONTROL: con 100 sí', 'PERMITE', suelta(A, loteDeVistas(A, Array.from({ length: 100 }, (_, i) => `p${i}`), {}, `${A}_5`)));
await espera('ni con campos de más', 'DENIEGA', suelta(A, loteDeVistas(A, ['p1'], { veces: 100 }, `${A}_1`)));
await espera('ni con una fecha que no es la del servidor', 'DENIEGA', suelta(A, crearEn(`/postViewBatches/${A}_1`, { uid: A, postIds: ['p1'], createdAt: ahora })));
await espera('ronda 2: ni con un id al azar (así una cuenta llenaba la cola)', 'DENIEGA', suelta(A, loteDeVistas(A, ['p1'], {}, 'lAzar123')));
await espera('ni en una ranura que no existe (solo hay diez)', 'DENIEGA', suelta(A, loteDeVistas(A, ['p1'], {}, `${A}_10`)));
await espera('ni en la ranura de otra cuenta', 'DENIEGA', suelta(A, loteDeVistas(A, ['p1'], {}, `${B}_1`)));
await espera('ni reescribiendo una ranura que aún no se ha vaciado', 'DENIEGA', suelta(A, loteDeVistas(A, ['p9'], {}, `${A}_0`, true)));
await espera('CONTROL: otra ranura libre sí', 'PERMITE', suelta(A, loteDeVistas(A, ['p3'], {}, `${A}_9`)));
await espera('sin sesión, no', 'DENIEGA', sinSesion([loteDeVistas(A, ['p1'])]));
await espera('y nadie lee los lotes (llevan el uid)', 'DENIEGA', pedir('GET', '/postViewBatches', A));

// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── C · El vídeo de una publicación es del Storage de Weë ──');
// ═══════════════════════════════════════════════════════════════════════════
const PROD = 'https://firebasestorage.googleapis.com/v0/b/demo-wee.firebasestorage.app/o';
const pub = (extra) => ({ userId: A, content: 'mi Weël', isPrivate: false, ...extra });
await espera('CONTROL: un Weël con su vídeo en videos/posts/<su cara>', 'PERMITE', suelta(A, crearEn('/posts/w1', pub({ isWeel: true, videoUrl: `${PROD}/videos%2Fposts%2F${A}%2F1-a.mp4?alt=media&token=t` }))));
await espera('CONTROL: con su Perfil Weë, en la carpeta de la cara', 'PERMITE', suelta(A, crearEn('/posts/w2', { ...pub({ isWeel: true, videoUrl: `${PROD}/videos%2Fposts%2F${WA}%2F1-a.mp4?alt=media` }), userId: WA })));
await espera('CONTROL: con material de su cuenta (Mis creaciones)', 'PERMITE', suelta(A, crearEn('/posts/w3', pub({ isWeel: true, videoUrl: `${PROD}/users%2F${A}%2Fai-generations%2F1-result.mp4?alt=media` }))));
await espera('CONTROL: en la demo, el emulador local', 'PERMITE', suelta(A, crearEn('/posts/w4', pub({ isWeel: true, videoUrl: `http://127.0.0.1:9199/v0/b/demo-wee.appspot.com/o/videos%2Fposts%2F${A}%2F1.mp4?alt=media` }))));
await espera('un Weël sin vídeo no se publica', 'DENIEGA', suelta(A, crearEn('/posts/w5', pub({ isWeel: true }))));
await espera('ni con isWeel que no es booleano', 'DENIEGA', suelta(A, crearEn('/posts/w6', pub({ isWeel: 'true', videoUrl: `${PROD}/videos%2Fposts%2F${A}%2F1.mp4` }))));
await espera('ni con un vídeo de fuera (píxel de rastreo)', 'DENIEGA', suelta(A, crearEn('/posts/w7', pub({ isWeel: true, videoUrl: 'https://atacante.tld/v.mp4' }))));
await espera('ni con la forma del Storage en otro host', 'DENIEGA', suelta(A, crearEn('/posts/w8', pub({ isWeel: true, videoUrl: `https://atacante.tld/v0/b/demo-wee.firebasestorage.app/o/videos%2Fposts%2F${A}%2F1.mp4` }))));
await espera('ni con su carpeta en el cubo de OTRO proyecto (el servidor no lo mediría)', 'DENIEGA', suelta(A, crearEn('/posts/w8b', pub({ isWeel: true, videoUrl: `https://firebasestorage.googleapis.com/v0/b/atacante.appspot.com/o/videos%2Fposts%2F${A}%2F1.mp4?alt=media` }))));
await espera('ni el emulador (http) con un cubo que no es demo-*', 'DENIEGA', suelta(A, crearEn('/posts/w8c', pub({ isWeel: true, videoUrl: `http://192.168.1.1/v0/b/otro-proyecto.appspot.com/o/videos%2Fposts%2F${A}%2F1.mp4` }))));
await espera('ni con el vídeo de la carpeta de OTRA persona', 'DENIEGA', suelta(A, crearEn('/posts/w9', pub({ isWeel: true, videoUrl: `${PROD}/videos%2Fposts%2F${B}%2F1.mp4` }))));
await espera('ni con el material de OTRA cuenta', 'DENIEGA', suelta(A, crearEn('/posts/w10', pub({ videoUrl: `${PROD}/users%2F${B}%2Fai-generations%2F1.mp4` }))));
await espera('ni un vídeo «normal» (sin isWeel) de fuera: la sección Weëls enseña cualquier vídeo', 'DENIEGA', suelta(A, crearEn('/posts/w11', pub({ videoUrl: 'https://cdn.otro.tld/v.mp4' }))));
await espera('ni con la marca del servidor puesta por la app', 'DENIEGA', suelta(A, crearEn('/posts/w12', pub({ videoUrl: `${PROD}/videos%2Fposts%2F${A}%2F1.mp4`, videoFueraDeTope: { duracionSec: 1, maximoSec: 30 } }))));
await espera('CONTROL: una publicación sin vídeo, como siempre', 'PERMITE', suelta(A, crearEn('/posts/w13', pub({}))));
await sembrar('/posts/w14', POST({ userId: A, videoUrl: `${PROD}/videos%2Fposts%2F${A}%2F1.mp4`, videoFueraDeTope: { duracionSec: 41, maximoSec: 30 } }));
await espera('el autor no se quita la marca del servidor', 'DENIEGA', suelta(A, { update: { name: nombre('/posts/w14'), fields: {} }, updateMask: { fieldPaths: ['videoFueraDeTope'] }, currentDocument: { exists: true } }));
await espera('ni cambia su vídeo por uno de fuera', 'DENIEGA', suelta(A, cambiarEn('/posts/w14', { videoUrl: 'https://atacante.tld/v.mp4' })));
await sembrar('/posts/w15', POST({ userId: A, videoUrl: 'https://res.cloudinary.com/vieja/video.mp4' }));
await espera('CONTROL: una publicación antigua (Cloudinary) se sigue editando sin tocar el vídeo', 'PERMITE', suelta(A, cambiarEn('/posts/w15', { content: 'editado' })));

console.log(failures ? `\n✘ ${failures} fallos` : '\n✔ todo bien');
process.exit(failures ? 1 : 0);

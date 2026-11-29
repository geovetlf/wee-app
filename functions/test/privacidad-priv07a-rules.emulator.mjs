/*
 * PRIV-07A, EJECUTADO CONTRA EL EMULADOR (decisión del dueño, 2026-11-27).
 *
 * Votos, votos de comentarios y «me gusta» los lee solo su dueño. Hay que probarlo de verdad: un `get` de un documento
 * que no existe, una consulta sin filtro, una consulta filtrada por OTRA persona… Y que nadie pueda usar «denegado
 * frente a no existe» para saber si alguien votó. La escritura (un voto por cuenta) no cambia.
 *
 * No está en `npm test`: necesita el emulador y Java. Desde la raíz:
 *
 *   firebase emulators:exec --only firestore --project demo-wee \
 *     "node functions/test/privacidad-priv07a-rules.emulator.mjs firestore.rules"
 */
import fs from 'node:fs';
import { proyectoDeEmulador } from './_emulador.mjs';

const PROY = proyectoDeEmulador();
const host = process.env.FIRESTORE_EMULATOR_HOST || 'localhost:8080';
const base = `http://${host}/v1/projects/${PROY}/databases/(default)/documents`;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sesion = (uid) => {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({
    iss: `https://securetoken.google.com/${PROY}`, aud: PROY, auth_time: now,
    user_id: uid, sub: uid, iat: now, exp: now + 3600, firebase: { identities: {}, sign_in_provider: 'custom' },
  }) + '.';
};
/* uid → su sesión; 'anonimo' → sin cabecera; sin uid → el servidor (sin reglas). */
const cabeceras = (uid) => ({
  'Content-Type': 'application/json',
  ...(uid === 'anonimo' ? {} : { Authorization: `Bearer ${uid ? sesion(uid) : 'owner'}` }),
});
const v = (x) => (typeof x === 'string' ? { stringValue: x } : typeof x === 'boolean' ? { booleanValue: x } : Number.isInteger(x) ? { integerValue: String(x) } : { nullValue: null });
const doc = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, x]) => [k, v(x)])) });

const pedir = async (metodo, ruta, uid, body) => (await fetch(base + ruta, { method: metodo, headers: cabeceras(uid), ...(body ? { body: JSON.stringify(body) } : {}) })).status;
const sembrar = (ruta, datos) => pedir('PATCH', ruta, undefined, doc(datos));
const consultar = async (coleccion, uid, campo, valor) => {
  const structuredQuery = { from: [{ collectionId: coleccion }], ...(campo ? { where: { fieldFilter: { field: { fieldPath: campo }, op: 'EQUAL', value: v(valor) } } } : {}) };
  return (await fetch(`${base}:runQuery`, { method: 'POST', headers: cabeceras(uid), body: JSON.stringify({ structuredQuery }) })).status;
};

let fallos = 0;
const check = (nombre, ok, extra = '') => { console.log(`${ok ? '✔' : '✘'} ${nombre}${extra ? ` — ${extra}` : ''}`); if (!ok) fallos++; };
/* PERMITE = no es 403 (un get permitido de algo que no existe da 404, y eso es «permitido»). */
const espera = (nombre, esperado, status) => check(nombre, (status !== 403) === (esperado === 'PERMITE'), `${esperado} · HTTP ${status}`);

const cargar = await fetch(`http://${host}/emulator/v1/projects/${PROY}:securityRules`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: fs.readFileSync(process.argv[2] || 'firestore.rules', 'utf8') }] } }),
});
if (cargar.status !== 200) { console.error('✘ las reglas no compilaron:', cargar.status, await cargar.text()); process.exit(1); }

const ANA = 'ana000000000000000000000001';
const BETO = 'beto00000000000000000000002';
const WANA = `hidi_${ANA}`;

await sembrar('/posts/p1', { userId: BETO, content: 'hola', agreementCount: 1, disagreementCount: 0 });
await sembrar(`/votes/${ANA}_p1`, { userId: ANA, postId: 'p1', type: 'agree' });
await sembrar(`/votes/${WANA}_p9`, { userId: WANA, postId: 'p9', type: 'agree' });
await sembrar(`/commentVotes/comment_${ANA}_c1`, { userId: ANA, commentId: 'c1', type: 'agree' });
await sembrar(`/likes/${WANA}_p1`, { userId: WANA, postId: 'p1' });
await sembrar('/identityMigrations/cuentaX', { H: 'hidi_cuentaX', E: 'ent_0123456789abcdefghjkmnpqrs', estado: 'migrada' });
console.log('reglas cargadas y datos sembrados\n');

// ── Votos ──
espera('1) Ana lee su voto', 'PERMITE', await pedir('GET', `/votes/${ANA}_p1`, ANA));
espera('2) Beto NO lee el voto de Ana', 'DENIEGA', await pedir('GET', `/votes/${ANA}_p1`, BETO));
espera('3) sin sesión, tampoco', 'DENIEGA', await pedir('GET', `/votes/${ANA}_p1`, 'anonimo'));
espera('4) Beto no puede sondear si Ana votó otra publicación (un id ajeno que no existe también se deniega)', 'DENIEGA', await pedir('GET', `/votes/${ANA}_p2`, BETO));
espera('5) Ana sí pregunta por su voto que aún no existe (lo que hace la app antes de votar)', 'PERMITE', await pedir('GET', `/votes/${ANA}_p2`, ANA));
espera('6) Ana lee su voto antiguo de la cara heredada (para poder retirarlo)', 'PERMITE', await pedir('GET', `/votes/${WANA}_p9`, ANA));
espera('7) Beto no lee el voto antiguo de la cara de Ana', 'DENIEGA', await pedir('GET', `/votes/${WANA}_p9`, BETO));
espera('8) Ana lista sus votos (pestaña de mi perfil)', 'PERMITE', await consultar('votes', ANA, 'userId', ANA));
espera('9) Beto NO lista los votos de Ana', 'DENIEGA', await consultar('votes', BETO, 'userId', ANA));
espera('10) ni nadie lista todos los votos', 'DENIEGA', await consultar('votes', BETO));
espera('11) ni sin sesión', 'DENIEGA', await consultar('votes', 'anonimo', 'userId', ANA));
/* Con su acuerdo en el mismo lote, como voteService.vote (auditoría correctiva 2026-11-29, A2: voto y contador van juntos). */
await sembrar('/posts/p3', { userId: BETO, content: 'hola', isPrivate: false, agreementCount: 0, disagreementCount: 0 });
const nombreDe = (ruta) => `projects/${PROY}/databases/(default)/documents${ruta}`;
espera('12) CONTROL: Ana sigue votando con su cuenta', 'PERMITE', (await fetch(`${base}:commit`, { method: 'POST', headers: cabeceras(ANA), body: JSON.stringify({ writes: [
  { update: { name: nombreDe(`/votes/${ANA}_p3`), ...doc({ userId: ANA, postId: 'p3', type: 'agree' }) }, currentDocument: { exists: false } },
  { update: { name: nombreDe('/posts/p3'), fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: [{ fieldPath: 'agreementCount', increment: { integerValue: '1' } }], currentDocument: { exists: true } },
] }) })).status);
espera('13) CONTROL: y no abre un segundo voto con su cara Weë', 'DENIEGA', await pedir('PATCH', `/votes/${WANA}_p3`, ANA, doc({ userId: WANA, postId: 'p3', type: 'agree' })));

// ── Votos de comentarios ──
espera('14) Ana lee su voto de comentario', 'PERMITE', await pedir('GET', `/commentVotes/comment_${ANA}_c1`, ANA));
espera('15) Beto no', 'DENIEGA', await pedir('GET', `/commentVotes/comment_${ANA}_c1`, BETO));
espera('16) ni sondea uno que no existe', 'DENIEGA', await pedir('GET', `/commentVotes/comment_${ANA}_c2`, BETO));
espera('17) Beto no lista los de Ana', 'DENIEGA', await consultar('commentVotes', BETO, 'userId', ANA));

// ── «Me gusta» heredados ──
espera('18) Beto NO lista los «me gusta» de la cara de Ana (la pestaña del perfil ajeno ya no existe)', 'DENIEGA', await consultar('likes', BETO, 'userId', WANA));
espera('19) sin sesión, tampoco', 'DENIEGA', await consultar('likes', 'anonimo', 'userId', WANA));
espera('20) Ana sí lista los suyos', 'PERMITE', await consultar('likes', ANA, 'userId', WANA));
espera('21) Beto no lee uno suelto', 'DENIEGA', await pedir('GET', `/likes/${WANA}_p1`, BETO));

// ── El diario de la migración ──
espera('22) nadie lee la correspondencia de la migración', 'DENIEGA', await pedir('GET', '/identityMigrations/cuentaX', ANA));
espera('23) ni la escribe', 'DENIEGA', await pedir('PATCH', `/identityMigrations/${ANA}`, ANA, doc({ estado: 'x' })));

// ── Lo que no cambia ──
espera('24) CONTROL: las publicaciones se siguen leyendo sin sesión (los contadores viven ahí)', 'PERMITE', await pedir('GET', '/posts/p1', 'anonimo'));

console.log(fallos ? `\n✘ ${fallos} fallos` : '\n✔ PRIV-07A en el emulador: cada voto y cada «me gusta» es solo de su dueño');
process.exit(fallos ? 1 : 0);

/*
 * LOS CONTADORES FRAGMENTADOS, LOS REPOSTS ÚNICOS Y LA COLA DE VISTAS A ESCALA (ronda 2 de la auditoría correctiva:
 * A-5, M-1, M-5, B-1, B-2 y B-3).
 *
 *   A · A-5: votar escribe SOLO el voto; el servidor suma su diferencia a un fragmento de `posts/{id}/contadores`; lo que se
 *       enseña es lo del post más los fragmentos (servidor y app, la misma cuenta); las reglas de cuadre del post se retiran.
 *   B · B-2: cada suma va con la marca de su evento en un lote atómico: un duplicado de Eventarc no cuenta dos veces, y los
 *       disparadores reintentan solo lo pasajero; techos propios.
 *   C · M-5: un repost cuenta una vez por (cuenta, original); el duplicado de la misma cara se retira; otra cara no suma.
 *   D · B-1: no se abre un voto nuevo si existe el heredado `hidi_…` (también en comentarios).
 *   E · B-3: FFmpeg en su propia función, con su techo.
 *   F · M-1: lotes de vistas más grandes y menos frecuentes, el doble de particiones y el aviso de saturación.
 *
 * Sin emulador: la lógica con una base en memoria y el código leído. Contra las reglas: contadores-rules.emulator.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const lib = (p) => require(path.resolve(here, '../lib', p));
const leer = (p) => fs.readFileSync(path.resolve(here, '../../', p), 'utf8');
const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const tsApp = require(path.resolve(here, '../../node_modules/typescript'));
const moduloDeLaApp = (ruta, deps = {}) => {
  const js = tsApp.transpileModule(leer(ruta), { compilerOptions: { module: tsApp.ModuleKind.CommonJS, target: tsApp.ScriptTarget.ES2020 } }).outputText;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, (n) => deps[n] ?? {});
  return mod.exports;
};
let failures = 0;
const check = (name, cond, extra = '') => { if (cond) console.log(`✔ ${name}`); else { failures++; console.log(`✘ ${name}${extra ? ` — ${extra}` : ''}`); } };
const sinComentariosDeReglas = (t) => t.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '').replace(/^[ \t]*\/\/.*$/gm, '');
const reglas = sinComentariosDeReglas(leer('firestore.rules'));
const bloque = (desde, hasta) => reglas.slice(reglas.indexOf(desde), reglas.indexOf(hasta, reglas.indexOf(desde) + 1));

const F = lib('social/fragmentos.js');
const K = lib('social/contadores.js');

/* Una base en memoria con lo que usan aplicarDelta, registrarRepost y retirarRepost (lotes con create, transacciones). */
const crearBase = () => {
  const docs = new Map();
  let falloDelCommit = null;
  const ref = (ruta) => ({ id: ruta.split('/').pop(), ruta, collection: (n) => col(`${ruta}/${n}`) });
  const col = (ruta) => ({ doc: (id) => ref(`${ruta}/${id}`) });
  const aplicar = (ruta, datos, merge) => {
    const antes = merge ? (docs.get(ruta) || {}) : {};
    const out = { ...antes };
    for (const [k, v] of Object.entries(datos)) out[k] = v && typeof v === 'object' && '__inc' in v ? Number(antes[k] || 0) + v.__inc : v;
    docs.set(ruta, out);
  };
  return {
    docs,
    fallarCommitCon: (e) => { falloDelCommit = e; },
    collection: col,
    batch() {
      const ops = [];
      return {
        create: (r, d) => ops.push(['create', r.ruta, d]),
        set: (r, d, o) => ops.push(['set', r.ruta, d, !!o?.merge]),
        async commit() {
          if (falloDelCommit) { const e = falloDelCommit; falloDelCommit = null; throw e; }
          for (const op of ops) if (op[0] === 'create' && docs.has(op[1])) { const e = new Error('ya existe'); e.code = 6; throw e; }
          for (const op of ops) aplicar(op[1], op[2], op[0] === 'set' && op[3]);
        },
      };
    },
    async runTransaction(fn) {
      const ops = [];
      const tx = {
        get: async (r) => ({ exists: docs.has(r.ruta), data: () => docs.get(r.ruta) }),
        set: (r, d, o) => ops.push(['set', r.ruta, d, !!o?.merge]),
        delete: (r) => ops.push(['del', r.ruta]),
      };
      const res = await fn(tx);
      for (const op of ops) if (op[0] === 'del') docs.delete(op[1]); else aplicar(op[1], op[2], op[3]);
      return res;
    },
  };
};
let azar = 0;
const h = () => ({ increment: (n) => ({ __inc: n }), fecha: (ms) => ms, ahora: () => 1_000, azar: () => (azar = (azar + 0.37) % 1), fragmentos: 4 });
const fragmentosDe = (db, postId) => [...db.docs.entries()].filter(([k]) => k.startsWith(`posts/${postId}/contadores/`)).map(([, v]) => v);

/* ── A · A-5 ── */
console.log('── A · el voto es la fuente de verdad; el contador va a fragmentos ──');
check('A1 · deltaDeVoto: crear, cambiar y quitar mueven exactamente su contador; lo mismo o lo desconocido, nada',
  JSON.stringify(F.deltaDeVoto(undefined, 'fire')) === '{"fireCount":1}'
  && JSON.stringify(F.deltaDeVoto('fire', 'laugh')) === '{"fireCount":-1,"laughCount":1}'
  && JSON.stringify(F.deltaDeVoto('agree', undefined)) === '{"agreementCount":-1}'
  && F.deltaDeVoto('fire', 'fire') === null && F.deltaDeVoto(undefined, undefined) === null && F.deltaDeVoto('love', 'odio') === null
  && JSON.stringify(F.deltaDeVoto('love', 'agree')) === '{"agreementCount":1}');
{
  const db = crearBase();
  db.docs.set('posts/p1', { agreementCount: 5, fireCount: 1 });
  const r1 = await F.aplicarDelta(db, { eventoId: 'ev-1', postId: 'p1', delta: { fireCount: 1 }, origen: 'voto' }, h());
  const r2 = await F.aplicarDelta(db, { eventoId: 'ev-2', postId: 'p1', delta: { fireCount: -1, laughCount: 1 }, origen: 'voto' }, h());
  const r3 = await F.aplicarDelta(db, { eventoId: 'ev-3', postId: 'p1', delta: { comments: 1 }, origen: 'comentario' }, h());
  const t = F.totalesDeLaPublicacion(db.docs.get('posts/p1'), fragmentosDe(db, 'p1'));
  check('A2 · los deltas se suman a fragmentos y el post NO se toca', r1 === 'aplicado' && r2 === 'aplicado' && r3 === 'aplicado'
    && JSON.stringify(db.docs.get('posts/p1')) === '{"agreementCount":5,"fireCount":1}', JSON.stringify([r1, r2, r3]));
  check('A3 · lo que se enseña = lo del post (heredado, sin migrar) + los fragmentos', t.agreementCount === 5 && t.fireCount === 1 && t.laughCount === 1 && t.comments === 1, JSON.stringify(t));
  check('A4 · los fragmentos se reparten (como mucho `fragmentos`) y viven en posts/{id}/contadores/{0..N-1}',
    [...db.docs.keys()].filter((k) => k.startsWith('posts/p1/contadores/')).every((k) => /^posts\/p1\/contadores\/[0-3]$/.test(k)));
  check('A5 · un id raro, un evento sin id o un delta vacío no escriben nada', await F.aplicarDelta(db, { eventoId: 'x', postId: '../p', delta: { fireCount: 1 }, origen: 'v' }, h()) === 'nada'
    && await F.aplicarDelta(db, { eventoId: '', postId: 'p1', delta: { fireCount: 1 }, origen: 'v' }, h()) === 'nada'
    && await F.aplicarDelta(db, { eventoId: 'ev-9', postId: 'p1', delta: null, origen: 'v' }, h()) === 'nada'
    && await F.aplicarDelta(db, { eventoId: 'ev-9', postId: 'p1', delta: { fireCount: 0 }, origen: 'v' }, h()) === 'nada');
  check('A6 · y la marca del evento caduca sola (TTL de 7 días en caducaEn)', db.docs.get('contadoresAplicados/ev-1')?.caducaEn === 1_000 + F.VIDA_DE_LA_MARCA_MS && F.VIDA_DE_LA_MARCA_MS === 7 * 86_400_000);

  /* ── B · B-2 ── */
  console.log('\n── B · idempotencia por event.id y reintentos ──');
  const antes = JSON.stringify(fragmentosDe(db, 'p1'));
  const rep = await F.aplicarDelta(db, { eventoId: 'ev-1', postId: 'p1', delta: { fireCount: 1 }, origen: 'voto' }, h());
  check('B1 · el mismo evento entregado otra vez (Eventarc es «al menos una vez») no suma: contesta repetido', rep === 'repetido' && JSON.stringify(fragmentosDe(db, 'p1')) === antes);
  const pasajero = Object.assign(new Error('no disponible'), { code: 14 });
  db.fallarCommitCon(pasajero);
  let relanzado = null;
  try { await F.aplicarDelta(db, { eventoId: 'ev-4', postId: 'p1', delta: { fireCount: 1 }, origen: 'voto' }, h()); } catch (e) { relanzado = e; }
  const reintento = await F.aplicarDelta(db, { eventoId: 'ev-4', postId: 'p1', delta: { fireCount: 1 }, origen: 'voto' }, h());
  check('B2 · un fallo pasajero se relanza (el disparador reintenta) y el reintento cuenta UNA vez', relanzado === pasajero && reintento === 'aplicado'
    && F.totalesDeLaPublicacion(db.docs.get('posts/p1'), fragmentosDe(db, 'p1')).fireCount === 2);
  check('B3 · solo lo pasajero se reintenta (no disponible, abortado, plazo, cuota, interno); un permiso o un dato imposible, no',
    [4, 8, 10, 13, 14, 'unavailable', 'aborted'].every((c) => F.esPasajero({ code: c })) && ![3, 7, 6, 9, 'permission-denied', undefined].some((c) => F.esPasajero({ code: c })));
}
const src = sinComentarios(leer('functions/src/social/contadores.ts'));
check('B4 · los disparadores de contadores: reintentan, 1 vCPU, 40 eventos por instancia y techo propio de 50',
  K.OPCIONES_DE_CONTADOR.retry === true && K.OPCIONES_DE_CONTADOR.cpu === 1 && K.OPCIONES_DE_CONTADOR.concurrency === 40 && K.OPCIONES_DE_CONTADOR.maxInstances === 50
  && ['alEscribirVoto', 'alCrearComentario', 'alBorrarComentario', 'alCrearPublicacion', 'alBorrarPublicacion'].every((f) => new RegExp(`${f} = onDocument\\w+\\(\\{ document: '[^']+', \\.\\.\\.OPCIONES_DE_CONTADOR \\}`).test(src)));
check('B5 · cada suma lleva el id del evento, y solo se relanza lo pasajero',
  /aplicarDelta\(base\(\), \{ eventoId: event\.id, postId, delta, origen: 'voto' \}/.test(src) && /contarComentario\(event\.id,/.test(src)
  && /if \(esPasajero\(e\)\) throw e;/.test(src));
check('B6 · las marcas y el registro no indexan nada que no se consulte, y la marca tiene su política TTL',
  (() => { const ix = JSON.parse(leer('firestore.indexes.json')).fieldOverrides;
    const exenta = (c, f) => ix.some((o) => o.collectionGroup === c && o.fieldPath === f && Array.isArray(o.indexes) && o.indexes.length === 0);
    return ix.some((o) => o.collectionGroup === 'contadoresAplicados' && o.fieldPath === 'caducaEn' && o.ttl === true)
      && ['postId', 'origen'].every((f) => exenta('contadoresAplicados', f)) && ['caras', 'originalPostId'].every((f) => exenta('repostsUnicos', f))
      && F.CAMPOS_FRAGMENTADOS.every((f) => exenta('contadores', f)); })());
check('B7 · quitar un voto de una publicación que ya no existe no deja fragmentos huérfanos',
  /if \(!despues && !\(await getFirestore\(\)\.collection\('posts'\)\.doc\(postId\)\.get\(\)\)\.exists\) return;/.test(src)
  && /await borrarFragmentos\(event\.params\.postId\)/.test(src));

/* ── C · M-5 ── */
console.log('\n── C · reposts únicos por (cuenta, original) ──');
{
  const db = crearBase();
  db.docs.set('posts/orig', { reposts: 3 });
  const p = (cara, repostId, clave = 'cuentaA') => ({ clave, cara, repostId, originalPostId: 'orig' });
  const r1 = await F.registrarRepost(db, p('caraReal', 'r1'), h());
  const rep = await F.registrarRepost(db, p('caraReal', 'r1'), h());
  const dup = await F.registrarRepost(db, p('caraReal', 'r2'), h());
  const otra = await F.registrarRepost(db, p('caraWee', 'r3'), h());
  const total = () => F.totalesDeLaPublicacion(db.docs.get('posts/orig'), fragmentosDe(db, 'orig')).reposts;
  check('C1 · el primer repost de la cuenta suma 1; el mismo evento otra vez, nada', r1 === 'contado' && rep === 'yaContado' && total() === 4, `${r1}/${rep}/${total()}`);
  check('C2 · otro repost de la MISMA cara es un duplicado (se retira) y no suma', dup === 'duplicado' && total() === 4);
  check('C3 · desde otra cara de la misma cuenta se queda publicado pero no vuelve a sumar', otra === 'otraCara' && total() === 4);
  check('C4 · otra cuenta sí suma', await F.registrarRepost(db, p('caraB', 'r9', 'cuentaB'), h()) === 'contado' && total() === 5);
  check('C5 · retirar el duplicado no descuenta (no era el registrado)', await F.retirarRepost(db, p('caraReal', 'r2'), h()) === 'noEra' && total() === 5);
  check('C6 · retirar uno con otras caras de la cuenta todavía dentro no descuenta', await F.retirarRepost(db, p('caraReal', 'r1'), h()) === 'quedanOtras' && total() === 5);
  check('C7 · retirar la última cara de la cuenta descuenta 1 y borra el registro', await F.retirarRepost(db, p('caraWee', 'r3'), h()) === 'descontado' && total() === 4 && !db.docs.has('repostsUnicos/cuentaA_orig'));
  check('C8 · y el mismo borrado otra vez ya no descuenta (idempotente)', await F.retirarRepost(db, p('caraWee', 'r3'), h()) === 'noEra' && total() === 4);
  db.docs.delete('posts/orig');
  const huella = JSON.stringify(fragmentosDe(db, 'orig'));
  check('C9 · si el original ya no existe, retirar no le escribe fragmentos (ni huérfanos)', await F.retirarRepost(db, p('caraB', 'r9', 'cuentaB'), h()) === 'descontado'
    && JSON.stringify(fragmentosDe(db, 'orig')) === huella && !db.docs.has('repostsUnicos/cuentaB_orig'));
  check('C10 · un original o una cara con forma rara no se registra', await F.registrarRepost(db, { clave: 'c', cara: 'x', repostId: 'r', originalPostId: '../o' }, h()) === 'nada'
    && await F.registrarRepost(db, { clave: 'c/d', cara: 'x', repostId: 'r', originalPostId: 'o' }, h()) === 'nada');
}
check('C11 · el disparador resuelve la cuenta LEYENDO (cuentaDeIdentidadLeida), cae a la cara si no puede, y retira el duplicado',
  /cuentaDeIdentidadLeida\(getFirestore\(\) as never, cara\)/.test(src) && /: cara;/.test(src) && /if \(r === 'duplicado'\) await retirarPublicacionDuplicada\(event\.data!\.ref\);/.test(src));
check('C12 · y el registro (lleva la cuenta de cada cara) y las marcas son solo del servidor',
  /match \/repostsUnicos\/\{registro\} \{\s*allow read, write: if false;/.test(reglas) && /match \/contadoresAplicados\/\{eventoId\} \{\s*allow read, write: if false;/.test(reglas));

/* ── D · B-1 y reglas de A-5 ── */
console.log('\n── D · reglas: un voto por cuenta, sin cuadre en el post ──');
const votos = bloque('match /votes/{voteId}', 'match /commentVotes/');
const votosC = bloque('match /commentVotes/{voteId}', 'match /comments/');
const posts = bloque('match /posts/{postId}', 'match /pollVotes/');
check('D1 · B-1: no se crea `{cuenta}_{post}` si existe el heredado `hidi_{cuenta}_{post}`',
  /!exists\(\/databases\/\$\(database\)\/documents\/votes\/\$\('hidi_' \+ request\.auth\.uid \+ '_' \+ request\.resource\.data\.postId\)\)/.test(votos));
check('D2 · B-1 también en comentarios', /!exists\(\/databases\/\$\(database\)\/documents\/commentVotes\/\$\('comment_hidi_' \+ request\.auth\.uid \+ '_' \+ request\.resource\.data\.commentId\)\)/.test(votosC));
check('D3 · A-5: el voto no lee ni escribe el post al cambiar o quitarse (sin get/getAfter de cuadre)',
  !/getAfter|laPublicacionAcompanaAlVoto|sinPublicacion/.test(votos) && /allow delete: if isAuthenticated\(\) &&\s*\(resource\.data\.userId == request\.auth\.uid \|\|\s*resource\.data\.userId == \("hidi_" \+ request\.auth\.uid\)\);/.test(votos));
check('D4 · y el post solo tiene el camino del autor (ningún contador desde la app)', (posts.match(/allow update:/g) || []).length === 1 && !/reaccionesCuadranConMiVoto/.test(reglas)
  && /\.hasAny\(camposDeContadoresDelPost\(\)\)/.test(posts));
check('D5 · los fragmentos: públicos, y nadie los escribe desde la app', /match \/contadores\/\{fragmento\} \{\s*allow read: if true;\s*allow write: if false;/.test(bloque('match /posts/{postId}', 'match /contadoresAplicados/')));

/* ── App ── */
console.log('\n── App: votar es escribir el voto; se enseña post + fragmentos ──');
const votoSvc = sinComentarios(leer('services/voteService.ts'));
const votar = votoSvc.slice(votoSvc.indexOf('vote: async'), votoSvc.indexOf('voteAgree: async'));
check('App1 · votar no toca el post y avisa a la caché', !/postRef|increment\(|writeBatch|batch\./.test(votar) && /invalidarContadores\(postId\)/.test(votar));
{
  const U = moduloDeLaApp('utils/contadoresFragmentados.ts');
  const suma = U.sumarFragmentos([{ fireCount: 2, comments: '1' }, { fireCount: -1, reposts: 1 }, null]);
  const post = { id: 'p', fireCount: 3, comments: 0 };
  const con = U.conFragmentos(post, suma);
  check('App2 · la app suma igual que el servidor y no baja de cero', suma.fireCount === 1 && suma.comments === 1 && U.totalDe(post, 'fireCount', suma) === 4
    && U.totalDe({ reposts: 0 }, 'reposts', { ...suma, reposts: -5 }) === 0
    && JSON.stringify(F.CAMPOS_FRAGMENTADOS) === JSON.stringify(U.CAMPOS_FRAGMENTADOS));
  check('App3 · una publicación ya sumada lleva la marca y no se vuelve a sumar', con.fireCount === 4 && U.yaSumados(con) && U.conFragmentos(con, suma).fireCount === 4 && !U.yaSumados(post));
}
const vote = sinComentarios(leer('hooks/useVote.ts'));
check('App4 · useVote suma los fragmentos a lo que enseña (también a un voto optimista) salvo que vengan sumados',
  /if \(postId && !contadoresSumados\) \{\s*leerFragmentos\(postId\)/.test(vote) && /prev\.agreementCount \+ suma\.agreementCount/.test(vote));
const fsvc = sinComentarios(leer('services/firestoreService.ts'));
check('App5 · el muro suma los contadores de la tanda al cargar (ordenar por participación ve el número real)',
  /visibles: await conContadoresEnLista\(pagina\.visibles\)/.test(fsvc) && /documents: await conContadoresEnLista\(result\.documents\)/.test(fsvc));
check('App6 · las tarjetas pintan los comentarios con post + fragmentos',
  ['components/PostCard.tsx', 'screens/PostDetailScreen.tsx', 'screens/ReelsScreen.tsx', 'components/wall/PublicacionInmersiva.tsx'].every((f) => {
    const t = sinComentarios(leer(f));
    return /useContadorDePost\((post|visible), 'comments'\)/.test(t) && /contadoresSumados: yaSumados\((post|visible)\)/.test(t) && !/formatNumber\((post|visible)\.comments/.test(t);
  }));

/* ── E · B-3 ── */
console.log('\n── E · FFmpeg aparte ──');
const alCrear = src.slice(src.indexOf('export const alCrearPublicacion'), src.indexOf('export const videoQueMedir'));
check('E1 · alCrearPublicacion ya no mide vídeos (solo reposts)', !/mediosDeWee|sondear/.test(alCrear) && /registrarRepost\(/.test(alCrear));
check('E2 · medirVideoPublicado tiene su techo (10), una petición por instancia, 512 MiB y no reintenta',
  /medirVideoPublicado = onDocumentCreated\(\s*\{ document: 'posts\/\{postId\}', region: 'us-central1', retry: false, memory: '512MiB', timeoutSeconds: 60, maxInstances: 10, concurrency: 1 \}/.test(src)
  && /mediosDeWee\(\)\.sondear\(url\)/.test(src.slice(src.indexOf('export const medirVideoPublicado'))));

/* ── F · M-1 ── */
console.log('\n── F · vistas: más capacidad y aviso de saturación ──');
const { MAXIMO_POR_LOTE } = moduloDeLaApp('utils/colaDeVistas.ts');
const vistas = leer('services/vistasService.ts');
check('F1 · lotes de hasta 100 ids, los mismos en la app, la regla y el servidor', MAXIMO_POR_LOTE === 100 && K.MAX_IDS_POR_LOTE === 100
  && /postIds\.size\(\) <= 100/.test(bloque('match /postViewBatches/{loteId}', 'match /likes/')) && /slice\(0, MAX_IDS_POR_LOTE\)/.test(src));
check('F2 · la app manda como mucho un lote por minuto (antes cada 20 s)', /const PLAZO_MS = 60_000;/.test(vistas));
const r = K.contarVistas([{ uid: 'a', postIds: Array.from({ length: 120 }, (_, i) => `p${i}`) }]);
check('F3 · un lote cuenta hasta 100 vistas (lo que pase de ahí no)', r.size === 100);
check('F4 · 32 particiones en una instancia de 1 vCPU y 1 GiB', K.PARTICIONES === 32 && K.rangosDeParticion().length === 32
  && /schedule: 'every 1 minutes', region: 'us-central1', timeoutSeconds: 120, memory: '1GiB', cpu: 1, maxInstances: 1/.test(src));
const rangos = K.rangosDeParticion(32);
const cubre = (id) => rangos.filter((x) => (x.desde === null || id >= x.desde) && (x.hasta === null || id < x.hasta)).length === 1;
check('F5 · y las 32 cubren cualquier id exactamente una vez', ['0', 'zz', 'Mm_1', '_x', '~', '', 'A', 'a9'].every(cubre) && rangos.every((x, i) => i === 0 || x.desde === rangos[i - 1].hasta));
check('F6 · avisa cuando una partición se queda sin minuto (la señal de pasar a Pub/Sub o BigQuery)',
  /resumen\.saturadas\+\+;/.test(src) && /console\.warn\('Vistas: cola saturada'/.test(src));

console.log(failures ? `\n✘ ${failures} fallos` : '\n✔ todo bien');
process.exit(failures ? 1 : 0);

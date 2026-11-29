/**
 * AUDITORÍA CORRECTIVA 2026-11-29 (wee-trabajo/_auditoria-correctiva-2026-11-29/INFORME.md): que no VUELVA ninguno de los
 * fallos corregidos. Sin red, sin emulador: reglas y código leídos, y la lógica pura ejecutada.
 *
 *   A2  · los contadores de una publicación solo los justifica un voto (reglas) o el servidor (comentarios, reposts, vistas
 *         por lotes); la app ya no escribe `views`/`comments`/`reposts`; las vistas no tocan el documento del post.
 *         (La ejecución contra las reglas: contadores-rules.emulator.mjs.)
 *   M1  · el tope diario de titulares de los motores es por sección Y país (lo internacional, aparte).
 *   M5  · el vídeo de una publicación (Weël incluido) es del Storage de Weë, `isWeel` solo con vídeo, la duración la
 *         mide el servidor y lo que pasa del tope sale de Weëls.
 *   M4  · WITE no lanza FFmpeg sin comprobar antes tamaño/tipo y el cupo diario de sondas de la cuenta.
 *   M12 · existe el índice posts(userId ASC, createdAt ASC) que necesita `publicadasHoy`.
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

/* Las reglas llevan un «barra-asterisco-asterisco» dentro de comentarios de línea: se quitan solo los que empiezan una línea. */
const sinComentariosDeReglas = (t) => t.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '').replace(/^[ \t]*\/\/.*$/gm, '');
const reglas = sinComentariosDeReglas(leer('firestore.rules'));
const bloque = (desde, hasta) => reglas.slice(reglas.indexOf(desde), reglas.indexOf(hasta, reglas.indexOf(desde) + 1));

/* ── A2 · Reglas ── */
console.log('── A2 · contadores: reglas ──');
const posts = bloque('match /posts/{postId}', 'match /pollVotes/');
const caminoDeContadores = (posts.match(/\.hasOnly\(\[([^\]]*)\]\)/) || [])[1] || '';
check('A1 · por el camino de los contadores de un post solo pasan las cuatro reacciones (ni views, ni likes, ni comments, ni shares, ni reposts, ni updatedAt)',
  caminoDeContadores.replace(/\s/g, '') === "'agreementCount','disagreementCount','fireCount','laughCount'", caminoDeContadores);
check('A2 · y cuadrando con el voto de esta cuenta (antes/después del voto, en la misma escritura)',
  /reaccionesCuadranConMiVoto\(postId\)/.test(posts) && /function reaccionesCuadranConMiVoto\(postId\)[\s\S]{0,400}votes\/\$\(request\.auth\.uid \+ '_' \+ postId\)[\s\S]{0,200}votes\/\$\('hidi_' \+ request\.auth\.uid \+ '_' \+ postId\)/.test(reglas)
  && /function tipoDeVotoDespues\(ruta\) \{\s*return existsAfter\(ruta\) \? getAfter\(ruta\)/.test(reglas));
check('A3 · el autor no mueve sus contadores por el camino del dueño, y una publicación nace a cero',
  /ownsPost\(\)[\s\S]{0,400}\.hasAny\(camposDeContadoresDelPost\(\)\)/.test(posts) && /allow create:[^;]*publicacionNaceACero\(\)/.test(posts)
  && /function camposDeContadoresDelPost\(\) \{\s*return \['views', 'likes', 'comments', 'shares', 'reposts', 'agreementCount', 'disagreementCount', 'fireCount', 'laughCount'\];/.test(reglas));
const votos = bloque('match /votes/{voteId}', 'match /commentVotes/');
check('A4 · un voto no se crea, cambia ni borra sin mover su contador en la misma escritura',
  (votos.match(/laPublicacionAcompanaAlVoto\(/g) || []).length === 3 && /sinPublicacion\(resource\.data\.postId\)/.test(votos));
const votosC = bloque('match /commentVotes/{voteId}', 'match /comments/');
const comentarios = bloque('match /comments/{commentId}', 'match /postViewBatches/');
check('A5 · lo mismo en los comentarios: su voto con su contador, `likes` del servidor, nacen a cero',
  (votosC.match(/elComentarioAcompanaAlVoto\(/g) || []).length === 3 && /votosDeComentarioCuadran\(commentId\)/.test(comentarios)
  && /\.hasOnly\(\['agreementCount', 'disagreementCount'\]\)/.test(comentarios) && /comentarioNaceACero\(\)/.test(comentarios));
const lotes = bloque('match /postViewBatches/{loteId}', 'match /likes/');
check('A6 · las vistas por lotes: de quien las manda, hora del servidor, sin repetidos, ≤50, y nadie las lee',
  /request\.resource\.data\.uid == request\.auth\.uid/.test(lotes) && /createdAt == request\.time/.test(lotes)
  && /postIds\.toSet\(\)\.size\(\) == request\.resource\.data\.postIds\.size\(\)/.test(lotes) && /postIds\.size\(\) <= 50/.test(lotes)
  && /allow read, update, delete: if false;/.test(lotes));

/* ── A2 · App ── */
console.log('\n── A2 · contadores: la app ──');
const fsvc = sinComentarios(leer('services/firestoreService.ts'));
check('A7 · la app ya no escribe `views` en el documento del post: apunta la vista en la cola de lotes',
  !/views:\s*increment/.test(fsvc) && /incrementViews: async \(postId: string\): Promise<void> => \{\s*vistasService\.apuntar\(postId\);/.test(fsvc));
check('A8 · ni el contador `reposts` del original al repostear o borrar el repost', !/reposts:\s*\(originalPost/.test(fsvc) && !/reposts:\s*Math\.max/.test(fsvc));
check('A9 · ni `comments` al comentar', !/comments:\s*\(post\?\.comments/.test(sinComentarios(leer('hooks/useComentarios.ts'))));
const vistas = sinComentarios(leer('services/vistasService.ts'));
check('A10 · las vistas salen en UN documento por lote a postViewBatches, con la hora del servidor', /addDoc\(collection\(db, 'postViewBatches'\), \{ uid, postIds: lote, createdAt: serverTimestamp\(\) \}\)/.test(vistas));
const votoSvc = sinComentarios(leer('services/voteService.ts'));
check('A11 · el voto y su contador siguen yendo en el mismo lote (writeBatch), como exige la regla',
  /batch\.set\(voteRef[\s\S]{0,200}batch\.update\(postRef, \{ \[CONTADOR_DE_VOTO\[type\]\]: increment\(1\) \}\)/.test(votoSvc) && /batch\.delete\(voteRef\)/.test(votoSvc));
{
  const { crearColaDeVistas, MAXIMO_POR_LOTE } = moduloDeLaApp('utils/colaDeVistas.ts');
  const c = crearColaDeVistas();
  c.apuntar('p1'); c.apuntar('p1'); c.apuntar('p2'); c.apuntar('vista previa!'); c.apuntar('');
  const l1 = c.sacarLote();
  check('A12 · cola: una vista por publicación y sesión, solo ids con forma de id', JSON.stringify(l1) === '["p1","p2"]' && c.pendientes() === 0, JSON.stringify(l1));
  c.apuntar('p1');
  check('A13 · volver a ver lo ya contado no suma', c.pendientes() === 0);
  let lleno = false;
  for (let i = 0; i < MAXIMO_POR_LOTE; i++) lleno = c.apuntar(`q${i}`);
  check('A14 · al llegar a 50 pide mandar, y un lote nunca pasa de 50', lleno && MAXIMO_POR_LOTE === 50 && c.sacarLote().length === 50);
  c.apuntar('r1'); const l = c.sacarLote(); c.devolver(l); c.apuntar('r2');
  check('A15 · un lote que no salió vuelve a la cola sin duplicarse', JSON.stringify(c.sacarLote()) === '["r1","r2"]');
}

/* ── A2 · Servidor ── */
console.log('\n── A2 · contadores: el servidor ──');
const K = lib('social/contadores.js');
{
  const r = K.contarVistas([
    { uid: 'a', postIds: ['p1', 'p2', 'p1'] },
    { uid: 'a', postIds: ['p1'] },
    { uid: 'b', postIds: ['p1', '../x', 7] },
    { uid: '', postIds: ['p1'] },
    { uid: 'c' },
  ]);
  check('A16 · una vista por cuenta y publicación en la pasada; ids raros y lotes sin cuenta fuera', r.get('p1') === 2 && r.get('p2') === 1 && r.size === 2, JSON.stringify([...r]));
  const muchos = Array.from({ length: 30 }, (_, i) => ({ uid: 'z', postIds: [`p${i}`] }));
  check('A17 · como mucho 20 lotes de una cuenta por pasada', K.contarVistas(muchos).size === K.LOTES_POR_CUENTA_Y_PASADA && K.LOTES_POR_CUENTA_Y_PASADA === 20);
  const memoria = K.memoriaNueva();
  K.contarVistas([{ uid: 'a', postIds: ['p1'] }], 20, memoria);
  check('A18 · la memoria de la pasada vale entre páginas: la misma cuenta no vuelve a sumar', K.contarVistas([{ uid: 'a', postIds: ['p1'] }], 20, memoria).size === 0);
  check('A19 · restar no baja de cero (los contadores heredados pueden venir descuadrados)', K.restarUno(0) === 0 && K.restarUno(5) === 4 && K.restarUno(undefined) === 0 && K.restarUno('3') === 2);
  const idx = leer('functions/src/index.ts');
  check('A20 · las cinco funciones exportadas y en el mapa de despliegue (sin desplegar)',
    /export \{ alCrearComentario, alBorrarComentario, alCrearPublicacion, alBorrarPublicacion, agregarVistas \} from '\.\/social\/contadores';/.test(idx)
    && ['alCrearComentario', 'alBorrarComentario', 'alCrearPublicacion', 'alBorrarPublicacion', 'agregarVistas'].every((f) => leer('ops/despliegue/grupos.json').includes(`"funcion": "${f}"`)));
  const src = sinComentarios(leer('functions/src/social/contadores.ts'));
  check('A21 · los disparadores no reintentan (un increment repetido contaría dos veces) y la agregación va en una sola instancia',
    (src.match(/retry: false/g) || []).length === 4 && /schedule: 'every 5 minutes'[^}]*maxInstances: 1/.test(src));
}

/* ── M1 · Motores ── */
console.log('\n── M1 · tope diario por sección y país ──');
{
  const M = lib('motores/modelo.js');
  const nacional = M.leerFuente('f1', { seccion: 'mundo', medio: 'El Medio', idioma: 'es', pais: 'PE', rss: 'https://elmedio.pe/rss', dominios: ['elmedio.pe'], activa: true });
  const otroPais = M.leerFuente('f2', { seccion: 'mundo', medio: 'Otro', idioma: 'es', pais: 'MX', rss: 'https://otro.mx/rss', dominios: ['otro.mx'], activa: true });
  const intl = M.leerFuente('f3', { seccion: 'mundo', medio: 'Global', idioma: 'en', alcance: 'internacional', rss: 'https://global.com/rss', dominios: ['global.com'], activa: true });
  check('M1 · la clave del tope es sección + país; lo internacional tiene la suya (intl)',
    !!nacional && !!otroPais && !!intl && M.claveDeTopeDeFuente(nacional) === 'mundo:PE' && M.claveDeTopeDeFuente(otroPais) === 'mundo:MX' && M.claveDeTopeDeFuente(intl) === 'mundo:intl',
    [nacional, otroPais, intl].map((f) => f && M.claveDeTopeDeFuente(f)).join(','));
  check('M2 · y es la misma que sale de lo ya publicado (motor.seccion + motor.pais)', M.claveDeTope('mundo', null) === 'mundo:intl' && M.claveDeTope('mundo', 'PE') === 'mundo:PE');
  const idxM = sinComentarios(leer('functions/src/motores/index.ts'));
  check('M3 · el bucle cuenta y corta por esa clave, no por la sección sola',
    /const tope = claveDeTopeDeFuente\(fuente\);/.test(idxM) && /hoy\.get\(tope\)/.test(idxM) && /hoy\.set\(tope,/.test(idxM)
    && /claveDeTope\(motor\.seccion, motor\.pais\)/.test(idxM) && !/hoy\.get\(fuente\.seccion\.id\)/.test(idxM));
}

/* ── M12 · Índice ── */
console.log('\n── M12 · el índice de publicadasHoy ──');
{
  const ix = JSON.parse(leer('firestore.indexes.json')).indexes;
  const campos = (i) => i.fields.map((f) => `${f.fieldPath}:${f.order}`).join(',');
  check('M4 · existe posts(userId ASC, createdAt ASC) —el DESC no sirve una consulta sin orderBy— y se conserva el DESC',
    ix.some((i) => i.collectionGroup === 'posts' && campos(i) === 'userId:ASCENDING,createdAt:ASCENDING')
    && ix.some((i) => i.collectionGroup === 'posts' && campos(i) === 'userId:ASCENDING,createdAt:DESCENDING'));
  check('M5 · y la consulta es la que lo necesita', /where\('userId', '==', 'wee_motores'\)\.where\('createdAt', '>=',/.test(leer('functions/src/motores/index.ts')));
}

/* ── M5 · Weël ── */
console.log('\n── M5 · el vídeo de una publicación ──');
{
  check('W1 · al crear una publicación, el vídeo tiene que ser del Storage de Weë e isWeel solo con vídeo',
    /allow create:[^;]*videoBienFormado\(\)/.test(posts) && /function videoBienFormado\(\)[\s\S]{0,300}d\.isWeel is bool && \(d\.isWeel == false \|\| 'videoUrl' in d\)/.test(reglas)
    && /videos%2Fposts%2F'\s*\+ cara \+ '\|users%2F' \+ request\.auth\.uid \+ '\)%2F/.test(reglas) && /\^\(https:\/\/firebasestorage\[\.\]googleapis\[\.\]com\|/.test(reglas));
  check('W2 · y al cambiar videoUrl o isWeel; videoFueraDeTope es marca del servidor',
    /hasAny\(\['videoUrl', 'isWeel'\]\) \|\| videoBienFormado\(\)/.test(posts) && /!\('videoFueraDeTope' in request\.resource\.data\)/.test(reglas)
    && /'pageId', 'videoFueraDeTope'\]\)/.test(reglas));
  const st = sinComentarios(leer('storage.rules'));
  const vids = st.slice(st.indexOf('match /videos/posts/{userId}/{fileName}'), st.indexOf('match /images/communities/'));
  check('W3 · Storage: no vacío, ≤200 MB, mp4/mov y la extensión dice lo mismo que el tipo',
    /request\.resource\.size > 0/.test(vids) && /200 \* 1024 \* 1024/.test(vids)
    && /fileName\.matches\('\.\*\[\.\]mp4\$'\) && request\.resource\.contentType == 'video\/mp4'/.test(vids) && /fileName\.matches\('\.\*\[\.\]mov\$'\) && request\.resource\.contentType == 'video\/quicktime'/.test(vids));
  const K = lib('social/contadores.js');
  check('W4 · el servidor marca lo que pasa del tope (30 s + medio segundo), no lo que cabe ni lo que no se pudo medir',
    K.marcaDeDuracion(31)?.duracionSec === 31 && K.marcaDeDuracion(31).maximoSec === 30 && K.marcaDeDuracion(30.4) === null && K.marcaDeDuracion(undefined) === null && K.marcaDeDuracion(NaN) === null);
  check('W5 · y solo mide direcciones del Storage de Weë (nunca sale por la red a un host ajeno)',
    K.videoQueMedir('https://atacante.tld/v0/b/x/o/videos%2Fposts%2Fa%2F1.mp4') === null && K.videoQueMedir('http://192.168.0.2:9199/v0/b/x/o/videos%2Fposts%2Fa%2F1.mp4') === null
    && K.videoQueMedir(12) === null && K.videoQueMedir('https://res.cloudinary.com/x/v.mp4') === null);
  const src = sinComentarios(leer('functions/src/social/contadores.ts'));
  check('W6 · al publicar: mide con el FFmpeg de Weë y, si pasa, deja la marca y le quita isWeel',
    /mediosDeWee\(\)\.sondear\(url\)/.test(src) && /update\(\{ videoFueraDeTope: marca, isWeel: false \}\)/.test(src));
  const { esVisibleEnWeels } = moduloDeLaApp('utils/visibilidadDeWeels.ts');
  check('W7 · la sección Weëls no enseña lo que pasó del tope', esVisibleEnWeels({ videoUrl: 'https://x/a.mp4' }) && !esVisibleEnWeels({ videoUrl: 'https://x/a.mp4', videoFueraDeTope: { duracionSec: 41, maximoSec: 30 } }));
}

/* ── M4 · WITE ── */
console.log('\n── M4 · WITE cotizar ──');
{
  const src = sinComentarios(leer('functions/src/wite/index.ts'));
  const prep = src.slice(src.indexOf('const preparar = async'), src.indexOf('export const SERVICIO_POR_MODO'));
  const iTam = prep.indexOf('await analizarOriginal(ref.objectKey)');
  const iCupo = prep.indexOf('await reservarSonda(accountId)');
  const iSonda = prep.indexOf('medios.sondear(');
  check('M6 · antes de FFmpeg: tamaño y tipo por los metadatos, y después el cupo diario de sondas de la cuenta',
    iTam > 0 && iCupo > iTam && iSonda > iCupo, `${iTam} < ${iCupo} < ${iSonda}`);
  check('M7 · sin cupo se dice RATE_LIMITED (la app ya lo traduce: weels.witeErrLimit), sin tocar Credits',
    /rechazo\('rate_limited', \{ code: 'RATE_LIMITED' \}\)/.test(prep) && /if \(code === 'RATE_LIMITED'\) return 'weels\.witeErrLimit';/.test(leer('utils/witeTextos.ts')));
  const W = lib('wite/index.js');
  check('M8 · 30 sondas por cuenta y día', W.SONDAS_POR_CUENTA_Y_DIA === 30 && W.quedaSonda(0) && W.quedaSonda(29) && !W.quedaSonda(30) && !W.quedaSonda(31));
  check('M9 · el cupo vive en el documento del día de los límites del motor, en una transacción, sin el Credit Engine',
    /collection\('aiRateLimits'\)\.doc\(`\$\{accountId\}_\$\{dia\}`\)/.test(src) && /witeSondas: usadas \+ 1/.test(src)
    && !/creditEngine\.[a-z]+\([^)]*witeSondas/.test(src));
}

console.log(failures ? `\n✘ ${failures} fallos` : '\n✔ todo bien');
process.exit(failures ? 1 : 0);

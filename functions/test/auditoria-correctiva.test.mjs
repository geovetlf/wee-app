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
 *
 * Ronda 2 (wee-trabajo/_auditoria-correctiva-2026-11-29/ronda-2/INFORME.md), re-anclada el 2026-11-29:
 *   A-1 · el vídeo de un Weël tiene que estar en el CUBO de Weë (get-wee, wee-dev-geovet o demo-*), y http solo con demo-*
 *         (W1 cambia de forma: antes bastaba el host).
 *   M-1 · las vistas: ranuras `<uid>_<0-9>` (A6/A10 cambian), borrar con precondición ANTES de sumar, particiones en
 *         paralelo cada minuto (A21 cambia: «every 1 minutes») e índices de la cola exentos.
 *   L3/L5/L6/M2 de la ronda 1 · la carpeta de vídeos no se lista y el vídeo se borra con su publicación; WITE no toca el
 *         trabajo de otra cuenta, no sigue sin medir con FFmpeg y no cobra un resultado sin URL.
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
/*
 * Re-anclado (ronda 2 de la auditoría correctiva, A-5): el camino de las reacciones del post y su cuadre con el voto
 * (`reaccionesCuadranConMiVoto`) se RETIRAN: la app ya no escribe ningún contador del post, ni con su voto; el servidor
 * suma el voto a los fragmentos `posts/{id}/contadores` (contadores-fragmentados.test.mjs y contadores-rules.emulator.mjs).
 */
check('A1 · ya no hay camino de contadores en un post: solo el del autor, que no los toca',
  !/\.hasOnly\(\[\s*'agreementCount'/.test(posts) && !/contadorSano\(/.test(posts));
check('A2 · y el cuadre con el voto se retiró (ni la función ni su uso): el post no recibe una escritura por voto',
  !/reaccionesCuadranConMiVoto/.test(reglas) && !/laPublicacionAcompanaAlVoto/.test(reglas)
  && /function tipoDeVotoDespues\(ruta\) \{\s*return existsAfter\(ruta\) \? getAfter\(ruta\)/.test(reglas));
check('A3 · el autor no mueve sus contadores por el camino del dueño, y una publicación nace a cero',
  /ownsPost\(\)[\s\S]{0,400}\.hasAny\(camposDeContadoresDelPost\(\)\)/.test(posts) && /allow create:[^;]*publicacionNaceACero\(\)/.test(posts)
  && /function camposDeContadoresDelPost\(\) \{\s*return \['views', 'likes', 'comments', 'shares', 'reposts', 'agreementCount', 'disagreementCount', 'fireCount', 'laughCount'\];/.test(reglas));
const votos = bloque('match /votes/{voteId}', 'match /commentVotes/');
check('A4 · un voto se crea sobre una publicación que existe, sin campos de más y sin el heredado de la cara Weë (B-1)',
  /exists\(\/databases\/\$\(database\)\/documents\/posts\/\$\(request\.resource\.data\.postId\)\)/.test(votos)
  && /!exists\(\/databases\/\$\(database\)\/documents\/votes\/\$\('hidi_' \+ request\.auth\.uid \+ '_' \+ request\.resource\.data\.postId\)\)/.test(votos)
  && /keys\(\)\.hasOnly\(\['postId', 'userId', 'type', 'createdAt'\]\)/.test(votos));
const votosC = bloque('match /commentVotes/{voteId}', 'match /comments/');
const comentarios = bloque('match /comments/{commentId}', 'match /postViewBatches/');
check('A5 · lo mismo en los comentarios: su voto con su contador, `likes` del servidor, nacen a cero',
  (votosC.match(/elComentarioAcompanaAlVoto\(/g) || []).length === 3 && /votosDeComentarioCuadran\(commentId\)/.test(comentarios)
  && /\.hasOnly\(\['agreementCount', 'disagreementCount'\]\)/.test(comentarios) && /comentarioNaceACero\(\)/.test(comentarios));
const lotes = bloque('match /postViewBatches/{loteId}', 'match /likes/');
/* Re-anclado (cierre de M-1): hasta 100 ids por lote, uno por persona y minuto. */
check('A6 · las vistas por lotes: de quien las manda, hora del servidor, sin repetidos, ≤100, y nadie las lee',
  /request\.resource\.data\.uid == request\.auth\.uid/.test(lotes) && /createdAt == request\.time/.test(lotes)
  && /postIds\.toSet\(\)\.size\(\) == request\.resource\.data\.postIds\.size\(\)/.test(lotes) && /postIds\.size\(\) <= 100/.test(lotes)
  && /allow read, update, delete: if false;/.test(lotes) && /&& ranuraDeVistas\(loteId\)/.test(lotes));

/* ── A2 · App ── */
console.log('\n── A2 · contadores: la app ──');
const fsvc = sinComentarios(leer('services/firestoreService.ts'));
check('A7 · la app ya no escribe `views` en el documento del post: apunta la vista en la cola de lotes',
  !/views:\s*increment/.test(fsvc) && /incrementViews: async \(postId: string\): Promise<void> => \{\s*vistasService\.apuntar\(postId\);/.test(fsvc));
check('A8 · ni el contador `reposts` del original al repostear o borrar el repost', !/reposts:\s*\(originalPost/.test(fsvc) && !/reposts:\s*Math\.max/.test(fsvc));
check('A9 · ni `comments` al comentar', !/comments:\s*\(post\?\.comments/.test(sinComentarios(leer('hooks/useComentarios.ts'))));
const vistas = sinComentarios(leer('services/vistasService.ts'));
check('A10 · las vistas salen en UN documento por lote a postViewBatches/<uid>_<ranura>, con la hora del servidor (ronda 2: ya no addDoc)',
  /setDoc\(doc\(db, 'postViewBatches', id\), \{ uid, postIds: lote, createdAt: serverTimestamp\(\) \}\)/.test(vistas) && !/addDoc\(/.test(vistas)
  && /const id = idDelLoteDeVistas\(uid, ranura\);/.test(vistas));
const votoSvc = sinComentarios(leer('services/voteService.ts'));
/* Re-anclado (ronda 2, A-5): votar ya NO va en un lote con el post; es escribir solo el voto. */
const votar = votoSvc.slice(votoSvc.indexOf('vote: async'), votoSvc.indexOf('voteAgree: async'));
const quitar = votoSvc.slice(votoSvc.indexOf('removeVote: async'), votoSvc.indexOf('getUserVote: async'));
check('A11 · votar y quitar el voto escriben SOLO el voto (ni lote ni increment sobre el post)',
  /setDoc\(voteRef, \{ postId, userId, type, createdAt: Timestamp\.now\(\) \}\)/.test(votar) && /updateDoc\(voteRef, \{ type, createdAt: Timestamp\.now\(\) \}\)/.test(votar)
  && /deleteDoc\(voteRef\)/.test(quitar) && ![votar, quitar].some((b) => /postRef|increment\(|writeBatch|batch\./.test(b)));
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
  /* Re-anclado (cierre de M-1): 100 por lote. */
  check('A14 · al llegar a 100 pide mandar, y un lote nunca pasa de 100', lleno && MAXIMO_POR_LOTE === 100 && c.sacarLote().length === 100);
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
  /* Re-anclado (ronda 2, A-5): ya no se resta sobre el post; lo enseñado (post + fragmentos) no baja de cero. */
  const F = lib('social/fragmentos.js');
  const t = F.totalesDeLaPublicacion({ comments: 1, reposts: '2' }, [{ comments: -3 }, { reposts: -1 }]);
  check('A19 · lo que se enseña no baja de cero (los contadores heredados pueden venir descuadrados)', t.comments === 0 && t.reposts === 1 && t.fireCount === 0, JSON.stringify(t));
  const idx = leer('functions/src/index.ts');
  /* Re-anclada el 2026-12-13 (opción C del dueño): las cinco salen de `no_se_despliegan` y pasan a su primer despliegue
     declarado, `c2-contadores`, que va SOLO y antes de las reglas de main. Sigue exigiendo que estén decididas en el mapa.
     Re-anclada otra vez (ronda 2, A-5 y B-3; integracion/lanzamiento): + alEscribirVoto y medirVideoPublicado, sin desplegar
     (en `no_se_despliegan`). */
  const gruposA20 = JSON.parse(leer('ops/despliegue/grupos.json'));
  const c2 = (gruposA20.primeros_despliegues || []).find((g) => g.id === 'c2-contadores');
  check('A20 · las siete funciones exportadas y en el mapa de despliegue (cinco en el primer despliegue c2-contadores; alEscribirVoto y medirVideoPublicado en su primer despliegue b3-3-contadores-voto, paquete B3 del dueño 2026-12-14)',
    /export \{ alEscribirVoto, alCrearComentario, alBorrarComentario, alCrearPublicacion, medirVideoPublicado, alBorrarPublicacion, agregarVistas \} from '\.\/social\/contadores';/.test(idx)
    && !!c2 && ['alCrearComentario', 'alBorrarComentario', 'alCrearPublicacion', 'alBorrarPublicacion', 'agregarVistas'].every((f) => c2.funciones.includes(f)
      && !gruposA20.no_se_despliegan.some((n) => n.funcion === f))
    && ['alEscribirVoto', 'medirVideoPublicado'].every((f) => (gruposA20.primeros_despliegues || []).some((g) => g.id === 'b3-3-contadores-voto' && g.funciones.length === 2 && g.funciones.includes(f))
      && !gruposA20.no_se_despliegan.some((n) => n.funcion === f)));
  const src = sinComentarios(leer('functions/src/social/contadores.ts'));
  /* Re-anclado (ronda 2, B-2): reintentan porque ahora son idempotentes por event.id; solo la medición de FFmpeg no reintenta. */
  check('A21 · los disparadores de contadores reintentan (idempotentes), FFmpeg no, y la agregación va en una sola instancia',
    /retry: true,/.test(src) && (src.match(/retry: false/g) || []).length === 1 && /medirVideoPublicado = onDocumentCreated\(\s*\{[\s\S]{0,120}?retry: false/.test(src)
    && /schedule: 'every 1 minutes'[^}]*maxInstances: 1/.test(src));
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
    && /videos%2Fposts%2F'\s*\+ cara \+ '\|users%2F' \+ request\.auth\.uid \+ '\)%2F/.test(reglas)
    && reglas.includes("'^(https://firebasestorage[.]googleapis[.]com/v0/b/(get-wee|wee-dev-geovet|demo-[a-z0-9-]+)[.](firebasestorage[.]app|appspot[.]com)|http://"));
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

/* ── Ronda 2 · A-1 · el cubo del vídeo ── */
console.log('\n── Ronda 2 · A-1 · el vídeo es del cubo de Weë ──');
{
  const funcion = reglas.slice(reglas.indexOf('function videoDelStorageDeWee(url, cara)'), reglas.indexOf('function videoBienFormado()'));
  const expr = (funcion.match(/url\.matches\('([^']+)'/) || [])[1];
  const re = expr ? new RegExp(`${expr}ana|users%2Fana)%2F[^/?#]+([?][^#]*)?$`) : null;
  const pasa = (u) => !!re && re.test(u);
  check('R2-1 · un cubo ajeno de firebasestorage.googleapis.com ya no pasa (el servidor no lo mediría)',
    !pasa('https://firebasestorage.googleapis.com/v0/b/atacante.appspot.com/o/videos%2Fposts%2Fana%2F1.mp4?alt=media'));
  check('R2-2 · http (LAN o localhost) solo con un cubo demo-*, que no existe en producción',
    !pasa('http://192.168.1.1/v0/b/get-wee.appspot.com/o/videos%2Fposts%2Fana%2F1.mp4') && !pasa('http://localhost:9199/v0/b/get-wee.firebasestorage.app/o/videos%2Fposts%2Fana%2F1.mp4')
    && pasa('http://127.0.0.1:9199/v0/b/demo-wee.appspot.com/o/videos%2Fposts%2Fana%2F1.mp4'));
  check('R2-3 · CONTROL: producción, dev y demo con su dominio de cubo; un cubo que solo EMPIEZA igual, no',
    pasa('https://firebasestorage.googleapis.com/v0/b/get-wee.firebasestorage.app/o/videos%2Fposts%2Fana%2F1.mp4?alt=media&token=t')
    && pasa('https://firebasestorage.googleapis.com/v0/b/wee-dev-geovet.firebasestorage.app/o/users%2Fana%2F1.mp4')
    && pasa('https://firebasestorage.googleapis.com/v0/b/demo-wee.appspot.com/o/videos%2Fposts%2Fana%2F1.mp4')
    && !pasa('https://firebasestorage.googleapis.com/v0/b/get-wee.firebasestorage.app.atacante.tld/o/videos%2Fposts%2Fana%2F1.mp4'));
}

/* ── Ronda 2 · M-1 · vistas ── */
console.log('\n── Ronda 2 · M-1 · vistas: idempotentes y a escala ──');
{
  const src = sinComentarios(leer('functions/src/social/contadores.ts'));
  const ag = src.slice(src.indexOf('export const agregarLotesDeVistas'), src.indexOf('export const agregarVistas'));
  const iBorrar = ag.indexOf('borrador.delete(d.ref, { lastUpdateTime: d.updateTime })');
  const iContar = ag.indexOf('snap.docs.filter((d) => borrados.has(d.id))');
  const iSumar = ag.indexOf('FieldValue.increment(n)');
  check('R2-4 · se borra con la precondición de cuando se leyó, y solo se cuenta lo que se borró de verdad',
    iBorrar > 0 && iContar > iBorrar && /\.then\(\(\) => \{ borrados\.add\(d\.id\); \}\)/.test(ag) && /await borrador\.close\(\);/.test(ag), `${iBorrar} · ${iContar}`);
  check('R2-5 · y se suma DESPUÉS, juntado por publicación (una escritura por post cada pocos segundos), sin reintentar una precondición fallida',
    iSumar > 0 && /pendiente\.set\(postId, \(pendiente\.get\(postId\) \?\? 0\) \+ n\)/.test(ag) && /e\.code !== PRECONDICION_FALLIDA/.test(src) && /CADA_CUANTO_SE_SUMA_MS = 5_000/.test(src));
  check('R2-6 · por particiones de id en paralelo, ordenadas por id (no por createdAt) y con presupuesto de tiempo',
    /Promise\.all\(rangos\.map\(/.test(ag) && /orderBy\(FieldPath\.documentId\(\)\)/.test(ag) && !/orderBy\('createdAt'\)/.test(src) && /while \(Date\.now\(\) < fin\)/.test(ag));
  const rangos = K.rangosDeParticion(16);
  const cubre = (id) => rangos.filter((r) => (r.desde === null || id >= r.desde) && (r.hasta === null || id < r.hasta)).length === 1;
  check('R2-7 · las 16 particiones cubren cualquier id exactamente una vez (uids, ids heredados al azar y raros)',
    rangos.length === 16 && rangos[0].desde === null && rangos[15].hasta === null
    && ['0abc_1', 'Zed_9', 'zzzz_0', 'A', 'a', '9', '_raro', '~', 'mXyZ_3', ''].every(cubre)
    && rangos.every((r, i) => i === 0 || r.desde === rangos[i - 1].hasta));
  const m = K.memoriaNueva();
  K.contarVistas([{ uid: 'a', postIds: ['p1'] }, { uid: 'b', postIds: ['p1'] }], 20, m);
  const podada = K.podarMemoria(m, 'b');
  check('R2-8 · la memoria se poda a la última cuenta de la página (no crece con la pasada) y sigue sin repetir su vista',
    podada.vistas.size === 1 && podada.lotesDe.get('b') === 1 && !podada.lotesDe.has('a') && K.contarVistas([{ uid: 'b', postIds: ['p1'] }], 20, podada).size === 0);
  const ix = JSON.parse(leer('firestore.indexes.json'));
  check('R2-9 · la cola no indexa createdAt (punto caliente monótono), ni uid, ni postIds',
    ['createdAt', 'uid', 'postIds'].every((f) => ix.fieldOverrides.some((o) => o.collectionGroup === 'postViewBatches' && o.fieldPath === f && Array.isArray(o.indexes) && o.indexes.length === 0)));
  const svc = moduloDeLaApp('services/vistasService.ts', { 'react-native': { AppState: { addEventListener() {} } }, '../config/firebase': {}, 'firebase/firestore': {}, '../utils/colaDeVistas': { crearColaDeVistas: () => ({}) } });
  check('R2-10 · la app usa sus diez ranuras, las mismas que deja la regla',
    svc.RANURAS_DE_VISTAS === 10 && K.RANURAS_POR_CUENTA === 10 && svc.idDelLoteDeVistas('u1', 0) === 'u1_0' && svc.idDelLoteDeVistas('u1', 13) === 'u1_3' && svc.idDelLoteDeVistas('u1', -1) === 'u1_9'
    && (bloque('function ranuraDeVistas(loteId)', 'match /postViewBatches/').match(/request\.auth\.uid \+ '_[0-9]'/g) || []).length === 10);
}

/* ── Ronda 1 · L3 · el vídeo de una publicación ── */
console.log('\n── L3 · la carpeta de vídeos no se lista y el vídeo se va con su publicación ──');
{
  const st = sinComentarios(leer('storage.rules'));
  const vids = st.slice(st.indexOf('match /videos/posts/{userId}/{fileName}'), st.indexOf('match /images/communities/'));
  check('L3-1 · get público, list cerrado', /allow get: if true;/.test(vids) && /allow list: if false;/.test(vids) && !/allow read: if true;/.test(vids));
  const antes = process.env.STORAGE_BUCKET;
  process.env.STORAGE_BUCKET = 'demo-wee.appspot.com';
  const WEE = 'https://firebasestorage.googleapis.com/v0/b/demo-wee.appspot.com/o/';
  check('L3-2 · solo se borra el vídeo de esa publicación: cubo de Weë, videos/posts/<autor>/<archivo>; nunca un host ni un cubo ajeno',
    K.videoQueBorrar(`${WEE}videos%2Fposts%2Fana%2F1-a.mp4?alt=media&token=t`, 'ana') === 'videos/posts/ana/1-a.mp4'
    && K.videoQueBorrar(`${WEE}videos%2Fposts%2Fbea%2F1-a.mp4`, 'ana') === null
    && K.videoQueBorrar(`${WEE}users%2Fana%2Fai-generations%2F1.mp4`, 'ana') === null
    && K.videoQueBorrar(`${WEE}videos%2Fposts%2Fana%2F..%2F1.mp4`, 'ana') === null
    && K.videoQueBorrar('https://atacante.tld/v0/b/x/o/videos%2Fposts%2Fana%2F1.mp4', 'ana') === null
    && K.videoQueBorrar('https://firebasestorage.googleapis.com/v0/b/otro.appspot.com/o/videos%2Fposts%2Fana%2F1.mp4', 'ana') === null
    && K.videoQueBorrar(12, 'ana') === null && K.videoQueBorrar('x', 12) === null);
  if (antes === undefined) delete process.env.STORAGE_BUCKET; else process.env.STORAGE_BUCKET = antes;
  const src = sinComentarios(leer('functions/src/social/contadores.ts'));
  const al = src.slice(src.indexOf('export const videoQueBorrar'));
  check('L3-3 · solo videos/posts/<autor de la publicación>/<archivo> (nunca users/ ni la carpeta de otra cara)',
    /partes\[0\] !== 'videos' \|\| partes\[1\] !== 'posts' \|\| partes\[2\] !== autor/.test(al) && /partes\.length !== 4/.test(al));
  check('L3-4 · y solo si ninguna otra publicación usa esa dirección; borrar es idempotente',
    /where\('videoUrl', '==', datos\.videoUrl\)\.limit\(1\)/.test(al) && /\.delete\(\{ ignoreNotFound: true \}\)/.test(al) && al.indexOf("where('videoUrl'") < al.indexOf('.delete({'));
}

/* ── Ronda 1 · L5, M2 y L6 · WITE ── */
console.log('\n── L5 · M2 · L6 · WITE ──');
{
  const src = sinComentarios(leer('functions/src/wite/index.ts'));
  const W = lib('wite/index.js');
  check('L5-1 · el trabajo que ya existía con ese id solo vale si es de la MISMA cuenta (en los tres caminos)',
    (src.match(/if \(!esDeLaCuenta\(creado, accountId\)\) return rechazo\('bad_request'\);/g) || []).length === 3
    && W.esDeLaCuenta({ accountId: 'a' }, 'a') && !W.esDeLaCuenta({ accountId: 'b' }, 'a') && !W.esDeLaCuenta({}, 'a') && !W.esDeLaCuenta(null, 'a'));
  const iAjena = src.indexOf("if (!esDeLaCuenta(creado, accountId)) return rechazo('bad_request');");
  check('L5-2 · y se comprueba ANTES de poder cerrar el trabajo como abandonado', iAjena > 0 && iAjena < src.indexOf("await fallar(jobId, 'TIMEOUT', 'abandoned')"));
  const prep = src.slice(src.indexOf('const preparar = async'), src.indexOf('export const SERVICIO_POR_MODO'));
  check('M2-1 · sin medida de FFmpeg no se cotiza ni se cobra: nunca la duración declarada',
    /if \(!sonda \|\| typeof sonda\.duracionSec !== 'number' \|\| !Number\.isFinite\(sonda\.duracionSec\)\) return \{ ok: false, r: rechazo\('needs_video', \{ code: 'NOT_MEASURED' \}\) \};/.test(prep)
    && !/peticion\.sourceDurationSec/.test(prep));
  check('L6-1 · un resultado sin URL no se cobra: imagen, animación y WaveSpeed lanzan antes de cobrar, y el catch devuelve',
    (src.match(/if \(!url\) throw new EngineError\('GENERATION_FAILED'\);/g) || []).length === 2 && /if \(!result\.output\.url\) throw new EngineError\('GENERATION_FAILED'\);/.test(src)
    /* Re-anclado (M-3, 2026-12-13): el cobro de WaveSpeed ya no es `const cobrado = Math.min(spend.amount…` sino `cobroDeLaReserva(spend.amount…)` (2× lo real medido, nunca más de lo reservado). Lo que se vigila es lo mismo: que sin URL se lanza ANTES de cobrar. */
    && src.indexOf("if (!result.output.url) throw new EngineError('GENERATION_FAILED');") > 0
    && src.indexOf("if (!result.output.url) throw new EngineError('GENERATION_FAILED');") < src.indexOf('= cobroDeLaReserva(spend.amount'));
  /*
   * PENDIENTE (no se toca aquí): el vídeo de Seedance de WITE va por la puerta del vídeo (`creator/video.ts`,
   * `generateVideo`), que completa el cobro antes de devolver y no mira la URL. Esa rama está fijada byte a byte por
   * video-asincrono (H1) y puente-pre-f1d, que hoy edita el agente del Credit Engine: se cierra con él.
   */
}

/* ── Ronda 2 · endurecimiento antes de WITE: L1, L2, L4, L5 (id ligado a la cuenta) y M-3 ── */
console.log('\n── Ronda 2 · L1 · L2 · L4 · L5 · M-3 ──');
{
  /* L1 · la imagen del feed, solo de hosts declarados por Weë para esa fuente. */
  const MM = lib('motores/modelo.js');
  const f = { dominios: ['elpais.com'], dominiosDeImagen: ['imagenes.example-cdn.com'] };
  check('L1-1 · imagen del dominio del medio o de un subdominio suyo: se guarda', MM.imagenPermitida('https://static.elpais.com/a.jpg', f) === 'https://static.elpais.com/a.jpg');
  check('L1-2 · imagen de un host de imagen declarado: se guarda', MM.imagenPermitida('https://imagenes.example-cdn.com/x.webp', f) === 'https://imagenes.example-cdn.com/x.webp');
  check('L1-3 · imagen de cualquier otro host (píxel de rastreo): null', MM.imagenPermitida('https://rastreo.example.net/p.gif', f) === null && MM.imagenPermitida('https://elpais.com.rastreo.net/p.gif', f) === null);
  check('L1-4 · http o vacía: null', MM.imagenPermitida('http://static.elpais.com/a.jpg', f) === null && MM.imagenPermitida(null, f) === null && MM.imagenPermitida('', f) === null);
  check('L1-5 · leerFuente lee `dominiosDeImagen` (solo dominios con forma) y la publicación pasa por imagenPermitida',
    /imagen: imagenPermitida\(e\.imagen, fuente\)/.test(leer('functions/src/motores/modelo.ts'))
    && /dominiosDeImagen: Array\.isArray\(f\.dominiosDeImagen\)/.test(leer('scripts/motores-cargar-fuentes.mjs')));

  /* L2 · fetchText ya no sigue redirecciones a ciegas. */
  const H = lib('engine/http.js');
  const ini = 'https://feeds.elpais.com/rss.xml';
  check('L2-1 · redirección al mismo host: se sigue', H.destinoDeRedireccion(ini, '/otro.xml', ini) === 'https://feeds.elpais.com/otro.xml');
  check('L2-2 · redirección a otro host sin permiso: no', H.destinoDeRedireccion(ini, 'https://169.254.169.254/latest', ini) === null && H.destinoDeRedireccion(ini, 'https://malo.example.com/x', ini) === null);
  check('L2-3 · redirección a http (bajada de protocolo): no', H.destinoDeRedireccion(ini, 'http://feeds.elpais.com/rss.xml', ini) === null);
  check('L2-4 · con hostsPermitidos, solo esos (y sus subdominios)', H.destinoDeRedireccion(ini, 'https://www.elpais.com/rss', ini, ['elpais.com']) === 'https://www.elpais.com/rss' && H.destinoDeRedireccion(ini, 'https://otro.com/rss', ini, ['elpais.com']) === null);
  check('L2-5 · sin Location: no', H.destinoDeRedireccion(ini, null, ini) === null);
  // Sin quitar comentarios: la cabecera Accept lleva «asterisco-barra-asterisco» y el recorte ingenuo se la comería.
  const http = leer('functions/src/engine/http.ts');
  const ft = http.slice(http.indexOf('export async function fetchText'));
  check('L2-6 · fetchText pide redirect: manual, con tope de saltos, y no usa follow', /redirect: 'manual'/.test(ft) && !/redirect: 'follow'/.test(ft.slice(0, ft.indexOf('\nexport ') > 0 ? ft.indexOf('\nexport ') : undefined)) && /saltos < MAX_REDIRECCIONES/.test(ft) && H.MAX_REDIRECCIONES === 3);
  const mi = leer('functions/src/motores/index.ts');
  check('L2-7 · los motores pasan los hosts permitidos (feed: su host + dominios; página: dominios)',
    /descargar\(fuente\.rss, \[new URL\(fuente\.rss\)\.hostname\.toLowerCase\(\), \.\.\.fuente\.dominios\]\)/.test(mi) && /pagina\(entrada\.url, fuente\.dominios\)/.test(mi));

  /* L4 · cupo de Storage por cuenta. */
  const C = lib('storage/cupoModelo.js');
  check('L4-1 · cuentan las carpetas que la persona escribe y pesan; el resto no',
    C.rutaConCupo('videos/posts/hidi_abc/v.mp4')?.carpeta === 'videos-publicaciones' && C.rutaConCupo('videos/posts/hidi_abc/v.mp4')?.esLaCuenta === false
    && C.rutaConCupo('users/u1/identity-sources/a.mp4')?.propietario === 'u1' && C.rutaConCupo('users/u1/identity-sources/a.mp4')?.esLaCuenta === true
    && C.rutaConCupo('users/u1/creator-inputs/f.jpg')?.carpeta === 'entradas-weeai' && C.rutaConCupo('images/posts/u1/f.jpg')?.carpeta === 'imagenes-publicaciones'
    && C.rutaConCupo('users/u1/character-material/x.pdf') === null && C.rutaConCupo('videos/posts/a/b/c.mp4') === null && C.rutaConCupo(7) === null);
  const cupo = C.cupoDeStorage({});
  check('L4-2 · cupo por defecto 10 GB y 5 000 archivos; configurable y con límites', cupo.bytes === 10 * 1024 * C.MB && cupo.archivos === 5000
    && C.cupoDeStorage({ WEE_STORAGE_CUPO_MB: '500', WEE_STORAGE_CUPO_ARCHIVOS: '20' }).bytes === 500 * C.MB && C.cupoDeStorage({ WEE_STORAGE_CUPO_MB: '1' }).bytes === cupo.bytes);
  check('L4-3 · cabe / no cabe (por bytes y por número de archivos)', C.cabeEnElCupo({ bytes: 0, archivos: 0 }, 100, { bytes: 100, archivos: 1 })
    && !C.cabeEnElCupo({ bytes: 1, archivos: 0 }, 100, { bytes: 100, archivos: 5 }) && !C.cabeEnElCupo({ bytes: 0, archivos: 1 }, 1, { bytes: 100, archivos: 1 }) && !C.cabeEnElCupo({ bytes: 0, archivos: 0 }, NaN, cupo));
  const cs = sinComentarios(leer('functions/src/storage/cupo.ts'));
  check('L4-4 · el disparador comprueba y suma en UNA transacción, es idempotente (apunte por objeto) y borra lo que no cabe',
    /runTransaction/.test(cs) && /if \(a\.exists\) return true;/.test(cs) && /tx\.create\(apunte/.test(cs) && /if \(!cabeEnElCupo\(actual, bytes, cupo\)\) return false;/.test(cs) && /\.file\(ruta\)\.delete\(\{ ignoreNotFound: true \}\)/.test(cs));
  check('L4-5 · el cupo es de la carpeta (cuenta o cara de la sesión), sin deducir la cuenta del prefijo; al borrar se resta', !/cuentaDeIdentidadLeida|replace\(\/\^hidi_/.test(cs) && /onObjectDeleted/.test(cs) && /increment\(-bytes\)/.test(cs));

  /* L5 · el id del trabajo de WITE lleva la cuenta. */
  const WM = lib('wite/modelo.js');
  check('L5-3 · el mismo requestId en dos cuentas es OTRO trabajo (y otro original): no se puede nombrar un trabajo ajeno',
    WM.idDelTrabajo('acct1', 'peticion_0001') !== WM.idDelTrabajo('acct2', 'peticion_0001') && WM.idDelOriginal('acct1', 'peticion_0001') !== WM.idDelOriginal('acct2', 'peticion_0001')
    && WM.FORMA_DE_JOB_ID.test(WM.idDelTrabajo('acct1', 'peticion_0001')) && !WM.idDelTrabajo('acct1', 'peticion_0001').includes('acct1'));
  check('L5-4 · la forma del jobId acepta el de ahora y el de antes (de quién es lo dice accountId), y nada más', WM.FORMA_DE_JOB_ID.test('wite_demo12345') && !WM.FORMA_DE_JOB_ID.test('wite_../x') && !WM.FORMA_DE_JOB_ID.test('otro_demo12345'));
  const ws = sinComentarios(leer('functions/src/wite/index.ts'));
  check('L5-5 · los tres caminos crean el trabajo con idDelTrabajo(accountId, …)', (ws.match(/idDelTrabajo\(accountId, /g) || []).length === 3 && !/idDelTrabajo\((peticion\.requestId|req)\)/.test(ws));

  /* M-3 · WaveSpeed: lo real medido, nunca por debajo de 2× el coste real. */
  const W = lib('wite/index.js');
  check('M3-1 · se factura la mayor duración medida (original o resultado)', W.segundosFacturables(8, 9.4) === 9.4 && W.segundosFacturables(8, null) === 8 && W.segundosFacturables(8, 2) === 8 && W.segundosFacturables(8, NaN) === 8);
  check('M3-2 · se cobra lo real (2× el coste) si cabe en lo reservado; si no cabe, lo reservado y se avisa', JSON.stringify(W.cobroDeLaReserva(10, 7)) === '{"cobrado":7,"insuficiente":false}' && JSON.stringify(W.cobroDeLaReserva(10, 12)) === '{"cobrado":10,"insuficiente":true}');
  check('M3-3 · la reserva lleva holgura sobre lo medido para poder cobrar 2× lo real', W.HOLGURA_DE_MEDIDA_SEC >= 1 && /costeDeWaveSpeed\(modelId, duracionSec \+ HOLGURA_DE_MEDIDA_SEC,/.test(ws));
  const tw = ws.slice(ws.indexOf('const transformarPorWaveSpeed'), ws.indexOf('export const SERVICIO_POR_MODO') > ws.indexOf('const transformarPorWaveSpeed') ? ws.indexOf('export const SERVICIO_POR_MODO') : undefined);
  check('M3-4 · al terminar se MIDE el resultado y el coste real es el mayor entre el del adaptador y el de lo medido',
    /medios\.sondear\(result\.output\.url\)/.test(tw) && /Math\.max\(Number\(result\.costUSD\) \|\| 0, costeDeWaveSpeed\(p\.modelId, facturables,/.test(tw) && /cobroDeLaReserva\(spend\.amount, creditosDeUnCoste\(p\.service as CreditService, costeReal, settings\)\)/.test(tw)
    && /if \(insuficiente\) await alertarCoste\(/.test(tw));
  check('M3-5 · sin medida del original no se cotiza (sigue M2-1) y el adaptador rechaza sin duración', /falta la duración medida del vídeo/.test(leer('functions/src/engine/providers/wavespeed.ts')));
}

console.log(failures ? `\n✘ ${failures} fallos` : '\n✔ todo bien');
process.exit(failures ? 1 : 0);

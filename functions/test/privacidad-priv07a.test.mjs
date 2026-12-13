/*
 * PRIV-07A — NADIE DE FUERA PUEDE UNIR UN PERFIL WEË CON SU PERFIL REAL (decisión del dueño, 2026-11-27).
 *
 * El hallazgo P0-2 de la auditoría UX (QA-02): el alter ego de una cuenta se podía relacionar desde fuera con su
 * Perfil Real. Esta suite falla si vuelve cualquiera de los caminos que se cerraron sin migración, y ejecuta la lógica
 * de la migración preparada (que NO se ejecuta aquí ni en ningún sitio sin autorización). Sin emuladores ni red:
 * fuentes y funciones puras. La parte de reglas ejecutada contra el emulador está en
 * `privacidad-priv07a-rules.emulator.mjs`. Plan: docs/PRIV-07A-MIGRACION.md.
 *
 *   A · Votos, votos de comentarios y «me gusta» solo los lee su dueño (y no se puede sondear si otro votó).
 *   B · El cliente no deja medios de la carpeta de la CUENTA en lo que firma un Perfil Weë.
 *   C · `utils/medioDeLaCara.ts`, ejecutado.
 *   D · La migración: lo que decide, ejecutado.
 *   E · La migración no se ejecuta sola ni contra producción sin tres banderas.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(here, '../..');
const leer = (p) => fs.readFileSync(path.resolve(RAIZ, p), 'utf8');
const existe = (p) => fs.existsSync(path.resolve(RAIZ, p));
const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

let fallos = 0;
const check = (nombre, ok, detalle = '') => {
  if (!ok) fallos++;
  console.log(`${ok ? '✔' : '✘'} ${nombre}${!ok && detalle ? ` — ${detalle}` : ''}`);
};

/* ── A · Reglas ─────────────────────────────────────────────────────────── */
const { normalizarReglas, MARCA_INICIO, MARCA_FIN } = await import(pathToFileURL(path.resolve(RAIZ, 'ops/despliegue/cierre-users.mjs')).href);
const crudas = leer('firestore.rules');
const norm = normalizarReglas(crudas);
check('A0) las reglas se leen sin ambigüedad', norm.ok, norm.motivo);
const R = norm.ok ? norm.texto : '';

/** El cuerpo de `match /<col>/{...} {` hasta su llave de cierre, sin comentarios. */
const bloque = (col) => {
  const i = R.search(new RegExp(`match /${col}/\\{[^}]+\\} \\{`));
  if (i < 0) return '';
  let n = 0;
  for (let j = R.indexOf('{', R.indexOf('} {', i) + 1); j < R.length; j++) {
    if (R[j] === '{') n++;
    else if (R[j] === '}' && --n === 0) return R.slice(i, j + 1);
  }
  return '';
};
for (const [col, prefijo] of [['votes', ''], ['commentVotes', 'comment_'], ['likes', '']]) {
  const b = bloque(col);
  check(`A1) ${col}: ya no se lee con «if true»`, b && !/allow (read|get|list)\s*:\s*if true\s*;/.test(b));
  check(`A2) ${col}: get solo el propio (leoMiVoto con «${prefijo}»)`, new RegExp(`allow get: if leoMiVoto\\(\\w+, '${prefijo}'\\);`).test(b));
  check(`A3) ${col}: list solo de las identidades de la sesión`, /allow list: if listoMisVotos\(\);/.test(b));
}
const fnVoto = (R.match(/function leoMiVoto\(idDelVoto, prefijo\) \{[\s\S]*?\n    \}/) || [''])[0];
check('A4) un voto que existe: solo si su userId es una identidad de la sesión',
  /resource != null && resource\.data\.get\('userId', ''\) in misIdentidadesHeredadas\(\)/.test(fnVoto));
check('A5) uno que no existe: solo con el id que esta sesión escribiría (sin sondear votos ajenos)',
  /resource == null && \(idDelVoto\.matches\(prefijo \+ request\.auth\.uid \+ '_\.\+'\)/.test(fnVoto)
  && /idDelVoto\.matches\(prefijo \+ 'hidi_' \+ request\.auth\.uid \+ '_\.\+'\)/.test(fnVoto));
check('A6) listar exige identidades de la sesión', /function listoMisVotos\(\) \{\s*return isAuthenticated\(\) && resource\.data\.get\('userId', ''\) in misIdentidadesHeredadas\(\);/.test(R));
check('A7) la escritura sigue siendo UN voto por cuenta (no se reabre el doble voto)',
  /voteId == request\.auth\.uid \+ '_' \+ request\.resource\.data\.postId/.test(bloque('votes'))
  && /voteId == 'comment_' \+ request\.auth\.uid \+ '_' \+ request\.resource\.data\.commentId/.test(bloque('commentVotes')));
check('A8) el diario de la migración (correspondencia y respaldo) no lo lee ni escribe ningún cliente',
  /match \/identityMigrations\/\{cuenta\} \{\s*allow read, write: if false;\s*match \/\{documento=\*\*\} \{\s*allow read, write: if false;/.test(R));
/* Re-anclado el 2026-12-12 (cierre/users-privado): el cierre de `users` ya está en firestore.rules; su publicación la vigila users-fases. */
check('A9) el cierre de `users` sigue en su bloque vigilado (marcas presentes; publicarlo exige las tres condiciones de cierreDeUsers)', crudas.includes(MARCA_INICIO) && crudas.includes(MARCA_FIN));

/* ── B · Cliente ────────────────────────────────────────────────────────── */
const PERFIL_AJENO = sinComentarios(leer('screens/UserProfileScreen.tsx'));
check('B1) el perfil ajeno no lee «me gusta» ni tiene esa pestaña', !/likesService|getUserLikedPosts|userLikedPosts|renderTabButton\('likes'/.test(PERFIL_AJENO));
const MI_PERFIL = sinComentarios(leer('screens/ProfileScreen.tsx'));
check('B2) mi perfil sube avatar y portada a la carpeta de la cara activa',
  /uploadProfileImageFromUri\(avatarData\.uri, userProfile\?\.uid \|\| user\.uid\)/.test(MI_PERFIL)
  && /uploadBannerImageFromUri\(result\.assets\[0\]\.uri, userProfile\?\.uid \|\| user\.uid\)/.test(MI_PERFIL));
check('B3) la imagen de un comentario sube a la carpeta de la cara que comenta',
  /uploadCommentImage\(blob, userProfile\?\.uid \|\| user\.uid\)/.test(sinComentarios(leer('hooks/useComentarios.ts'))));
const PUBLICAR = sinComentarios(leer('hooks/useCrearPublicacion.ts'));
check('B4) publicar un resultado de Weë AI con un Perfil Weë lo rehospeda en la carpeta de la cara',
  /if \(hayQueRehospedar\(url, quien\.uid, user\.uid\)\)/.test(PUBLICAR)
  && /uploadPostVideoFromUri\(url, quien\.uid\)/.test(PUBLICAR) && /uploadPostImageFromUri\(url, quien\.uid\)/.test(PUBLICAR)
  && /imageUrls: esVideo \? \[\] : \[url\]/.test(PUBLICAR) && /videoUrl: url/.test(PUBLICAR) && !/resultado\.url\]/.test(PUBLICAR));
const COMPOSITOR = sinComentarios(leer('screens/CreateScreen.tsx'));
check('B5) el compositor rehospeda el material de «Mis creaciones» cuando firma un Perfil Weë',
  /if \(media\.assetId && !hayQueRehospedar\(media\.uri, userProfile\?\.uid, user\.uid\)\)/.test(COMPOSITOR)
  && /hayQueRehospedar\(media\.uri, userProfile\?\.uid, user\.uid\)\s*\?\s*\(await uploadPostImageFromUri\(media\.uri, userProfile!\.uid\)\)\.fullSize/.test(COMPOSITOR));
/* Ninguna subida PÚBLICA con la cuenta a pelo, salvo el onboarding (que crea el Perfil Real: su carpeta es la de la cuenta). */
const SUBIDAS = /(uploadPostImage|uploadPostImageFromUri|uploadPostVideo|uploadPostVideoFromUri|uploadCommentImage|uploadCommunityImage|uploadProfileImageFromUri|uploadBannerImageFromUri)\([^)]*,\s*user\.uid\s*[,)]/;
const carpetas = ['screens', 'components', 'hooks', 'contexts'];
const archivos = carpetas.flatMap((c) => fs.readdirSync(path.resolve(RAIZ, c), { recursive: true })
  .map((f) => `${c}/${String(f).split(path.sep).join('/')}`).filter((f) => /\.tsx?$/.test(f)));
const conCuenta = archivos.filter((f) => f !== 'screens/OnboardingScreen.tsx' && SUBIDAS.test(sinComentarios(leer(f))));
check('B6) ninguna subida pública firmada por una cara usa la carpeta de la cuenta', conCuenta.length === 0, conCuenta.join(', '));
check('B7) el voto sigue siendo de la CUENTA (uno por persona) y su id `<cuenta>_<publicación>`',
  /userId: user\?\.uid,/.test(sinComentarios(leer('components/PostCard.tsx')))
  && /return `\$\{userId\}_\$\{postId\}`;/.test(leer('services/voteService.ts')));

/* ── C · medioDeLaCara, ejecutado ───────────────────────────────────────── */
const ts = require('typescript');
const js = ts.transpileModule(leer('utils/medioDeLaCara.ts'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const M = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const C = 'OEv4FAhfbAN0sFoFiHG0ZG2GK3r2';
const ENT = 'ent_abcdefghjkmnpqrstvwxyz0123';
const urlDe = (ruta) => `https://firebasestorage.googleapis.com/v0/b/b.app/o/${encodeURIComponent(ruta)}?alt=media&token=t`;
check('C1) una URL de descarga de users/<cuenta>/ai-generations delata a la cuenta', M.medioDelataLaCuenta(urlDe(`users/${C}/ai-generations/x.png`), C));
check('C2) y la de images/profile/<cuenta>/', M.medioDelataLaCuenta(urlDe(`images/profile/${C}/a.jpg`), C));
check('C3) y la de la carpeta heredada hidi_<cuenta>/', M.medioDelataLaCuenta(urlDe(`images/posts/hidi_${C}/a.jpg`), C));
check('C4) la de la carpeta de un alter ego opaco no', !M.medioDelataLaCuenta(urlDe(`images/posts/${ENT}/a.jpg`), C));
check('C5) un uid que solo EMPIEZA igual no cuenta', !M.medioDelataLaCuenta(urlDe(`users/${C}X/ai-generations/x.png`), C));
check('C6) el token o la consulta no cuentan', !M.medioDelataLaCuenta(`https://x/o/a.png?token=${C}`, C));
check('C7) se rehospeda solo si firma una cara que no es la cuenta',
  M.hayQueRehospedar(urlDe(`users/${C}/ai-generations/x.png`), ENT, C)
  && !M.hayQueRehospedar(urlDe(`users/${C}/ai-generations/x.png`), C, C)
  && !M.hayQueRehospedar(urlDe(`images/posts/${ENT}/a.jpg`), ENT, C)
  && !M.hayQueRehospedar(urlDe(`users/${C}/ai-generations/x.png`), undefined, C));

/* ── D · La migración, ejecutada (pura) ─────────────────────────────────── */
const P = await import(pathToFileURL(path.resolve(RAIZ, 'scripts/alter-ego-opaco-plan.mjs')).href);
const H = P.caraHeredadaDe(C);
const E = 'ent_0123456789abcdefghjkmnpqrs';
const ya = new Set([`votes/${C}_p2`]);
const ctx = { H, E, cuenta: C, existe: (r) => ya.has(r) };
const r1 = P.reescribir({ a: H, b: `${H}d`, u: urlDe(`images/profile/${H}/a.jpg`), m: { [H]: { n: 1 } }, v: `${H}_p1`, l: [H, 'x'] }, H, E);
check('D1) reescribe ids, claves de mapas, listas, ids compuestos y rutas codificadas',
  r1.valor.a === E && r1.valor.m[E]?.n === 1 && r1.valor.v === `${E}_p1` && r1.valor.l[0] === E
  && r1.valor.u.includes(encodeURIComponent(`images/profile/${E}/a.jpg`)) && !JSON.stringify(r1.valor).includes(`"${H}"`));
check('D2) …pero no toca otra cuenta cuyo uid empieza igual', r1.valor.b === `${H}d`);
const vMov = P.nuevoDestino('votes', `${H}_p1`, { userId: H, postId: 'p1', type: 'agree' }, ctx);
check('D3) el voto heredado de la cara pasa a la cuenta (un voto por persona)', vMov.accion === 'fusionar-voto' && vMov.destino === `votes/${C}_p1` && vMov.datos.userId === C);
const vDes = P.nuevoDestino('votes', `${H}_p2`, { userId: H, postId: 'p2', type: 'fire' }, ctx);
check('D4) si la cuenta ya votó, el de la cara se descarta y su contador se descuenta',
  vDes.accion === 'descartar-voto' && vDes.ajuste?.ruta === 'posts/p2' && vDes.ajuste.campo === 'fireCount' && vDes.ajuste.delta === -1);
const cv = P.nuevoDestino('commentVotes', `comment_${H}_c1`, { userId: H, commentId: 'c1', type: 'agree' }, ctx);
check('D5) los votos de comentarios igual', cv.accion === 'fusionar-voto' && cv.destino === `commentVotes/comment_${C}_c1`);
const ec = P.nuevoDestino('econtacts', `aaa_${H}`, { users: ['aaa', H], requestedBy: H }, ctx);
check('D6) ËContact: la pareja se reordena y el id se recalcula', ec.accion === 'mover' && ec.destino === `econtacts/${['aaa', E].sort().join('_')}` && ec.datos.requestedBy === E);
const fo = P.nuevoDestino('follows', `${H}_zzz`, { followerId: H, followingId: 'zzz' }, ctx);
check('D7) follows: el id sale de los campos', fo.accion === 'mover' && fo.destino === `follows/${E}_zzz`);
const perfil = P.nuevoDestino('users', H, {
  uid: H, profileType: 'hidi', linkedAccountId: C, email: 'x@y', creditsBalance: 9, displayName: 'Jay',
  photoURL: urlDe(`images/profile/${C}/a.jpg`),
}, ctx);
check('D8) users/H → users/E: sin linkedAccountId ni nada de la cuenta, uid y entityId = E',
  perfil.accion === 'mover' && perfil.destino === `users/${E}` && perfil.datos.uid === E && perfil.datos.entityId === E
  && !('linkedAccountId' in perfil.datos) && !('email' in perfil.datos) && !('creditsBalance' in perfil.datos) && perfil.datos.displayName === 'Jay');
check('D9) y su foto subida a la carpeta de la cuenta se reubica en la de E (con copia del objeto)',
  perfil.datos.photoURL.includes(encodeURIComponent(`images/profile/${E}/a.jpg`)) && !perfil.datos.photoURL.includes(C)
  && perfil.copias?.some((k) => k.de === `images/profile/${C}/a.jpg` && k.a === `images/profile/${E}/a.jpg`));
const real = P.nuevoDestino('users', 'idAutomatico', { uid: C, linkedAccountId: H, displayName: 'Ana' }, ctx);
check('D10) el Perfil Real (aunque tenga id automático) PIERDE linkedAccountId: reescrito sería un vínculo público con E',
  real.accion === 'actualizar' && !('linkedAccountId' in real.datos) && real.datos.uid === C);
const sub = P.nuevoDestino(`users/${H}/character`, 'ficha', { nivel: 'medio' }, ctx);
check('D11) las subcolecciones de la cara se mudan a users/E/…', sub.accion === 'mover' && sub.destino === `users/${E}/character/ficha`);
check('D12) publicProfiles/H se borra (el espejo crea el de E)', P.nuevoDestino('publicProfiles', H, { uid: H }, ctx).accion === 'borrar');
const post = P.nuevoDestino('posts', 'p7', { userId: H, imageUrls: [urlDe(`users/${C}/ai-generations/1.png`)], videoUrl: urlDe(`users/${C}/ai-generations/2.mp4`) }, ctx);
check('D13) una publicación de la cara: autor E y medios de Weë AI reubicados en su carpeta pública',
  post.datos.userId === E && post.datos.imageUrls[0].includes(encodeURIComponent(`images/posts/${E}/1.png`))
  && post.datos.videoUrl.includes(encodeURIComponent(`videos/posts/${E}/2.mp4`)) && !JSON.stringify(post.datos).includes(C));
check('D14) lo que no menciona la cara no se toca', P.nuevoDestino('posts', 'p8', { userId: 'otra' }, ctx).accion === 'nada');
const opaco = P.reubicacionDeCaraOpaca('comments', 'c9', { userId: ENT, imageUrl: urlDe(`images/comments/${C}/x.jpg`) }, C, ENT);
check('D15) un alter ego ya opaco: sus medios en la carpeta de la cuenta también se reubican',
  opaco.accion === 'actualizar' && opaco.datos.imageUrl.includes(encodeURIComponent(`images/comments/${ENT}/x.jpg`)));
check('D16) la verificación detecta lo que aún delataría a la cuenta',
  P.rastros('posts/p1', { userId: E, imageUrls: [urlDe(`users/${C}/ai-generations/1.png`)] }, H, C, true).includes('lleva el uid de la cuenta')
  && P.rastros(`users/${E}`, { uid: E, linkedAccountId: C }, H, C, true).includes('lleva linkedAccountId')
  && P.rastros('posts/p2', { userId: H }, H, C, false).includes('menciona la cara heredada')
  && P.rastros('posts/p3', { userId: E, imageUrls: [urlDe(`images/posts/${E}/1.png`)] }, H, C, true).length === 0);
check('D17) las rutas de Storage de la cara se copian a la de E', P.rutaDeStorageNueva(`images/posts/${H}/a.jpg`, H, E) === `images/posts/${E}/a.jpg`
  && P.rutaDeStorageNueva(`users/${H}/weetalk/c1/a.jpg`, H, E) === `users/${E}/weetalk/c1/a.jpg` && P.rutaDeStorageNueva(`users/${C}/x`, H, E) === null);
check('D18) lo privado de la cuenta (selfies, entradas de Weë AI) no se reubica a lo público',
  P.rutaReubicada(`users/${C}/face-swap/s.jpg`, C, E) === null && P.rutaReubicada(`users/${C}/creator-inputs/s.jpg`, C, E) === null);
let rechaza = false;
try { P.caraHeredadaDe('con_guion'); } catch { rechaza = true; }
check('D19) una cuenta con separadores no se acepta (los ids compuestos dejarían de ser inequívocos)', rechaza);

/* ── E · La migración no se ejecuta sola ────────────────────────────────── */
const EJ = leer('scripts/migrar-alter-ego-opaco.mjs');
check('E1) sin proyecto por defecto', /if \(!PROYECTO\) salir\(/.test(EJ) && !/arg\('--project', /.test(EJ));
check('E2) escribir pide --ejecutar Y --confirmo-autorizacion; si no, simulación', /bandera\('--ejecutar'\) && AUTORIZADO/.test(EJ));
check('E3) fuera de un proyecto demo-* pide además --confirmo-produccion', /!PROYECTO\.startsWith\('demo-'\) && !bandera\('--confirmo-produccion'\)/.test(EJ));
check('E4) respaldo antes de escribir y vuelta atrás desde el diario', /collection\('respaldo'\)/.test(EJ) && /const revertir = async/.test(EJ));
check('E5) los objetos viejos solo se retiran migrada, verificada y pasados 14 días', /DIAS_ANTES_DE_RETIRAR = 14/.test(EJ) && /estado !== 'migrada'/.test(EJ));
check('E6) por pantalla no salen ids ni valores (solo recuentos)', !/console\.log\([^)]*\$\{(cuenta|H|E|c\.origen|c\.destino)\}/.test(EJ));
const indice = sinComentarios(leer('functions/src/index.ts'));
check('E7) la migración no es una función desplegable', !/alter-ego-opaco|migrarAlterEgo/i.test(indice));
check('E8) el plan, el orden de despliegue y la vuelta atrás están escritos', existe('docs/PRIV-07A-MIGRACION.md')
  && /Vuelta atrás/i.test(leer('docs/PRIV-07A-MIGRACION.md')) && /Orden de despliegue/i.test(leer('docs/PRIV-07A-MIGRACION.md')));

console.log(fallos ? `\n✘ ${fallos} fallos` : '\n✔ PRIV-07A: ningún camino cerrado ha vuelto');
process.exit(fallos ? 1 : 0);

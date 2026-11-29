/**
 * PAUTA 1.2 DE APPLE (contenido generado por usuarios) Y TEXTOS LEGALES.
 *
 * Apple pide, para una app donde publica la gente: un modo de DENUNCIAR lo que se publica, un modo de BLOQUEAR a quien
 * abusa, y datos de contacto publicados. Y los textos legales tienen que decir la verdad: quién opera Weë, la edad
 * mínima (18, decisión del dueño), que el Perfil Weë separa la identidad frente a terceros pero NO es anonimato frente
 * a Weë, cómo se denuncia, se bloquea y se elimina la cuenta, y que los titulares de terceros enlazan a su fuente.
 *
 *   A · Denunciar: comentarios, perfiles, WeeTalk (a la persona), WeëPages, Weëls y publicaciones, con la hoja ÚNICA.
 *       El servidor resuelve `ENTITY` también para un perfil sin entidad y para una WeëPage (ejecutado, con lib).
 *   B · Bloquear: lista privada de la cuenta, reglas de solo dueño, y lo bloqueado deja de pintarse.
 *   C · Los titulares de los motores de contenido NO se denuncian ni se moderan (decisión del dueño).
 *   D · Textos legales en los 42 idiomas y en las páginas públicas: empresa, marcadores, 18, sin anonimato prometido.
 *
 * Usa el compilado (`functions/lib`) para la parte B del servidor: `npm run build` antes de `npm test`.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(here, '../../');
const require = createRequire(import.meta.url);
const leer = (p) => fs.readFileSync(path.resolve(RAIZ, p), 'utf8');
const sinComentarios = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ').replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ');

let failures = 0;
let n = 0;
const check = (name, cond, extra = '') => {
  n++;
  console.log((cond ? '✔ ' : '✘ ') + name + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── A · Denunciar todo lo que publica la gente, con la hoja única ──');
{
  const menu = sinComentarios(leer('components/MenuDeSeguridad.tsx'));
  const comentario = sinComentarios(leer('components/CommentCard.tsx'));
  const perfil = sinComentarios(leer('screens/UserProfileScreen.tsx'));
  const chat = sinComentarios(leer('screens/ConversationScreen.tsx'));
  const pagina = sinComentarios(leer('screens/WeePageScreen.tsx'));
  const tarjeta = sinComentarios(leer('components/PostCard.tsx'));
  const inmersiva = sinComentarios(leer('components/wall/PublicacionInmersiva.tsx'));
  const weels = sinComentarios(leer('screens/ReelsScreen.tsx'));
  const servicio = sinComentarios(leer('services/moderationService.ts'));

  check('1) el menú común abre la MISMA ReportSheet (no es otra hoja de denunciar)', /import ReportSheet, \{ ObjetivoDeLaDenuncia \} from '\.\/ReportSheet'/.test(menu) && /<ReportSheet/.test(menu));
  check('2) sin sesión no pinta nada, y nunca sobre una cara propia', /if \(!user\) return null;/.test(menu) && /useEsCaraPropia\(\)/.test(menu) && /!esPropia\(identidad\)/.test(menu) && /!esPropia\(denuncia\.id\)/.test(menu));
  check('3) hay UNA hoja de denunciar en components/', fs.readdirSync(path.resolve(RAIZ, 'components')).filter((f) => /report|denunc/i.test(f)).length === 1);
  check('4) COMENTARIOS: el ⋯ del comentario denuncia `COMMENT` y bloquea a quien lo firma',
    /denuncia=\{\{ type: 'COMMENT', id: comment\.id! \}\}/.test(comentario) && /identidad=\{comment\.userId\}/.test(comentario) && /surface="comment"/.test(comentario));
  check('5) COMENTARIOS: solo con sesión y nunca en uno propio', /const ofreceOpciones = !!user && !!comment\.id && !esPropia\(comment\.userId\);/.test(comentario));
  check('6) PERFILES: el ⋯ que no hacía nada ahora denuncia `ENTITY` con la referencia pública y bloquea',
    !/Menu de opciones/.test(leer('screens/UserProfileScreen.tsx')) && /type: 'ENTITY', id: referenciaDelPerfil/.test(perfil) && /identidad=\{userProfile\.uid\}/.test(perfil) && /surface="profile"/.test(perfil));
  check('7) PERFILES: «propio» es cualquiera de las caras de la cuenta, no solo el Perfil Real', /esCaraPropia\(userProfile\.uid\)/.test(perfil));
  check('8) WEETALK: se denuncia a la persona (`ENTITY`), sin copiar ningún mensaje, y se la bloquea',
    /denuncia=\{\{ type: 'ENTITY', id: otherUserId! \}\}/.test(chat) && /surface="weetalk"/.test(chat) && /const ofreceOpciones = !!user && !!otherUserId && !esCaraPropia\(otherUserId\);/.test(chat));
  check('9) WEËPAGES: la Página se denuncia como `ENTITY`, solo con sesión y nunca la propia',
    /objetivo=\{\{ type: 'ENTITY', id: pagina\.id \}\}/.test(pagina) && /!esMia && !!user &&/.test(pagina) && /surface="wee_page"/.test(pagina));
  check('10) PUBLICACIONES: el botón de siempre sigue y se suma «Bloquear» a quien la firma',
    /onPress=\{handleReportPost\}/.test(tarjeta) && /handleBlockAuthor\(displayPost\.userId, postAuthor\?\.displayName\)/.test(tarjeta) && /t\('moderation\.block'\)/.test(tarjeta));
  check('11) MURO INMERSIVO: el ⋯ ya no se ofrece en lo propio y sin sesión pide entrar',
    /\{!esPropia && \(\s*<BotonDelRail icono="ellipsis-horizontal"[^>]*onPress=\{conSesion\(/.test(inmersiva) && /denuncia=\{\{ type: 'POST', id: visible\.id! \}\}/.test(inmersiva));
  /* 2026-11-28: la bandera y el círculo sueltos de la columna pasan a ser el ⋯ de siempre, que abre el menú común. */
  check('12) WEËLS: el ⋯ abre el menú común —denunciar el Weël y bloquear a quien lo firma—, solo con sesión y nunca lo propio (cualquier cara)',
    /user && !esMio && post\.id \? \(\s*<TouchableOpacity[^>]*t\('wall\.moreOptions'\)[^>]*onPress=\{\(\) => setOpciones\(true\)\}/.test(weels)
    && /<MenuDeSeguridad/.test(weels) && /denuncia=\{\{ type: 'POST', id: post\.id \}\}/.test(weels) && /identidad=\{esTitular \? null : post\.userId\}/.test(weels)
    && /surface="weels"/.test(weels) && /esCaraPropia\(post\.userId\)/.test(weels));
  check('12b) PUBLICACIONES: el ⋯ está en toda publicación y se anuncia al lector de pantalla',
    /accessibilityLabel=\{t\('wall\.moreOptions'\)\}/.test(tarjeta) && /name="ellipsis-vertical"/.test(tarjeta));
  check('13) el cliente solo pide lo que el servidor atiende: POST, COMMENT y ENTITY', /export type ObjetivoDenunciable = 'POST' \| 'COMMENT' \| 'ENTITY';/.test(servicio));

  /* El servidor, ejecutado: ENTITY se resuelve por entidad, por perfil sin entidad y por WeëPage. */
  const libMod = path.resolve(RAIZ, 'functions/lib/moderation/index.js');
  if (!fs.existsSync(libMod)) {
    check('14) functions/lib compilado (npm run build)', false, 'falta functions/lib/moderation/index.js');
  } else {
    const comp = require(libMod);
    const docs = new Map();
    const clon = (v) => JSON.parse(JSON.stringify(v));
    const campo = (d, r) => r.split('.').reduce((o, k) => (o == null ? undefined : o[k]), d);
    const snap = (ruta) => ({ exists: docs.has(ruta), id: ruta.split('/').pop(), data: () => (docs.has(ruta) ? clon(docs.get(ruta)) : undefined) });
    const consulta = (col, filtros = [], tope = Infinity) => ({
      where: (c, _op, v) => consulta(col, [...filtros, { c, v }], tope),
      orderBy: () => consulta(col, filtros, tope),
      limit: (k) => consulta(col, filtros, k),
      get: async () => {
        let filas = [...docs.keys()].filter((r) => r.startsWith(`${col}/`) && !r.slice(col.length + 1).includes('/'));
        for (const f of filtros) filas = filas.filter((r) => campo(docs.get(r), f.c) === f.v);
        filas = filas.slice(0, tope);
        return { empty: filas.length === 0, size: filas.length, docs: filas.map(snap) };
      },
    });
    const colRef = (col) => ({ doc: (id) => docRef(`${col}/${id}`), ...consulta(col) });
    function docRef(ruta) { return { path: ruta, id: ruta.split('/').pop(), get: async () => snap(ruta), collection: (s) => colRef(`${ruta}/${s}`) }; }
    const db = {
      collection: colRef,
      runTransaction: async (cuerpo) => {
        const pend = [];
        const r = await cuerpo({ get: async (ref) => snap(ref.path), set: (ref, d) => pend.push([ref.path, d]), create: (ref, d) => pend.push([ref.path, d]), update: (ref, d) => pend.push([ref.path, { ...docs.get(ref.path), ...d }]) });
        for (const [ruta, d] of pend) docs.set(ruta, clon(d));
        return r;
      },
    };
    const T0 = 1_750_000_000_000;
    const ANA = 'anaAAAA0001', BEA = 'beaBBBB0002';
    const ENT = (k) => `ent_${String(k).padStart(26, '0')}`;
    const cuenta = (uid, real) => ({ contract: '2.0', accountId: uid, accountNumber: '123456789', status: 'ACTIVE', foundingPrincipalId: uid, realProfileEntityId: real, nextPageSequence: 3, createdAt: T0, updatedAt: T0 });
    const entidad = (entityId, owner, tipo, seq, perfilUid) => ({ contract: '2.0', entityId, ownerAccountId: owner, entityType: tipo, entitySequence: seq, ...(perfilUid ? { profileRef: { coleccion: 'users', uid: perfilUid } } : {}), status: 'ACTIVE', createdAt: T0, updatedAt: T0 });
    docs.set(`accounts/${ANA}`, cuenta(ANA, ENT(11)));
    docs.set(`accounts/${BEA}`, cuenta(BEA, ENT(21)));
    docs.set(`entities/${ENT(11)}`, entidad(ENT(11), ANA, 'REAL_PROFILE', 1, ANA));
    docs.set(`entities/${ENT(21)}`, entidad(ENT(21), BEA, 'REAL_PROFILE', 1, BEA));
    docs.set(`users/${BEA}`, { uid: BEA, displayName: 'Bea' });
    docs.set('users/perfilSinEntidad77', { uid: 'perfilSinEntidad77' });
    docs.set('pages/paginaDeAna', { name: 'Libro', status: 'published' });
    docs.set('pages/paginaDeAna/private/ownership', { ownerAccountId: ANA, pageId: 'paginaDeAna' });
    docs.set('pages/paginaAntigua', { name: 'Vieja', ownerAccountId: BEA });

    const E = comp.RESOLUTORES.ENTITY;
    const porEntidad = await E(db, ENT(21));
    const porPerfil = await E(db, BEA);
    const sinEntidad = await E(db, 'perfilSinEntidad77');
    const porPagina = await E(db, 'paginaDeAna');
    const antigua = await E(db, 'paginaAntigua');
    const nada = await E(db, 'noExisteNada');
    check('14) ENTITY por su entidad: de quién es lo dice la entidad', porEntidad?.ownerAccountId === BEA && porEntidad?.ownerEntityId === ENT(21));
    check('15) ENTITY por un perfil (`users/{uid}`): el dueño se LEE de su entidad', porPerfil?.ownerAccountId === BEA && porPerfil?.ownerEntityId === ENT(21));
    check('16) un perfil sin entidad todavía se puede denunciar (queda su firma para reconocer lo propio)', !!sinEntidad && sinEntidad.firmadoPor === 'perfilSinEntidad77' && !sinEntidad.ownerAccountId);
    check('17) ENTITY por una WeëPage: la dueña sale del privado `private/ownership`', porPagina?.ownerAccountId === ANA);
    check('18) y de una Página antigua, del campo público que aún lleva', antigua?.ownerAccountId === BEA);
    check('19) lo que no existe no se resuelve', nada === null);

    const motor = comp.crearModeracion({ db, now: () => T0 });
    let propia = null;
    try { await motor.reportar(ANA, { targetType: 'ENTITY', targetId: 'paginaDeAna', reason: 'SPAM' }); } catch (e) { propia = e; }
    check('20) la propia Página no se denuncia: own_content', propia?.code === 'own_content');
    const r = await motor.reportar(BEA, { targetType: 'ENTITY', targetId: 'paginaDeAna', reason: 'IMPERSONATION', surface: 'wee_page' });
    const guardado = [...docs.entries()].find(([k]) => /^reports\/rep_[0-9a-f]{32}$/.test(k))?.[1];
    check('21) la de otra cuenta se recibe, y el reporte guarda de quién es (para la cola, nunca para quien denuncia)',
      r.received === true && r.duplicate === false && guardado?.targetType === 'ENTITY' && guardado?.targetOwnerAccountId === ANA && !('targetOwnerAccountId' in r));
    let propioPerfil = null;
    try { await motor.reportar(BEA, { targetType: 'ENTITY', targetId: BEA, reason: 'OTHER' }); } catch (e) { propioPerfil = e; }
    check('22) el propio perfil, pedido por su uid, tampoco', propioPerfil?.code === 'own_content');
  }
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── B · Bloquear: privado, de la cuenta, y lo bloqueado no se pinta ──');
{
  const servicio = sinComentarios(leer('services/bloqueadosService.ts'));
  const hook = sinComentarios(leer('hooks/useBloqueados.ts'));
  const reglas = leer('firestore.rules');
  const bloque = (reglas.match(/match \/blockedUsers\/\{blockedId\} \{[\s\S]*?\n {6}\}/) || [''])[0];

  check('23) la lista vive en users/{uid de la sesión}/blockedUsers/{identidad}', /doc\(db, 'users', uid, 'blockedUsers', identidad\)/.test(servicio) && /const uid = user\?\.uid \?\? null;/.test(hook));
  check('24) cada documento lleva solo la identidad y la fecha', /\{ blockedId: identidad, createdAt: serverTimestamp\(\) \}/.test(servicio));
  check('25) reglas: solo el dueño lee, crea y borra; nadie se bloquea a sí mismo; forma cerrada',
    !!bloque && /allow read, delete: if isAuthenticated\(\) && request\.auth\.uid == userId;/.test(bloque) && /blockedId != userId/.test(bloque)
    && /keys\(\)\.hasOnly\(\['blockedId', 'createdAt'\]\)/.test(bloque) && /request\.resource\.data\.blockedId == blockedId/.test(bloque) && !/allow (read|write|create|update|delete)[^;]*: if true/.test(bloque));
  check('26) el bloque está dentro de users/{userId} (la eliminación de la cuenta arrastra sus subcolecciones)',
    reglas.indexOf('match /users/{userId} {') < reglas.indexOf('match /blockedUsers/{blockedId}') && /TODAS sus subcolecciones/.test(leer('functions/src/cuenta/borrado.ts')));
  check('27) bloquear lo propio no hace nada (ni la propia cuenta, ni una cara propia en los menús)', /identidad === uid\) return;/.test(hook) && /export const useEsCaraPropia/.test(hook));
  check('28) publicaciones: lo de una identidad bloqueada no se pinta (ni su repost)', /if \(estaBloqueado\(displayPost\.userId\) \|\| estaBloqueado\(post\.userId\)\) \{\s*return null;/.test(sinComentarios(leer('components/PostCard.tsx'))));
  check('29) comentarios: tampoco', /if \(estaBloqueado\(comment\.userId\)\) return null;/.test(sinComentarios(leer('components/CommentCard.tsx'))));
  check('30) muro inmersivo y Weëls: fuera de la lista', /posts\.filter\(\(p\) => !estaBloqueado\(p\.userId\)\)/.test(leer('screens/WallScreen.tsx')) && /data=\{postsVisibles\}/.test(leer('screens/WallScreen.tsx'))
    && /videoPosts\.filter\(\(p\) => !estaBloqueado\(p\.userId\)\)/.test(leer('screens/ReelsScreen.tsx')) && /data=\{weelsVisibles\}/.test(leer('screens/ReelsScreen.tsx')));
  check('31) WeeTalk: la bandeja oculta la conversación y el chat oculta sus mensajes', /!estaBloqueado\(c\.participants\.find/.test(leer('screens/InboxScreen.tsx'))
    && /messages\.filter\(\(m\) => m\.senderId !== otherUserId\)/.test(leer('screens/ConversationScreen.tsx')) && !/data=\{messages\}/.test(leer('screens/ConversationScreen.tsx')));
  check('32) bloquear pide confirmación y nunca se afirma hecho si falla', /confirmAction\(titulo, t\('moderation\.blockBody'\)/.test(leer('components/MenuDeSeguridad.tsx')) && /notify\(t\('moderation\.blockFailed'\)\)/.test(leer('components/MenuDeSeguridad.tsx')));
  /* 2026-11-28: además de denunciar y bloquear, «No quiero ver esto» oculta una publicación solo para esta cuenta. */
  check('32b) «No quiero ver esto» en toda publicación ajena (muro, Ẅall, Weëls), privado, de la cuenta y con «Deshacer»',
    /users\/\{uid\}\/hiddenPosts|'hiddenPosts'/.test(leer('services/ocultasService.ts')) && /match \/hiddenPosts\/\{postId\}/.test(leer('firestore.rules'))
    && /handleHidePost\(displayPost\.id\)/.test(leer('components/PostCard.tsx')) && /ocultar=\{post\.id\}/.test(leer('screens/ReelsScreen.tsx'))
    && /ocultar=\{visible\.id\}/.test(leer('components/wall/PublicacionInmersiva.tsx')) && /t\('moderation\.undoHide'\)/.test(leer('components/PostCard.tsx')));
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── C · Los titulares de terceros se denuncian (dueño, 2026-11-28); su cuenta oficial no se bloquea ──');
{
  const titular = leer('components/motores/TarjetaDeTitular.tsx');
  const tarjeta = leer('components/PostCard.tsx');
  /* La tarjeta solo pinta el ⋯; el menú —con Denunciar desde el 2026-11-28— vive en PostCard, una sola vez para todo. */
  check('33) TarjetaDeTitular no monta su propia moderación: su ⋯ abre el menú de PostCard', !/ReportSheet|MenuDeSeguridad|useBloqueados/.test(titular) && /onMasOpciones \? \(/.test(titular));
  /*
   * DECISIÓN DEL DUEÑO DEL 2026-11-28, que sustituye a «los titulares no llevan Denunciar» (2026-11-27): «tiene que haber
   * la opción de reportar… ¿qué tal si alguien publica algo de los Beatles con su música? … si no me van a multar». El ⋯
   * del titular abre el menú de PostCard con No quiero ver esto, Ocultar la sección, Compartir y Denunciar (los 14
   * motivos, propiedad intelectual incluida). Bloquear NO: la cuenta oficial no es una persona.
   */
  const sinNotas = sinComentarios(tarjeta);
  check('34) un titular SE DENUNCIA (los 14 motivos) y no se bloquea; ofrece ocultar su sección y compartir',
    /\{!esTitular && \(<>/.test(tarjeta) && /const puedeDenunciar = esAjena;/.test(sinNotas) && /const puedeBloquear = esAjena && !esTitular;/.test(sinNotas)
    && /\{puedeDenunciar && \(\s*<TouchableOpacity[\s\S]*?onPress=\{handleReportPost\}/.test(sinNotas)
    && /\{puedeBloquear && \(\s*<TouchableOpacity[\s\S]*?handleBlockAuthor\(/.test(sinNotas)
    && /\{esTitular && !!seccionDelTitular && \(/.test(sinNotas) && /t\('moderation\.hideSection'/.test(sinNotas)
    && /\{!esTitular && \(\s*<TouchableOpacity[\s\S]*?republicarDesdeElMenu/.test(sinNotas));
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── D · Textos legales: empresa, 18 años, sin anonimato, en los 42 idiomas ──');
{
  const operador = leer('constants/operador.ts');
  check('35) el operador: Wee Technologies SAC, con los marcadores visibles de lo que falta',
    /empresa: 'Wee Technologies SAC'/.test(operador) && /ruc: '\[RUC PENDIENTE\]'/.test(operador) && /domicilio: '\[DOMICILIO PENDIENTE\]'/.test(operador) && /correo: '\[CORREO PENDIENTE\]'/.test(operador));
  const ayuda = sinComentarios(leer('screens/HelpScreen.tsx'));
  check('36) la Ayuda lo pinta todo en «Términos y privacidad», por i18n y con los datos interpolados',
    /t\('help\.legalOperator', \{ \.\.\.OPERADOR \}\)/.test(ayuda) && /t\('help\.legalAge', \{ edad: EDAD_MINIMA \}\)/.test(ayuda)
    && ['legalIdentity', 'legalReport', 'legalBlock', 'legalDelete', 'legalHeadlines'].every((k) => ayuda.includes(`t('help.${k}')`)));
  check('37) la edad mínima es 18 en el cliente y en el servidor', /export const EDAD_MINIMA = 18;/.test(leer('utils/edadMinima.ts')) && /export const EDAD_MINIMA = 18;/.test(leer('functions/src/identity/edad.ts')));

  const TEXTOS = path.resolve(RAIZ, 'i18n/textos');
  const idiomas = fs.readdirSync(TEXTOS).filter((d) => fs.existsSync(path.join(TEXTOS, d, 'help.ts')));
  check('38) los 42 diccionarios están', idiomas.length === 42, `${idiomas.length}`);
  const valor = (src, k) => {
    const m = src.match(new RegExp(`^  ${k}: '((?:[^'\\\\]|\\\\.)*)',$`, 'm'));
    return m ? m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\') : '';
  };
  const AYUDA = ['legalOperator', 'legalAge', 'legalIdentity', 'legalReport', 'legalBlock', 'legalDelete', 'legalHeadlines'];
  const MODERACION = ['block', 'unblock', 'blockTitle', 'blockBody', 'blockedNotice', 'blockFailed'];
  /* Lo que prometería anonimato en cada lengua. «Usuario anónimo» (common/weetalk.anonymousUser) es una etiqueta de respaldo, no una promesa, y no se mira. */
  const ANONIMO = /anonim|anónim|anònim|anonym|anonie|anaithnid|匿名|익명|ẩn danh|nimetön|névtelen|ناشناس|مجهول|אנונימ|गुमनाम|ανώνυμ|аноним|анонім|tanpa nama|nafnlaus|isertortoq|អនាមិក|нууц дүр|ateqanngitsutut|gan ainm/iu;
  const malos = [];
  for (const l of idiomas) {
    const h = leer(`i18n/textos/${l}/help.ts`);
    const m = leer(`i18n/textos/${l}/moderation.ts`);
    const on = leer(`i18n/textos/${l}/onboarding.ts`);
    const w = leer(`i18n/textos/${l}/wall.ts`);
    const v = Object.fromEntries([...AYUDA.map((k) => [k, valor(h, k)]), ...MODERACION.map((k) => [k, valor(m, k)])]);
    const fallos = [];
    for (const [k, x] of Object.entries(v)) if (!x) fallos.push(`falta ${k}`);
    if (!['{{empresa}}', '{{ruc}}', '{{domicilio}}', '{{correo}}'].every((hueco) => v.legalOperator.includes(hueco))) fallos.push('legalOperator sin sus cuatro huecos');
    if (!v.legalAge.includes('{{edad}}') || /\b13\b/.test(v.legalAge + valor(h, 'a10'))) fallos.push('edad');
    if (!v.blockTitle.includes('{{nombre}}')) fallos.push('blockTitle sin {{nombre}}');
    if (!v.legalReport.includes('Weëls') || !v.legalReport.includes('Credits')) fallos.push('legalReport sin Weëls/Credits');
    if (!v.legalBlock.includes('WeeTalk')) fallos.push('legalBlock sin WeeTalk');
    if (!v.legalIdentity.includes('Weë')) fallos.push('legalIdentity sin Weë');
    const prometen = [...AYUDA.map((k) => v[k]), ...['legalBody', 'legalVisibility', 'legalPending', 'a2'].map((k) => valor(h, k)), valor(on, 'weeCreated'), valor(w, 'shareAnonymously')];
    if (prometen.some((x) => ANONIMO.test(x))) fallos.push('promete anonimato');
    if (fallos.length) malos.push(`${l}: ${fallos.join(', ')}`);
  }
  check('39) en cada idioma: las 7 claves legales y las 6 de bloquear, con sus huecos y las marcas intactas', malos.filter((x) => !/anonimato/.test(x)).length === 0, malos.slice(0, 5).join(' | '));
  check('40) ningún idioma promete anonimato (ni la ayuda, ni el aviso del Perfil Weë, ni la tarjeta para compartir)', !malos.some((x) => /anonimato/.test(x)), malos.filter((x) => /anonimato/.test(x)).join(' | '));
  const es = leer('i18n/textos/es/help.ts');
  check('41) en español se dice sin rodeos que Weë conoce la cuenta', /Weë sabe qué cuenta hay detrás de tus dos perfiles/.test(valor(es, 'legalIdentity')) && /enlaza a la fuente original/.test(valor(es, 'legalHeadlines')));
  check('42) el portugués es el de Brasil (você) y el ruso trata de «вы»', /você/i.test(valor(leer('i18n/textos/pt/help.ts'), 'legalBlock')) && /(^|[^\p{L}])(Вы|вы|ваш)/u.test(valor(leer('i18n/textos/ru/help.ts'), 'legalDelete')));

  for (const f of ['legal/terms.html', 'legal/privacy-policy.html', 'public/terms.html', 'public/privacy-policy.html']) {
    const t = leer(f);
    const ok = /Wee Technologies SAC/.test(t) && /Lima \(Perú\)/.test(t) && t.includes('[RUC PENDIENTE]') && t.includes('[DOMICILIO PENDIENTE]') && t.includes('[CORREO PENDIENTE]')
      && /18 años/.test(t) && !/13 años/.test(t) && !/anónim[oa]s?/i.test(t) && /no es anonimato/.test(t) && /Weë sabe qué cuenta hay detrás/.test(t)
      && /denunciar publicaciones, Weëls, comentarios, perfiles y páginas/.test(t) && /bloquear a alguien/.test(t) && /Eliminar tu cuenta/.test(t) && /enlaza a la fuente original/.test(t)
      && !/@wee\.zone/.test(t);
    check(`43) ${f}: operador con marcadores, 18 años, sin anonimato, denunciar/bloquear/eliminar/titulares, sin correos inventados`, ok);
  }
  check('44) esta suite está en la cadena de `npm test`', /node test\/apple-ugc-legal\.test\.mjs/.test(leer('functions/package.json')));
}

console.log(failures ? `\n✘ ${failures} fallo(s) de ${n}` : `\n✔ pauta 1.2 y textos legales: ${n} comprobaciones`);
process.exit(failures ? 1 : 0);

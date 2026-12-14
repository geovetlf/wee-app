/**
 * MOTORES DE CONTENIDO (2026-11-26): titulares con enlace a su fuente, como cuentas oficiales de Weë.
 * Pruebas de las reglas puras (lector de feeds, filtros, ids, configuración) y del cableado (puerta, reglas, mapa).
 * Sin red: los feeds son de ejemplo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const lib = (p) => require(path.resolve(here, '../lib', p));
const leer = (p) => fs.readFileSync(path.resolve(here, '../../', p), 'utf8');
/* Un módulo TS de la app, transpilado al vuelo con el TypeScript del proyecto (sin red ni React) y evaluado con sus
   importaciones sustituidas por las que se le pasan. */
const tsApp = require(path.resolve(here, '../../node_modules/typescript'));
const moduloDeLaApp = (ruta, deps = {}) => {
  const js = tsApp.transpileModule(leer(ruta), { compilerOptions: { module: tsApp.ModuleKind.CommonJS, target: tsApp.ScriptTarget.ES2020 } }).outputText;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, (n) => deps[n] ?? {});
  return mod.exports;
};
let failures = 0;
const check = (name, cond, extra = '') => { if (cond) console.log(`✔ ${name}`); else { failures++; console.log(`✘ ${name}${extra ? ` — ${extra}` : ''}`); } };

const R = lib('motores/rss.js');
const M = lib('motores/modelo.js');
const C = lib('motores/categorias.js');

/* ── A. Lector de feeds ── */
const rss = `<?xml version="1.0"?><rss><channel><title>Medio</title>
<item><title><![CDATA[Perú gana &amp; celebra <b>hoy</b>]]></title><link>https://elmedio.pe/a?utm_source=x&amp;id=1</link><pubDate>Wed, 26 Nov 2026 10:00:00 GMT</pubDate><description>NO SE COPIA</description></item>
<item><title>Segunda noticia del día</title><guid>https://elmedio.pe/b</guid></item>
<item><title></title><link>https://elmedio.pe/c</link></item>
</channel></rss>`;
const er = R.leerFeed(rss);
check('A1 · RSS 2.0: titular (CDATA, entidades y etiquetas limpias), enlace (o guid) y fecha; sin título, fuera', er.length === 2 && er[0].titulo === 'Perú gana & celebra hoy' && er[0].url.startsWith('https://elmedio.pe/a') && er[0].fecha === Date.parse('Wed, 26 Nov 2026 10:00:00 GMT') && er[1].url === 'https://elmedio.pe/b' && er[1].fecha === null);
check('A2 · nunca guarda la descripción ni el contenido del artículo', !JSON.stringify(er).includes('NO SE COPIA'));
const atom = `<feed><entry><title>Atom: nueva consola</title><link rel="self" href="https://x.com/self"/><link rel="alternate" href="https://juegos.com/n1"/><updated>2026-11-26T09:00:00Z</updated></entry></feed>`;
const ea = R.leerFeed(atom);
check('A3 · Atom: enlace «alternate» (no el self) y fecha updated', ea.length === 1 && ea[0].url === 'https://juegos.com/n1' && ea[0].fecha === Date.parse('2026-11-26T09:00:00Z'));
check('A4 · un feed roto o vacío no rompe nada: lista vacía', R.leerFeed('<<<no es xml').length === 0 && R.leerFeed('').length === 0);

/* ── B. Configuración y fuentes (falla cerrada) ── */
check('B1 · sin documento, cerrada; con abierto ≠ true, cerrada; topes acotados', M.leerConfig(undefined).abierto === false && M.leerConfig({ abierto: 'true' }).abierto === false && M.leerConfig({ abierto: true, maxPorSeccionYDia: 9999 }).maxPorSeccionYDia === 50 && M.leerConfig({}).maxPorSeccionYDia === 8);
const fuenteBuena = { activa: true, seccion: 'mundo', medio: 'El Medio', idioma: 'es', pais: 'PE', rss: 'https://elmedio.pe/rss', dominios: ['elmedio.pe'] };
const f = M.leerFuente('mundo-elmedio-es', fuenteBuena);
check('B2 · una fuente válida se lee; inactiva, sin https, sección desconocida o sin dominios, se salta', !!f && f.seccion.pageId === 'weepage_motor_mundo'
  && M.leerFuente('x-y', { ...fuenteBuena, activa: false }) === null && M.leerFuente('x-y', { ...fuenteBuena, rss: 'http://elmedio.pe/rss' }) === null
  && M.leerFuente('x-y', { ...fuenteBuena, seccion: 'inventada' }) === null && M.leerFuente('x-y', { ...fuenteBuena, dominios: [] }) === null);

/* ── C. Filtros ── */
const cfg = M.leerConfig({ abierto: true, palabrasBloqueadas: ['estafa'] });
const ahora = Date.parse('2026-11-26T12:00:00Z');
const e = (t, u, h = 1) => ({ titulo: t, url: u, fecha: ahora - h * 3600e3 });
check('C1 · solo https y solo hacia el dominio del medio (o sus subdominios)', M.revisarEntrada(e('Titular correcto aquí', 'http://elmedio.pe/x'), f, cfg, ahora) === 'sin_https'
  && M.revisarEntrada(e('Titular correcto aquí', 'https://otro.com/x'), f, cfg, ahora) === 'dominio_ajeno'
  && M.revisarEntrada(e('Titular correcto aquí', 'https://www.elmedio.pe/x'), f, cfg, ahora) === null);
check('C2 · SIN moderación de titulares (dueño, 2026-11-27): una noticia real sobre un tema duro se publica tal cual; solo lo viejo y lo raro se descartan, y la lista del dueño (vacía por defecto) sigue disponible',
  M.PALABRAS_SIEMPRE_BLOQUEADAS.length === 0
  && M.revisarEntrada(e('Ataque de ISIS deja víctimas en la capital', 'https://elmedio.pe/x'), f, cfg, ahora) === null
  && M.revisarEntrada(e('Titular correcto aquí', 'https://elmedio.pe/x', 30), f, cfg, ahora) === 'antigua'
  && M.revisarEntrada(e('corto', 'https://elmedio.pe/x'), f, cfg, ahora) === 'titular_raro'
  && M.revisarEntrada(e('Nueva estafa en la ciudad', 'https://elmedio.pe/x'), f, cfg, ahora) === 'palabra_bloqueada');

/* ── D. Sin duplicados y la publicación ── */
check('D1 · la misma noticia con distinto rastreo (utm, fbclid, #) es el MISMO documento', M.idDePublicacion('https://elmedio.pe/a?id=1&utm_source=x') === M.idDePublicacion('https://elmedio.pe/a?id=1&fbclid=zz#arriba') && M.idDePublicacion('https://elmedio.pe/a?id=1') !== M.idDePublicacion('https://elmedio.pe/a?id=2'));
const pub = M.publicacionDeEntrada(e('Titular correcto aquí', 'https://elmedio.pe/a?utm_source=x'), f, ahora);
check('D2 · la publicación: titular + medio + enlace limpio, firmada por la WeëPage oficial de su sección, pública y en el muro general; sin texto ni imagen del medio',
  pub.content === 'Titular correcto aquí' && pub.enlace.url === 'https://elmedio.pe/a' && pub.enlace.fuente === 'El Medio' && pub.pageId === 'weepage_motor_mundo'
  && pub.userId === M.CUENTA_DE_MOTORES && pub.isPrivate === false && JSON.stringify(pub.destinations) === '["general"]' && !('imageUrl' in pub) && !('imageUrls' in pub) && !('aiTools' in pub));

/* ── E. Secciones ── */
check('E1 · «mundo» y todas las secciones pedidas, ids únicos, política marcada como sensible', C.SECCIONES.length >= 30 && C.seccionPorId('mundo') && new Set(C.SECCIONES.map((s) => s.id)).size === C.SECCIONES.length && C.seccionPorId('politica').sensible === true);

/* ── F. Cableado ── */
const idx = leer('functions/src/motores/index.ts');
/* Re-anclado (L2, 2026-12-13): descargar y pagina pasan ahora los hosts a los que se permite redirigir. */ 
check('F1 · puerta cerrada = no descarga nada; sin duplicados con create; una fuente caída no tumba a las demás; topes por fuente y por día',
  /if \(!cfg\.abierto\) return resumen;/.test(idx) && idx.indexOf('if (!cfg.abierto) return resumen;') < idx.indexOf('descargar(fuente.rss, ')
  && /\.create\(/.test(idx) && /code === 6/.test(idx) && /resumen\.fallidas\+\+/.test(idx) && /maxPorFuenteYCorrida/.test(idx) && /maxPorSeccionYDia/.test(idx));
check('F2 · sin IA ni APIs de pago: el motor no importa el motor de IA ni el Credit Engine; descarga solo por fetchText (https, tope de tamaño)',
  !/from '\.\.\/(engine|credits)\/(index|router|creditEngine)'/.test(idx) && /fetchText\(url, \{ provider: 'motores', hostsPermitidos: hosts \}\)/.test(idx) && /solo https/.test(leer('functions/src/engine/http.ts')));
check('F3 · nadie puede hacerse pasar por Weë: motor, enlace y pageId son marcas que solo escribe el servidor',
  /!\('motor' in request\.resource\.data\) && !\('enlace' in request\.resource\.data\) && !\('pageId' in request\.resource\.data\)/.test(leer('firestore.rules'))
  /* + auditoría correctiva 2026-11-29 (M5): la lista gana `videoFueraDeTope`, otra marca del servidor. */
  && /hasAny\(\['autonomo', 'ocultaPorDesactivacion', 'motor', 'enlace', 'pageId', 'videoFueraDeTope'\]\)/.test(leer('firestore.rules')));
/* Re-anclado (paquete B3, dueño 2026-12-14): viva desde 0c1a173e; su despliegue con L1/L2 es el primero declarado b3-1-motores, sola. */
check('F4 · exportada y en el mapa de despliegue: su despliegue con L1/L2 va SOLO como b3-1-motores', /export \{ motoresDeContenido \} from '\.\/motores'/.test(leer('functions/src/index.ts'))
  && (JSON.parse(leer('ops/despliegue/grupos.json')).primeros_despliegues || []).some((g) => g.id === 'b3-1-motores' && JSON.stringify(g.funciones) === '["motoresDeContenido"]'));

/* ── G. App: la tarjeta del titular, «Haz tu Weël sobre esto» y «Weëls sobre esto» ── */
{
  const cliente = leer('constants/motoresDeContenido.ts');
  const idsCliente = [...cliente.matchAll(/s\('([a-z_]+)', /g)].map((m) => m[1]);
  check('G1 · la app pinta EXACTAMENTE las secciones del servidor (mismos ids, mismo orden)', JSON.stringify(idsCliente) === JSON.stringify(C.SECCIONES.map((x) => x.id)), `${idsCliente.length} frente a ${C.SECCIONES.length}`);
  const card = leer('components/PostCard.tsx');
  /* Desde el 2026-11-27 (dueño: «tiene que haber para reaccionar, para comentar»): DENTRO de PostCard, con su fila de acciones. */
  check('G2 · un titular de motor se pinta con su tarjeta como cuerpo de PostCard y CON la fila de reacciones debajo',
    /const esTitular = !!\(post\.motor && post\.enlace\);/.test(card) && /\{esTitular \? <TarjetaDeTitular post=\{post\} incrustada( onMasOpciones=\{\(\) => setMenuVisible\(true\)\})? \/> : null\}/.test(card)
    && card.indexOf('<TarjetaDeTitular post={post} incrustada') < card.indexOf('<View style={styles.actions}>')
    && /export default React\.memo\(PublicacionOTitular\);/.test(card));
  const tdt = leer('components/motores/TarjetaDeTitular.tsx');
  /* 2026-11-27 (dueño): «Publica sobre esto» abre dos caminos —Weël o publicación— con el mismo respondeA. */
  check('G3 · la tarjeta: cuenta oficial con su sección, abre la fuente SOLO si es https, «Publica sobre esto» → Weël o publicación con respondeA, y enseña los Weëls de la gente',
    /t\('weels\.motorOficial'\)/.test(tdt) && /\/\^https:\\\/\\\/\/i\.test\(enlace\.url\)/.test(tdt)
    && /const params = \{ kind, respondeA: \{ postId: post\.id, titular: post\.content \} \};/.test(tdt) && /navegarEnLaRaiz\('Create', params\)/.test(tdt)
    && /publicarSobre\('weel'\)/.test(tdt) && /publicarSobre\('post'\)/.test(tdt) && /t\('weels\.motorPublicaSobreEsto'\)/.test(tdt)
    && /postsService\.getWeelsSobre\(post\.id/.test(tdt) && /t\('weels\.motorWeelsSobreEsto', \{ cuantos: /.test(tdt));
  const crear = leer('screens/CreateScreen.tsx');
  check('G4 · el compositor guarda SOLO el id de la publicación que comenta (validado) y enseña el titular arriba, sin guardarlo',
    /\.\.\.\(respondeA \? \{ respondeA: \{ postId: respondeA\.postId \} \} : \{\}\)/.test(crear) && /\^\[A-Za-z0-9_-\]\{1,128\}\$/.test(crear) && /t\('weels\.motorSobre'/.test(crear));
  const reglas = leer('firestore.rules');
  const indices = JSON.parse(leer('firestore.indexes.json')).indexes;
  check('G5 · las reglas aceptan respondeA solo con su forma (un postId de texto) y existe el índice respondeA.postId + createdAt',
    /function respondeABienFormado\(\)/.test(reglas) && /sinMarcasDelServidor\(\) && respondeABienFormado\(\)/.test(reglas)
    && indices.some((i) => i.collectionGroup === 'posts' && i.fields[0]?.fieldPath === 'respondeA.postId' && i.fields[1]?.fieldPath === 'createdAt'));
  const idiomas = fs.readdirSync(path.resolve(here, '../../i18n/textos'));
  const claves = ['motorCuenta', 'motorOficial', 'motorAbrir', 'motorHazTuWeel', 'motorWeelsSobreEsto', 'motorSobre', ...C.SECCIONES.map((x) => `motorSeccion_${x.id}`)];
  const huecos = idiomas.flatMap((l) => { const t = leer(`i18n/textos/${l}/weels.ts`); return claves.filter((k) => !new RegExp(`\\b${k}:`).test(t)).map((k) => `${l}:${k}`); });
  check(`G6 · las ${claves.length} claves en los ${idiomas.length} idiomas`, idiomas.length === 42 && huecos.length === 0, huecos.slice(0, 5).join(','));
}

/* ── H. «Tus secciones»: lo único que se decide sobre los titulares (no se moderan, se eligen) ── */
{
  let P = null;
  try { P = moduloDeLaApp('utils/preferenciasDeContenido.ts', { '../constants/motoresDeContenido': { SECCIONES_VISIBLES: [{ id: 'gaming' }, { id: 'politica' }, { id: 'mundo' }] }, './paisDeContenido': moduloDeLaApp('utils/paisDeContenido.ts', { '../i18n/aparato': { localesDelAparato: () => [] } }) }); } catch (e) { console.log('   (no se pudo evaluar:', e.message, ')'); }
  const post = (id, seccion) => (seccion ? { id, motor: { seccion }, enlace: { url: 'https://x' } } : { id });
  const pagina = [post('p1'), post('p2'), post('p3'), post('p4'), post('g1', 'gaming'), post('t1', 'politica'), post('m1', 'mundo')];
  const r = P ? P.aplicarPreferencias(pagina, { gaming: 'mas', politica: 'ninguna' }).map((p) => p.id) : [];
  check('H1 · «Ocultar» quita los titulares de esa sección; «Más» los sube como mucho 3 puestos; lo de la gente queda en su orden; lo no elegido es «Normal»',
    !!P && !r.includes('t1') && r.indexOf('g1') === 1 && JSON.stringify(r.filter((x) => x.startsWith('p'))) === '["p1","p2","p3","p4"]' && r.includes('m1') && P.nivelDe({}, 'mundo') === 'normal', JSON.stringify(r));
  check('H1b · titulares por zona: un titular nacional de otro país no se ve; el internacional sí',
    !!P && JSON.stringify(P.aplicarPreferencias([{ id: 'es', motor: { seccion: 'mundo', pais: 'ES' } }, { id: 'pe', motor: { seccion: 'mundo', pais: 'PE' } }, { id: 'int', motor: { seccion: 'mundo', pais: null } }, { id: 'gente' }], {}, 'ES').map((p) => p.id)) === '["es","int","gente"]');
  check('H2 · solo secciones conocidas y niveles válidos (lo raro se ignora)', !!P && JSON.stringify(P.leerPreferencias({ secciones: { gaming: 'mas', inventada: 'mas', politica: 'raro' } })) === '{"gaming":"mas"}');
  const reglas = leer('firestore.rules');
  check('H3 · solo el dueño lee y escribe SU documento de preferencias, con la forma justa',
    /match \/preferencias\/\{docId\} \{\s*allow read: if isAuthenticated\(\) && request\.auth\.uid == userId && docId == 'contenido';/.test(reglas) && /keys\(\)\.hasOnly\(\['secciones', 'updatedAt', 'pais'\]\)/.test(reglas));
  check('H4 · el feed aplica las preferencias (web y nativo) y hay acceso desde la tarjeta y desde Configuración',
    /aplicarPreferencias\(filterBySections\(/.test(leer('screens/WebLandingScreen.tsx')) && /aplicarPreferencias\(filterBySections\(/.test(leer('screens/LandingScreen.tsx'))
    && /navegarEnLaRaiz\('PreferenciasDeContenido'\)/.test(leer('components/motores/TarjetaDeTitular.tsx')) && /navigate\('PreferenciasDeContenido'\)/.test(leer('screens/SettingsScreen.tsx'))
    && leer('App.tsx').includes("PreferenciasDeContenido: { path: 'ajustes/secciones'"));
  const idiomas = fs.readdirSync(path.resolve(here, '../../i18n/textos'));
  const claves = ['motorPrefTitulo', 'motorPrefIntro', 'motorPrefMas', 'motorPrefNormal', 'motorPrefNinguna', 'motorPrefAjustar', 'motorPrefSinSesion'];
  const huecos = idiomas.flatMap((l) => { const t = leer(`i18n/textos/${l}/weels.ts`); return claves.filter((k) => !new RegExp(`\\b${k}:`).test(t)).map((k) => `${l}:${k}`); });
  check(`H5 · las ${claves.length} claves de «Tus secciones» en los ${idiomas.length} idiomas`, huecos.length === 0, huecos.slice(0, 5).join(','));
}

/* ── I. Titulares POR ZONA (dueño, 2026-11-27): España ve España, Arabia ve Arabia… ── */
{
  const nac = M.leerFuente('pais-elcomercio-es', { activa: true, seccion: 'pais', medio: 'El Comercio', idioma: 'es', pais: 'PE', rss: 'https://elcomercio.pe/rss', dominios: ['elcomercio.pe'] });
  const intl = M.leerFuente('mundo-dw-es', { activa: true, seccion: 'mundo', medio: 'DW', idioma: 'es', pais: 'DE', alcance: 'internacional', rss: 'https://rss.dw.com/x', dominios: ['dw.com'] });
  const e2 = { titulo: 'Titular de prueba suficiente', url: 'https://elcomercio.pe/a', fecha: null };
  check('I1 · un medio NACIONAL publica para su país; uno INTERNACIONAL, para todo el mundo (motor.pais null); «Tu país» existe y «peru» ya no',
    M.publicacionDeEntrada(e2, nac, 0).motor.pais === 'PE' && M.publicacionDeEntrada({ ...e2, url: 'https://dw.com/a' }, intl, 0).motor.pais === null
    && nac.alcance === 'nacional' && intl.alcance === 'internacional' && !!C.seccionPorId('pais') && !C.seccionPorId('peru'));
  const pref = leer('utils/preferenciasDeContenido.ts');
  /* Desde el 2026-11-27 el Home pasa además el idioma (bloque K): los internacionales van en el idioma de la persona. */
  check('I2 · el feed no enseña titulares nacionales de OTRO país; lo de la gente, siempre (el idioma lo vigila K)',
    /p\.motor && p\.motor\.pais && miPais && p\.motor\.pais !== miPais/.test(pref) && /prefsDeSecciones, paisDeTitulares, idiomaDeTitulares\)/.test(leer('screens/LandingScreen.tsx'))
    && /prefsDeSecciones, paisDeTitulares, idiomaDeTitulares\)/.test(leer('screens/WebLandingScreen.tsx')));
  const paisSrc = leer('utils/paisDeContenido.ts');
  let Z = null;
  try { Z = moduloDeLaApp('utils/paisDeContenido.ts', { '../i18n/aparato': { localesDelAparato: () => [] } }); } catch (err) { console.log('   (no se pudo evaluar:', err.message, ')'); }
  check('I3 · el país sale de la REGIÓN del aparato (es-ES → ES, ar-SA → SA, en-US → US), nunca del GPS ni la IP; el elegido a mano manda',
    !!Z && Z.paisDelAparato(['es-ES']) === 'ES' && Z.paisDelAparato(['ar-SA']) === 'SA' && Z.paisDelAparato(['zh-Hant-TW']) === 'TW' && Z.paisDelAparato(['en']) === null
    && Z.paisEfectivo('PE', 'ES') === 'PE' && Z.paisEfectivo(null, 'ES') === 'ES' && !/geolocation|Location|getCurrentPosition|ipapi|ipinfo/i.test(paisSrc));
  check('I4 · «Tus secciones» deja cambiar el país (y volver al del teléfono); las reglas aceptan solo un código de 2 letras',
    /cambiarPais\(c\.code\)/.test(leer('screens/PreferenciasDeContenidoScreen.tsx')) && /cambiarPais\(null\)/.test(leer('screens/PreferenciasDeContenidoScreen.tsx'))
    && /request\.resource\.data\.pais is string && request\.resource\.data\.pais\.size\(\) == 2/.test(leer('firestore.rules')));
}

/* ── J. Denunciar en los Weëls (2026-11-27) y en los titulares (decisión del dueño del 2026-11-28: también se reportan) ── */
{
  const reels = leer('screens/ReelsScreen.tsx');
  /* 2026-11-28: el ⋯ del Weël abre el menú común (MenuDeSeguridad → la hoja única ReportSheet), como en el resto de Weë. */
  check('J1 · la pantalla de Weëls tiene «Denunciar» (menú común → hoja única ReportSheet, tipo POST), solo con sesión y nunca en el propio',
    /import MenuDeSeguridad from '\.\.\/components\/MenuDeSeguridad';/.test(reels) && /user && !esMio && post\.id \?/.test(reels)
    && /denuncia=\{\{ type: 'POST', id: post\.id \}\}/.test(reels) && /surface="weels"/.test(reels)
    && /<ReportSheet/.test(leer('components/MenuDeSeguridad.tsx')));
  /*
   * 2026-11-28, el dueño: «No tiene que decir no quiero ver esto nomás. También tiene que haber la opción de reportar…
   * ¿qué tal si alguien publica algo de los Beatles con su música?». Sustituye al J2 anterior («los titulares no se moderan»).
   * La tarjeta no monta una segunda hoja: su ⋯ abre el menú de PostCard, donde está Denunciar.
   */
  check('J2 · el titular SÍ se denuncia: su ⋯ abre el menú de PostCard (con Denunciar), sin una segunda hoja en la tarjeta',
    !/ReportSheet/.test(leer('components/motores/TarjetaDeTitular.tsx')) && /onMasOpciones=\{\(\) => setMenuVisible\(true\)\}/.test(leer('components/PostCard.tsx'))
    && /const puedeDenunciar = esAjena;/.test(leer('components/PostCard.tsx')));
}

/* ── K. Cada país, sus titulares en su idioma (decisión del dueño, 2026-11-27) ── */
{
  let P2 = null, Z2 = null;
  try {
    Z2 = moduloDeLaApp('utils/paisDeContenido.ts', { '../i18n/aparato': { localesDelAparato: () => [] } });
    P2 = moduloDeLaApp('utils/preferenciasDeContenido.ts', { '../constants/motoresDeContenido': { SECCIONES_VISIBLES: [{ id: 'mundo' }] }, './paisDeContenido': Z2 });
  } catch (e) { console.log('   (no se pudo evaluar:', e.message, ')'); }
  const t = (id, pais, idioma) => ({ id, motor: { seccion: 'mundo', pais, idioma } });
  const pagina = [t('pe', 'PE', 'es'), t('br', 'BR', 'pt'), t('intEs', null, 'es'), t('intEn', null, 'en'), t('intPt', null, 'pt'), t('intAr', null, 'ar'), { id: 'gente' }];
  const ids = (pais, idioma, pag = pagina) => (P2 ? P2.aplicarPreferencias(pag, {}, pais, idioma).map((p) => p.id).join(',') : '');
  check('K1 · en Perú con Weë en español: los de Perú y los internacionales en español; nada en otro idioma', ids('PE', 'es') === 'pe,intEs,gente', ids('PE', 'es'));
  check('K2 · en Brasil con Weë en portugués: los de Brasil y los internacionales en portugués', ids('BR', 'pt-BR') === 'br,intPt,gente', ids('BR', 'pt-BR'));
  check('K3 · en Arabia con Weë en árabe: los internacionales en árabe', ids('SA', 'ar') === 'intAr,gente', ids('SA', 'ar'));
  check('K4 · sin titulares en mi idioma, inglés (nunca vacío por el idioma)', ids('JP', 'ja') === 'intEn,gente', ids('JP', 'ja'));
  check('K5 · sin inglés tampoco, se ven todos', ids('JP', 'ja', [t('intEs', null, 'es'), { id: 'gente' }]) === 'intEs,gente');
  check('K6 · sin país conocido, los nacionales también van por idioma', ids(null, 'pt') === 'br,intPt,gente', ids(null, 'pt'));
  check('K7 · el país: elegido → aparato → registro (sin región en el aparato, manda el del registro)',
    !!Z2 && Z2.paisEfectivo(null, null, 'PE') === 'PE' && Z2.paisEfectivo(null, 'ES', 'PE') === 'ES' && Z2.paisEfectivo('MX', 'ES', 'PE') === 'MX' && Z2.idiomaBase('pt-BR') === 'pt');
  /* Sección por sección: donde no hay en mi idioma, inglés; donde sí hay, solo el mío. Ninguna sección vacía. */
  const s = (id, seccion, idioma) => ({ id, motor: { seccion, pais: null, idioma } });
  const mixta = [s('mFil', 'mundo', 'fil'), s('mEn', 'mundo', 'en'), s('tEn', 'tecnologia', 'en'), s('tEs', 'tecnologia', 'es'), s('rEs', 'recetas', 'es')];
  check('K9 · filipino: mundo en filipino; tecnología en inglés (no hay en filipino); recetas sin inglés ni filipino → lo que haya',
    !!P2 && P2.aplicarPreferencias(mixta, {}, 'PH', 'fil').map((p) => p.id).join(',') === 'mFil,tEn,rEs',
    P2 ? P2.aplicarPreferencias(mixta, {}, 'PH', 'fil').map((p) => p.id).join(',') : '');
  const hook = leer('hooks/usePreferenciasDeContenido.ts');
  check('K8 · el Home pasa el idioma de Weë de la persona y el país del registro',
    hook.includes('paisEfectivo(paisElegido, delAparato, delRegistro)') && hook.includes('idioma: locale')
    && leer('screens/LandingScreen.tsx').includes('paisDeTitulares, idiomaDeTitulares)') && leer('screens/WebLandingScreen.tsx').includes('paisDeTitulares, idiomaDeTitulares)'));
}

/* ── L. La lista de fuentes y su carga (2026-11-27): nativas por región + relleno en inglés, todo apagado ── */
{
  const lista = JSON.parse(leer('ops/motores/fuentes.json'));
  const carga = await import(new URL('../../scripts/motores-cargar-fuentes.mjs', import.meta.url).href);
  const plan = carga.clasificarFuentes(lista, M.leerFuente);
  check('L1 · todas las fuentes de la lista pasan la regla del servidor y van APAGADAS', plan.rechazadas.length === 0 && plan.activadas === 0 && lista.every((f) => f.activa === false), JSON.stringify(plan.rechazadas.slice(0, 3)));
  check('L2 · sin BBC ni The Guardian (sus feeds no son de uso comercial)', !lista.some((f) => /bbc|guardian/i.test(f.medio + ' ' + f.rss)));
  const secciones = [...new Set(lista.map((f) => f.seccion))].filter((x) => x !== 'pais');
  const conIngles = new Set(lista.filter((f) => f.idioma === 'en' && f.alcance === 'internacional').map((f) => f.seccion));
  check('L3 · ninguna sección sin su relleno en inglés (que esté lleno)', secciones.every((x) => conIngles.has(x)), secciones.filter((x) => !conIngles.has(x)).join(','));
  check('L4 · códigos de idioma de la app (noruego = nb)', !lista.some((f) => f.idioma === 'no'));
  const src = leer('scripts/motores-cargar-fuentes.mjs');
  check('L5 · la carga no abre los motores ni enciende fuentes por su cuenta', /abierto: false/.test(src) && /activa: activar\.has\(f\.id\)/.test(src) && !/abierto: true/.test(src) && /decidirModo/.test(src));
}

/* ── M. La imagen original de la noticia (dueño, 2026-11-27: «es básico que se pueda ver») ── */
{
  const item = (extra) => '<rss><channel><item><title>T</title><link>https://m.pe/a</link>' + extra + '</item></channel></rss>';
  const img = (extra) => (R.leerFeed(item(extra))[0] || {}).imagen ?? null;
  check('M1 · media:content de imagen', img('<media:content url="https://cdn.m.pe/1.jpg" medium="image"/>') === 'https://cdn.m.pe/1.jpg');
  check('M2 · media:thumbnail', img('<media:thumbnail url="https://cdn.m.pe/2.jpg"/>') === 'https://cdn.m.pe/2.jpg');
  check('M3 · enclosure de imagen (y no el de audio)', img('<enclosure url="https://cdn.m.pe/a.mp3" type="audio/mpeg"/><enclosure url="https://cdn.m.pe/3.jpg" type="image/jpeg"/>') === 'https://cdn.m.pe/3.jpg');
  check('M4 · la primera <img> de la descripción como último recurso', img('<description><![CDATA[<p><img src="https://cdn.m.pe/4.jpg"/></p>]]></description>') === 'https://cdn.m.pe/4.jpg');
  check('M5 · solo https: una imagen http no se usa', img('<media:thumbnail url="http://cdn.m.pe/5.jpg"/>') === null);
  check('M6 · sin imagen en el feed, la de la vista previa de la página (og:image)',
    R.imagenDeLaPagina('<html><head><meta property="og:image" content="https://static.m.pe/6.jpg"></head></html>') === 'https://static.m.pe/6.jpg'
    && R.imagenDeLaPagina('<meta name="twitter:image" content="https://static.m.pe/7.jpg">') === 'https://static.m.pe/7.jpg');
  const pub = M.publicacionDeEntrada({ titulo: 'T', url: 'https://m.pe/a', fecha: null, imagen: 'https://cdn.m.pe/1.jpg' }, { id: 'f', seccion: C.seccionPorId('mundo'), medio: 'M', idioma: 'es', pais: null, rss: 'https://m.pe/rss', dominios: ['m.pe'], alcance: 'internacional' }, 0);
  check('M7 · la publicación guarda la dirección de la imagen junto al enlace (no la copia)', pub.enlace.imagen === 'https://cdn.m.pe/1.jpg');
  const tarjeta = leer('components/motores/TarjetaDeTitular.tsx');
  check('M8 · la tarjeta enseña la imagen encima del titular, abre la fuente al tocarla y sin hueco si no carga',
    /enlace\?\.imagen/.test(tarjeta) && /onError=\{\(\) => setImagenRota\(true\)\}/.test(tarjeta) && tarjeta.indexOf('styles.imagen') < tarjeta.indexOf('styles.titular, {'));
  check('M9 · el servidor busca la og:image solo si el feed no trae imagen, y si falla publica sin ella',
    /if \(!entrada\.imagen\) \{\s*try \{ entrada\.imagen = imagenDeLaPagina\(await pagina\(entrada\.url, fuente\.dominios\)\); \} catch \{ entrada\.imagen = null; \}/.test(leer('functions/src/motores/index.ts')));
}

/* ── N. Zonas de lanzamiento en el SERVIDOR (2026-12-14): se publica solo lo que alguien va a ver ── */
{
  const nacPE = M.leerFuente('pais-elcomercio-es', { activa: true, seccion: 'pais', medio: 'El Comercio', idioma: 'es', pais: 'PE', rss: 'https://elcomercio.pe/rss', dominios: ['elcomercio.pe'] });
  const nacES = M.leerFuente('pais-elpais-es', { activa: true, seccion: 'pais', medio: 'El País', idioma: 'es', pais: 'ES', rss: 'https://elpais.com/rss', dominios: ['elpais.com'] });
  const intlEs = M.leerFuente('mundo-dw-es', { activa: true, seccion: 'mundo', medio: 'DW', idioma: 'es', pais: 'DE', alcance: 'internacional', rss: 'https://rss.dw.com/x', dominios: ['dw.com'] });
  const intlEn = M.leerFuente('mundo-aje-en', { activa: true, seccion: 'mundo', medio: 'AJE', idioma: 'en', pais: null, rss: 'https://aljazeera.com/rss', dominios: ['aljazeera.com'] });
  const intlZh = M.leerFuente('mundo-x-zh', { activa: true, seccion: 'mundo', medio: 'X', idioma: 'zh-TW', pais: null, rss: 'https://x.tw/rss', dominios: ['x.tw'] });
  const sinListas = M.leerConfig({ abierto: true });
  check('N1 · sin listas (lo de hoy): publican todas las fuentes, nacionales e internacionales',
    sinListas.paises.length === 0 && sinListas.idiomas.length === 0 && [nacPE, nacES, intlEs, intlEn, intlZh].every((f) => M.fuenteEnZona(f, sinListas)));
  const lanzamiento = M.leerConfig({ abierto: true, paises: ['pe', 'XX', 'PER', 3, 'PE'], idiomas: ['es-PE', 'EN', 'español', ''] });
  check('N2 · la configuración se normaliza: países ISO-2 en mayúsculas sin repetidos, idiomas base; lo inválido se ignora',
    JSON.stringify(lanzamiento.paises) === '["PE","XX"]' && JSON.stringify(lanzamiento.idiomas) === '["es","en"]', JSON.stringify([lanzamiento.paises, lanzamiento.idiomas]));
  const pe = M.leerConfig({ paises: ['PE'], idiomas: ['es', 'en'] });
  check('N3 · paises [PE] + idiomas [es, en]: Perú sí, España no; internacionales en español e inglés sí, en chino no',
    M.fuenteEnZona(nacPE, pe) && !M.fuenteEnZona(nacES, pe) && M.fuenteEnZona(intlEs, pe) && M.fuenteEnZona(intlEn, pe) && !M.fuenteEnZona(intlZh, pe));
  check('N4 · las dos listas son independientes: solo países → todos los internacionales; solo idiomas → todos los nacionales',
    M.fuenteEnZona(intlZh, M.leerConfig({ paises: ['PE'] })) && M.fuenteEnZona(nacES, M.leerConfig({ idiomas: ['en'] })) && !M.fuenteEnZona(intlEs, M.leerConfig({ idiomas: ['en'] })));
  check('N5 · el idioma base es el mismo criterio que el del cliente (zh-TW → zh, sr-Latn → sr, pt-BR → pt)',
    M.idiomaBase('zh-TW') === 'zh' && M.idiomaBase('sr-Latn') === 'sr' && M.idiomaBase('pt-BR') === 'pt' && M.fuenteEnZona(intlZh, M.leerConfig({ idiomas: ['zh'] })));
  const idx2 = leer('functions/src/motores/index.ts');
  check('N6 · la corrida aplica las zonas ANTES de descargar ningún feed',
    /\.filter\(\(f\) => fuenteEnZona\(f, cfg\)\)/.test(idx2) && idx2.indexOf('fuenteEnZona(f, cfg)') < idx2.indexOf('descargar(fuente.rss') && idx2.indexOf('descargar(fuente.rss') > 0);
  /* Con la lista real: cuántas fuentes quedarían para un lanzamiento en Perú (español + inglés internacional). */
  const lista = JSON.parse(leer('ops/motores/fuentes.json')).map((x) => M.leerFuente(x.id, { ...x, activa: true })).filter(Boolean);
  const enPeru = lista.filter((x) => M.fuenteEnZona(x, pe));
  check('N7 · con la lista real, Perú + internacional es/en deja solo fuentes de Perú o internacionales en es/en, y ninguna sección vacía',
    enPeru.length > 0 && enPeru.length < lista.length && enPeru.every((x) => (x.alcance === 'nacional' ? x.pais === 'PE' : ['es', 'en'].includes(M.idiomaBase(x.idioma))))
    && [...new Set(lista.map((x) => x.seccion.id))].filter((sec) => sec !== 'pais').every((sec) => enPeru.some((x) => x.seccion.id === sec)),
    `${enPeru.length}/${lista.length}`);
}

console.log(failures ? `\n✘ ${failures} fallo(s)` : '\n✔ Motores de contenido: todo en orden');
process.exit(failures ? 1 : 0);

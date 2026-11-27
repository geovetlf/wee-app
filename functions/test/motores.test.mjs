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
check('F1 · puerta cerrada = no descarga nada; sin duplicados con create; una fuente caída no tumba a las demás; topes por fuente y por día',
  /if \(!cfg\.abierto\) return resumen;/.test(idx) && idx.indexOf('if (!cfg.abierto) return resumen;') < idx.indexOf('descargar(fuente.rss)')
  && /\.create\(/.test(idx) && /code === 6/.test(idx) && /resumen\.fallidas\+\+/.test(idx) && /maxPorFuenteYCorrida/.test(idx) && /maxPorSeccionYDia/.test(idx));
check('F2 · sin IA ni APIs de pago: el motor no importa el motor de IA ni el Credit Engine; descarga solo por fetchText (https, tope de tamaño)',
  !/from '\.\.\/(engine|credits)\/(index|router|creditEngine)'/.test(idx) && /fetchText\(url, \{ provider: 'motores' \}\)/.test(idx) && /solo https/.test(leer('functions/src/engine/http.ts')));
check('F3 · nadie puede hacerse pasar por Weë: motor, enlace y pageId son marcas que solo escribe el servidor',
  /!\('motor' in request\.resource\.data\) && !\('enlace' in request\.resource\.data\) && !\('pageId' in request\.resource\.data\)/.test(leer('firestore.rules'))
  && /hasAny\(\['autonomo', 'ocultaPorDesactivacion', 'motor', 'enlace', 'pageId'\]\)/.test(leer('firestore.rules')));
check('F4 · exportada, en el mapa de funciones y SIN desplegar', /export \{ motoresDeContenido \} from '\.\/motores'/.test(leer('functions/src/index.ts')) && leer('ops/despliegue/grupos.json').includes('"funcion": "motoresDeContenido"'));

/* ── G. App: la tarjeta del titular, «Haz tu Weël sobre esto» y «Weëls sobre esto» ── */
{
  const cliente = leer('constants/motoresDeContenido.ts');
  const idsCliente = [...cliente.matchAll(/s\('([a-z_]+)', /g)].map((m) => m[1]);
  check('G1 · la app pinta EXACTAMENTE las secciones del servidor (mismos ids, mismo orden)', JSON.stringify(idsCliente) === JSON.stringify(C.SECCIONES.map((x) => x.id)), `${idsCliente.length} frente a ${C.SECCIONES.length}`);
  const card = leer('components/PostCard.tsx');
  check('G2 · un titular de motor se pinta con su tarjeta, decidido FUERA de PostCard (sin alterar sus hooks)',
    /if \(props\.post\.motor && props\.post\.enlace\) return <TarjetaDeTitular/.test(card) && /export default React\.memo\(PublicacionOTitular\);/.test(card));
  const tdt = leer('components/motores/TarjetaDeTitular.tsx');
  check('G3 · la tarjeta: cuenta oficial con su sección, abre la fuente SOLO si es https, «Haz tu Weël sobre esto» abre el compositor de Weëls con respondeA, y enseña los Weëls de la gente',
    /t\('weels\.motorOficial'\)/.test(tdt) && /\/\^https:\\\/\\\/\/i\.test\(enlace\.url\)/.test(tdt)
    && /const params = \{ kind: 'weel', respondeA: \{ postId: post\.id, titular: post\.content \} \};/.test(tdt) && /navegarEnLaRaiz\('Create', params\)/.test(tdt)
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
  try { P = moduloDeLaApp('utils/preferenciasDeContenido.ts', { '../constants/motoresDeContenido': { SECCIONES_VISIBLES: [{ id: 'gaming' }, { id: 'politica' }, { id: 'mundo' }] } }); } catch (e) { console.log('   (no se pudo evaluar:', e.message, ')'); }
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
  check('I2 · el feed no enseña titulares nacionales de OTRO país; los internacionales y lo de la gente, siempre; sin país conocido, todo',
    /p\.motor && p\.motor\.pais && miPais && p\.motor\.pais !== miPais/.test(pref) && /prefsDeSecciones, paisDeTitulares\)/.test(leer('screens/LandingScreen.tsx'))
    && /prefsDeSecciones, paisDeTitulares\)/.test(leer('screens/WebLandingScreen.tsx')));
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

/* ── J. Denunciar en los Weëls (2026-11-27): lo de la gente sí se denuncia; los titulares de Weë no se moderan ── */
{
  const reels = leer('screens/ReelsScreen.tsx');
  check('J1 · la pantalla de Weëls tiene «Denunciar» (la hoja única ReportSheet, tipo POST), solo con sesión y nunca en el propio',
    /import ReportSheet from '\.\.\/components\/ReportSheet';/.test(reels) && /user && !esMio && post\.id \?/.test(reels)
    && /objetivo=\{\{ type: 'POST', id: post\.id \}\} surface="weels"/.test(reels));
  check('J2 · la tarjeta del titular NO lleva «Denunciar» (decisión del dueño: los titulares no se moderan)', !/ReportSheet/.test(leer('components/motores/TarjetaDeTitular.tsx')));
}

console.log(failures ? `\n✘ ${failures} fallo(s)` : '\n✔ Motores de contenido: todo en orden');
process.exit(failures ? 1 : 0);

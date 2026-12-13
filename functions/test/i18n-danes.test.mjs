/*
 * EL DANÉS DE WEË.
 *
 * `da` entra por la misma puerta que los demás —una carpeta, una línea en el
 * registro, una fila en el catálogo—, sin una sola línea de lógica para él. Lo
 * que esta prueba vigila es lo que SOLO puede salir mal en danés:
 *
 * 1 · QUE ESTÉ ENTERO. Un traductor SIN respaldo frente a otro con él: si una
 *     clave faltara, el segundo la sacaría en inglés y el primero no.
 *
 * 2 · EL `one` DANÉS NO ES SOLO EL 1. `Intl.PluralRules('da')` da `one` también
 *     a 0,5 y a 1,5, así que ningún `_one` escribe un «1» a mano.
 *
 * 3 · LAS PALABRAS COMPUESTAS, JUNTAS («profilbillede», no «profil billede»), y
 *     las letras æ ø å, siempre: ni palabras noruegas ni suecas coladas.
 *
 * 4 · LAS DECISIONES DE LA GUÍA (docs/I18N-DANES.md): «du», comillas ”…», «fx»,
 *     «Log ind»/«Log ud», «AI», y el acento solo en los imperativos ambiguos.
 *
 * 5 · QUE `da-DK` FUNCIONE DE PUNTA A PUNTA: del aparato al idioma, a los
 *     formatos (14.30, 1.234,50 kr.) y al `<html lang="da">`.
 */
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(here, '../../');
const leer = (p) => fs.readFileSync(path.resolve(raiz, p), 'utf8');

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log((cond ? '✔ ' : '✘ ') + name + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};

/* ── El cargador diminuto de `i18n.test.mjs`: transpila y ejecuta, sin empaquetador. ── */
const ts = require('typescript');
const comoModulo = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
const rutaDe = (base) => (fs.existsSync(path.resolve(raiz, base + '.ts')) ? base + '.ts' : base + '/index.ts');
const cargados = new Map();
const cargar = async (ruta) => {
  if (cargados.has(ruta)) return cargados.get(ruta);
  let js = ts.transpileModule(leer(ruta), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const carpeta = path.posix.dirname(ruta.split(path.sep).join('/'));
  for (const [, rel] of js.matchAll(/from ['"](\.[^'"]*)['"]/g)) {
    const url = (await cargar(rutaDe(path.posix.normalize(path.posix.join(carpeta, rel))))).url;
    js = js.split(`from '${rel}'`).join(`from '${url}'`).split(`from "${rel}"`).join(`from "${url}"`);
  }
  const url = comoModulo(js);
  const resultado = { url, ns: await import(url) };
  cargados.set(ruta, resultado);
  return resultado;
};

const idiomas = (await cargar('i18n/idiomas.ts')).ns;
const resolver = (await cargar('i18n/resolver.ts')).ns;
const traducir = (await cargar('i18n/traducir.ts')).ns;
const formato = (await cargar('i18n/formato.ts')).ns;
const caja = (await cargar('i18n/caja.ts')).ns;
const registro = (await cargar('i18n/diccionarios.ts')).ns;
/*
 * Con los textos del servidor dentro (`textos/<idioma>/servidor/`): las preguntas y el plan de Weë AI, los errores,
 * el historial de Credits, los push y la página pública también los lee una persona danesa, así que todas las reglas
 * de abajo valen para ellos igual.
 */
const conServidor = async (codigo) => ({
  ...(await cargar(`i18n/textos/${codigo}/index.ts`)).ns[codigo],
  ...(await cargar(`i18n/textos/${codigo}/servidor/index.ts`)).ns.servidor,
});
const es = await conServidor('es');
const en = await conServidor('en');
const da = await conServidor('da');

const aplanar = (o, pre = '') => Object.entries(o).flatMap(([k, v]) =>
  typeof v === 'object' ? aplanar(v, pre + k + '.') : [[pre + k, v]]);
const DA = aplanar(da);
const ES = Object.fromEntries(aplanar(es));
const EN = Object.fromEntries(aplanar(en));

const MARCAS = /MyWeës|WeëAI|Weë(?:Studio|Design|Chef|Music|Fashion|Travel)|Weë (?:AI|Studio|Design|Photo|Writer|Music|Beauty|Chef|Home|Business|Travel|Brain|Credits|Inspira|Filmmaker)|WeeTalk|Weëls?|Ẅall|ËContact|ẄContact|Credits|Weë/gu;
/* Lo que no es danés y está bien que esté: marcas, huecos y los nombres de función de Weë Business. */
const NOMBRES_DE_PRODUCTO = /WhatsApp|Business Plan|Business Coach|Pricing Assistant|Brand Kit|Customer Insights|Business Ideas|Business Profile|My Business|Products & Catalog|YouTube Shorts|YouTube|TikTok|Instagram|Facebook|LinkedIn|Pinterest|Spotify|Google|Apple|WORLD EXPRESSIVE ENTITY/g;
const sinLoAjeno = (v) => String(v)
  .replace(/\{\{[\w.]+\}\}/g, ' ')
  .replace(/\\[nrt]/g, ' ')
  .replace(NOMBRES_DE_PRODUCTO, ' ')
  .replace(MARCAS, ' ');
/* Fronteras de palabra que saben de letras: `\b` es ASCII y no ve la «å». */
const palabra = (cuerpo, banderas = 'u') => new RegExp(`(?<![\\p{L}\\p{N}])(?:${cuerpo})(?![\\p{L}\\p{N}])`, banderas);
const muestra = (xs, f = ([k, v]) => `${k}: «${String(v).slice(0, 40)}»`) => xs.slice(0, 5).map(f).join(' | ');

console.log('\n── A · `da-DK` de punta a punta, sin lógica para el danés ──');
{
  const cat = idiomas.idiomaDelCatalogo('da');
  check('1) el catálogo lo ofrece: listo, «Dansk», de izquierda a derecha y sin variantes',
    cat?.listo === true && cat.nombreNativo === 'Dansk' && cat.direccion === 'ltr' && !cat.variantes
    && idiomas.filasDeIdioma().filter((f) => f.idioma === 'da').length === 1,
    JSON.stringify(cat));
  check('2) y su locale principal, `da-DK`, está entre los contemplados', idiomas.LOCALES_CONTEMPLADOS.includes('da-DK'));
  /*
   * Su propio diccionario: cada sección de `da` está tal cual en el registro. El registro le suma además los textos del
   * servidor (`textos/da/servidor/`), así que el objeto ya no es el mismo; las secciones sí.
   */
  check('3) el registro lo sirve con su propio diccionario, no por un alias',
    Object.keys(da).every((s) => registro.DICCIONARIOS.da[s] === da[s]) && !!registro.DICCIONARIOS.da.preguntas
    && registro.idiomasConDiccionario().includes('da'));

  const disponibles = registro.idiomasConDiccionario();
  const elegir = (elegido, aparato) => resolver.elegirIdioma(elegido, aparato, disponibles);
  const delAparato = elegir(null, ['da-DK']);
  check('4) un aparato en `da-DK` recibe danés, con sus formatos',
    delAparato.idioma === 'da' && delAparato.locale === 'da-DK' && delAparato.origen === 'aparato', JSON.stringify(delAparato));
  check('5) también si solo dice `da`, o si el danés va primero en su lista',
    elegir(null, ['da']).idioma === 'da' && elegir(null, ['da-DK', 'en-US']).idioma === 'da');
  check('5b) y un noruego o un sueco NO reciben danés por parecido: cada uno el suyo, o inglés',
    elegir(null, ['nb-NO']).idioma === 'nb' && elegir(null, ['sv-SE']).idioma === 'sv'); /* el noruego tiene su diccionario desde el lote L1 */
  check('6) la cadena de respaldo: `da-DK` → `da` → inglés',
    resolver.cadenaDeRespaldo('da-DK').join('>') === 'da-DK>da>en', resolver.cadenaDeRespaldo('da-DK').join('>'));
  check('7) lo elegido a mano gana al aparato, en las dos direcciones',
    elegir('es', ['da-DK']).idioma === 'es' && elegir('da', ['es-PE', 'en-US']).idioma === 'da'
    && elegir('da', ['es-PE']).origen === 'elegido');
  check('8) la lengua del texto es `da`: la página se anuncia como `<html lang="da">`',
    resolver.etiquetaDelTexto('da', 'da-DK') === 'da' && resolver.etiquetaDelTexto('en', 'da-DK') === 'en');

  /* Los formatos los escribe `Intl`: se comprueba la FORMA. `\s` casa también el espacio duro que usa CLDR. */
  const dia = Date.UTC(2026, 9, 1, 12, 30);
  const fecha = formato.formatearFecha(dia, 'da-DK');
  const numero = formato.formatearNumero(1234567.89, 'da-DK');
  const coronas = formato.formatearMoneda(1234.5, 'da-DK', 'DKK');
  const porcentaje = formato.formatearPorcentaje(0.6, 'da-DK');
  const hace = formato.formatearTiempoRelativo(dia - 3 * 24 * 3600 * 1000, 'da-DK', dia);
  const lista = formato.formatearLista(['A', 'B', 'C'], 'da-DK');
  const hora = formato.formatearHora(new Date(2026, 9, 1, 14, 30), 'da-DK');
  check('9) la fecha danesa: «1. oktober 2026», con punto tras el día y el mes en minúscula', /^1\. oktober 2026$/.test(fecha), fecha);
  check('10) los números con punto de miles y coma decimal', /^1\.234\.567,89$/.test(numero), numero);
  check('11) la corona detrás, con su espacio y su punto: «1.234,50 kr.»', /^1\.234,50\skr\.$/.test(coronas), coronas);
  check('12) el porcentaje con un espacio delante del signo: «60 %»', /^60\s%$/.test(porcentaje), porcentaje);
  check('13) «hace 3 días» lo escribe Intl, en danés', /for 3 dage siden/.test(hace), hace);
  check('14) las listas se unen con «og», sin coma delante', /^A, B og C$/.test(lista), lista);
  check('14b) la hora con punto: «14.30»', /^14\.30$/.test(hora), hora);
  check('15) la distancia en el sistema métrico',
    formato.sistemaDeMedida('da-DK') === 'metrico' && /km/.test(formato.formatearDistancia(5000, 'da-DK')), formato.formatearDistancia(5000, 'da-DK'));
  check('16) la fecha de nacimiento se pide día · mes · año', formato.ordenDeLaFecha('da-DK').join() === 'day,month,year',
    formato.ordenDeLaFecha('da-DK').join());
  check('16b) los contadores se abrevian a la danesa: «12,4 t»', /^12,4\st\.?$/.test(formato.formatearNumero(12400, 'da-DK', { notation: 'compact', maximumFractionDigits: 1 })),
    formato.formatearNumero(12400, 'da-DK', { notation: 'compact', maximumFractionDigits: 1 }));
}

console.log('\n── B · Entero: sin respaldo, sin huecos, sin nada sin traducir ──');
{
  const solo = traducir.crearTraductor('da-DK', { da }, { modoDesarrollo: false });
  const conRespaldo = traducir.crearTraductor('da-DK', { da, es, en }, { modoDesarrollo: false });
  const valores = { contador: 2, nombre: 'Mette', titulo: 'T', lista: 'L', cantidad: 3, saldo: 10 };
  const distintas = Object.keys(ES).filter((k) => !/_(one|other)$/.test(k) || k.endsWith('_other'))
    .map((k) => k.replace(/_other$/, ''))
    .filter((k) => solo(k, valores) !== conRespaldo(k, valores));
  check('17) sin español ni inglés detrás, el danés dice exactamente lo mismo',
    distintas.length === 0, distintas.slice(0, 5).join(' ') || `${Object.keys(ES).length} claves`);
  const vacias = DA.filter(([, v]) => typeof v !== 'string' || v.trim() === '');
  check('18) ninguna cadena vacía', vacias.length === 0, vacias.slice(0, 5).map(([k]) => k).join(' ') || 'ninguna');

  /* Ninguna palabra española suelta (solo las que NO existen en danés: «en», «de», «for», «med» sí son danesas). */
  const ESPANOL = palabra('los|las|con|una|que|por|más|desde|cuando|puedes|aquí|está|están|tus|mis|nuestro|usted|para|también|ahora', 'iu');
  const conEspanol = DA.filter(([, v]) => ESPANOL.test(sinLoAjeno(v)));
  check('19) ninguna palabra española colada en una frase danesa', conEspanol.length === 0, muestra(conEspanol) || 'limpio');
  /* Ni inglés: palabras que en danés no existen («to», «for», «her» sí son danesas y por eso no están). */
  const INGLES = palabra('the|your|you|and|with|this|please|click|from|will|yet|our|their|here|there|settings|account|create|upload your|share your', 'iu');
  const conIngles = DA.filter(([, v]) => INGLES.test(sinLoAjeno(v)));
  check('19b) ninguna palabra inglesa colada (salvo marcas y nombres de producto)', conIngles.length === 0, muestra(conIngles) || 'limpio');

  /* Lo que se escribe igual en danés que en español o en inglés, con su porqué. */
  const IGUALES = new Map([
    ['menu.pages', '«WeëPages» es el nombre de la función (marca), no se traduce'],
    ['pages.type_influencer', '«Influencer» es la palabra danesa (tipo de página de WeëPages)'],
    ['pages.type_institution', '«Institution» es la palabra danesa (tipo de página de WeëPages)'],
    ['wall.demoBadge', '«Demo» es la palabra danesa (etiqueta del modo demo)'],
    ['music.startInstrumental', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.groupGenre', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.advTempo', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.genre_pop', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.genre_rock', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.genre_latin', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.genre_jazz', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.genre_folk', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.genre_reggaeton', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.voice_duet', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.result_instrumental', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.result_jingle', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.result_loop', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.refStop', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.toolEq', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.section_intro', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.section_outro', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.instr_guitar', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.instr_synth', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.solo', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.eqTitle', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.fx_limiter', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.trRemix', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.trVariation', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.export_midi', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.exportDownload', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['music.capMidi', 'término musical o técnico internacional que se escribe igual (Weë Music)'],
    ['aiAvatar.faceOval', '«Oval» es la palabra danesa'],
    ['aiAvatar.accPiercing', '«Piercing» es la palabra danesa'],
    ['business.shortcutAnalyze', '«Analyse», el sustantivo danés'],
    ['business.brandLogo', '«Logo» es la palabra danesa'],
    ['business.typeVideo', '«Video» es la palabra danesa'],
    ['catalogo.musicEj1Subtitle', '«Pop», nombre del género musical'],
    ['catalogo.musicEj2Subtitle', '«Reggaeton», nombre del género musical'],
    ['catalogo.musicEj3Subtitle', '«Rock», nombre del género musical'],
    ['catalogo.studioAcPhotosTitle', '«Fotos», el plural danés de «foto» (Retskrivningsordbogen)'],
    ['catalogo.chefEj1Title', '«Pasta carbonara» es el nombre de un plato: no se traduce'],
    ['catalogo.chefEj4Title', '«Lomo saltado» es el nombre de un plato: no se traduce'],
    ['catalogo.writerEj1Subtitle', '«Science fiction», el nombre danés del género'],
    ['catalogo.writerEj3Subtitle', '«Drama», el género, se escribe igual en danés'],
    ['catalogo.writerEj5Subtitle', '«Motivation» es la palabra danesa'],
    ['chef.nuProtein', '«Protein» es la palabra danesa'],
    ['common.send', '«Send», el imperativo danés de «sende»'],
    ['weeai.send', '«Send», el imperativo danés de «sende»'],
    ['weetalk.send', '«Send», el imperativo danés de «sende»'],
    ['weeai.sendForCredits', '«Send for … Credits» es la frase danesa'],
    ['composer.kindVideo', '«Video» es la palabra danesa'],
    ['creaciones.kindVideo', '«Video» es la palabra danesa'],
    ['studio.grpVideo', '«Video» es la palabra danesa'],
    ['studio.kindVideo', '«Video» es la palabra danesa'],
    ['creaciones.download', '«Download» es el botón danés (glosario § 9.1, pareja de «Upload»)'],
    ['creator.areaStudioPhotos', 'la marca y «Fotos», el plural danés'],
    ['credits.free', '«Gratis» es la palabra danesa'],
    ['credits.balanceAfter', '«Saldo», la palabra de la banca danesa'],
    ['design.valMetal', '«Metal» es la palabra danesa'],
    ['engine.modalityVideo', '«video» es la palabra danesa'],
    ['filmmaker.presetStories', '«Stories», el formato de las redes, como lo dicen en danés quienes publican (Instagram)'],
    ['filmmaker.format', '«Format» es la palabra danesa'],
    ['studio.optFormat', '«Format» es la palabra danesa'],
    ['filmmaker.storyboard', '«Storyboard», el préstamo que usa el cine danés'],
    ['filmmaker.sceneNumber', '«Scene» es la palabra danesa'],
    ['filmmaker.scenes_one', '«scene» es la palabra danesa'],
    ['filmmaker.whereScene', '«Scene» es la palabra danesa'],
    ['filmmaker.references_one', '«reference» es la palabra danesa'],
    ['studio.settingsReferences_one', '«reference» es la palabra danesa'],
    ['studio.reference', '«Reference» es la palabra danesa'],
    ['filmmaker.takeQualityStandard', '«Standard» es la palabra danesa'],
    ['studio.valStandard', '«Standard» es la palabra danesa'],
    ['help.footer', 'la marca, «WORLD EXPRESSIVE ENTITY» y la versión: solo cambia «version», que en danés se escribe igual'],
    ['moderation.reasonSpam', '«Spam» es la palabra danesa'],
    ['profile.bioLabel', '«Bio», la palabra del glosario (como Instagram en danés)'],
    ['profile.tabLikes', '«Likes», el contador danés (Retskrivningsordbogen: like, likes)'],
    ['projects.emojiLabel', '«Emoji» es la palabra danesa'],
    ['weeai.emojiLabel', '«Emoji» es la palabra danesa'],
    ['settings.engineAdmin', '«Weë AI Engine» es el nombre del producto (el WEË AI ENGINE)'],
    ['settings.sectionInfo', '«Information» es la palabra danesa'],
    ['studio.optTone', '«Tone» es la palabra danesa'],
    ['studio.optType', '«Type» es la palabra danesa'],
    ['studio.valIllustration', '«Illustration» es la palabra danesa'],
    ['studio.valNeutral', '«Neutral» es la palabra danesa'],
    ['studio.voxAccent', '«Accent» es la palabra danesa'],
    ['studio.wrBlogs', '«Blogs» es la palabra danesa'],
    ['studio.wrEssays', '«Essays» es la palabra danesa'],
    ['studio.wrPodcasts', '«Podcasts» es la palabra danesa'],
    ['studio.xpTimelapse', '«Timelapse» es la palabra danesa'],
    ['studio.xpMakeup', '«Makeup» es la palabra danesa'],
    ['fashion.optMakeup', '«Makeup» es la palabra danesa'],
    ['fashion.galMakeup', '«Makeup» es la palabra danesa'],
    ['studio.xpOutfit', '«Outfit» es la palabra danesa'],
    ['studio.xpStyling', '«Styling» es la palabra danesa'],
    ['studio.camDrone', '«Drone» es la palabra danesa'],
    ['studio.mvTilt', '«Tilt», el término danés del movimiento de cámara'],
    /* WeëTravel (2026-11-06): marca, nombre propio DEMO o palabra igual en danés. */
    ['travel.demo', 'WeëTravel (2026-11-06): marca: «DEMO» señala los datos simulados del prototipo'],
    ['travel.travelSafe', 'WeëTravel (2026-11-06): marca: «Travel Safe» es el nombre de la sección'],
    ['travel.budgetPlanner', 'WeëTravel (2026-11-06): palabra igual en danés: «Budget» (DDO)'],
    ['travel.wzBudget', 'WeëTravel (2026-11-06): palabra igual en danés: «Budget» (DDO)'],
    ['travel.budget', 'WeëTravel (2026-11-06): palabra igual en danés: «Budget» (DDO)'],
    ['travel.expTransport', 'WeëTravel (2026-11-06): palabra igual en danés: «Transport»'],
    ['travel.transportInfo', 'WeëTravel (2026-11-06): palabra igual en danés: «Transport»'],
    ['travel.pcTransport', 'WeëTravel (2026-11-06): palabra igual en danés: «Transport»'],
    ['travel.free', 'WeëTravel (2026-11-06): palabra igual en danés: «Gratis»'],
    ['travel.cuscoName', 'WeëTravel (2026-11-06): nombre propio DEMO'],
    ['travel.santoriniName', 'WeëTravel (2026-11-06): nombre propio DEMO'],
    ['travel.kyotoName', 'WeëTravel (2026-11-06): nombre propio DEMO'],
    ['travel.parisName', 'WeëTravel (2026-11-06): nombre propio DEMO'],
    ['travel.oaxacaName', 'WeëTravel (2026-11-06): nombre propio DEMO'],
    ['travel.marrakechName', 'WeëTravel (2026-11-06): nombre propio DEMO'],
    ['travel.baliName', 'WeëTravel (2026-11-06): nombre propio DEMO'],
    ['travel.costaRicaName', 'WeëTravel (2026-11-06): nombre propio DEMO'],
    ['travel.islandiaF2', 'WeëTravel (2026-11-06): nombre propio DEMO: el plato «Skyr»'],
    ['travel.baliF2', 'WeëTravel (2026-11-06): nombre propio DEMO: el plato «Satay»'],
    /* Los textos del servidor. */
    ['opciones.studioStyleElegant', '«Elegant» es la palabra danesa'],
    ['opciones.musicStylePop', '«Pop», nombre del género musical'],
    ['opciones.musicStyleRock', '«Rock», nombre del género musical'],
    ['plan.calidadEstandar', '«Standard» es la palabra danesa'],
    ['movimientos.studioVideo', 'la marca y «video», que es la palabra danesa'],
    ['resultado.presupuesto', '«Budget» es la palabra danesa (DDO)'],
    ['resultado.presupuestoPalabra', '«budget» es la palabra danesa (DDO)'],
    ['resultado.escena', '«Scene» es la palabra danesa'],
    ['weeai.ch_robot', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.ch_astronauta', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.sc_selva', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.sc_neon', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.sc_cafe', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.sc_zen', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.cl_vintage', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.cl_gala', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.cl_festival', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.cl_retro', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.cl_minimal', 'catálogo de elementos (2026-11-16): préstamo internacional que se escribe igual'],
    ['weeai.scene', '«Scene» es la palabra danesa (portada de WeëAI, 2026-11-15)'],
    /* Ficha del personaje (2026-11-22). */
    ['character.statusLabel', '«Status» es la palabra danesa (Retskrivningsordbogen); «Tilstand» es el estado físico de algo'],
    ['character.statusLine', '«Status: …», la misma palabra danesa con su hueco'],
    /* Weë Filmmaker, Weëls, WeëPages y Publicar (2026-11-27): palabras que en danés se escriben igual, y nombres propios. */
    ['filmmaker.hubTypeSeries', '«Serie» es la palabra danesa'],
    ['filmmaker.projFormat', '«Format» es la palabra danesa'],
    ['filmmaker.styleAnime', '«Anime», el género, se escribe igual en danés'],
    ['filmmaker.styleNoir', '«Film noir», el nombre del género que usa el cine danés'],
    ['filmmaker.styleVintage', '«Vintage» es la palabra danesa'],
    ['filmmaker.refRoleReference', '«Reference» es la palabra danesa'],
    ['filmmakerSonido.filterTone', '«Tone» (de una voz) es la palabra danesa'],
    ['filmmakerSpecs.model', '«Model» (de IA) es la palabra danesa (glosario § 9.1)'],
    ['filmmakerSpecs.typeVideo', '«Video» es la palabra danesa'],
    ['home.premiere', '«Premiere» es la palabra danesa (estreno)'],
    ['pages.type_illustration', '«Illustration» es la palabra danesa'],
    ['pages.type_design', '«Design» es la palabra danesa (glosario § 9.1)'],
    ['pages.f_genre', '«Genre» (artístico) es la palabra danesa'],
    ['pages.f_format', '«Format» es la palabra danesa'],
    ['pages.sec_portfolio', '«Portfolio» es la palabra danesa'],
    ['pages.sec_links', '«Links» es la palabra danesa (plural de «link»)'],
    ['publicar.estiloIlustracion', '«Illustration» es la palabra danesa'],
    ['publicar.estiloAnime', '«Anime», el género, se escribe igual en danés'],
    ['publicar.descargar', '«Download» es el botón danés (glosario § 9.1, pareja de «Upload»)'],
    ['weeai.portadaFilmmaker', '«Filmmaker», nombre de la experiencia (marca)'],
    ['weels.motorSeccion_gaming', '«Gaming» es como se dice en danés'],
    ['weels.motorSeccion_fitness', '«Fitness» es la palabra danesa'],
    ['weels.escSummaryScene', '«Scene» es la palabra danesa'],
    ['weels.witeOriginal', '«Original» es la palabra danesa'],
    ['weels.figura_pachacutec', 'nombre propio: en danés se escribe igual (Pachacútec)'],
    ['weels.figura_tupac_amaru_ii', 'nombre propio: en danés se escribe igual'],
    ['weels.figura_miguel_grau', 'nombre propio: en danés se escribe igual'],
    ['weels.figura_san_martin', 'nombre propio: en danés se escribe igual'],
    ['weels.figura_simon_bolivar', 'nombre propio: en danés se escribe igual'],
    ['weels.figura_abraham_lincoln', 'nombre propio: en danés se escribe igual'],
    ['weels.figura_napoleon', 'nombre propio: en danés «Napoleon Bonaparte», sin tilde, como en inglés'],
    ['weels.figura_leonardo_da_vinci', 'nombre propio: en danés se escribe igual'],
    ['weels.figura_shakespeare', 'nombre propio: en danés se escribe igual'],
    ['weels.figura_mozart', 'nombre propio: en danés se escribe igual'],
    ['avatarLive.modeAvatar', '«Avatar» es la palabra danesa (Den Danske Ordbog), igual que en español (avatar en vivo, 2026-12-13)'],
    ['avatarLive.recordStop', '«Stop» es el imperativo danés de «stoppe» y lo que pone en el botón de parar (avatar en vivo, 2026-12-13)'],
  ]);
  const copiadas = DA.filter(([k, v]) => !IGUALES.has(k) && /\p{L}{3,}/u.test(sinLoAjeno(v)) && (ES[k] === v || EN[k] === v));
  if (process.env.DETALLE) console.log(copiadas.map(([k, v]) => `${k} = ${v}`).join('\n'));
  check('20) ninguna cadena copiada tal cual del español o del inglés, salvo las que se escriben igual con su porqué',
    copiadas.length === 0, muestra(copiadas) || `${IGUALES.size} iguales a propósito`);
  const sobranIguales = [...IGUALES.keys()].filter((k) => !(k in Object.fromEntries(DA)));
  check('20b) y la lista de excepciones no nombra claves que no existen', sobranIguales.length === 0, sobranIguales.join(' ') || 'al día');
}

console.log('\n── C · Número: `one` y `other`, y el `one` danés no es solo el 1 ──');
{
  const r = new Intl.PluralRules('da');
  check('21) `Intl` declara `one` y `other` para el danés; el cero es `other` y 1,5 es `one`',
    r.resolvedOptions().pluralCategories.join(',') === 'one,other' && r.select(0) === 'other' && r.select(1) === 'one' && r.select(1.5) === 'one',
    r.resolvedOptions().pluralCategories.join(','));
  const plano = Object.fromEntries(DA);
  const inventadas = Object.keys(plano).filter((k) => /_(zero|two|few|many)$/.test(k));
  check('22) y no hay formas de plural inventadas', inventadas.length === 0, inventadas.join(' ') || 'ninguna');
  const solo = traducir.crearTraductor('da-DK', { da }, { modoDesarrollo: false });
  const pares = Object.keys(plano).filter((k) => k.endsWith('_one') && k.replace(/_one$/, '_other') in plano).map((k) => k.replace(/_one$/, ''));
  const malElegidas = pares.filter((k) => {
    const con = (n) => ({ contador: n, cantidad: n, titulo: 'T', lista: 'L', nombre: 'N' });
    return solo(k, con(1)) !== solo(`${k}_one`, con(1)) || solo(k, con(3)) !== solo(`${k}_other`, con(3));
  });
  check('23) con 1 sale la forma de uno y con 3 la de varios', malElegidas.length === 0 && pares.length > 20,
    malElegidas.slice(0, 3).join(' ') || `${pares.length} pares`);
  /* El `one` danés cubre 0,5 y 1,5: un `_one` que escribe «1» a mano mentiría con «1,5». */
  const unoAMano = DA.filter(([k, v]) => k.endsWith('_one') && /(?<![\p{L}\p{N}])1(?![\p{N},.])/u.test(v.replace(/\{\{[^}]*\}\}/g, '')));
  check('23b) ningún `_one` escribe un «1» a mano: lleva {{contador}}', unoAMano.length === 0, muestra(unoAMano) || 'todos con hueco');
}

console.log('\n── D · Los huecos, intactos ──');
{
  const huecos = (v) => [...new Set([...String(v).matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]))].sort().join(',');
  const mal = DA.filter(([k, v]) => {
    const e = ES[k];
    const otra = k.endsWith('_one') ? ES[k.replace(/_one$/, '_other')] : undefined;
    return e !== undefined && huecos(e) !== huecos(v) && (otra === undefined || huecos(otra) !== huecos(v));
  });
  check('24) los mismos huecos que el español, con los mismos nombres', mal.length === 0,
    mal.slice(0, 4).map(([k, v]) => `${k}: es[${huecos(ES[k])}] da[${huecos(v)}]`).join(' | ') || 'idénticos');
  const rotos = DA.filter(([, v]) => /\{\{(?![\w.]+\}\})|(?<!\{\{[\w.]+)\}\}|\{[\w.]+\}(?!\})/.test(v.replace(/\{\{[\w.]+\}\}/g, '')));
  check('25) ninguna llave suelta ni un hueco a medio escribir', rotos.length === 0, rotos.slice(0, 4).map(([k]) => k).join(' ') || 'limpio');
  const bordes = DA.filter(([k, v]) => typeof ES[k] === 'string' && (/^\s/.test(ES[k]) !== /^\s/.test(v) || /\s$/.test(ES[k]) !== /\s$/.test(v)));
  check('26) los espacios del borde, donde los tiene el español (esas piezas se pegan en pantalla)', bordes.length === 0, muestra(bordes) || 'iguales');
  /* Nada pegado a un hueco: ni la forma definida («{{nombre}}en») ni un genitivo («{{nombre}}s»). */
  const pegados = DA.filter(([, v]) => /\}\}[a-zæøå]/u.test(v));
  check('27) ninguna terminación pegada a un {{hueco}}', pegados.length === 0, muestra(pegados) || 'ninguna');
  const porcentajePegado = DA.filter(([, v]) => /\{\{\w+\}\}%|\d%/.test(v));
  check('28) el signo de porcentaje va separado por un espacio: «40 %»', porcentajePegado.length === 0, muestra(porcentajePegado) || 'bien');
}

console.log('\n── E · Danés escrito como danés ──');
{
  const noNfc = DA.filter(([, v]) => v !== v.normalize('NFC'));
  check('29) todo en NFC', noNfc.length === 0, noNfc.slice(0, 4).map(([k]) => k).join(' ') || 'todo');
  const conLetras = DA.filter(([, v]) => /[æøåÆØÅ]/.test(v)).length;
  check('30) el danés lleva sus letras: æ ø å aparecen en buena parte del diccionario', conLetras > DA.length / 5, `${conLetras} de ${DA.length} cadenas`);
  const SIN_LETRAS = palabra('sog|soeg|hjalp|hjaelp|naste|naeste|prov igen|proev|folg|foelg|fallesskab\\p{L}*|faellesskab\\p{L}*|tilfoj|tilfoej|abn|aabn|aendr\\p{L}*|faerdig|fardig|vaelg|laes mere|indlaeser', 'iu');
  const asciificadas = DA.filter(([, v]) => SIN_LETRAS.test(v));
  check('31) ninguna palabra sin su æ, ø u å', asciificadas.length === 0, muestra(asciificadas, ([k, v]) => `${k}: «${v.match(SIN_LETRAS)[0]}»`) || 'limpio');
  /* Ni noruego ni sueco: palabras parecidas que en danés están mal. */
  const VECINAS = palabra('innstillinger|passord|logg inn|lukk|søk|hjelp|tilbake|neste|ferdig|slett|bruker|avbryt|kanskje|melding|och|inte|inställningar|spara|sök', 'iu');
  const vecinas = DA.filter(([, v]) => VECINAS.test(sinLoAjeno(v)) || /[äöÄÖ]/.test(sinLoAjeno(v)));
  check('31b) ninguna palabra noruega o sueca, ni ä u ö', vecinas.length === 0, muestra(vecinas) || 'limpio');
  /* Compuestos juntos: lo que en danés es una palabra no se parte. */
  const PARTIDOS = palabra('profil billede|bruger navn|adgangs kode|e-mail adresse|video redigering|start side|kontakt liste|lyd fil|billed fil|video fil|projekt navn|søge felt|tekst felt|konto indstillinger|notifikations indstillinger|privatlivs politik|indkøbs liste|forside billede', 'iu');
  const partidos = DA.filter(([, v]) => PARTIDOS.test(v));
  check('32) ninguna palabra compuesta partida (særskrivning)', partidos.length === 0, muestra(partidos, ([k, v]) => `${k}: «${v.match(PARTIDOS)[0]}»`) || 'limpio');
  check('32b) control: la regla reconoce la særskrivning y deja pasar lo que está bien',
    ['Skift profil billede', 'Angiv bruger navn'].every((m) => PARTIDOS.test(m))
    && ['Skift profilbillede', 'Angiv brugernavn', 'Upload et billede'].every((b) => !PARTIDOS.test(b)));
  const tresPuntos = DA.filter(([, v]) => /\.\.\./.test(v));
  check('33) los puntos suspensivos son «…», un carácter', tresPuntos.length === 0, tresPuntos.slice(0, 4).map(([k]) => k).join(' ') || 'bien');
  /* Comillas ”…” (guía § 5): ni las españolas «» —que en danés apuntarían al revés— ni “ „. */
  const comillasAjenas = DA.filter(([, v]) => /[«»“„]/.test(v));
  check('33b) comillas danesas de Weë: ”…”', comillasAjenas.length === 0, muestra(comillasAjenas) || 'bien');
  /* «Du», nunca el «De» de cortesía; y sin «venligst». */
  const CORTESIA = /(?<=[\p{L}\p{N},] )(?:De|Dem|Deres)(?![\p{L}])|(?<![\p{L}])venligst(?![\p{L}])/u;
  const cortesia = DA.filter(([, v]) => CORTESIA.test(sinLoAjeno(v)));
  check('33c) se tutea: ningún «De/Dem/Deres» de cortesía ni «venligst»', cortesia.length === 0, muestra(cortesia) || 'du');
  /* Mayúscula de frase: nada de «Rediger Profil» con Cada Palabra En Mayúscula. */
  const MAYUSCULAS_A_PROPOSITO = new Set([
    'brain.slogan' /* «Drøm · Spørg · Skab · Forbind»: cuatro imperativos de marca, cada uno con su mayúscula, como el español */,
    'nav.brandSlogan' /* «Drøm · Skab · Forbind»: el eslogan de Weë, tres imperativos de marca con su mayúscula (decisión del dueño, 2026-11-04) */,
    'filmmaker.presetShorts' /* «YouTube Shorts»: nombre de producto */,
    'business.shareProfile', 'business.businessPlan', 'business.businessCoach', 'business.pricing', 'business.brandKit',
    'business.customerInsights', 'business.businessIdeas' /* nombres de producto de Weë Business (decisión del usuario, 2026-09-16) */,
    'travel.travelSafe', 'travel.costaRicaName' /* WeëTravel (2026-11-06): «Travel Safe» es marca y «La Fortuna» nombre propio DEMO */,
    'home.viewPage' /* «Se WeëPage»: WeëPage es el nombre de la función (marca) */, 'onboarding.weeNamePlaceholder' /* «Fx Lina Shade»: un nombre propio de ejemplo */,
    'weels.figura_miguel_grau', 'weels.figura_simon_bolivar', 'weels.figura_abraham_lincoln', 'weels.figura_napoleon', 'weels.figura_shakespeare',
    'weels.figura_mozart', 'weels.figura_julio_cesar' /* figuras históricas de Weëls: nombres propios */,
  ]);
  const tituloIngles = DA.filter(([k, v]) => {
    if (MAYUSCULAS_A_PROPOSITO.has(k)) return false;
    const palabras = sinLoAjeno(v).split(/\s+/).filter((w) => /^\p{L}/u.test(w));
    return palabras.length >= 2 && palabras.slice(1).every((w) => /^\p{Lu}\p{Ll}/u.test(w));
  });
  check('33d) mayúscula solo al principio de la frase, no en cada palabra', tituloIngles.length === 0, muestra(tituloIngles) || 'bien');
}

console.log('\n── F · Las decisiones de la guía ──');
{
  /* Acento solo donde el imperativo se leería como otra palabra (guía § 3): «Generér», nunca «Generer». */
  /* Solo cuenta como imperativo lo que en español empieza por un verbo: «Informes» («Rapporter») es un sustantivo. */
  const VERBO_ES = /^(?:Generar|Genera|Copiar|Copia|Reportar|Denunciar|Marcar|Ordenar|Archivar|Comprobar|Importar|Exportar)(?![\p{L}])/u;
  const sinAcento = DA.filter(([k, v]) => VERBO_ES.test(ES[k] || '') && /^(?:Generer|Kopier|Rapporter|Marker|Sorter|Arkiver|Kontroller|Importer|Eksporter)(?![\p{L}])/u.test(v));
  check('34) los imperativos ambiguos llevan su acento: Generér, Kopiér, Rapportér…', sinAcento.length === 0, muestra(sinAcento) || 'bien');
  check('34c) control: «Generer» como botón se caza, y «Rapporter» como sustantivo no',
    VERBO_ES.test('Generar imagen') && !VERBO_ES.test('Informes') && /^(?:Generer)(?![\p{L}])/u.test('Generer billede'));
  const CON_ACENTO_DE_MAS = /^(?:Redigér|Annullér|Blokér|Aktivér|Installér|Publicér)(?![\p{L}])/u;
  const acentoDeMas = DA.filter(([, v]) => CON_ACENTO_DE_MAS.test(v));
  check('34b) y los demás no lo llevan: Rediger, Annuller, Bloker, Aktiver', acentoDeMas.length === 0, muestra(acentoDeMas) || 'bien');
  /* Una sola pareja para entrar y salir: «Log ind» / «Log ud». */
  const OTRA_PAREJA = /(?<![\p{L}])Log (?:på|af)(?![\p{L}])/u;
  const pareja = DA.filter(([, v]) => OTRA_PAREJA.test(v));
  check('35) entrar y salir: «Log ind» / «Log ud», nunca «Log på» / «Log af»', pareja.length === 0, muestra(pareja) || 'bien');
  /* «kunstig intelligens» solo donde el español escribe «Inteligencia Artificial» entero, en un texto que explica (guía § 9.1). */
  const ki = DA.filter(([k, v]) => palabra('KI').test(v) || (/kunstig intelligens/i.test(v) && !/inteligencia artificial/i.test(ES[k] || '')));
  check('36) la IA es «AI», nunca «KI»; «kunstig intelligens» solo donde el español lo escribe entero', ki.length === 0, muestra(ki) || 'AI');
  const feks = DA.filter(([, v]) => /f\.eks\./i.test(v));
  check('37) «fx», no «f.eks.»', feks.length === 0, muestra(feks) || 'fx');
  /* Cancelar no es deshacer: «Annuller» es cancelar y «Fortryd», deshacer. */
  const cancelar = DA.filter(([k, v]) => /^Cancelar$/.test(ES[k] || '') && v !== 'Annuller');
  check('38) «Cancelar» es siempre «Annuller»', cancelar.length === 0, muestra(cancelar) || 'Annuller');
}

console.log('\n── G · La búsqueda y la caja respetan el danés ──');
{
  check('39) para buscar, æ ø å siguen siendo sus letras: «Århus» no es «Arhus»',
    caja.paraBuscar('Århus') === 'århus' && caja.paraBuscar('Århus') !== caja.paraBuscar('Arhus') && caja.paraBuscar('ØL') === 'øl');
  check('40) y la inicial sube con su letra: «ændr» → «Ændr»', caja.conMayusculaInicial('ændr', 'da-DK') === 'Ændr');
  check('40b) y se ordena a la danesa: æ ø å detrás de la z', ['å', 'z', 'ø', 'a', 'æ'].sort(new Intl.Collator('da').compare).join('') === 'azæøå');
}

console.log('\n── H · El dinero y las marcas ──');
{
  /* La moneda no se traduce: «Credits», nunca «kreditter»; «kreditkort», la tarjeta, sí es danés. */
  const MONEDA = /(?<![\p{L}])[Kk]redit(?:ter|terne|ten|s)?(?![\p{L}])/u;
  const moneda = DA.filter(([, v]) => MONEDA.test(v));
  check('41) «Credits» nunca se traduce (kredit, kreditter)', moneda.length === 0, muestra(moneda) || 'limpio');
  const perdidos = DA.filter(([k, v]) => /Credits/.test(ES[k] || '') && !/Credits/.test(v));
  check('42) cada «Credits» del español sigue en su clave danesa', perdidos.length === 0, perdidos.slice(0, 4).map(([k]) => k).join(' ') || 'todos');
  const LISTA = ['Weë', 'Weë AI', 'Weë Studio', 'Weë Chef', 'Weë Design', 'Weë Travel', 'Weë Business', 'Weë Music', 'Weë Inspira',
    'Weëls', 'Ẅall', 'Weë Credits', 'ËContact', 'ẄContact', 'Credits', 'WeeTalk', 'Weë Brain', 'Weë Photo', 'Weë Writer', 'Weë Beauty', 'Weë Home'];
  const escapar = (m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const perdidas = [];
  for (const [k, v] of DA) {
    const e = ES[k];
    if (typeof e !== 'string') continue;
    for (const m of LISTA) {
      const re = new RegExp(`(?<![\\p{L}])${escapar(m)}(?![\\p{L}])`, 'u');
      /* En danés la marca puede ir en un compuesto con guion («Weë-profil», «Weë Studio-projekt»): sigue siendo la marca. */
      const reDa = new RegExp(`(?<![\\p{L}])${escapar(m)}(?=-|(?![\\p{L}]))`, 'u');
      if (re.test(e) && !reDa.test(v)) perdidas.push(`${k}: «${m}»`);
    }
  }
  check('43) cada marca del español sigue, intacta, en su clave danesa', perdidas.length === 0, perdidas.slice(0, 6).join(' | ') || 'todas');
  const PEGADA = /(?:Weë|WeeTalk|Ẅall|ËContact|ẄContact|Credits|Weë (?:AI|Studio|Design|Photo|Writer|Music|Beauty|Chef|Home|Business|Travel|Brain|Inspira))(?=[a-zæøå])/u;
  const pegadas = DA.filter(([, v]) => PEGADA.test(v.replace(/MyWeës|Weëls?/g, '·')));
  check('44) ninguna marca declinada ni con una terminación pegada («Weës», «WeeTalken»)', pegadas.length === 0, muestra(pegadas) || 'limpio');
  const TRADUCIDA = /Weë (?:Musik|Rejse|Rejser|Kok|Virksomhed|Forretning|Hjerne|Forfatter|Skribent|Foto|Skønhed|Hjem|Kreditter)(?![\p{L}])/u;
  const traducidas = DA.filter(([, v]) => TRADUCIDA.test(v));
  check('45) ninguna experiencia de Weë traducida («Weë Musik», «Weë Rejser»…)', traducidas.length === 0, muestra(traducidas) || 'limpio');
}

console.log('\n── I · Queda escrito ──');
{
  const indice = leer('i18n/textos/da/index.ts');
  check('46) el índice danés dice qué no entra nunca y lo propio del danés',
    /no entra nunca en estos archivos/i.test(indice) && /compuest/i.test(indice) && /æ ø å/.test(indice));
  const guia = fs.existsSync(path.resolve(raiz, 'docs/I18N-DANES.md')) ? leer('docs/I18N-DANES.md') : '';
  check('47) la guía de estilo y el glosario existen y se leen', guia.length > 2000 && /Glosario/i.test(guia) && /Credits/.test(guia));
  const pantallaDeError = leer('components/ErrorBoundary.tsx');
  const filaDa = (pantallaDeError.match(/^ {2}da: \{ titulo: '((?:[^'\\]|\\.)+)', mensaje: '((?:[^'\\]|\\.)+)', boton: '((?:[^'\\]|\\.)+)' \},$/m) || []).slice(1);
  check('48) la pantalla de error también habla danés', filaDa.length === 3 && filaDa.some((f) => /[æøå]/.test(f)), filaDa.join(' · ') || 'sin fila');
}

console.log('\n── J · Del aparato a la pantalla: selector, persistencia, cuenta, bienvenida, ajustes ──');
{
  const disponibles = registro.idiomasConDiccionario();
  const fila = idiomas.filasDeIdioma().find((f) => f.idioma === 'da');
  check('49) el selector ofrece «Dansk» como una fila propia', fila?.clave === 'da' && fila.nombreNativo === 'Dansk', JSON.stringify(fila));
  const pantallas = ['screens/IdiomaScreen.tsx', 'screens/OnboardingScreen.tsx', 'screens/SettingsScreen.tsx'].map((p) => [p, leer(p)]);
  const conLista = pantallas.filter(([, s]) => !/filasDeIdioma\(\)|disponibles\.find/.test(s) || /'da'|Dansk/.test(s)).map(([p]) => p);
  check('50) Idioma, la bienvenida y Configuración leen el catálogo, sin nada escrito para el danés', conLista.length === 0, conLista.join(' ') || 'las tres');
  const guardados = ['da', 'da-DK'].map((g) => resolver.elegirIdioma(g, ['en-US'], disponibles));
  check('51) persistencia: lo guardado al elegir danés vuelve como danés elegido',
    guardados.every((r) => r.idioma === 'da' && r.origen === 'elegido'), JSON.stringify(guardados));
  const lengua = require(path.resolve(here, '../lib/core/language.js'));
  check('52) la cuenta guarda `da-DK` y el servidor lo acepta tal cual',
    lengua.normalizarEtiqueta('da-DK') === 'da-DK' && lengua.idiomaDe('da-DK') === 'da'
    && lengua.contextoDeIdioma({ appLanguage: 'da-DK' }).appLanguage === 'da-DK');
  const aparato = (await cargar('i18n/aparato.ts')).ns;
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { languages: ['da-DK', 'da', 'en-US'], language: 'da-DK' }, configurable: true, writable: true });
  const delNavegador = aparato.localesDelAparato();
  if (antes) Object.defineProperty(globalThis, 'navigator', antes); else delete globalThis.navigator;
  const enLaWeb = resolver.elegirIdioma(null, delNavegador, disponibles);
  check('53) web: un navegador en danés abre Weë en danés, con `da-DK` para los formatos',
    delNavegador[0] === 'da-DK' && enLaWeb.idioma === 'da' && enLaWeb.locale === 'da-DK', `${delNavegador.join(',')} → ${JSON.stringify(enLaWeb)}`);

  /* Accesibilidad: las etiquetas del lector existen en danés y sin «knap» detrás (el rol ya lo dice). */
  const fuentes = [];
  const andar = (d) => {
    for (const e of fs.readdirSync(path.resolve(raiz, d), { withFileTypes: true })) {
      const rel = `${d}/${e.name}`;
      if (e.isDirectory()) andar(rel); else if (/\.tsx$/.test(e.name)) fuentes.push(leer(rel));
    }
  };
  ['components', 'screens', 'navigation'].forEach(andar);
  const clavesAccesibles = new Set(fuentes.flatMap((s) => [...s.matchAll(/accessibilityLabel=\{t\('([a-zA-Z]+\.[A-Za-z0-9_]+)'/g)].map((m) => m[1])));
  const plano = Object.fromEntries(DA);
  const valorDe = (k) => plano[k] ?? plano[`${k}_other`];
  const malasAccesibles = [...clavesAccesibles].filter((k) => valorDe(k) === undefined || /knap(pen)?$/i.test(valorDe(k)));
  check('54) accesibilidad: todas las etiquetas del lector existen en danés y sin «knap»',
    clavesAccesibles.size > 20 && malasAccesibles.length === 0,
    malasAccesibles.slice(0, 5).map((k) => `${k}: «${valorDe(k)}»`).join(' | ') || `${clavesAccesibles.size} etiquetas`);
}

console.log('\n── K · Traducciones defectuosas ──');
{
  const cuenta = (s, re) => (String(s).match(re) || []).length;
  const marcado = DA.filter(([k, v]) => typeof ES[k] === 'string'
    && (cuenta(ES[k], /<\/?[a-zA-Z][^>]*>/g) !== cuenta(v, /<\/?[a-zA-Z][^>]*>/g) || cuenta(ES[k], /\*\*|__|\]\(/g) !== cuenta(v, /\*\*|__|\]\(/g)));
  check('55) ni HTML ni markdown roto', marcado.length === 0, marcado.slice(0, 4).map(([k]) => k).join(' ') || 'intacto');
  const saltos = DA.filter(([k, v]) => {
    const ref = k.endsWith('_one') && ES[k.replace(/_one$/, '_other')] !== undefined ? ES[k.replace(/_one$/, '_other')] : ES[k];
    return typeof ref === 'string' && cuenta(ref, /\n/g) !== cuenta(v, /\n/g);
  });
  check('56) los mismos saltos de línea que el español', saltos.length === 0, saltos.slice(0, 4).map(([k]) => k).join(' ') || 'iguales');

  /* La misma frase española se dice igual en toda la app, salvo cuando el contexto pide otra cosa. */
  const DISTINTAS_A_PROPOSITO = new Set([
    /* WeëPages: «Usuario» es el nombre de usuario (@) de una página, no la persona. */
    'pages.f_handle',
    /* WeëPages: «Acerca de» habla de la página, no de una virksomhed como en Weë Business. */
    'pages.f_about', 'pages.about',
    /* Weë Music: el mismo rótulo español, otro contexto — «Género» musical (no el sexo), «Ambiente» y «Voz» de una canción (no el sonido ambiente ni la voz en off), «Efectos» de audio y «Resumen» de una selección. */
    'music.groupGenre', 'music.reviewTitle', 'music.groupMood', 'music.groupVoice', 'music.instr_vocals', 'music.fxTitle',
    /* «Subir»/«Bajar» reordenan escenas y klip (Flyt op/ned); en Studio son la grúa de la cámara (Kran op/ned). */
    'filmmaker.moveUp', 'filmmaker.moveDown', 'filmmakerTandas.moveUp', 'filmmakerTandas.moveDown',
    /* «Historias» como formato de redes es «Stories»; studio.wrStories («Historier») son relatos escritos. */
    'filmmaker.presetStories',
    /* «Resumen» en Filmmaker son cifras («3 scener og 8 klip»): «Oversigt»; el de un texto es «Resumé». */
    'filmmaker.summary',
    /* «Ver más» elementos de una lista: «Vis flere»; más de un texto: «Vis mere». */
    'filmmaker.loadMore',
    /* «Cuerpo entero» como encuadre es «Helfigur»; la experiencia de Studio, «Hele kroppen». */
    'filmmaker.focusFullBody',
    /* «Medio»: el largo del pelo concuerda con «frisure» (Halvlang); el de un texto, «Mellemlang». */
    'aiAvatar.hairMedium',
    /* «Listo»: el estado de una creación es «Klar»; el botón, «Færdig». */
    'creaciones.statusReady',
    /* «Todo»: todos los valores nutricionales de Chef (Alle værdier), no el filtro «Alle». */
    'chef.nuAll',
    /* «Media»: la dificultad media de Chef (Mellem), no la pestaña de fotos y vídeos del perfil (Medier). */
    'chef.valMedium',
    /* «Servicios»: el gasto de luz, agua e internet (Regninger), no la categoría de negocios (Ydelser). */
    'business.expenseServices',
    /* «Natural»: el movimiento (Naturligt) no es la luz natural (Naturligt lys). */
    'studio.smNatural',
    /* «Crear» una obra en Weë Studio es «Lav» (guía § 9.1); el + y el plan crean objetos: «Opret». */
    'studio.sendLabel', 'studio.create',
    /* «Mejorar» un texto es «Gør bedre»; una imagen o un vídeo, «Optimer». */
    'writer.improve',
    /* El botón del plan de Weë AI crea una OBRA: «Lav» (§ 9.1); el + y los proyectos crean objetos: «Opret». */
    'weeai.createWork',
    /* «Sonrisa» como estilo de avatar es un nombre («Smil»); como gesto de la cara, un adjetivo («Smilende»). */
    'avatar.styleSmile',
    /* «¿Qué quieres hacer?» en Chef y en Travel es qué preparar o qué actividades («Hvad vil du lave?»); la pregunta
       de Weë Home es qué hacer CON el espacio que se ve en la foto («Hvad vil du gøre?»). */
    'preguntas.homeWhat',
    /* WeëTravel (2026-11-06): la misma frase española, otro sentido que en otro módulo — «Lista» de lugares (Liste), no el
       estado «Lista» de weeai (Færdig); «Solo» quien viaja solo (Alene), no el solo musical de music; «Medio» el presupuesto
       medio (Mellem), no el largo de un texto de studio (Mellemlang); «Restaurar» el itinerario (Gendan), no una foto de
       studio (Restaurer); «Cartel» un letrero de la calle (Skilt), no un póster de studio (Plakat); «Subir»/«Bajar» reordenan
       paradas (Flyt op/ned), no la grúa de la cámara de studio (Kran op/ned). */
    'travel.viewList', 'travel.saSolo', 'travel.budgetMid', 'travel.restore', 'travel.visionSign', 'travel.moveUp', 'travel.moveDown',
    /* Ficha del personaje (2026-11-22): «Básico» es el nivel de autonomía (Grundlæggende), no el paquete de Credits (Basis). */
    'character.levelBasico',
    /* Weë Filmmaker: el tono de una VOZ («Varm», «Blød», en común con «stemme») no es la luz cálida de Studio (Varmt lys)
       ni el movimiento suave (Blødt); «Media» es la intensidad media de un felt del storyboard (Mellem), no la pestaña Medier. */
    'filmmakerSonido.toneWarm', 'filmmakerSonido.toneSoft', 'filmmakerTandas.intensityMedium',
    /* WeëPages: «Género» artístico de una página (Genre), no el sexo de una persona (Køn). */
    'pages.f_genre',
    /* «Más» Credits que comprar son contables (Flere); más opciones o más texto, «Mere». */
    'credits.buyMore',
    /* WeëTravel: «Bloquear»/«Desbloquear» una parada del itinerario (Lås/Lås op), no a una persona (Bloker); «Fotografía» como
       actividad del viaje (Fotografering), no el arte ni la sección. */
    'travel.lock', 'travel.unlock', 'travel.prefPhotography',
    /* WeëPages: «Novedades» es la sección de actualizaciones de una página (Opdateringer); en WeëAI, la etiqueta «Nyt». */
    'pages.sec_updates',
    /* «Medio» es el nivel de autonomía (Mellem), no el largo de un texto de studio (Mellemlang). */
   
  ]);
  /*
   * Los PASOS de un plan de Weë AI (`plan.<experiencia>Paso…`) se escriben en infinitivo sin «at» («Forbedre fotoet»),
   * y los botones y objetivos de la app en imperativo («Optimer fotoet», guía § 3): el español usa el infinitivo para
   * las dos cosas. Se comparan entre ellos, cada grupo con el suyo.
   */
  const grupoDe = (k) => (/^plan\.[a-z]+Paso/.test(k) ? 'paso' : 'app');
  const porFrase = new Map();
  for (const [k, v] of DA) {
    const e = ES[k];
    if (typeof e !== 'string' || /_one$/.test(k) || DISTINTAS_A_PROPOSITO.has(k)) continue;
    const frase = `${grupoDe(k)}|${e}`;
    if (!porFrase.has(frase)) porFrase.set(frase, new Map());
    const m = porFrase.get(frase);
    m.set(v, [...(m.get(v) || []), k]);
  }
  const inconsistentes = [...porFrase].filter(([, m]) => m.size > 1);
  check('57) la misma frase española se dice igual en toda la app, salvo excepciones con su porqué', inconsistentes.length === 0,
    inconsistentes.slice(0, 4).map(([e, m]) => `«${e.slice(0, 20)}» → ${[...m].map(([v, ks]) => `«${v.slice(0, 16)}» (${ks[0]})`).join(' / ')}`).join(' | ') || 'coherente');
  /* Los rótulos que se ven en toda la app dicen lo del glosario. */
  const ROTULOS = [['Guardar', 'Gem'], ['Cancelar', 'Annuller'], ['Compartir', 'Del'], ['Buscar', 'Søg'], ['Cerrar', 'Luk'], ['Eliminar', 'Slet'],
    ['Continuar', 'Fortsæt'], ['Atrás', 'Tilbage'], ['Siguiente', 'Næste'], ['Listo', 'Færdig'], ['Configuración', 'Indstillinger'], ['Ayuda', 'Hjælp'],
    ['Notificaciones', 'Notifikationer'], ['Reintentar', 'Prøv igen'], ['Inténtalo de nuevo', 'Prøv igen']];
  const rotulosMal = DA.filter(([k, v]) => !DISTINTAS_A_PROPOSITO.has(k) && ROTULOS.some(([e, t]) => ES[k] === e && v !== t));
  check('58) los rótulos comunes dicen siempre lo del glosario', rotulosMal.length === 0,
    rotulosMal.slice(0, 5).map(([k, v]) => `${k}: «${ES[k]}» → «${v}»`).join(' | ') || `${ROTULOS.length} rótulos`);
}

console.log(failures ? `\n✘ ${failures} fallos` : '\n✔ todo bien');
process.exit(failures ? 1 : 0);

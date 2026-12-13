/**
 * GUARDA DE PRIVACIDAD DE «SUGERENCIAS PARA TI» (cabezal A, decisión del dueño del 2026-11-29).
 *
 *   node test/sugerencias-privacidad.test.mjs
 *
 * REGLA OBLIGATORIA: un Perfil Real y un Perfil Weë de la misma persona NUNCA aparecen relacionados ni sugeridos juntos,
 * ni con señales que permitan deducir que son la misma persona. Esta suite ejecuta las reglas de verdad
 * (utils/sugerencias.ts, transpilado tal cual) y vigila el código que las alimenta:
 *
 *   A · solo la cara puesta: nunca tus otras caras, ni una Página que presente una de ellas;
 *   B · nada cruzado Real↔Weë al lanzar; las Páginas valen para las dos;
 *   C · motivos temáticos, nunca sociales;
 *   D · «No me interesa» = 90 días, por cara;
 *   E · el código que calcula no lee la cuenta ni el vínculo entre caras, y pregunta siempre con la identidad ACTIVA;
 *   F · reglas: los descartes son de la cara que los pidió; la agenda solo la leen las caras que participan;
 *   G · el muro de la pestaña de contactos usa la agenda de la cara puesta y nada más.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const leer = (p) => fs.readFileSync(path.resolve(here, '../../' + p), 'utf8');
/** El código sin comentarios: lo que se ejecuta, no lo que se explica. */
const codigo = (p) => leer(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log((cond ? '✔ ' : '✘ ') + name + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};

const ts = require('typescript');
const js = ts.transpileModule(leer('utils/sugerencias.ts'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const S = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const AHORA = Date.UTC(2026, 10, 29);
const DIA = 24 * 60 * 60 * 1000;
/* La cuenta «yo»: su Perfil Real `yo`, su cara Weë heredada `hidi_yo` y un alter ego `ent_yo2`. */
const MIS_CARAS = ['yo', 'hidi_yo', 'ent_yo2'];
const ctx = (extra = {}) => ({ caraActiva: 'yo', tipoActiva: 'real', misCaras: MIS_CARAS, contactos: [], comunidadesDeLaCara: ['c-diseno'], descartadas: {}, ahora: AHORA, ...extra });
const persona = (id, tipo, extra = {}) => ({ id, clase: 'persona', tipo, nombre: id, comunidades: [], ...extra });
const pagina = (id, extra = {}) => ({ id, clase: 'pagina', nombre: id, ...extra });
const ids = (lista) => lista.map((s) => s.id);

console.log('\n── A · Solo la cara puesta, nunca tus otras caras ──');
{
  const r = S.filtrarSugerencias([persona('yo', 'real'), persona('hidi_yo', 'wee'), persona('ent_yo2', 'wee'), persona('ana', 'real')], ctx());
  check('1) ninguna de las caras de tu cuenta se te sugiere (ni la puesta, ni la otra, ni un alter ego)', ids(r).join() === 'ana', ids(r).join());
  const conUid = S.filtrarSugerencias([persona('ent_publica', 'wee', { uid: 'hidi_yo' })], ctx({ caraActiva: 'hidi_yo', tipoActiva: 'wee' }));
  check('2) tampoco por su referencia pública: una cara tuya con otro id sigue fuera (se excluye también por su uid)', conUid.length === 0);
  const r2 = S.filtrarSugerencias([pagina('p-mia', { presentadaPor: 'hidi_yo' }), pagina('p-ajena', { presentadaPor: 'lina' })], ctx());
  check('3) una Página que presenta una cara tuya no se te sugiere; la de otra persona, sí', ids(r2).join() === 'p-ajena', ids(r2).join());
  const r3 = S.filtrarSugerencias([persona('ana', 'real'), persona('beto', 'real')], ctx({ contactos: ['ana'] }));
  check('4) tus contactos (de ESTA cara) ya los tienes: no se sugieren', ids(r3).join() === 'beto');
}

console.log('\n── B · Nada cruzado Real↔Weë al lanzar ──');
{
  const mezcla = [persona('ana', 'real'), persona('nyx', 'wee'), pagina('cafe')];
  const real = S.filtrarSugerencias(mezcla, ctx());
  const wee = S.filtrarSugerencias(mezcla, ctx({ caraActiva: 'hidi_yo', tipoActiva: 'wee' }));
  check('5) al Perfil Real solo Perfiles Reales (y Páginas)', ids(real).sort().join() === 'ana,cafe', ids(real).join());
  check('6) al Perfil Weë solo Perfiles Weë (y Páginas)', ids(wee).sort().join() === 'cafe,nyx', ids(wee).join());
  check('7) una persona sin tipo conocido no entra nunca', S.filtrarSugerencias([{ id: 'x', clase: 'persona', nombre: 'x' }], ctx()).length === 0);
}

console.log('\n── C · Motivos temáticos, nunca sociales ──');
{
  const r = S.filtrarSugerencias([persona('ana', 'real', { comunidades: ['c-diseno'] }), persona('beto', 'real'), pagina('cafe')], ctx());
  const claves = r.map((s) => s.motivo.clave);
  check('8) solo salen las tres claves permitidas', claves.every((c) => S.MOTIVOS_PERMITIDOS.includes(c)) && S.MOTIVOS_PERMITIDOS.length === 3, claves.join());
  check('9) «Popular en {comunidad}» solo con una comunidad de ESTA cara; si no, «Nuevo en Weë»',
    r.find((s) => s.id === 'ana').motivo.clave === 'home.suggestionPopularIn' && r.find((s) => s.id === 'ana').motivo.comunidad === 'c-diseno'
    && r.find((s) => s.id === 'beto').motivo.clave === 'home.suggestionNewOnWee' && r.find((s) => s.id === 'cafe').motivo.clave === 'home.suggestionPage');
  const motivosEnCodigo = [...codigo('utils/sugerencias.ts').matchAll(/clave: '([^']+)'/g)].map((m) => m[1]);
  check('10) el código no conoce ningún motivo social («porque sigues», contactos en común…)',
    motivosEnCodigo.every((c) => S.MOTIVOS_PERMITIDOS.includes(c)) && !/sigues|follow|enComun|mutual|common/i.test(codigo('utils/sugerencias.ts')), motivosEnCodigo.join());
  const es = leer('i18n/textos/es/home.ts');
  check('11) y los textos de motivo en español tampoco hablan de personas',
    /suggestionPopularIn: 'Popular en \{\{comunidad\}\}'/.test(es) && /suggestionNewOnWee: 'Nuevo en Weë'/.test(es) && !/suggestion[A-Za-z]*: '[^']*(sigues|conoces|en común)/i.test(es));
}

console.log('\n── D · «No me interesa» = 90 días, por cara ──');
{
  check('12) el descarte dura 90 días', S.DIAS_DE_DESCARTE === 90 && S.hastaDelDescarte(AHORA) === AHORA + 90 * DIA);
  const vigente = S.filtrarSugerencias([persona('ana', 'real')], ctx({ descartadas: { ana: AHORA + DIA } }));
  const caducado = S.filtrarSugerencias([persona('ana', 'real')], ctx({ descartadas: { ana: AHORA - 1 } }));
  check('13) mientras dura no vuelve; al caducar, puede volver', vigente.length === 0 && caducado.length === 1);
  const sv = codigo('services/sugerenciasService.ts');
  check('14) se guarda en `sugerenciasDescartadas/{cara}__{objetivo}` con la cara que lo pidió',
    /COLECCION_DESCARTES = 'sugerenciasDescartadas'/.test(sv) && /`\$\{cara\}__\$\{objetivo\}`/.test(sv) && /identidad: cara,/.test(sv) && /hastaDelDescarte\(Date\.now\(\)\)/.test(sv));
  check('15) como mucho 5 tarjetas', S.MAXIMO_DE_SUGERENCIAS === 5
    && S.filtrarSugerencias(Array.from({ length: 12 }, (_, i) => persona('p' + i, 'real')), ctx()).length === 5);
}

console.log('\n── E · El cálculo no lee la cuenta y pregunta con la identidad ACTIVA ──');
{
  const piezas = ['utils/sugerencias.ts', 'services/sugerenciasService.ts', 'hooks/useSugerencias.ts', 'components/inicio/CarruselDeSugerencias.tsx', 'hooks/useMuroDeFiltro.ts', 'utils/muroPorLotes.ts'];
  const prohibido = /linkedAccountId|cuentaDeIdentidad|ownerAccountId|identidadesWee|collection\(db, 'accounts'|'accounts'/;
  const conDelito = piezas.filter((p) => prohibido.test(codigo(p)));
  check('16) ni el vínculo de la cara con la cuenta, ni `accounts`, en ninguna pieza de sugerencias o del muro filtrado', conDelito.length === 0, conDelito.join());
  const hook = codigo('hooks/useSugerencias.ts');
  check('17) las sugerencias se piden con la identidad ACTIVA (useIdentidadActiva), no con la cuenta',
    /const \{ identidad, tipo \} = useIdentidadActiva\(\)/.test(hook)
    && /econtactService\.misContactos\(identidad\)/.test(hook) && /sugerenciasService\.descartadas\(identidad\)/.test(hook)
    && /caraActiva: identidad/.test(hook) && !/misContactos\(user/.test(hook) && !/descartadas\(user/.test(hook));
  check('18) tus caras se usan SOLO para excluir (misCaras va al campo de exclusión y a ningún otro sitio)',
    (hook.match(/misCaras\(/g) || []).length === 1 && /misCaras: \[\.\.\.misCaras\(user\.uid\), \.\.\.referenciasDeMisCaras, \.\.\.propias\]/.test(hook));
  check('18c) tus Páginas y la cara que presenta cada una se excluyen aunque esa cara no esté cargada (lectura de la cuenta dueña, solo para excluir)',
    /sugerenciasService\.propias\(user\.uid\)/.test(hook) && /const mias = await pagesService\.mias\(cuentaDeLaSesion\);\s*return mias\.flatMap\(\(p\) => \[p\.id, p\.presenterRef\]\)/.test(codigo('services/sugerenciasService.ts')));
  check('18b) y con TODOS sus nombres: el uid y la referencia de entidad de cada cara (una Página que presenta tu Perfil Weë lleva su `ent_…`)',
    /\[realProfile, weeProfile, userProfile, \.\.\.\(Array\.isArray\(alterEgos\)/.test(hook) && /flatMap\(\(c\) => \[c\?\.uid, c\?\.entityId\]\)/.test(hook));
  check('19) lo recordado en la sesión va por cara: al cambiar de cara no se reutiliza lo de la otra',
    /recordadas\.get\(identidad\)/.test(hook) && /recordadas\.set\(identidad,/.test(hook) && !/recordadas\.(get|set)\(user/.test(hook));
  const sv = codigo('services/sugerenciasService.ts');
  check('20) de cada perfil se copian solo nombre, foto, comunidades y referencia pública (nada de la cuenta)',
    /referenciaPublicaDe\(/.test(sv) && !/\.\.\.datos/.test(sv) && /if \(tipo === 'wee' && referenciaDelataLaCuenta\(ref\)\) return null;/.test(sv));
  check('21) las candidatas son del MISMO tipo que la cara puesta (`profileType` según la cara, sin mezclar)',
    /where\('profileType', '==', VALOR_DEL_TIPO\[tipo\]\)/.test(sv) && /real: 'real', wee: 'hidi'/.test(sv));
  /* Cierre de users (PLAN-CIERRE-USERS.md, paso 5): `users` solo lo lee su dueño; las candidatas salen de la copia pública,
     sin las comunidades de otra persona (`joinedCommunities` no es público). */
  check('21b) las candidatas se leen de `publicProfiles`, nunca de `users`, y no cruzan las comunidades de otra persona',
    /COLECCION_PERFILES_PUBLICOS = 'publicProfiles'/.test(sv) && /collection\(db, COLECCION_PERFILES_PUBLICOS\)/.test(sv)
    && !/collection\(db, 'users'\)/.test(sv) && !/joinedCommunities', 'array-contains/.test(sv)
    && /"collectionGroup": "publicProfiles",\s*"queryScope": "COLLECTION",\s*"fields": \[\s*\{\s*"fieldPath": "profileType",\s*"order": "ASCENDING"\s*\},\s*\{\s*"fieldPath": "createdAt",\s*"order": "DESCENDING"/.test(leer('firestore.indexes.json')));
}

console.log('\n── F · Reglas ──');
{
  const reglas = leer('firestore.rules');
  const bloque = reglas.slice(reglas.indexOf('match /sugerenciasDescartadas/{descarteId}'), reglas.indexOf('// === FOLLOWS ==='));
  check('22) los descartes los lee y los borra solo una cara de tu cuenta',
    /allow read: if isAuthenticated\(\) && esMia\(resource\.data\.identidad\);/.test(bloque) && /allow delete: if isAuthenticated\(\) && esMia\(resource\.data\.identidad\);/.test(bloque));
  check('23) y se escriben con campos cerrados, la cara tuya y el id = cara__objetivo',
    /hasOnly\(\['identidad', 'objetivo', 'hasta', 'creadoEn'\]\)/.test(bloque) && /esMia\(request\.resource\.data\.identidad\)/.test(bloque)
    && /descarteId == request\.resource\.data\.identidad \+ '__' \+ request\.resource\.data\.objetivo/.test(bloque));
  const econ = reglas.slice(reglas.indexOf('match /econtacts/{contactId}'), reglas.indexOf('match /sugerenciasDescartadas'));
  check('24) la agenda (`econtacts`) solo la leen las caras que participan: nadie lee los contactos de la cara de otra persona',
    /allow read: if isAuthenticated\(\) && participo\(\);/.test(econ) && /resource\.data\.users\.hasAny\(misIdentidades\(\)\)/.test(econ));
}

console.log('\n── G · El muro de contactos es el de la cara puesta ──');
{
  const muro = codigo('hooks/useMuroDeFiltro.ts');
  check('25) la pestaña de contactos lee la agenda de la identidad que recibe (la activa) y nada más',
    /econtactService\.misContactos\(identidad\)/.test(muro) && !/misCaras|user\.uid/.test(muro));
  check('26) al cambiar de cara o de pestaña se vacía y se vuelve a pedir (la clave lleva la identidad)',
    /const clave = `\$\{filtro\}\|\$\{identidad \?\? ''\}\|/.test(muro) && /setPosts\(\[\]\)/.test(muro) && /vuelta\.current/.test(muro));
  for (const pantalla of ['screens/WebLandingScreen.tsx', 'screens/LandingScreen.tsx']) {
    const c = codigo(pantalla);
    check(`27) ${pantalla}: el muro filtrado y las sugerencias se alimentan de useIdentidadActiva`,
      /const \{ identidad, nombrePlural \} = useIdentidadActiva\(\);/.test(c) && /useMuroDeFiltro\(filtro, identidad, comunidadesDeLaCara\)/.test(c));
  }
}

console.log(failures ? `\n${failures} comprobación(es) fallaron` : '\nSugerencias: solo la cara puesta, nunca tus otras caras, nada cruzado, motivos temáticos y descartes de 90 días por cara');
process.exit(failures ? 1 : 0);

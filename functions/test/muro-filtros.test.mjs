/**
 * LA CABECERA DEL HOME Y LO QUE SE INTERCALA EN EL MURO.
 *
 *   node test/muro-filtros.test.mjs
 *
 * Re-anclada por la decisión del dueño del 2026-12-15 (revoca el cabezal A del 2026-11-29): las pestañas
 * «Para ti · ËContacts/ẄContacts · Comunidades» salen del Home; ËContacts/ẄContacts viven solo en el ☰ y en la barra
 * lateral de escritorio. Vuelve la banda de atajos «Ẅall · Weëls · Explorar · Comunidades», que navega. Con las
 * pestañas se fue su consulta por lotes (utils/muroPorLotes.ts); la fila de Weëls y las sugerencias del muro se quedan.
 *
 *   B · utils/intercalarMuro.ts: Weëls cada ~10, sugerencias cada ~15 (máx. 2), nunca junto a un titular;
 *   C · la cabecera anterior: cuatro atajos que navegan, ninguna pestaña de ËContacts en el Home, ËContacts en el ☰.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const leer = (p) => fs.readFileSync(path.resolve(here, '../../' + p), 'utf8');
const codigo = (p) => leer(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const ts = require('typescript');
const cargar = async (p) => import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(leer(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText).toString('base64'));

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log((cond ? '✔ ' : '✘ ') + name + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};


const I = await cargar('utils/intercalarMuro.ts');

console.log('\n── B · Fila de Weëls y sugerencias dentro del muro ──');
{
  const posts = (n, titulares = []) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, motor: titulares.includes(i) }));
  const op = { esTitular: (p) => !!p.motor, idDe: (p) => p.id, conWeels: true, conSugerencias: true };
  const pos = (piezas, tipo) => piezas.map((x, i) => (x.tipo === tipo ? piezas.slice(0, i).filter((y) => y.tipo === 'post').length : -1)).filter((x) => x >= 0);
  const a = I.intercalarMuro(posts(60), op);
  check('7) Weëls cada ~10 publicaciones', pos(a, 'weels').slice(0, 3).join() === '10,20,30', pos(a, 'weels').join());
  check('8) sugerencias cada ~15 y como mucho 2 por sesión', pos(a, 'sugerencias').length === 2 && pos(a, 'sugerencias')[0] >= 15, pos(a, 'sugerencias').join());
  check('9) ninguno en el primer pantallazo (antes de la 10.ª)', [...pos(a, 'weels'), ...pos(a, 'sugerencias')].every((p) => p >= 10));
  const b = I.intercalarMuro(posts(40, [9, 10, 11]), op);
  const cerca = (piezas) => piezas.some((x, i) => x.tipo !== 'post' && [-2, -1, 1, 2].some((d) => piezas[i + d]?.tipo === 'post' && piezas[i + d].post.motor));
  check('10) nunca pegado a un titular: hay al menos 2 publicaciones de por medio (el bloque espera)', !cerca(b) && pos(b, 'weels')[0] === 14, pos(b, 'weels').join());
  check('11) nunca dos bloques seguidos', !a.some((x, i) => x.tipo !== 'post' && (a[i + 1]?.tipo !== 'post' || a[i + 2]?.tipo !== 'post')));
  check('12) sin Weëls ni sugerencias, el muro queda tal cual', I.intercalarMuro(posts(30), { ...op, conWeels: false, conSugerencias: false }).every((x) => x.tipo === 'post'));
  const fila = codigo('components/inicio/FilaDeWeels.tsx');
  check('13) la fila de Weëls son portadas fijas: no monta ningún vídeo (sin autoplay, ni datos ni batería)', !/<Video|expo-av|expo-video|shouldPlay|autoPlay/.test(fila) && /<Image /.test(fila));
}

console.log('\n── C · La cabecera anterior (decisión del dueño, 2026-12-15) ──');
{
  const p = codigo('components/inicio/PestanasDeInicio.tsx');
  check('14) cuatro atajos: Ẅall · Weëls · Explorar · Comunidades, y ninguna pestaña de ËContacts',
    /\{ id: 'wall', clave: 'home\.tabWall', icono: 'casa' \}/.test(p) && /\{ id: 'weels', clave: 'menu\.weels', icono: 'weels' \}/.test(p)
    && /\{ id: 'explore', clave: 'menu\.explore', icono: 'brujula' \}/.test(p) && /\{ id: 'communities', clave: 'menu\.communities', icono: 'comunidades' \}/.test(p)
    && !/contactos|nombreDeContactos|paraTi|FiltroDeInicio/.test(p));
  check('15) son botones de navegación (no pestañas) y en escritorio no se pintan: la barra lateral ya los tiene',
    /accessibilityRole="button"/.test(p) && !/accessibilityRole="tab"/.test(p) && /if \(isDesktop\) return null;/.test(p));
  for (const pantalla of ['screens/WebLandingScreen.tsx', 'screens/LandingScreen.tsx', 'screens/HomeImpactoScreen.tsx']) {
    const c = codigo(pantalla);
    check(`16) ${pantalla}: la banda está en «Ẅall» y tocar navega; nada filtra el muro por ËContacts ni por comunidades`,
      /<PestanasDeInicio puesto="wall" onSelect=\{(handleAtajo|atajo)\} \/>/.test(c)
      && !/useMuroDeFiltro|FiltroDeInicio|nombreDeContactos|elegirFiltro|MuroVacioDeFiltro/.test(c));
  }
  for (const pantalla of ['screens/WebLandingScreen.tsx', 'screens/LandingScreen.tsx']) {
    const c = codigo(pantalla);
    check(`17) ${pantalla}: Weëls, Explorar y Comunidades abren sus pantallas de siempre`,
      /atajo === 'weels'/.test(c) && /atajo === 'explore'/.test(c) && /navigate\('ExploreCommunities'\)/.test(c));
  }
  const h = codigo('components/Header.tsx');
  check('18) la cabecera anterior: ☰ · logo con eslogan · lupa · campana · tu cara (abre tu perfil)',
    /onProfilePress/.test(h) && /\{t\('nav\.brandSlogan'\)\}/.test(h) && !/capaDelLogo|CampanaDePortada/.test(h));
  check('19) ËContacts/ẄContacts siguen en el ☰ y en la barra lateral de escritorio',
    /\{ items: \['pages', 'econtact', 'saved'\]/.test(leer('constants/weeMenu.ts'))
    && /econtact: goAgenda/.test(codigo('components/DrawerMenu.tsx'))
    && /econtact: \{ onPress: conCuenta\('EContact'\)/.test(codigo('components/Sidebar.tsx')));
}

console.log(failures ? `\n${failures} comprobación(es) fallaron` : '\nCabecera anterior y muro: atajos que navegan, ËContacts en el ☰, Weëls y sugerencias en su sitio');
process.exit(failures ? 1 : 0);

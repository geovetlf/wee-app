/**
 * LAS PESTAÑAS DEL HOME Y LO QUE SE INTERCALA EN EL MURO (cabezal A, decisión del dueño del 2026-11-29).
 *
 *   node test/muro-filtros.test.mjs
 *
 *   A · utils/muroPorLotes.ts: lotes de 30, cursor por lote, nada se pierde ni se repite, coste acotado;
 *   B · utils/intercalarMuro.ts: Weëls cada ~10, sugerencias cada ~15 (máx. 2), nunca junto a un titular;
 *   C · las pestañas: tres, filtran el mismo muro, la del medio es la agenda de la cara puesta y la puesta se ve siempre.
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

const L = await cargar('utils/muroPorLotes.ts');
const I = await cargar('utils/intercalarMuro.ts');

console.log('\n── A · El muro de una lista, por lotes ──');
{
  const lotes = L.partirEnLotes([...Array.from({ length: 70 }, (_, i) => 'u' + i), 'u3', '', null]);
  check('1) lotes de 30, sin vacíos ni repetidos', lotes.length === 3 && lotes[0].length === 30 && lotes[2].length === 10 && new Set(lotes.flat()).size === 70);
  check('2) como mucho 10 lotes (300 por página): el coste no crece con Weë', L.LOTES_MAXIMOS === 10 && L.TAMANO_DE_LOTE === 30 && L.partirEnLotes(Array.from({ length: 1000 }, (_, i) => 'x' + i)).length === 10);

  /* Simulación con cursores: dos lotes con fechas entrelazadas; se pagina de 3 en 3 hasta agotarlos. */
  const datos = [
    [10, 8, 6, 4, 2].map((ms) => ({ id: 'a' + ms, ms })),
    [9, 7, 5].map((ms) => ({ id: 'b' + ms, ms })),
  ];
  const cursores = [-1, -1];
  const agotados = [false, false];
  const vistos = [];
  let hayMas = true;
  let vueltas = 0;
  while (hayMas && vueltas < 10) {
    vueltas++;
    const tandas = datos.map((d, i) => {
      if (agotados[i]) return { docs: [], corta: true };
      const desde = cursores[i] + 1;
      const docs = d.slice(desde, desde + 3).map((x) => ({ item: x, ms: x.ms }));
      return { docs, corta: docs.length < 3 };
    });
    const f = L.fusionarLotes(tandas, 3);
    vistos.push(...f.visibles.map((v) => v.id));
    f.ultimoConsumido.forEach((u, i) => { if (u >= 0) cursores[i] += u + 1; });
    f.agotado.forEach((a, i) => { agotados[i] = agotados[i] || a; });
    hayMas = f.hayMas;
  }
  check('3) de más nuevo a más viejo, sin perder ni repetir nada', vistos.join() === 'a10,b9,a8,b7,a6,b5,a4,a2', vistos.join());
  check('4) y sabe cuándo se acaba', hayMas === false && vueltas <= 4, `vueltas=${vueltas}`);
  const s = codigo('services/firestoreService.ts');
  check('5) la consulta es `campo in lote` + `createdAt desc` + cursor por lote, sobre la colección `posts`',
    /where\(campo, 'in', lote\), orderBy\('createdAt', 'desc'\)/.test(s) && /startAfter\(cursores\[i\]\)/.test(s) && /collection\(db, 'posts'\)/.test(s) && /fusionarLotes\(tandas, cuantos\)/.test(s));
  const idx = leer('firestore.indexes.json');
  check('6) sus índices existen (userId+createdAt, communityId+createdAt) y los de las candidatas también',
    /"userId",\s*"order": "ASCENDING"\s*},\s*{\s*"fieldPath": "createdAt",\s*"order": "DESCENDING"/.test(idx)
    && /"communityId",\s*"order": "ASCENDING"\s*},\s*{\s*"fieldPath": "createdAt",\s*"order": "DESCENDING"/.test(idx)
    && /"profileType",\s*"order": "ASCENDING"\s*},\s*{\s*"fieldPath": "joinedCommunities",\s*"arrayConfig": "CONTAINS"/.test(idx));
}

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

console.log('\n── C · Las pestañas ──');
{
  const p = codigo('components/inicio/PestanasDeInicio.tsx');
  check('14) tres pestañas: Para ti · contactos · Comunidades', /\{ id: 'paraTi', clave: 'home\.feedForYou' \}/.test(p) && /\{ id: 'contactos', clave: null \}/.test(p) && /\{ id: 'comunidades', clave: 'menu\.communities' \}/.test(p) && !/'weels'|'explore'|'wall'/.test(p));
  check('15) la del medio se llama como la agenda de la cara puesta (ËContacts/ẄContacts, marca: sin clave)', /const etiqueta = f\.clave \? t\(f\.clave\) : nombreDeContactos;/.test(p));
  check('16) son pestañas de verdad (rol tab, seleccionada) y se pintan también en escritorio', /accessibilityRole="tab"/.test(p) && /accessibilityState=\{\{ selected: activo \}\}/.test(p) && !/isDesktop/.test(p));
  check('17) la puesta lleva una raya con el degradado de marca; las otras siguen legibles (15, no 11)', /<RellenoDeMarca radio=\{2\} \/>/.test(p) && /fontSize: 15,/.test(p));
  for (const pantalla of ['screens/WebLandingScreen.tsx', 'screens/LandingScreen.tsx']) {
    const c = codigo(pantalla);
    check(`18) ${pantalla}: la puesta viene del estado y tocar solo filtra (no navega)`,
      /<PestanasDeInicio\s+puesto=\{filtro\}\s+onSelect=\{elegirFiltro\}\s+nombreDeContactos=\{nombrePlural\}/.test(c) && !/puesto="wall"/.test(c)
      && /const elegirFiltro = \(f: FiltroDeInicio\) => \{\s*if \(f !== filtro\) setFiltro\(f\);/.test(c));
    check(`19) ${pantalla}: al bajar se recoge el cabezal y quedan las pestañas`, /isScrollingDown/.test(c));
  }
  const h = codigo('components/Header.tsx');
  check('20) cabezal: tu cara abre el ☰, logo centrado, lupa y campana (sin avatar a la derecha)',
    /portada && user && onMenuPress && !portadaDeEscritorio \? \(/.test(h) && /styles\.capaDelLogo/.test(h) && /<CampanaDePortada onPress=\{onNotificationsPress\} \/>/.test(h) && !/onProfilePress/.test(h));
}

console.log(failures ? `\n${failures} comprobación(es) fallaron` : '\nPestañas y muro: filtran sin salir, lotes con cursor, Weëls y sugerencias en su sitio');
process.exit(failures ? 1 : 0);

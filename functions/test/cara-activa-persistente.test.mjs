/**
 * LA SESIÓN Y LA CARA SOBREVIVEN A CERRAR LA APP (decisión del dueño, 2026-12-14).
 *
 *   node test/cara-activa-persistente.test.mjs
 *
 *   A · utils/caraActiva.ts se EJECUTA: la cara se guarda por cuenta; al arrancar vale solo si es un alter ego que la
 *       cuenta sigue teniendo (si no, el Perfil Real); el tema del primer fotograma va atado a la cuenta y cualquier
 *       cosa rara da claro.
 *   B · El cableado: UserProfileContext devuelve la cara en la primera carga y la guarda al cambiar; TemaDelPerfil no
 *       toca el tema hasta que la cuenta está decidida; App.tsx arranca con el tema guardado.
 *   C · La sesión de Firebase Auth persiste: AsyncStorage en el teléfono, el almacén por defecto (local) en la web, y
 *       nadie la rebaja a sesión o memoria.
 *   D · El APK de prueba se firma siempre con la misma clave (SHA-1 5E:8F:16…), sin secretos: se instala encima del
 *       anterior sin desinstalar.
 *
 * Cada comprobación de comportamiento lleva su SABOTAJE.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(here, '../../');
const require = createRequire(path.join(raiz, 'package.json'));
const ts = require('typescript');
const leer = (p) => fs.readFileSync(path.resolve(raiz, p), 'utf8');
let failures = 0;
const check = (name, cond, extra = '') => {
  if (!cond) failures++;
  console.log(`${cond ? '✔' : '✘'} ${name}${extra ? ` — ${extra}` : ''}`);
};
const comoUrl = (js) => `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
const cargar = (fuente) => import(comoUrl(ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText));

const almacenDeMentira = () => {
  const m = new Map();
  return {
    m,
    getItem: async (k) => (m.has(k) ? m.get(k) : null),
    setItem: async (k, v) => { m.set(k, v); },
    removeItem: async (k) => { m.delete(k); },
  };
};
const esperar = () => new Promise((r) => setTimeout(r, 0));

console.log('\n── A · utils/caraActiva.ts ──');
{
  const fuente = leer('utils/caraActiva.ts');
  const C = await cargar(fuente);
  const egos = [{ uid: 'ent_a' }, { uid: 'ent_b' }];
  check('A1 · la clave es por cuenta', C.claveDeCara('u1') !== C.claveDeCara('u2') && C.claveDeCara('u1').endsWith('u1'));
  check('A2 · un alter ego guardado que la cuenta tiene se devuelve', C.caraAlArrancar('ent_b', egos) === 'ent_b');
  check('A3 · retirado, ajeno, «real», vacío o nulo → Perfil Real (null)',
    [C.caraAlArrancar('ent_z', egos), C.caraAlArrancar('real', egos), C.caraAlArrancar('', egos), C.caraAlArrancar(null, egos), C.caraAlArrancar('ent_a', [])].every((x) => x === null));

  const al = almacenDeMentira();
  C.guardarCara(al, 'u1', 'ent_a');
  C.guardarCara(al, 'u2', null);
  await esperar();
  check('A4 · guardar y leer por cuenta: u1 lee su alter ego, u2 su Real, u3 nada',
    (await C.leerCaraGuardada(al, 'u1')) === 'ent_a' && (await C.leerCaraGuardada(al, 'u2')) === 'real' && (await C.leerCaraGuardada(al, 'u3')) === null);
  const roto = { getItem: async () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: async () => { throw new Error('x'); } };
  let sinRomper = true;
  try { C.guardarCara(roto, 'u1', 'ent_a'); C.apuntarTemaDeArranque(roto, 'u1', 'dark'); } catch { sinRomper = false; }
  check('A5 · un almacén roto no rompe nada: se lee null y se sigue', sinRomper && (await C.leerCaraGuardada(roto, 'u1')) === null && (await C.leerTemaDeArranque(roto)).modo === 'light');

  C.apuntarTemaDeArranque(al, 'u1', 'dark');
  await esperar();
  const t1 = await C.leerTemaDeArranque(al);
  C.apuntarTemaDeArranque(al, null, 'light');
  await esperar();
  const t2 = await C.leerTemaDeArranque(al);
  check('A6 · el tema del primer fotograma: oscuro atado a la cuenta; sin sesión se borra y vuelve a claro',
    t1.modo === 'dark' && t1.cuenta === 'u1' && t2.modo === 'light' && t2.cuenta === null);
  check('A7 · basura en el tema guardado → claro', ['{', '{"modo":"dark"}', '{"cuenta":"u","modo":"azul"}', null].every((x) => C.modoDeArranque(x).modo === 'light'));

  /* SABOTAJE: si la cara guardada se devolviera sin mirar los alter egos de la cuenta, A3 lo pilla. */
  const S = await cargar(fuente.replace("return alterEgos.some((a) => !!a.uid && a.uid === guardada) ? guardada : null;", 'return guardada;'));
  check('A8 · sabotaje: devolver la cara guardada sin comprobarla se detecta', S.caraAlArrancar('ent_z', egos) !== null);
}

console.log('\n── B · El cableado ──');
{
  const ctx = leer('contexts/UserProfileContext.tsx');
  check('B1 · UserProfileContext lee la cara guardada junto con los perfiles y la pasa por caraAlArrancar',
    /leerCaraGuardada\(AsyncStorage, user\.uid\)/.test(ctx) && /caraAlArrancar\(caraGuardada, perfilesWee\)/.test(ctx) && /setAlterEgoPuesto\(restaurada\)/.test(ctx));
  check('B2 · la devuelve UNA vez por cuenta (caraRestauradaDe) y se olvida al salir',
    /caraRestauradaDe\.current !== user\.uid/.test(ctx) && /if \(!user\) \{\s*caraRestauradaDe\.current = null;/.test(ctx));
  check('B3 · la guarda al cambiar, solo con los perfiles de esta cuenta cargados',
    /guardarCara\(AsyncStorage, user\.uid, alterEgoActivo\?\.uid \?\? null\)/.test(ctx) && /perfilesDeEstaCuenta = !!user && realProfile\?\.uid === user\.uid/.test(ctx));
  const tema = leer('components/TemaDelPerfil.tsx');
  check('B4 · TemaDelPerfil no toca el tema hasta tener la cuenta decidida, y apunta el del próximo arranque',
    /if \(!decidido\) return;/.test(tema) && /realProfile\?\.uid === user\.uid/.test(tema) && /apuntarTemaDeArranque\(AsyncStorage/.test(tema));
  const app = leer('App.tsx');
  const theme = leer('contexts/ThemeContext.tsx');
  check('B5 · App.tsx arranca con el tema guardado (espera junto a las fuentes, con respaldo) y ThemeProvider lo usa',
    /leerTemaDeArranque\(AsyncStorage\)/.test(app) && /<ThemeProvider modoInicial=\{modoInicial\}>/.test(app) && /if \(!modoInicial\) \{/.test(app)
    && /useState<ThemeMode>\(modoInicial\)/.test(theme));
}

console.log('\n── C · La sesión de Firebase Auth persiste ──');
{
  const fb = leer('config/firebase.ts');
  check('C1 · en el teléfono, initializeAuth con getReactNativePersistence(AsyncStorage)',
    /initializeAuth\(app,\s*\{\s*persistence:\s*getReactNativePersistence\(AsyncStorage\)/.test(fb) && /import AsyncStorage from '@react-native-async-storage\/async-storage'/.test(fb));
  check('C2 · en la web, getAuth (persistencia local por defecto del navegador)', /Platform\.OS === 'web'[\s\S]{0,200}auth = getAuth\(app\)/.test(fb));
  const cliente = ['App.tsx', 'config', 'contexts', 'services', 'screens', 'components', 'hooks', 'utils', 'navigation'];
  const archivos = [];
  const recorrer = (rel) => {
    const abs = path.resolve(raiz, rel);
    if (!fs.existsSync(abs)) return;
    if (fs.statSync(abs).isFile()) { if (/\.(ts|tsx)$/.test(rel)) archivos.push(rel); return; }
    for (const n of fs.readdirSync(abs)) recorrer(path.join(rel, n));
  };
  cliente.forEach(recorrer);
  const rebajan = archivos.filter((f) => /setPersistence\(|browserSessionPersistence|inMemoryPersistence/.test(leer(f)));
  check('C3 · nadie en el cliente rebaja la sesión a «de pestaña» o «en memoria»', rebajan.length === 0, rebajan.join(', '));
}

console.log('\n── D · El APK de prueba se firma siempre igual ──');
{
  const apk = leer('scripts/apk-prueba.mjs');
  check('D1 · apk-prueba.mjs exige la clave de siempre (SHA-1 5E:8F:16…) antes de construir',
    apk.includes("SHA1_DE_LA_FIRMA_DE_PRUEBA = '5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25'")
    && apk.indexOf('SHA1_DE_LA_FIRMA_DE_PRUEBA)') < apk.indexOf("'assembleRelease'"));
  const wf = leer('.github/workflows/apk-prueba.yml');
  check('D2 · el workflow no usa secretos ni otra clave de firma', !/secrets\./.test(wf) && !/keystore|signingConfig|storePassword/i.test(wf));
}

if (failures) {
  console.error(`\n✘ ${failures} comprobación(es) fallaron`);
  process.exit(1);
}
console.log('\n✔ todo bien');

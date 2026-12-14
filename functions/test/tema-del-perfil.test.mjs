/*
 * PERFIL REAL = APP CLARA; PERFIL WEË = APP OSCURA. SIEMPRE.
 *
 * El tema sigue al perfil en un solo sitio (`components/TemaDelPerfil.tsx`), montado dentro del proveedor del perfil.
 * Antes dependía de que cada selector llamara a `setThemeMode`, y al cerrar sesión desde el Perfil Weë la app se quedaba
 * oscura con el Perfil Real (visto por el dueño en su teléfono, 2026-11-15).
 *
 *   node test/tema-del-perfil.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
let failures = 0;
const check = (name, cond, extra = '') => {
  console.log((cond ? '✔ ' : '✘ ') + name + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};

const pieza = leer('components/TemaDelPerfil.tsx');
const app = leer('App.tsx');
const tema = leer('contexts/ThemeContext.tsx');

/*
 * Re-anclados 1, 2 y 4 (decisión del dueño, 2026-12-14: al cerrar y abrir la app sigue la cara que estaba puesta, y su
 * tema, sin parpadeo; utils/caraActiva.ts, test/cara-activa-persistente.test.mjs). La regla no cambia —Real claro, Weë
 * oscuro, venga el cambio de donde venga—; ahora el tema espera a que la cuenta esté decidida para no pintar un
 * fotograma claro con el Real provisional del arranque, y el primer fotograma usa el tema con el que se cerró.
 */
check('1) el tema sale del perfil activo: Weë oscuro, Real claro',
  /const modo = activeProfileType === 'hidi' \? 'dark' : 'light';\s*setThemeMode\(modo\);/.test(pieza));
check('2) y se vuelve a decidir cada vez que cambia el perfil, venga de donde venga (en cuanto la cuenta está decidida)',
  /useEffect\(\(\) => \{\s*if \(!decidido\) return;[\s\S]*?\}, \[decidido, activeProfileType, user\?\.uid\]\)/.test(pieza));
check('3) la pieza está montada dentro del proveedor del perfil',
  /<UserProfileProvider>[\s\S]*<TemaDelPerfil \/>[\s\S]*<\/UserProfileProvider>/.test(app));
check('4) la app arranca clara salvo que la cuenta cerrara con su Perfil Weë; el tema no se guarda por su cuenta: lo apunta el perfil',
  /modoInicial = 'light'/.test(tema) && /useState<ThemeMode>\(modoInicial\)/.test(tema) && !/AsyncStorage/.test(tema)
  && /apuntarTemaDeArranque\(AsyncStorage, user\?\.uid \?\? null, modo\)/.test(pieza));
check('5) nadie pide el tema del sistema: el modo oscuro del teléfono no cambia la app',
  ['components', 'screens', 'navigation', 'App.tsx'].every((d) => {
    const mirar = (p) => (fs.statSync(p).isDirectory()
      ? fs.readdirSync(p).every((f) => mirar(path.join(p, f)))
      : !/\.tsx?$/.test(p) || !/setThemeMode\('system'\)/.test(fs.readFileSync(p, 'utf8')));
    return mirar(path.join(RAIZ, d));
  }));

check('6) en la web la página declara su esquema de color: clara = «only light», para que el navegador no la oscurezca por su cuenta',
  tema.includes("document.documentElement.style.colorScheme = theme.dark ? 'dark' : 'only light'"));

const html = leer('public/index.html');
check('7) el HTML inicial declara el esquema de color antes de que arranque nada de JavaScript',
  html.includes('<meta name="color-scheme" content="light dark" />') && html.includes('color-scheme: only light;') && html.includes('%WEB_TITLE%') && html.includes('<div id="root"></div>'));
const selector = leer('components/inicio/SelectorDeIdentidad.tsx');
check('8) el selector de identidad reduce el texto antes de cortarlo: un nombre largo (japonés, alemán, ruso) cabe en un lado',
  selector.includes('numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}') && selector.includes('paddingHorizontal: scale(4)'));

console.log(failures ? `\n✘ ${failures} fallo(s)` : '\n✔ todo bien');
process.exit(failures ? 1 : 0);

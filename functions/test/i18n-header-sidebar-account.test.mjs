/*
 * QUIÉN ERES Y CÓMO ENTRAS, EN EL IDIOMA DE QUIEN MIRA (fase 5F).
 *
 * Dos frases que sobrevivieron a todas las fases anteriores por la misma razón:
 * SOLO SE VEN EN ESTADOS QUE LA CUENTA DE PRUEBAS NUNCA ENSEÑABA.
 *
 *   · el botón "Iniciar sesión" de la cabecera aparece cuando NO hay sesión, y
 *     las pruebas siempre se hicieron dentro;
 *   · la fila de la cuenta de la barra lateral dice quién eres y qué identidad
 *     tienes puesta: "Invitado" sin sesión, "Perfil Real activo" o "Perfil Weë
 *     activo" con esas identidades. Ninguna de las tres se llegó a ver.
 *
 * Las cinco claves YA EXISTÍAN y el cajón del ☰ ya las resolvía. Esta fase no
 * inventa ninguna: pone las dos superficies a leer de donde lee el cajón, que
 * es lo que impide que los dos menús vuelvan a llamar distinto a lo mismo.
 *
 * LO QUE NO SE TOCA: cómo se decide qué identidad está puesta —`hidi` sigue
 * siendo `hidi`, que es el identificador guardado—, la autenticación, las rutas
 * y el nombre de la persona, que se pinta crudo.
 *
 * Se usa el traductor de verdad de Weë, como en `i18n-polls.test.mjs`.
 */
import fs from 'node:fs';
import { textosDe, traductorDe } from './i18n-ayuda.mjs';

const leer = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const soloCodigo = (t) => t
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1');

let failures = 0;
const check = (name, cond, extra = '') => {
  if (cond) console.log(`✔ ${name}${extra ? ' — ' + extra : ''}`);
  else { failures++; console.log(`✘ ${name}${extra ? ' — ' + extra : ''}`); }
};

const ES = await traductorDe('es');
const EN = await traductorDe('en');
const esT = textosDe('es');
const enT = textosDe('en');

const CABECERA = soloCodigo(leer('components/Header.tsx'));
const LATERAL = soloCodigo(leer('components/Sidebar.tsx'));
const CAJON = soloCodigo(leer('components/DrawerMenu.tsx'));
/*
 * LA FILA DE LA CUENTA VIVE EN UNA PIEZA COMÚN desde la coordinación UX del 2026-11-28 (decisión del dueño: «se ve 2 veces
 * el perfil real, 2 veces la foto»): `CabeceraDeCaras`, que montan el ☰ y la barra lateral. Las comprobaciones de la fila
 * miran ahí; la cara puesta se nombra con su clave (menu.realProfile / menu.weeProfile) y, si hay @usuario, se añade.
 * menu.activeReal / menu.activeWee se quedan en los diccionarios (las retira el equipo de i18n cuando decida).
 */
const CUENTA = soloCodigo(leer('components/CabeceraDeCaras.tsx'));

const CLAVES = [['menu', 'signIn'], ['common', 'guest'], ['menu', 'tapToSignIn'],
  ['menu', 'activeReal'], ['menu', 'activeWee']];

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── A · El botón de entrar de la cabecera ──');
// ════════════════════════════════════════════════════════════════════════════
{
  check('1) la cabecera ya no escribe "Iniciar sesión"', !/'Iniciar sesión'|>Iniciar sesión</.test(CABECERA));
  check('2) y lo pide a menu.signIn',
    /<Text style=\{styles\.loginButtonText\}>\{t\('menu\.signIn'\)\}<\/Text>/.test(CABECERA));

  /* CONTROL: el botón sigue siendo el mismo botón. */
  check('2) control: sigue apareciendo solo sin sesión y llevando a lo mismo',
    /\{!user && \(/.test(CABECERA) && /onPress=\{handleLoginPress\}/.test(CABECERA)
    && /style=\{\[styles\.loginButton, \{ backgroundColor: theme\.colors\.accent \}\]\}/.test(CABECERA));
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── B · La fila de la cuenta de la barra lateral ──');
// ════════════════════════════════════════════════════════════════════════════
{
  check('3) ya no escribe "Invitado"', !/'Invitado'/.test(LATERAL));
  check('4) y lo pide a common.guest',
    /userProfile\?\.displayName \|\| user\?\.displayName \|\| t\('common\.guest'\)/.test(CUENTA) && /<CabeceraDeCaras /.test(LATERAL));

  check('5) ya no escribe "Toca para iniciar sesión"', !/'Toca para iniciar sesión'/.test(LATERAL));
  check('6) y lo pide a menu.tapToSignIn', /!user \? t\('menu\.tapToSignIn'\)/.test(CUENTA));

  check('7) la cara puesta se nombra con su clave (Perfil Real)',
    /t\(esWee \? 'menu\.weeProfile' : 'menu\.realProfile'\)/.test(CUENTA) && !/'Perfil Real'/.test(CUENTA));
  check('8) y el Perfil Weë igual, sin texto a mano',
    !/'Perfil Weë'/.test(CUENTA) && !/'Perfil Weë activo'|'Perfil Real activo'/.test(LATERAL + CUENTA));
  /*
   * 9 · EL PERFIL BIZ YA NO ES UNA IDENTIDAD. Se eliminó del producto, así que
   * su clave se fue de los once diccionarios y ninguna de las dos superficies
   * puede seguir pidiéndola: una clave que ya no existe se pinta como su propio
   * nombre en crudo.
   */
  check('9) ninguna superficie pide ya la clave del Perfil Biz',
    !/activeBiz|bizActiveTap/.test(LATERAL) && !/activeBiz|bizActiveTap/.test(CAJON)
    && !/activeBiz|bizActiveTap/.test(CABECERA));

  /* Y lo hace exactamente igual que el cajón: dos menús que son el mismo menú. */
  check('9) las mismas claves que ya resolvía el cajón del ☰',
    /<CabeceraDeCaras/.test(CAJON) && /<CabeceraDeCaras/.test(LATERAL));
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── C · Las cinco claves, en los dos idiomas ──');
// ════════════════════════════════════════════════════════════════════════════
{
  const faltanEs = CLAVES.filter(([m, k]) => !esT[m]?.[k]).map(([m, k]) => m + '.' + k);
  check('10) las cinco existen en español', faltanEs.length === 0, faltanEs.join(' '));
  const faltanEn = CLAVES.filter(([m, k]) => !enT[m]?.[k]).map(([m, k]) => m + '.' + k);
  check('11) y en inglés', faltanEn.length === 0, faltanEn.join(' '));
  const vacias = CLAVES.filter(([m, k]) => !String(enT[m][k] ?? '').trim() || !String(esT[m][k] ?? '').trim())
    .map(([m, k]) => m + '.' + k);
  check('12) ninguna traducción está vacía', vacias.length === 0, vacias.join(' '));

  const fila = (t) => CLAVES.map(([m, k]) => t(`${m}.${k}`)).join(' · ');
  check('13) en español: ' + fila(ES),
    fila(ES) === 'Iniciar sesión · Invitado · Toca para iniciar sesión · Perfil Real activo · Perfil Weë activo');
  check('14) en inglés: ' + fila(EN),
    fila(EN) === 'Sign in · Guest · Tap to sign in · Real profile active · Weë profile active');

  /* 15 · Real y Weë son identidad y sobreviven al viaje. */
  check('15) "Weë" sigue escrito igual en inglés',
    /Weë/.test(EN('menu.activeWee')) && /Real/.test(EN('menu.activeReal')));
  check('15) y "Real profile active" no se convirtió en otra cosa',
    EN('menu.activeReal') === 'Real profile active');

  /* 20 · Sin duplicar: no se crearon gemelas de ninguna de las cinco. */
  const gemelas = ['signIn', 'guest', 'tapToSignIn', 'activeReal', 'activeWee']
    .filter((k) => Object.entries(esT).filter(([, m]) => k in m).length > 1);
  check('20) ninguna de las cinco está repetida en otro módulo', gemelas.length === 0, gemelas.join(' '));
  check('20) y esta fase no añadió ninguna clave nueva',
    !esT.menu?.headerSignIn && !esT.menu?.sidebarGuest && !esT.common?.signIn);

  /* 21 y 22 · El viaje de ida y de vuelta. */
  const iguales = CLAVES.filter(([m, k]) => ES(`${m}.${k}`) === EN(`${m}.${k}`)).map(([m, k]) => m + '.' + k);
  check('21) ES → EN mueve las cinco', iguales.length === 0, iguales.join(' '));
  check('22) y EN → ES las devuelve',
    CLAVES.every(([m, k]) => ES(`${m}.${k}`) === esT[m][k] && EN(`${m}.${k}`) === enT[m][k]));
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── D · Nada más se movió ──');
// ════════════════════════════════════════════════════════════════════════════
{
  /*
   * 16 · LA CONDICIÓN QUE DECIDE QUÉ IDENTIDAD ESTÁ PUESTA ES LA MISMA. Solo
   * cambió lo que hay al otro lado de cada `?`. `hidi` sigue siendo `hidi`:
   * es el identificador guardado y renombrarlo rompería los datos de la gente.
   */
  check('16) la condición del perfil activo no cambió',
    /const esWee = activeProfileType === 'hidi';/.test(CUENTA) && /const linea = !user \? t\('menu\.tapToSignIn'\)/.test(CUENTA));
  check('16) y la identidad activa se sigue leyendo de su contexto',
    /* Rediseño del 2026-11-15: la barra lateral lleva el selector de identidad (pide `switchIdentity`) y la cabecera de portada pinta el avatar (pide `userProfile`). */
    /* Alter egos (2026-11-23): la barra deja el cambio de cara a la lista común y la cabecera lee además el alter ego de turno. */
    /const \{ activeProfileType \} = useUserProfile\(\);/.test(LATERAL) && /activeProfileType(?:, loading)? \} = useUserProfile\(\);/.test(CUENTA)
    && /const \{ userProfile, hasWeeProfile, activeProfileType, switchIdentity, weeProfile \} = useUserProfile\(\);/.test(CABECERA));

  /* 17 · La autenticación, intacta en las dos. */
  check('17) la autenticación no se tocó',
    /const \{ user, logout \} = useAuth\(\);/.test(LATERAL) && /const \{ user \} = useAuth\(\);/.test(CABECERA)
    && /onPress=\{requireLogin\}/.test(LATERAL) && /onPress=\{handleLogout\}/.test(LATERAL));

  /* 18 y 19 · Navegación y rutas, donde estaban. */
  check('18) la navegación de la fila de la cuenta es la de siempre',
    /onPerfil=\{\(\) => \(user \? goTab\('Profile'\) : requireLogin\(\)\)\}/.test(LATERAL));
  check('19) y las rutas no cambiaron',
    /<CabeceraDeCaras /.test(LATERAL) && /navigation\.navigate\('Settings'\)/.test(LATERAL)
    && /navigation\.navigate\('WeeCreator'\)/.test(LATERAL));

  /* 23 y 24 · Ni el diseño ni el responsive: los estilos son los de antes. */
  const estilosLateral = leer('components/Sidebar.tsx');
  check('23) los estilos de la fila de la cuenta no cambiaron',
    /cuentaTextos:/.test(estilosLateral) && /cuentaNombre:/.test(estilosLateral)
    && /cuentaEstado:/.test(estilosLateral) && /numberOfLines=\{1\}/.test(LATERAL));
  check('23) ni los del botón de la cabecera',
    /loginButton:/.test(leer('components/Header.tsx')) && /loginButtonText:/.test(leer('components/Header.tsx')));
  check('24) y el responsive tampoco: el ancho lo sigue poniendo la pantalla',
    /useWindowDimensions\(\)/.test(CABECERA) && /const isWeb = Platform\.OS === 'web';/.test(LATERAL));

  /* El nombre de la persona se pinta crudo, como siempre. */
  check('24) el nombre de quien entra no pasa por el traductor',
    !/t\(userProfile\?\.displayName\)|t\(user\?\.displayName\)/.test(LATERAL));

  /* Sin sistemas paralelos ni ternarios de idioma. */
  check('24) sin traductores propios ni ternarios de idioma',
    !/i18next|react-intl|idioma === 'en'|locale === 'en'/.test(CABECERA + LATERAL)
    && /from '\.\.\/contexts\/IdiomaContext'/.test(leer('components/Header.tsx'))
    && /from '\.\.\/contexts\/IdiomaContext'/.test(leer('components/Sidebar.tsx')));

  /*
   * EL BOTÓN DE ENTRAR ES EL MISMO EN LOS DOS SITIOS. La pantalla de entrada se
   * migró después, en la fase 5G, reutilizando `menu.signIn`: su botón y el de
   * la cabecera son la misma acción y tienen que decir lo mismo. Eso es lo que
   * se comprueba, que es más de lo que decía la versión anterior de esta línea.
   *
   * (`utils/notify.ts` se cerró en la 5H; quien lo vigila ahora es
   * `i18n-confirmaciones.test.mjs`, entero y con sus cinco llamantes.)
   */
  check('24) control: el botón de entrar es el mismo en la cabecera y en la pantalla',
    /<Text style=\{styles\.loginButtonText\}>\{t\('menu\.signIn'\)\}<\/Text>/.test(CABECERA)
    && /<Text style=\{styles\.primaryButtonText\}>\{t\('menu\.signIn'\)\}<\/Text>/.test(leer('screens/LoginScreen.tsx')));
}

console.log('\n' + (failures ? `✘ ${failures} fallo(s)` : '✔ todo bien'));
process.exit(failures ? 1 : 0);

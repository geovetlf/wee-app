/*
 * iOS LISTO PARA LA REVISIÓN DE APPLE, DEL LADO DEL CÓDIGO.
 *
 *   node test/ios-apple.test.mjs
 *
 * Lo que se fija:
 *
 *   A. «Iniciar sesión con Apple» (pauta 4.8: la app ofrece Google, así que Apple lo exige).
 *      El botón sale SOLO en iOS y en la web; en Android, nunca. En iOS es el botón oficial
 *      (`AppleAuthenticationButton`, negro); en la web, uno equivalente con el texto de i18n.
 *   B. `expo-apple-authentication` y `expo-crypto` se cargan de forma PEREZOSA (`require`
 *      dentro de try/catch, con un tipo local): ni un `import` estático, así que el chequeo de
 *      tipos pasa sin el paquete instalado y, si falta en el binario, el botón no aparece.
 *   C. Termina como Google: credencial de Firebase (`OAuthProvider('apple.com')`, nonce
 *      SHA-256 en iOS, popup en la web) y el mismo `onAuthStateChanged`; nada duplicado.
 *   D. Los textos del botón y de sus errores, en los 42 diccionarios, con «Apple» sin traducir.
 *   E. La configuración: `ios.usesAppleSignIn`, el plugin, el manifiesto de privacidad,
 *      `autoIncrement` en producción, y eas.json sin correos ni identificadores personales.
 *
 * PENDIENTE DEL DUEÑO (no se puede hacer desde el código, y por eso no se inventa aquí):
 *   · el bundle id (`zone.wee.app`), `owner: weeapp` y `extra.eas.projectId` siguen como
 *     estaban: dependen de las cuentas del dueño (bundle nuevo en la cuenta de empresa);
 *   · `submit.production.ios` de eas.json lleva «PENDIENTE_DEL_DUENO» en `appleId`, `ascAppId`
 *     y `appleTeamId`: van los de la cuenta de Apple Developer de la empresa;
 *   · activar Apple como proveedor en Firebase Auth (Service ID, Team ID, Key ID y la clave
 *     .p8) y la capacidad «Sign in with Apple» en el App ID;
 *   · instalar `expo-apple-authentication` y `expo-crypto` en un node_modules propio
 *     (`npx expo install`), que además pone al día package-lock.json.
 */
import fs from 'node:fs';
import { textosDe, traductorDe } from './i18n-ayuda.mjs';

const leer = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const soloCodigo = (t) => t
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1');

let fallos = 0;
const check = (name, cond, extra = '') => {
  if (cond) console.log(`✔ ${name}${extra ? ' — ' + extra : ''}`);
  else { fallos++; console.log(`✘ ${name}${extra ? ' — ' + extra : ''}`); }
};

const BOTON = soloCodigo(leer('components/BotonApple.tsx'));
const UTIL = soloCodigo(leer('utils/appleAuth.ts'));
const AUTH = soloCodigo(leer('contexts/AuthContext.tsx'));
const LOGIN = soloCodigo(leer('screens/LoginScreen.tsx'));
const ALTA = soloCodigo(leer('screens/RegisterScreen.tsx'));

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── A · El botón, solo en iOS y en la web ──');
// ════════════════════════════════════════════════════════════════════════════
check('A1) el botón no se pinta fuera de iOS y web',
  /if \(Platform\.OS !== 'ios' && Platform\.OS !== 'web'\) return null;/.test(BOTON));
check('A2) en iOS solo sale si el módulo está y el sistema lo admite (isAvailableAsync)',
  /isAvailableAsync\(\)/.test(BOTON) && /if \(!disponible\) return null;/.test(BOTON)
  && /useState\(Platform\.OS === 'web'\)/.test(BOTON));
check('A3) en iOS es el botón oficial de Apple, negro, del alto mínimo',
  /apple\.AppleAuthenticationButton/.test(BOTON) && /AppleAuthenticationButtonStyle\.BLACK/.test(BOTON)
  && /height: 44/.test(BOTON));
check('A4) en la web, uno equivalente: negro, logotipo de Apple, texto de i18n',
  /logo-apple/.test(BOTON) && /backgroundColor: '#000000'/.test(BOTON)
  && /\{t\('auth\.continueWithApple'\)\}/.test(BOTON));
check('A5) el módulo nativo solo se busca en iOS', /if \(Platform\.OS !== 'ios'\) return null;/.test(UTIL));
check('A6) el acceso y el alta lo muestran, encima de Google',
  [LOGIN, ALTA].every((s) => /import BotonApple from '\.\.\/components\/BotonApple';/.test(s)
    && /<BotonApple ocupado=\{setLoading\} \/>/.test(s)
    && s.indexOf('<BotonApple') < s.indexOf("t('auth.continueWithGoogle')")));
check('A7) el error se avisa con frases de Weë, sin el detalle técnico',
  /notify\(t\('auth\.appleFailedTitle'\), t\('auth\.appleFailed'\)\)/.test(BOTON) && !/error\.message/.test(BOTON));

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── B · Carga perezosa ──');
// ════════════════════════════════════════════════════════════════════════════
{
  const todo = [BOTON, UTIL, AUTH, LOGIN, ALTA].join('\n');
  check('B1) ningún import estático de expo-apple-authentication ni de expo-crypto',
    !/import[^;]*from\s+['"]expo-apple-authentication['"]/.test(todo) && !/import[^;]*from\s+['"]expo-crypto['"]/.test(todo)
    && !/import\(\s*['"]expo-apple-authentication['"]\s*\)/.test(todo));
  check('B2) require dentro de try/catch',
    /try \{[\s\S]{0,300}require\('expo-apple-authentication'\)[\s\S]{0,300}require\('expo-crypto'\)[\s\S]{0,200}\} catch/.test(UTIL));
  check('B3) con un tipo local mínimo, no los tipos del paquete',
    /export interface ModuloAppleAuth/.test(UTIL) && /interface ModuloCrypto/.test(UTIL));
  const pkg = JSON.parse(leer('package.json'));
  check('B4) las dependencias, en package.json con la versión de Expo SDK 54',
    pkg.dependencies['expo-apple-authentication'] === '~8.0.8' && pkg.dependencies['expo-crypto'] === '~15.0.9'
    && /^~54\./.test(pkg.dependencies.expo));
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── C · Firebase, por el mismo camino que Google ──');
// ════════════════════════════════════════════════════════════════════════════
check('C1) web: popup con OAuthProvider(apple.com)',
  /new OAuthProvider\('apple\.com'\)[\s\S]{0,300}signInWithPopup\(auth, provider\)/.test(AUTH));
check('C2) iOS: nonce SHA-256 a Apple y el crudo a Firebase',
  /nonce: nonce\.sha256/.test(AUTH) && /rawNonce: nonce\.crudo/.test(AUTH)
  && /idToken: resultado\.identityToken/.test(AUTH) && /CryptoDigestAlgorithm\.SHA256/.test(UTIL));
check('C3) termina en signInWithCredential, como Google; el perfil lo crea el flujo de siempre',
  (AUTH.match(/await signInWithCredential\(auth, credential\);/g) || []).length === 2
  && !/setDoc|ensureWeeProfile|addDoc/.test(AUTH));
check('C4) cancelar no es un error', /ERR_REQUEST_CANCELED/.test(AUTH) && /auth\/popup-closed-by-user/.test(AUTH));
check('C5) expuesto en el contexto', /signInWithApple: \(idioma\?: string\) => Promise<void>;/.test(AUTH) && /^\s+signInWithApple,$/m.test(AUTH));

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── D · Los textos, en los 42 idiomas ──');
// ════════════════════════════════════════════════════════════════════════════
{
  const idiomas = fs.readdirSync(new URL('../../i18n/textos/', import.meta.url)).filter((d) =>
    fs.existsSync(new URL(`../../i18n/textos/${d}/auth.ts`, import.meta.url)));
  check('D1) son 42 diccionarios', idiomas.length === 42, String(idiomas.length));
  const CLAVES = ['continueWithApple', 'appleFailed', 'appleFailedTitle'];
  const faltan = [];
  const sinMarca = [];
  for (const id of idiomas) {
    const src = leer(`i18n/textos/${id}/auth.ts`);
    for (const k of CLAVES) {
      const m = src.match(new RegExp(`^\\s+${k}: '((?:[^'\\\\]|\\\\.)+)',$`, 'm'));
      if (!m) faltan.push(`${id}.${k}`);
      else if (!m[1].includes('Apple')) sinMarca.push(`${id}.${k}`);
    }
  }
  check('D2) las tres claves en cada idioma', faltan.length === 0, faltan.join(' '));
  check('D3) «Apple» no se traduce', sinMarca.length === 0, sinMarca.join(' '));
  const es = textosDe('es').auth;
  const en = textosDe('en').auth;
  check('D4) es y en dicen cosas distintas', CLAVES.every((k) => es[k] && en[k] && es[k] !== en[k]));
  const pt = leer('i18n/textos/pt/auth.ts');
  check('D5) pt es brasileño y trata a Apple en femenino («com a Apple»)', /continueWithApple: 'Continuar com a Apple'/.test(pt));
  const ru = leer('i18n/textos/ru/auth.ts');
  check('D6) ruso con «вы»', /appleFailed: '[^']*Попробуйте/.test(ru));
  const EN = await traductorDe('en');
  check('D7) el traductor de Weë la resuelve', EN('auth.continueWithApple') === 'Continue with Apple', EN('auth.continueWithApple'));
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── E · app.json y eas.json ──');
// ════════════════════════════════════════════════════════════════════════════
{
  const app = JSON.parse(leer('app.json')).expo;
  check('E1) ios.usesAppleSignIn', app.ios.usesAppleSignIn === true);
  check('E2) el plugin de expo-apple-authentication', app.plugins.includes('expo-apple-authentication'));
  check('E3) el bundle id, el owner y el projectId no se tocaron',
    app.ios.bundleIdentifier === 'zone.wee.app' && app.owner === 'weeapp'
    && app.extra?.eas?.projectId === '920ff7aa-c0a9-481d-82c0-4e3d57386175');

  const pm = app.ios.privacyManifests || {};
  check('E4) manifiesto de privacidad: sin rastreo', pm.NSPrivacyTracking === false && Array.isArray(pm.NSPrivacyTrackingDomains) && pm.NSPrivacyTrackingDomains.length === 0);
  const tipos = (pm.NSPrivacyCollectedDataTypes || []).map((d) => d.NSPrivacyCollectedDataType);
  check('E5) declara lo que la app recoge (correo, nombre, id, fotos/vídeos, audio, contenido, ubicación aproximada, compras)',
    ['EmailAddress', 'Name', 'UserID', 'PhotosorVideos', 'AudioData', 'OtherUserContent', 'CoarseLocation', 'PurchaseHistory']
      .every((t) => tipos.includes('NSPrivacyCollectedDataType' + t)), tipos.length + ' tipos');
  check('E6) nada se usa para rastrear',
    (pm.NSPrivacyCollectedDataTypes || []).every((d) => d.NSPrivacyCollectedDataTypeTracking === false && d.NSPrivacyCollectedDataTypePurposes?.length));
  check('E7) ni ubicación precisa: la app solo usa la aproximada', !tipos.includes('NSPrivacyCollectedDataTypePreciseLocation'));
  const apis = (pm.NSPrivacyAccessedAPITypes || []).map((a) => a.NSPrivacyAccessedAPIType);
  check('E8) las API con motivo obligatorio, cada una con su motivo',
    ['UserDefaults', 'FileTimestamp', 'SystemBootTime', 'DiskSpace'].every((c) => apis.includes('NSPrivacyAccessedAPICategory' + c))
    && (pm.NSPrivacyAccessedAPITypes || []).every((a) => a.NSPrivacyAccessedAPITypeReasons?.length));
  check('E9) los textos de permiso siguen en es/en por `locales`',
    app.locales?.es && app.locales?.en
    && /cámara/.test(JSON.parse(leer('locales/es.json')).ios.NSCameraUsageDescription)
    && /camera/.test(JSON.parse(leer('locales/en.json')).ios.NSCameraUsageDescription));

  const crudo = leer('eas.json');
  const eas = JSON.parse(crudo);
  check('E10) producción con autoIncrement del buildNumber', eas.build.production.ios?.autoIncrement === true);
  check('E11) eas.json sin correos', !/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(crudo));
  const sub = eas.submit?.production?.ios || {};
  check('E12) los identificadores de la cuenta de Apple quedan como PENDIENTE_DEL_DUENO',
    sub.appleId === 'PENDIENTE_DEL_DUENO' && sub.ascAppId === 'PENDIENTE_DEL_DUENO'
    && !/6762245333|giiacomo/i.test(crudo));
}

console.log('\n' + (fallos ? `✘ ${fallos} fallo(s)` : '✔ todo bien'));
process.exit(fallos ? 1 : 0);

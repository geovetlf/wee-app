// APK de PRUEBA de Weë: release con el JS dentro (sin Metro), firmado con la clave de depuración, SIN ninguna puerta
// de prueba encendida (el avatar en vivo está aparcado y no está en esta rama). Uso (desde la raíz del worktree, con
// android/ ya generado por expo prebuild):
//   node scripts/apk-prueba.mjs [destino.apk]
//
// Sale de modules/avatar-en-vivo/scripts/apk-prueba.mjs (ramas del avatar) sin EXPO_PUBLIC_PRUEBA_AVATAR.
//
// POR QUÉ EXISTE: el primer APK release de prueba arrancó en «Algo salió mal» porque este worktree no tiene .env y el
// bundle salió SIN configuración de Firebase (initializeAuth falla con la apiKey vacía). Aquí la configuración se toma
// de fuentes PÚBLICAS, nunca de .env: la configuración web que Firebase Hosting publica para get-wee
// (/__/firebase/init.json, la misma que lleva cualquier página web del proyecto) y el client ID web de Google de
// google-services.json (versionado). Sin emuladores. Y antes de dar el APK por bueno comprueba que el bundle lleva
// el projectId; si no, falla.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = process.cwd();
const DESTINO = process.argv[2] || null;
const PROYECTO = 'get-wee';

const init = await (await fetch(`https://${PROYECTO}.web.app/__/firebase/init.json`)).json();
if (init.projectId !== PROYECTO) throw new Error(`init.json inesperado: ${init.projectId}`);
const gs = JSON.parse(fs.readFileSync(path.join(RAIZ, 'google-services.json'), 'utf8'));
if (gs.project_info.project_id !== PROYECTO) throw new Error('google-services.json no es de ' + PROYECTO);
const web = gs.client.flatMap((c) => c.oauth_client || []).find((o) => o.client_type === 3);

const env = {
  ...process.env,
  NODE_ENV: 'production',
  EXPO_PUBLIC_FIREBASE_API_KEY: init.apiKey,
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: init.authDomain,
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: init.projectId,
  EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: init.storageBucket,
  EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: init.messagingSenderId,
  EXPO_PUBLIC_FIREBASE_APP_ID: init.appId,
  EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID: init.measurementId || '',
  ...(web ? { EXPO_PUBLIC_GOOGLE_CLIENT_ID: web.client_id } : {}),
};
// Nada de emuladores ni puertas de prueba en un APK que va a un teléfono.
for (const k of Object.keys(env)) if (/^EXPO_PUBLIC_.*EMULATOR/.test(k) || k === 'EXPO_PUBLIC_PRUEBA_AVATAR') delete env[k];

const archs = process.env.APK_ARCHS || 'arm64-v8a';
const gradlew = path.join(RAIZ, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
console.log(`assembleRelease (${archs}) con Firebase ${init.projectId}, Google ${web ? 'sí' : 'no'}…`);
const r = spawnSync(gradlew, ['assembleRelease', `-PreactNativeArchitectures=${archs}`, '--max-workers=1', '--console=plain'], {
  cwd: path.join(RAIZ, 'android'), env, stdio: 'inherit', shell: process.platform === 'win32' ? true : false,
});
if (r.status !== 0) process.exit(r.status || 1);

const apk = path.join(RAIZ, 'android/app/build/outputs/apk/release/app-release.apk');
const bundle = execFileSync('unzip', ['-p', apk, 'assets/index.android.bundle'], { maxBuffer: 1 << 28 });
if (!bundle.includes(Buffer.from(PROYECTO))) throw new Error('El bundle NO lleva la configuración de Firebase: no se entrega.');
console.log('Bundle con Firebase', PROYECTO, '✓');
if (DESTINO) { fs.copyFileSync(apk, DESTINO); console.log('copiado a', DESTINO); }

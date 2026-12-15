#!/usr/bin/env node
// LA CONFIGURACIÓN DE FIREBASE DE LA WEB, DESDE FUENTES PÚBLICAS (wee.zone en Firebase Hosting, decisión del dueño 2026-12-15).
//
// Lo mismo que hace scripts/apk-prueba.mjs para el APK: la configuración web que Firebase Hosting publica para get-wee
// (/__/firebase/init.json, la que lleva cualquier página web del proyecto) y el client ID web de Google de
// google-services.json (versionado). Nunca .env ni variables del entorno de GitHub. Imprime líneas NOMBRE=valor para
// añadirlas a $GITHUB_ENV antes de `expo export`; son públicas (van dentro del bundle). Si init.json no es de get-wee o
// falta alguna de las seis obligatorias, falla: una web sin Firebase no se publica (scripts/exigir-config-web.cjs).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { REQUERIDAS, faltan } = require('./exigir-config-web.cjs');
const PROYECTO = 'get-wee';
const RAIZ = process.cwd();

export const configWebPublica = (init, googleServices) => {
  if (!init || init.projectId !== PROYECTO) throw new Error(`init.json inesperado: ${init && init.projectId}`);
  if (!googleServices || googleServices.project_info?.project_id !== PROYECTO) throw new Error(`google-services.json no es de ${PROYECTO}`);
  const web = (googleServices.client || []).flatMap((c) => c.oauth_client || []).find((o) => o.client_type === 3);
  const env = {
    EXPO_PUBLIC_FIREBASE_API_KEY: init.apiKey,
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: init.authDomain,
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: init.projectId,
    EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: init.storageBucket,
    EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: init.messagingSenderId,
    EXPO_PUBLIC_FIREBASE_APP_ID: init.appId,
    ...(init.measurementId ? { EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID: init.measurementId } : {}),
    ...(web ? { EXPO_PUBLIC_GOOGLE_CLIENT_ID: web.client_id } : {}),
  };
  const ausentes = faltan(env);
  if (ausentes.length) throw new Error(`init.json sin ${ausentes.join(', ')}`);
  for (const [k, v] of Object.entries(env)) if (/[\r\n]/.test(String(v))) throw new Error(`${k} con salto de línea`);
  return env;
};

const principal = async () => {
  const r = await fetch(`https://${PROYECTO}.web.app/__/firebase/init.json`, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`init.json: HTTP ${r.status}`);
  const env = configWebPublica(await r.json(), JSON.parse(fs.readFileSync(path.join(RAIZ, 'google-services.json'), 'utf8')));
  for (const [k, v] of Object.entries(env)) process.stdout.write(`${k}=${v}\n`);
  console.error(`✔ configuración web pública de ${PROYECTO}: ${REQUERIDAS.length} obligatorias + ${Object.keys(env).length - REQUERIDAS.length} opcionales (sin valores en el registro)`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  principal().catch((e) => { console.error(`✘ ${e.message}`); process.exit(1); });
}

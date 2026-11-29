#!/usr/bin/env node
/*
 * LA CONSOLA v2 EN LOCAL, CON DATOS DE DEMOSTRACIÓN — EMULADORES EN PUERTOS ALTERNOS (proyecto demo-wee-consola).
 *
 *   node admin-console/scripts/demo-local.mjs --email duena@demo-wee.local --password <la-que-elijas>
 *   node admin-console/scripts/demo-local.mjs --parar
 *
 * Qué hace, en orden:
 *   1. Se niega si ve un proyecto real, credenciales de Google o claves de proveedor (`scripts/emulators.mjs`).
 *   2. Escribe una configuración TEMPORAL en la raíz del árbol (ignorada por git; registro y PID van a `--dir`, fuera) con los
 *      emuladores de Auth (29099), Firestore (28080) y Functions (25001), hub 24400 y registro 24500, sin interfaz. Los
 *      puertos de siempre (9099/8080/5001/9199/4400/4500) y Metro (8082) son de OTRA sesión: no se tocan.
 *   3. Arranca `firebase emulators:start` en segundo plano (registro y PID en esa carpeta) y espera a que respondan.
 *   4. Siembra Firestore (`sembrar-demo.mjs`) y crea el usuario dueño en el emulador de Auth con `admin: true`,
 *      `weeRole: owner` y el correo verificado (como `admin-local.mjs --owner`). La contraseña se pasa a mano y no se
 *      guarda en ningún sitio. Crea además una cuenta de GOOGLE SIMULADA (`--email-google`, por defecto `google.<email>`)
 *      con rol owner, para probar «Entrar con Google» contra el emulador.
 *   5. Deja los emuladores corriendo. Para la consola: `VITE_*` de abajo y `npm run dev` en admin-console/.
 *
 * Requiere `functions/lib` compilado (`npx tsc -p functions`).
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { motivosParaNoArrancar, secretLocalVacio, buscarJava21 } from '../../scripts/emulators.mjs';
import { sembrar } from './sembrar-demo.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(aqui, '../..');
export const PROYECTO = 'demo-wee-consola';
export const PUERTOS = Object.freeze({ auth: 29099, firestore: 28080, functions: 25001, hub: 24400, logging: 24500, websocket: 29150 });
const OCUPADOS_POR_OTROS = [8080, 9099, 5001, 9199, 4400, 4500, 8082];

const leerArgumentos = (argv) => {
  const salida = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) salida[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
  return salida;
};

/**
 * Pura: la configuración temporal. firebase-tools exige que las reglas y el código de las Functions estén DENTRO de la
 * carpeta de la configuración, así que vive en la raíz del árbol (`firebase.consola-demo.temporal.json`, ignorada por
 * git, como la copia de `_emuladores --aislado`) y se borra al parar. Mismas reglas y Functions; SOLO puertos alternos.
 */
export const NOMBRE_DE_LA_CONFIGURACION = 'firebase.consola-demo.temporal.json';
export const configuracionDeDemo = (raiz) => {
  const base = JSON.parse(fs.readFileSync(path.join(raiz, 'firebase.json'), 'utf8'));
  const funciones = (Array.isArray(base.functions) ? base.functions : [base.functions]).map((f) => ({ ...f, predeploy: undefined }));
  return {
    firestore: { rules: 'firestore.rules', indexes: 'firestore.indexes.json' },
    functions: funciones,
    emulators: {
      auth: { host: '127.0.0.1', port: PUERTOS.auth },
      firestore: { host: '127.0.0.1', port: PUERTOS.firestore, websocketPort: PUERTOS.websocket },
      functions: { host: '127.0.0.1', port: PUERTOS.functions },
      hub: { host: '127.0.0.1', port: PUERTOS.hub },
      logging: { host: '127.0.0.1', port: PUERTOS.logging },
      ui: { enabled: false },
      singleProjectMode: true,
    },
  };
};

const lanzadorDeFirebase = () => {
  const npmGlobal = spawnSync('npm root -g', { encoding: 'utf8', shell: true });
  const js = path.join(String(npmGlobal.stdout || '').trim(), 'firebase-tools', 'lib', 'bin', 'firebase.js');
  if (npmGlobal.status === 0 && fs.existsSync(js)) return [process.execPath, js];
  throw new Error('No encuentro firebase-tools instalado de forma global (npm i -g firebase-tools).');
};

const responde = async (puerto) => { try { await fetch(`http://127.0.0.1:${puerto}/`); return true; } catch { return false; } };
const esperar = async (puertos, ms) => {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    const listos = await Promise.all(puertos.map(responde));
    if (listos.every(Boolean)) return true;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
};

const postJson = async (url, cuerpo, cabeceras = {}) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...cabeceras }, body: JSON.stringify(cuerpo) });
  return { ok: r.ok, json: await r.json().catch(() => ({})) };
};

export const crearDueno = async ({ email, clave }) => {
  const base = `http://127.0.0.1:${PUERTOS.auth}`;
  let { ok, json } = await postJson(`${base}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulador`, { email, password: clave, returnSecureToken: true });
  if (!ok && json?.error?.message === 'EMAIL_EXISTS') ({ ok, json } = await postJson(`${base}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulador`, { email, password: clave, returnSecureToken: true }));
  if (!ok || !json.localId) throw new Error(`No se pudo crear el usuario en el emulador (${json?.error?.message ?? 'sin detalle'})`);
  /* El correo verificado: la puerta de la consola lo exige también en el emulador (allí sí vale la contraseña). */
  const claim = await postJson(`${base}/identitytoolkit.googleapis.com/v1/projects/${PROYECTO}/accounts:update`, { localId: json.localId, emailVerified: true, customAttributes: JSON.stringify({ admin: true, weeRole: 'owner' }) }, { authorization: 'Bearer owner' });
  if (!claim.ok) throw new Error('El emulador no aceptó el claim');
  return json.localId;
};

/**
 * Una cuenta de GOOGLE SIMULADA del emulador de Auth, con rol owner: para probar el botón «Entrar con Google». El
 * emulador acepta `accounts:signInWithIdp` con un id_token falso (JSON) y no habla con Google. En la ventana de Google
 * del emulador, se elige esta cuenta (mismo correo). Solo existe en el emulador.
 */
export const crearDuenoGoogle = async ({ email }) => {
  const base = `http://127.0.0.1:${PUERTOS.auth}`;
  const idToken = JSON.stringify({ sub: `google-demo-${email.replace(/[^a-z0-9]/gi, '')}`, email, email_verified: true, name: 'Dueña (Google de prueba)' });
  const { ok, json } = await postJson(`${base}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=emulador`, { postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`, requestUri: 'http://localhost', returnSecureToken: true });
  if (!ok || !json.localId) throw new Error(`No se pudo crear la cuenta de Google simulada (${json?.error?.message ?? 'sin detalle'})`);
  const claim = await postJson(`${base}/identitytoolkit.googleapis.com/v1/projects/${PROYECTO}/accounts:update`, { localId: json.localId, emailVerified: true, customAttributes: JSON.stringify({ admin: true, weeRole: 'owner' }) }, { authorization: 'Bearer owner' });
  if (!claim.ok) throw new Error('El emulador no aceptó el claim de la cuenta de Google');
  return json.localId;
};

const parar = (dir) => {
  const archivo = path.join(dir, 'emuladores.pid');
  if (!fs.existsSync(archivo)) { console.log('No hay emuladores de la demo registrados en', dir); return; }
  const pid = Number(fs.readFileSync(archivo, 'utf8'));
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'inherit' });
  else try { process.kill(-pid, 'SIGTERM'); } catch { /* ya no estaba */ }
  fs.rmSync(archivo, { force: true });
  fs.rmSync(path.join(RAIZ, NOMBRE_DE_LA_CONFIGURACION), { force: true });
  console.log(`✔ Emuladores de la demo parados (PID ${pid}).`);
};

const principal = async () => {
  const args = leerArgumentos(process.argv.slice(2));
  const dir = path.resolve(args.dir || process.env.WEE_DEMO_DIR || path.join(os.tmpdir(), 'wee-consola-demo'));
  fs.mkdirSync(dir, { recursive: true });
  if (args.parar === 'true') return parar(dir);

  const leerSiExiste = (rel) => (fs.existsSync(path.join(RAIZ, rel)) ? fs.readFileSync(path.join(RAIZ, rel), 'utf8') : '');
  const motivos = motivosParaNoArrancar({ proyecto: PROYECTO, env: process.env, envLocal: leerSiExiste('functions/.env.local'), secretLocal: leerSiExiste('functions/.secret.local') });
  if (!args.email || !args.password || args.password === 'true' || args.password.length < 6) motivos.push('faltan --email y --password (6 o más caracteres; no se guarda)');
  if (!fs.existsSync(path.join(RAIZ, 'functions/lib/index.js'))) motivos.push('falta functions/lib: compila con «npx tsc -p functions»');
  if (motivos.length) { console.error('✘ No se arranca nada:'); for (const m of motivos) console.error(`  · ${m}`); process.exit(1); }

  const ocupados = (await Promise.all(Object.values(PUERTOS).map(async (p) => ((await responde(p)) ? p : null)))).filter(Boolean);
  if (ocupados.length) { console.error(`✘ Los puertos ${ocupados.join(', ')} ya responden: ¿ya está corriendo la demo? («--parar» para pararla).`); process.exit(1); }

  const rutaSecretos = path.join(RAIZ, 'functions/.secret.local');
  if (!fs.existsSync(rutaSecretos)) fs.writeFileSync(rutaSecretos, secretLocalVacio());

  const config = path.join(RAIZ, NOMBRE_DE_LA_CONFIGURACION);
  fs.writeFileSync(config, JSON.stringify(configuracionDeDemo(RAIZ), null, 2));

  /* En este portátil cargar las Functions tarda más de los 10 s por defecto del emulador. */
  const env = { ...process.env, JAVA_TOOL_OPTIONS: '-Xmx512m -Xms64m -XX:+UseSerialGC -Xss512k', FUNCTIONS_DISCOVERY_TIMEOUT: '120' };
  const java = buscarJava21(process.platform === 'win32');
  if (java.home) { env.PATH = `${path.join(java.home, 'bin')}${path.delimiter}${env.PATH || ''}`; env.JAVA_HOME = java.home; }

  const [nodo, firebase] = lanzadorDeFirebase();
  const registro = fs.openSync(path.join(dir, 'emuladores.log'), 'w');
  const hijo = spawn(nodo, [firebase, 'emulators:start', '--config', config, '--only', 'auth,firestore,functions', '--project', PROYECTO], { cwd: RAIZ, env, detached: true, stdio: ['ignore', registro, registro], windowsHide: true });
  hijo.unref();
  fs.writeFileSync(path.join(dir, 'emuladores.pid'), String(hijo.pid));
  console.log(`Arrancando emuladores (PID ${hijo.pid}); registro en ${path.join(dir, 'emuladores.log')}…`);

  if (!(await esperar([PUERTOS.auth, PUERTOS.firestore, PUERTOS.functions], 240_000))) {
    console.error('✘ Los emuladores no respondieron en 4 minutos: mira el registro.');
    process.exit(1);
  }
  /* Que las Functions hayan cargado de verdad (si no, la consola contestaría «not found»). */
  const log = path.join(dir, 'emuladores.log');
  const limite = Date.now() + 240_000;
  while (!/Loaded functions definitions|functions\[[^\]]*consolaAdmin/.test(fs.readFileSync(log, 'utf8'))) {
    if (/Failed to load function definition/.test(fs.readFileSync(log, 'utf8')) || Date.now() > limite) { console.error('✘ Las Functions no cargaron: mira el registro.'); process.exit(1); }
    await new Promise((ok) => setTimeout(ok, 2000));
  }
  process.env.FIRESTORE_EMULATOR_HOST = `127.0.0.1:${PUERTOS.firestore}`;
  /* El puerto responde antes de que el emulador acepte escrituras: unos reintentos. */
  let r;
  for (let intento = 1; ; intento++) {
    try { r = await sembrar({ proyecto: PROYECTO }); break; } catch (e) {
      if (intento >= 4) throw e;
      console.log(`  la semilla aún no entra (${e?.code ?? e?.message ?? 'error'}); reintento ${intento}…`);
      await new Promise((ok) => setTimeout(ok, 8000));
    }
  }
  const uid = await crearDueno({ email: args.email, clave: args.password });
  const correoGoogle = args['email-google'] || `google.${args.email}`;
  const uidGoogle = await crearDuenoGoogle({ email: correoGoogle });
  console.log(`✔ Cuenta de Google SIMULADA ${correoGoogle} (uid ${uidGoogle}) con rol owner, solo en el emulador: elígela en la ventana de Google del emulador.`);
  console.log(`✔ Sembrado: ${r.cuentas} cuentas, ${r.caras} caras, ${r.publicaciones} publicaciones, ${r.denuncias} denuncias; estadísticas de comunidad ${r.estadisticas.desde} → ${r.estadisticas.hasta}.`);
  console.log(`✔ Dueño ${args.email} (uid ${uid}) con admin y weeRole=owner, SOLO en el emulador.`);
  console.log('\nPara la consola (admin-console/.env.local o en la línea de órdenes):');
  console.log(`  VITE_FIREBASE_PROJECT_ID=${PROYECTO} VITE_AUTH_EMULATOR_PORT=${PUERTOS.auth} VITE_FUNCTIONS_EMULATOR_PORT=${PUERTOS.functions} npm run dev`);
  console.log(`Parar: node admin-console/scripts/demo-local.mjs --parar${args.dir ? ` --dir ${dir}` : ''}`);
  process.exit(0);
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) principal().catch((e) => { console.error('✘', e?.message ?? e); process.exit(1); });

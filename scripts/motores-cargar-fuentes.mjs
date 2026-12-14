/*
 * CARGAR LAS FUENTES DE LOS MOTORES DE CONTENIDO: una operación de ADMINISTRACIÓN, no de la app.
 *
 * Lee `ops/motores/fuentes.json` (la lista revisada: medios nativos de cada región en su idioma, más el relleno en
 * inglés para que ninguna sección quede vacía; decisiones del dueño, 2026-11-27) y escribe cada fuente en
 * `contentEngine/global/fuentes/{id}`, que es donde las lee `motoresDeContenido` (functions/src/motores).
 *
 * Qué hace:
 *   · valida cada fuente con la MISMA regla que el servidor (`leerFuente`, functions/lib/motores/modelo.js); una que
 *     el servidor saltaría no se escribe y se informa;
 *   · todas se escriben APAGADAS (`activa: false`), salvo las que estén en la lista `--activar <archivo>` (un id por
 *     línea): encender una fuente es una decisión del dueño, no del script;
 *   · si no existe `contentEngine/global`, lo crea CERRADO (`abierto: false`). Si existe, no lo toca: abrir los
 *     motores se hace aparte y a mano.
 *
 * Qué NO hace: no borra fuentes que ya estén, no abre los motores, no publica nada.
 *
 * Uso:
 *   firebase emulators:exec --only firestore --project demo-wee "node scripts/motores-cargar-fuentes.mjs --ejecutar"
 *   node scripts/motores-cargar-fuentes.mjs --project <proyecto-real>                         → solo el plan (dry-run)
 *   node scripts/motores-cargar-fuentes.mjs --project <proyecto-real> --ejecutar --confirmo-autorizacion [--activar ids.txt]
 *       → escribe en el proyecto real. SOLO con autorización explícita del dueño, dada antes.
 *
 * Códigos de salida: 0 bien · 2 modo no seguro (no se toca la red) · 4 la lista no es válida.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decidirModo } from './sembrar-comunidades.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CODIGO_LISTA_INVALIDA = 4;
export const LISTA = 'ops/motores/fuentes.json';

/** Lo que se escribe de cada fuente: solo los campos que lee el servidor, siempre apagada salvo que se active. */
export const documentoDeFuente = (f, activar) => ({
  seccion: f.seccion,
  medio: f.medio,
  idioma: f.idioma,
  pais: f.pais ?? null,
  alcance: f.alcance === 'internacional' || !f.pais ? 'internacional' : 'nacional',
  rss: f.rss,
  dominios: f.dominios,
  /* L1: los hosts declarados de los que puede venir su imagen (además de `dominios`); vacío = solo los del medio. */
  dominiosDeImagen: Array.isArray(f.dominiosDeImagen) ? f.dominiosDeImagen : [],
  activa: activar.has(f.id),
});

/**
 * Pura: separa las fuentes que el servidor aceptaría de las que saltaría. `leerFuente` exige `activa: true` para
 * devolverla, así que se valida como si estuviera activa: lo que se comprueba es la forma, no el interruptor.
 */
export const clasificarFuentes = (lista, leerFuente, activar = new Set()) => {
  const validas = [];
  const rechazadas = [];
  const ids = new Set();
  for (const f of lista) {
    const doc = documentoDeFuente(f, activar);
    if (ids.has(f.id)) { rechazadas.push({ id: f.id, motivo: 'id repetido' }); continue; }
    ids.add(f.id);
    if (!leerFuente(f.id, { ...doc, activa: true })) { rechazadas.push({ id: f.id, motivo: 'el servidor la saltaría' }); continue; }
    validas.push({ id: f.id, doc });
  }
  return { validas, rechazadas, activadas: validas.filter((v) => v.doc.activa).length };
};

export const principal = async (argv = process.argv, env = process.env) => {
  const argumentos = argv.slice(2);
  const valor = (b) => { const i = argumentos.indexOf(b); return i >= 0 ? argumentos[i + 1] : undefined; };
  const modo = decidirModo({
    proyecto: valor('--project') || env.GCLOUD_PROJECT || 'demo-wee',
    banderas: argumentos.filter((a) => a.startsWith('--')),
    emulador: env.FIRESTORE_EMULATOR_HOST,
  });
  if (!modo.ok) { console.error(`✘ ${modo.motivo}`); return modo.codigo; }

  const lista = JSON.parse(fs.readFileSync(path.join(RAIZ, LISTA), 'utf8'));
  const archivoActivar = valor('--activar');
  const activar = new Set(archivoActivar ? fs.readFileSync(path.resolve(archivoActivar), 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : []);
  const { leerFuente, DOC_GLOBAL, COLECCION_FUENTES } = await import(pathToFileURL(path.join(RAIZ, 'functions/lib/motores/modelo.js')).href);
  const plan = clasificarFuentes(lista, leerFuente, activar);
  const desconocidas = [...activar].filter((id) => !plan.validas.some((v) => v.id === id));

  console.log(`\nFUENTES DE LOS MOTORES — proyecto ${modo.proyecto}${env.FIRESTORE_EMULATOR_HOST ? ' (emulador)' : ''} — ${modo.escribir ? 'ESCRIBIENDO' : 'DRY-RUN (no escribe)'}`);
  console.log(`${lista.length} en la lista · ${plan.validas.length} válidas · ${plan.rechazadas.length} rechazadas · ${plan.activadas} se encienden`);
  for (const r of plan.rechazadas) console.log(`  ✘ ${r.id}: ${r.motivo}`);
  if (desconocidas.length) {
    console.error(`✘ En --activar hay ids que no están entre las válidas: ${desconocidas.join(', ')}`);
    return CODIGO_LISTA_INVALIDA;
  }
  if (!modo.escribir) {
    console.log(modo.esDemo ? 'DRY-RUN: añade --ejecutar para cargar el emulador.' : 'DRY-RUN: nada escrito. Para escribir: --ejecutar --confirmo-autorizacion, con autorización explícita.');
    return 0;
  }

  const require = createRequire(path.join(RAIZ, 'functions/package.json'));
  const admin = require('firebase-admin');
  if (!admin.apps.length) admin.initializeApp({ projectId: modo.proyecto });
  const db = admin.firestore();
  const global = db.doc(DOC_GLOBAL);
  if (!(await global.get()).exists) await global.create({ abierto: false, creadoPor: 'motores-cargar-fuentes' });
  for (let i = 0; i < plan.validas.length; i += 400) {
    const lote = db.batch();
    for (const v of plan.validas.slice(i, i + 400)) lote.set(db.collection(COLECCION_FUENTES).doc(v.id), { ...v.doc, actualizadoEn: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    await lote.commit();
  }
  console.log(`✔ ${plan.validas.length} fuentes escritas (${plan.activadas} encendidas). Los motores siguen como estaban: abrirlos es aparte.`);
  return 0;
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  principal().then((c) => process.exit(c), (e) => { console.error(e); process.exit(1); });
}

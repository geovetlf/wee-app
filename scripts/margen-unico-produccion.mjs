/*
 * MARGEN ÚNICO — la regla del doble en la configuración de Firestore. Una operación de ADMINISTRACIÓN, no de la app.
 *
 * Decisión del dueño (2026-11-28; docs/CREDITS.md § 6b): todo lo que se cobra en Credits con IA cuesta el DOBLE de lo
 * que cobra el proveedor —margen del 100 %—, con UN solo margen para todos los servicios. El código ya lo dice
 * (`DEFAULT_SETTINGS.margin = 1` en engine/registry.ts y ningún `margin` en `CREDIT_POLICY`), pero Firestore manda sobre
 * el código: un `aiSettings/global.margin` antiguo (0.3) o un `creditCosts/{servicio}.margin` propio seguirían ganando.
 * Este script los alinea con la regla.
 *
 * Qué hace:
 *   · `aiSettings/global.margin` = 1 (con merge: no toca pricingMode, creditsPerUsd ni ningún otro campo). Si el
 *     documento no existe, lo crea con ese único campo, que se mezcla con los valores por defecto del código.
 *   · borra el campo `margin` de cada `creditCosts/{servicio}` que lo tenga (con merge: `credits` y `pricingMode`
 *     se quedan como estén).
 *
 * Qué NO hace:
 *   · no cambia `pricingMode` (el modo de producción no se decide aquí) ni `creditsPerUsd`;
 *   · no toca ningún precio fijo (`creditCosts/{servicio}.credits`). Los que haya los ENSEÑA, porque un precio fijo
 *     por encima del doble del coste rompe la regla hacia arriba y decidir si se quita es del dueño, no de un script;
 *   · no despliega nada ni toca ninguna otra colección.
 *
 * ORDEN (docs/CREDITS.md § 6b):
 *   1. Desplegar las Functions con el código nuevo (margen 1 por defecto, catálogo al doble del coste mínimo, Brain sin
 *      margen propio). Hasta entonces el código desplegado seguiría dando a Brain su 20 %.
 *   2. Dry-run de este script contra producción y revisar el plan.
 *   3. Con autorización explícita del dueño: --ejecutar --confirmo-autorizacion.
 *   (La caché de precios de las Functions dura 60 s: el cambio se nota al minuto, sin redesplegar.)
 *
 * Uso:
 *   firebase emulators:exec --only firestore --project demo-wee "node scripts/margen-unico-produccion.mjs --ejecutar"
 *       → en el emulador (proyecto demo-*): escribe.
 *   node scripts/margen-unico-produccion.mjs --project <proyecto-real>
 *       → PROYECTO REAL: solo enseña el plan (dry-run, por defecto).
 *   node scripts/margen-unico-produccion.mjs --project <proyecto-real> --ejecutar --confirmo-autorizacion
 *       → escribe en el proyecto real. SOLO con autorización explícita del dueño, dada antes.
 *
 * Códigos de salida: 0 bien · 2 el modo no es seguro (no se toca la red).
 *
 * El modo lo decide la misma función pura que la siembra de comunidades (`decidirModo`), y el plan (`planear`) también
 * es puro y se exporta: las pruebas lo ejecutan sin lanzar este script contra ningún proyecto.
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decidirModo } from './sembrar-comunidades.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** El margen de la regla del doble: precio = coste × (1 + 1). */
export const MARGEN_DE_LA_REGLA = 1;

/**
 * QUÉ HAY QUE CAMBIAR — pura.
 *
 * @param {{ global: Record<string, unknown> | null, costes: { id: string, data: Record<string, unknown> }[] }} estado
 *        `aiSettings/global` (null si no existe) y los documentos de `creditCosts`
 * @returns {{ global: { antes: unknown, despues: number } | null, quitarMargen: { id: string, margin: unknown }[], preciosFijos: { id: string, credits: unknown }[] }}
 *          `global` es null si ya vale 1; `preciosFijos` solo se informa, nunca se toca
 */
export const planear = ({ global, costes }) => {
  const actual = global ? global.margin : undefined;
  return {
    global: actual === MARGEN_DE_LA_REGLA ? null : { antes: actual, despues: MARGEN_DE_LA_REGLA },
    quitarMargen: costes.filter((c) => c.data && 'margin' in c.data).map((c) => ({ id: c.id, margin: c.data.margin })),
    preciosFijos: costes.filter((c) => c.data && 'credits' in c.data).map((c) => ({ id: c.id, credits: c.data.credits })),
  };
};

const leerEstado = async (db, leer) => {
  const global = await leer(db.collection('aiSettings').doc('global'));
  const costes = await leer(db.collection('creditCosts'));
  return { global: global.exists ? global.data() : null, costes: costes.docs.map((d) => ({ id: d.id, data: d.data() || {} })) };
};

const informar = (plan) => {
  console.log(plan.global
    ? `  ~ aiSettings/global.margin: ${plan.global.antes === undefined ? '(sin definir: rige el del código)' : JSON.stringify(plan.global.antes)} → ${plan.global.despues}`
    : `  = aiSettings/global.margin ya es ${MARGEN_DE_LA_REGLA}: no se toca`);
  for (const q of plan.quitarMargen) console.log(`  − creditCosts/${q.id}.margin (${JSON.stringify(q.margin)}): se borra; manda el global`);
  if (plan.quitarMargen.length === 0) console.log('  = ningún creditCosts/{servicio} tiene margen propio');
  for (const f of plan.preciosFijos) console.log(`  ! creditCosts/${f.id}.credits = ${JSON.stringify(f.credits)}: precio fijo, NO se toca (revisar que no supere el doble del coste)`);
};

export const principal = async (argv = process.argv, env = process.env) => {
  const argumentos = argv.slice(2);
  const valor = (b) => { const i = argumentos.indexOf(b); return i >= 0 ? argumentos[i + 1] : undefined; };
  const modo = decidirModo({
    proyecto: valor('--project') || env.GCLOUD_PROJECT || 'demo-wee',
    banderas: argumentos.filter((a) => a.startsWith('--')),
    emulador: env.FIRESTORE_EMULATOR_HOST,
  });
  if (!modo.ok) {
    console.error(`✘ ${modo.motivo}`);
    return modo.codigo;
  }

  const require = createRequire(path.join(RAIZ, 'functions/package.json'));
  const admin = require('firebase-admin');
  if (!admin.apps.length) admin.initializeApp({ projectId: modo.proyecto });
  const db = admin.firestore();
  const emulador = env.FIRESTORE_EMULATOR_HOST;

  console.log(`\nMARGEN ÚNICO (regla del doble, 2026-11-28) — proyecto ${modo.proyecto}${emulador ? ` (emulador ${emulador})` : ''} — ${modo.escribir ? 'ESCRIBIENDO' : 'DRY-RUN (no escribe)'}\n`);

  if (!modo.escribir) {
    informar(planear(await leerEstado(db, (ref) => ref.get())));
    console.log(modo.esDemo ? '\nDRY-RUN: añade --ejecutar para escribir en el emulador.' : '\nDRY-RUN: nada escrito. Antes, desplegar las Functions con el código nuevo; luego --ejecutar --confirmo-autorizacion, con autorización explícita.');
    return 0;
  }

  /* Leer, decidir y escribir en UNA transacción: todo o nada, con lo que hay en el momento de escribir. */
  const plan = await db.runTransaction(async (t) => {
    const p = planear(await leerEstado(db, (ref) => t.get(ref)));
    if (p.global) t.set(db.collection('aiSettings').doc('global'), { margin: MARGEN_DE_LA_REGLA }, { merge: true });
    for (const q of p.quitarMargen) t.set(db.collection('creditCosts').doc(q.id), { margin: admin.firestore.FieldValue.delete() }, { merge: true });
    return p;
  });
  informar(plan);
  console.log(`\nescrito: aiSettings/global ${plan.global ? 'actualizado' : 'sin cambios'} · ${plan.quitarMargen.length} margen(es) por servicio borrado(s)`);
  return 0;
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exit(await principal());
}

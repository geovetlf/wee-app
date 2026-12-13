#!/usr/bin/env node
/*
 * LOS NÚMEROS DE CUENTA DE NUEVE DÍGITOS PASAN A DOCE — PREPARADO, NO EJECUTADO.
 *
 * Decisión del dueño (2026-11-28): el número de cuenta tiene doce dígitos, diez
 * de BASE y dos de POSICIÓN (…00 la cuenta y su billetera, …01 Perfil Real,
 * …02 Perfil Weë, …03–…99 Páginas). Las cuentas que nacieron antes guardan un
 * número de nueve (`accounts.accountNumber` + `accountNumbers/{nueve}`). El
 * servidor las sigue leyendo (`esNumeroDeCuentaGuardable`), pero no tienen
 * números de entidad hasta pasar a doce. Esto las pasa.
 *
 * ── Qué número recibe cada una ─────────────────────────────────────────────
 *
 * El suyo de siempre, con un 0 delante y `00` detrás: `008432175` → `000843217500`
 * (`numeroDeDoceDesdeElDeNueve`, Core). Determinista, sin sorteo: la base
 * conserva el número que ya tenía, y como el nacimiento solo sortea bases de
 * 1 000 000 000 a 9 999 999 999, una base que empieza por 0 nunca puede estar
 * tomada por una cuenta nueva. Aun así se comprueba con `create` en la misma
 * transacción: si estuviera tomado, la cuenta NO se migra y se informa.
 *
 * ── Qué escribe, por cuenta, en UNA transacción ────────────────────────────
 *
 *   accountNumbers/{doce}   create  { accountId, createdAt (el del índice viejo), migradoDesde: nueve, migradoEn }
 *   accounts/{id}           update  { accountNumber: doce, accountNumberAnterior: nueve, updatedAt }
 *   accountNumbers/{nueve}  update  { estado: 'MIGRADO', sustituidoPor: doce, migradoEn }
 *
 * El índice viejo NO se borra: un número no se reutiliza jamás, y su documento
 * es lo que lo garantiza; además es lo que hace posible la vuelta atrás. Las
 * entidades NO se tocan: su número interno se DERIVA (`numeroDeEntidad`) de la
 * cuenta y de su `entitySequence`, que es inmutable. Una cuenta cuyo Perfil Weë
 * nació en la secuencia 3 (antes del 2026-11-28 el primer alter ego iba a la 3)
 * se queda así —su Perfil Weë será el …03 y la …02 queda sin usar—; se informa.
 *
 * ── El índice huérfano ─────────────────────────────────────────────────────
 *
 * Un `accountNumbers/{n}` cuya cuenta no existe, o cuya cuenta tiene otro número.
 * No se borra NUNCA (borrarlo dejaría libre un número ya repartido) ni se migra.
 * La simulación lo lista con su motivo y la decisión es del dueño; con
 * `--marcar-huerfanos` (y las dos banderas) se le añade `estado: 'HUERFANO'`, que
 * la vuelta atrás quita.
 *
 * ── Uso (desde la raíz; el proyecto es OBLIGATORIO) ────────────────────────
 *
 *   node scripts/migrar-numeros-de-cuenta.mjs --project <p>                  → simulación: el plan completo, sin escribir
 *   node scripts/migrar-numeros-de-cuenta.mjs --project <p> --ejecutar --confirmo-autorizacion [--limite 1] [--marcar-huerfanos]
 *   node scripts/migrar-numeros-de-cuenta.mjs --project <p> --verificar      → cuántas quedan con nueve (tiene que ser 0)
 *   node scripts/migrar-numeros-de-cuenta.mjs --project <p> --revertir [--ejecutar --confirmo-autorizacion]
 *
 * IDEMPOTENTE: una cuenta que ya tiene doce no entra en el plan, y la transacción
 * vuelve a leerla antes de escribir. Cortarlo a mitad y relanzarlo no duplica nada.
 * Requiere `functions/lib` compilado. No toca Credits, perfiles, publicaciones ni
 * entidades. Escribir en producción exige la autorización explícita del dueño.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { admin } from './media-legacy.mjs';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const C = require('./lib/core/account-identity.js');

export const TAM_PAGINA = 300;

const argv = process.argv.slice(2);
const bandera = (b) => argv.includes(b);
const arg = (b) => { const i = argv.indexOf(b); return i >= 0 ? argv[i + 1] : undefined; };

/** Un identificador acortado para la pantalla: el plan lo lee una persona, y no hace falta el uid entero junto a un número. */
export const corto = (id) => (typeof id === 'string' && id.length > 8 ? `${id.slice(0, 6)}…` : String(id));

/**
 * EL PLAN, PURO. Entra lo leído (cuentas, índices y entidades, como objetos planos con su id), sale qué se haría.
 * Sin base de datos y sin reloj: es lo que prueba `cuenta-identidad` § M.
 */
export const planDeMigracion = ({ cuentas, indices, entidades }) => {
  const indicePorNumero = new Map(indices.map((i) => [i.id, i.datos]));
  const cuentaPorId = new Map(cuentas.map((c) => [c.id, c.datos]));
  const migrar = [];
  const yaEnDoce = [];
  const invalidas = [];
  const conflictos = [];
  /* Las entidades agrupadas por cuenta UNA vez: filtrarlas por cada cuenta era O(cuentas × entidades). */
  const entidadesPorCuenta = new Map();
  for (const e of entidades) {
    const dueno = e.datos?.ownerAccountId;
    if (!dueno) continue;
    if (!entidadesPorCuenta.has(dueno)) entidadesPorCuenta.set(dueno, []);
    entidadesPorCuenta.get(dueno).push(e.datos);
  }
  for (const { id, datos } of cuentas) {
    const n = datos?.accountNumber;
    if (C.esNumeroDeCuentaCanonico(n)) { yaEnDoce.push(id); continue; }
    if (!C.esNumeroDeCuentaHeredado(n)) { invalidas.push({ accountId: id, motivo: 'el número guardado no tiene ni nueve ni doce dígitos' }); continue; }
    const nuevo = C.numeroDeDoceDesdeElDeNueve(n);
    const ocupado = indicePorNumero.get(nuevo);
    if (ocupado && ocupado.accountId !== id) { conflictos.push({ accountId: id, viejo: n, nuevo, motivo: 'el número de doce ya es de otra cuenta' }); continue; }
    const suyas = [...(entidadesPorCuenta.get(id) ?? [])]
      .sort((a, b) => a.entitySequence - b.entitySequence);
    const avisos = [];
    if (!indicePorNumero.has(n)) avisos.push('la cuenta no tiene su índice de nueve: se crea el de doce igualmente');
    else if (indicePorNumero.get(n)?.accountId !== id) avisos.push('su índice de nueve apunta a otra cuenta');
    const sec = suyas.map((e) => e.entitySequence);
    if (new Set(sec).size !== sec.length) avisos.push('dos entidades con la misma secuencia');
    if (sec.some((s) => s > C.ULTIMA_SECUENCIA_DE_ENTIDAD)) avisos.push('una entidad pasa de la 99 y no tendrá número');
    if (suyas.some((e) => e.entityType === 'WEE_PROFILE') && !sec.includes(2)) avisos.push('su Perfil Weë nació en la 03 o después: la …02 queda sin usar');
    migrar.push({
      accountId: id, viejo: n, nuevo,
      creadoDelIndice: indicePorNumero.get(n)?.createdAt ?? datos.createdAt,
      entidades: suyas.map((e) => ({
        entityId: e.entityId, entityType: e.entityType, entitySequence: e.entitySequence, status: e.status,
        numero: C.numeroDeEntidad(nuevo, e.entitySequence) ?? null,
      })),
      avisos,
    });
  }
  const huerfanos = [];
  for (const { id, datos } of indices) {
    if (datos?.estado === 'MIGRADO') continue;
    const cuenta = cuentaPorId.get(datos?.accountId);
    if (!cuenta) huerfanos.push({ numero: id, accountId: datos?.accountId ?? null, motivo: 'la cuenta a la que apunta no existe' });
    else if (cuenta.accountNumber !== id && cuenta.accountNumberAnterior !== id) huerfanos.push({ numero: id, accountId: datos.accountId, motivo: 'la cuenta tiene otro número' });
  }
  return { migrar, yaEnDoce, invalidas, conflictos, huerfanos };
};

async function* paginas(db, coleccion, tam = TAM_PAGINA) {
  let ultimo = null;
  for (;;) {
    let q = db.collection(coleccion).orderBy(admin.firestore.FieldPath.documentId()).limit(tam);
    if (ultimo) q = q.startAfter(ultimo);
    const snap = await q.get();
    if (snap.empty) return;
    yield snap.docs;
    ultimo = snap.docs[snap.docs.length - 1];
    if (snap.size < tam) return;
  }
}

const leerTodo = async (db, coleccion) => {
  const out = [];
  for await (const docs of paginas(db, coleccion)) for (const d of docs) out.push({ id: d.id, datos: d.data() });
  return out;
};

export const leerEstado = async (db) => ({
  cuentas: await leerTodo(db, 'accounts'),
  indices: await leerTodo(db, 'accountNumbers'),
  entidades: await leerTodo(db, 'entities'),
});

/** Una cuenta, en una transacción que vuelve a leer todo antes de escribir. */
export const migrarUna = (db, paso, at) => db.runTransaction(async (tx) => {
  const refCuenta = db.collection('accounts').doc(paso.accountId);
  const refNuevo = db.collection('accountNumbers').doc(paso.nuevo);
  const refViejo = db.collection('accountNumbers').doc(paso.viejo);
  const [cuenta, nuevo, viejo] = await Promise.all([tx.get(refCuenta), tx.get(refNuevo), tx.get(refViejo)]);
  if (!cuenta.exists) return 'sin-cuenta';
  if (cuenta.get('accountNumber') === paso.nuevo) return 'ya-estaba';
  if (cuenta.get('accountNumber') !== paso.viejo) return 'cambio-entre-medias';
  if (nuevo.exists && nuevo.get('accountId') !== paso.accountId) return 'conflicto';
  if (!nuevo.exists) {
    tx.create(refNuevo, { accountId: paso.accountId, createdAt: paso.creadoDelIndice ?? at, migradoDesde: paso.viejo, migradoEn: at });
  }
  tx.update(refCuenta, { accountNumber: paso.nuevo, accountNumberAnterior: paso.viejo, updatedAt: at });
  if (viejo.exists && viejo.get('accountId') === paso.accountId) tx.update(refViejo, { estado: 'MIGRADO', sustituidoPor: paso.nuevo, migradoEn: at });
  return 'migrada';
});

/** La vuelta atrás de una cuenta migrada: vuelve su número de nueve y retira el índice de doce que creó la migración. */
export const revertirUna = (db, accountId, at) => db.runTransaction(async (tx) => {
  const refCuenta = db.collection('accounts').doc(accountId);
  const cuenta = await tx.get(refCuenta);
  const anterior = cuenta.get('accountNumberAnterior');
  const actual = cuenta.get('accountNumber');
  if (!cuenta.exists || !C.esNumeroDeCuentaHeredado(anterior) || C.numeroDeDoceDesdeElDeNueve(anterior) !== actual) return 'nada';
  const refNuevo = db.collection('accountNumbers').doc(actual);
  const refViejo = db.collection('accountNumbers').doc(anterior);
  const [nuevo, viejo] = await Promise.all([tx.get(refNuevo), tx.get(refViejo)]);
  tx.update(refCuenta, { accountNumber: anterior, accountNumberAnterior: admin.firestore.FieldValue.delete(), updatedAt: at });
  /* Solo el índice que creó la migración, y solo si sigue siendo suyo. */
  if (nuevo.exists && nuevo.get('accountId') === accountId && nuevo.get('migradoDesde') === anterior) tx.delete(refNuevo);
  if (viejo.exists && viejo.get('accountId') === accountId) {
    tx.update(refViejo, { estado: admin.firestore.FieldValue.delete(), sustituidoPor: admin.firestore.FieldValue.delete(), migradoEn: admin.firestore.FieldValue.delete() });
  }
  return 'revertida';
});

const imprimirPlan = (plan) => {
  console.log(`  cuentas con nueve dígitos: ${plan.migrar.length} · ya en doce: ${plan.yaEnDoce.length} · inválidas: ${plan.invalidas.length} · conflictos: ${plan.conflictos.length} · índices huérfanos: ${plan.huerfanos.length}\n`);
  for (const p of plan.migrar) {
    console.log(`  ${corto(p.accountId).padEnd(8)} ${p.viejo} → ${p.nuevo}  (${C.formatearNumeroDeCuenta(p.nuevo)})`);
    for (const e of p.entidades) console.log(`             ${String(e.entitySequence).padStart(2, '0')} ${e.entityType.padEnd(13)} ${e.status.padEnd(9)} ${e.numero ? C.formatearNumeroDeEntidad(e.numero) : 'sin número'}`);
    for (const a of p.avisos) console.log(`             ⚠ ${a}`);
  }
  for (const x of plan.invalidas) console.log(`  ✘ inválida ${corto(x.accountId)}: ${x.motivo}`);
  for (const x of plan.conflictos) console.log(`  ✘ conflicto ${corto(x.accountId)}: ${x.viejo} → ${x.nuevo}: ${x.motivo} (no se migra)`);
  for (const x of plan.huerfanos) console.log(`  ⚠ índice huérfano ${x.numero} → ${corto(x.accountId)}: ${x.motivo} (no se borra)`);
};

/* ── Línea de órdenes ─────────────────────────────────────────────────── */
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const EJECUTAR = bandera('--ejecutar') && bandera('--confirmo-autorizacion');
  if (bandera('--ejecutar') && !EJECUTAR) {
    console.error('Para escribir hacen falta LAS DOS banderas: --ejecutar --confirmo-autorizacion. Sin ellas, simulación.');
    process.exit(2);
  }
  const proyecto = arg('--project');
  if (!proyecto) { console.error('Falta --project: este script no tiene proyecto por defecto.'); process.exit(2); }
  if (process.env.FIRESTORE_EMULATOR_HOST && !proyecto.startsWith('demo-')) {
    console.error('Con un emulador en el entorno, el proyecto tiene que ser demo-*.'); process.exit(2);
  }
  const limite = arg('--limite') !== undefined ? Math.max(0, Math.floor(Number(arg('--limite')))) : Infinity;
  admin.initializeApp({ projectId: proyecto });
  const db = admin.firestore();
  const at = Date.now();
  console.log(`\nNÚMEROS DE CUENTA 9 → 12 — proyecto ${proyecto} — ${EJECUTAR ? '⚠ ESCRIBIENDO' : 'SIMULACIÓN (no escribe)'}\n`);
  const estado = await leerEstado(db);

  if (bandera('--verificar')) {
    const plan = planDeMigracion(estado);
    console.log(`  quedan con nueve dígitos: ${plan.migrar.length} · conflictos: ${plan.conflictos.length} · huérfanos: ${plan.huerfanos.length}`);
    process.exit(plan.migrar.length === 0 && plan.conflictos.length === 0 ? 0 : 1);
  }

  if (bandera('--revertir')) {
    const migradas = estado.cuentas.filter((c) => C.esNumeroDeCuentaHeredado(c.datos?.accountNumberAnterior));
    console.log(`  cuentas migradas que volverían a nueve: ${migradas.length}`);
    let hechas = 0;
    if (EJECUTAR) for (const c of migradas) if ((await revertirUna(db, c.id, at)) === 'revertida') hechas++;
    if (EJECUTAR && bandera('--marcar-huerfanos')) {
      for (const i of estado.indices.filter((x) => x.datos?.estado === 'HUERFANO')) {
        await db.collection('accountNumbers').doc(i.id).update({ estado: admin.firestore.FieldValue.delete(), revisadoEn: admin.firestore.FieldValue.delete() });
      }
    }
    console.log(`  revertidas: ${EJECUTAR ? hechas : '— (simulación)'}`);
    process.exit(0);
  }

  const plan = planDeMigracion(estado);
  imprimirPlan(plan);
  if (!EJECUTAR) { console.log('\n  Simulación: nada escrito. Escribir exige --ejecutar --confirmo-autorizacion y la autorización del dueño.'); process.exit(0); }

  const resultado = {};
  for (const paso of plan.migrar.slice(0, limite)) {
    const r = await migrarUna(db, paso, at);
    resultado[r] = (resultado[r] ?? 0) + 1;
  }
  if (bandera('--marcar-huerfanos')) {
    for (const h of plan.huerfanos) await db.collection('accountNumbers').doc(h.numero).update({ estado: 'HUERFANO', revisadoEn: at });
    resultado.huerfanosMarcados = plan.huerfanos.length;
  }
  for (const [k, v] of Object.entries(resultado)) console.log(`  ${k.padEnd(22)} ${v}`);
  const despues = planDeMigracion(await leerEstado(db));
  console.log(`\n  verificación: quedan ${despues.migrar.length} con nueve dígitos`);
  process.exit(resultado.conflicto || resultado['cambio-entre-medias'] ? 1 : 0);
}

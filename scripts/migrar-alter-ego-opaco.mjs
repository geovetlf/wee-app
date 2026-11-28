/*
 * MIGRACIÓN PRIV-07A — PREPARADA, NO EJECUTADA (decisión del dueño, 2026-11-27).
 *
 * La cara heredada `hidi_<cuenta>` deja de existir: se convierte en un alter ego opaco `users/ent_…` con el id de su
 * propia entidad, y cada documento y objeto de Storage que la nombraba pasa a nombrar el id opaco. Después, nada de lo
 * que lee un tercero contiene el uid de la cuenta junto a esa cara. Plan, orden de despliegue y vuelta atrás:
 * docs/PRIV-07A-MIGRACION.md. Lo que decide qué hacer con cada documento es PURO y está probado:
 * scripts/alter-ego-opaco-plan.mjs (functions/test/privacidad-priv07a.test.mjs).
 *
 * Uso (desde la raíz; credenciales de gcloud o GOOGLE_APPLICATION_CREDENTIALS):
 *   node scripts/migrar-alter-ego-opaco.mjs --project <id> --cuenta <uid>      → SIMULACIÓN de una cuenta (no escribe)
 *   node scripts/migrar-alter-ego-opaco.mjs --project <id> --todas            → SIMULACIÓN de todas
 *   … --ejecutar --confirmo-autorizacion [--confirmo-produccion]              → escribe (SOLO con autorización expresa;
 *                                                                               la tercera bandera, fuera de demo-*)
 *   … --revertir --cuenta <uid> --confirmo-autorizacion [--confirmo-produccion] → vuelve atrás desde el diario
 *   … --retirar-antiguos --cuenta <uid> --confirmo-autorizacion [...]          → borra los objetos viejos de Storage
 *                                                                               (solo migrada, verificada y ≥14 días)
 *
 * No hay proyecto por defecto: hay que decirlo. Por pantalla salen RECUENTOS, nunca ids, uids ni valores.
 *
 * Qué hace, por cuenta:
 *   1. comprueba la cara: `users` con uid == hidi_<cuenta>, tipo Weë y `linkedAccountId` == cuenta;
 *   2. su entidad (`entities`, WEE_PROFILE de la cuenta con profileRef.uid == cara); si falta, al ejecutar la asegura
 *      con `asegurarCaraWeeEnWee` (functions/lib, idempotente). E = su entityId;
 *   3. lee las colecciones de `COLECCIONES` y los grupos de `GRUPOS` y decide con `nuevoDestino`;
 *   4. lista los objetos de las carpetas de la cara en Storage;
 *   5. (ejecutar) diario `identityMigrations/{cuenta}` + RESPALDO de cada documento original; copia los objetos
 *      (conservan su token de descarga: la URL reescrita sigue valiendo); aplica los cambios por lotes; añade E a
 *      `accounts/{cuenta}.identidadesWee`; y VERIFICA con `rastros` releyendo todo. Si la verificación falla: exit 1 y
 *      el diario queda en `verificacion-fallida` (la vuelta atrás sigue disponible).
 *   Los objetos viejos de Storage NO se borran aquí: es `--retirar-antiguos`, días después.
 */
import { createRequire } from 'node:module';
import {
  caraHeredadaDe, COLECCIONES, GRUPOS, nuevoDestino, rutaDeStorageNueva, CARPETAS_DE_LA_CARA, rastros, ES_DE_LA_CARA,
  FORMA_DE_ENTIDAD, reubicacionDeCaraOpaca,
} from './alter-ego-opaco-plan.mjs';

const require = createRequire(new URL('../functions/package.json', import.meta.url));

const arg = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const bandera = (n) => process.argv.includes(n);

const PROYECTO = arg('--project');
const CUENTA = arg('--cuenta');
const TODAS = bandera('--todas');
const MODO = bandera('--revertir') ? 'revertir' : bandera('--retirar-antiguos') ? 'retirar' : 'migrar';
const AUTORIZADO = bandera('--confirmo-autorizacion');
const ESCRIBE = MODO === 'migrar' ? bandera('--ejecutar') && AUTORIZADO : AUTORIZADO;
const DIAS_ANTES_DE_RETIRAR = 14;
const DIARIO = 'identityMigrations';

const salir = (msg, codigo = 2) => { console.error(msg); process.exit(codigo); };
if (!PROYECTO) salir('Falta --project. No hay proyecto por defecto.');
if (!CUENTA && !TODAS) salir('Di --cuenta <uid> o --todas.');
if (MODO !== 'migrar' && !CUENTA) salir('--revertir y --retirar-antiguos van de una en una: --cuenta <uid>.');
if (bandera('--ejecutar') && !AUTORIZADO) salir('Para escribir hacen falta --ejecutar y --confirmo-autorizacion. Sin ellas, simulación.');
if (ESCRIBE && !PROYECTO.startsWith('demo-') && !bandera('--confirmo-produccion')) {
  salir(`«${PROYECTO}» no es un proyecto de emulador: escribir ahí pide además --confirmo-produccion (y la autorización del dueño).`);
}

const admin = require('firebase-admin');
admin.initializeApp({ projectId: PROYECTO, storageBucket: arg('--bucket') || `${PROYECTO}.firebasestorage.app` });
const db = admin.firestore();
const bucket = admin.storage().bucket();
const { FieldValue } = admin.firestore;

console.log(`\nPRIV-07A · cara heredada → alter ego opaco · proyecto ${PROYECTO} · modo ${MODO} · ${ESCRIBE ? '⚠ ESCRIBE' : 'SIMULACIÓN (no escribe)'}\n`);

/* ── Lecturas ─────────────────────────────────────────────────────────────── */

/** Todo lo que se mira, como [ruta de colección, id, datos]. Producción es pequeña: se lee entero. */
const leerTodo = async () => {
  const fuera = [];
  for (const c of COLECCIONES) {
    const snap = await db.collection(c).get();
    for (const d of snap.docs) fuera.push([c, d.id, d.data()]);
  }
  for (const g of GRUPOS) {
    const snap = await db.collectionGroup(g).get();
    for (const d of snap.docs) fuera.push([d.ref.parent.path, d.id, d.data()]);
  }
  return fuera;
};

const cuentasConCaraHeredada = async () => {
  const snap = await db.collection('users').where('profileType', '==', 'hidi').get();
  return snap.docs.map((d) => d.data())
    .filter((p) => typeof p.uid === 'string' && typeof p.linkedAccountId === 'string' && p.uid === `hidi_${p.linkedAccountId}`)
    .map((p) => p.linkedAccountId);
};

const entidadDeLaCara = async (cuenta, H) => {
  const snap = await db.collection('entities').where('ownerAccountId', '==', cuenta).get();
  const e = snap.docs.map((d) => d.data()).find((x) => x.entityType === 'WEE_PROFILE' && x.profileRef?.uid === H);
  return e && FORMA_DE_ENTIDAD.test(String(e.entityId)) ? e : null;
};

const objetosDeLaCara = async (H) => {
  const fuera = [];
  for (const prefix of CARPETAS_DE_LA_CARA(H)) {
    const [files] = await bucket.getFiles({ prefix });
    fuera.push(...files.map((f) => f.name));
  }
  return fuera;
};

/* ── Migrar una cuenta ────────────────────────────────────────────────────── */

const LOTE = 400;
const enLotes = async (ops) => {
  for (let i = 0; i < ops.length; i += LOTE) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + LOTE)) op(batch);
    await batch.commit();
  }
};

/** Un H que no aparece nunca: para verificar una cuenta que no tenía cara heredada. */
const SIN_HEREDADA = '\u0000sin-cara-heredada';

const planDeLaCuenta = async (cuenta, todo) => {
  const H = caraHeredadaDe(cuenta);
  const cambios = [];
  let objetos = [];
  let E = null;
  let motivo = null;

  /* 1 · La cara heredada, si la hay: pasa a ser un alter ego opaco con el id de su entidad. */
  const perfil = todo.find(([c, , d]) => c === 'users' && d?.uid === H)?.[2];
  if (!perfil) motivo = 'sin cara heredada';
  else if (perfil.profileType !== 'hidi' || perfil.linkedAccountId !== cuenta) motivo = 'la cara heredada no declara esta cuenta (no se toca)';
  else {
    let entidad = await entidadDeLaCara(cuenta, H);
    if (!entidad && ESCRIBE) {
      const { asegurarCaraWeeEnWee } = require('./lib/identity/cuentas.js');
      await asegurarCaraWeeEnWee(db, cuenta, H, Date.now());
      entidad = await entidadDeLaCara(cuenta, H);
    }
    if (!entidad) motivo = 'cara heredada sin entidad (se asegura al ejecutar con asegurarCaraWeeEnWee)';
    else {
      E = entidad.entityId;
      const existentes = new Set(todo.map(([c, id]) => `${c}/${id}`));
      const ctx = { H, E, cuenta, existe: (r) => existentes.has(r) };
      for (const [c, id, d] of todo) {
        const dec = nuevoDestino(c, id, d, ctx);
        if (dec.accion !== 'nada') cambios.push({ origen: `${c}/${id}`, original: d, ...dec });
      }
      objetos = (await objetosDeLaCara(H)).map((ruta) => ({ ruta, nueva: rutaDeStorageNueva(ruta, H, E) })).filter((o) => o.nueva);
    }
  }

  /* 2 · Los alter egos que ya son opacos: lo que firmaron con medios de la carpeta de la cuenta se reubica. */
  const cuentaDoc = todo.find(([c, id]) => c === 'accounts' && id === cuenta)?.[2];
  const opacos = (Array.isArray(cuentaDoc?.identidadesWee) ? cuentaDoc.identidadesWee : []).filter((x) => FORMA_DE_ENTIDAD.test(String(x)) && x !== E);
  const tocados = new Set(cambios.map((c) => c.origen));
  for (const cara of opacos) {
    for (const [c, id, d] of todo) {
      if (tocados.has(`${c}/${id}`)) continue;
      const dec = reubicacionDeCaraOpaca(c, id, d, cuenta, cara);
      if (dec.accion !== 'nada') { cambios.push({ origen: `${c}/${id}`, original: d, ...dec }); tocados.add(`${c}/${id}`); }
    }
  }

  /* 3 · Los objetos que hay que copiar: los de la carpeta de H y los de la cuenta que la cara firmaba (sin repetir). */
  const vistos = new Set(objetos.map((o) => o.nueva));
  for (const c of cambios) for (const k of c.copias ?? []) {
    if (!vistos.has(k.a)) { vistos.add(k.a); objetos.push({ ruta: k.de, nueva: k.a }); }
  }
  if (!E && !cambios.length) return { motivo: motivo ?? 'nada que hacer' };
  return { H: E ? H : null, E, caras: [...(E ? [E] : []), ...opacos], cambios, objetos, motivo };
};

const resumen = (plan) => {
  const n = {};
  for (const c of plan.cambios) n[c.accion] = (n[c.accion] || 0) + 1;
  return `${plan.cambios.length} documentos (${Object.entries(n).map(([k, v]) => `${k}: ${v}`).join(', ') || '—'}) · ${plan.objetos.length} objetos de Storage · ${plan.caras.length} cara(s) Weë${plan.motivo ? ` · ${plan.motivo}` : ''}`;
};

const verificar = async (cuenta, H, caras) => {
  const todo = await leerTodo();
  let problemas = 0;
  for (const [c, id, d] of todo) {
    const deLaCara = caras.some((E) => ES_DE_LA_CARA(c, d, E));
    if (rastros(`${c}/${id}`, d, H ?? SIN_HEREDADA, cuenta, deLaCara).length) problemas++;
  }
  const quedan = H ? (await objetosDeLaCara(H)).length : 0; // los viejos siguen hasta `--retirar-antiguos`: solo se cuentan
  return { problemas, objetosViejos: quedan };
};

const migrar = async (cuenta, todo) => {
  const plan = await planDeLaCuenta(cuenta, todo);
  if (!plan.cambios) { console.log(`· una cuenta: ${plan.motivo}`); return { omitida: true }; }
  console.log(`· una cuenta: ${resumen(plan)}`);
  if (!ESCRIBE) return { simulada: true };

  const { H, E, caras, cambios, objetos } = plan;
  const diario = db.collection(DIARIO).doc(cuenta);
  const previo = await diario.get();
  if (previo.exists && ['migrada', 'en-curso'].includes(previo.data().estado)) {
    console.log(`  ya ${previo.data().estado}: no se repite (si quedó en curso, revertir primero)`);
    return { omitida: true };
  }
  /* 1 · diario y respaldo: cada documento ORIGINAL tal cual, para volver atrás. */
  await diario.set({ H, E, caras, estado: 'en-curso', inicio: FieldValue.serverTimestamp(), documentos: cambios.length, objetos: objetos.length });
  await enLotes(cambios.map((c, i) => (b) => b.set(diario.collection('respaldo').doc(String(i).padStart(6, '0')),
    { ruta: c.origen, datos: c.original ?? null, destino: c.destino ?? null, accion: c.accion })));
  /* 2 · Storage: copiar (la copia conserva los metadatos, también el token de la URL de descarga). */
  for (const o of objetos) await bucket.file(o.ruta).copy(bucket.file(o.nueva));
  /* 3 · Firestore. */
  const ops = [];
  for (const c of cambios) {
    const origen = db.doc(c.origen);
    if (c.accion === 'borrar') ops.push((b) => b.delete(origen));
    else if (c.accion === 'actualizar') ops.push((b) => b.set(db.doc(c.destino), c.datos));
    else if (c.accion === 'mover' || c.accion === 'fusionar-voto') ops.push((b) => { b.set(db.doc(c.destino), c.datos); b.delete(origen); });
    else if (c.accion === 'descartar-voto') {
      ops.push((b) => b.delete(origen));
      if (c.ajuste) ops.push((b) => b.update(db.doc(c.ajuste.ruta), { [c.ajuste.campo]: FieldValue.increment(c.ajuste.delta) }));
    }
  }
  await enLotes(ops);
  const cuentaDoc = db.collection('accounts').doc(cuenta);
  if (E && (await cuentaDoc.get()).exists) await cuentaDoc.update({ identidadesWee: FieldValue.arrayUnion(E) });
  /* 4 · verificar. */
  const v = await verificar(cuenta, H, caras);
  const ok = v.problemas === 0;
  await diario.update({ estado: ok ? 'migrada' : 'verificacion-fallida', fin: FieldValue.serverTimestamp(), problemas: v.problemas });
  console.log(`  VERIFICACIÓN: ${v.problemas} documentos con rastro · ${v.objetosViejos} objetos viejos (se retiran después) → ${ok ? 'OK' : 'FAILED'}`);
  return { ok };
};

/* ── Volver atrás ─────────────────────────────────────────────────────────── */

const revertir = async (cuenta) => {
  const diario = db.collection(DIARIO).doc(cuenta);
  const d = await diario.get();
  if (!d.exists) salir('No hay diario de esa cuenta: nada que revertir.', 1);
  const { E, estado } = d.data();
  if (estado === 'revertida') { console.log('Ya revertida.'); return; }
  if (estado === 'antiguos-retirados') salir('Los objetos viejos ya se retiraron: la vuelta atrás de Storage no es posible (ver el plan).', 1);
  const respaldo = (await diario.collection('respaldo').get()).docs.map((x) => x.data());
  console.log(`Revertir: ${respaldo.length} documentos`);
  if (!ESCRIBE) return;
  /* Primero se borran los destinos nuevos que no eran un original; luego se restaura cada original. */
  const originales = new Set(respaldo.map((r) => r.ruta));
  const ops = [];
  for (const r of respaldo) if (r.destino && r.destino !== r.ruta && !originales.has(r.destino)) ops.push((b) => b.delete(db.doc(r.destino)));
  await enLotes(ops);
  await enLotes(respaldo.filter((r) => r.datos).map((r) => (b) => b.set(db.doc(r.ruta), r.datos)));
  /* Un voto descartado había descontado su contador: se devuelve. */
  const ajustes = respaldo.filter((r) => r.accion === 'descartar-voto' && r.datos);
  const { CONTADOR_DE_VOTO } = await import('./alter-ego-opaco-plan.mjs');
  await enLotes(ajustes.map((r) => (b) => {
    const campo = CONTADOR_DE_VOTO[r.datos.type];
    const padre = r.ruta.startsWith('commentVotes/') ? `comments/${r.datos.commentId}` : `posts/${r.datos.postId}`;
    if (campo) b.update(db.doc(padre), { [campo]: FieldValue.increment(1) });
  }));
  const cuentaDoc = db.collection('accounts').doc(cuenta);
  if (E && (await cuentaDoc.get()).exists) await cuentaDoc.update({ identidadesWee: FieldValue.arrayRemove(E) });
  /* Las copias nuevas de Storage se quedan (inofensivas, sin referencias); los objetos viejos no se habían tocado. */
  await diario.update({ estado: 'revertida', revertidaEn: FieldValue.serverTimestamp() });
  console.log('Revertida.');
};

/* ── Retirar los objetos viejos ───────────────────────────────────────────── */

const retirar = async (cuenta) => {
  const diario = db.collection(DIARIO).doc(cuenta);
  const d = await diario.get();
  if (!d.exists || d.data().estado !== 'migrada') salir('Solo se retira lo de una cuenta migrada y verificada.', 1);
  const fin = d.data().fin?.toMillis?.() ?? 0;
  if (Date.now() - fin < DIAS_ANTES_DE_RETIRAR * 86400000) salir(`Aún no: se esperan ${DIAS_ANTES_DE_RETIRAR} días desde la migración.`, 1);
  const { H, E, caras } = d.data();
  const v = await verificar(cuenta, H, caras);
  if (v.problemas) salir('La verificación ya no da limpio: no se retira nada.', 1);
  if (!H) salir("Esa cuenta no tenía cara heredada: no hay objetos viejos que retirar.", 0);
  const viejos = await objetosDeLaCara(H);
  console.log(`Retirar ${viejos.length} objetos viejos`);
  if (!ESCRIBE) return;
  for (const ruta of viejos) await bucket.file(ruta).delete({ ignoreNotFound: true });
  await diario.update({ estado: 'antiguos-retirados', retiradosEn: FieldValue.serverTimestamp() });
};

/* ── Principal ────────────────────────────────────────────────────────────── */

if (MODO === 'revertir') await revertir(CUENTA);
else if (MODO === 'retirar') await retirar(CUENTA);
else {
  /* Todas = las que tienen cara heredada y las que tienen alter egos opacos (sus medios pueden estar en la carpeta de la cuenta). */
  const conOpacos = async () => (await db.collection('accounts').get()).docs
    .filter((d) => Array.isArray(d.data().identidadesWee) && d.data().identidadesWee.length).map((d) => d.id);
  const cuentas = TODAS ? [...new Set([...(await cuentasConCaraHeredada()), ...(await conOpacos())])] : [CUENTA];
  console.log(`${cuentas.length} cuenta(s) que mirar\n`);
  let fallos = 0;
  for (const cuenta of cuentas) {
    const todo = await leerTodo(); // se relee por cuenta: la anterior pudo cambiar documentos compartidos
    const r = await migrar(cuenta, todo);
    if (r.ok === false) fallos++;
  }
  /* Comprobación final de lo que quede con la forma heredada en `users`, sin decir de quién. */
  const quedan = (await cuentasConCaraHeredada()).length;
  console.log(`\nQuedan ${quedan} caras heredadas en users.${ESCRIBE ? '' : ' (simulación: no se ha escrito nada)'}`);
  if (fallos) process.exitCode = 1;
}

/**
 * PRE-F1-D · LA RUTA ASÍNCRONA DE VÍDEO, DE LA PUERTA AL DINERO.
 *
 * `generateVideo` deja de esperar dentro de la llamada: ModelArk acepta la
 * tarea, la llamada contesta ACCEPTED en segundos y el trabajo del Core se
 * queda con la referencia del proveedor. Desde ahí, solo lo que ModelArk
 * conteste decide el dinero, y lo decide el barrido que ya estaba desplegado:
 *
 *     generateVideo → reserva → conductor → Seedance acepta (taskId)
 *       → trabajo `waiting` con su referencia → ACCEPTED
 *       → barrido: reconciliador → resolutor de Seedance → atención
 *         → materialización → motor de trabajos → liquidación
 *         → completeCredits · refundCredits
 *
 * Aquí se recorre ENTERO con las piezas de verdad —la puerta, el conductor, el
 * Job Engine, el almacén de trabajos, el reconciliador, el barrendero y el
 * Credit Engine—, sobre un Firestore en memoria. Lo único de mentira es lo que
 * está al otro lado de la red: el adaptador de Seedance (que acepta o rechaza),
 * lo que ModelArk contesta cuando se le pregunta, y el almacén al que se trae
 * el vídeo. Ninguna prueba sale a la red, y menos a un proveedor.
 *
 * Lo que se autorizó el 2026-09-27, y se mira una por una:
 *   · la aceptación asíncrona encendida, con el trabajo viviendo lo que
 *     `plazos.ts` le da a un vídeo (2 h 15 min), nunca 120 s;
 *   · UN intento para el vídeo de esta puerta: un fallo de ModelArk es final y
 *     se devuelve exacto, sin un segundo POST;
 *   · legacy intacta; la rama colgada no toca la reserva de un trabajo del Core;
 *   · el estado ACCEPTED se pinta con claves que ya existen.
 *
 * Usa el compilado: `npm run build` antes de `npm test`.
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crearCargador } from './filmmaker-cliente.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(here, '../../');
const require = createRequire(import.meta.url);
/* Cuenta Weë válida (identity/sesion.ts): esta suite prueba otra cosa con cuentas enroladas; la condición tiene su suite, edad-minima.test.mjs. */
require('../lib/identity/sesion.js').enrolamiento.leer = async () => true;
const lib = (p) => require(path.resolve(RAIZ, 'functions/lib', p));
const leer = (p) => fs.readFileSync(path.resolve(RAIZ, p), 'utf8');
const sinComentarios = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
const git = (args) => execSync(`git ${args}`, { cwd: RAIZ, encoding: 'utf8' });
/** El commit sobre el que se activó la ruta: lo que NO debía moverse se compara con él. */
const ANTES = '8e91daa';

let failures = 0; let n = 0;
const check = (name, cond, extra = '') => {
  n++; console.log((cond ? '✔ ' : '✘ ') + `${n}) ${name}` + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};
const intento = async (fn) => { try { return { ok: true, valor: await fn() }; } catch (error) { return { ok: false, error }; } };

/* ═══ El reloj: la puerta, el conductor y el Credit Engine leen `Date.now`, y aquí se adelanta ═══ */
const relojReal = Date.now.bind(Date);
let adelanto = 0;
Date.now = () => relojReal() + adelanto;
const MINUTO = 60_000;

/* ═══ Firestore en memoria, con lo que piden el almacén de trabajos, el libro y el Credit Engine ═══ */
const fa = require('firebase-admin/firestore');
const esTipo = (v, nombre) => !!v && typeof v === 'object' && v.constructor?.name === nombre;
const esPlano = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const copia = (v) => (Array.isArray(v) ? v.map(copia) : esPlano(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copia(x)])) : v);
const resolver = (valor, previo, profundo) => {
  if (esTipo(valor, 'NumericIncrementTransform')) return (typeof previo === 'number' ? previo : 0) + valor.operand;
  if (esTipo(valor, 'ServerTimestampTransform')) return fa.Timestamp.now();
  if (esTipo(valor, 'DeleteTransform')) return undefined;
  if (Array.isArray(valor)) return valor.map((x) => resolver(x, undefined, true));
  if (profundo && esPlano(valor)) {
    const out = esPlano(previo) ? { ...previo } : {};
    for (const [k, v] of Object.entries(valor)) out[k] = resolver(v, out[k], true);
    return out;
  }
  return copia(valor);
};
const leerCampo = (d, f) => f.split('.').reduce((o, k) => (o == null ? undefined : o[k]), d);
const yaExiste = (p) => Object.assign(new Error(`ALREADY_EXISTS: ${p}`), { code: 6 });

class Base {
  constructor() { this.docs = new Map(); this.cola = Promise.resolve(); this.auto = 0; }
  collection(p) { return new Consulta(this, p); }
  doc(p) { return new Ref(this, p); }
  /* Transacciones en fila, como las serializa Firestore: lo que una escribe lo lee la siguiente. */
  runTransaction(fn) {
    const correr = async () => { const tx = new Tx(this); const r = await fn(tx); tx.confirmar(); return r; };
    const p = this.cola.then(correr, correr);
    this.cola = p.catch(() => {});
    return p;
  }
  batch() {
    const escrituras = [];
    const b = {
      set: (ref, data, opts) => { escrituras.push({ tipo: 'set', ref, data, merge: !!opts?.merge }); return b; },
      update: (ref, data) => { escrituras.push({ tipo: 'update', ref, data }); return b; },
      delete: (ref) => { escrituras.push({ tipo: 'delete', ref }); return b; },
      commit: async () => { for (const w of escrituras) escribir(this, w); },
    };
    return b;
  }
  leer(p) { return this.docs.has(p) ? copia(this.docs.get(p)) : undefined; }
  de(c) { return [...this.docs.entries()].filter(([p]) => p.startsWith(`${c}/`) && !p.slice(c.length + 1).includes('/')).map(([p, d]) => ({ id: p.slice(c.length + 1), ...d })); }
}
const escribir = (base, w) => {
  const previo = base.docs.get(w.ref.path);
  if (w.tipo === 'delete') { base.docs.delete(w.ref.path); return; }
  if (w.tipo === 'create') { if (previo) throw yaExiste(w.ref.path); base.docs.set(w.ref.path, resolver(w.data, undefined, true)); return; }
  if (w.tipo === 'set') { base.docs.set(w.ref.path, resolver(w.data, w.merge ? (previo || {}) : undefined, true)); return; }
  if (!previo) throw new Error(`update sobre un documento que no existe: ${w.ref.path}`);
  const out = { ...previo };
  for (const [k, v] of Object.entries(w.data)) {
    const r = resolver(v, out[k], false);
    if (r === undefined) delete out[k]; else out[k] = r;
  }
  base.docs.set(w.ref.path, out);
};
const foto = (ref, d) => ({ exists: d !== undefined, id: ref.id, ref, data: () => d, get: (f) => (d === undefined ? undefined : leerCampo(d, f)) });
class Ref {
  constructor(base, p) { this.base = base; this.path = p; this.id = p.split('/').pop(); }
  collection(c) { return new Consulta(this.base, `${this.path}/${c}`); }
  async get() { return foto(this, this.base.leer(this.path)); }
  async create(data) { escribir(this.base, { tipo: 'create', ref: this, data }); }
  async set(data, opts) { escribir(this.base, { tipo: 'set', ref: this, data, merge: !!opts?.merge }); }
  async update(data) { escribir(this.base, { tipo: 'update', ref: this, data }); }
  async delete() { this.base.docs.delete(this.path); }
}
class Consulta {
  constructor(base, p, filtros = [], tope = null, porId = false, despues = null) { Object.assign(this, { base, path: p, filtros, tope, porId, despues }); }
  doc(id) { return new Ref(this.base, `${this.path}/${id ?? `auto_${++this.base.auto}`}`); }
  otra(cambios) { return Object.assign(new Consulta(this.base, this.path, this.filtros, this.tope, this.porId, this.despues), cambios); }
  where(campo, op, valor) {
    if (op !== '==' && op !== 'array-contains') throw new Error(`esta base de prueba solo sabe «==» y «array-contains»: ${op}`);
    return this.otra({ filtros: [...this.filtros, [campo, op, valor]] });
  }
  /* El único orden que usan el almacén de trabajos y el barrendero: por el identificador del documento. */
  orderBy() { return this.otra({ porId: true }); }
  startAfter(cursor) { return this.otra({ despues: cursor }); }
  limit(tope) { return this.otra({ tope }); }
  count() { return { get: async () => { const s = await this.get(); return { data: () => ({ count: s.size }) }; } }; }
  async get() {
    let filas = [...this.base.docs.entries()].filter(([p]) => p.startsWith(`${this.path}/`) && !p.slice(this.path.length + 1).includes('/'));
    filas = filas.filter(([, d]) => this.filtros.every(([f, op, v]) => (op === '==' ? leerCampo(d, f) === v : Array.isArray(leerCampo(d, f)) && leerCampo(d, f).includes(v))));
    if (this.porId) filas.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    if (this.despues !== null) filas = filas.filter(([p]) => p.split('/').pop() > this.despues);
    if (this.tope) filas = filas.slice(0, this.tope);
    const docs = filas.map(([p, d]) => foto(new Ref(this.base, p), copia(d)));
    return { docs, empty: !docs.length, size: docs.length, forEach: (fn) => docs.forEach(fn) };
  }
}
class Tx {
  constructor(base) { this.base = base; this.escrituras = []; }
  get(objetivo) { return objetivo.get(); }
  create(ref, data) { this.escrituras.push({ tipo: 'create', ref, data }); return this; }
  set(ref, data, opts) { this.escrituras.push({ tipo: 'set', ref, data, merge: !!opts?.merge }); return this; }
  update(ref, data) { this.escrituras.push({ tipo: 'update', ref, data }); return this; }
  delete(ref) { this.escrituras.push({ tipo: 'delete', ref }); return this; }
  confirmar() { for (const w of this.escrituras) escribir(this.base, w); }
}

const base = new Base();
fa.getFirestore = () => base;

/* ═══ Las piezas de verdad ═══════════════════════════════════════════════ */
const video = lib('creator/video.js');
const rt = lib('runtime/index.js');
const core = lib('core/index.js');
const { olvidarLaPuerta } = lib('runtime/configuracion.js');
const { creditEngine } = lib('credits/creditEngine.js');
const { ProviderError } = lib('engine/http.js');
const { leerAvisoDeSeedance } = lib('engine/providers/seedance.js');
const { normalizeVideoRequest } = lib('engine/video.js');
const { loadConfig } = lib('engine/config.js');
const { DEFAULT_ROUTING, ADAPTERS } = lib('engine/registry.js');

/* ═══ Lo que está al otro lado de la red, de mentira ═════════════════════ */

/* El adaptador de Seedance: acepta y suelta, o rechaza el POST. Nada sale de aquí. */
const seedance = ADAPTERS.seedance;
const llamadas = [];
let modelArk = null;
seedance.isConfigured = () => true;
seedance.run = async (req) => {
  llamadas.push({ capability: req.capability, acceptAsync: req.acceptAsync, input: req.input });
  return modelArk(req);
};
let serieDeTareas = 0;
const aceptar = () => async (req) => {
  const taskId = `cgt-prueba-${String(++serieDeTareas).padStart(4, '0')}`;
  return { accepted: { operationId: taskId }, costUSD: 0.21, latencyMs: 4, model: req.model?.id, meta: { providerTaskId: taskId, requestedDurationSec: 5 } };
};
const rechazar = () => async () => { throw new ProviderError('seedance respondió 400: parámetro inválido', 'seedance', 400, false); };

/* Lo que ModelArk contesta cuando se le PREGUNTA por una tarea. Sin entrada: no contesta. */
const enModelArk = new Map();
const cuerpo = (taskId, status, extra = {}) => ({ id: taskId, status, updated_at: Math.floor(Date.now() / 1000), ...extra });
const resolutor = {
  preguntas: [],
  async consultar(ref) {
    this.preguntas.push(ref.operationId);
    const e = enModelArk.get(ref.operationId);
    if (!e || e === 'no_contesta') return { conocido: false, motivo: 'no_contesta' };
    return { conocido: true, aviso: leerAvisoDeSeedance(e) };
  },
};
/* El almacén al que se trae el vídeo. Cuando dice que sí, deja la ficha como la dejaría el de verdad. */
let traer = 'ok';
const traidos = [];
const materializador = {
  async guardar(p) {
    traidos.push(p);
    if (traer !== 'ok') return { ok: false, motivo: traer };
    if (!base.docs.has(`assets/${p.assetId}`)) {
      base.docs.set(`assets/${p.assetId}`, {
        assetId: p.assetId, ownerAccountId: p.userId, kind: p.kind, status: 'ready',
        delivery: { url: `https://almacen.invalid/users/${p.userId}/ai-generations/${p.assetId}.mp4?token=t`, kind: 'bearer_token' },
      });
    }
    return { ok: true, assetId: p.assetId, yaEstaba: false };
  },
};
/* UNA pasada del barrido desplegado: preguntar y después liquidar, compuesta como en producción salvo lo de la red. */
const pasada = () => rt.mantenimientoDeWee({
  reconciliacion: () => rt.reconciliacionDeWee({ db: base, resolutores: { seedance: resolutor }, materializar: materializador, quietoDesdeMs: 0 })(),
  liquidacion: () => rt.barridoDeLiquidacionDeWee({ db: base })(),
})();

/* ═══ Las cuentas, la puerta abierta para ellas, y cómo se pide ═══════════ */
const CUENTAS = ['pruebaB0001', 'pruebaJ0001', 'pruebaR0001', 'pruebaG0001', 'pruebaF0001', 'pruebaD0001', 'pruebaC0001', 'pruebaE0001', 'pruebaI0001', 'pruebaA0001', 'pruebaBrain0001', 'pruebaX0001', 'pruebaS0001', 'pruebaT0001'];
const SALDO = 5000;
for (const uid of CUENTAS) {
  base.docs.set(`users/doc_${uid}`, { uid, displayName: uid, profileType: 'real', country: 'ES' }); // Fase 1: Perfil Real con país permitido (Seedance es territorial)
  await creditEngine.ensureAccount(uid);
  base.docs.get(`users/doc_${uid}`).creditsBalance = SALDO;
  base.docs.get(`creditAccounts/${uid}`).creditsBalance = SALDO; /* F-06: el saldo vive en creditAccounts; el perfil es su espejo */
}
/* El vídeo encendido (Línea B · X2): esta suite prueba el camino cuando SÍ se puede generar. */
base.docs.set('aiSettings/global', { videoHabilitado: true });
base.docs.set('aiSettings/runtime', { habilitado: true, porCapacidad: { 'video.generate': { cuentas: CUENTAS, experiencias: ['studio'] } } });
olvidarLaPuerta();

const PETICION = { prompt: 'Un faro al amanecer, olas suaves', durationSec: 5, aspectRatio: '16:9' };
const pedir = (uid, requestId, extra = {}) => intento(() => video.generateVideo.run({ auth: { token: { firebase: { sign_in_provider: 'password' } }, uid }, data: { ...PETICION, requestId, ...extra } }));
/* F-06: el saldo, y solo si sus dos sitios coinciden (privado y espejo); si no, NaN y la aserción falla. */
const saldo = (uid) => { const a = base.docs.get(`users/doc_${uid}`)?.creditsBalance; const b = base.docs.get(`creditAccounts/${uid}`)?.creditsBalance; return a === b ? a : NaN; };
const uso = (requestId) => base.leer(`creditTransactions/usage_${requestId}`);
const reembolso = (requestId) => base.leer(`creditTransactions/refund_${requestId}`);
const trabajoDe = (uid, requestId) => rt.trabajoDelMedioDeWee(base, uid, requestId);
const codigo = (r) => (r.ok ? 'ok' : `${r.error.code} · ${r.error.details?.code ?? ''}${r.error.details?.reason ? ` · ${r.error.details.reason}` : ''}`);
const HORAS_2_15 = 2 * 60 * MINUTO + 15 * MINUTO;

/* ═══ A · LO DECIDIDO, LEÍDO EN EL CÓDIGO ════════════════════════════════ */
console.log('\n── A · Lo autorizado, en el código: bandera, plazo, un intento, Seedance y nada nuevo ──');
const VIDEO_SRC = leer('functions/src/creator/video.ts');
const VIDEO = sinComentarios(VIDEO_SRC);
{
  check('A1) la aceptación asíncrona está encendida en su único sitio', /const ACEPTA_ASINCRONO: boolean = true;/.test(VIDEO));
  const { PLAZOS_DE_VIDEO, politicaDe, revisarPlazos } = rt;
  check('A2) el plazo de vídeo de plazos.ts es 2 h 15 min, y sus relojes se sostienen', PLAZOS_DE_VIDEO.vidaDelTrabajoMs === HORAS_2_15 && revisarPlazos(PLAZOS_DE_VIDEO).length === 0,
    `${PLAZOS_DE_VIDEO.vidaDelTrabajoMs} ms`);
  check('A3) la puerta lo LEE de plazos.ts: ni 120 s ni un número escrito a mano',
    /PLAZO_DEL_TRABAJO_MS = ACEPTA_ASINCRONO \? PLAZOS_DE_VIDEO\.vidaDelTrabajoMs : POLITICA_DE_TRABAJO\.maxLifetimeMs/.test(VIDEO)
    && !/120_000|8_100_000|MARGEN_DEL_CANARY_MS/.test(VIDEO));
  check('A4) la política del vídeo son los relojes de plazos.ts y UN intento, por la costura `politica` del conductor',
    /const POLITICA_DEL_VIDEO = politicaDe\(PLAZOS_DE_VIDEO, \{\s*\.\.\.POLITICA_DE_TRABAJO,\s*retry: \{ \.\.\.POLITICA_DE_TRABAJO\.retry, maxAttempts: 1 \},\s*\}\);/.test(VIDEO));
  const abre = VIDEO.indexOf('conductorDeWee({');
  const args = VIDEO.slice(abre, VIDEO.indexOf('})', abre));
  check('A5) y el conductor la recibe, UNA vez, detrás de la puerta', (VIDEO.match(/conductorDeWee\(\{/g) || []).length === 1
    && /politica: POLITICA_DEL_VIDEO/.test(args) && /aceptaAsincrono: ACEPTA_ASINCRONO/.test(args) && VIDEO.indexOf('if (porElCore) {') < abre);
  const politica = politicaDe(PLAZOS_DE_VIDEO, { ...core.POLITICA_DE_TRABAJO, retry: { ...core.POLITICA_DE_TRABAJO.retry, maxAttempts: 1 } });
  check('A6) esa política es exactamente: un intento, vida 2 h 15 min, envío de un minuto, concesión de un minuto',
    politica.retry.maxAttempts === 1 && politica.maxLifetimeMs === HORAS_2_15 && politica.attemptTimeoutMs === 60_000 && politica.leaseMs === 60_000);
  check('A7) y el Job Engine sigue con sus tres intentos para todos los demás', core.POLITICA_DE_TRABAJO.retry.maxAttempts === 3 && core.POLITICA_DE_TRABAJO.maxLifetimeMs === 600_000);
  check('A8) Seedance y solo Seedance: la cadena de `video.generate`, y la puerta no admite a otro',
    JSON.stringify((DEFAULT_ROUTING['video.generate']?.chain ?? []).map((e) => e.provider)) === JSON.stringify(['seedance'])
    && /allowedProviders: \['seedance'\]/.test(VIDEO) && /const CAPACIDAD_DEL_CANARY: CapabilityId = 'video\.generate';/.test(VIDEO));
  /* Ni segundo conductor, ni tercera puerta, ni segundo Job Engine de vídeo, ni segunda contabilidad. */
  const fuentes = execSync('git ls-files functions/src', { cwd: RAIZ, encoding: 'utf8' }).trim().split('\n').filter((f) => f.endsWith('.ts'));
  const con = (re) => fuentes.filter((f) => re.test(sinComentarios(leer(f))));
  check('A9) un solo conductor', JSON.stringify(con(/export const crearConductor\b/)) === JSON.stringify(['functions/src/runtime/conductor.ts']));
  /* Misión mundo3d (FASE 5, autorizada por la misión del dueño): la TERCERA, la del mundo, con su propio candado. Una cuarta hace fallar esto. */
  check('A10) la puerta CORE/LEGACY la consultan solo brainChat, generateVideo y generateWorld',
    JSON.stringify(con(/decidirRuntime\(/).filter((f) => !f.startsWith('functions/src/runtime/'))) === JSON.stringify(['functions/src/creator/brain.ts', 'functions/src/creator/mundo.ts', 'functions/src/creator/video.ts'])
    && /const CAPACIDAD_DEL_CANARY: CapabilityId = 'world\.generate';/.test(sinComentarios(leer('functions/src/creator/mundo.ts'))));
  check('A11) la puerta de vídeo no fabrica un motor de trabajos propio: el único lo construye el conductor',
    !/crearJobEngine\(|crearMotorDeTrabajosDeWee\(|crearConductor\(/.test(VIDEO));
  const antes = git(`show ${ANTES}:functions/src/creator/video.ts`);
  const cobros = (s) => (sinComentarios(s).match(/creditEngine\.(spend|complete|refund)Credits\(/g) || []).length;
  /*
   * Una sola llamada nueva, y es una DEVOLUCIÓN: `sinReservaHuerfana` (revisión post-auditoría 2026-10-01,
   * server/reembolso/creator/video.ts#generateVideo) devuelve la reserva cuando el camino del Core falla ANTES
   * de que exista el trabajo. Ningún cobro ni confirmación nuevos.
   */
  const dentroDeLaDevolucion = (s) => {
    const i = s.indexOf('export const sinReservaHuerfana');
    return i < 0 ? '' : s.slice(i, s.indexOf('\n};', i));
  };
  /* + Línea B · B4-03 (2026-10-14): una segunda DEVOLUCIÓN, la de un vídeo de muestra en la rama legacy, y nada más. */
  const delDemo = (s) => { const i = s.indexOf('      if (result.demo) {'); return i < 0 ? '' : s.slice(i, s.indexOf('\n      }\n', i) + 1); };
  check('A12) ni una llamada nueva al dinero salvo DOS devoluciones: la de la reserva sin trabajo y la del vídeo de muestra', cobros(VIDEO_SRC) === cobros(antes) + 2
    && (sinComentarios(delDemo(VIDEO_SRC)).match(/creditEngine\.refundCredits\(/g) || []).length === 1
    && (sinComentarios(dentroDeLaDevolucion(VIDEO_SRC)).match(/creditEngine\.refundCredits\(/g) || []).length === 1
    && !/creditEngine\.(spend|complete)Credits\(/.test(sinComentarios(dentroDeLaDevolucion(VIDEO_SRC))), `${cobros(antes)} → ${cobros(VIDEO_SRC)}`);

  /* La FASE 1 del Harness cierra spendCredits al cliente (b878068, H0 #24): solo su callable, en credits/index.ts, y de ese tamaño. */
  /* + creditEngine.ts: revisión post-auditoría 2026-10-01 (money/remigracion-por-segundo-perfil), bloques exactos en job-queue 63p. */
  /*
   * + cierre post-auditoría 2026-10-01 (cifras de `git diff --numstat` sobre el árbol; antes 34/8, —, 14/0):
   *   creditEngine.ts +23 −1: `readBalance`, el saldo SOLO LEYENDO para `creditsAdmin` · `balance`, y su nombre en lo
   *   que devuelve el motor (money/admin-balance-con-efecto); creditValidation.ts +10 −2: `toHttpsError` genérico para
   *   lo que no es un CreditError y su causa al registro con `sanitizeForLog` (money/error-interno-al-cliente);
   *   credits/index.ts +5 −3: `balance` → `readBalance` y `failed` → `assertLimit`. Bloques exactos en job-queue 63k/63p.
   */
  /*
   * + F-06 (2026-10-14, el saldo privado en creditAccounts): creditEngine.ts 57/9 → 246/56 sobre la misma base. El
   *   contenido exacto de esa diferencia lo fija job-queue 63p (bloques REVISION_F06 de _bloques-autorizados.mjs) y su
   *   comportamiento credits-saldo-privado (cadena) y saldo-privado.emulator. creditValidation e index, sin tocar.
   */
  /* + Gran Motor: creditEngine.ts 246/56 → 252/59 (C-2: importe NaN rechazado · D L-5: `duplicate` en completeCredits); ni precios, ni estados, ni idempotencia. Bloques exactos en _bloques-autorizados.mjs (REVISION_GRAN_MOTOR). */
  /*
   * + Guest AI Gate (2026-10-07, rama fix/guest-sin-ia): credits/index.ts +26 (antes 19/3): un invitado (Firebase
   *   Anonymous) lee su saldo con `readBalance` —sin inicializar la cuenta, así que sin bienvenida— y no compra ni
   *   gasta (`guardarCuenta` en validatePurchase y spendCredits). El Credit Engine, sin tocar.
   */
  /* + Consolidación W0 (2026-11-06, candidato/desplegable): las dos a la vez sobre la misma base —creditEngine.ts de F-06 + Gran Motor
   *   (252/59) y credits/index.ts del Guest AI Gate (19/3 → 45/3)—. La compra por importe va aparte (A13). */
  const CREDITS_DEL_HARNESS = '252\t59\tfunctions/src/credits/creditEngine.ts\n10\t2\tfunctions/src/credits/creditValidation.ts\n45\t3\tfunctions/src/credits/index.ts';
  /*
   * + misión fal (2026-10-05), con autorización del dueño: core/router.ts +2 −2 (la modalidad '3d' en la lista del
   *   Router del Core y en su guardia) y credits/creditCosts.ts +8 (el servicio `ai_world`: precio de prueba, etiqueta y
   *   capacidad). Ni gasto, ni cobro, ni reembolso. Líneas exactas en job-queue 63fal.
   */
  const DE_LA_MISION_FAL = '2\t2\tfunctions/src/core/router.ts\n8\t0\tfunctions/src/credits/creditCosts.ts';
/*
   * + COMPRA POR IMPORTE (decisión definitiva del dueño, 2026-11-04, con autorización expresa para tocar el catálogo,
   *   el Credit Engine y los pagos): creditCosts.ts pierde los paquetes (CreditPackage, CREDIT_PACKAGES, getPackage) y
   *   el bono configurable, y gana `WELCOME_CREDITS = 0` (con la misión fal: +18 −26); credits/index.ts cambia
   *   `packages: CREDIT_PACKAGES` por `compra` en getCreditCost y creditsAdmin·costs, con sus imports (con el Harness:
   *   +25 −6). creditEngine.ts y creditValidation.ts, intactos. Líneas exactas en job-queue 63fal y 63k; la regla y su
   *   seguridad, en compra-por-importe.test.mjs.
   */
  /* + corrección P0 Seedance (2026-10-07), autorizada: aiPricing.ts 69/20, el precio del vídeo lee la petición efectiva del cuerpo. */
  /* + WITE (2026-11-26, «liquidar el consumo real»): aiPricing.ts +8 (69/20 → 77/20), `creditosDeUnCoste` = la MISMA `creditsOf` con nombre público. */
  /* + REGLA DEL DOBLE (decisión del dueño, 2026-11-28, autorización expresa; docs/CREDITS.md § 6b): aiPricing.ts +37 −11 (77/20 → 114/31; +15 el 2026-11-29: `creditosDelBloqueDeBrain`, Brain también por la regla):
     el suelo del modo prueba y el de la imagen pasan a ser la regla (`usdToCredits`, el doble del coste) en vez del coste pelado.
     La fórmula y su redondeo, intactos. */
  /* + AUDITORÍA RONDA 2 (2026-11-29, encargo del dueño): aiPricing.ts +6 −3 (114/31 → 120/34; M-2: `usdToCredits` aplica `margenEfectivo`, el margen nunca baja de 1). */
  /* + REVISIÓN DE PRECIOS 2× (2026-12-14, encargo del dueño; rama credits/precios-2x): aiPricing.ts +5 −2 (120/34 → 125/36): `VOICE_USD_PER_KCHAR`
     0.10 → 0.08, la tarifa oficial nueva de ElevenLabs, con su fuente y fecha. La fórmula, el redondeo y el cobro, intactos. */
  const DE_LA_CORRECCION_P0 = '125\t36\tfunctions/src/credits/aiPricing.ts';
  /* El número de cuenta de doce dígitos (2026-11-28) NO toca core/financial/account.ts: su comentario se revirtió al del commit desplegado (job-queue 63) y la explicación vive en docs/IDENTITY.md § 3. */
  /*
   * + Consolidación W0 (2026-11-06, candidato/desplegable): la compra por importe (creditCosts 18/26 con la misión fal;
   *   credits/index 25/6 con el Harness) + F-06 y Gran Motor C+D (creditEngine 57/9 → 252/59) + el Guest AI Gate
   *   (credits/index +26 → 51/6) + la corrección P0 de Seedance (aiPricing 69/20, aparte). Cada bloque exacto, en job-queue.
   */
  /* + el pase de autonomía (2026-11-22, autorización expresa) y los tres servicios de WITE (2026-11-26/27): creditCosts.ts +17
     (18/26 → 35/26), solo precio de prueba, etiqueta y comentario; líneas exactas en job-queue 63fal. El Credit Engine, sin tocar. */
  /* + REGLA DEL DOBLE (2026-11-28, autorización expresa): creditCosts.ts +53 −34 (35/26 → 88/60; el 2026-11-29 `ai_brain` 1 → 9, el precio del bloque de doce): el catálogo vale el doble del coste
     MÍNIMO de cada servicio y Weë Brain pierde su margen propio. Ni un servicio nuevo, ni gasto, ni cobro; líneas exactas en job-queue 63fal. */
  /* + AUDITORÍA RONDA 2 (2026-11-29, encargo del dueño): C-1, las estadísticas salen de la transacción del saldo —creditEngine.ts +17 −14
     (252/59 → 269/73; bloques exactos en job-queue 63p, REVISION_RONDA_2), credits/index.ts +5 −5 (51/6 → 56/11; el lector fragmentado y el
     disparador, exactos en 63k) y estadisticas.ts nuevo (130/0, el disparador)—; M-2, el margen mínimo 1 en creditCosts.ts +10 −1 (88/60 → 98/61;
     exacto en 63fal). Ni gasto, ni cobro, ni reembolso, ni estados, ni idempotencia. */
  const CREDITS_CON_LA_COMPRA_POR_IMPORTE = '2\t2\tfunctions/src/core/router.ts\n98\t61\tfunctions/src/credits/creditCosts.ts\n269\t73\tfunctions/src/credits/creditEngine.ts\n10\t2\tfunctions/src/credits/creditValidation.ts\n130\t0\tfunctions/src/credits/estadisticas.ts\n56\t11\tfunctions/src/credits/index.ts';
  const ordenadas = (s) => s.split('\n').sort().join('\n');
  check('A13) y el Credit Engine es el de 61d2cdf + 8e91daa, sin tocar — salvo el cierre de spendCredits del Harness (b878068), el servicio ai_world de la misión fal, la compra por importe (2026-11-04), F-06 y Gran Motor, el Guest AI Gate y el precio de vídeo de la corrección P0 de Seedance, del tamaño exacto',
    ordenadas(git(`diff --numstat ${ANTES} -- functions/src/credits functions/src/core/financial functions/src/core/router.ts`).trim().replace(/\r/g, ''))
      === ordenadas(`${CREDITS_CON_LA_COMPRA_POR_IMPORTE}\n${DE_LA_CORRECCION_P0}`));
  const medios = sinComentarios(leer('functions/src/runtime/medios.ts'));
  const ayudante = medios.slice(medios.indexOf('export const trabajoDelMedio'), medios.indexOf('const sinNada'));
  check('A14) la pregunta nueva de la puerta es de SOLO lectura: `porIdempotencia`, y nada más',
    /trabajos\.porIdempotencia\(alcanceDeIdempotencia\(userId\), claveDePaso\(ejecucionDelMedio\(requestId\), PASO_DE_MEDIO, 1\)\)/.test(ayudante)
    && !/aplicar|crearSiAusente|recibirEvento|informar|reclamar/.test(ayudante));
}

/* ═══ B · EL JOB ENGINE CON LA POLÍTICA DEL VÍDEO: sin Firestore, sin red ═════ */
console.log('\n── B · Un intento y dos horas y cuarto: qué cambia en el motor de trabajos ──');
{
  const motorDe = (politica) => core.crearJobEngine(politica);
  const politicaVideo = rt.politicaDe(rt.PLAZOS_DE_VIDEO, { ...core.POLITICA_DE_TRABAJO, retry: { ...core.POLITICA_DE_TRABAJO.retry, maxAttempts: 1 } });
  const T = 1_700_000_000_000;
  const aceptadoCon = (motor, deadlineAt) => {
    const creado = motor.crear({
      contract: core.JOB_ENGINE_CONTRACT_VERSION, principal: { userId: 'uPura' }, at: T, capability: 'video.generate',
      implementation: { providerId: 'seedance', modelId: 'seedance-2-0-fast' }, input: { prompt: 'una ola' },
      trace: { traceId: 'tr-pura', requestId: 'rq-pura', userId: 'uPura' }, metadata: { creditRequestId: 'rq-pura', creditTransactionId: 'usage_rq-pura', creditsEstimated: 75, service: 'ai_video_draft' },
      mode: 'sync', idempotencyKey: `k-${deadlineAt}`, deadlineAt, context: { appId: 'wee', operationId: 'rq-pura' },
    });
    let job = creado.job;
    const reclamo = motor.reclamar(job, { principal: { userId: 'uPura' }, at: T + 10, worker: 'w-pura' }); job = reclamo.job;
    job = motor.marcarEnvio(job, { principal: { userId: 'uPura' }, at: T + 20, worker: 'w-pura', attemptId: reclamo.dispatch.attemptId }).job;
    job = motor.informar(job, { principal: { userId: 'uPura' }, at: T + 30, worker: 'w-pura', report: { attemptId: reclamo.dispatch.attemptId, outcome: 'unknown', dispatched: true, providerRef: { providerId: 'seedance', operationId: 'cgt-pura' } } }).job;
    return job;
  };
  const conVideo = aceptadoCon(motorDe(politicaVideo), T + HORAS_2_15);
  check('B1) aceptado: `waiting`, con la referencia del proveedor y un desenlace que todavía no se sabe',
    conVideo.state === 'waiting' && conVideo.attempts[0].providerRef?.operationId === 'cgt-pura' && conVideo.attempts[0].outcome === 'unknown');
  const fallaVideo = motorDe(politicaVideo).recibirEvento(conVideo, { eventId: 'ev-fallo', jobId: conVideo.jobId, attemptId: conVideo.attempts[0].attemptId, kind: 'failed', providerRef: { providerId: 'seedance', operationId: 'cgt-pura' } }, T + 5 * MINUTO);
  check('B2) ModelArk dice FAILED: con UN intento el trabajo termina `failed`, sin reintento programado',
    fallaVideo.job.state === 'failed' && fallaVideo.transition?.reason === 'attempts_exhausted' && fallaVideo.job.attemptCount === 1);
  check('B3) y la liquidación lo DEVUELVE entero: fallo definitivo', JSON.stringify(rt.decidirLiquidacion(fallaVideo.job, T + 5 * MINUTO)) === JSON.stringify({ tipo: 'reembolsar', motivo: 'fallo_definitivo' }));
  /* CONTROL: lo que pasaba con los tres intentos de siempre. */
  const conTres = aceptadoCon(motorDe(core.POLITICA_DE_TRABAJO), T + 10 * MINUTO);
  const fallaTres = motorDe(core.POLITICA_DE_TRABAJO).recibirEvento(conTres, { eventId: 'ev-fallo-3', jobId: conTres.jobId, attemptId: conTres.attempts[0].attemptId, kind: 'failed', providerRef: { providerId: 'seedance', operationId: 'cgt-pura' } }, T + 1 * MINUTO);
  check('B4) CONTROL · con tres intentos el mismo fallo vuelve a la COLA, y nadie la atiende: el dinero queda retenido',
    fallaTres.job.state === 'queued' && rt.decidirLiquidacion(fallaTres.job, T + 1 * MINUTO).tipo === 'esperar');
  const tresMinutos = motorDe(politicaVideo).evaluar(conVideo, T + 3 * MINUTO);
  check('B5) a los tres minutos el trabajo aceptado SIGUE esperando: nadie lo vence', tresMinutos.status === 'noop' || tresMinutos.job?.state === 'waiting', tresMinutos.job?.state ?? tresMinutos.status);
  /* CONTROL: con el plazo de antes —120 s— el mismo trabajo ya estaba vencido a los tres minutos. */
  const conCiento = aceptadoCon(motorDe(core.POLITICA_DE_TRABAJO), T + 120_000);
  const vencido = motorDe(core.POLITICA_DE_TRABAJO).evaluar(conCiento, T + 3 * MINUTO);
  check('B6) CONTROL · con 120 s se vencía, y vencido va a «reconciliar», que nadie resuelve',
    vencido.job?.state === 'timed_out' && rt.decidirLiquidacion(vencido.job, T + 3 * MINUTO).tipo === 'reconciliar');
  const alFinal = motorDe(politicaVideo).evaluar(conVideo, T + HORAS_2_15 + MINUTO);
  check('B7) el plazo sigue existiendo: pasadas las 2 h 15 min, vence', alFinal.job?.state === 'timed_out');
}

/* ═══ C · LA PUERTA, DE PUNTA A PUNTA ═════════════════════════════════════ */
console.log('\n── C · generateVideo → ACCEPTED → barrido → dinero ──');
let precio = 0;
{
  /* B · ACEPTADO */
  modelArk = aceptar();
  const t0 = Date.now();
  const r = await pedir('pruebaB0001', 'vid-B');
  const job = await trabajoDe('pruebaB0001', 'vid-B');
  precio = Math.abs(uso('vid-B')?.amount ?? 0);
  check('C1) B · contesta ACCEPTED, con su trabajo, sin URL y sin progreso inventados',
    r.ok && r.valor.status === 'ACCEPTED' && r.valor.jobId === job?.jobId && r.valor.url === null && r.valor.assetId === null && r.valor.credits === precio && precio > 0,
    r.ok ? `${r.valor.status} · ${r.valor.credits} Credits` : codigo(r));
  check('C2) B · el POST salió UNA vez, pidiendo aceptar y soltar, y a Seedance', llamadas.length === 1 && llamadas[0].acceptAsync === true && llamadas[0].capability === 'video.generate');
  check('C3) B · el trabajo espera con la referencia del proveedor: es lo que el barrido necesita',
    job?.state === 'waiting' && job.attempts.length === 1 && job.attempts[0].providerRef?.providerId === 'seedance' && /^cgt-prueba-/.test(job.attempts[0].providerRef?.operationId ?? ''));
  check('C4) B · y lleva la política autorizada: un intento, 2 h 15 min de vida',
    job?.policy.retry.maxAttempts === 1 && job?.policy.maxLifetimeMs === HORAS_2_15 && job.deadlineAt - t0 >= HORAS_2_15 && job.deadlineAt - t0 < HORAS_2_15 + MINUTO,
    `intentos=${job?.policy.retry.maxAttempts} vida=${job?.policy.maxLifetimeMs} plazo=${job ? job.deadlineAt - t0 : '?'}`);
  check('C5) B · la reserva queda AUTORIZADA, sin cobro ni reembolso', uso('vid-B')?.status === 'AUTHORIZED' && !reembolso('vid-B') && saldo('pruebaB0001') === SALDO - precio);
  check('C6) B · y la reserva viaja dentro del trabajo, con la misma petición', job?.metadata?.creditRequestId === 'vid-B' && job?.metadata?.creditTransactionId === 'usage_vid-B');

  /* J · REINTENTO DEL CLIENTE mientras ModelArk trabaja. */
  const saldoJ = saldo('pruebaB0001');
  const rJ = await pedir('pruebaB0001', 'vid-B');
  check('C7) J · reintentar lo mismo mientras se hace: DUPLICATE_REQUEST, sin segundo POST ni segundo trabajo ni segundo cobro',
    !rJ.ok && rJ.error.details?.code === 'DUPLICATE_REQUEST' && llamadas.length === 1 && base.de('jobs').length === 1 && saldo('pruebaB0001') === saldoJ,
    codigo(rJ));

  /* LA RAMA COLGADA: veinticinco minutos después, con el vídeo aceptado y sin contestar todavía. */
  adelanto += 30 * MINUTO;
  const rR = await pedir('pruebaB0001', 'vid-B');
  check('C8) reintento pasados 30 min con un trabajo del Core: NO se devuelve nada, lo decide su liquidación',
    !rR.ok && rR.error.details?.code === 'DUPLICATE_REQUEST' && uso('vid-B')?.status === 'AUTHORIZED' && !reembolso('vid-B') && saldo('pruebaB0001') === saldoJ && llamadas.length === 1,
    codigo(rR));
  /* CONTROL: la misma reserva SIN trabajo del Core es lo que la rama colgada de siempre sigue devolviendo. */
  modelArk = aceptar();
  adelanto -= 30 * MINUTO;
  const rS = await pedir('pruebaR0001', 'vid-R');
  const jobS = await trabajoDe('pruebaR0001', 'vid-R');
  const docDelTrabajo = base.de('jobs').find((j) => j.jobId === jobS?.jobId);
  if (docDelTrabajo) base.docs.delete(`jobs/${docDelTrabajo.id}`);
  adelanto += 30 * MINUTO;
  const rS2 = await pedir('pruebaR0001', 'vid-R');
  check('C9) CONTROL · sin trabajo del Core, la rama colgada de siempre devuelve lo retenido (legacy intacta)',
    rS.ok && !rS2.ok && reembolso('vid-R')?.amount === precio && uso('vid-R')?.status === 'REFUNDED', codigo(rS2));
  adelanto -= 30 * MINUTO;
}

console.log('\n── D · Lo que contesta ModelArk decide, y solo eso ──');
{
  /* G · TERMINÓ BIEN */
  const jobB = await trabajoDe('pruebaB0001', 'vid-B');
  const tarea = jobB.attempts[0].providerRef.operationId;
  enModelArk.set(tarea, cuerpo(tarea, 'succeeded', { content: { video_url: `https://modelark.invalid/${tarea}.mp4` }, usage: { completion_tokens: 40594 } }));
  const saldoAntes = saldo('pruebaB0001');
  await pasada();
  const hecho = await trabajoDe('pruebaB0001', 'vid-B');
  const traido = traidos.find((p) => p.provenance?.jobId === hecho.jobId);
  check('D1) G · el resultado se trae a casa ANTES de cerrar, a nombre del dueño del TRABAJO, como vídeo',
    !!traido && traido.userId === 'pruebaB0001' && traido.kind === 'video' && traido.recurso === `https://modelark.invalid/${tarea}.mp4`);
  check('D2) G · el trabajo queda completado con su material, en el espacio de nombres de siempre: asset_ y 32 hexadecimales',
    hecho.state === 'completed' && hecho.result?.outputRefs?.[0] === traido?.assetId && !!base.leer(`assets/${traido?.assetId}`) && /^asset_[0-9a-f]{32}$/.test(traido?.assetId ?? ''),
    traido?.assetId);
  check('D3) G · y se cobra lo reservado, una vez: completeCredits, sin reembolso',
    uso('vid-B')?.status === 'COMPLETED' && !reembolso('vid-B') && saldo('pruebaB0001') === saldoAntes && saldo('pruebaB0001') === SALDO - precio);
  await pasada();
  check('D4) G · otra pasada no cobra otra vez ni vuelve a traer nada', uso('vid-B')?.status === 'COMPLETED' && saldo('pruebaB0001') === SALDO - precio && traidos.filter((p) => p.provenance?.jobId === hecho.jobId).length === 1);
  /* Y reintentar ahora: ya terminó, y su resultado vive en el material. */
  const rG = await pedir('pruebaB0001', 'vid-B');
  const fichaG = base.leer(`assets/${traido?.assetId}`);
  check('D5) G · reintentar lo terminado devuelve SU material, sin volver a generar ni a cobrar',
    rG.ok && rG.valor.status === 'COMPLETED' && rG.valor.duplicate === true && rG.valor.credits === 0
    && rG.valor.assetId === traido?.assetId && rG.valor.url === fichaG?.delivery?.url && rG.valor.jobId === hecho.jobId
    && llamadas.length === 2 && saldo('pruebaB0001') === SALDO - precio, codigo(rG));

  /* F · FALLÓ EN MODELARK */
  modelArk = aceptar();
  const rF = await pedir('pruebaF0001', 'vid-F');
  const jobF = await trabajoDe('pruebaF0001', 'vid-F');
  const tareaF = jobF.attempts[0].providerRef.operationId;
  enModelArk.set(tareaF, cuerpo(tareaF, 'failed', { error: { code: 'InternalServiceError', message: 'the task failed' } }));
  await pasada();
  const falloF = await trabajoDe('pruebaF0001', 'vid-F');
  check('D6) F · FAILED es final con un intento: el trabajo termina `failed` y no se programa otro POST',
    rF.ok && falloF.state === 'failed' && falloF.attemptCount === 1 && llamadas.filter((l) => l).length === 3);
  check('D7) F · y el barrido devuelve la reserva EXACTA', uso('vid-F')?.status === 'REFUNDED' && reembolso('vid-F')?.amount === precio && saldo('pruebaF0001') === SALDO);
  await pasada();
  check('D8) F · otra pasada no devuelve dos veces', saldo('pruebaF0001') === SALDO && base.de('creditTransactions').filter((t) => t.requestId === 'vid-F' && t.type === 'refund').length === 1);

  /* D · EL GET DE ESTADO FALLA UN RATO */
  modelArk = aceptar();
  await pedir('pruebaD0001', 'vid-D');
  const jobD = await trabajoDe('pruebaD0001', 'vid-D');
  const tareaD = jobD.attempts[0].providerRef.operationId;
  enModelArk.set(tareaD, 'no_contesta');
  await pasada();
  check('D9) D · ModelArk no contesta: nada se cierra y nada se devuelve', (await trabajoDe('pruebaD0001', 'vid-D')).state === 'waiting' && uso('vid-D')?.status === 'AUTHORIZED' && !reembolso('vid-D'));
  enModelArk.set(tareaD, cuerpo(tareaD, 'succeeded', { content: { video_url: `https://modelark.invalid/${tareaD}.mp4` } }));
  await pasada();
  check('D10) D · cuando vuelve a contestar, se cierra como tiene que cerrarse', (await trabajoDe('pruebaD0001', 'vid-D')).state === 'completed' && uso('vid-D')?.status === 'COMPLETED' && saldo('pruebaD0001') === SALDO - precio);

  /* C · SIGUE EN MARCHA (lo que antes era el sondeo que vencía) */
  modelArk = aceptar();
  await pedir('pruebaC0001', 'vid-C');
  const tareaC = (await trabajoDe('pruebaC0001', 'vid-C')).attempts[0].providerRef.operationId;
  enModelArk.set(tareaC, cuerpo(tareaC, 'running'));
  adelanto += 40 * MINUTO;
  await pasada();
  adelanto -= 40 * MINUTO;
  check('D11) C · cuarenta minutos en marcha: nadie lo vence, nadie lo cobra y nadie lo devuelve',
    (await trabajoDe('pruebaC0001', 'vid-C')).state === 'waiting' && uso('vid-C')?.status === 'AUTHORIZED' && !reembolso('vid-C'));

  /* E · TERMINÓ, PERO TRAERLO FALLA */
  modelArk = aceptar();
  await pedir('pruebaE0001', 'vid-E');
  const tareaE = (await trabajoDe('pruebaE0001', 'vid-E')).attempts[0].providerRef.operationId;
  enModelArk.set(tareaE, cuerpo(tareaE, 'succeeded', { content: { video_url: `https://modelark.invalid/${tareaE}.mp4` } }));
  traer = 'no_se_pudo_traer';
  await pasada();
  check('D12) E · terminó y no se pudo traer: se aplaza, sin cerrar y sin devolver', (await trabajoDe('pruebaE0001', 'vid-E')).state === 'waiting' && uso('vid-E')?.status === 'AUTHORIZED' && !reembolso('vid-E'));
  traer = 'ok';
  await pasada();
  check('D13) E · la pasada siguiente lo trae y lo cobra', (await trabajoDe('pruebaE0001', 'vid-E')).state === 'completed' && uso('vid-E')?.status === 'COMPLETED' && saldo('pruebaE0001') === SALDO - precio);

  /* H · EL PROCESO SE REINICIA DESPUÉS DE ACCEPTED: todo lo que hace falta está guardado. */
  modelArk = aceptar();
  await pedir('pruebaX0001', 'vid-H');
  const tareaH = (await trabajoDe('pruebaX0001', 'vid-H')).attempts[0].providerRef.operationId;
  olvidarLaPuerta();
  enModelArk.set(tareaH, cuerpo(tareaH, 'succeeded', { content: { video_url: `https://modelark.invalid/${tareaH}.mp4` } }));
  const otraComposicion = rt.mantenimientoDeWee({
    reconciliacion: () => rt.reconciliacionDeWee({ db: base, resolutores: { seedance: resolutor }, materializar: materializador, quietoDesdeMs: 0 })(),
    liquidacion: () => rt.barridoDeLiquidacionDeWee({ db: base })(),
  });
  await otraComposicion();
  check('D14) H · otra composición, sin nada en memoria, lo continúa y lo cierra', (await trabajoDe('pruebaX0001', 'vid-H')).state === 'completed' && uso('vid-H')?.status === 'COMPLETED');

  /* I · DOS RECONCILIACIONES A LA VEZ */
  modelArk = aceptar();
  await pedir('pruebaI0001', 'vid-I');
  const jobI = await trabajoDe('pruebaI0001', 'vid-I');
  const tareaI = jobI.attempts[0].providerRef.operationId;
  enModelArk.set(tareaI, cuerpo(tareaI, 'succeeded', { content: { video_url: `https://modelark.invalid/${tareaI}.mp4` } }));
  await Promise.all([pasada(), pasada()]);
  const cobrosI = base.de('creditTransactions').filter((t) => t.requestId === 'vid-I');
  check('D15) I · dos pasadas a la vez: un trabajo completado, un material, UNA liquidación',
    (await trabajoDe('pruebaI0001', 'vid-I')).state === 'completed' && uso('vid-I')?.status === 'COMPLETED' && saldo('pruebaI0001') === SALDO - precio
    && cobrosI.filter((t) => t.type === 'usage').length === 1 && !reembolso('vid-I')
    && base.de('assets').filter((a) => a.ownerAccountId === 'pruebaI0001').length === 1);

  /* A · EL POST SE RECHAZA ANTES DE QUE EXISTA LA TAREA */
  modelArk = rechazar();
  const rA = await pedir('pruebaA0001', 'vid-A');
  const jobA = await trabajoDe('pruebaA0001', 'vid-A');
  check('A) el POST se rechaza sin tarea: el trabajo termina sin referencia y la reserva se devuelve EXACTA',
    !rA.ok && jobA?.state === 'failed' && !jobA.attempts[0].providerRef && uso('vid-A')?.status === 'REFUNDED' && reembolso('vid-A')?.amount === precio && saldo('pruebaA0001') === SALDO,
    codigo(rA));
  await pasada();
  check('A) y el barrido no la devuelve otra vez', saldo('pruebaA0001') === SALDO && base.de('creditTransactions').filter((t) => t.requestId === 'vid-A' && t.type === 'refund').length === 1);
}

console.log('\n── E · Un reintento que llega tarde ya no vence un vídeo aceptado ──');
{
  /* El conductor de verdad, retomado como lo retomaría una segunda llamada, tres minutos después. */
  const { settings } = await loadConfig();
  const normalizado = normalizeVideoRequest({ prompt: 'Un tren de noche', durationSec: 5, aspectRatio: '16:9', quality: 'auto', model: 'auto' }, settings);
  const retomar = async (requestId, deadlineMs, politica) => {
    modelArk = aceptar();
    const conductor = await rt.conductorDeWee({ db: base, aceptaAsincrono: true, ...(politica ? { politica } : {}) });
    return rt.pedirMedio({
      conductor, principal: { userId: 'pruebaT0001' },
      trace: { traceId: requestId, requestId, userId: 'pruebaT0001', workplace: 'studio' },
      capability: 'video.generate', input: normalizado.input, proposito: 'Crear un vídeo',
      ruteo: { modelId: normalizado.modelId, allowedProviders: ['seedance'] },
      contabilidad: { service: 'ai_video', creditsEstimated: 75, creditTransactionId: `usage_${requestId}`, creditRequestId: requestId },
      contexto: { appId: 'wee', operationId: requestId },
      deadlineAt: Date.now() + deadlineMs,
    });
  };
  const politicaVideo = rt.politicaDe(rt.PLAZOS_DE_VIDEO, { ...core.POLITICA_DE_TRABAJO, retry: { ...core.POLITICA_DE_TRABAJO.retry, maxAttempts: 1 } });
  const primera = await retomar('vid-T', HORAS_2_15, politicaVideo);
  adelanto += 3 * MINUTO;
  const segunda = await retomar('vid-T', HORAS_2_15, politicaVideo);
  const jobT = await trabajoDe('pruebaT0001', 'vid-T');
  check('E1) con la vida de plazos.ts, retomarlo a los 3 min lo deja esperando: nadie lo vence',
    primera.estado === 'en_marcha' && segunda.estado === 'en_marcha' && jobT?.state === 'waiting', `${primera.estado}/${segunda.estado}/${jobT?.state}`);
  adelanto -= 3 * MINUTO;
  /* CONTROL: con los 120 s de antes, la segunda llamada venció el vídeo aceptado. */
  await retomar('vid-T120', 120_000);
  adelanto += 3 * MINUTO;
  await retomar('vid-T120', 120_000);
  const jobT120 = await trabajoDe('pruebaT0001', 'vid-T120');
  check('E2) CONTROL · con 120 s, el reintento tardío lo vencía y la liquidación lo dejaba en «reconciliar»',
    jobT120?.state === 'timed_out' && rt.decidirLiquidacion(jobT120, Date.now()).tipo === 'reconciliar', jobT120?.state);
  adelanto -= 3 * MINUTO;
}

console.log('\n── F · Credits: la regla autorizada, también por el camino asíncrono ──');
{
  await creditEngine.spendCredits({ userId: 'pruebaBrain0001', service: 'ai_brain', amount: 1, requestId: 'brain_uBrain_1', source: 'weë-brain' });
  await creditEngine.completeCredits({ userId: 'pruebaBrain0001', requestId: 'brain_uBrain_1' });
  const antesDeBrain = JSON.stringify(uso('brain_uBrain_1'));
  const antes = llamadas.length;
  modelArk = aceptar();
  const r = await pedir('pruebaBrain0001', 'brain_uBrain_1');
  check('F1) un requestId de Brain no vale para vídeo, con la puerta abierta: INVALID_REQUEST · idempotency_conflict, antes de generar',
    !r.ok && r.error.details?.code === 'INVALID_REQUEST' && r.error.details?.reason === 'idempotency_conflict'
    && llamadas.length === antes && !(await trabajoDe('pruebaBrain0001', 'brain_uBrain_1')) && JSON.stringify(uso('brain_uBrain_1')) === antesDeBrain, codigo(r));
  modelArk = aceptar();
  const rX = await pedir('pruebaS0001', 'vid-B');
  check('F2) la clave de OTRA cuenta: FORBIDDEN, sin POST, sin trabajo propio y sin tocar el ajeno',
    !rX.ok && rX.error.details?.code === 'FORBIDDEN' && llamadas.length === antes && !(await trabajoDe('pruebaS0001', 'vid-B')) && (await trabajoDe('pruebaB0001', 'vid-B'))?.state === 'completed', codigo(rX));
}

console.log('\n── G · Seguridad: la app no decide nada del dinero ni del resultado ──');
{
  modelArk = aceptar();
  const r = await pedir('pruebaS0001', 'vid-S', { status: 'COMPLETED', assetId: 'asset_0123456789abcdef0123456789abcdef', jobId: 'job-de-otro', providerTaskId: 'cgt-inventada', refund: true, credits: 0 });
  const job = await trabajoDe('pruebaS0001', 'vid-S');
  check('G1) lo que el cliente mande de estado, material, trabajo, tarea o reembolso se ignora',
    r.ok && r.valor.status === 'ACCEPTED' && r.valor.jobId === job?.jobId && job?.attempts[0].providerRef?.operationId !== 'cgt-inventada'
    && uso('vid-S')?.status === 'AUTHORIZED' && !reembolso('vid-S') && !base.leer('assets/asset_0123456789abcdef0123456789abcdef'));
  check('G2) el material de un resultado es SIEMPRE del dueño del trabajo, nunca de lo que diga el aviso', traidos.length > 0 && traidos.every((p) => base.de('jobs').some((j) => JSON.parse(j.json).owner.userId === p.userId && JSON.parse(j.json).jobId === p.provenance.jobId)));
  check('G3) una operación de proveedor que no es de nadie no encuentra trabajo', (await rt.atenderAviso(rt.atencionDeWee({ db: base, materializar: materializador }), leerAvisoDeSeedance(cuerpo('cgt-no-existe', 'succeeded', { content: { video_url: 'https://modelark.invalid/x.mp4' } })))).estado === 'no_encontrada');
  check('G4) el receptor de avisos sigue sin desplegarse: solo el barrido le pregunta a ModelArk', !/avisoDeProveedor/.test(sinComentarios(leer('functions/src/index.ts'))));
}

console.log('\n── H · Legacy, F1-A y productions: intactos ──');
{
  const bloque = (s) => {
    const a = s.indexOf('    try {\n      const result = await videoEngine.generate(');
    return a < 0 ? '' : s.slice(a, s.indexOf('  } catch (error) {\n    throw toEngineHttpsError(error);', a));
  };
  const antes = git(`show ${ANTES}:functions/src/creator/video.ts`);
  /* Línea B · B4-03 (2026-10-14): lo ÚNICO nuevo en la rama legacy es devolver la reserva de un vídeo de muestra (`if (result.demo) {…}`). */
  const sinDemo = (t) => t.replace(/      if \(result\.demo\) \{[\s\S]*?\r?\n      \}\r?\n/, '');
  /*
   * + Gran Motor P (2026-10-16, parche consolidado del propietario, docs/GRAN-MOTOR-PARCHE-PROPIETARIO.patch; origen S2,
   *   docs/GRAN-MOTOR-S2-PAGOS-SANITIZE.md, riesgo ALTO): la otra línea nueva —y la única además del demo— es el registro
   *   del fallo al catalogar el vídeo, con sanitizeForLog. Tiene que estar EXACTAMENTE una vez; se devuelve a la de antes y
   *   el resto del bloque sigue comparándose byte a byte: cualquier otra diferencia cae.
   */
  const LEGACY_P_NUEVA = "          console.error('Content: no se pudo crear el material del vídeo', requestId, sanitizeForLog(error, 300));\n";
  const LEGACY_P_ANTES = "          console.error('Content: no se pudo crear el material del vídeo', requestId, error);\n";
  /*
   * + WITE (2026-11-26, «liquidar el consumo real», docs/WITE-CALIDAD-Y-COSTE.md): al cerrar, `cobroAlCerrar` cobra lo
   *   reservado o, SOLO con la opción interna `consumoReal` (marca privada del módulo, que solo pone WITE), lo que costó de
   *   verdad si es menos; nunca más. Sin esa opción `cobrado === spend.amount`: lo de antes. Tres sustituciones exactas,
   *   una vez cada una; se devuelven a la forma de antes y el resto sigue comparándose byte a byte (igual en puente F4).
   */
  const LEGACY_WITE = [
    ["      /* Con consumoReal (solo WITE), se cobra lo que costó de verdad si es menos que lo reservado: el Credit Engine devuelve la diferencia. */\n"
      + '      const cobrado = cobroAlCerrar(spend.amount, opciones.consumoReal === true, result.costUSD, service, settings);\n'
      + '      await creditEngine.completeCredits({ userId: uid, requestId, ...(cobrado !== spend.amount ? { finalAmount: cobrado } : {}), meta: { generationId: result.generationId, videoUrl: result.output.url } });\n',
    '      await creditEngine.completeCredits({ userId: uid, requestId, meta: { generationId: result.generationId, videoUrl: result.output.url } });\n'],
    ['.settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: cobrado })', '.settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: spend.amount })'],
    ['credits: spend.duplicate ? 0 : cobrado, ...(cobrado !== spend.amount ? { reserved: spend.amount } : {}), demo: result.demo', 'credits: spend.duplicate ? 0 : spend.amount, demo: result.demo'],
  ];
  const sinWite = (t) => LEGACY_WITE.every(([nueva]) => t.split(nueva).length === 2) ? LEGACY_WITE.reduce((s, [nueva, antes]) => s.replace(nueva, antes), t) : `${t}\n(WITE: falta una sustitución)`;
  /*
   * + auditoría ronda 2, L6 (2026-11-29, autorizado por el coordinador): un vídeo SIN URL no se cobra; la reserva se
   *   devuelve entera por el catch de siempre. Son exactamente estas dos líneas, una vez, tras el bloque del demo; se quitan
   *   y el resto sigue comparándose byte a byte (igual en puente F4).
   */
  const LEGACY_SIN_URL = '      /* Sin URL no hay vídeo que entregar: la reserva se devuelve ENTERA (lo hace el catch de abajo) y nada se cobra (auditoría ronda 2, L6). */\n      if (!result.output.url) throw new EngineError(\'GENERATION_FAILED\', undefined, { reason: \'sin_url\' });\n';
  const sinUrl = (t) => (t.split(LEGACY_SIN_URL).length === 2 ? t.replace(LEGACY_SIN_URL, '') : `${t}\n(L6: falta la devolución sin URL)`);
  /* + corrección P0 Seedance (2026-10-07): el motor recibe el `normalizado` con el que se cotizó; es la única diferencia admitida. */
  check('H1) la rama legacy de generateVideo es byte a byte la de antes (salvo la devolución del demo, B4-03, el registro saneado de Gran Motor P, el `normalizado` de la corrección P0 y la devolución sin URL de L6)', bloque(VIDEO_SRC).length > 500 && bloque(VIDEO_SRC) !== bloque(antes)
    && bloque(VIDEO_SRC).split(LEGACY_P_NUEVA).length === 2
    && sinUrl(sinWite(sinDemo(bloque(VIDEO_SRC)))).replace(LEGACY_P_NUEVA, LEGACY_P_ANTES).replace('requestId, service, normalizado, creditTransactionId', 'requestId, service, creditTransactionId') === bloque(antes));
  /*
   * F1-D mueve DOS piezas del motor, con autorización y solo esas: el cupo cuenta
   * una operación repetida UNA vez (`limits.ts`, decisión 14) y el adaptador de
   * Seedance le manda a ModelArk el plazo de `plazos.ts` al aceptar y soltar
   * (`providers/seedance.ts`, ficha 6). Se fijan por nombre y por tamaño: una
   * línea más en cualquiera de las dos, o un archivo más, y esto falla.
   */
  const MOTOR_F1D = { 'functions/src/engine/limits.ts': '15\t3', 'functions/src/engine/providers/seedance.ts': '10\t0' };
  /*
   * Y los arreglos de la FASE 1 del Harness (auditoría H0), también por nombre y
   * tamaño, re-anclados al integrar producción en main como hizo 88fa34d: ninguna
   * cerca se quita ni se afloja. limits.ts y providers/seedance.ts los mueven F1-D
   * Y el Harness: su tamaño es el del diff combinado.
   */
  const MOTOR_F1D_Y_HARNESS = {
    'functions/src/creator/credits.ts': '64\t19', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: 0926584 (#9) · 6d33fd2 (#15a) · 0799ed6 · Gran Motor C-1 (+10 −2: el libro tras una reserva devuelta, c8b5a621) ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): corrección P0 Seedance 2026-10-07 (+9 −13, antes 45/4): el presupuesto cotiza con la petición efectiva · 0926584 (#9) · 6d33fd2 (#15a) · 0799ed6
    'functions/src/creator/index.ts': '318\t90', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — consolidada (Línea B, Gran Motor y p0): Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: Gran Motor P 2026-10-16 (parche del propietario, origen S2; +3 −3, antes 204/41): el registro del material de un paso y el del trabajo fallido con sanitizeForLog, y el error GUARDADO en el paso fallido de creatorJobs saneado igual (no `error.message.slice(0, 300)`) · Línea B 2026-10-14 (+47 −18, antes 157/23): el cierre del trabajo es una transición (`cerrarTrabajo`/`cerrarAbandonado`, X3), el abandono cuenta desde el fin del PROCESO, el interruptor del vídeo antes del cupo y la reserva (X2), y lo demo no se cobra (`cobroDelTrabajo`, B4-03) · misión mundo3d (+17 −2, antes 140/21): materialesDeResultado guarda los derechos del modelo que atendió y anota las variantes de UN resultado (y se exporta para probarlo) · C-1 2026-10-05 (+16 −5, antes 124/16): creatorQuote en transacción, solo con el trabajo `planned`, sin reclamo reciente ni reserva · segunda auditoría de cierre 2026-10-01 (+7 −1, antes 117/15): vozSinNarracion antes del vídeo · 0926584 (#9) · 0799ed6 · i18n da-DK (+10 el locale, +2 la observación del idioma de salida) · revisión post-auditoría 2026-10-01: jobId/stepId en el aviso del idioma de salida · cierre post-auditoría 2026-10-01 (+6 −5, antes 111/10): creatorChat y creatorQuote montan MODEL_SECRETS, y la adaptación de idioma de creatorRun lleva su sistema y `format: 'text'` (entradaDeAdaptacion) ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): reanclaje pre-commit 2026-10-07, autorizado (corrección 4, +53 −44, antes 197/25): `entradaDelPaso` es la ÚNICA función que arma input + prefs del paso para la ruta previa (`peticionDelPaso`) y para el bucle de creatorRun; el bloque de allowedProviders se mueve del bucle a ella, sin tocar pricing, Router, reserva/cobro ni proveedor (equivalencia en creator-entrada-del-paso) · simplificación definitiva 2026-10-07 (+37 −2, antes 160/23): Guest Gate, la condición única `exigirCuentaWeeValida` en lugar de la edad, y la ruta antes del dinero en creatorRun (`peticionesDelPlan` + `exigirRutaElegible`) · edad mínima 18 (+3, antes 157/23): la puerta elegibilidadDeCuenta en creatorChat y creatorRun y su import · misión mundo3d (+17 −2, antes 140/21): materialesDeResultado guarda los derechos del modelo que atendió y anota las variantes de UN resultado (y se exporta para probarlo) · C-1 2026-10-05 (+16 −5, antes 124/16): creatorQuote en transacción, solo con el trabajo `planned`, sin reclamo reciente ni reserva · segunda auditoría de cierre 2026-10-01 (+7 −1, antes 117/15): vozSinNarracion antes del vídeo · 0926584 (#9) · 0799ed6 · i18n da-DK (+10 el locale, +2 la observación del idioma de salida) · revisión post-auditoría 2026-10-01: jobId/stepId en el aviso del idioma de salida · cierre post-auditoría 2026-10-01 (+6 −5, antes 111/10): creatorChat y creatorQuote montan MODEL_SECRETS, y la adaptación de idioma de creatorRun lleva su sistema y `format: 'text'` (entradaDeAdaptacion) ‖ topes del chat (6c13cbc5): + tope de la conversación gratuita 2026-10-14 (+19 −1, antes 204/41; creatorChat, ver chat-limites) · Línea B 2026-10-14 (+47 −18, antes 157/23): el cierre del trabajo es una transición (`cerrarTrabajo`/`cerrarAbandonado`, X3), el abandono cuenta desde el fin del PROCESO, el interruptor del vídeo antes del cupo y la reserva (X2), y lo demo no se cobra (`cobroDelTrabajo`, B4-03) · misión mundo3d (+17 −2, antes 140/21): materialesDeResultado guarda los derechos del modelo que atendió y anota las variantes de UN resultado (y se exporta para probarlo) · C-1 2026-10-05 (+16 −5, antes 124/16): creatorQuote en transacción, solo con el trabajo `planned`, sin reclamo reciente ni reserva · segunda auditoría de cierre 2026-10-01 (+7 −1, antes 117/15): vozSinNarracion antes del vídeo · 0926584 (#9) · 0799ed6 · i18n da-DK (+10 el locale, +2 la observación del idioma de salida) · revisión post-auditoría 2026-10-01: jobId/stepId en el aviso del idioma de salida · cierre post-auditoría 2026-10-01 (+6 −5, antes 111/10): creatorChat y creatorQuote montan MODEL_SECRETS, y la adaptación de idioma de creatorRun lleva su sistema y `format: 'text'` (entradaDeAdaptacion)
    'functions/src/engine/admin.ts': '20\t9', // Ronda 2 M-2 (2026-11-29, encargo del dueño): +6 −5, antes 14/4: el margen de aiSettings no baja de MARGEN_MINIMO (validateSettings lo rechaza) · Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: Línea B 2026-10-14 (+3, antes 11/4): `videoHabilitado` se cambia por setSettings y solo admite true/false · 0ad8500 (#19) · 5e87b80 (FASE 8) · cierre post-auditoría 2026-10-01 (+2 −2, antes 9/2): engineAdmin monta MODEL_SECRETS ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): 0ad8500 (#19) · 5e87b80 (FASE 8) · cierre post-auditoría 2026-10-01 (+2 −2, antes 9/2): engineAdmin monta MODEL_SECRETS
    'functions/src/engine/config.ts': '36\t1', // 8193184 (#20) · misión fal: '3d' entra en la lista de modalidades que ya añadió #20 (no cambia la cifra)
    'functions/src/engine/derechos.ts': '26\t0', // misión mundo3d (nuevo): los derechos de lo que generó una implementación, de los datos de SU modelo; una regla para los tres caminos
    'functions/src/engine/elegibilidad.ts': '240\t0', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: misión gobernanza 2026-10-06 (+2, antes 210/0): el comentario de los grupos dice que un territorio con código propio no está en el catálogo de países (JURISDICTION_UNKNOWN) · misión fal (nuevo): la regla común de elegibilidad —gobierno, revisión, activación y jurisdicción— · misión mundo3d (+17, antes 193/0): `elegibleEnAlgunaJurisdiccion`, para el catálogo y para explicar un «no» ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): Fase 1 jurisdicción 2026-10-07 (+28, antes 212/0): `estadoTerritorial`, los cinco estados territoriales traducidos de la regla común · misión gobernanza 2026-10-06 (+2, antes 210/0): el comentario de los grupos dice que un territorio con código propio no está en el catálogo de países (JURISDICTION_UNKNOWN) · misión fal (nuevo): la regla común de elegibilidad —gobierno, revisión, activación y jurisdicción— · misión mundo3d (+17, antes 193/0): `elegibleEnAlgunaJurisdiccion`, para el catálogo y para explicar un «no»
    'functions/src/engine/errors.ts': '96\t3', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: misión cost accounting 2026-10-06, revisión de calidad (+33, antes 59/2): `costeTrasUnFallo` (H0 #22) se muda aquí desde el router, con la clasificación de errores, para que el ejecutor del Gateway la use sin arrastrar el router, y `tareaEnElProveedor`, el «despachado» en un solo sitio · i18n da-DK: el rechazo de entrada sin «el proveedor» · misión mundo3d (+58 −1, antes 1/1): el motivo PÚBLICO de un NOT_AVAILABLE (cinco, cerrados, con su frase) y lo que nunca sale hacia la app en los detalles de un error ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): simplificación 2026-10-07 (+4 −1, antes 92/2): ACCOUNT_REQUIRED del Guest Gate y los motivos territoriales que pasan al genérico · misión cost accounting 2026-10-06, revisión de calidad (+33, antes 59/2): `costeTrasUnFallo` (H0 #22) se muda aquí desde el router, con la clasificación de errores, para que el ejecutor del Gateway la use sin arrastrar el router, y `tareaEnElProveedor`, el «despachado» en un solo sitio · i18n da-DK: el rechazo de entrada sin «el proveedor» · misión mundo3d (+58 −1, antes 1/1): el motivo PÚBLICO de un NOT_AVAILABLE (cinco, cerrados, con su frase) y lo que nunca sale hacia la app en los detalles de un error
    'functions/src/engine/gateway.ts': '63\t17', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: Línea B 2026-10-14 (+4, antes 59/17): el ejecutor del Core rechaza un vídeo real con el interruptor del vídeo apagado, antes de despachar (X2) · misión cost accounting 2026-10-06, revisión de calidad (+31 −13, antes 28/4): el ejecutor del motor decide el coste de un fallo con el error ORIGINAL (`costeTrasUnFallo`, H0 #22, como despachado si el proveedor ya dio nombre a la tarea), PRIMERO y en un catch que no puede salir sin anotar, y lo anota en el error (`details.costeDelFallo`), para que el conductor lo lea y no lo reconstruya · misión mundo3d (+18 −2, antes 10/2): el ejecutor del Core pregunta la elegibilidad de un modelo territorial CON la jurisdicción de la cuenta (falla cerrado sin ella) · 0ad8500 (#19) · misión fal (+8 −2, antes 2/0): el ejecutor pregunta a la regla común y los ajustes no tocan identidad ni gobierno ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): misión cost accounting 2026-10-06, revisión de calidad (+31 −13, antes 28/4): el ejecutor del motor decide el coste de un fallo con el error ORIGINAL (`costeTrasUnFallo`, H0 #22, como despachado si el proveedor ya dio nombre a la tarea), PRIMERO y en un catch que no puede salir sin anotar, y lo anota en el error (`details.costeDelFallo`), para que el conductor lo lea y no lo reconstruya · misión mundo3d (+18 −2, antes 10/2): el ejecutor del Core pregunta la elegibilidad de un modelo territorial CON la jurisdicción de la cuenta (falla cerrado sin ella) · 0ad8500 (#19) · misión fal (+8 −2, antes 2/0): el ejecutor pregunta a la regla común y los ajustes no tocan identidad ni gobierno
    'functions/src/engine/http.ts': '191\t24', // revisión de seguridad 2026-10-06, urls del Storage (+165 −23, antes 26/1): UNA regla para una dirección del Storage que llega de fuera —host y cubo de Weë, carpeta de la cuenta, reescrita desde piezas comprobadas (`direccionDeLaCuenta`)—, el lector sin segundo intento por HTTP para nada con forma de Storage (`objetoDelStorageDeWee`, `readImage`), lo que falla al leer como entrada inservible (400, coste cero) y la descarga por HTTPS sin seguir redirecciones · 16ca1ae (#3)
    'functions/src/engine/imageMeta.ts': '8\t5', // revisión de seguridad 2026-10-06, urls del Storage (nuevo en el mapa): las medidas de la foto se leen solo del cubo de Weë, con la misma regla que el lector
    'functions/src/engine/index.ts': '3\t1', // misión fal (nuevo en el mapa): la composición conecta la jurisdicción de la cuenta al Router
    'functions/src/engine/jurisdiccion.ts': '62\t0', // misión gobernanza 2026-10-06 (+16, antes 46/0): solo cuenta un país del catálogo de Weë (PAISES_DEL_CATALOGO, del archivo GENERADO shared/paisesDelCatalogo.ts), basta uno fuera para fallar cerrado, y la política del dueño · misión fal (nuevo): el conector de la jurisdicción —el país que declara el Perfil Real, leído en el servidor—
    'functions/src/engine/ledger.ts': '188\t29', // misión cost accounting 2026-10-06 (+169 −27, antes 19/2; la revisión de calidad añadió `sumaDeUnCierre`, la suma pura que comparten el libro de Firestore y el de memoria): `closeAccepted` —cerrar UNA vez, en transacción con su suma al día y con la consulta acotada, la fila de lo que el proveedor ACEPTÓ cuando se sabe cómo acabó—, `cierreDeAceptada` (puro), la suma al día en UN sitio para `close` y `closeAccepted` (`close` cuenta lo mismo que antes), `providerCostStatus: 'estimado'` y el libro en memoria con su uso · harness/fase-2 (H0 #22) · F2-C1 (+7 −1, antes 12/1): el gasto de eval (attribution:'eval') se contabiliza en evalUsage/{día}, no en el tope del usuario
    'functions/src/engine/limits.ts': '169\t14', // misión gobernanza 2026-10-06 (+129 −10, antes 40/4): «5 mundos que salen» — comprobar sin apuntar, el día explícito (mal escrito = error), cada operación anota lo que ocupó en un mapa hermano (`cuentas`) sin cambiar la marca de siempre, una operación contada que no cubre lo pedido es un conflicto, liberar devuelve exactamente eso una vez, y consumir al cancelar con el proveedor trabajando · F1-D (decisión 14) + 5e87b80 (FASE 8) + harness/fase-2 (H0 #22) · misión fal (+2 −1, antes 38/3): cupo diario de la modalidad 3d
    'functions/src/engine/mundo.ts': '12\t0', // misión mundo3d (nuevo): el contrato de world.generate (core/mundo3d) reexportado para los adaptadores, que no importan del Core
    'functions/src/engine/pricing.ts': '18\t3', // Línea B 2026-10-14 (+10 −3, antes 8/0): un resultado demo vale 0 Credits en los dos modos (B4-03) · misión cost accounting 2026-10-06, revisión de calidad (nuevo en el mapa): `tarifaExacta`, ¿lo cotizado es lo que cuesta? (un modelo que cobra por petición), que se pregunta al cotizar y viaja con el trabajo
    'functions/src/engine/promptLanguage.ts': '21\t0', // cierre post-auditoría 2026-10-01 (nuevo en el mapa, +21): SISTEMA_POR_DEFECTO neutro y `pideTextoPlano` (server/prompts-internos)
    'functions/src/engine/providers/claude.ts': '3\t2', // cierre post-auditoría 2026-10-01 (nuevo en el mapa): el sistema por defecto neutro y `format: 'text'` respetado
    'functions/src/engine/providers/deepseek.ts': '3\t2', // cierre post-auditoría 2026-10-01 (nuevo en el mapa): el sistema por defecto neutro y `format: 'text'` respetado
    'functions/src/engine/providers/fal-modelos.ts': '152\t0', // misión gobernanza 2026-10-06 (+5, antes 147/0): Hunyuan World, el territorio no bloqueado pasa a «potencialmente elegible» (resto APPROVED) y su revisión global sigue REVIEW_REQUIRED · misión fal (nuevo): los modelos de fal como DATOS, con su gobierno y sus reglas territoriales · misión mundo3d (+31, antes 116/0): el mapeo de la entrada de Weë a su esquema y el papel del archivo de salida, como datos
    'functions/src/engine/providers/fal.ts': '486\t0', // misión mundo3d FASE 5 (+7, antes 479/0): el nombre de la operación sin «/» (con «:», lo que admite la etiqueta del Core) y el resolutor que sabe pedir parada · misión mundo3d (+55, antes 424/0): la salida por PAPELES (el mundo principal y sus variantes) en la ejecución y en el aviso, y la cola configurable solo a https o a esta máquina · misión fal (nuevo): el adaptador de fal (cola, fotos en línea, avisos firmados, cancelación, reconciliación) · misión mundo3d (+31, antes 393/0): traduce la entrada de Weë con los datos del mapeo y no escribe ningún campo de fal
    'functions/src/engine/providers/gemini.ts': '4\t2', // cierre post-auditoría 2026-10-01 (nuevo en el mapa): el sistema por defecto neutro y `format: 'text'` respetado
    'functions/src/engine/providers/openai.ts': '3\t2', // cierre post-auditoría 2026-10-01 (nuevo en el mapa): el sistema por defecto neutro y `format: 'text'` respetado
    'functions/src/engine/providers/seedance.ts': '261\t48', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: F1-D (ficha 6) + 8a9f098 (#21) ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): Fase 1 jurisdicción 2026-10-07 (+24 −4): TERRITORIO_DE_SEEDANCE (US, IN, CN) y `territorio` en sus cuatro modelos · corrección P0 Seedance 2026-10-07 (antes 33/19 → 237/44): neutralizarParametrosEnLinea (el texto no puede llevar --rs/--rt/--dur/--wm…) y peticionEfectivaDeSeedance, la única verdad del cuerpo y del precio · F1-D (ficha 6) + 8a9f098 (#21)
    'functions/src/engine/registry.ts': '31\t2', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: Línea B 2026-10-14 (+2, antes 29/2): `videoHabilitado: false` por defecto (X2) · misión mundo3d (+12 −1, antes 17/1): RESOLUTORES_DE_ESTADO, quién sabe preguntarle a cada proveedor (Seedance y fal), junto a los adaptadores · 0ad8500 (#19) · misión fal (+15 −1, antes 2/0): fal en ADAPTERS (apagado), la cadena de world.generate y el plazo de la modalidad 3d ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): misión mundo3d (+12 −1, antes 17/1): RESOLUTORES_DE_ESTADO, quién sabe preguntarle a cada proveedor (Seedance y fal), junto a los adaptadores · 0ad8500 (#19) · misión fal (+15 −1, antes 2/0): fal en ADAPTERS (apagado), la cadena de world.generate y el plazo de la modalidad 3d
    'functions/src/engine/router.ts': '128\t25', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: Línea B 2026-10-14 (+2, antes 126/25): con el vídeo apagado ningún proveedor REAL de vídeo entra en la cadena (X2) · misión cost accounting 2026-10-06, revisión de calidad (−18, antes 144/25): `costeTrasUnFallo` se muda a engine/errors.ts y el router la reexporta · misión mundo3d (+22 −12, antes 122/13): cada descarte con su CAUSA y, si es territorial, si en otra jurisdicción valdría; NOT_AVAILABLE con su motivo público en vez de «inténtalo más tarde» · 0ad8500 (#19) · 5e87b80 (FASE 8) · i18n da-DK · harness/fase-2 (H0 #22) · cierre post-auditoría 2026-10-01 · F2-C1 (+2, antes 57/4) · misión fal (+63 −9, antes 59/4): la elegibilidad con las jurisdicciones de la operación —de la petición o de la cuenta, solo si algún modelo las necesita—, el descarte con su escalón y su modelo, NOT_AVAILABLE «sin_modelo_elegible» y la decisión al libro (auditoría) ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): misión cost accounting 2026-10-06, revisión de calidad (−18, antes 144/25): `costeTrasUnFallo` se muda a engine/errors.ts y el router la reexporta · misión mundo3d (+22 −12, antes 122/13): cada descarte con su CAUSA y, si es territorial, si en otra jurisdicción valdría; NOT_AVAILABLE con su motivo público en vez de «inténtalo más tarde» · 0ad8500 (#19) · 5e87b80 (FASE 8) · i18n da-DK · harness/fase-2 (H0 #22) · cierre post-auditoría 2026-10-01 · F2-C1 (+2, antes 57/4) · misión fal (+63 −9, antes 59/4): la elegibilidad con las jurisdicciones de la operación —de la petición o de la cuenta, solo si algún modelo las necesita—, el descarte con su escalón y su modelo, NOT_AVAILABLE «sin_modelo_elegible» y la decisión al libro (auditoría)
    'functions/src/engine/sanitize.ts': '31\t5', // Gran Motor S2 (2026-10-16, rama gran-motor/s2-pagos-sanitize; nuevo en el mapa): el parche de A (docs/GRAN-MOTOR-A-sanitize.patch: JSON con comillas escapadas, URL firmadas X-Goog/X-Amz/X-Tos/sig, refresh/id/session_token, PEM) más token/sig/signature sueltos, usuario:clave en una URL y correos (F-03). Solo el saneador: ni proveedor, ni cadena. Pruebas: sanitize-huecos, logs-sin-secretos
    'functions/src/engine/types.ts': '233\t3', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: Línea B 2026-10-14 (+14, antes 219/3): `EngineSettings.videoHabilitado`, el interruptor del vídeo (X2) · misión cost accounting 2026-10-06 (+7, antes 212/3): `providerCostStatus` y `providerCostEstimated` declarados en la fila del libro · misión mundo3d (+63, antes 149/3): la causa de un descarte del Router (+18) y el papel de un archivo de salida, las variantes de un resultado y el origen de un campo del proveedor en la entrada de Weë · 0ad8500 (#19) · 5e87b80 (FASE 8) · F2-C1 (+10, antes 19/0) · misión fal (+120 −3, antes 29/0): gobierno y territorio del modelo, escalones de elegibilidad, jurisdicciones de la operación, la decisión en el libro, modalidad 3d ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): misión cost accounting 2026-10-06 (+7, antes 212/3): `providerCostStatus` y `providerCostEstimated` declarados en la fila del libro · misión mundo3d (+63, antes 149/3): la causa de un descarte del Router (+18) y el papel de un archivo de salida, las variantes de un resultado y el origen de un campo del proveedor en la entrada de Weë · 0ad8500 (#19) · 5e87b80 (FASE 8) · F2-C1 (+10, antes 19/0) · misión fal (+120 −3, antes 29/0): gobierno y territorio del modelo, escalones de elegibilidad, jurisdicciones de la operación, la decisión en el libro, modalidad 3d
    'functions/src/engine/verification.ts': '8\t0', // misión fal (nuevo en el mapa): la ficha de fal, documentada y sin verificar con la API real
    'functions/src/engine/video.ts': '60\t6', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: Línea B 2026-10-14 (nuevo en el mapa): el interruptor del vídeo (`videoApagado`, `hayVideoReal`, `asegurarVideoPermitido`) y su comprobación en `videoEngine.generate`, antes de cualquier proveedor (X2) ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): corrección P0 Seedance 2026-10-07 (nuevo en el mapa): el modelo ya no lo eligen palabras del prompt; videoParamsForQuote; el motor acepta el `normalizado` ya cotizado
    'functions/src/engine/webhooks.ts': '38\t14', // 8a9f098 (#21)
    'functions/src/generateAvatar.ts': '155\t17', // Consolidación W0 2026-11-06 (las dos partes sobre la misma base) — Línea B / Gran Motor: Gran Motor P 2026-10-16 (parche del propietario, origen S2; +3 −2, antes 132/15): import de sanitizeForLog y los dos registros de fallo del avatar saneados · a5f6f99 (#11) · 0ad8500 (#19) · 0799ed6 · revisión post-auditoría 2026-10-01: reservas abandonadas del avatar (money/reserva-colgada-avatar) · cierre post-auditoría 2026-10-01 (+3 −3, antes 129/12): el avatar monta AVATAR_SECRETS (solo Gemini) ‖ p0 (edad, invitado, jurisdicción, P0 Seedance): simplificación definitiva 2026-10-07 (+15, antes 137/15): la cuenta Weë válida (autenticada + enrolada) en lugar de la edad, su comentario y sus imports · edad mínima 18 (+5, antes 132/15): la puerta elegibilidadDeCuenta en las dos callables, su comentario y su import · a5f6f99 (#11) · 0ad8500 (#19) · 0799ed6 · revisión post-auditoría 2026-10-01: reservas abandonadas del avatar (money/reserva-colgada-avatar) · cierre post-auditoría 2026-10-01 (+3 −3, antes 129/12): el avatar monta AVATAR_SECRETS (solo Gemini)
  };
  /*
   * Y la integración i18n da-DK (rama i18n/da-dk, 2026-10-01), también por nombre y tamaño: el locale de la app viaja
   * con creatorChat y creatorRun para que los pasos de texto escriban en el idioma de la persona (+10 en
   * creator/index.ts, ni una línea del reclamo, del cobro ni del vídeo), y dos errores del motor dejan de nombrar a
   * «el proveedor» (una línea en errors.ts y otra en router.ts, solo el texto).
   */
  const movidos = git(`diff --numstat ${ANTES} -- functions/src/engine functions/src/creator/index.ts functions/src/creator/credits.ts functions/src/generateAvatar.ts`)
    .trim().split('\n').filter(Boolean).map((l) => l.split('\t')).map(([mas, menos, f]) => [f, `${mas}\t${menos}`]);
  /*
   * PR #50 (2026-11-27): lo que cambia o entra en el motor desde la consolidación W0, archivo por archivo y con su decisión.
   * Sustituye la cifra del mapa de arriba (o la añade, si es nuevo); el resto del mapa se exige igual. Mismo detalle en puente E4.
   */
  const DEL_PR50_EN_EL_MOTOR = {
    'functions/src/creator/index.ts': '352\t94', // WeëAI sencillo (2026-11-23, decisión del dueño; +34 −4, antes 318/90): creatorQuote cotiza SIN trabajo y los presets se validan con `preguntasDe` — nada de creatorRun, del reclamo ni del cobro (igual en puente F4)
    'functions/src/engine/capacidadesDeVideo.ts': '29\t0', // porte de Filmmaker (69032159, 2026-11-18): `generateVideo` capacidades devuelve las opciones por modelo
    'functions/src/engine/embeddings.ts': '189\t0', // embeddings de BytePlus (2026-11-23, en 88dd9ec0): desactivados y fuera de las cadenas
    'functions/src/engine/http.ts': '302\t24', // + `fetchText` (motores de contenido, d4cb7f02), `putBytes` (subida a WaveSpeed de WITE, ad9b4b05) y `direccionDeLaPagina` (WeëPages); la regla del Storage, igual (urls-del-storage); + L2 (2026-12-13, endurecimiento antes de WITE): fetchText con redirect manual, ≤ 3 saltos y solo hosts permitidos (+32)
    'functions/src/engine/preferenciasDeModelo.ts': '69\t0', // porte de Filmmaker (61703602): modelo, variantes y semilla validados contra CapacidadesDeModelo
    'functions/src/engine/providers/byteplusActivos.ts': '154\t0', // WITE (208d453b): la biblioteca de activos de persona real de BytePlus, llavero dormido
    'functions/src/engine/providers/byteplusEmbedding.ts': '137\t0', // embeddings de BytePlus (2026-11-23): adaptador desactivado
    'functions/src/engine/providers/byteplusText.ts': '215\t0', // byteplus-text (2026-11-23): un proveedor, un adaptador y sus dos modelos Seed, desactivado y fuera de las cadenas
    'functions/src/engine/providers/deepseek.ts': '109\t3', // leer documentos de Filmmaker (2fa12fac: subir/borrar fichero, techo) y `leerDocumentoDeEntrada` (PR #50: el `readImage` pasa de creator/documentos al adaptador)
    'functions/src/engine/providers/seedance-capacidades.ts': '105\t0', // contrato D1 de Filmmaker (7552a2a8): lo que acepta cada modelo Seedance
    'functions/src/engine/providers/seedance.ts': '316\t49', // porte de Filmmaker (D1, 30 s con 2.5, parada 9ae79912) y WITE (edición con `ratio: adaptive`, 208d453b)
    'functions/src/engine/providers/seedream.ts': '16\t9', // WITE (208d453b): Seedream multi-imagen para «Transforma tu foto»
    'functions/src/engine/providers/wavespeed.ts': '169\t0', // WITE (ad9b4b05, 208d453b): la única excepción a «vídeo solo Seedance», fuera de toda cadena y solo por su nombre
    'functions/src/engine/registry.ts': '53\t3', // los adaptadores y modelos de byteplus-text, embeddings y wavespeed (ninguno en una cadena por defecto) · regla del doble (2026-11-28, +2 −1, antes 51/2): `margin: 1` por defecto, el precio es el doble del coste
    'functions/src/engine/router.ts': '160\t26', // `rutaPropia`/`prefsConRutaPropia` (88dd9ec0): la ruta `aiRouting/{routeKey}` de la autonomía del personaje (docs/AUTONOMIA.md)
    'functions/src/engine/types.ts': '239\t3', // `RoutingPrefs.routeKey`, de la misma ruta propia
    'functions/src/engine/verification.ts': '32\t0', // las fichas de los proveedores nuevos, documentadas y sin verificar con la API real
  };
  /*
   * REVISIÓN DE PRECIOS 2× (2026-12-14, encargo del dueño: precio = 2 × coste real con fuente oficial; rama credits/precios-2x,
   * PRECIOS-2X.md). Solo tablas de coste y a quién se cobra, nada del sondeo, del reclamo, del cobro ni del vídeo:
   */
  const DE_LA_REVISION_2X = {
    'functions/src/engine/providers/elevenlabs.ts': '5\t4', // tarifas oficiales nuevas: v3 y Multilingual v2 0.10 → 0.08, Flash 0.05 → 0.04 (+2 de comentario con la fuente)
    'functions/src/engine/providers/seedance.ts': '332\t51', // la serie 2.0 a 480p 16:9 cotiza 864×496, lo que cuadra con los ejemplos oficiales (+16 −2, antes 316/49)
    'functions/src/generateAvatar.ts': '162\t18', // la foto con tu avatar (Nano Banana Pro) se cobra con `wee_avatar`, no con `ai_image_enhance` (+7 −1, antes 155/17)
  };
  const MOTOR_ESPERADO = Object.fromEntries(Object.entries({ ...MOTOR_F1D_Y_HARNESS, ...DEL_PR50_EN_EL_MOTOR, ...DE_LA_REVISION_2X }).sort(([a], [b]) => (a < b ? -1 : 1)));
  check('H2) y lo que la sostiene tampoco se movió: sondeo, adaptador, router, motor de vídeo, libro, creatorRun — salvo las dos piezas nominales de F1-D, los arreglos del Harness y lo nombrado del PR #50, del tamaño exacto',
    JSON.stringify(Object.fromEntries(movidos)) === JSON.stringify(MOTOR_ESPERADO) && Object.keys(MOTOR_F1D).every((f) => f in MOTOR_F1D_Y_HARNESS),
    JSON.stringify(Object.fromEntries(movidos)));
  /*
   * Del Core, solo la misión fal (2026-10-05), por nombre y tamaño: world.generate y la modalidad 3d, el material
   * `world` y sus derechos, el núcleo 3D (escena3d, nuevo) y su contrato, el tipo `aggregator` del registro, los dos
   * tipos de resultado y la modalidad en el Router (job-queue 63fal). Aditivo: ningún contrato sube de versión.
   */
  /*
   * + misión mundo3d (2026-10-05): el contrato canónico de world.generate (mundo3d, nuevo), su versión en contracts (+6),
   * su exportación (index +1) y la forma de un id del núcleo 3D exportada para reutilizarla (escena3d +1).
   */
  /* + misión mundo3d FASE 5: capability.ts +2 (un mundo es 3D también para el Core: `world: '3d'` en MODALIDAD_DE_FAMILIA), y
     mundo3d.ts +15 (364 → 379): los derechos VISIBLES que la puerta le cuenta a la app, sin las licencias que nombran al modelo. */
  /* + misión gobernanza (2026-10-06): mundo3d.ts +1 (379 → 380), el comentario de los derechos visibles dice lo que decidió el dueño. */
  const CORE_DE_LA_MISION_FAL = '6\t2\tfunctions/src/core/capability.ts|44\t2\tfunctions/src/core/content/asset.ts|12\t0\tfunctions/src/core/contracts.ts'
    + '|217\t0\tfunctions/src/core/escena3d.ts|2\t0\tfunctions/src/core/index.ts|380\t0\tfunctions/src/core/mundo3d.ts|2\t1\tfunctions/src/core/provider.ts'
    + '|6\t0\tfunctions/src/core/registry/capabilities.ts|6\t2\tfunctions/src/core/registry/types.ts|2\t2\tfunctions/src/core/router.ts';
  /*
   * + ciclo de vida 3D (2026-10-05), por nombre y tamaño: el linaje del material (`core/content/linaje.ts`, nuevo, puro y
   * sin conectar) y su línea de exportación en la puerta del Content Core. Ningún contrato sube de versión.
   */
  const CORE_DEL_CICLO_DE_VIDA_3D = '3\t0\tfunctions/src/core/content/index.ts|651\t0\tfunctions/src/core/content/linaje.ts';
  /* Las dos listas juntas, en el orden en que las da git: por ruta. */
  /* + F-06 (2026-10-14): backup.ts +2 (`creditAccounts` CRITICAL y su relación `uid → users`). */
  /* + Gran Motor B (2026-10-16, f8a377b6): core/brain.ts +24 −1 (B-1 una respuesta sin texto no se entrega ni se cobra · B-2 la marca en medio no pega palabras). Una sola vez, exacta; ningún contrato sube de versión. Prueba: gran-motor-b-planner. */
  const CORE_DE_GRAN_MOTOR_B = '24\t1\tfunctions/src/core/brain.ts';
  /* + Guest AI Gate (2026-10-07): core/errors.ts +2, el código nuevo del motor ACCOUNT_REQUIRED tiene destino en el Core (AUTH_ERROR, core-contracts 44). Aditivo; ningún contrato sube de versión. */
  const CORE_DEL_GUEST_GATE = '2\t0\tfunctions/src/core/errors.ts';
  /* + reanclaje pre-commit (2026-10-07, autorizado): core/backup.ts +5, publicProfiles clasificada DERIVED (seguridad de users). Solo una entrada de datos. */
  /* + Consolidación W0 (2026-11-06): core/backup.ts lo tocan las dos partes —F-06 (+2, creditAccounts) y la seguridad de users (+5, publicProfiles)—: 7/0, una sola línea de numstat. */
  const CORE_DE_LA_F06_Y_LA_SEGURIDAD_DE_USERS = '7\t0\tfunctions/src/core/backup.ts';
  /*
   * PR #50 (2026-11-27), del Core y por nombre y tamaño (mismo detalle en puente F3): la misión de cierre del Algorithm
   * Engine (1.12; los veintiún archivos de core/algorithm, su nota en contracts.ts 12/0 → 66/1 e index.ts 2/0 → 12/8), los
   * alter egos (account-identity.ts 304/10, identity.ts 33/5) y el contrato D1 de Filmmaker (model-capability.ts, 364/0).
   * Y F1-A/productions, solo los ocho archivos del porte de Filmmaker (2026-11-18).
   */
  /* + moderación (2026-11-28, decisión del dueño): 14 motivos de reporte y «No quiero ver esto» en el contrato, 12/2. */
  /* + número de cuenta de doce dígitos (2026-11-28, decisión del dueño; docs/IDENTITY.md § 3): account-identity.ts 304/10 → 503/45 (forma 12 = base 10 + posición 2,
   *   sorteo de 5 bytes, lectura del de nueve, numeroDeEntidad, tope 99, el primer Perfil Weë en la 02 y la ficha interna); identity.ts 33/5 → 37/9 (tres
   *   comentarios); core/financial/account.ts, intacto (su comentario se revirtió: contrato financiero cerrado, job-queue 63). */
  const CORE_DEL_PR50 = ['503\t45\tfunctions/src/core/account-identity.ts', '37\t9\tfunctions/src/core/identity.ts','364\t0\tfunctions/src/core/model-capability.ts', '12\t2\tfunctions/src/core/moderation.ts',
    ...['332\t13\tauthority', '0\t3\tbudget', '10\t4\tcapability', '42\t11\tcontext-engine', '12\t26\tdecision-engine', '3\t0\tdecision',
      '6\t0\tdecomposition-engine', '0\t3\tdecomposition', '6\t5\tfeedback', '16\t9\tindex', '146\t17\tintegration-cycle', '33\t18\tintegration', '4\t2\tlearning',
      '3\t2\tobjective', '7\t5\toptimization-engine', '7\t7\tparallelization-engine', '2\t2\tscoring', '2\t1\tstrategy', '2\t0\tvalue', '40\t8\tverification-engine',
      '17\t3\tverification'].map((l) => l.replace(/\t([\w-]+)$/, '\tfunctions/src/core/algorithm/$1.ts'))];
  const coreEsperado = [...CORE_DE_LA_MISION_FAL.replace('12\t0\tfunctions/src/core/contracts.ts', '66\t1\tfunctions/src/core/contracts.ts').replace('2\t0\tfunctions/src/core/index.ts', '12\t8\tfunctions/src/core/index.ts').split('|'),
    ...CORE_DEL_CICLO_DE_VIDA_3D.split('|'), CORE_DE_LA_F06_Y_LA_SEGURIDAD_DE_USERS, CORE_DE_GRAN_MOTOR_B, CORE_DEL_GUEST_GATE, ...CORE_DEL_PR50]
    .sort((a, b) => (a.split('\t')[2] < b.split('\t')[2] ? -1 : 1)).join('|');
  const FILMMAKER_DEL_PORTE = ['filmmaker/modelo', 'filmmaker/operaciones', 'filmmaker/requisitos', 'filmmaker/validacion', 'productions/index',
    'productions/preferenciasAlGuardar', 'productions/puerta', 'productions/referenciasAlCrear'].map((m) => `functions/src/${m}.ts`).join('\n');
  check('H3) F1-A y productions, solo con el porte de Filmmaker; y del Core, solo la misión fal, el linaje del ciclo de vida 3D y lo nombrado del PR #50, del tamaño exacto',
    git(`diff --name-only ${ANTES} -- functions/src/filmmaker functions/src/productions`).trim().replace(/\r/g, '') === FILMMAKER_DEL_PORTE
    && git(`diff --numstat ${ANTES} -- functions/src/core`).trim().split('\n').map((l) => l.replace(/\r$/, '')).join('|') === coreEsperado,
    git(`diff --numstat ${ANTES} -- functions/src/core`).trim().split('\n').join('|'));
}

console.log('\n── I · El cliente: ACCEPTED, con claves que ya existen ──');
{
  const SERVICIO = leer('services/videoService.ts');
  check('I1) el servicio entiende ACCEPTED: trabajo, petición, sin URL ni progreso inventados',
    /status: 'ACCEPTED';/.test(SERVICIO) && /jobId: string \| null;/.test(SERVICIO) && /requestId: string;/.test(SERVICIO) && /url: null;/.test(SERVICIO)
    && !/progress|porcentaje|percent/i.test(sinComentarios(SERVICIO)));
  check('I2) y devuelve la petición con la que se pidió, no una inventada', /return result\.data\.status === 'ACCEPTED' \? \{ \.\.\.result\.data, requestId \} : result\.data;/.test(SERVICIO));
  /*
   * Los diccionarios salen del REGISTRO (`i18n/idiomas.ts`), como en f1d-cliente M3b, y no de una lista escrita aquí
   * (cierre post-auditoría 2026-10-01): la lista a mano eran los once de cuando se escribió y el registro ya tiene
   * dieciséis. Uno por idioma ofrecido (`listo`) y uno más por cada variante con diccionario propio (la que cubre el
   * código base del idioma ES ese diccionario). Tienen que ser EXACTAMENTE las carpetas de `i18n/textos`, y los once
   * de antes siguen dentro: la lista solo puede crecer con el registro, nunca quedarse corta ni encoger.
   */
  const { IDIOMAS: REGISTRO } = crearCargador()('i18n/idiomas.ts');
  const IDIOMAS = REGISTRO.filter((i) => i.listo)
    .flatMap((i) => [i.codigo, ...(i.variantes || []).filter((v) => !v.cubre.includes(i.codigo)).map((v) => v.locale)]);
  const LOS_ONCE_DE_ANTES = ['es', 'en', 'pt', 'pt-PT', 'de', 'fr', 'it', 'ko', 'ru', 'zh', 'zh-TW'];
  const carpetas = fs.readdirSync(path.resolve(RAIZ, 'i18n/textos'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  check('I3a) los diccionarios, contados del registro, son exactamente las carpetas de i18n/textos, y los once de antes siguen ahí',
    JSON.stringify([...IDIOMAS].sort()) === JSON.stringify([...carpetas].sort()) && LOS_ONCE_DE_ANTES.every((l) => IDIOMAS.includes(l)),
    `registro: ${IDIOMAS.join(',')} · carpetas: ${carpetas.join(',')}`);
  const faltan = IDIOMAS.filter((l) => !/progressWorking:/.test(leer(`i18n/textos/${l}/creaciones.ts`)) || !/progressFindLater:/.test(leer(`i18n/textos/${l}/creaciones.ts`)));
  check(`I3) «en proceso» se dice con las claves del progreso que ya están en los ${IDIOMAS.length} diccionarios del registro: ninguna nueva, ninguna duplicada`,
    faltan.length === 0 && /creaciones\.progressWorking/.test(SERVICIO) && /creaciones\.progressFindLater/.test(SERVICIO), faltan.join(', ') || `los ${IDIOMAS.length}`);
}

check('esta suite está en la cadena de `npm test`', /video-asincrono\.test\.mjs/.test(leer('functions/package.json')));

console.log(failures ? `\n✘ ${failures} fallos` : '\n✔ todo bien');
process.exit(failures ? 1 : 0);

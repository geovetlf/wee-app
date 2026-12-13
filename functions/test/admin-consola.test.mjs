/**
 * LA CONSOLA v2: `consolaAdmin` (dinero, gasto de IA, comunidad, puertas, moderación) y los cambios de `accountsAdmin`.
 *
 *   node test/admin-consola.test.mjs        (después de `npm run build`: usa lib/)
 *
 * Firestore en memoria (con subcolecciones, `count()`, rangos, transacciones que se aplican enteras o no se aplican).
 * Vigila:
 *   A · la matriz: el rol `moderation` modera contenido y nada más; suspender, bloquear y revelar caras, solo el dueño;
 *   B · autorización de cada acción: sin sesión, sin permiso, con permiso;
 *   C · dinero: totales, compras por proveedor del mes, reservas; «otorgados» aparte; nada se escribe;
 *   D · gasto de IA por cuenta de proveedor y proyección; saldos sin red;
 *   E · comunidad: solo agregados, sin identificadores;
 *   F · las dos caras: buscar no revela; perfil enseña una; revelar exige dueño + motivo y queda en adminAudit con él;
 *   G · el catálogo de 14 motivos, gravedades y plazos;
 *   H · cola y caso: orden por gravedad y plazo, seudónimos, sin cuentas;
 *   I · decidir: reportes, contenido, falta, autolesiones sin falta, 3.ª falta exige suspender, auditoría en la misma
 *       transacción (si no se puede escribir, no se decide nada);
 *   J · IA de moderación: con la puerta cerrada no se llama a nada; nunca imágenes en lo crítico de menores;
 *   K · puertas de configuración.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(here, '../..');
const require = createRequire(import.meta.url);
const lib = (p) => require(path.resolve(here, '../lib', p));
const leer = (p) => fs.readFileSync(path.join(RAIZ, p), 'utf8');

let failures = 0;
const check = (name, cond, extra = '') => {
  if (!cond) failures++;
  console.log(`${cond ? '✔' : '✘'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const { FieldPath, Timestamp } = require(path.resolve(here, '../node_modules/firebase-admin/lib/firestore/index.js'));

/* ── Firestore en memoria ─────────────────────────────────────────────────── */
const crearDb = (semilla = {}) => {
  /** ruta de colección → Map(id → datos) */
  const datos = new Map();
  for (const [c, docs] of Object.entries(semilla)) datos.set(c, new Map(Object.entries(docs)));
  const escrituras = [];
  let contador = 0;
  const col = (c) => { if (!datos.has(c)) datos.set(c, new Map()); return datos.get(c); };
  const apuntar = (c) => { const raiz = c.split('/')[0]; db.lecturasDe[raiz] = (db.lecturasDe[raiz] ?? 0) + 1; };
  const valorDe = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v);
  const campo = (d, ruta) => String(ruta).split('.').reduce((o, k) => (o == null ? undefined : o[k]), d);
  const esId = (f) => f instanceof FieldPath || String(f) === '__name__' || f?.isEqual?.(FieldPath.documentId());
  const refDoc = (c, id) => ({
    id, path: `${c}/${id}`, __ref: true, c,
    get: async () => { apuntar(c); return snapDoc(c, id); },
    collection: (sub) => colRef(`${c}/${id}/${sub}`),
    set: async (d, o) => { escrituras.push({ c, id, op: 'set' }); aplicarSet(c, id, d, o); },
    create: async (d) => {
      if (c === 'adminAudit' && db.fallarAuditoria) throw new Error('firestore caído');
      if (col(c).has(id)) throw new Error('ya existe');
      escrituras.push({ c, id, op: 'create' }); col(c).set(id, d);
    },
    update: async () => { escrituras.push({ c, id, op: 'update' }); },
    delete: async () => { escrituras.push({ c, id, op: 'delete' }); },
  });
  const snapDoc = (c, id) => { const d = col(c).get(id); return { id, exists: d !== undefined, data: () => (d === undefined ? undefined : structuredCloneSafe(d)), ref: refDoc(c, id) }; };
  const structuredCloneSafe = (d) => d;
  const aplicarSet = (c, id, d, o) => {
    const antes = col(c).get(id) ?? {};
    if (o?.mergeFields) { const n = { ...antes }; for (const k of o.mergeFields) n[k] = d[k]; col(c).set(id, n); }
    else if (o?.merge) {
      const fusion = (a, b) => { const r = { ...a }; for (const [k, v] of Object.entries(b)) r[k] = v && typeof v === 'object' && !Array.isArray(v) && typeof v.toMillis !== 'function' && a?.[k] && typeof a[k] === 'object' ? fusion(a[k], v) : v; return r; };
      col(c).set(id, fusion(antes, d));
    } else col(c).set(id, d);
  };
  const consulta = (c, filtros = [], orden = [], tope = Infinity, desde = null) => {
    const q = {
      __query: true, c,
      where: (f, op, v) => consulta(c, [...filtros, { f, op, v }], orden, tope, desde),
      orderBy: (f, dir = 'asc') => consulta(c, filtros, [...orden, { f, dir }], tope, desde),
      limit: (n) => consulta(c, filtros, orden, n, desde),
      startAfter: (cur) => consulta(c, filtros, orden, tope, cur),
      select: () => q,
      count: () => ({ get: async () => { db.conteos++; const s = await consulta(c, filtros, orden, Infinity, desde).get(); return { data: () => ({ count: s.size }) }; } }),
      async get() {
        db.lecturas++;
        apuntar(c);
        let filas = [...col(c).entries()].filter(([id, d]) => filtros.every(({ f, op, v }) => {
          const a = esId(f) ? id : valorDe(campo(d, f)); const b = valorDe(v);
          if (a === undefined) return false;
          return op === '==' ? a === b : op === 'in' ? Array.isArray(v) && v.includes(a) : op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : op === '>=' ? a >= b : false;
        }));
        for (const o of [...orden].reverse()) {
          filas = filas.sort(([ia, a], [ib, b]) => {
            const x = esId(o.f) ? ia : valorDe(campo(a, o.f)); const y = esId(o.f) ? ib : valorDe(campo(b, o.f));
            return (x < y ? -1 : x > y ? 1 : 0) * (o.dir === 'desc' ? -1 : 1);
          });
        }
        if (desde) { const i = filas.findIndex(([id]) => id === (typeof desde === 'string' ? desde : desde.id)); filas = filas.slice(i + 1); }
        filas = filas.slice(0, tope);
        return { size: filas.length, empty: filas.length === 0, docs: filas.map(([id]) => snapDoc(c, id)) };
      },
    };
    return q;
  };
  const colRef = (c) => ({ ...consulta(c), doc: (id) => refDoc(c, id ?? `auto_${++contador}`) });
  const db = {
    escrituras, datos, col, lecturas: 0, conteos: 0, fallarAuditoria: false, lecturasDe: {},
    collection: (c) => colRef(c),
    getAll: async (...refs) => Promise.all(refs.map((x) => x.get())),
    async runTransaction(fn) {
      const ops = [];
      const tx = {
        get: async (x) => (x.__query ? x.get() : x.get()),
        set: (ref, d, o) => { ops.push({ op: 'set', ref, d, o }); return tx; },
        create: (ref, d) => { ops.push({ op: 'create', ref, d }); return tx; },
        update: (ref, d) => { ops.push({ op: 'update', ref, d }); return tx; },
      };
      const r = await fn(tx);
      /* Todo o nada: primero se comprueba, después se aplica. */
      for (const o of ops) {
        if (o.op === 'create' && col(o.ref.c).has(o.ref.id)) throw new Error('ya existe');
        if (o.op === 'create' && o.ref.c === 'adminAudit' && db.fallarAuditoria) throw new Error('firestore caído');
      }
      for (const o of ops) {
        escrituras.push({ c: o.ref.c, id: o.ref.id, op: o.op, tx: true });
        if (o.op === 'create') col(o.ref.c).set(o.ref.id, o.d);
        else aplicarSet(o.ref.c, o.ref.id, o.d, o.o);
      }
      return r;
    },
  };
  return db;
};

const { crearAuditoria } = lib('admin/auditoria.js');
const { atenderConsola, ACCIONES_DE_CONSOLA } = lib('admin/consola/index.js');
const { atenderCuentas } = lib('admin/index.js');
const { crearLecturas } = lib('admin/lecturas.js');
const { crearDinero } = lib('admin/consola/dinero.js');
const { crearIa, proyectar, diasDelMes } = lib('admin/consola/ia.js');
const { crearComunidad } = lib('admin/consola/comunidad.js');
const { crearConfig } = lib('admin/consola/config.js');
const { crearCuentas } = lib('admin/consola/cuentas.js');
const { crearModeracionDeConsola, VEDADAS_AL_SUSPENDER } = lib('admin/consola/moderacion.js');
const { ADAPTADORES_DE_SALDO, cuentaDeProveedor } = lib('admin/consola/saldos.js');
const CAT = lib('admin/consola/catalogoDeModeracion.js');
const P = lib('admin/permisos.js');
const { exigirAccionSensible, accesoDeConsola, crearRegistroDeAccesos } = lib('admin/autorizacion.js');
const { avisosDeAcceso } = await import(new URL('../../ops/admin/asignar-owner.mjs', import.meta.url));
const { crearLimiteDeRevelaciones, topeDeRevelaciones, crearLimiteDeRecalculo, topesDeRecalculo } = lib('admin/consola/limites.js');
const { calcularDia, calcularTotales, horasEntreTotalesCompletos } = lib('admin/consola/estadisticas.js');
const { techosDeDinero } = lib('admin/consola/dinero.js');
const { leerConsultaDeAuditoria } = lib('admin/index.js');
const suma = (m) => Object.values(m).reduce((a, n) => a + n, 0);
/* Las pruebas corren «en el emulador de un proyecto demo»: el segundo factor no se exige (se prueba aparte, en R). */
process.env.GCLOUD_PROJECT = 'demo-prueba';
process.env.FUNCTIONS_EMULATOR = 'true';

const T0_S = Date.UTC(2027, 0, 15, 12, 0, 0) / 1000;
/* A la consola se entra con Google (puerta de la consola, 2026-11-29). */
const OWNER = { uid: 'duena', token: { admin: true, weeRole: 'owner', auth_time: T0_S - 60, firebase: { sign_in_provider: 'google.com' } } };
const MODERADOR = { uid: 'moder1', token: { admin: true, weeRole: 'moderation', auth_time: T0_S - 60, firebase: { sign_in_provider: 'google.com' } } };
const SOPORTE = { uid: 'soporte1', token: { admin: true, weeRole: 'support', firebase: { sign_in_provider: 'google.com' } } };
const FINANZAS = { uid: 'fin1', token: { admin: true, weeRole: 'finance', firebase: { sign_in_provider: 'google.com' } } };
const OPERACIONES = { uid: 'ops1', token: { admin: true, weeRole: 'operations', firebase: { sign_in_provider: 'google.com' } } };
const NORMAL = { uid: 'persona', token: {} };

/* 2027-01-15 12:00 UTC */
const T0 = Date.UTC(2027, 0, 15, 12, 0, 0);
const H = 3_600_000;
const D = 24 * H;
const ts = (ms) => Timestamp.fromMillis(ms);

const SEMILLA = () => ({
  creditStats: {
    global: { totalPurchased: 5000, totalGranted: 7200, totalSpent: 3100, totalRefunded: 120, circulating: 9000, revenueUsd: 50 },
    'daily_2027-01-15': { totalPurchased: 500, totalSpent: 90, totalRefunded: 10, revenueUsd: 5 },
    'daily_2027-01-10': { totalPurchased: 1000, totalSpent: 200 },
  },
  creditTransactions: {
    purchase_g1: { userId: 'cuentaA', type: 'purchase', source: 'google', amount: 500, status: 'COMPLETED', createdAt: ts(T0 - 2 * D) },
    purchase_g2: { userId: 'cuentaB', type: 'purchase', source: 'google', amount: 1000, status: 'COMPLETED', createdAt: ts(T0 - 3 * D), meta: { amountUsd: 9.99 } },
    purchase_a1: { userId: 'cuentaC', type: 'purchase', source: 'apple', amount: 500, status: 'COMPLETED', createdAt: ts(T0 - D) },
    purchase_m1: { userId: 'cuentaD', type: 'purchase', source: 'mercadopago', amount: 2000, status: 'COMPLETED', createdAt: ts(T0 - 5 * D) },
    purchase_viejo: { userId: 'cuentaE', type: 'purchase', source: 'apple', amount: 500, status: 'COMPLETED', createdAt: ts(Date.UTC(2026, 11, 20)) },
    purchase_fallida: { userId: 'cuentaE', type: 'purchase', source: 'google', amount: 500, status: 'FAILED', createdAt: ts(T0 - D) },
    usage_r1: { userId: 'cuentaA', type: 'usage', amount: -160, authorizedAmount: 160, status: 'AUTHORIZED', service: 'ai_video', createdAt: ts(T0 - 5 * H) },
    usage_r2: { userId: 'cuentaB', type: 'usage', amount: -40, authorizedAmount: 40, status: 'AUTHORIZED', service: 'ai_image', createdAt: ts(T0 - 10 * 60_000) },
  },
  aiUsage: {
    '2027-01-02': { updatedAt: ts(T0), 'video.generate': { seedance: { calls: 10, failed: 1, usd: 6, usdEnRiesgo: 0.5 } }, 'text.generate': { gemini: { calls: 100, failed: 0, usd: 0.4 } }, byProvider: { seedance: { calls: 10, usd: 6 } } },
    '2027-01-14': { updatedAt: ts(T0), 'image.generate': { gemini: { calls: 20, failed: 2, usd: 0.8 } }, 'voice.tts': { elevenlabs: { calls: 5, failed: 0, usd: 0.3 } } },
    '2026-12-31': { 'video.generate': { seedance: { calls: 99, usd: 99 } } },
  },
  accounts: Object.fromEntries([
    ['cuentaA', { accountNumber: '008432175000', status: 'ACTIVE', createdAt: T0 - 1 * H }],
    ['cuentaB', { accountNumber: '222222222', status: 'ACTIVE', createdAt: T0 - 3 * D }],
    ['cuentaC', { accountNumber: '333333333', status: 'ACTIVE', createdAt: T0 - 20 * D }],
    ['cuentaD', { accountNumber: '444444444', status: 'ACTIVE', createdAt: T0 - 60 * D }],
  ]),
  accountNumbers: { '008432175000': { accountId: 'cuentaA' }, 222222222: { accountId: 'cuentaB' } },
  /* Las entidades de cuentaA: su Perfil Real (01), su Perfil Weë (02) y una Página (03). cuentaB es de 9 dígitos y sin entidades. */
  entities: {
    ent_real_a: { entityId: 'ent_real_a', ownerAccountId: 'cuentaA', entityType: 'REAL_PROFILE', entitySequence: 1, status: 'ACTIVE', createdAt: T0 - H },
    ent_wee_a: { entityId: 'ent_wee_a', ownerAccountId: 'cuentaA', entityType: 'WEE_PROFILE', entitySequence: 2, status: 'ACTIVE', createdAt: T0 },
    ent_pag_a: { entityId: 'ent_pag_a', ownerAccountId: 'cuentaA', entityType: 'PAGE', entitySequence: 3, pageId: 'pg1', status: 'ACTIVE', createdAt: T0 },
  },
  pages: { pg1: { name: 'Café Ana', handle: 'cafeana', type: 'business' } },
  users: {
    cuentaA: { uid: 'cuentaA', profileType: 'real', displayName: 'Ana Real', username: 'ana', country: 'PE', language: 'es-PE', creditsBalance: 250, createdAt: ts(T0 - H), email: 'ana@privado.com' },
    hidi_cuentaA: { uid: 'hidi_cuentaA', profileType: 'hidi', linkedAccountId: 'cuentaA', displayName: 'Zorro Azul', username: 'zorroazul', language: 'pt-BR', createdAt: ts(T0) },
    cuentaB: { uid: 'cuentaB', profileType: 'real', displayName: 'Beto', username: 'beto', country: 'MX', language: 'es-MX', createdAt: ts(T0) },
    cuentaC: { uid: 'cuentaC', profileType: 'real', displayName: 'Cris', username: 'cris', country: 'PE', language: 'en-US', createdAt: ts(T0) },
    cuentaD: { uid: 'cuentaD', profileType: 'real', displayName: 'Dani', username: 'dani', createdAt: ts(T0) },
    hidi_cuentaD: { uid: 'hidi_cuentaD', profileType: 'hidi', linkedAccountId: 'cuentaD', entityId: 'ent_luna', displayName: 'Luna', username: 'luna', createdAt: ts(T0) },
  },
  econtacts: { e1: { status: 'accepted', users: ['cuentaA', 'cuentaB'] }, e2: { status: 'accepted', users: ['hidi_cuentaA', 'cuentaC'] }, e3: { status: 'pending', users: ['cuentaB', 'cuentaC'] } },
  posts: {
    p1: { userId: 'hidi_cuentaA', content: 'Gana 1000 USD al día, escríbeme', createdAt: ts(T0 - 2 * D), imageUrls: ['https://img/1.jpg'] },
    p2: { userId: 'cuentaB', content: 'Mi Weël', isWeel: true, videoUrl: 'https://v/2.mp4', createdAt: ts(T0 - D), respondeA: { postId: 't1' } },
    p3: { userId: 'cuentaC', content: 'Ayúdenme', createdAt: ts(T0 - 3 * H) },
    p4: { userId: 'cuentaC', content: 'Antiguo', createdAt: ts(T0 - 40 * D) },
    p5: { userId: 'cuentaD', content: 'foto', createdAt: ts(T0 - 4 * H), imageUrls: ['https://img/5.jpg'] },
    t1: { userId: 'wee_motores', content: 'Titular', motor: { seccion: 'peru', fuenteId: 'f1', idioma: 'es', pais: 'PE' }, createdAt: ts(T0 - 2 * D) },
    t2: { userId: 'wee_motores', content: 'Otro titular', motor: { seccion: 'mundo', fuenteId: 'f2', idioma: 'es', pais: null }, createdAt: ts(T0 - D) },
  },
  reports: {
    /* SCAM (alta) sobre p1, dos denunciantes; dueño cuentaA (cara Weë). */
    rep_a1: { reportId: 'rep_a1', reporterAccountId: 'cuentaB', targetType: 'POST', targetId: 'p1', targetOwnerAccountId: 'cuentaA', reason: 'SCAM', details: 'Es una estafa', status: 'RECEIVED', historyCount: 1, createdAt: T0 - 30 * H, updatedAt: T0 - 30 * H },
    rep_a2: { reportId: 'rep_a2', reporterAccountId: 'cuentaC', targetType: 'POST', targetId: 'p1', targetOwnerAccountId: 'cuentaA', reason: 'SPAM', status: 'REVIEWING', historyCount: 2, createdAt: T0 - 2 * H, updatedAt: T0 - H },
    /* SELF_HARM (crítico) sobre p3. */
    rep_b1: { reportId: 'rep_b1', reporterAccountId: 'cuentaB', targetType: 'POST', targetId: 'p3', targetOwnerAccountId: 'cuentaC', reason: 'SELF_HARM', status: 'RECEIVED', historyCount: 1, createdAt: T0 - H, updatedAt: T0 - H },
    /* MINOR_SAFETY (crítico, de los 4 nuevos) sobre p5, de una cuenta con 2 faltas vigentes. */
    rep_c1: { reportId: 'rep_c1', reporterAccountId: 'cuentaA', targetType: 'POST', targetId: 'p5', targetOwnerAccountId: 'cuentaD', reason: 'MINOR_SAFETY', status: 'RECEIVED', historyCount: 1, createdAt: T0 - 14 * H, updatedAt: T0 - 14 * H },
    /* SPAM (bajo) sobre p2. */
    rep_d1: { reportId: 'rep_d1', reporterAccountId: 'cuentaC', targetType: 'POST', targetId: 'p2', targetOwnerAccountId: 'cuentaB', reason: 'SPAM', status: 'RECEIVED', historyCount: 1, createdAt: T0 - D, updatedAt: T0 - D },
    /* Uno ya cerrado. */
    rep_e1: { reportId: 'rep_e1', reporterAccountId: 'cuentaB', targetType: 'POST', targetId: 'p4', targetOwnerAccountId: 'cuentaC', reason: 'HATE', status: 'DISMISSED', historyCount: 4, createdAt: T0 - 5 * D, updatedAt: T0 - 4 * D, decision: { outcome: 'ALLOW', at: T0 - 4 * D } },
  },
  'moderationStrikes/cuentaD/faltas': {
    f1: { motivo: 'SPAM', gravedad: 'baja', caducaEn: T0 + 10 * D, decididaEn: T0 - 80 * D, entidad: 'cuentaD' },
    f2: { motivo: 'HATE', gravedad: 'alta', caducaEn: T0 + 100 * D, decididaEn: T0 - 80 * D, entidad: 'ent_luna' },
    f0: { motivo: 'SPAM', gravedad: 'baja', caducaEn: T0 - D, decididaEn: T0 - 91 * D },
  },
  aiSettings: { runtime: { abierta: false, updatedAt: ts(T0 - D) }, autonomia: { abierta: true, apiKey: 'NO-DEBE-SALIR', topeDiario: 30 } },
});

const montar = ({ ia, saldos, envLimite } = {}) => {
  const db = crearDb(SEMILLA());
  const ahora = () => T0;
  const auth = { getUser: async (uid) => { if (!['cuentaA', 'cuentaB', 'cuentaC', 'cuentaD'].includes(uid)) throw Object.assign(new Error('no'), { code: 'auth/user-not-found' }); return { disabled: false, emailVerified: true, email: 'x@privado.com', providerData: [{ providerId: 'password' }], metadata: {} }; } };
  const auditoria = crearAuditoria({ db, ahora, entorno: 'demo-prueba' });
  const d = {
    auditoria,
    ahora,
    limiteDeRevelaciones: crearLimiteDeRevelaciones({ db, env: envLimite ?? {} }),
    vigente: async (a) => ({ ...a, emailVerificado: a.emailVerificado ?? true }),
    accesos: crearRegistroDeAccesos({ db, entorno: 'demo-prueba' }),
    dinero: crearDinero({ db, ahora }),
    ia: crearIa({ db, ahora, ...(saldos ? { saldos } : {}) }),
    comunidad: crearComunidad({ db, ahora }),
    config: crearConfig({ db }),
    cuentas: crearCuentas({ db }),
    moderacion: crearModeracionDeConsola({ db, ahora, entorno: 'demo-prueba', ...(ia ? { ia } : {}) }),
  };
  const dCuentas = { auditoria, accesos: crearRegistroDeAccesos({ db, entorno: 'demo-prueba' }), vigente: async (a) => ({ ...a, emailVerificado: a.emailVerificado ?? true }), lecturas: crearLecturas({ db, auth: () => auth, ahora }), cuentas: crearCuentas({ db }) };
  return { db, d, c: (ses, data) => atenderConsola(d, ses, data), cuentas: (ses, data) => atenderCuentas(dCuentas, ses, data) };
};
const intentar = (fn) => fn().then((v) => ({ ok: true, v }), (e) => ({ ok: false, code: e?.code, message: e?.message, details: e?.details }));
const silenciar = async (fn) => {
  const { warn, error } = console; console.warn = () => {}; console.error = () => {};
  try { return await fn(); } finally { console.warn = warn; console.error = error; }
};
const auditoriaDe = (db) => [...db.col('adminAudit').values()];

/* Ninguna pieza de la consola llama a la red. */
let llamadasDeRed = 0;
globalThis.fetch = async () => { llamadasDeRed++; throw new Error('sin red en las pruebas'); };

await silenciar(async () => {
  /* ── A ─────────────────────────────────────────────────────────────────── */
  console.log('\n── A · La matriz ──');
  check('A1) owner lo tiene todo, por lista', JSON.stringify([...P.MATRIZ.owner].sort()) === JSON.stringify([...P.PERMISOS].sort()));
  check('A2) los permisos de moderación tienen los nombres del Moderation Core', ['moderation.content.hide', 'moderation.content.restore', 'moderation.content.remove', 'moderation.account.suspend', 'moderation.account.block', 'moderation.sanction.lift', 'moderation.identity.read'].every((p) => P.PERMISOS.includes(p)));
  check('A3) el rol moderation modera contenido y nada más', JSON.stringify(P.MATRIZ.moderation.filter((p) => !p.endsWith('.read')).sort()) === JSON.stringify([...P.ESCRITURAS_DE_MODERACION].sort()));
  check('A4) suspender, bloquear, levantar sanciones y revelar caras: solo owner', ['moderation.account.suspend', 'moderation.account.block', 'moderation.sanction.lift', 'moderation.identity.read'].every((p) => P.ROLES.filter((r) => r !== 'owner').every((r) => !P.MATRIZ[r].includes(p))));
  check('A5) fuera de owner y moderation nadie escribe nada', P.ROLES.filter((r) => r !== 'owner' && r !== 'moderation').every((r) => P.MATRIZ[r].every((p) => p.endsWith('.read'))));
  check('A7) recalcular las estadísticas: solo owner', P.ROLES.filter((x) => x !== 'owner').every((x) => !P.MATRIZ[x].includes('stats.recompute')) && P.MATRIZ.owner.includes('stats.recompute'));
  check('A6) ningún permiso de Credits, configuración o roles fuera de owner', ['credits.grant', 'credits.refund', 'credits.spend', 'credits.cost', 'ai.config'].every((p) => P.ROLES.filter((r) => r !== 'owner').every((r) => !P.MATRIZ[r].includes(p))));

  /* ── B ─────────────────────────────────────────────────────────────────── */
  console.log('\n── B · Autorización de cada acción ──');
  const CASOS_B = [
    ['dinero.resumen', {}, FINANZAS, MODERADOR],
    ['ia.gasto', {}, FINANZAS, SOPORTE],
    ['comunidad.resumen', {}, SOPORTE, FINANZAS],
    ['config.puertas', {}, OPERACIONES, MODERADOR],
    ['cuentas.revelarVinculo', { perfilId: 'hidi_cuentaA', motivo: 'caso-de-moderacion', detalle: 'Caso de estafa repetida' }, OWNER, MODERADOR],
    ['moderacion.cola', {}, MODERADOR, SOPORTE],
    ['moderacion.caso', { casoId: 'POST.p1' }, MODERADOR, FINANZAS],
    ['moderacion.metricas', {}, MODERADOR, SOPORTE],
    ['moderacion.ia', {}, MODERADOR, OPERACIONES],
    ['moderacion.decidir', { casoId: 'POST.p2', decision: 'mantener', motivo: 'No es spam: es un Weël normal' }, MODERADOR, SOPORTE],
    ['moderacion.sugerir', { casoId: 'POST.p1' }, MODERADOR, FINANZAS],
    ['comunidad.recalcular', { dias: 3 }, OWNER, OPERACIONES],
  ];
  check('B0) las pruebas cubren todas las acciones', JSON.stringify(CASOS_B.map((x) => x[0]).sort()) === JSON.stringify([...ACCIONES_DE_CONSOLA].sort()));
  for (const [action, extra, con, sin] of CASOS_B) {
    const m = montar();
    const a = await intentar(() => m.c(undefined, { action, ...extra }));
    const b = await intentar(() => m.c(NORMAL, { action, ...extra }));
    const c = await intentar(() => m.c(sin, { action, ...extra }));
    const e = await intentar(() => m.c(con, { action, ...extra }));
    check(`B) ${action}: sin sesión, sin admin y sin permiso se rechaza; con permiso responde`, a.code === 'unauthenticated' && b.code === 'permission-denied' && c.code === 'permission-denied' && e.ok, `${a.code}/${b.code}/${c.code}/${e.ok ? 'ok' : e.code + ' ' + e.message}`);
  }
  {
    const m = montar();
    await intentar(() => m.c(SOPORTE, { action: 'moderacion.decidir', casoId: 'POST.p2', decision: 'mantener', motivo: 'No es spam: es un Weël normal' }));
    check('B1) un rechazo a alguien de administración queda en la auditoría', auditoriaDe(m.db).some((a) => a.resultado === 'denegado' && a.actorUid === 'soporte1'));
    const desconocida = await intentar(() => m.c(OWNER, { action: 'borrarTodo' }));
    check('B2) una acción desconocida no existe', desconocida.code === 'invalid-argument');
  }

  /* ── C ─────────────────────────────────────────────────────────────────── */
  console.log('\n── C · Dinero ──');
  {
    const m = montar();
    const r = await m.c(FINANZAS, { action: 'dinero.resumen' });
    const g = r.compras.porProveedor.find((f) => f.proveedor === 'google');
    const a = r.compras.porProveedor.find((f) => f.proveedor === 'apple');
    const mp = r.compras.porProveedor.find((f) => f.proveedor === 'mercadopago');
    check('C1) compras del mes por proveedor (sin las del mes pasado ni las fallidas)', g.compras === 2 && g.credits === 1500 && a.compras === 1 && mp.compras === 1 && mp.credits === 2000 && r.compras.total.compras === 4, JSON.stringify(r.compras.porProveedor));
    check('C2) el importe en USD sale del metadato cuando está y, si no, de 1 USD = 100 Credits, y se dice', Math.abs(g.usd - (5 + 9.99)) < 1e-9 && r.compras.usdEstimado === true);
    check('C3) totales del motor; la asignación de prueba histórica va aparte', r.totales.vendidos === 5000 && r.totales.otorgadosPrueba === 7200 && r.totales.gastados === 3100 && r.totales.reembolsados === 120 && !('otorgados' in r.totales));
    check('C4) reservadas: cantidad, Credits y colgadas (> 2 h)', r.reservadas.cantidad === 2 && r.reservadas.credits === 200 && r.reservadas.colgadas === 1);
    check('C5) serie de 30 días con el día de hoy al final', r.serie.length === 30 && r.serie[29].dia === '2027-01-15' && r.serie[29].vendidos === 500);
    check('C6) suscripciones: hueco preparado, sin datos inventados', r.suscripciones.disponible === false);
    check('C7) no se escribe nada (agregado: tampoco auditoría)', m.db.escrituras.length === 0);
    check('C8) sin cuentas en la respuesta', !/cuenta[A-E]/.test(JSON.stringify(r)));
  }

  /* ── D ─────────────────────────────────────────────────────────────────── */
  console.log('\n── D · Gasto de IA ──');
  {
    const m = montar();
    const r = await m.c(FINANZAS, { action: 'ia.gasto' });
    const bp = r.proveedores.find((p) => p.id === 'byteplus');
    const go = r.proveedores.find((p) => p.id === 'google');
    const an = r.proveedores.find((p) => p.id === 'anthropic');
    const ot = r.proveedores.find((p) => p.id === 'otros');
    check('D1) Seedance cuenta como BytePlus, Gemini como Google, ElevenLabs como «otros»', bp.usd === 6 && bp.llamadas === 10 && Math.abs(go.usd - 1.2) < 1e-9 && go.llamadas === 120 && ot.usd === 0.3, JSON.stringify(r.proveedores.map((p) => [p.id, p.usd])));
    check('D2) solo el mes pedido (el 31 de diciembre no entra) y sin contar dos veces byProvider', r.total.llamadas === 135 && r.mes === '2027-01');
    check('D3) proyección lineal: gasto ÷ días transcurridos × días del mes', r.diasTranscurridos === 15 && r.diasDelMes === 31 && Math.abs(bp.proyeccionUsd - (6 / 15) * 31) < 1e-9 && r.metodoDeProyeccion === 'lineal-dias-transcurridos');
    check('D4) usdEnRiesgo aparte del medido', bp.usdEnRiesgo === 0.5);
    check('D5) Anthropic aparece preparado, sin gasto', an && an.usd === 0 && an.preparado === true);
    check('D6) saldos: sin conectar, diciendo qué hace falta', bp.saldo.estado === 'sin-conectar' && bp.saldo.requiere.includes('byteplus.akSk') && go.saldo.requiere.includes('google.billingBudget') && an.saldo.estado === 'sin-conectar' && ot.saldo === null);
    check('D7) serie diaria de todo el mes', bp.serie.length === 31 && bp.serie[1].usd === 6);
    check('D8) proyectar y días del mes (puras)', proyectar(10, 5, 30) === 60 && proyectar(10, 0, 30) === 0 && diasDelMes('2028-02') === 29);
    check('D9) mapa de proveedores', cuentaDeProveedor('seedream') === 'byteplus' && cuentaDeProveedor('claude') === 'anthropic' && cuentaDeProveedor('gemini') === 'google' && cuentaDeProveedor('openai') === 'otros');
    const mal = await intentar(() => m.c(FINANZAS, { action: 'ia.gasto', mes: '2027-13' }));
    check('D10) un mes mal escrito se rechaza', mal.code === 'invalid-argument');
    const conFallo = montar({ saldos: { ...ADAPTADORES_DE_SALDO, byteplus: { cuenta: 'byteplus', saldoDisponible: async () => { throw new Error('caído'); } } } });
    const rf = await conFallo.c(FINANZAS, { action: 'ia.gasto' });
    check('D11) si un adaptador de saldo falla, se dice «error» y el resto sigue', rf.proveedores.find((p) => p.id === 'byteplus').saldo.estado === 'error' && rf.proveedores.find((p) => p.id === 'google').saldo.estado === 'sin-conectar');
    check('D12) nada llamó a la red', llamadasDeRed === 0);
  }

  /* ── E ─────────────────────────────────────────────────────────────────── */
  console.log('\n── E · Comunidad ──');
  {
    const m = montar();
    const vacio = await m.c(SOPORTE, { action: 'comunidad.resumen' });
    check('E0) sin estadísticas calculadas: existe:false y las cifras AUSENTES (no ceros)', vacio.estadisticas.existe === false && !('cuentas' in vacio) && !('idiomas' in vacio));
    const rc = await m.c(OWNER, { action: 'comunidad.recalcular', dias: 60 });
    check('E0b) el dueño recalcula 60 días (y no más)', rc.dias === 60 && rc.hasta === '2027-01-15' && m.db.col('communityStats').has('totales') && m.db.col('communityStats').has('daily_2027-01-15'));
    const demas = await intentar(() => m.c(OWNER, { action: 'comunidad.recalcular', dias: 61 }));
    check('E0c) más de 60 días: rechazado', demas.code === 'invalid-argument');
    m.db.lecturasDe = {};
    const r = await m.c(SOPORTE, { action: 'comunidad.resumen' });
    check('E0d) el resumen NO consulta posts, accounts, users ni econtacts: solo communityStats', ['posts', 'accounts', 'users', 'econtacts'].every((x) => !m.db.lecturasDe[x]) && m.db.lecturasDe.communityStats > 0, JSON.stringify(m.db.lecturasDe));
    check('E0e) y dice de cuándo son las cifras', r.estadisticas.existe === true && r.estadisticas.calculadoEn === T0 && r.estadisticas.parcial === false);
    check('E1) cuentas y altas', r.cuentas.total === 4 && r.cuentas.altasHoy === 1 && r.cuentas.altas7d === 2 && r.cuentas.altas30d === 3, JSON.stringify(r.cuentas));
    check('E2) altas por día: 30 días, la de hoy al final', r.altasPorDia.length === 30 && r.altasPorDia[29].altas === 1);
    check('E3) Perfiles Reales y Perfiles Weë contados', r.perfiles.reales === 4 && r.perfiles.wee === 2);
    check('E4) ËContacts aceptados y pendientes', r.econtacts.aceptados === 2 && r.econtacts.pendientes === 1);
    check('E5) países del Perfil Real (y los que no lo dicen)', JSON.stringify(r.paises.items) === JSON.stringify([{ pais: 'PE', cuentas: 2 }, { pais: 'MX', cuentas: 1 }]) && r.paises.sinPais === 1);
    check('E6) actividad: publicaciones, Weëls y titulares', r.actividad.publicaciones === 7 && r.actividad.weels === 1 && r.actividad.titulares === 2 && r.actividad.titulares7d === 2 && r.actividad.weelsSobreTitulares === 1 && r.actividad.titularesConWeel.conWeel === 1, JSON.stringify(r.actividad));
    const json = JSON.stringify(r);
    check('E7) solo agregados: ni identificadores de cuenta o perfil, ni nombres, ni el vínculo', !/cuenta[A-E]|hidi_|linkedAccountId|Zorro|Ana Real/.test(json));
    check('E8) los recuentos (count()) solo los hace el recálculo, nunca el resumen', m.db.conteos > 0);
  }

  /* ── F ─────────────────────────────────────────────────────────────────── */
  console.log('\n── F · Las dos caras ──');
  {
    const m = montar();
    const b = await m.cuentas(OWNER, { action: 'buscar', uid: 'cuentaA' });
    const jb = JSON.stringify(b);
    check('F1) buscar una cuenta da su Perfil Real y NUNCA su Perfil Weë (ni que exista)', b.perfilReal?.id === 'cuentaA' && !('perfiles' in b) && !/hidi_|Zorro|zorroazul/.test(jb) && b.vinculo.protegido === true);
    const quitar = (x) => { const { correlationId: _c, generadoEn: _g, ...resto } = x; return resto; };
    const p = await m.cuentas(SOPORTE, { action: 'perfil', perfilId: 'hidi_cuentaA' });
    const nadie = await m.cuentas(SOPORTE, { action: 'perfil', perfilId: 'perfilQueNoExiste' });
    check('F2) A4: una cara Weë por id de documento responde EXACTAMENTE como «no existe»', p.encontrado === false && JSON.stringify(quitar(p)) === JSON.stringify(quitar(nadie)), JSON.stringify(p));
    const bu = await m.cuentas(SOPORTE, { action: 'buscar', uid: 'hidi_cuentaA' });
    const bn = await m.cuentas(SOPORTE, { action: 'buscar', uid: 'cuentaQueNoExiste' });
    check('F2a) y por uid tampoco: «no encontrada», igual que una cuenta inexistente', bu.encontrada === false && JSON.stringify(quitar(bu)) === JSON.stringify(quitar(bn)));
    const pe = await m.cuentas(SOPORTE, { action: 'perfil', perfilId: 'ent_luna' });
    check('F2c) por su entityId opaco sí se encuentra, sin nada de su cuenta', pe.encontrado && pe.perfil.tipo === 'wee' && pe.perfil.id === 'ent_luna' && !/cuentaD|linkedAccountId|Dani/.test(JSON.stringify(pe)));
    const pl = await m.cuentas(SOPORTE, { action: 'perfil', usuario: 'luna' });
    check('F2b) una cara Weë con entidad se nombra por su entityId, opaco', pl.perfil.id === 'ent_luna' && !/cuentaD/.test(JSON.stringify(pl)));
    const pu = await m.cuentas(SOPORTE, { action: 'perfil', usuario: '@zorroazul' });
    check('F3) también por @usuario', pu.encontrado && pu.perfil.usuario === 'zorroazul');
    check('F3b) y la consulta de una cara deja constancia', auditoriaDe(m.db).some((a) => a.accion === 'accountsAdmin.perfil' && a.recurso.id === 'ent_luna' && a.resultado === 'ok'));

    const sinMotivo = await intentar(() => m.c(OWNER, { action: 'cuentas.revelarVinculo', perfilId: 'hidi_cuentaA' }));
    const motivoCorto = await intentar(() => m.c(OWNER, { action: 'cuentas.revelarVinculo', perfilId: 'hidi_cuentaA', motivo: 'seguridad', detalle: 'corto' }));
    const motivoInventado = await intentar(() => m.c(OWNER, { action: 'cuentas.revelarVinculo', perfilId: 'hidi_cuentaA', motivo: 'curiosidad', detalle: 'Quiero saber quién es' }));
    check('F4) sin motivo de la lista y detalle escrito no hay revelación', sinMotivo.code === 'invalid-argument' && motivoCorto.code === 'invalid-argument' && motivoInventado.code === 'invalid-argument' && !auditoriaDe(m.db).some((a) => a.accion === 'consolaAdmin.cuentas.revelarVinculo' && a.resultado === 'ok'));
    const r = await m.c(OWNER, { action: 'cuentas.revelarVinculo', perfilId: 'hidi_cuentaA', motivo: 'caso-de-moderacion', detalle: 'Estafa repetida desde la cara Weë', casoId: 'POST.p1' });
    check('F5) el dueño, con motivo, ve la cuenta y la otra cara', r.cuenta === 'cuentaA' && r.numeroDeCuenta === '008432175000' && r.otrasCaras.length === 1 && r.otrasCaras[0].tipo === 'real' && r.anomalia === null);
    const ent = auditoriaDe(m.db).find((a) => a.accion === 'consolaAdmin.cuentas.revelarVinculo' && a.resultado === 'ok');
    check('F6) y queda en adminAudit: quién, qué cara, el motivo y el caso', ent && ent.actorUid === 'duena' && ent.recurso.id === 'hidi_cuentaA' && ent.motivoCodigo === 'caso-de-moderacion' && ent.detalle === 'Estafa repetida desde la cara Weë' && ent.metadatos.casoId === 'POST.p1');
    const porCaso = await m.c(OWNER, { action: 'cuentas.revelarVinculo', casoId: 'POST.p5', motivo: 'peticion-legal', detalle: 'Orden de la autoridad competente' });
    check('F5b) se puede revelar por el caso (la cara que publicó), sin conocer su id', porCaso.cuenta === 'cuentaD' && porCaso.perfil.tipo === 'real' && porCaso.otrasCaras[0].tipo === 'wee' && porCaso.otrasCaras[0].id === 'ent_luna');
    const mod = await intentar(() => m.c(MODERADOR, { action: 'cuentas.revelarVinculo', perfilId: 'hidi_cuentaA', motivo: 'seguridad', detalle: 'Necesito saberlo para el caso' }));
    check('F7) el moderador no puede revelar, y su intento consta', mod.code === 'permission-denied' && auditoriaDe(m.db).some((a) => a.accion === 'consolaAdmin.cuentas.revelarVinculo' && a.resultado === 'denegado' && a.actorUid === 'moder1'));
    m.db.fallarAuditoria = true;
    const sinConstancia = await intentar(() => m.c(OWNER, { action: 'cuentas.revelarVinculo', perfilId: 'hidi_cuentaA', motivo: 'seguridad', detalle: 'Prueba sin constancia posible' }));
    check('F8) si no puede quedar constancia, no se revela nada', sinConstancia.code === 'unavailable');
  }

  /* ── G ─────────────────────────────────────────────────────────────────── */
  console.log('\n── G · Catálogo de 14 motivos ──');
  check('G1) son 14 y todos tienen ficha', CAT.MOTIVOS_DE_LA_CONSOLA.length === 14 && CAT.MOTIVOS_DE_LA_CONSOLA.every((m) => CAT.FICHAS[m]));
  check('G2) menor en riesgo, autolesiones, violencia y contenido ilegal: críticos', ['MINOR_SAFETY', 'SELF_HARM', 'VIOLENCE', 'ILLEGAL_CONTENT'].every((m) => CAT.gravedadDe(m) === 'critica'));
  check('G3) sexual, odio, acoso, estafa: altos; obra ajena, suplantación, artículos prohibidos, información falsa: medios; spam y otro: bajos',
    ['SEXUAL_CONTENT', 'HATE', 'HARASSMENT', 'SCAM'].every((m) => CAT.gravedadDe(m) === 'alta') && ['INTELLECTUAL_PROPERTY', 'IMPERSONATION', 'RESTRICTED_GOODS', 'FALSE_INFORMATION'].every((m) => CAT.gravedadDe(m) === 'media') && ['SPAM', 'OTHER'].every((m) => CAT.gravedadDe(m) === 'baja'));
  check('G4) plazos: crítico 12 h (objetivo 1 h), alto 24 h, medio 72 h, bajo 7 días', CAT.PLAZOS.critica.maximoMs === 12 * H && CAT.PLAZOS.critica.objetivoMs === H && CAT.PLAZOS.alta.maximoMs === 24 * H && CAT.PLAZOS.media.maximoMs === 72 * H && CAT.PLAZOS.baja.maximoMs === 7 * D);
  check('G5) autolesiones nunca cuenta falta; menores e ilegal: la IA solo ve texto', CAT.FICHAS.SELF_HARM.cuentaFalta === false && CAT.FICHAS.MINOR_SAFETY.iaSoloTexto && CAT.FICHAS.ILLEGAL_CONTENT.iaSoloTexto);
  check('G6) caducidad 90/180 y umbral 3', CAT.CADUCIDAD_DE_FALTA_MS.baja === 90 * D && CAT.CADUCIDAD_DE_FALTA_MS.alta === 180 * D && CAT.UMBRAL_DE_SUSPENSION === 3);
  check('G7) un motivo desconocido cae en «otro» (bajo), no rompe', CAT.gravedadDe('LO_QUE_SEA') === 'baja');
  check('G8) plazo: vencido, por vencer, en plazo', CAT.estadoDePlazo(T0 - 1, 'alta', T0) === 'vencido' && CAT.estadoDePlazo(T0 + 5 * H, 'alta', T0) === 'por-vencer' && CAT.estadoDePlazo(T0 + 20 * H, 'alta', T0) === 'en-plazo');

  /* ── H ─────────────────────────────────────────────────────────────────── */
  console.log('\n── H · Cola y caso ──');
  {
    const m = montar();
    const r = await m.c(MODERADOR, { action: 'moderacion.cola' });
    check('H1) cuatro casos abiertos (el cerrado no), agrupados por objetivo', r.casos.length === 4 && r.resumen.abiertos === 5 && r.resumen.unidad === 'reportes' && r.casos.find((c) => c.casoId === 'POST.p1').reportes === 2);
    check('H2) lo crítico arriba y, entre críticos, lo que vence antes', r.casos[0].casoId === 'POST.p5' && r.casos[1].casoId === 'POST.p3' && r.casos[2].casoId === 'POST.p1' && r.casos[3].casoId === 'POST.p2', r.casos.map((c) => c.casoId).join());
    const p1 = r.casos.find((c) => c.casoId === 'POST.p1');
    check('H3) la gravedad del caso es la del motivo más grave; el alto de hace 30 h está vencido', p1.gravedad === 'alta' && p1.motivoPrincipal === 'SCAM' && p1.estado === 'vencido' && p1.venceEn === T0 - 30 * H + 24 * H);
    check('H4) el crítico de hace 14 h también vencido; el de hace 1 h, en plazo', r.casos[0].estado === 'vencido' && r.casos[1].estado === 'en-plazo');
    check('H5) resumen para el aviso de arriba', r.resumen.criticos === 2 && r.resumen.vencidos === 2 && r.resumen.porGravedad.alta === 1 && r.resumen.porGravedad.baja === 2);
    check('H6) la cola no lleva cuentas de nadie', !/cuenta[A-E]|reporterAccountId|targetOwnerAccountId/.test(JSON.stringify(r)));
    check('H7) y deja constancia de que se miró', auditoriaDe(m.db).some((a) => a.accion === 'consolaAdmin.moderacion.cola' && a.resultado === 'ok'));
    check('H7b) estado de la IA: apagada por defecto, con su modelo', r.ia.estado === 'apagada' && r.ia.modelo === 'claude-haiku-5-5' && r.ia.precio.entradaUsdPorMillon === 0.1 && r.ia.precio.salidaUsdPorMillon === 0.5);
    const caso = await m.c(MODERADOR, { action: 'moderacion.caso', casoId: 'POST.p1' });
    check('H8) el caso enseña lo denunciado: texto, imagen y la cara que lo publicó', caso.contenido.existe && /Gana 1000 USD/.test(caso.contenido.texto) && caso.contenido.imagenes[0] === 'https://img/1.jpg' && caso.contenido.autor.tipo === 'wee' && caso.contenido.autor.usuario === 'zorroazul' && caso.contenido.autor.perfilId === null);
    check('H9) denunciantes como seudónimos estables, nunca su cuenta', caso.reportes.every((x) => /^per_[0-9a-f]{10}$/.test(x.denunciante)) && new Set(caso.reportes.map((x) => x.denunciante)).size === 2 && !/cuenta[A-E]/.test(JSON.stringify(caso)));
    const caso5 = await m.c(MODERADOR, { action: 'moderacion.caso', casoId: 'POST.p5' });
    check('H10) M6: el moderador ve solo las faltas vigentes de ESTA cara (cuántas y su gravedad), sin ids, fechas, la cuenta ni su suspensión',
      caso5.autor.faltasDeEstaCara === 1 && JSON.stringify(caso5.autor.gravedades) === '["baja"]' && caso5.autor.umbral === 3 && caso5.reglas.iaSoloTexto === true
      && JSON.stringify(Object.keys(caso5.autor).sort()) === JSON.stringify(['conocido', 'faltasDeEstaCara', 'gravedades', 'umbral']));
    const caso5d = await m.c(OWNER, { action: 'moderacion.caso', casoId: 'POST.p5' });
    check('H10b) el dueño ve además lo de la cuenta (las dos caras) con fechas', caso5d.autor.faltasDeLaCuenta === 2 && caso5d.autor.faltas.length === 2 && caso5d.autor.faltas.filter((f) => f.deEstaCara).length === 1 && caso5d.autor.suspendida === false && !caso5d.autor.faltas.some((f) => 'entidad' in f));
    check('H11) el caso consta con su identificador', auditoriaDe(m.db).some((a) => a.accion === 'consolaAdmin.moderacion.caso' && a.recurso.id === 'POST.p5'));
    const mal = await intentar(() => m.c(MODERADOR, { action: 'moderacion.caso', casoId: 'posts/p1' }));
    const noHay = await intentar(() => m.c(MODERADOR, { action: 'moderacion.caso', casoId: 'POST.nada' }));
    check('H12) un caso mal escrito o sin denuncias', mal.code === 'invalid-argument' && noHay.code === 'not-found');
    const met = await m.c(MODERADOR, { action: 'moderacion.metricas' });
    check('H13) métricas: denuncias por día y tiempo hasta la decisión por gravedad', met.porDia.length === 30 && met.total === 6 && met.porGravedad.find((g) => g.gravedad === 'alta').decididas === 1 && met.porGravedad.find((g) => g.gravedad === 'alta').cumplimiento === 1);
  }

  /* ── I ─────────────────────────────────────────────────────────────────── */
  console.log('\n── I · Decidir ──');
  {
    const m = montar();
    const r = await m.c(MODERADOR, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'retirar', motivo: 'Estafa: promete dinero fácil' });
    const a1 = m.db.col('reports').get('rep_a1');
    const a2 = m.db.col('reports').get('rep_a2');
    check('I1) los reportes abiertos pasan a ACTIONED por el camino de siempre, con su historial', a1.status === 'ACTIONED' && a2.status === 'ACTIONED' && a1.historyCount === 4 && m.db.col('reports/rep_a1/history').size === 3 && a1.action.type === 'CONTENT_BLOCKED' && a1.action.status === 'REQUESTED');
    check('I2) el contenido queda retirado (se conserva, no se borra)', m.db.col('posts').get('p1').moderacion.estado === 'retirado' && m.db.col('posts').get('p1').content);
    const faltas = [...m.db.col('moderationStrikes/cuentaA/faltas').values()];
    check('I3) retirar cuenta una falta a la CUENTA (aunque publicara la cara Weë), con caducidad', r.falta.contada && faltas.length === 1 && faltas[0].motivo === 'SCAM' && faltas[0].caducaEn === T0 + 180 * D && faltas[0].entidad === 'hidi_cuentaA' && !('vigentesDeLaCuenta' in r.falta));
    const aud = auditoriaDe(m.db).find((x) => x.accion === 'consolaAdmin.moderacion.decidir');
    check('I4) la constancia se escribió en la MISMA transacción, con el motivo y lo decidido', aud && aud.resultado === 'ok' && aud.motivo === 'Estafa: promete dinero fácil' && aud.metadatos.decision === 'retirar' && aud.metadatos.reportesCerrados === 2 && m.db.escrituras.filter((e) => e.c === 'adminAudit').every((e) => e.tx));
    check('I5) la respuesta no lleva la cuenta', !/cuentaA/.test(JSON.stringify(r)));
    const otra = await intentar(() => m.c(MODERADOR, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'retirar', motivo: 'Otra vez' }));
    check('I6) un caso ya decidido no se decide dos veces', otra.code === 'failed-precondition');
    const rest = await m.c(MODERADOR, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'restaurar', motivo: 'Me equivoqué, era legítimo' });
    check('I7) restaurar devuelve el contenido a la vista sin tocar los reportes', rest.estadoDelContenido === 'visible' && m.db.col('posts').get('p1').moderacion.estado === 'visible' && rest.reportesCerrados === 0);
  }
  {
    const m = montar();
    const r = await m.c(MODERADOR, { action: 'moderacion.decidir', casoId: 'POST.p3', decision: 'ocultar', motivo: 'Señal de autolesión: ocultar y ayudar', contarFalta: true });
    check('I8) autolesiones nunca cuenta falta, aunque se pida', r.falta.contada === false && r.falta.motivoSinFalta === 'motivo-sin-falta' && m.db.col('moderationStrikes/cuentaC/faltas').size === 0 && m.db.col('posts').get('p3').moderacion.estado === 'oculto');
    const man = await m.c(MODERADOR, { action: 'moderacion.decidir', casoId: 'POST.p2', decision: 'mantener', motivo: 'No es spam: es un Weël normal' });
    check('I9) mantener descarta los reportes y no cuenta falta', man.reportesCerrados === 1 && m.db.col('reports').get('rep_d1').status === 'DISMISSED' && !man.falta.contada && m.db.col('posts').get('p2').moderacion === undefined);
    const oc = await m.c(OWNER, { action: 'moderacion.decidir', casoId: 'POST.p5', decision: 'ocultar', motivo: 'Ocultar mientras se revisa' });
    check('I10) ocultar no cuenta falta por defecto', oc.falta.contada === false);
  }
  {
    const m = montar();
    const antes = m.db.escrituras.length;
    const r = await intentar(() => m.c(MODERADOR, { action: 'moderacion.decidir', casoId: 'POST.p5', decision: 'retirar', motivo: 'Contenido que pone en riesgo a un menor' }));
    check('I11) la 3.ª falta suspende: el moderador no puede, y no se hace NADA (ni el reporte, ni el contenido, ni la falta)', r.code === 'failed-precondition' && r.message === 'necesita-al-dueno' && r.details?.motivo === 'necesita-al-dueno' && !/\d/.test(JSON.stringify(r.details)) && m.db.col('reports').get('rep_c1').status === 'RECEIVED' && !m.db.col('posts').get('p5').moderacion && m.db.col('moderationStrikes/cuentaD/faltas').size === 3 && m.db.escrituras.slice(antes).every((e) => e.c === 'adminAudit'));
    check('I12) y el intento fallido consta (sin el texto libre)', auditoriaDe(m.db).some((a) => a.accion === 'consolaAdmin.moderacion.decidir' && a.resultado === 'error' && a.codigoDeError === 'necesita-al-dueno' && !a.motivo));
    const d = await m.c(OWNER, { action: 'moderacion.decidir', casoId: 'POST.p5', decision: 'retirar', motivo: 'Contenido que pone en riesgo a un menor' });
    const ej = m.db.col('moderationEnforcement').get('cuentaD');
    check('I13) el dueño sí: se suspende 30 días con la forma del ejecutor del Core (WeeTalk no se veda)', d.suspension.aplicada && d.suspension.hasta === T0 + 30 * D && ej.sancion.level === 'SUSPENDED' && ej.sancion.until === T0 + 30 * D && ej.sancion.sanctionIds.length === 3 && JSON.stringify(ej.sancion.operaciones) === JSON.stringify(VEDADAS_AL_SUSPENDER) && !ej.sancion.operaciones.includes('mensajes') && ej.contract === '1.0');
  }
  {
    const m = montar();
    m.db.fallarAuditoria = true;
    const r = await intentar(() => m.c(OWNER, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'retirar', motivo: 'Estafa: promete dinero fácil' }));
    check('I14) sin constancia no se decide: la transacción no aplica nada', !r.ok && m.db.col('reports').get('rep_a1').status === 'RECEIVED' && !m.db.col('posts').get('p1').moderacion && m.db.col('moderationStrikes/cuentaA/faltas').size === 0);
    m.db.fallarAuditoria = false;
    const corto = await intentar(() => m.c(OWNER, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'retirar', motivo: 'no' }));
    const rara = await intentar(() => m.c(OWNER, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'borrar', motivo: 'Lo que sea largo' }));
    check('I15) un motivo vacío o una decisión que no existe se rechazan sin tocar nada', corto.code === 'invalid-argument' && rara.code === 'invalid-argument' && m.db.col('reports').get('rep_a1').status === 'RECEIVED');
  }

  /* ── J ─────────────────────────────────────────────────────────────────── */
  console.log('\n── J · IA de moderación ──');
  {
    let llamadas = 0;
    let recibido = null;
    const puerto = { sugerir: async (e) => { llamadas++; recibido = e; return { decision: 'retirar', gravedad: 'critica', confianza: 0.93, motivo: 'Riesgo para un menor', modelo: 'claude-haiku-5-5' }; } };
    const m = montar({ ia: puerto });
    const cerrada = await m.c(MODERADOR, { action: 'moderacion.sugerir', casoId: 'POST.p5' });
    check('J1) con la puerta cerrada (por defecto) no se llama a la IA y se dice «apagada»', cerrada.estado === 'apagada' && cerrada.sugerencia === null && llamadas === 0);
    m.db.col('aiSettings').set('moderacionIa', { abierta: true, modo: 'sombra' });
    const abierta = await m.c(MODERADOR, { action: 'moderacion.sugerir', casoId: 'POST.p5' });
    check('J2) abierta: sugiere (no decide) y en menores NUNCA recibe imágenes', abierta.estado === 'sombra' && abierta.sugerencia.decision === 'retirar' && llamadas === 1 && recibido.soloTexto === true && recibido.imagenes.length === 0 && m.db.col('reports').get('rep_c1').status === 'RECEIVED');
    const p1 = await m.c(MODERADOR, { action: 'moderacion.sugerir', casoId: 'POST.p1' });
    check('J3) en lo demás sí ve la imagen; sin cuentas en lo que se le envía', p1.sugerencia && recibido.imagenes.length === 1 && !/cuenta[A-E]|hidi_/.test(JSON.stringify(recibido)));
    check('J4) pedir una sugerencia queda auditado como intento y cierre', auditoriaDe(m.db).filter((a) => a.accion === 'consolaAdmin.moderacion.sugerir').map((a) => a.resultado).join() === 'intento,ok,intento,ok,intento,ok');
    const sin = montar();
    sin.db.col('aiSettings').set('moderacionIa', { abierta: true });
    const sc = await sin.c(OWNER, { action: 'moderacion.sugerir', casoId: 'POST.p1' });
    check('J5) el puerto por defecto no está conectado: no inventa una sugerencia', sc.estado === 'sin-conectar' && sc.sugerencia === null && llamadasDeRed === 0);
    const claude = leer('functions/src/engine/providers/claude.ts');
    check('J6) el adaptador de Claude conoce claude-haiku-5-5 a 0,10/0,50 y ya no el Haiku retirado', /id: 'claude-haiku-5-5'.*usd: 0\.1, usdOutput: 0\.5/.test(claude) && !/claude-haiku-4-5/.test(claude));
  }

  /* ── K ─────────────────────────────────────────────────────────────────── */
  console.log('\n── K · Puertas ──');
  {
    const m = montar();
    const r = await m.c(OPERACIONES, { action: 'config.puertas' });
    const run = r.items.find((p) => p.id === 'runtime');
    const aut = r.items.find((p) => p.id === 'autonomia');
    const mod = r.items.find((p) => p.id === 'moderacionIa');
    check('K1) cada puerta: existe, abierta o cerrada; la que no existe está cerrada', run.existe && run.abierta === false && aut.abierta === true && mod.existe === false && mod.abierta === false && r.items.length === 8);
    check('K2) nada que parezca una credencial sale', !/NO-DEBE-SALIR/.test(JSON.stringify(r)) && aut.valores.topeDiario === 30);
  }


  /* ── M · número de cuenta de 12 dígitos y entidades ───────────────────── */
  console.log('\n── M · Número de cuenta y entidades ──');
  {
    const m = montar();
    const quitar = (x) => { const { correlationId: _c, generadoEn: _g, ...resto } = x; return resto; };
    const a = await m.cuentas(OWNER, { action: 'buscar', numeroDeCuenta: '0084 3217 50·00' });
    check('M1) 12 dígitos con separadores de pantalla: la cuenta, su número (…00) y el formato', a.encontrada && a.uid === 'cuentaA' && a.numeroDeCuenta === '008432175000' && a.formatoNumero === '12');
    check('M2) entidades: la cara real (01) y la Página (03), con su número; la cara Weë (02) NO sale ni deja hueco que la delate',
      JSON.stringify(a.entidades.map((e) => [e.secuencia, e.tipo, e.numero])) === JSON.stringify([[1, 'real', '008432175001'], [3, 'pagina', '008432175003']])
      && a.entidades[1].nombre === 'Café Ana' && !/ent_wee_a|WEE_PROFILE|008432175002|hidi_|Zorro/.test(JSON.stringify(a)) && a.vinculo.protegido === true);
    check('M3) la billetera cuelga del número de la cuenta, con su saldo', a.billetera.numero === '008432175000' && a.billetera.saldo === 250);
    const b = await m.cuentas(OWNER, { action: 'buscar', numeroDeCuenta: '008432175002' });
    check('M4) buscar el …02 da EXACTAMENTE lo mismo que el …00: no confirma que exista una cara Weë', JSON.stringify(quitar(b)) === JSON.stringify(quitar(a)));
    const c = await m.cuentas(OWNER, { action: 'buscar', numeroDeCuenta: '008432175057' });
    check('M5) y cualquier otra posición, también la cuenta', c.uid === 'cuentaA' && c.numeroDeCuenta === '008432175000');
    check('M6) la auditoría guarda el número de la CUENTA, no el …02 tecleado', auditoriaDe(m.db).filter((x) => x.accion === 'accountsAdmin.buscar').every((x) => x.recurso.id === '008432175000') && !auditoriaDe(m.db).some((x) => /008432175002/.test(JSON.stringify(x))));
    const n9 = await m.cuentas(OWNER, { action: 'buscar', numeroDeCuenta: '222-222-222' });
    check('M7) el formato antiguo de 9 dígitos sigue valiendo (sin números de entidad)', n9.uid === 'cuentaB' && n9.numeroDeCuenta === '222222222' && n9.formatoNumero === '9' && n9.entidades.length === 1 && n9.entidades[0].tipo === 'real' && n9.entidades[0].numero === null && n9.billetera.saldo === null);
    const n12de9 = await m.cuentas(OWNER, { action: 'buscar', numeroDeCuenta: '0222 2222 22·00' });
    check('M8) el de doce de una cuenta que aún tiene el de nueve (base 0 + los nueve) la encuentra', n12de9.uid === 'cuentaB');
    const corto = await intentar(() => m.cuentas(OWNER, { action: 'buscar', numeroDeCuenta: '12345' }));
    const ceros = await intentar(() => m.cuentas(OWNER, { action: 'buscar', numeroDeCuenta: '000000000000' }));
    const raro = await intentar(() => m.cuentas(OWNER, { action: 'buscar', numeroDeCuenta: '0084a3217500' }));
    check('M9) números que no lo son: rechazados (sin rellenar con ceros)', corto.code === 'invalid-argument' && ceros.code === 'invalid-argument' && raro.code === 'invalid-argument');
    const r = await m.c(OWNER, { action: 'cuentas.revelarVinculo', perfilId: 'hidi_cuentaA', motivo: 'seguridad', detalle: 'Comprobación de la numeración' });
    check('M10) la revelación sí da las entidades completas, con la cara Weë en la 02', r.numeroDeCuenta === '008432175000' && r.formatoNumero === '12' && JSON.stringify(r.entidades.map((e) => [e.secuencia, e.tipo, e.numero])) === JSON.stringify([[1, 'real', '008432175001'], [2, 'wee', '008432175002'], [3, 'pagina', '008432175003']]));
  }

  /* ── N · idiomas de las personas (solo agregados) ─────────────────────── */
  console.log('\n── N · Idiomas ──');
  {
    const m = montar();
    await m.c(OWNER, { action: 'comunidad.recalcular', dias: 60 });
    const r = await m.c(SOPORTE, { action: 'comunidad.resumen' });
    check('N1) idiomas elegidos por las personas (su cara real; la cara Weë no cuenta dos veces)', JSON.stringify(r.idiomas.items) === JSON.stringify([{ locale: 'en-US', usuarios: 1 }, { locale: 'es-MX', usuarios: 1 }, { locale: 'es-PE', usuarios: 1 }]) && r.idiomas.sinIdioma === 1 && r.idiomas.examinados === 4, JSON.stringify(r.idiomas.items));
    check('N2) el catálogo de la app y los locales que nadie usa todavía', r.idiomas.catalogo.length === 46 && r.idiomas.catalogo.includes('pt-BR') && r.idiomas.sinUsuarios.includes('pt-BR') && !r.idiomas.sinUsuarios.includes('es-PE') && r.idiomas.sinUsuarios.length === 43);
    check('N3) país × idioma: se ve que en Perú alguien usa Weë en inglés', r.paisIdioma.items.some((x) => x.pais === 'PE' && x.locale === 'en-US' && x.usuarios === 1) && r.paisIdioma.items.some((x) => x.pais === 'PE' && x.locale === 'es-PE'));
    const sem = r.idiomasPorSemana.semanas;
    check('N4) altas por idioma de las últimas 8 semanas (de lunes a domingo)', sem.length === 8 && sem[7].inicio === '2027-01-11' && sem[0].inicio === '2026-11-23' && sem[7].items.length === 3 && sem[7].sinIdioma === 1 && sem.slice(0, 7).every((x) => x.items.length === 0));
    check('N5) sin personas: ni ids, ni nombres, ni la cara Weë', !/cuenta[A-E]|hidi_|Zorro|Ana Real/.test(JSON.stringify({ i: r.idiomas, p: r.paisIdioma, s: r.idiomasPorSemana })));
    const app = leer('i18n/idiomas.ts');
    const deLaApp = [...app.slice(app.indexOf('export const LOCALES_CONTEMPLADOS')).split('];')[0].matchAll(/'([a-z]{2,3}-[A-Z]{2})'/g)].map((x) => x[1]);
    check('N6) todos los locales de la app de este árbol están en el catálogo de la consola', deLaApp.length > 0 && deLaApp.every((l) => r.idiomas.catalogo.includes(l)), deLaApp.filter((l) => !r.idiomas.catalogo.includes(l)).join());
  }


  /* ── O · la cola ordenada en la consulta (A6) y decisiones por lotes (M7) ── */
  console.log('\n── O · Cola a volumen ──');
  {
    const m = montar();
    for (let i = 0; i < 600; i++) {
      const id = `rep_${String(i).padStart(32, '0')}`;
      m.db.col('reports').set(id, { reportId: id, reporterAccountId: 'cuentaB', targetType: 'POST', targetId: `viejo${i}`, targetOwnerAccountId: 'cuentaC', reason: 'SPAM', status: 'RECEIVED', historyCount: 1, createdAt: T0 - 6 * D + i, updatedAt: T0 - 6 * D });
    }
    m.db.col('reports').set('rep_nuevo', { reportId: 'rep_nuevo', reporterAccountId: 'cuentaB', targetType: 'POST', targetId: 'p3', targetOwnerAccountId: 'cuentaC', reason: 'MINOR_SAFETY', status: 'RECEIVED', historyCount: 1, createdAt: T0 - 60_000, updatedAt: T0 });
    const r = await m.c(MODERADOR, { action: 'moderacion.cola', limit: 20 });
    check('O1) 600 SPAM antiguos y un crítico de hace un minuto: el crítico sale arriba', r.casos[0].gravedad === 'critica' && r.casos.some((c) => c.objetivo.id === 'p3' && c.motivos.includes('MINOR_SAFETY')), r.casos.slice(0, 3).map((c) => c.casoId).join());
    check('O2) por gravedad, con el cursor de la siguiente página de cada una', typeof r.siguiente.baja === 'string' && r.siguiente.critica === null && r.resumen.porGravedad.baja === 602 && r.casos.filter((c) => c.gravedad === 'baja').length === 20);
    const r2 = await m.c(MODERADOR, { action: 'moderacion.cola', limit: 20, gravedad: 'baja', cursor: r.siguiente.baja });
    const ids1 = new Set(r.casos.map((c) => c.casoId));
    check('O3) la página siguiente de esa gravedad sigue donde se quedó, sin repetir', r2.casos.length === 20 && r2.casos.every((c) => c.gravedad === 'baja' && !ids1.has(c.casoId)) && r2.siguiente.alta === null);
    const sinG = await intentar(() => m.c(MODERADOR, { action: 'moderacion.cola', cursor: r.siguiente.baja }));
    const malaG = await intentar(() => m.c(MODERADOR, { action: 'moderacion.cola', gravedad: 'urgente' }));
    check('O4) cursor sin gravedad, o una gravedad que no existe: rechazados', sinG.code === 'invalid-argument' && malaG.code === 'invalid-argument');
    const indices = JSON.parse(leer('firestore.indexes.json')).indexes;
    check('O5) con su índice compuesto (status, reason, createdAt)', indices.some((i) => i.collectionGroup === 'reports' && i.fields.map((f) => f.fieldPath).join() === 'status,reason,createdAt'));
  }
  {
    const m = montar();
    for (let i = 0; i < 200; i++) {
      const id = `rep_v${String(i).padStart(31, '0')}`;
      m.db.col('reports').set(id, { reportId: id, reporterAccountId: `cuenta${i % 2 ? 'B' : 'C'}`, targetType: 'POST', targetId: 'p1', targetOwnerAccountId: 'cuentaA', reason: 'SCAM', status: 'RECEIVED', historyCount: 1, createdAt: T0 - H + i, updatedAt: T0 });
    }
    const a = await m.c(OWNER, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'retirar', motivo: 'Estafa viral' });
    check('O6) M7: una decisión cierra como mucho 150 reportes y dice que quedan', a.reportesCerrados === 150 && a.quedanAbiertos === true && a.falta.contada === true);
    const b = await m.c(OWNER, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'retirar', motivo: 'Estafa viral' });
    check('O7) repetirla cierra el resto, y la falta no se cuenta dos veces por el mismo caso', b.reportesCerrados === 52 && b.quedanAbiertos === false && b.falta.contada === false && b.falta.motivoSinFalta === 'ya-contada-en-este-caso' && m.db.col('moderationStrikes/cuentaA/faltas').size === 1);
    const c = await intentar(() => m.c(OWNER, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'retirar', motivo: 'Estafa viral' }));
    check('O8) y ya no queda nada abierto', c.code === 'failed-precondition' && c.details?.motivo === 'sin-reportes-abiertos');
  }

  /* ── R · acciones sensibles: sesión reciente y segundo factor; límite de revelaciones (M8/M9) ── */
  console.log('\n── R · Acciones sensibles ──');
  {
    const s = (extra = {}) => ({ uid: 'duena', token: { admin: true, weeRole: 'owner', auth_time: T0_S - 60, ...extra } });
    const demoEmu = { GCLOUD_PROJECT: 'demo-x', FUNCTIONS_EMULATOR: 'true' };
    const prueba = (ses, env) => { try { exigirAccionSensible(ses, T0, env); return 'ok'; } catch (e) { return e.details?.motivo ?? e.code; } };
    check('R1) sesión de hace más de 10 minutos, o sin fecha: reautenticar', prueba(s({ auth_time: T0_S - 11 * 60 }), demoEmu) === 'reautenticar' && prueba(s({ auth_time: undefined }), demoEmu) === 'reautenticar');
    check('R2) el segundo factor de Firebase es OPCIONAL por defecto (la cuenta de Google ya puede tener el suyo), también en un proyecto real', prueba(s(), { GCLOUD_PROJECT: 'get-wee' }) === 'ok' && prueba(s(), { GCLOUD_PROJECT: 'get-wee', WEE_ADMIN_2FA: 'desactivado' }) === 'ok');
    check('R3) con segundo factor, también', prueba(s({ firebase: { sign_in_second_factor: 'totp' } }), { GCLOUD_PROJECT: 'get-wee' }) === 'ok');
    check('R4) con WEE_ADMIN_2FA=obligatorio se exige, en cualquier proyecto', prueba(s(), { GCLOUD_PROJECT: 'get-wee', WEE_ADMIN_2FA: 'obligatorio' }) === 'segundo-factor' && prueba(s(), { ...demoEmu, WEE_ADMIN_2FA: 'obligatorio' }) === 'segundo-factor' && prueba(s({ firebase: { sign_in_second_factor: 'totp' } }), { GCLOUD_PROJECT: 'get-wee', WEE_ADMIN_2FA: 'obligatorio' }) === 'ok');
    const m = montar();
    const viejo = { uid: 'duena', token: { admin: true, weeRole: 'owner', auth_time: T0_S - 3600, firebase: { sign_in_provider: 'google.com' } } };
    const rev = await intentar(() => m.c(viejo, { action: 'cuentas.revelarVinculo', perfilId: 'hidi_cuentaA', motivo: 'seguridad', detalle: 'Prueba de sesión antigua' }));
    check('R5) revelar con una sesión antigua: rechazado (reautenticar) y consta como denegado', rev.code === 'failed-precondition' && rev.details?.motivo === 'reautenticar' && auditoriaDe(m.db).some((a) => a.accion === 'consolaAdmin.cuentas.revelarVinculo' && a.resultado === 'denegado' && a.codigoDeError === 'reautenticar'));
    const ret = await intentar(() => m.c({ ...viejo, uid: 'moder1', token: { ...viejo.token, weeRole: 'moderation' } }, { action: 'moderacion.decidir', casoId: 'POST.p1', decision: 'retirar', motivo: 'Estafa: promete dinero fácil' }));
    check('R6) retirar con una sesión antigua: rechazado sin tocar nada', ret.code === 'failed-precondition' && ret.details?.motivo === 'reautenticar' && m.db.col('reports').get('rep_a1').status === 'RECEIVED');
    const man = await m.c({ ...viejo, uid: 'moder1', token: { ...viejo.token, weeRole: 'moderation' } }, { action: 'moderacion.decidir', casoId: 'POST.p2', decision: 'mantener', motivo: 'No es spam: es un Weël normal' });
    check('R7) mantener no es sensible: se puede con la sesión de siempre', man.reportesCerrados === 1);
    const lim = montar({ envLimite: { WEE_ADMIN_REVELACIONES_DIA: '2' } });
    const pedir = () => intentar(() => lim.c(OWNER, { action: 'cuentas.revelarVinculo', perfilId: 'hidi_cuentaA', motivo: 'seguridad', detalle: 'Prueba del límite diario' }));
    const [x1, x2, x3] = [await pedir(), await pedir(), await pedir()];
    check('R8) M9: pasado el tope diario, resource-exhausted y consta como denegado', x1.ok && x2.ok && x3.code === 'resource-exhausted' && x3.details?.motivo === 'limite-de-revelaciones' && auditoriaDe(lim.db).some((a) => a.resultado === 'denegado' && a.codigoDeError === 'limite-de-revelaciones') && lim.db.col('adminRateLimits').get('duena_2027-01-15').revelaciones === 2);
    check('R9) el tope por defecto es 20 y nunca pasa de 50', topeDeRevelaciones({}) === 20 && topeDeRevelaciones({ WEE_ADMIN_REVELACIONES_DIA: '500' }) === 50 && topeDeRevelaciones({ WEE_ADMIN_REVELACIONES_DIA: 'x' }) === 20);
    check('R10) reglas: el contador y las estadísticas, cerrados a los clientes', /match \/adminRateLimits\/\{clave\} \{\s*allow read, write: if false;/.test(leer('firestore.rules')) && /match \/communityStats\/\{id\} \{\s*allow read, write: if false;/.test(leer('firestore.rules')));
    check('R11) el programado está exportado y marcado «no se despliega»', /estadisticasDeComunidad/.test(leer('functions/src/index.ts')) && JSON.parse(leer('ops/despliegue/grupos.json')).no_se_despliegan.some((g) => g.funcion === 'estadisticasDeComunidad'));
  }


  /* ── S · la puerta de la consola: solo Google, solo con rol, correo verificado (decisión del dueño, 2026-11-29) ── */
  console.log('\n── S · Puerta de la consola ──');
  {
    const real = { GCLOUD_PROJECT: 'get-wee' };
    const demoEmu = { GCLOUD_PROJECT: 'demo-x', FUNCTIONS_EMULATOR: 'true' };
    const ses = (token, emailVerificado = true) => ({ uid: 'duena', token: { admin: true, weeRole: 'owner', ...token }, emailVerificado });
    check('S1) proveedor password en un proyecto real: sin acceso', accesoDeConsola(ses({ firebase: { sign_in_provider: 'password' } }), real) === false);
    check('S2) Google con el correo SIN verificar: sin acceso', accesoDeConsola(ses({ firebase: { sign_in_provider: 'google.com' } }, false), real) === false);
    check('S3) Google sin rol (administración heredada): sin acceso', accesoDeConsola({ uid: 'x', token: { admin: true, firebase: { sign_in_provider: 'google.com' } }, emailVerificado: true }, real) === false);
    check('S4) owner con Google y correo verificado: entra', accesoDeConsola(ses({ firebase: { sign_in_provider: 'google.com' } }), real) === true);
    check('S5) en el emulador de un demo-*, también con contraseña', accesoDeConsola(ses({ firebase: { sign_in_provider: 'password' } }), demoEmu) === true && accesoDeConsola(ses({ firebase: { sign_in_provider: 'password' } }), { GCLOUD_PROJECT: 'demo-x' }) === false && accesoDeConsola(ses({ firebase: { sign_in_provider: 'password' } }), { GCLOUD_PROJECT: 'get-wee', FUNCTIONS_EMULATOR: 'true' }) === false);
    check('S6) ni anónimo ni ningún otro proveedor', accesoDeConsola(ses({ firebase: { sign_in_provider: 'anonymous' } }), demoEmu) === false && accesoDeConsola(ses({}), demoEmu) === false);

    /* Por las callables, en «proyecto real» (las variables solo durante esta sección). */
    const antes = { p: process.env.GCLOUD_PROJECT, e: process.env.FUNCTIONS_EMULATOR };
    process.env.GCLOUD_PROJECT = 'get-wee'; delete process.env.FUNCTIONS_EMULATOR;
    try {
      const m = montar();
      const conPassword = await intentar(() => m.c({ uid: 'duena', token: { admin: true, weeRole: 'owner', firebase: { sign_in_provider: 'password' } } }, { action: 'config.puertas' }));
      const sinVerificar = await intentar(() => m.c({ uid: 'duena', emailVerificado: false, token: { admin: true, weeRole: 'owner', firebase: { sign_in_provider: 'google.com' } } }, { action: 'config.puertas' }));
      const legado = await intentar(() => m.cuentas({ uid: 'admin1', token: { admin: true, firebase: { sign_in_provider: 'google.com' } } }, { action: 'buscar', uid: 'cuentaA' }));
      const dueña = await m.c(OWNER, { action: 'config.puertas' });
      const motivos = [conPassword, sinVerificar, legado].map((x) => `${x.code}:${x.details?.motivo}`);
      check('S7) por la callable: contraseña, correo sin verificar y sin rol → el MISMO sin-acceso; la dueña con Google entra', motivos.every((x) => x === 'permission-denied:sin-acceso') && dueña.items.length === 8, motivos.join(' '));
      check('S8) esos rechazos de administración constan (consola.acceso, sin correo)', auditoriaDe(m.db).filter((a) => a.accion === 'consola.acceso' && a.resultado === 'denegado' && a.codigoDeError === 'sin-acceso').length === 3 && !/@/.test(JSON.stringify(auditoriaDe(m.db))));
      const desconocido = { uid: 'intruso', token: { firebase: { sign_in_provider: 'google.com' }, email: 'alguien@ejemplo.com' } };
      const intentos = [];
      for (let i = 0; i < 6; i++) intentos.push(await intentar(() => m.c(desconocido, { action: 'dinero.resumen' })));
      const deIntruso = auditoriaDe(m.db).filter((a) => a.actorUid === 'intruso');
      check('S9) quien no es administración: sin-acceso, auditado con uid y proveedor, nunca el correo, y el 6.º intento del día ya no escribe', intentos.every((x) => x.code === 'permission-denied' && x.details?.motivo === 'sin-acceso') && deIntruso.length === 5 && deIntruso.every((a) => a.accion === 'consola.acceso' && a.metadatos.proveedor === 'google.com' && !/alguien@/.test(JSON.stringify(a))) && m.db.col('adminRateLimits').get('acceso_intruso_2027-01-15').intentos === 5);
      m.db.col('adminRateLimits').set('acceso_global_2027-01-15', { intentos: 200 });
      const otro = await intentar(() => m.c({ uid: 'otroIntruso', token: {} }, { action: 'opsAdmin' }));
      check('S10) con el tope global del día alcanzado, la misma respuesta y ninguna entrada más', otro.details?.motivo === 'sin-acceso' && !auditoriaDe(m.db).some((a) => a.actorUid === 'otroIntruso'));
      const sinSesion = await intentar(() => m.c(undefined, { action: 'dinero.resumen' }));
      check('S11) sin sesión sigue siendo unauthenticated (y no se anota nada)', sinSesion.code === 'unauthenticated');
    } finally {
      process.env.GCLOUD_PROJECT = antes.p; if (antes.e === undefined) delete process.env.FUNCTIONS_EMULATOR; else process.env.FUNCTIONS_EMULATOR = antes.e;
    }
    const m2 = montar();
    const enEmu = await m2.c({ uid: 'duena', token: { admin: true, weeRole: 'owner', firebase: { sign_in_provider: 'password' } } }, { action: 'config.puertas' });
    check('S12) en el emulador de un demo-*, la dueña entra con correo y contraseña', enEmu.items.length === 8);
    const antiguas = leer('functions/src/engine/admin.ts') + leer('functions/src/credits/index.ts') + leer('functions/src/moderation/index.ts');
    check('S13) las callables antiguas que usa la app no pasan por la puerta de la consola', !/puertaDeConsola/.test(antiguas));
    check('S14) asignar-owner avisa (sin bloquear) si la cuenta no es de Google o no tiene el correo verificado', avisosDeAcceso({ providerData: [{ providerId: 'password' }], emailVerified: false }).length === 2 && avisosDeAcceso({ providerData: [{ providerId: 'google.com' }], emailVerified: true }).length === 0);
  }

  /* ── T · ronda 2 de la auditoría ──────────────────────────────────────── */
  console.log('\n── T · Ronda 2 ──');
  {
    /* A-4: «solo texto» no depende de las 100 denuncias que traiga la consulta. */
    let recibido = null;
    const puerto = { sugerir: async (e) => { recibido = e; return { decision: 'retirar', gravedad: 'alta', confianza: 0.8, motivo: 'x', modelo: 'claude-haiku-5-5' }; } };
    const m = montar({ ia: puerto });
    m.db.col('aiSettings').set('moderacionIa', { abierta: true, modo: 'sombra' });
    for (let i = 0; i < 150; i++) m.db.col('reports').set(`rep_viral${String(i).padStart(3, '0')}`, { targetType: 'POST', targetId: 'p1', reason: 'SPAM', status: 'RECEIVED', reporterAccountId: `r${i}`, createdAt: T0 - 5 * D + i });
    m.db.col('reports').set('rep_viral_menor', { targetType: 'POST', targetId: 'p1', reason: 'MINOR_SAFETY', status: 'RECEIVED', reporterAccountId: 'rX', createdAt: T0 - D });
    await m.c(MODERADOR, { action: 'moderacion.sugerir', casoId: 'POST.p1' });
    check('T1) A-4: con 150 denuncias de spam y UNA de menores fuera de las 100 primeras, la IA no recibe imágenes', recibido && recibido.soloTexto === true && recibido.imagenes.length === 0);

    /* M7: un caso viral con más de 100 denuncias cerradas sigue «abierto» si hay alguna abierta. */
    const m2 = montar();
    for (let i = 0; i < 120; i++) m2.db.col('reports').set(`rep_cerr${String(i).padStart(3, '0')}`, { targetType: 'POST', targetId: 'p9', reason: 'SPAM', status: 'DISMISSED', reporterAccountId: `c${i}`, createdAt: T0 - 9 * D + i });
    m2.db.col('reports').set('rep_zabierta', { targetType: 'POST', targetId: 'p9', reason: 'HATE', status: 'RECEIVED', reporterAccountId: 'cZ', createdAt: T0 - D });
    const caso = await m2.c(OWNER, { action: 'moderacion.caso', casoId: 'POST.p9' });
    check('T2) M7: con 120 denuncias cerradas delante, el caso sale ABIERTO por la que queda abierta', caso.abierto === true && caso.reportes.length === 1 && caso.reportes[0].estado === 'RECEIVED' && caso.reportes[0].motivo === 'HATE');

    /* Fragmentos de creditStats: base + shards, en los dos nombres de día. */
    const m3 = montar();
    const dia = new Date(T0).toISOString().slice(0, 10);
    m3.db.col('creditStats').set('global', { totalPurchased: 100, totalSpent: 10 });
    m3.db.col('creditStats/global/shards').set('0', { totalPurchased: 5, totalSpent: 1, byService: { ai_text: { spent: 1 } } });
    m3.db.col('creditStats/global/shards').set('1', { totalPurchased: 7, byService: { ai_text: { spent: 2 } } });
    const baseDelDia = m3.db.col('creditStats').get(`daily_${dia}`) ?? {};
    m3.db.col(`creditStats/daily_${dia}/shards`).set('0', { totalPurchased: 2, totalSpent: 1 });
    m3.db.col(`creditStats/daily_${dia}/shards`).set('7', { totalPurchased: 1, totalSpent: 1 });
    const dinero = await m3.c(OWNER, { action: 'dinero.resumen' });
    const hoy = dinero.serie.find((x) => x.dia === dia);
    check('T3) creditStats repartido (esquema del PR #50: daily_YYYY-MM-DD/shards/{k}): suma el padre y todos sus fragmentos', dinero.totales.vendidos === 112 && dinero.totales.gastados === 11 && hoy && hoy.vendidos === (baseDelDia.totalPurchased ?? 0) + 3 && hoy.gastados === (baseDelDia.totalSpent ?? 0) + 2);

    /* B-4: un uid con `_` o `-` se busca normal; solo el prefijo heredado `hidi_` responde «no encontrada». */
    const m4 = montar();
    const conGuion = await intentar(() => m4.cuentas(OWNER, { action: 'buscar', uid: 'cuenta_sistema-1' }));
    const hidi = await m4.cuentas(OWNER, { action: 'buscar', uid: 'hidi_cuentaA' });
    /* Un uid con _ o - ya no se convierte en «no encontrada» de antemano: pasa a la validación normal de identificadores de cuenta. */
    check('T4) B-4: «hidi_…» responde «no encontrada»; un uid con _ o - va a la validación normal (no al atajo de A4)', hidi.encontrada === false && (conGuion.ok || conGuion.code === 'invalid-argument'));
  }

  /* ── U · ronda 2: estadísticas sin techo, tope de recalcular, auditoría con cursor, techos de dinero ── */
  console.log('\n── U · Ronda 2 (M-9, B-5, L9, L10) ──');
  {
    /* M-9: 21 000 caras reales en UN día (por encima del antiguo techo de 20 000): cifras exactas, sin «parcial». */
    const m = montar();
    const usuarios = m.db.col('users');
    for (let i = 0; i < 21_000; i++) usuarios.set(`masa${i}`, { uid: `masa${i}`, profileType: 'real', country: i % 3 === 0 ? 'PE' : i % 3 === 1 ? 'MX' : 'XX', language: i % 2 ? 'es-PE' : 'en-US', createdAt: ts(T0 - 2 * H - (i % 1000)) });
    const dia = await calcularDia(m.db, '2027-01-15', T0);
    check('U1) M-9: un día con 21 000 caras reales sale entero (count(), sin techo) y no «parcial»', dia.perfilesReales === 21_004 && dia.parcial === false && dia.metodo === 'count', `${dia.perfilesReales} ${dia.parcial}`);
    check('U2) M-9: país por agregados del catálogo; lo que no es del catálogo cuenta como «sin país», sin perder a nadie', dia.paises.PE === 7000 + 2 && dia.paises.MX === 7000 + 1 && !('XX' in dia.paises) && dia.sinPais === 21_004 - suma(dia.paises), JSON.stringify(dia.paises));
    check('U3) M-9: idioma y país×idioma por agregados', dia.idiomas['es-PE'] === 10_500 + 1 && dia.idiomas['en-US'] === 10_500 + 1 && dia.paisIdioma.PE['en-US'] >= 1, JSON.stringify(dia.idiomas));
    const conteosAntes = m.db.conteos;
    const t1 = await calcularTotales(m.db, T0);
    const t2 = await calcularTotales(m.db, T0 + H);
    check('U4) totales: el primer recuento es completo y guarda su base', t1.recuento === 'completo' && t1.baseEn === T0 && t1.perfilesReales === 21_004);
    m.db.col('users').set('nuevaHora', { uid: 'nuevaHora', profileType: 'real', createdAt: ts(T0 + 30 * 60_000) });
    const t3 = await calcularTotales(m.db, T0 + 2 * H);
    check('U5) totales: entre recuentos completos, base + lo creado desde la base (no la colección entera)', t2.recuento === 'base+nuevos' && t3.recuento === 'base+nuevos' && t3.perfilesReales === 21_005 && t3.baseEn === T0 && m.db.conteos > conteosAntes, JSON.stringify([t2.recuento, t3.recuento, t3.perfilesReales, t3.baseEn]));
    const t4 = await calcularTotales(m.db, T0 + 25 * H);
    check('U6) totales: pasadas 24 h, recuento completo otra vez', t4.recuento === 'completo' && t4.baseEn === T0 + 25 * H);
    check('U7) M-9: índices de los agregados declarados', ['profileType,country,createdAt', 'profileType,language,createdAt', 'profileType,country,language,createdAt'].every((f) => JSON.parse(leer('firestore.indexes.json')).indexes.some((i) => i.collectionGroup === 'users' && i.fields.map((x) => x.fieldPath).join() === f)) && JSON.parse(leer('firestore.indexes.json')).indexes.some((i) => i.collectionGroup === 'posts' && i.fields.map((x) => x.fieldPath).join() === 'isWeel,createdAt'));
    check('U8) M-9: horas entre recuentos completos, acotadas', horasEntreTotalesCompletos({}) === 24 && horasEntreTotalesCompletos({ WEE_CONSOLA_TOTALES_CADA_H: '6' }) === 6 && horasEntreTotalesCompletos({ WEE_CONSOLA_TOTALES_CADA_H: '0' }) === 24 && horasEntreTotalesCompletos({ WEE_CONSOLA_TOTALES_CADA_H: '9999' }) === 24);
  }
  {
    /* B-5: frecuencia y coste de recalcular. */
    const m = montar();
    const primero = await m.c(OWNER, { action: 'comunidad.recalcular', dias: 5 });
    const segundo = await intentar(() => m.c(OWNER, { action: 'comunidad.recalcular', dias: 5 }));
    check('U9) B-5: un segundo recálculo antes de 15 min se rechaza (resource-exhausted, recalculo-reciente) y consta como denegado', primero.dias === 5 && segundo.code === 'resource-exhausted' && segundo.details?.motivo === 'recalculo-reciente' && auditoriaDe(m.db).some((a) => a.accion === 'consolaAdmin.comunidad.recalcular' && (a.resultado === 'error' || a.resultado === 'denegado')));
    const limite = crearLimiteDeRecalculo({ db: m.db, env: {} });
    const db2 = crearDb({});
    const lim2 = crearLimiteDeRecalculo({ db: db2, env: { WEE_CONSOLA_RECALCULO_DIAS_DIA: '100', WEE_CONSOLA_RECALCULO_INTERVALO_MIN: '1' } });
    const a = await lim2(60, T0);
    const b = await intentar(() => lim2(60, T0 + 2 * 60_000));
    const c = await lim2(40, T0 + 4 * 60_000);
    const e = await intentar(() => lim2(1, T0 + 6 * 60_000));
    const otroDia = await lim2(60, T0 + D);
    check('U10) B-5: cupo de días recalculados por día (coste), por día UTC', a.diasUsados === 60 && b.code === 'resource-exhausted' && b.details?.motivo === 'recalculo-sin-cupo' && c.diasUsados === 100 && e.code === 'resource-exhausted' && otroDia.diasUsados === 60);
    check('U11) B-5: topes con valores por defecto y máximos duros', JSON.stringify(topesDeRecalculo({})) === JSON.stringify({ intervaloMin: 15, diasPorDia: 120 }) && topesDeRecalculo({ WEE_CONSOLA_RECALCULO_DIAS_DIA: '100000' }).diasPorDia === 120 && typeof limite === 'function');
    check('U12) B-5: recalcular sigue pidiendo autenticación reciente', /comunidad\.recalcular[\s\S]{0,400}sensible: true/.test(leer('functions/src/admin/consola/index.ts')));
  }
  {
    /* L9: auditoría con filtros en el servidor y cursor. */
    const db = crearDb({});
    let reloj = T0;
    const aud = crearAuditoria({ db, ahora: () => ++reloj, entorno: 'demo-prueba' });
    for (let i = 0; i < 30; i++) await aud.registrar({ actorUid: i % 2 ? 'duena' : 'moder1', actorRol: i % 2 ? 'owner' : 'moderation', accion: i % 3 ? 'opsAdmin.trabajos' : 'consolaAdmin.moderacion.decidir', recurso: { tipo: 'x' }, resultado: i % 5 === 0 ? 'denegado' : 'ok', correlationId: `adm_${i}` });
    const p1 = await aud.leer({ limit: 4, filtros: { resultado: 'denegado' } });
    const p2 = await aud.leer({ limit: 4, filtros: { resultado: 'denegado' }, cursor: p1.cursor });
    const vistos = [...p1.items, ...p2.items].map((x) => x.correlationId);
    check('U13) L9: filtro por resultado en el servidor y cursor sin repetir ni saltar', p1.items.length === 4 && p1.items.every((x) => x.resultado === 'denegado') && p1.cursor && p2.items.length === 2 && !p2.cursor && new Set(vistos).size === 6 && p1.items[0].en > p1.items[3].en, JSON.stringify(vistos));
    const combinado = await aud.leer({ limit: 50, filtros: { actorUid: 'duena', accion: 'opsAdmin.trabajos' } });
    check('U14) L9: filtros combinables (quién + acción)', combinado.items.length > 0 && combinado.items.every((x) => x.actorUid === 'duena' && x.accion === 'opsAdmin.trabajos'));
    const perdido = await intentar(() => aud.leer({ limit: 5, cursor: 'noExiste' }));
    check('U15) L9: un cursor que ya no existe se dice (no se vuelve a empezar en silencio)', perdido.code === 'failed-precondition');
    const malos = [{ resultado: 'borrado' }, { accion: 'x; drop' }, { actorUid: '../x' }, { cursor: 'a/b' }].map((d) => { try { leerConsultaDeAuditoria(d); return 'ok'; } catch (e) { return e.code; } });
    const bueno = leerConsultaDeAuditoria({ resultado: 'ok', accion: 'consolaAdmin.dinero.resumen', actorUid: 'duena', cursor: 'abc123' });
    check('U16) L9: la consulta se valida antes de leer', malos.every((c) => c === 'invalid-argument') && bueno.filtros.resultado === 'ok' && bueno.cursor === 'abc123', JSON.stringify(malos));
    check('U17) L9: índices (campo, en DESC) del registro', ['resultado', 'accion', 'actorUid'].every((f) => JSON.parse(leer('firestore.indexes.json')).indexes.some((i) => i.collectionGroup === 'adminAudit' && i.fields.map((x) => `${x.fieldPath}:${x.order}`).join() === `${f}:ASCENDING,en:DESCENDING`)));
  }
  {
    /* L10: los techos de Dinero, configurables y con máximo duro. */
    check('U18) L10: techos por defecto', JSON.stringify(techosDeDinero({})) === JSON.stringify({ compras: 2000, reservas: 1000, colgadaH: 2 }));
    check('U19) L10: se suben por variable, nunca por encima del máximo', techosDeDinero({ WEE_CONSOLA_TECHO_COMPRAS: '5000', WEE_CONSOLA_TECHO_RESERVAS: '3000', WEE_CONSOLA_RESERVA_COLGADA_H: '6' }).compras === 5000 && techosDeDinero({ WEE_CONSOLA_TECHO_COMPRAS: '999999' }).compras === 2000 && techosDeDinero({ WEE_CONSOLA_TECHO_RESERVAS: 'x' }).reservas === 1000);
    const db = crearDb(SEMILLA());
    const r = await crearDinero({ db, ahora: () => T0, env: { WEE_CONSOLA_TECHO_RESERVAS: '100', WEE_CONSOLA_RESERVA_COLGADA_H: '1' } }).resumen();
    check('U20) L10: la respuesta dice el techo aplicado y usa el umbral de «colgada» configurado', r.reservadas.techo === 100 && r.compras.techo === 2000 && r.reservadas.colgadaH === 1 && r.reservadas.colgadas === 1);
  }

  {
    /* L8: seudónimo HMAC con la sal de Secret Manager, por nombre. */
    const { seudonimo, salDeSeudonimo } = lib('admin/consola/comun.js');
    const { createHash, createHmac } = await import('node:crypto');
    const SAL = 'una-sal-larga-de-prueba-0123';
    const antiguo = `per_${createHash('sha256').update('wee-consola|cuentaB', 'utf8').digest('hex').slice(0, 10)}`;
    const conSal = seudonimo('cuentaB', SAL);
    const esperado = `per_${createHmac('sha256', SAL).update('wee-consola|cuentaB', 'utf8').digest('hex').slice(0, 10)}`;
    check('U21) L8: con sal, HMAC estable y distinto del antiguo sha256 recalculable', conSal === esperado && conSal !== antiguo && conSal !== seudonimo('cuentaB', 'otra-sal-larga-de-prueba-999'));
    check('U22) L8: sin sal en un proyecto real no hay seudónimo; solo el emulador de un demo-* tiene sal de demostración', salDeSeudonimo({ GCLOUD_PROJECT: 'get-wee' }) === null && seudonimo('cuentaB', null) === null && typeof salDeSeudonimo({ GCLOUD_PROJECT: 'demo-x', FUNCTIONS_EMULATOR: 'true' }) === 'string');
    const sec = leer('functions/src/secrets.ts');
    const idx = leer('functions/src/admin/index.ts');
    const comun = leer('functions/src/admin/consola/comun.ts');
    check('U23) L8: la sal se declara por nombre y solo la monta consolaAdmin; el seudónimo ya no es sha256', sec.includes("CONSOLA_SECRET_NAMES = ['WEE_CONSOLA_SAL_SEUDONIMO']") && idx.includes('consolaAdmin = onCall({ ...OPTS, secrets: CONSOLA_SECRETS }') && !comun.includes("createHash('sha256')") && comun.includes("createHmac('sha256', sal)"));
  }

  /* ── L · el código ─────────────────────────────────────────────────────── */
  console.log('\n── L · El código ──');
  const consola = fs.readdirSync(path.join(RAIZ, 'functions/src/admin/consola')).map((f) => leer(`functions/src/admin/consola/${f}`)).join('\n');
  check('L1) la consola no llama a la red ni a ningún proveedor directamente', !/fetch\(|https?:\/\/api\.|x-api-key/.test(consola));
  check('L2) no mueve Credits ni toca Auth ni claims', !/spendCredits|grantCredits|refundCredits|creditEngine|setCustomUserClaims|updateUser|revokeRefreshTokens/.test(consola));
  check('L3) no mira isAdmin por su cuenta: usa la puerta común', !/isAdmin/.test(consola) && /autorizarAdministracion|lecturaAuditada|lecturaSinAuditar/.test(consola));
  check('L4) consolaAdmin está exportada y marcada «no se despliega»', /consolaAdmin/.test(leer('functions/src/index.ts')) && JSON.parse(leer('ops/despliegue/grupos.json')).no_se_despliegan.some((g) => g.funcion === 'consolaAdmin'));
  check('L5) reglas: faltas, sanciones y sugerencias cerradas a los clientes', /match \/moderationStrikes\/\{cuenta\} \{\s*allow read, write: if false;/.test(leer('firestore.rules')) && /match \/moderationEnforcement\/\{cuenta\} \{\s*allow read, write: if false;/.test(leer('firestore.rules')) && /match \/moderationAiSuggestions\/\{casoId\} \{\s*allow read, write: if false;/.test(leer('firestore.rules')));
  check('L6) índice de compras por tipo y fecha', JSON.parse(leer('firestore.indexes.json')).indexes.some((i) => i.collectionGroup === 'creditTransactions' && i.fields.map((f) => f.fieldPath).join() === 'type,createdAt'));
});

console.log(failures === 0 ? '\n✅ admin-consola: todo en orden' : `\n❌ admin-consola: ${failures} fallo(s)`);
process.exit(failures === 0 ? 0 : 1);

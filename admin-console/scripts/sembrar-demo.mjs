#!/usr/bin/env node
/*
 * SEMILLA DE DEMOSTRACIÓN DE LA CONSOLA v2 — SOLO EN EL EMULADOR DE FIRESTORE (proyecto demo-*).
 *
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:28080 WEE_EMULADOR_PROYECTO=demo-wee-consola node admin-console/scripts/sembrar-demo.mjs
 *
 * (lo llama `demo-local.mjs`, que arranca los emuladores en puertos alternos). Escribe datos INVENTADOS y realistas para
 * ver la consola llena: ~150 cuentas de los últimos 30 días (PE, MX, CO, AR, CL, ES, US, BR), sus Perfiles Reales y ~60
 * Perfiles Weë (con su idioma elegido), entidades y Páginas, números de cuenta de 12 dígitos (y 3 de 9), ËContacts, ~300 publicaciones con Weëls y titulares de los motores, ~25 denuncias de los 14 motivos
 * (algunas críticas y vencidas, y un autor con 2 faltas vigentes), los acumulados de Credits, compras del mes por
 * proveedor, reservas viejas, el gasto de IA del mes por proveedor y las puertas.
 *
 * Qué NO puede hacer: correr contra un proyecto que no sea demo-*, ni contra un host que no sea de esta máquina, ni con
 * credenciales de Google en el entorno. Usa firebase-admin de ../functions/node_modules sin ninguna credencial.
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const HOSTS_LOCALES = ['127.0.0.1', 'localhost', '[::1]'];

export const motivosParaNoSembrar = ({ proyecto, host, env = {} }) => {
  const motivos = [];
  if (!proyecto || !String(proyecto).startsWith('demo-')) motivos.push(`el proyecto «${proyecto}» no es demo-*`);
  if (!host || !HOSTS_LOCALES.includes(String(host).replace(/:\d+$/, '')) || !/:\d{1,5}$/.test(String(host))) motivos.push(`FIRESTORE_EMULATOR_HOST «${host}» no es un emulador de esta máquina con puerto`);
  if (env.GOOGLE_APPLICATION_CREDENTIALS) motivos.push('GOOGLE_APPLICATION_CREDENTIALS está definida');
  for (const v of ['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT']) if (env[v] && !String(env[v]).startsWith('demo-')) motivos.push(`${v} apunta a un proyecto real`);
  return motivos;
};

/* Pseudoaleatorio con semilla: la demo sale igual cada vez. */
const azar = (semilla) => () => { semilla = (semilla * 1664525 + 1013904223) % 4294967296; return semilla / 4294967296; };

export const sembrar = async ({ proyecto, ahora = Date.now() } = {}) => {
  const require = createRequire(path.resolve(aqui, '../../functions/package.json'));
  const admin = require('firebase-admin');
  const { Timestamp } = require('firebase-admin/firestore');
  const app = admin.apps.find((a) => a?.name === 'semilla-demo') ?? admin.initializeApp({ projectId: proyecto }, 'semilla-demo');
  const db = app.firestore();
  const r = azar(20261128);
  const elegir = (xs) => xs[Math.floor(r() * xs.length)];
  const H = 3_600_000, D = 24 * H;
  const ts = (ms) => Timestamp.fromMillis(Math.round(ms));
  const dia = (t) => new Date(t).toISOString().slice(0, 10);

  const lotes = [];
  let lote = db.batch(), n = 0;
  const poner = (ref, datos) => { lote.set(ref, datos); if (++n >= 400) { lotes.push(lote); lote = db.batch(); n = 0; } };

  /* ── Cuentas y caras ── */
  const PAISES = ['PE', 'PE', 'PE', 'PE', 'MX', 'MX', 'CO', 'CO', 'AR', 'CL', 'ES', 'US', 'BR', 'BR'];
  const NOMBRES = ['Lucía', 'Mateo', 'Valentina', 'Santiago', 'Camila', 'Diego', 'Sofía', 'Joaquín', 'Isabella', 'Martín', 'Renata', 'Thiago', 'Ximena', 'Bruno', 'Antonella', 'Gael', 'Mariana', 'Emilio', 'Daniela', 'Nicolás'];
  const APODOS = ['Zorro Azul', 'Luna Roja', 'Neón', 'Pixel', 'Cóndor', 'Brisa', 'Eco', 'Nébula', 'Kai', 'Atlas', 'Ámbar', 'Rayo', 'Sombra', 'Quetzal', 'Ola'];
  /*
   * El idioma lo ELIGE la persona (`users.language`, locale completo); el país no lo decide. Para la demo: lo habitual
   * de cada país, algún peruano en inglés o portugués, y un 12 % que nunca eligió (sin campo).
   */
  const IDIOMAS_POR_PAIS = { PE: ['es-PE', 'es-PE', 'es-PE', 'es-PE', 'es-PE', 'en-US', 'pt-BR'], MX: ['es-MX', 'es-MX', 'es-MX', 'en-US'], CO: ['es-MX', 'es-ES', 'es-PE'], AR: ['es-ES', 'es-MX', 'it-IT'], CL: ['es-PE', 'es-ES'], ES: ['es-ES', 'es-ES', 'ca-ES', 'en-GB'], US: ['en-US', 'en-US', 'es-MX'], BR: ['pt-BR', 'pt-BR', 'pt-BR', 'en-US'] };
  const idiomaDe = (pais) => (r() < 0.12 ? null : elegir(IDIOMAS_POR_PAIS[pais] ?? ['en-US', 'es-PE', 'fr-FR']));
  const cuentas = [];
  for (let i = 1; i <= 150; i++) {
    /* Solo letras y números, como un uid de Firebase (`FORMA_DE_ID_DE_CUENTA`). */
    const id = `demoC${String(i).padStart(3, '0')}`;
    /* Más altas los últimos días: Weë está creciendo. */
    const creado = ahora - Math.pow(r(), 1.8) * 30 * D;
    const pais = r() < 0.06 ? null : elegir(PAISES);
    const nombre = `${elegir(NOMBRES)} ${String.fromCharCode(65 + Math.floor(r() * 26))}.`;
    const usuario = `${nombre.split(' ')[0].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}${i}`;
    /*
     * Número de cuenta (IDENTITY.md §3): 12 dígitos, texto, terminado en 00 (la cuenta y su billetera). Tres cuentas
     * conservan el de 9 dígitos de antes de la migración, que la consola también tiene que leer.
     */
    const antiguo = i === 3 || i === 47 || i === 120;
    const numero = antiguo ? String(100000000 + i * 7919) : `${String(1000000000 + Math.floor(r() * 8999999999)).slice(0, 10)}00`;
    const idioma = idiomaDe(pais);
    const entReal = `ent_${id.toLowerCase()}r`;
    cuentas.push({ id, creado, pais, tieneWee: i % 5 < 2, usuario, numero, idioma });
    poner(db.collection('accounts').doc(id), { accountId: id, accountNumber: numero, status: 'ACTIVE', createdAt: Math.round(creado) });
    poner(db.collection('accountNumbers').doc(numero), { accountId: id, createdAt: Math.round(creado) });
    poner(db.collection('entities').doc(entReal), { entityId: entReal, ownerAccountId: id, entityType: 'REAL_PROFILE', entitySequence: 1, profileRef: { coleccion: 'users', uid: id }, status: 'ACTIVE', createdAt: Math.round(creado), updatedAt: Math.round(creado) });
    poner(db.collection('users').doc(id), {
      uid: id, entityId: entReal, profileType: 'real', displayName: nombre, username: usuario, bio: '', ...(pais ? { country: pais } : {}), ...(idioma ? { language: idioma } : {}),
      creditsBalance: Math.floor(r() * 12) * 100, followers: Math.floor(r() * 300), following: Math.floor(r() * 200), posts: 0, createdAt: ts(creado), updatedAt: ts(creado),
    });
  }
  /* `clave`: cómo nombra la falta a la cara que la generó (su entityId, o el id del documento si es heredada y no lo tiene). */
  const caras = cuentas.map((c) => ({ id: c.id, cuenta: c.id, tipo: 'real', clave: `ent_${c.id.toLowerCase()}r` }));
  for (const c of cuentas.filter((x) => x.tieneWee)) {
    const id = `hidi_${c.id}`;
    const apodo = `${elegir(APODOS)} ${Math.floor(r() * 90 + 10)}`;
    /* Su entidad (secuencia 2) existe siempre; la mitad de las caras heredadas aún no tiene `entityId` en `users`. */
    const entWee = `ent_${Math.floor(r() * 1e12).toString(36)}`;
    const conEntidad = r() < 0.5;
    poner(db.collection('entities').doc(entWee), { entityId: entWee, ownerAccountId: c.id, entityType: 'WEE_PROFILE', entitySequence: 2, profileRef: { coleccion: 'users', uid: id }, status: 'ACTIVE', createdAt: Math.round(c.creado + H), updatedAt: Math.round(c.creado + H) });
    poner(db.collection('users').doc(id), {
      uid: id, profileType: 'hidi', linkedAccountId: c.id, displayName: apodo, username: apodo.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''),
      ...(conEntidad ? { entityId: entWee } : {}), ...(c.idioma ? { language: c.idioma } : {}), bio: '', createdAt: ts(c.creado + H), updatedAt: ts(c.creado + H),
    });
    caras.push({ id, cuenta: c.id, tipo: 'wee', clave: conEntidad ? entWee : id });
  }

  /* ── Páginas (secuencias 3 y 4): `pages/{id}` público sin la cuenta, la propiedad aparte y el índice de la cuenta (social/pages.ts). ── */
  const NOMBRES_DE_PAGINA = ['Café Miraflores', 'Estudio Kallpa', 'Ceviche & Co', 'Taller Ámbar', 'Lima Beats', 'Arte Andino', 'Huerto Urbano', 'Pixel Lab', 'Panadería Sol', 'Surf Punta Hermosa', 'Libros del Sur', 'Moda Inca'];
  let pag = 0;
  for (const c of cuentas.filter((_, i) => i % 13 === 4)) {
    const cuantas = pag % 3 === 0 ? 2 : 1;
    for (let k = 0; k < cuantas; k++) {
      const pageId = `demoPag${String(++pag).padStart(3, '0')}`;
      const ent = `ent_pag${pag}${Math.floor(r() * 1e6).toString(36)}`;
      const nombre = NOMBRES_DE_PAGINA[(pag - 1) % NOMBRES_DE_PAGINA.length];
      const creada = c.creado + (k + 1) * D * 0.5;
      poner(db.collection('pages').doc(pageId), { type: 'business', name: nombre, handle: nombre.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''), shortDescription: '', status: 'published', createdAt: ts(creada), updatedAt: ts(creada) });
      poner(db.collection('pages').doc(pageId).collection('private').doc('ownership'), { ownerAccountId: c.id, pageId, createdAt: ts(creada) });
      poner(db.collection('accounts').doc(c.id).collection('pages').doc(pageId), { pageId, updatedAt: ts(creada) });
      poner(db.collection('entities').doc(ent), { entityId: ent, ownerAccountId: c.id, entityType: 'PAGE', entitySequence: 3 + k, pageId, status: 'ACTIVE', createdAt: Math.round(creada), updatedAt: Math.round(creada) });
    }
  }

  /* ── ËContacts ── */
  for (let i = 0; i < 240; i++) {
    const a = elegir(caras), b = elegir(caras);
    if (a.cuenta === b.cuenta) continue;
    poner(db.collection('econtacts').doc(`demo_e${i}`), { users: [a.id, b.id].sort(), status: i < 200 ? 'accepted' : 'pending', createdAt: ts(ahora - r() * 30 * D) });
  }

  /* ── Publicaciones, Weëls y titulares ── */
  const TEXTOS = ['Mi primer Weël con IA', 'Así quedó el retrato que hice con Weë', 'Atardecer en Miraflores', 'Receta sorpresa de Weë Chef', '¿Alguien sabe cómo animar una foto?', 'Probando el vídeo corto', 'Tutorial: tu avatar en 3 pasos', 'Lima de noche'];
  const titulares = [];
  for (let i = 0; i < 40; i++) {
    const id = `demo_t${i}`;
    const creado = ahora - r() * 14 * D;
    titulares.push({ id, creado });
    poner(db.collection('posts').doc(id), { userId: 'wee_motores', content: `Titular de ejemplo ${i + 1}`, motor: { seccion: elegir(['peru', 'mundo', 'tecnologia', 'deportes']), fuenteId: `fuente${i % 6}`, idioma: 'es', pais: 'PE' }, enlace: { url: `https://ejemplo.test/noticia/${i}`, fuente: 'Medio de ejemplo', dominio: 'ejemplo.test', publicadoEn: Math.round(creado) }, createdAt: ts(creado), updatedAt: ts(creado) });
  }
  const posts = [];
  for (let i = 0; i < 300; i++) {
    const id = `demo_p${String(i).padStart(3, '0')}`;
    const autor = elegir(caras);
    const creado = ahora - Math.pow(r(), 1.4) * 30 * D;
    const weel = r() < 0.25;
    const responde = weel && r() < 0.35 ? elegir(titulares) : null;
    posts.push({ id, autor, creado });
    poner(db.collection('posts').doc(id), {
      userId: autor.id, content: elegir(TEXTOS), createdAt: ts(creado), updatedAt: ts(creado),
      ...(weel ? { isWeel: true, videoUrl: `https://ejemplo.test/weel/${i}.mp4` } : r() < 0.6 ? { imageUrls: [`https://picsum.photos/seed/wee${i}/640/480`] } : {}),
      ...(responde ? { respondeA: { postId: responde.id } } : {}),
    });
  }

  /* ── Denuncias (14 motivos), con plazos vencidos y un reincidente ── */
  const reincidente = cuentas.find((c, i) => c.tieneWee && i > 5);
  const caraReincidente = caras.find((c) => c.cuenta === reincidente.id && c.tipo === 'wee') ?? caras.find((c) => c.cuenta === reincidente.id);
  poner(db.collection('posts').doc('demo_reincidente'), { userId: caraReincidente.id, content: 'Duplica tu dinero en 24 h, escríbeme por privado', imageUrls: ['https://picsum.photos/seed/estafa/640/480'], createdAt: ts(ahora - 20 * H), updatedAt: ts(ahora - 20 * H) });
  poner(db.collection('moderationStrikes').doc(reincidente.id).collection('faltas').doc('demo_f1'), { motivo: 'SPAM', gravedad: 'baja', decision: 'retirar', casoId: 'POST.demo_p001', entidad: caraReincidente.clave, decididaEn: ahora - 40 * D, caducaEn: ahora + 50 * D, decididaPor: 'demo' });
  poner(db.collection('moderationStrikes').doc(reincidente.id).collection('faltas').doc('demo_f2'), { motivo: 'SCAM', gravedad: 'alta', decision: 'retirar', casoId: 'POST.demo_p002', entidad: caras.find((x) => x.cuenta === reincidente.id && x.tipo === 'real').clave, decididaEn: ahora - 10 * D, caducaEn: ahora + 170 * D, decididaPor: 'demo' });
  const DENUNCIAS = [
    ['MINOR_SAFETY', 15 * H], ['MINOR_SAFETY', 40 * 60_000], ['SELF_HARM', 2 * H], ['VIOLENCE', 13 * H], ['ILLEGAL_CONTENT', 5 * H],
    ['SEXUAL_CONTENT', 30 * H], ['HATE', 20 * H], ['HARASSMENT', 3 * H], ['SCAM', 26 * H], ['SCAM', 6 * H],
    ['INTELLECTUAL_PROPERTY', 50 * H], ['IMPERSONATION', 80 * H], ['RESTRICTED_GOODS', 10 * H], ['FALSE_INFORMATION', 30 * H],
    ['SPAM', 2 * D], ['SPAM', 8 * D], ['OTHER', 1 * D], ['HARASSMENT', 23 * H], ['HATE', 4 * H], ['SPAM', 3 * H],
  ];
  let k = 0;
  const reportar = (objetivo, motivo, hace, estado = 'RECEIVED', extra = {}) => {
    const reporter = elegir(cuentas.filter((c) => c.id !== objetivo.autor.cuenta));
    const id = `rep_${(++k).toString(16).padStart(32, '0')}`;
    const creado = Math.round(ahora - hace);
    poner(db.collection('reports').doc(id), {
      contract: '1.0', reportId: id, reporterAccountId: reporter.id, targetType: 'POST', targetId: objetivo.id, targetOwnerAccountId: objetivo.autor.cuenta,
      targetModality: objetivo.modalidad ?? 'TEXT', reason: motivo, ...(r() < 0.6 ? { details: 'Lo vi en el muro y no está bien.' } : {}), surface: elegir(['wall', 'weels', 'perfil']),
      status: estado, evaluation: { outcome: 'REVIEW', by: { kind: 'EVALUATOR', id: 'reglas@1' }, at: creado }, historyCount: 1, createdAt: creado, updatedAt: creado, ...extra,
    });
    poner(db.collection('reports').doc(id).collection('history').doc('0001'), { seq: 1, type: 'REPORT_CREATED', at: creado, by: { kind: 'REPORTER', id: reporter.id }, to: 'RECEIVED' });
  };
  DENUNCIAS.forEach(([motivo, hace], i) => reportar({ ...posts[10 + i * 7], modalidad: 'IMAGE' }, motivo, hace));
  /* Un caso con tres denunciantes, y el del reincidente (su 3.ª falta exige al dueño). */
  for (let i = 0; i < 3; i++) reportar(posts[5], 'HATE', (7 - i) * H);
  reportar({ id: 'demo_reincidente', autor: caraReincidente, modalidad: 'IMAGE' }, 'SCAM', 20 * H);
  reportar({ id: 'demo_reincidente', autor: caraReincidente, modalidad: 'IMAGE' }, 'SCAM', 9 * H);
  /* Algunas ya decididas, para las métricas de tiempo de respuesta. */
  for (let i = 0; i < 8; i++) {
    const hace = (3 + i * 3) * D;
    reportar(posts[200 + i], elegir(['SPAM', 'HATE', 'SCAM', 'OTHER']), hace, i % 3 ? 'ACTIONED' : 'DISMISSED', { decision: { outcome: i % 3 ? 'BLOCK' : 'ALLOW', by: { kind: 'REVIEWER', id: 'demo' }, at: Math.round(ahora - hace + (4 + i * 5) * H) } });
  }

  /* ── Credits ── */
  const inicioMes = Date.UTC(new Date(ahora).getUTCFullYear(), new Date(ahora).getUTCMonth(), 1);
  let vendidos = 0, gastados = 0, ingresos = 0;
  for (let i = 0; i < 30; i++) {
    const t = ahora - (29 - i) * D;
    const v = Math.round((300 + r() * 900) * (1 + i / 30)) , g = Math.round(v * (0.5 + r() * 0.4)), re = Math.round(r() * 40);
    vendidos += v; gastados += g; ingresos += v / 100;
    poner(db.collection('creditStats').doc(`daily_${dia(t)}`), { totalPurchased: v, totalSpent: g, totalRefunded: re, revenueUsd: v / 100, updatedAt: ts(t) });
  }
  poner(db.collection('creditStats').doc('global'), { totalPurchased: vendidos + 12000, totalGranted: 36000, totalSpent: gastados + 9000, totalRefunded: 640, circulating: 41000, revenueUsd: ingresos + 120, updatedAt: ts(ahora) });
  const IMPORTES = [500, 500, 1000, 1000, 2000, 500, 1500];
  for (let i = 0; i < 60; i++) {
    const proveedor = elegir(['google', 'google', 'google', 'apple', 'apple', 'mercadopago', 'mercadopago']);
    const t = inicioMes + r() * Math.max(1, ahora - inicioMes);
    const credits = elegir(IMPORTES);
    poner(db.collection('creditTransactions').doc(`purchase_demo_${i}`), { userId: elegir(cuentas).id, type: 'purchase', source: proveedor, amount: credits, status: 'COMPLETED', reason: 'Compra de Credits', meta: { amountUsd: credits / 100 }, createdAt: ts(t), updatedAt: ts(t) });
  }
  for (let i = 0; i < 6; i++) {
    const t = ahora - (i < 2 ? 15 * 60_000 : (3 + i * 5) * H);
    poner(db.collection('creditTransactions').doc(`usage_demo_reserva_${i}`), { userId: elegir(cuentas).id, type: 'usage', amount: -(40 + i * 30), authorizedAmount: 40 + i * 30, status: 'AUTHORIZED', service: elegir(['ai_video', 'ai_image', 'ai_image_pro']), createdAt: ts(t), updatedAt: ts(t) });
  }

  /* ── Gasto de IA del mes (lo que escribe el libro del motor en aiUsage/{día}) ── */
  for (let t = inicioMes; t <= ahora; t += D) {
    const f = 0.6 + r() * 0.8;
    const v = Math.round(18 * f), img = Math.round(140 * f), txt = Math.round(900 * f), voz = Math.round(25 * f);
    const usdV = v * 0.42, usdI = img * 0.039, usdT = txt * 0.0009, usdVoz = voz * 0.03;
    poner(db.collection('aiUsage').doc(dia(t)), {
      'video.generate': { seedance: { calls: v, failed: Math.round(v * 0.05), usd: usdV, usdEnRiesgo: r() < 0.3 ? 0.42 : 0, latencyMs: v * 90000 } },
      'image.generate': { gemini: { calls: img, failed: Math.round(img * 0.02), usd: usdI, latencyMs: img * 8000 } },
      'text.generate': { gemini: { calls: txt, failed: 1, usd: usdT, latencyMs: txt * 1200 } },
      'voice.tts': { elevenlabs: { calls: voz, failed: 0, usd: usdVoz, latencyMs: voz * 2000 } },
      byProvider: { seedance: { calls: v, usd: usdV }, gemini: { calls: img + txt, usd: usdI + usdT }, elevenlabs: { calls: voz, usd: usdVoz } },
      updatedAt: ts(t),
    });
  }

  /* ── Puertas ── */
  poner(db.collection('aiSettings').doc('runtime'), { abierta: false, cuentas: 0, updatedAt: ts(ahora - 20 * D) });
  poner(db.collection('aiSettings').doc('autonomia'), { abierta: false, updatedAt: ts(ahora - 6 * D) });
  poner(db.collection('aiSettings').doc('identityTransform'), { abierta: false, proveedor: 'wavespeed', updatedAt: ts(ahora - 9 * D) });
  poner(db.collection('aiSettings').doc('global'), { enabled: true, dailyBudgetUsd: 25, updatedAt: ts(ahora - 2 * D) });
  poner(db.collection('contentEngine').doc('global'), { abierto: true, paises: 'PE', updatedAt: ts(ahora - D) });

  lotes.push(lote);
  for (const b of lotes) await b.commit();
  /*
   * Las estadísticas de comunidad (auditoría A5): la consola ya no lee colecciones, lee `communityStats`. Se calculan con
   * el MISMO código del servidor (functions/lib, compilado), 60 días, como haría `comunidad.recalcular`.
   */
  const { recalcular } = require(path.resolve(aqui, '../../functions/lib/admin/consola/estadisticas.js'));
  const estadisticas = await recalcular(db, 60, ahora);
  return { estadisticas, cuentas: cuentas.length, caras: caras.length, paginas: pag, antiguas: 3, publicaciones: posts.length + titulares.length + 1, denuncias: k, ejemplo12: cuentas[0].numero, ejemplo9: cuentas[2].numero };
};

const principal = async () => {
  const proyecto = process.env.WEE_EMULADOR_PROYECTO || 'demo-wee-consola';
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const motivos = motivosParaNoSembrar({ proyecto, host, env: process.env });
  if (motivos.length) { console.error('✘ No se siembra nada:'); for (const m of motivos) console.error(`  · ${m}`); process.exit(1); }
  const r = await sembrar({ proyecto });
  console.log(`✔ Semilla de demostración en ${proyecto} (${host}): ${r.cuentas} cuentas (${r.antiguas} con número de 9), ${r.caras} caras, ${r.paginas} Páginas, ${r.publicaciones} publicaciones, ${r.denuncias} denuncias. Ejemplos: ${r.ejemplo12} · ${r.ejemplo9}. Estadísticas de comunidad: ${r.estadisticas.desde} → ${r.estadisticas.hasta}${r.estadisticas.parcial ? ' (parciales)' : ''}.`);
  process.exit(0);
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) principal().catch((e) => { console.error('✘', e?.message ?? e); process.exit(1); });

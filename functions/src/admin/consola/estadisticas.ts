import { FieldPath, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { contar, DIA_MS, diaUtc, inicioDelDiaUtc, reg, txt } from './comun';
import { localeValido } from './idiomas';

/**
 * LAS ESTADÍSTICAS DE COMUNIDAD, PRECALCULADAS (auditoría correctiva A5, 2026-11-29).
 *
 * `comunidad.resumen` ya no lee `accounts`, `users`, `posts` ni `econtacts`: lee estos documentos, que escribe el
 * programado `estadisticasDeComunidad` (cada hora: hoy y ayer) o, a mano, `comunidad.recalcular` (solo el dueño).
 *
 *   communityStats/daily_YYYY-MM-DD   lo que pasó ESE día (UTC): altas, caras nuevas, publicaciones, Weëls, titulares,
 *                                     por país, por idioma y país×idioma de las caras reales nuevas. Se SOBRESCRIBE
 *                                     entero (idempotente). Lee solo los documentos de ese día, por páginas y con techo:
 *                                     si lo alcanza, `parcial: true`.
 *   communityStats/totales            los totales (`count()`, solo aquí: nunca por clic) y la suma de los días
 *                                     calculados por país e idioma, con su cobertura (`cobertura.desde`, `dias`).
 *
 * «Titulares con Weël» de un día se fija al recalcular ese día: un Weël que llega días después solo cuenta si ese día
 * se vuelve a calcular (el programado recalcula hoy y ayer). Nada de esto identifica a nadie.
 */
export const COLECCION_DE_ESTADISTICAS = 'communityStats';
export const VERSION_DE_ESTADISTICAS = 1;
const PAGINA = 500;
export const TECHO_POR_DIA = 20_000;
const TECHO_TITULARES = 600;

export const idDelDia = (dia: string) => `daily_${dia}`;

const leerPorPaginas = async (base: FirebaseFirestore.Query, campo: string, techo: number): Promise<{ docs: FirebaseFirestore.QueryDocumentSnapshot[]; parcial: boolean }> => {
  const docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  let q = base.orderBy(campo).orderBy(FieldPath.documentId()).limit(PAGINA);
  for (;;) {
    const snap = await q.get();
    docs.push(...snap.docs);
    if (snap.size < PAGINA) return { docs, parcial: false };
    if (docs.length >= techo) return { docs, parcial: true };
    q = base.orderBy(campo).orderBy(FieldPath.documentId()).startAfter(snap.docs[snap.size - 1]).limit(PAGINA);
  }
};

const sumar = (m: Record<string, number>, k: string, n = 1) => { m[k] = (m[k] ?? 0) + n; };

/** Calcula y ESCRIBE un día (UTC, `YYYY-MM-DD`). Devuelve el documento escrito. */
export const calcularDia = async (db: Firestore, dia: string, ahora: number = Date.now()) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Error('día inválido');
  const ini = Date.parse(`${dia}T00:00:00Z`);
  const fin = ini + DIA_MS;
  const desdeTs = Timestamp.fromMillis(ini), hastaTs = Timestamp.fromMillis(fin);

  const [cuentas, reales, wee, posts] = await Promise.all([
    /* `accounts.createdAt` es un número en ms (identity/cuentas.ts). */
    leerPorPaginas(db.collection('accounts').where('createdAt', '>=', ini).where('createdAt', '<', fin).select('createdAt'), 'createdAt', TECHO_POR_DIA),
    leerPorPaginas(db.collection('users').where('profileType', '==', 'real').where('createdAt', '>=', desdeTs).where('createdAt', '<', hastaTs).select('createdAt', 'country', 'language'), 'createdAt', TECHO_POR_DIA),
    leerPorPaginas(db.collection('users').where('profileType', '==', 'hidi').where('createdAt', '>=', desdeTs).where('createdAt', '<', hastaTs).select('createdAt'), 'createdAt', TECHO_POR_DIA),
    leerPorPaginas(db.collection('posts').where('createdAt', '>=', desdeTs).where('createdAt', '<', hastaTs).select('createdAt', 'isWeel', 'motor', 'respondeA'), 'createdAt', TECHO_POR_DIA),
  ]);

  const paises: Record<string, number> = {}, idiomas: Record<string, number> = {};
  const paisIdioma: Record<string, Record<string, number>> = {};
  let sinPais = 0, sinIdioma = 0;
  for (const d of reales.docs) {
    const x = d.data();
    const c = txt(x.country);
    const pais = c && /^[A-Z]{2}$/.test(c) ? c : null;
    const locale = localeValido(x.language);
    if (pais) sumar(paises, pais); else sinPais += 1;
    if (locale) sumar(idiomas, locale); else sinIdioma += 1;
    if (pais && locale) { paisIdioma[pais] = paisIdioma[pais] ?? {}; sumar(paisIdioma[pais], locale); }
  }

  let publicaciones = 0, weels = 0, weelsQueResponden = 0;
  const titulares: string[] = [];
  for (const d of posts.docs) {
    const p = d.data();
    publicaciones += 1;
    if (p.isWeel === true) { weels += 1; if (txt(reg(p.respondeA).postId)) weelsQueResponden += 1; }
    if (p.motor && typeof p.motor === 'object') titulares.push(d.id);
  }
  /* ¿Cuántos titulares de ese día tienen ya algún Weël que los comenta? Por tandas de 30 (`in`), con techo. */
  const mirados = titulares.slice(0, TECHO_TITULARES);
  const respondidos = new Set<string>();
  for (let i = 0; i < mirados.length; i += 30) {
    const tanda = mirados.slice(i, i + 30);
    const snap = await db.collection('posts').where('respondeA.postId', 'in', tanda).select('respondeA').get();
    for (const d of snap.docs) { const r = txt(reg(d.data().respondeA).postId); if (r) respondidos.add(r); }
  }

  const doc = {
    v: VERSION_DE_ESTADISTICAS,
    tipo: 'dia',
    dia,
    altas: cuentas.docs.length,
    perfilesReales: reales.docs.length,
    perfilesWee: wee.docs.length,
    publicaciones,
    weels,
    titulares: titulares.length,
    titularesConWeel: respondidos.size,
    titularesMirados: mirados.length,
    weelsQueResponden,
    paises, sinPais, idiomas, sinIdioma, paisIdioma,
    parcial: cuentas.parcial || reales.parcial || wee.parcial || posts.parcial || titulares.length > TECHO_TITULARES,
    calculadoEn: ahora,
  };
  await db.collection(COLECCION_DE_ESTADISTICAS).doc(idDelDia(dia)).set(doc);
  return doc;
};

/** Los totales: `count()` de lo que hay hoy y la suma de todos los días calculados por país e idioma. */
export const calcularTotales = async (db: Firestore, ahora: number = Date.now()) => {
  const users = db.collection('users');
  const posts = db.collection('posts');
  const [cuentas, perfilesReales, perfilesWee, econtactsAceptados, econtactsPendientes, publicaciones, weels, titulares, dias] = await Promise.all([
    contar(db.collection('accounts')),
    contar(users.where('profileType', '==', 'real')),
    contar(users.where('profileType', '==', 'hidi')),
    contar(db.collection('econtacts').where('status', '==', 'accepted')),
    contar(db.collection('econtacts').where('status', '==', 'pending')),
    contar(posts),
    contar(posts.where('isWeel', '==', true)),
    contar(posts.where('motor.seccion', '>', '')),
    db.collection(COLECCION_DE_ESTADISTICAS).where('tipo', '==', 'dia').get(),
  ]);
  const paises: Record<string, number> = {}, idiomas: Record<string, number> = {};
  const paisIdioma: Record<string, Record<string, number>> = {};
  let sinPais = 0, sinIdioma = 0, examinados = 0, parcial = false;
  let desde: string | null = null;
  for (const d of dias.docs) {
    const x = d.data();
    for (const [k, n] of Object.entries(reg(x.paises))) sumar(paises, k, Number(n) || 0);
    for (const [k, n] of Object.entries(reg(x.idiomas))) sumar(idiomas, k, Number(n) || 0);
    for (const [p, porLocale] of Object.entries(reg(x.paisIdioma))) for (const [l, n] of Object.entries(reg(porLocale))) { paisIdioma[p] = paisIdioma[p] ?? {}; sumar(paisIdioma[p], l, Number(n) || 0); }
    sinPais += Number(x.sinPais) || 0;
    sinIdioma += Number(x.sinIdioma) || 0;
    examinados += Number(x.perfilesReales) || 0;
    parcial = parcial || x.parcial === true;
    if (typeof x.dia === 'string' && (desde === null || x.dia < desde)) desde = x.dia;
  }
  const doc = {
    v: VERSION_DE_ESTADISTICAS, tipo: 'totales',
    cuentas, perfilesReales, perfilesWee, econtactsAceptados, econtactsPendientes, publicaciones, weels, titulares,
    paises, sinPais, idiomas, sinIdioma, paisIdioma, examinados,
    /* El país y el idioma salen de los días calculados: si no cubren desde el principio, faltan las caras anteriores. */
    cobertura: { desde, dias: dias.size },
    parcial: parcial || examinados < perfilesReales,
    calculadoEn: ahora,
  };
  await db.collection(COLECCION_DE_ESTADISTICAS).doc('totales').set(doc);
  return doc;
};

/** Recalcula los últimos `dias` días (hoy incluido) y los totales. Lo usan el programado, la acción del dueño y la demo. */
export const recalcular = async (db: Firestore, dias: number, ahora: number = Date.now()) => {
  const hoy0 = inicioDelDiaUtc(ahora);
  let parcial = false;
  for (let i = 0; i < dias; i++) {
    const d = await calcularDia(db, diaUtc(hoy0 - i * DIA_MS), ahora);
    parcial = parcial || d.parcial;
  }
  const t = await calcularTotales(db, ahora);
  return { dias, desde: diaUtc(hoy0 - (dias - 1) * DIA_MS), hasta: diaUtc(hoy0), parcial: parcial || t.parcial, calculadoEn: ahora };
};

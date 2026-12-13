import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { CODIGOS_DE_PAISES_DEL_CATALOGO } from '../../shared/paisesDelCatalogo';
import { contar, DIA_MS, diaUtc, inicioDelDiaUtc, reg, txt } from './comun';
import { CATALOGO_DE_LOCALES } from './idiomas';

/**
 * LAS ESTADÍSTICAS DE COMUNIDAD, PRECALCULADAS (auditoría correctiva A5, 2026-11-29; sin techo desde la ronda 2, M-9).
 *
 * `comunidad.resumen` ya no lee `accounts`, `users`, `posts` ni `econtacts`: lee estos documentos, que escribe el
 * programado `estadisticasDeComunidad` (cada hora: hoy y ayer) o, a mano, `comunidad.recalcular` (solo el dueño).
 *
 *   communityStats/daily_YYYY-MM-DD   lo que pasó ESE día (UTC): altas, caras nuevas, publicaciones, Weëls, titulares,
 *                                     por país, por idioma y país×idioma de las caras reales nuevas. Se SOBRESCRIBE
 *                                     entero (idempotente).
 *   communityStats/totales            los totales y la suma de los días calculados por país e idioma, con su cobertura
 *                                     (`cobertura.desde`, `dias`).
 *
 * M-9 (ronda 2): ANTES se leían los documentos del día por páginas con un techo de 20 000 por colección; a escala cada día
 * salía `parcial`, y el país y el idioma salían de las primeras 20 000 caras del día. AHORA no se lee ningún documento
 * para contar: todo son AGREGADOS `count()` (una lectura facturada por cada 1 000 entradas de índice, sin techo):
 *   · altas, caras reales, caras Weë, publicaciones, Weëls y titulares del día: un `count()` por cifra;
 *   · país: un `count()` por país del catálogo (`CODIGOS_DE_PAISES_DEL_CATALOGO`); idioma: uno por locale de la app;
 *     país×idioma: solo los pares cuyo país y cuyo idioma tienen a alguien ese día. Lo que no cae en el catálogo cuenta
 *     como «sin país» / «sin idioma» (= total − lo repartido), así que ninguna cara se pierde ni se cuenta dos veces.
 * Quedan dos MUESTRAS acotadas, con su propia marca y sin volver `parcial` lo demás: los titulares mirados para
 * «titulares con Weël» (los primeros 600 del día, de la cuenta de los motores) y los Weëls del día que responden a otro
 * (hasta 5 000 Weëls, solo el campo `respondeA`).
 *
 * TOTALES: el `count()` de colecciones enteras ya no corre cada hora. Una vez cada `WEE_CONSOLA_TOTALES_CADA_H` horas
 * (24 por defecto) se cuenta todo y se guarda como BASE con su instante; entre medias, total = base + `count()` de lo
 * creado desde ese instante (solo las entradas de índice nuevas). Los ËContacts (cambian de estado) se cuentan en la pasada
 * completa. Índices: `firestore.indexes.json` (users por tipo+país/idioma+fecha, posts por Weël+fecha).
 *
 * «Titulares con Weël» de un día se fija al recalcular ese día: un Weël que llega días después solo cuenta si ese día
 * se vuelve a calcular (el programado recalcula hoy y ayer). Nada de esto identifica a nadie.
 */
export const COLECCION_DE_ESTADISTICAS = 'communityStats';
export const VERSION_DE_ESTADISTICAS = 2;
/** La cuenta de sistema de los motores de titulares (`motores/modelo.ts → CUENTA_DE_MOTORES`). */
export const CUENTA_DE_MOTORES = 'wee_motores';
const TECHO_TITULARES = 600;
export const TECHO_WEELS_QUE_RESPONDEN = 5000;
/** Cuántos `count()` a la vez: suficiente para que un día tarde segundos, sin ahogar al emulador ni a Firestore. */
const EN_PARALELO = 25;

export const idDelDia = (dia: string) => `daily_${dia}`;

/** Horas entre dos recuentos completos de los totales. 1…168; 24 por defecto. */
export const horasEntreTotalesCompletos = (env: Record<string, string | undefined> = process.env): number => {
  const n = Number(env.WEE_CONSOLA_TOTALES_CADA_H);
  return Number.isFinite(n) && n >= 1 && n <= 168 ? n : 24;
};

const enTandas = async <T, R>(items: readonly T[], fn: (x: T) => Promise<R>): Promise<R[]> => {
  const salida: R[] = [];
  for (let i = 0; i < items.length; i += EN_PARALELO) salida.push(...await Promise.all(items.slice(i, i + EN_PARALELO).map(fn)));
  return salida;
};

/** Cuenta cada clave con su consulta y devuelve solo las que tienen a alguien. */
const repartir = async (claves: readonly string[], consulta: (k: string) => FirebaseFirestore.Query): Promise<Record<string, number>> => {
  const cifras = await enTandas(claves, async (k) => [k, await contar(consulta(k))] as const);
  return Object.fromEntries(cifras.filter(([, n]) => n > 0));
};
const suma = (m: Record<string, number>) => Object.values(m).reduce((a, n) => a + n, 0);

/** Calcula y ESCRIBE un día (UTC, `YYYY-MM-DD`). Devuelve el documento escrito. */
export const calcularDia = async (db: Firestore, dia: string, ahora: number = Date.now()) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Error('día inválido');
  const ini = Date.parse(`${dia}T00:00:00Z`);
  const fin = ini + DIA_MS;
  const desdeTs = Timestamp.fromMillis(ini), hastaTs = Timestamp.fromMillis(fin);
  const users = db.collection('users');
  const posts = db.collection('posts');
  /* `accounts.createdAt` es un número en ms (identity/cuentas.ts); `users` y `posts`, Timestamp. */
  const realesDelDia = () => users.where('profileType', '==', 'real').where('createdAt', '>=', desdeTs).where('createdAt', '<', hastaTs);
  const titularesDelDia = posts.where('userId', '==', CUENTA_DE_MOTORES).where('createdAt', '>=', desdeTs).where('createdAt', '<', hastaTs);
  const weelsDelDia = posts.where('isWeel', '==', true).where('createdAt', '>=', desdeTs).where('createdAt', '<', hastaTs);

  const [altas, perfilesReales, perfilesWee, publicaciones, weels, titulares] = await Promise.all([
    contar(db.collection('accounts').where('createdAt', '>=', ini).where('createdAt', '<', fin)),
    contar(realesDelDia()),
    contar(users.where('profileType', '==', 'hidi').where('createdAt', '>=', desdeTs).where('createdAt', '<', hastaTs)),
    contar(posts.where('createdAt', '>=', desdeTs).where('createdAt', '<', hastaTs)),
    contar(weelsDelDia),
    contar(titularesDelDia),
  ]);

  /* País e idioma de las caras reales nuevas: agregados por clave del catálogo, sin leer ninguna cara. */
  const paises = perfilesReales ? await repartir(CODIGOS_DE_PAISES_DEL_CATALOGO, (p) => realesDelDia().where('country', '==', p)) : {};
  const idiomas = perfilesReales ? await repartir(CATALOGO_DE_LOCALES, (l) => realesDelDia().where('language', '==', l)) : {};
  const pares = Object.keys(paises).flatMap((p) => Object.keys(idiomas).map((l) => [p, l] as const));
  const cifrasDePares = await enTandas(pares, async ([p, l]) => [p, l, await contar(realesDelDia().where('country', '==', p).where('language', '==', l))] as const);
  const paisIdioma: Record<string, Record<string, number>> = {};
  for (const [p, l, n] of cifrasDePares) if (n > 0) { paisIdioma[p] = paisIdioma[p] ?? {}; paisIdioma[p][l] = n; }
  const sinPais = Math.max(0, perfilesReales - suma(paises));
  const sinIdioma = Math.max(0, perfilesReales - suma(idiomas));

  /* MUESTRA 1: ¿cuántos titulares de ese día tienen ya algún Weël que los comenta? Por tandas de 30 (`in`), con techo. */
  const mirados = titulares ? (await titularesDelDia.orderBy('createdAt', 'desc').limit(TECHO_TITULARES).select().get()).docs.map((d) => d.id) : [];
  const respondidos = new Set<string>();
  for (let i = 0; i < mirados.length; i += 30) {
    const tanda = mirados.slice(i, i + 30);
    const snap = await posts.where('respondeA.postId', 'in', tanda).select('respondeA').get();
    for (const d of snap.docs) { const r = txt(reg(d.data().respondeA).postId); if (r) respondidos.add(r); }
  }
  /* MUESTRA 2: los Weëls del día que responden a otra publicación (solo el campo `respondeA`). */
  const weelsMirados = weels ? (await weelsDelDia.orderBy('createdAt', 'desc').limit(TECHO_WEELS_QUE_RESPONDEN).select('respondeA').get()).docs : [];
  const weelsQueResponden = weelsMirados.filter((d) => txt(reg(d.data().respondeA).postId)).length;

  const doc = {
    v: VERSION_DE_ESTADISTICAS,
    tipo: 'dia',
    dia,
    altas,
    perfilesReales,
    perfilesWee,
    publicaciones,
    weels,
    titulares,
    titularesConWeel: respondidos.size,
    titularesMirados: mirados.length,
    weelsQueResponden,
    weelsMirados: weelsMirados.length,
    paises, sinPais, idiomas, sinIdioma, paisIdioma,
    /* Las cifras salen de `count()`: no hay techo que las deje a medias. Las muestras dicen aparte si se quedaron cortas. */
    parcial: false,
    muestras: { titularesParcial: titulares > TECHO_TITULARES, weelsParcial: weels > TECHO_WEELS_QUE_RESPONDEN },
    metodo: 'count',
    calculadoEn: ahora,
  };
  await db.collection(COLECCION_DE_ESTADISTICAS).doc(idDelDia(dia)).set(doc);
  return doc;
};

/** Las cifras que se cuentan por fecha de creación (y por tanto admiten «base + lo nuevo»). */
const CIFRAS_POR_FECHA = ['cuentas', 'perfilesReales', 'perfilesWee', 'publicaciones', 'weels', 'titulares'] as const;
type CifraPorFecha = (typeof CIFRAS_POR_FECHA)[number];

const consultasDeTotales = (db: Firestore, desde?: number): Record<CifraPorFecha, FirebaseFirestore.Query> => {
  const users = db.collection('users');
  const posts = db.collection('posts');
  /*
   * `accounts.createdAt` en ms; el resto, Timestamp. Sin `desde`: la colección entera. Con `desde`: lo creado DESPUÉS del
   * instante de la base (estricto: lo de ese mismo milisegundo ya está en la base). Lo que se cree mientras corre el
   * recuento completo (segundos) puede contarse dos veces hasta el siguiente recuento completo: deriva acotada y conocida.
   */
  const ts = (q: FirebaseFirestore.Query) => (desde === undefined ? q : q.where('createdAt', '>', Timestamp.fromMillis(desde)));
  return {
    cuentas: desde === undefined ? db.collection('accounts') : db.collection('accounts').where('createdAt', '>', desde),
    perfilesReales: ts(users.where('profileType', '==', 'real')),
    perfilesWee: ts(users.where('profileType', '==', 'hidi')),
    publicaciones: ts(posts),
    weels: ts(posts.where('isWeel', '==', true)),
    titulares: ts(posts.where('userId', '==', CUENTA_DE_MOTORES)),
  };
};

/**
 * Los totales. Recuento COMPLETO como mucho cada `horasEntreTotalesCompletos()` (y siempre la primera vez); entre medias,
 * base + lo creado desde la base. País e idioma: la suma de todos los días calculados.
 */
export const calcularTotales = async (db: Firestore, ahora: number = Date.now(), env: Record<string, string | undefined> = process.env) => {
  const col = db.collection(COLECCION_DE_ESTADISTICAS);
  const anterior = reg((await col.doc('totales').get()).data());
  const base = reg(anterior.base);
  const baseEn = typeof anterior.baseEn === 'number' ? anterior.baseEn : null;
  const completa = baseEn === null || ahora - baseEn >= horasEntreTotalesCompletos(env) * 3_600_000 || baseEn > ahora
    || CIFRAS_POR_FECHA.some((k) => typeof base[k] !== 'number');

  let cifras: Record<CifraPorFecha, number>;
  let econtactsAceptados: number, econtactsPendientes: number;
  let nuevaBase: Record<string, number>, nuevaBaseEn: number;
  if (completa) {
    const q = consultasDeTotales(db);
    const contados = await Promise.all(CIFRAS_POR_FECHA.map((k) => contar(q[k])));
    cifras = Object.fromEntries(CIFRAS_POR_FECHA.map((k, i) => [k, contados[i]])) as Record<CifraPorFecha, number>;
    [econtactsAceptados, econtactsPendientes] = await Promise.all([
      contar(db.collection('econtacts').where('status', '==', 'accepted')),
      contar(db.collection('econtacts').where('status', '==', 'pending')),
    ]);
    nuevaBase = { ...cifras, econtactsAceptados, econtactsPendientes };
    nuevaBaseEn = ahora;
  } else {
    const q = consultasDeTotales(db, baseEn as number);
    const nuevos = await Promise.all(CIFRAS_POR_FECHA.map((k) => contar(q[k])));
    cifras = Object.fromEntries(CIFRAS_POR_FECHA.map((k, i) => [k, (base[k] as number) + nuevos[i]])) as Record<CifraPorFecha, number>;
    econtactsAceptados = Number(base.econtactsAceptados) || 0;
    econtactsPendientes = Number(base.econtactsPendientes) || 0;
    nuevaBase = base as Record<string, number>;
    nuevaBaseEn = baseEn as number;
  }

  const dias = await col.where('tipo', '==', 'dia').get();
  const paises: Record<string, number> = {}, idiomas: Record<string, number> = {};
  const paisIdioma: Record<string, Record<string, number>> = {};
  const sumar = (m: Record<string, number>, k: string, n: number) => { m[k] = (m[k] ?? 0) + n; };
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
    ...cifras, econtactsAceptados, econtactsPendientes,
    paises, sinPais, idiomas, sinIdioma, paisIdioma, examinados,
    /* El país y el idioma salen de los días calculados: si no cubren desde el principio, faltan las caras anteriores. */
    cobertura: { desde, dias: dias.size },
    parcial: parcial || examinados < cifras.perfilesReales,
    base: nuevaBase, baseEn: nuevaBaseEn, recuento: completa ? 'completo' : 'base+nuevos',
    calculadoEn: ahora,
  };
  await col.doc('totales').set(doc);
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

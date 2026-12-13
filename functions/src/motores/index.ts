import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { fetchText } from '../engine/http';
import { sanitizeForLog } from '../engine/sanitize';
import { imagenDeLaPagina, leerFeed } from './rss';
import {
  COLECCION_FUENTES, ConfigDeMotores, DOC_GLOBAL, Fuente, claveDeTope, claveDeTopeDeFuente, fuenteEnZona, idDePublicacion, leerConfig, leerFuente, publicacionDeEntrada, revisarEntrada,
} from './modelo';

/**
 * MOTORES DE CONTENIDO DE Weë (decisión del dueño, 2026-11-26; plan en
 * wee-trabajo/_simulacion-adopcion-2026-11-26/PLAN-MOTORES-DE-CONTENIDO.md).
 *
 * Cada 30 minutos: lee los feeds RSS/Atom PÚBLICOS de las fuentes aprobadas y publica, como cuentas oficiales de Weë
 * (una WeëPage por sección), SOLO el titular, el medio y el enlace a la fuente original. Al tocarlo se abre la fuente.
 *
 *   · Puerta `contentEngine/global.abierto`, CERRADA por defecto: cerrada no descarga nada.
 *   · Sin IA y sin APIs de pago: coste ~0 (lecturas/escrituras de Firestore y unas descargas de texto pequeñas).
 *   · Sin duplicados: el id es la huella de la URL y se escribe con `create` (si ya existe, se salta).
 *   · Filtros sin coste: solo https, solo hacia el dominio del medio, recientes, sin palabras bloqueadas, y un tope por
 *     fuente y corrida y por sección, país y día para no inundar el feed (lo internacional, con su cupo aparte).
 *   · Una fuente que falla no tumba a las demás.
 *   · ZONAS (2026-12-14): `paises[]` y `idiomas[]` de contentEngine/global acotan qué fuentes publican (vacío = todas),
 *     para que lo publicado sea lo que alguien va a ver: el filtro por país del cliente actúa después de leer el muro.
 */
export interface ResumenDeCorrida { abierto: boolean; fuentes: number; publicadas: number; repetidas: number; descartadas: Record<string, number>; fallidas: number }

const inicioDelDia = (ahora: number): number => { const d = new Date(ahora); d.setUTCHours(0, 0, 0, 0); return d.getTime(); };

/** Cuántas publicó hoy cada sección EN CADA PAÍS (para el tope diario; clave `claveDeTope`, auditoría correctiva 2026-11-29, M1). */
const publicadasHoy = async (ahora: number): Promise<Map<string, number>> => {
  const snap = await getFirestore().collection('posts').where('userId', '==', 'wee_motores').where('createdAt', '>=', Timestamp.fromMillis(inicioDelDia(ahora))).select('motor').get();
  const cuenta = new Map<string, number>();
  for (const d of snap.docs) {
    const motor = d.get('motor') as { seccion?: string; pais?: string | null } | undefined;
    if (!motor?.seccion) continue;
    const clave = claveDeTope(motor.seccion, motor.pais);
    cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1);
  }
  return cuenta;
};

/** La página de una noticia, solo para leer su imagen de vista previa: corta y con plazo breve. */
const descargarPagina = (url: string, hosts?: readonly string[]): Promise<string> => fetchText(url, { provider: 'motores', timeoutMs: 8_000, hostsPermitidos: hosts });

export const correrMotores = async (
  ahora: number = Date.now(),
  /* L2: el feed solo sigue redirecciones a su propio host o a los dominios del medio; la página, a los dominios del medio. */
  descargar: (url: string, hosts?: readonly string[]) => Promise<string> = (url, hosts) => fetchText(url, { provider: 'motores', hostsPermitidos: hosts }),
  pagina: (url: string, hosts?: readonly string[]) => Promise<string> = descargarPagina,
): Promise<ResumenDeCorrida> => {
  const db = getFirestore();
  const cfg: ConfigDeMotores = leerConfig((await db.doc(DOC_GLOBAL).get()).data());
  const resumen: ResumenDeCorrida = { abierto: cfg.abierto, fuentes: 0, publicadas: 0, repetidas: 0, descartadas: {}, fallidas: 0 };
  if (!cfg.abierto) return resumen;

  const fuentes = (await db.collection(COLECCION_FUENTES).get()).docs
    .map((d) => leerFuente(d.id, d.data()))
    .filter((f): f is Fuente => !!f && !cfg.seccionesPausadas.includes(f.seccion.id) && !(f.seccion.sensible && cfg.seccionesPausadas.includes('sensibles')))
    /* Zonas de lanzamiento (2026-12-14): solo los países e idiomas configurados; sin listas, todos. */
    .filter((f) => fuenteEnZona(f, cfg));
  resumen.fuentes = fuentes.length;
  const hoy = await publicadasHoy(ahora);

  for (const fuente of fuentes) {
    let xml: string;
    try {
      xml = await descargar(fuente.rss, [new URL(fuente.rss).hostname.toLowerCase(), ...fuente.dominios]);
    } catch (e) {
      resumen.fallidas++;
      console.warn('Motores: la fuente no respondió', fuente.id, sanitizeForLog(e, 200));
      continue;
    }
    let deEstaFuente = 0;
    const tope = claveDeTopeDeFuente(fuente);
    /* Las más nuevas primero. */
    const entradas = leerFeed(xml).sort((a, b) => (b.fecha ?? 0) - (a.fecha ?? 0));
    for (const entrada of entradas) {
      if (deEstaFuente >= cfg.maxPorFuenteYCorrida) break;
      if ((hoy.get(tope) ?? 0) >= cfg.maxPorSeccionYDia) break;
      const motivo = revisarEntrada(entrada, fuente, cfg, ahora);
      if (motivo) { resumen.descartadas[motivo] = (resumen.descartadas[motivo] ?? 0) + 1; continue; }
      /*
       * ¿YA ESTÁ PUBLICADA? Se mira ANTES de descargar la página: cada corrida vuelve a ver casi todo el feed, y sin esto
       * cada titular repetido costaba una descarga de hasta 2 MB y 8 s, en serie, hasta agotar los 300 s de la corrida y
       * dejar sin leer las últimas fuentes. Una lectura (1 doc) es mucho más barata. El `create` de abajo sigue siendo
       * el que decide si dos corridas coinciden.
       */
      const ref = db.collection('posts').doc(idDePublicacion(entrada.url));
      if ((await ref.get()).exists) { resumen.repetidas++; continue; }
      /* Sin imagen en el feed: la de la vista previa de la noticia (og:image). Si falla, se publica sin imagen. */
      if (!entrada.imagen) {
        try { entrada.imagen = imagenDeLaPagina(await pagina(entrada.url, fuente.dominios)); } catch { entrada.imagen = null; }
      }
      const { creadoEn, ...datos } = publicacionDeEntrada(entrada, fuente, ahora);
      try {
        await ref.create({ ...datos, createdAt: Timestamp.fromMillis(creadoEn), updatedAt: Timestamp.fromMillis(creadoEn) });
        resumen.publicadas++;
        deEstaFuente++;
        hoy.set(tope, (hoy.get(tope) ?? 0) + 1);
      } catch (e) {
        /* ALREADY_EXISTS (código 6): esa noticia ya estaba publicada. */
        if ((e as { code?: number }).code === 6) resumen.repetidas++;
        else console.error('Motores: no se pudo publicar', fuente.id, sanitizeForLog(e, 200));
      }
    }
  }
  return resumen;
};

export const motoresDeContenido = onSchedule({ schedule: 'every 30 minutes', region: 'us-central1', timeoutSeconds: 300, memory: '256MiB', maxInstances: 1 }, async () => {
  const r = await correrMotores();
  if (r.abierto) console.log('Motores de contenido', JSON.stringify(r));
});

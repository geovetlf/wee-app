import { createHash } from 'node:crypto';
import { SeccionDeMotor, seccionPorId } from './categorias';
import { EntradaDeFeed } from './rss';

/**
 * MOTORES DE CONTENIDO · LAS REGLAS (puras, sin red ni Firestore, para poder probarlas).
 *
 * Configuración en Firestore, que se cambia sin desplegar:
 *   contentEngine/global            { abierto, maxPorFuenteYCorrida, maxPorSeccionYDia, horasMaximas, seccionesPausadas[], palabrasBloqueadas[],
 *                                     paises[], idiomas[] }
 *   contentEngine/global/fuentes/{fuenteId}   { seccion, medio, idioma, pais, rss, dominios[], activa }
 * Falla cerrada: sin documento, o sin `abierto === true`, no se publica nada.
 */
export const DOC_GLOBAL = 'contentEngine/global';
export const COLECCION_FUENTES = 'contentEngine/global/fuentes';

export interface ConfigDeMotores {
  abierto: boolean;
  maxPorFuenteYCorrida: number;
  maxPorSeccionYDia: number;
  horasMaximas: number;
  seccionesPausadas: readonly string[];
  palabrasBloqueadas: readonly string[];
  /**
   * ZONAS DE LANZAMIENTO (2026-12-14): qué países publican sus titulares NACIONALES (códigos ISO de 2 letras, p. ej.
   * ['PE']). Vacío = todos. El filtro por país del cliente (utils/preferenciasDeContenido.ts) se aplica DESPUÉS de leer
   * una página del muro global; con ~80 países publicando, a cada persona le llegaba una fracción mínima de su país.
   * Acotar aquí, en el servidor, hace que lo que se publica sea lo que alguien va a ver.
   */
  paises: readonly string[];
  /** Idiomas (base: 'es', 'en', 'pt'…) de los titulares INTERNACIONALES que se publican. Vacío = todos. */
  idiomas: readonly string[];
}

export interface Fuente {
  id: string;
  seccion: SeccionDeMotor;
  medio: string;
  idioma: string;
  pais: string | null;
  rss: string;
  /** Los dominios a los que pueden apuntar sus enlaces (el del medio y sus subdominios). */
  dominios: readonly string[];
  /**
   * Los hosts DECLARADOS de los que puede venir su imagen además de `dominios` (su CDN de imágenes, p. ej.), auditoría L1.
   * Lo que no esté en `dominios` ∪ `dominiosDeImagen` no se guarda: la noticia se publica sin imagen.
   */
  dominiosDeImagen: readonly string[];
  /**
   * TITULARES POR ZONA (decisión del dueño, 2026-11-27): un medio NACIONAL se enseña solo a quien está en su país
   * (El Comercio en Perú, Marca en España…); uno INTERNACIONAL (BBC Mundo, DW, IGN…) a todo el mundo. Por defecto,
   * nacional si tiene país.
   */
  alcance: 'nacional' | 'internacional';
}

/**
 * SIN MODERACIÓN DE TITULARES (decisión del dueño, 2026-11-27: «no moderes eso, es el corazón de Weë al lanzarlo»).
 * Los titulares vienen de medios aprobados uno a uno y se publican tal cual: una lista fija de palabras habría tirado
 * noticias reales («ataque de ISIS…»). Lo que elige cada persona son sus PREFERENCIAS de secciones (más gaming, menos
 * política…). `palabrasBloqueadas` de Firestore queda como herramienta del dueño, vacía por defecto.
 */
export const PALABRAS_SIEMPRE_BLOQUEADAS: readonly string[] = Object.freeze([]);

const entero = (v: unknown, def: number, min: number, max: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : def;
};
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().toLowerCase()).slice(0, 500) : []);

const FORMA_DE_PAIS = /^[A-Z]{2}$/;
const FORMA_DE_IDIOMA_BASE = /^[a-z]{2,3}$/;
const paises = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.trim().toUpperCase()).filter((x) => FORMA_DE_PAIS.test(x)))].slice(0, 300) : []);
const idiomas = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => idiomaBase(x)).filter((x) => FORMA_DE_IDIOMA_BASE.test(x)))].slice(0, 100) : []);

/** El idioma base de un código ('pt-BR' → 'pt', 'sr-Latn' → 'sr', 'zh-TW' → 'zh'): el mismo criterio que el cliente. */
export const idiomaBase = (codigo: string): string => String(codigo || '').trim().toLowerCase().split(/[-_]/)[0];

export const leerConfig = (d: unknown): ConfigDeMotores => {
  const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
  return {
    abierto: o.abierto === true,
    maxPorFuenteYCorrida: entero(o.maxPorFuenteYCorrida, 2, 1, 10),
    /* El dueño eligió 6–10 al día por sección en la propuesta: 8 por defecto. */
    maxPorSeccionYDia: entero(o.maxPorSeccionYDia, 8, 1, 50),
    horasMaximas: entero(o.horasMaximas, 24, 1, 168),
    seccionesPausadas: textos(o.seccionesPausadas),
    palabrasBloqueadas: textos(o.palabrasBloqueadas),
    paises: paises(o.paises),
    idiomas: idiomas(o.idiomas),
  };
};

const FORMA_DE_ID = /^[a-z0-9][a-z0-9_-]{1,80}$/;
const FORMA_DE_DOMINIO = /^[a-z0-9.-]+\.[a-z]{2,}$/;

/** Una fuente válida, o null (una fuente mal escrita nunca rompe la corrida: se salta). */
export const leerFuente = (id: string, d: unknown): Fuente | null => {
  const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
  if (!FORMA_DE_ID.test(id) || o.activa !== true) return null;
  const seccion = seccionPorId(o.seccion);
  const rss = typeof o.rss === 'string' ? o.rss.trim() : '';
  const dominios = textos(o.dominios).filter((x) => FORMA_DE_DOMINIO.test(x));
  if (!seccion || !/^https:\/\/[^\s]+$/i.test(rss) || !dominios.length) return null;
  const medio = typeof o.medio === 'string' ? o.medio.trim().slice(0, 80) : '';
  const idioma = typeof o.idioma === 'string' && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(o.idioma) ? o.idioma : '';
  if (!medio || !idioma) return null;
  const pais = typeof o.pais === 'string' && /^[A-Z]{2}$/.test(o.pais) ? o.pais : null;
  const alcance = o.alcance === 'internacional' || !pais ? 'internacional' : 'nacional';
  const dominiosDeImagen = textos(o.dominiosDeImagen).filter((x) => FORMA_DE_DOMINIO.test(x));
  return { id, seccion, medio, idioma, pais, rss, dominios, dominiosDeImagen, alcance };
};

/**
 * LA CLAVE DEL TOPE DIARIO: sección Y país (auditoría correctiva 2026-11-29, M1). El tope era por sección, pero las
 * fuentes son nacionales: las primeras fuentes por id (las de un país) agotaban los `maxPorSeccionYDia` y los demás
 * países se quedaban sin titulares de esa sección. Ahora cada país tiene su cupo, y lo internacional (`pais` null,
 * lo que se enseña a todo el mundo) el suyo aparte, `intl`.
 */
export const claveDeTope = (seccion: string, pais: string | null | undefined): string => `${seccion}:${pais || 'intl'}`;
/** La de una fuente: su país si es nacional; `intl` si es internacional (igual que `motor.pais` de lo que publica). */
export const claveDeTopeDeFuente = (f: Fuente): string => claveDeTope(f.seccion.id, f.alcance === 'nacional' ? f.pais : null);

/**
 * ¿Publica esta fuente con las ZONAS de la configuración? Una NACIONAL, si su país está en `paises` (o no hay lista);
 * una INTERNACIONAL, si su idioma está en `idiomas` (o no hay lista). Las dos listas son independientes: `paises: ['PE']`
 * con `idiomas: ['es', 'en']` = lo de Perú + lo internacional en español e inglés.
 */
export const fuenteEnZona = (f: Fuente, cfg: Pick<ConfigDeMotores, 'paises' | 'idiomas'>): boolean => {
  if (f.alcance === 'nacional') return !cfg.paises.length || (!!f.pais && cfg.paises.includes(f.pais));
  return !cfg.idiomas.length || cfg.idiomas.includes(idiomaBase(f.idioma));
};

/** El dominio de una URL https, o null. */
export const dominioDe = (url: string): string | null => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
};

const dentroDe = (host: string, dominios: readonly string[]): boolean => dominios.some((d) => host === d || host.endsWith(`.${d}`));

export type MotivoDeDescarte = 'sin_https' | 'dominio_ajeno' | 'antigua' | 'palabra_bloqueada' | 'titular_raro';

/**
 * LA IMAGEN, SOLO DE HOSTS DECLARADOS (auditoría L1). La app la pide desde el aparato de cada lector: una imagen de
 * cualquier host convertía un feed comprometido en un píxel de rastreo (la IP y el agente de cada persona). Ahora solo se
 * guarda si es https y su host está en los dominios del medio o en los de imagen que Weë declaró para esa fuente
 * (`dominiosDeImagen`); si no, null y la noticia sale sin imagen. Pura.
 */
export const imagenPermitida = (url: string | null | undefined, fuente: Pick<Fuente, 'dominios' | 'dominiosDeImagen'>): string | null => {
  if (!url) return null;
  const host = dominioDe(url);
  return host && dentroDe(host, [...fuente.dominios, ...(fuente.dominiosDeImagen ?? [])]) ? url : null;
};

/** ¿Se puede publicar esta entrada? Solo https, solo hacia el dominio del medio, reciente y sin palabras bloqueadas. */
export const revisarEntrada = (e: EntradaDeFeed, fuente: Fuente, cfg: ConfigDeMotores, ahora: number): MotivoDeDescarte | null => {
  const host = dominioDe(e.url);
  if (!host) return 'sin_https';
  if (!dentroDe(host, fuente.dominios)) return 'dominio_ajeno';
  if (e.fecha !== null && ahora - e.fecha > cfg.horasMaximas * 3_600_000) return 'antigua';
  if (e.titulo.length < 8 || e.titulo.length > 300) return 'titular_raro';
  const t = e.titulo.toLowerCase();
  if ([...PALABRAS_SIEMPRE_BLOQUEADAS, ...cfg.palabrasBloqueadas].some((p) => t.includes(p))) return 'palabra_bloqueada';
  return null;
};

/** La URL sin lo que solo sirve para rastrear (utm_*, fbclid…), para no publicar dos veces lo mismo. */
export const urlCanonica = (url: string): string => {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_|ref$|ocid)/i.test(k)) u.searchParams.delete(k);
    u.hash = '';
    return u.toString();
  } catch {
    return url;
  }
};

/** El id de la publicación: la huella de la URL. La misma noticia, aunque llegue dos veces, es UN documento. */
export const idDePublicacion = (url: string): string => `motor_${createHash('sha256').update(urlCanonica(url), 'utf8').digest('hex').slice(0, 32)}`;

/** La cuenta de sistema de Weë a la que pertenecen las WeëPages de los motores (no es una persona ni una cara). */
export const CUENTA_DE_MOTORES = 'wee_motores';

/**
 * La publicación: titular + medio + enlace. Sin texto del artículo, sin fotos del medio y sin nada escrito por IA.
 * `motor` y `enlace` son marcas del servidor (firestore.rules → sinMarcasDelServidor).
 */
export const publicacionDeEntrada = (e: EntradaDeFeed, fuente: Fuente, ahora: number) => {
  const url = urlCanonica(e.url);
  return {
    userId: CUENTA_DE_MOTORES,
    pageId: fuente.seccion.pageId,
    content: e.titulo,
    enlace: { url, fuente: fuente.medio, dominio: dominioDe(url), publicadoEn: e.fecha, imagen: imagenPermitida(e.imagen, fuente) },
    /* `pais` = a quién se enseña: el país del medio si es nacional; null (todo el mundo) si es internacional. */
    motor: { seccion: fuente.seccion.id, fuenteId: fuente.id, idioma: fuente.idioma, pais: fuente.alcance === 'nacional' ? fuente.pais : null },
    tags: [fuente.seccion.id],
    isPrivate: false,
    destinations: ['general'],
    views: 0, likes: 0, comments: 0, shares: 0, reposts: 0,
    /* El momento lo pone quien escribe (`Timestamp` en index.ts): aquí solo se devuelve el instante. */
    creadoEn: ahora,
  };
};

/**
 * MOTORES DE CONTENIDO · LECTOR DE FEEDS RSS 2.0 Y ATOM, sin dependencias y a propósito pequeño.
 *
 * Solo extrae lo que Weë publica: TITULAR, ENLACE y FECHA de cada entrada. Ignora el resto (descripción, contenido,
 * imágenes): Weë no copia textos ni fotos de los medios. Es puro (sin red) para poder probarlo con feeds de ejemplo.
 */
export interface EntradaDeFeed {
  titulo: string;
  url: string;
  /** Milisegundos desde 1970, o null si el feed no trae fecha legible. */
  fecha: number | null;
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Texto limpio: sin CDATA, sin etiquetas, con las entidades HTML resueltas y los espacios normalizados. */
export const limpiar = (s: string): string => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTIDADES[n.toLowerCase()] ?? m)
  .replace(/\s+/g, ' ')
  .trim();

const etiqueta = (bloque: string, nombre: string): string | null => {
  const m = bloque.match(new RegExp(`<${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</${nombre}>`, 'i'));
  return m ? m[1] : null;
};

/** El enlace de una entrada Atom: el `<link rel="alternate" href>` (o el primero sin rel). */
const enlaceAtom = (bloque: string): string | null => {
  const enlaces = [...bloque.matchAll(/<link\b([^>]*)\/?>/gi)].map((m) => m[1]);
  const alterno = enlaces.find((a) => /rel=["']alternate["']/i.test(a)) ?? enlaces.find((a) => !/rel=/i.test(a)) ?? enlaces[0];
  const href = alterno?.match(/href=["']([^"']+)["']/i);
  return href ? href[1] : null;
};

const fecha = (s: string | null): number | null => {
  if (!s) return null;
  const t = Date.parse(limpiar(s));
  return Number.isFinite(t) ? t : null;
};

export const leerFeed = (xml: string, maximo = 50): EntradaDeFeed[] => {
  const salida: EntradaDeFeed[] = [];
  const items = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((m) => m[0]);
  const entries = items.length ? [] : [...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)].map((m) => m[0]);
  for (const bloque of items) {
    const titulo = limpiar(etiqueta(bloque, 'title') ?? '');
    const url = limpiar(etiqueta(bloque, 'link') ?? '') || limpiar(etiqueta(bloque, 'guid') ?? '');
    if (titulo && url) salida.push({ titulo, url, fecha: fecha(etiqueta(bloque, 'pubDate') ?? etiqueta(bloque, 'dc:date')) });
    if (salida.length >= maximo) break;
  }
  for (const bloque of entries) {
    const titulo = limpiar(etiqueta(bloque, 'title') ?? '');
    const url = (enlaceAtom(bloque) ?? '').trim();
    if (titulo && url) salida.push({ titulo, url: limpiar(url), fecha: fecha(etiqueta(bloque, 'updated') ?? etiqueta(bloque, 'published')) });
    if (salida.length >= maximo) break;
  }
  return salida;
};

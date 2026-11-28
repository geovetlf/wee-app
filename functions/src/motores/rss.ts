/**
 * MOTORES DE CONTENIDO · LECTOR DE FEEDS RSS 2.0 Y ATOM, sin dependencias y a propósito pequeño.
 *
 * Solo extrae lo que Weë publica: TITULAR, ENLACE, FECHA y la IMAGEN que el propio medio pone en su feed para esa
 * noticia (decisión del dueño, 2026-11-27: «lo básico es ver la imagen original de la noticia»). La imagen NO se copia:
 * se guarda su dirección y la app la enseña desde el servidor del medio, como cualquier vista previa de un enlace.
 * Ignora la descripción y el contenido: Weë no copia textos. Es puro (sin red) para poder probarlo con feeds de ejemplo.
 */
export interface EntradaDeFeed {
  titulo: string;
  url: string;
  /** Milisegundos desde 1970, o null si el feed no trae fecha legible. */
  fecha: number | null;
  /** La imagen que el medio pone en el feed para esta noticia (solo https), o null. */
  imagen?: string | null;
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

const atributo = (atributos: string, nombre: string): string | null => {
  const m = atributos.match(new RegExp(`\\b${nombre}=["']([^"']+)["']`, 'i'));
  return m ? m[1] : null;
};

/** Una dirección de imagen usable: https, sin espacios y de un largo razonable. */
const imagenValida = (u: string | null | undefined): string | null => {
  const limpia = (u ?? '').replace(/&amp;/g, '&').trim();
  return /^https:\/\/[^\s"'<>]+$/i.test(limpia) && limpia.length <= 1000 ? limpia : null;
};

/**
 * LA IMAGEN DE UNA ENTRADA, en el orden en que los feeds la suelen dar: media:content de tipo imagen, media:thumbnail,
 * enclosure de imagen, el <link rel="enclosure"> de Atom y, como último recurso, la primera <img> de la descripción.
 */
export const imagenDeEntrada = (bloque: string): string | null => {
  for (const m of bloque.matchAll(/<media:content\b([^>]*)>/gi)) {
    const a = m[1];
    const tipo = atributo(a, 'type') ?? '';
    const medio = atributo(a, 'medium') ?? '';
    if ((/^image\//i.test(tipo) || /image/i.test(medio) || (!tipo && !medio)) && imagenValida(atributo(a, 'url'))) return imagenValida(atributo(a, 'url'));
  }
  for (const m of bloque.matchAll(/<media:thumbnail\b([^>]*)>/gi)) if (imagenValida(atributo(m[1], 'url'))) return imagenValida(atributo(m[1], 'url'));
  for (const m of bloque.matchAll(/<enclosure\b([^>]*)>/gi)) {
    if (/^image\//i.test(atributo(m[1], 'type') ?? '') && imagenValida(atributo(m[1], 'url'))) return imagenValida(atributo(m[1], 'url'));
  }
  for (const m of bloque.matchAll(/<link\b([^>]*)\/?>/gi)) {
    if (/rel=["']enclosure["']/i.test(m[1]) && /type=["']image\//i.test(m[1]) && imagenValida(atributo(m[1], 'href'))) return imagenValida(atributo(m[1], 'href'));
  }
  const html = (bloque.match(/<(?:description|content:encoded|content|summary)\b[^>]*>([\s\S]*?)<\/(?:description|content:encoded|content|summary)>/i)?.[1] ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
  const img = html.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
  return imagenValida(img?.[1]);
};

/**
 * Cuando el feed no trae imagen (DW, por ejemplo), la de la VISTA PREVIA de la propia noticia: la etiqueta og:image (o
 * twitter:image) que el medio pone en su página precisamente para que se enseñe al compartir el enlace.
 */
export const imagenDeLaPagina = (html: string): string | null => {
  const cabeza = html.slice(0, 300_000);
  for (const m of cabeza.matchAll(/<meta\b([^>]*)>/gi)) {
    const a = m[1];
    const nombre = (atributo(a, 'property') ?? atributo(a, 'name') ?? '').toLowerCase();
    if (nombre === 'og:image' || nombre === 'og:image:secure_url' || nombre === 'og:image:url' || nombre === 'twitter:image' || nombre === 'twitter:image:src') {
      const url = imagenValida(atributo(a, 'content'));
      if (url) return url;
    }
  }
  return null;
};

export const leerFeed = (xml: string, maximo = 50): EntradaDeFeed[] => {
  const salida: EntradaDeFeed[] = [];
  const items = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((m) => m[0]);
  const entries = items.length ? [] : [...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)].map((m) => m[0]);
  for (const bloque of items) {
    const titulo = limpiar(etiqueta(bloque, 'title') ?? '');
    const url = limpiar(etiqueta(bloque, 'link') ?? '') || limpiar(etiqueta(bloque, 'guid') ?? '');
    if (titulo && url) salida.push({ titulo, url, fecha: fecha(etiqueta(bloque, 'pubDate') ?? etiqueta(bloque, 'dc:date')), imagen: imagenDeEntrada(bloque) });
    if (salida.length >= maximo) break;
  }
  for (const bloque of entries) {
    const titulo = limpiar(etiqueta(bloque, 'title') ?? '');
    const url = (enlaceAtom(bloque) ?? '').trim();
    if (titulo && url) salida.push({ titulo, url: limpiar(url), fecha: fecha(etiqueta(bloque, 'updated') ?? etiqueta(bloque, 'published')), imagen: imagenDeEntrada(bloque) });
    if (salida.length >= maximo) break;
  }
  return salida;
};

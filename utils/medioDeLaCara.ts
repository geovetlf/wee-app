/**
 * ¿LA DIRECCIÓN DE ESTE MEDIO DELATA A LA CUENTA? (PRIV-07A, decisión del dueño 2026-11-27)
 *
 * Lo que Weë AI genera, lo que guarda «Mis creaciones» y lo que el servidor deja en Storage vive en carpetas de la
 * CUENTA (`users/<cuenta>/ai-generations/…`), y su URL de descarga lleva esa ruta dentro (codificada como
 * `users%2F<cuenta>%2F…`). Si un Perfil Weë publica esa URL tal cual, cualquiera que la mire lee el uid de la cuenta
 * y llega al Perfil Real: la separación entre las dos caras se rompe por la dirección de una foto.
 *
 * La regla es sencilla: lo que firma una cara que NO es la cuenta no puede llevar dentro el identificador de la
 * cuenta. Cuando lo lleva, quien publica lo vuelve a subir a la carpeta pública de ESA cara
 * (`images/posts/<cara>/…`, `videos/posts/<cara>/…`), que `storage.rules` le deja escribir.
 *
 * Pura y sin dependencias: la ejecutan las pruebas (`functions/test/privacidad-priv07a.test.mjs`).
 */

const escapar = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Decodifica una vez, sin lanzar: una URL mal codificada se mira tal cual. */
const decodificar = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * true si `url` contiene el identificador `cuenta` como SEGMENTO de una ruta (`/<cuenta>/`, también dentro de un
 * prefijo heredado `hidi_<cuenta>/`), en claro o codificado. No vale «contiene la cadena»: un uid que empieza igual
 * que otro no cuenta.
 */
export const medioDelataLaCuenta = (url: unknown, cuenta: unknown): boolean => {
  if (typeof url !== 'string' || !url || typeof cuenta !== 'string' || !cuenta) return false;
  const patron = new RegExp(`(^|[/_])${escapar(cuenta)}(/|$)`);
  const ruta = decodificar(url.split('?')[0]);
  return patron.test(ruta);
};

/**
 * ¿Hay que volver a subir este medio antes de publicarlo con esta cara? Solo cuando la cara no es la cuenta (el
 * Perfil Real ES la cuenta: su carpeta no delata nada que su perfil no diga ya) y la dirección la delata.
 */
export const hayQueRehospedar = (url: unknown, caraUid: unknown, cuenta: unknown): boolean =>
  typeof caraUid === 'string' && !!caraUid && caraUid !== cuenta && medioDelataLaCuenta(url, cuenta);

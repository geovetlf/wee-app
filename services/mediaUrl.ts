/**
 * Direcciones de lectura de los medios de Weë — miniaturas, feed, avatar y fotograma de un vídeo.
 *
 * Sustituye a las transformaciones de Cloudinary (`cloudinaryThumb`, `cloudinaryFeed`, `cloudinaryAvatar`,
 * `cloudinaryVideoThumb`), retirado para siempre por decisión del dueño. Hoy el Storage de Weë no genera derivados:
 * lo público ya se sube con el lado limitado y sin metadatos (`services/storageService.ts`), así que la dirección
 * guardada ES la miniatura y se devuelve tal cual. Las direcciones históricas de Cloudinary también se devuelven tal
 * cual: su cuenta está deshabilitada y transformarlas no las haría abrir.
 *
 * Este es el sitio donde Weë Media Cloud (D*) enchufará sus variantes (`/media/u/…` en wee.zone) sin tocar las
 * pantallas: quien pinta pide «la miniatura de esto a 400 px» y no sabe de qué almacén sale.
 *
 * Un vídeo NO tiene fotograma hasta que el Media Cloud lo genere: `fotogramaDeVideo` devuelve `undefined` y la
 * pantalla pinta su marcador. Nunca se pasa la dirección del vídeo a un `<Image>`: no se ve y gasta la descarga entera.
 */

/* Los tamaños se aceptan ya, para que las pantallas no cambien cuando haya variantes. */
/* eslint-disable @typescript-eslint/no-unused-vars */

/** Miniatura para listas y rejillas. */
export const miniaturaDeImagen = (url: string, _ancho = 400): string => url;

/** Imagen a tamaño de feed. */
export const imagenDeFeed = (url: string, _ancho = 800): string => url;

/** Avatar cuadrado. */
export const imagenDeAvatar = (url: string, _lado = 200): string => url;

/** Fotograma de un vídeo, si el almacén lo tiene. Hoy ninguno lo genera. */
export const fotogramaDeVideo = (_url: string | undefined, _ancho = 400): string | undefined => undefined;

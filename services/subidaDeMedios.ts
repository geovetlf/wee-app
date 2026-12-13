/**
 * Subida de medios de Weë — LA COSTURA ENTRE LA APP Y EL ALMACÉN.
 *
 * Decisión del dueño (vinculante): Cloudinary queda retirado para siempre y Weë tiene su propio Media Cloud,
 * independiente del proveedor. R2 (D*, rama `media/dstar`; cliente de `wt-media-r2`) es el almacén objetivo, pero
 * todavía no está verificado para producción. Mientras tanto el proveedor de ARRANQUE es el Storage de Weë
 * (Firebase Storage de get-wee), que ya tiene reglas por cara, tamaño y tipo (`storage.rules`) desplegables sin
 * ninguna Function nueva.
 *
 * Por eso la app ya no conoce rutas: pide «sube esto, para esta cara, como foto de perfil» (`IntentoDeSubida`) y el
 * proveedor activo decide dónde quedan los bytes. Es la misma forma que el Media Core del servidor
 * (`functions/src/media/subida.ts`: quien pide manda su INTENCIÓN, nunca el dónde) y la del cliente de Media Cloud de
 * `wt-media-r2` (`subirMedio({ archivo, clase, alcance, conversationId })`). El día que R2 se active, su proveedor
 * entra en `PROVEEDORES` (pedir permiso → PUT firmado → confirmar) y las pantallas no cambian.
 *
 * Lo que este archivo NO hace: limpiar metadatos, limitar el lado de una imagen o comprobar tamaños; eso es de
 * `storageService.ts`, que es quien prepara el archivo. Aquí solo se decide adónde va.
 *
 * Separación de caras: `cara` es la identidad que sube (Perfil Real, Perfil Weë heredado `hidi_<uid>` o alter ego
 * `ent_…`), nunca la cuenta deducida. Un proveedor jamás junta las carpetas de dos caras: la dirección pública de un
 * Perfil Weë no delata su cuenta (F3). Un proveedor futuro (R2) tiene que conservar esa garantía.
 */

import { ref, getDownloadURL, uploadBytes } from 'firebase/storage';
import { storage } from '../config/firebase';

/** Qué es lo que se sube. Cada destino tiene su carpeta y su regla en `storage.rules`. */
export type DestinoDeMedio =
  | 'perfil' /* avatar y portada */
  | 'publicacion' /* fotos de una publicación */
  | 'video' /* vídeo de una publicación o Weël */
  | 'comunidad'
  | 'comentario'
  | 'conversacion'; /* WeeTalk: foto, nota de voz, foto única; privado a los participantes */

export interface IntentoDeSubida {
  destino: DestinoDeMedio;
  /** La cara que sube. */
  cara: string;
  archivo: Blob;
  contentType: string;
  /** Extensión del nombre, sin punto. La regla del vídeo exige que coincida con el tipo. */
  extension: string;
  /** Solo para `conversacion`. */
  conversationId?: string;
  /** Lo público lleva caché larga: un archivo subido nunca cambia. */
  cacheControl?: string;
}

export interface ProveedorDeSubida {
  readonly id: string;
  /** Devuelve la dirección que se guarda en el documento. */
  subir(intento: IntentoDeSubida): Promise<string>;
}

/* Un identificador de cara o de conversación nunca lleva separadores de ruta: si los trae, no se sube. */
const segmentoSeguro = (valor: string | undefined, nombre: string): string => {
  if (!valor || !/^[A-Za-z0-9_-]+$/.test(valor)) throw new Error(`subida-${nombre}-invalido`);
  return valor;
};

const nombreUnico = (extension: string) =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${segmentoSeguro(extension, 'extension')}`;

/** La carpeta física de cada destino en el Storage de Weë. Una por cara; la de WeeTalk, además, por conversación. */
export const rutaEnElStorage = (intento: Pick<IntentoDeSubida, 'destino' | 'cara' | 'conversationId'>): string => {
  const cara = segmentoSeguro(intento.cara, 'cara');
  switch (intento.destino) {
    case 'perfil': return `images/profile/${cara}`;
    case 'publicacion': return `images/posts/${cara}`;
    case 'video': return `videos/posts/${cara}`;
    case 'comunidad': return `images/communities/${cara}`;
    case 'comentario': return `images/comments/${cara}`;
    case 'conversacion': return `users/${cara}/weetalk/${segmentoSeguro(intento.conversationId, 'conversacion')}`;
    default: throw new Error('subida-destino-desconocido');
  }
};

/** Proveedor de arranque: el Storage de Weë, con el SDK y las reglas de `storage.rules` como frontera. */
export const proveedorFirebaseStorage: ProveedorDeSubida = {
  id: 'firebase',
  async subir(intento) {
    if (!storage) throw new Error('storage-sin-inicializar');
    const destino = ref(storage, `${rutaEnElStorage(intento)}/${nombreUnico(intento.extension)}`);
    await uploadBytes(destino, intento.archivo, {
      contentType: intento.contentType,
      ...(intento.cacheControl ? { cacheControl: intento.cacheControl } : {}),
    });
    return getDownloadURL(destino);
  },
};

/* Los proveedores que la app sabe usar. R2 (Media Cloud) entra aquí cuando su servidor esté verificado y desplegado. */
const PROVEEDORES: Readonly<Record<string, ProveedorDeSubida>> = Object.freeze({
  [proveedorFirebaseStorage.id]: proveedorFirebaseStorage,
});

export const PROVEEDOR_POR_DEFECTO = proveedorFirebaseStorage.id;

/**
 * El proveedor activo. Se elige por configuración (`EXPO_PUBLIC_MEDIA_PROVIDER`), nunca en una pantalla. Un nombre
 * que la app no conoce no rompe las subidas: se usa el de arranque y se avisa en el registro.
 */
export const proveedorDeSubida = (configurado: string | undefined = process.env.EXPO_PUBLIC_MEDIA_PROVIDER): ProveedorDeSubida => {
  const id = (configurado || PROVEEDOR_POR_DEFECTO).trim();
  const elegido = PROVEEDORES[id];
  if (!elegido) {
    console.warn(`[medios] proveedor desconocido «${id}»; se usa «${PROVEEDOR_POR_DEFECTO}»`);
    return PROVEEDORES[PROVEEDOR_POR_DEFECTO];
  }
  return elegido;
};

/** La única puerta de subida de medios de la app. */
export const subirMedio = (intento: IntentoDeSubida): Promise<string> => proveedorDeSubida().subir(intento);

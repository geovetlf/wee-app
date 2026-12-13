/**
 * Storage Service — prepara lo que la app sube (sin metadatos, lado limitado, tamaño y tipo comprobados) y lo entrega
 * a la ÚNICA puerta de subida, `subirMedio` (services/subidaDeMedios.ts). Nunca a terceros.
 *
 * Decisión del dueño (vinculante): Cloudinary queda retirado para siempre —su cuenta está deshabilitada y el preset sin
 * firmar no dejaba borrar nada—. Weë tiene su propio Media Cloud; su proveedor de arranque es el Storage de Weë
 * (Firebase Storage), y R2 entra detrás de la misma puerta cuando esté verificado. Hoy cada destino va a una carpeta
 * con sus reglas en `storage.rules` (las reglas son la frontera; lo de aquí solo avisa antes de gastar la subida):
 *
 *   publicaciones (foto)   images/posts/<cara>/        pública, 5 MB, jpeg/png/webp/gif/heic, sin listar
 *   publicaciones (vídeo)  videos/posts/<cara>/        pública, 200 MB, video/mp4 | video/quicktime
 *   perfil y portada       images/profile/<cara>/      pública, 5 MB, jpeg/png/webp/gif/heic, sin listar
 *   comunidades            images/communities/<cara>/  pública, 5 MB, jpeg/png/webp/gif/heic, sin listar
 *   comentarios            images/comments/<cara>/     pública, 5 MB, jpeg/png/webp/gif/heic, sin listar
 *   WeeTalk (foto, audio)  users/<cara>/weetalk/<conversación>/  solo los participantes, 10 MB
 *
 * `<cara>` es la identidad que publica (cuenta, Perfil Weë heredado o alter ego): la dirección pública de un alter ego
 * no delata su cuenta (F3). Lo público sale SIN metadatos (EXIF, GPS) y con el lado más largo limitado
 * (`utils/publicImage.ts`): menos almacenamiento y menos descarga para Weë y para quien mira. El vídeo se sube tal
 * cual (no hay recodificación en la app). Las direcciones guardadas llevan caché larga: un archivo subido no cambia.
 *
 * Progreso: una subida solo sabe que empezó y que terminó (`AvisoDeSubida`); nada de porcentajes inventados (Fase 11).
 */

import { Platform } from 'react-native';
import { ref, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from '../config/firebase';
import { subirMedio, DestinoDeMedio } from './subidaDeMedios';
import { uriSinMetadatos, blobSinMetadatos, LADO_MAXIMO_PUBLICO } from '../utils/publicImage';

export type EstadoDeSubida = 'subiendo' | 'terminado';
export type AvisoDeSubida = (estado: EstadoDeSubida) => void;

/** Lo que el servidor también exige (storage.rules). Aquí se comprueba antes para avisar sin gastar la subida. */
const MAXIMO_DE_IMAGEN = 5 * 1024 * 1024;
const MAXIMO_DE_FOTO_DE_CONVERSACION = 10 * 1024 * 1024;
const MAXIMO_DE_AUDIO = 10 * 1024 * 1024;
const MAXIMO_DE_VIDEO = 200 * 1024 * 1024;
/** El avatar se ve pequeño: con 1024 px sobra (y cabe de sobra en la regla). */
const LADO_DEL_AVATAR = 1024;
/** Un archivo subido nunca cambia (cada subida tiene su nombre): se puede guardar en caché un año. */
const CACHE_LARGA = 'public, max-age=31536000, immutable';

export class ArchivoRechazado extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ArchivoRechazado';
  }
}

/*
 * Los tipos de imagen que Weë acepta, los mismos que exige `storage.rules`. Nada de SVG: es un documento con scripts
 * que el Storage serviría tal cual desde su dominio. Un tipo vacío o genérico (algunos Android dan
 * `application/octet-stream` al leer un archivo local ya recodificado por la limpieza) se sube como JPEG, como antes;
 * una imagen de un tipo que no está en la lista se rechaza.
 */
const TIPOS_DE_IMAGEN = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];

const tipoDeImagen = (blob: Blob): string => {
  const tipo = (blob.type || '').split(';')[0].toLowerCase();
  if (!tipo.startsWith('image/')) return 'image/jpeg';
  if (!TIPOS_DE_IMAGEN.includes(tipo)) throw new ArchivoRechazado(`Ese tipo de archivo no vale para una imagen (${tipo}).`);
  return tipo;
};

const extensionDeImagen = (tipo: string) =>
  tipo.includes('png') ? 'png' : tipo.includes('webp') ? 'webp' : tipo.includes('gif') ? 'gif' : tipo.includes('heic') ? 'heic' : tipo.includes('heif') ? 'heif' : 'jpg';

const comprobar = (blob: Blob, maximo: number) => {
  if (blob.size > maximo) {
    throw new ArchivoRechazado(`El archivo pesa ${Math.round(blob.size / 1024 / 1024)} MB y el máximo son ${Math.round(maximo / 1024 / 1024)} MB.`);
  }
};

/** La única escritura de este archivo: por la puerta de subida de medios, que decide adónde va. */
const subir = async (
  destino: DestinoDeMedio,
  cara: string,
  blob: Blob,
  contentType: string,
  extension: string,
  onEstado?: AvisoDeSubida,
  extra: { conversationId?: string; cacheControl?: string } = {},
): Promise<string> => {
  onEstado?.('subiendo');
  const url = await subirMedio({ destino, cara, archivo: blob, contentType, extension, ...extra });
  onEstado?.('terminado');
  return url;
};

/** Una imagen pública desde su dirección local: sin metadatos, con el lado limitado, a la carpeta de su cara. */
const subirImagenPublica = async (imageUri: string, destino: DestinoDeMedio, cara: string, lado: number, onEstado?: AvisoDeSubida): Promise<string> => {
  const limpia = await uriSinMetadatos(imageUri, lado);
  const blob = await (await fetch(limpia)).blob();
  comprobar(blob, MAXIMO_DE_IMAGEN);
  const tipo = tipoDeImagen(blob);
  return subir(destino, cara, blob, tipo, extensionDeImagen(tipo), onEstado, { cacheControl: CACHE_LARGA });
};

/** Lo mismo, cuando la imagen ya está en memoria. */
const subirBlobPublico = async (blob: Blob, destino: DestinoDeMedio, cara: string, lado: number, onEstado?: AvisoDeSubida): Promise<string> => {
  const limpio = await blobSinMetadatos(blob, lado);
  comprobar(limpio, MAXIMO_DE_IMAGEN);
  const tipo = tipoDeImagen(limpio);
  return subir(destino, cara, limpio, tipo, extensionDeImagen(tipo), onEstado, { cacheControl: CACHE_LARGA });
};

const comoBlob = (archivo: Blob | Uint8Array | ArrayBuffer, tipo: string): Blob =>
  archivo instanceof Blob ? archivo : new Blob([archivo as BlobPart], { type: tipo });

/* La miniatura es la misma dirección: el archivo ya está limitado de tamaño y el Storage no genera derivados. */
const conMiniatura = (url: string) => ({ fullSize: url, thumbnail: url });

// ─── Profile image ──────────────────────────────────────────────────

export const uploadProfileImageFromUri = async (
  imageUri: string,
  userId: string,
  type: 'avatar' | 'cover' = 'avatar',
  onEstado?: AvisoDeSubida,
): Promise<{ fullSize: string; thumbnail: string }> =>
  conMiniatura(await subirImagenPublica(imageUri, 'perfil', userId, type === 'cover' ? LADO_MAXIMO_PUBLICO : LADO_DEL_AVATAR, onEstado));

// ─── Banner/Cover image shortcut ────────────────────────────────────
export const uploadBannerImageFromUri = async (
  imageUri: string,
  userId: string,
  onEstado?: AvisoDeSubida,
): Promise<{ fullSize: string; thumbnail: string }> => {
  return uploadProfileImageFromUri(imageUri, userId, 'cover', onEstado);
};

// ─── Post image ─────────────────────────────────────────────────────

export const uploadPostImage = async (
  imageFile: Blob | Uint8Array | ArrayBuffer,
  userId: string,
  onEstado?: AvisoDeSubida,
): Promise<{ fullSize: string; thumbnail: string }> =>
  conMiniatura(await subirBlobPublico(comoBlob(imageFile, 'image/jpeg'), 'publicacion', userId, LADO_MAXIMO_PUBLICO, onEstado));

// ─── Post image from URI ────────────────────────────────────────────

export const uploadPostImageFromUri = async (
  imageUri: string,
  userId: string,
  onEstado?: AvisoDeSubida,
): Promise<{ fullSize: string; thumbnail: string }> =>
  conMiniatura(await subirImagenPublica(imageUri, 'publicacion', userId, LADO_MAXIMO_PUBLICO, onEstado));

// ─── Community image ────────────────────────────────────────────────

export const uploadCommunityImage = async (
  imageUri: string,
  userId: string,
  onEstado?: AvisoDeSubida,
): Promise<{ fullSize: string; thumbnail: string }> =>
  conMiniatura(await subirImagenPublica(imageUri, 'comunidad', userId, LADO_MAXIMO_PUBLICO, onEstado));

// ─── WeeTalk: foto de una conversación ──────────────────────────────
/*
 * A la carpeta privada de la conversación (`users/<cara>/weetalk/<conversación>/`): solo la leen los participantes
 * (storage.rules). Antes iba a Cloudinary, pública para cualquiera que tuviera la dirección y sin poder borrarse.
 */
export const uploadMessageImageFromUri = async (
  imageUri: string,
  userId: string,
  conversationId: string,
  onEstado?: AvisoDeSubida,
): Promise<string> => {
  const limpia = Platform.OS === 'web' ? imageUri : await uriSinMetadatos(imageUri);
  const original = await (await fetch(limpia)).blob();
  const blob = Platform.OS === 'web' ? await blobSinMetadatos(original) : original;
  comprobar(blob, MAXIMO_DE_FOTO_DE_CONVERSACION);
  const tipo = tipoDeImagen(blob);
  return subir('conversacion', userId, blob, tipo, extensionDeImagen(tipo), onEstado, { conversationId });
};

// ─── WeeTalk: nota de voz ───────────────────────────────────────────
/* Misma carpeta privada de la conversación. La grabación se sube tal cual (m4a / webm). */
export const uploadMessageAudio = async (
  audioUri: string,
  userId: string,
  conversationId: string,
  onEstado?: AvisoDeSubida,
): Promise<string> => {
  const blob = await (await fetch(audioUri)).blob();
  comprobar(blob, MAXIMO_DE_AUDIO);
  const tipo = blob.type && blob.type.startsWith('audio/') ? blob.type.split(';')[0] : Platform.OS === 'web' ? 'audio/webm' : 'audio/mp4';
  const extension = tipo.includes('webm') ? 'webm' : tipo.includes('mpeg') ? 'mp3' : 'm4a';
  return subir('conversacion', userId, blob, tipo, extension, onEstado, { conversationId });
};

// ─── WeeTalk: la foto que se ve una sola vez ────────────────────────
/*
 * Una foto «única» tiene que poder DESAPARECER cuando se abre: va a la carpeta de la conversación, que solo leen los
 * participantes, y la borra el servidor —`burnViewOnce`— cuando quien la recibe la ve (Fase 11, C3). Sin metadatos,
 * como todo lo que sale de la app.
 */
const MAXIMO_DE_FOTO_UNICA = 10 * 1024 * 1024;

export const uploadViewOncePhoto = async (
  imageUri: string,
  userId: string,
  conversationId: string,
): Promise<string> => {
  const limpia = Platform.OS === 'web' ? imageUri : await uriSinMetadatos(imageUri);
  const response = await fetch(limpia);
  const original = await response.blob();
  if (original.size > MAXIMO_DE_FOTO_UNICA) throw new Error('foto-ver-una-vez-demasiado-grande');
  const blob = Platform.OS === 'web' ? await blobSinMetadatos(original) : original;
  const contentType = tipoDeImagen(blob);
  return subir('conversacion', userId, blob, contentType, extensionDeImagen(contentType), undefined, { conversationId });
};

// ─── Comment image ──────────────────────────────────────────────────

export const uploadCommentImage = async (
  imageBlob: Blob,
  userId: string,
  onEstado?: AvisoDeSubida,
): Promise<string> => subirBlobPublico(imageBlob, 'comentario', userId, LADO_MAXIMO_PUBLICO, onEstado);

// ─── Legacy: keep uploadProfileImage for any old callers ────────────

export const uploadProfileImage = async (
  imageFile: Blob | Uint8Array | ArrayBuffer,
  userId: string,
  onEstado?: AvisoDeSubida,
): Promise<string> => subirBlobPublico(comoBlob(imageFile, 'image/jpeg'), 'perfil', userId, LADO_DEL_AVATAR, onEstado);

// ─── Video de una publicación (Weëls incluidos) ─────────────────────
/*
 * Al Storage de Weë, tal cual: sin recodificar (la app no recodifica; un .mov o HEVC que un navegador no sepa abrir se
 * guarda igual). mp4 o mov, hasta 200 MB, como dicen las reglas.
 */
export const uploadPostVideoFromUri = async (
  videoUri: string,
  userId: string,
  onEstado?: AvisoDeSubida,
): Promise<string> => {
  const blob = await (await fetch(videoUri)).blob();
  comprobar(blob, MAXIMO_DE_VIDEO);
  const tipo = blob.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
  return subir('video', userId, blob, tipo, tipo === 'video/quicktime' ? 'mov' : 'mp4', onEstado, { cacheControl: CACHE_LARGA });
};

export const uploadPostVideo = async (
  videoFile: Blob | Uint8Array | ArrayBuffer,
  userId: string,
  onEstado?: AvisoDeSubida,
): Promise<string> => {
  const blob = comoBlob(videoFile, 'video/mp4');
  comprobar(blob, MAXIMO_DE_VIDEO);
  const tipo = blob.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
  return subir('video', userId, blob, tipo, tipo === 'video/quicktime' ? 'mov' : 'mp4', onEstado, { cacheControl: CACHE_LARGA });
};

// ─── Firebase Storage utils ─────────────────────────────────────────

export const storageService = {
  async getDownloadUrl(path: string): Promise<string> {
    const storageRef = ref(storage, path);
    return getDownloadURL(storageRef);
  },

  async deleteFile(path: string): Promise<void> {
    try {
      const storageRef = ref(storage, path);
      await deleteObject(storageRef);
    } catch (error) {
      console.error('Error deleting file:', error);
    }
  },

  async deleteFileByUrl(url: string): Promise<void> {
    try {
      const storageRef = ref(storage, url);
      await deleteObject(storageRef);
    } catch (error) {
      console.error('Error deleting file by URL:', error);
    }
  },
};

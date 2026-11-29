import { httpsCallable } from 'firebase/functions';
import { doc, onSnapshot } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, functions, storage } from '../config/firebase';
import { newRequestId } from './creditsService';

/**
 * WITE · «Transform Your Identity» en Weëls, desde la app (docs/WITE.md).
 *
 * La app NO habla con ningún proveedor: sube el vídeo original a SU carpeta del Storage de Weë
 * (`users/{cuenta}/identity-sources`) y llama a `generateVideo` —la única puerta del vídeo— con
 * `transformarIdentidad`. El servidor resuelve el personaje, comprueba consentimiento y permisos, cotiza con la
 * tarifa oficial, reserva los Credits, edita el vídeo y deja el resultado como material de la cuenta. La app solo
 * enseña lo que el trabajo `identityTransformJobs/{id}` dice que está pasando.
 */

export type SujetoDeWite = 'unico' | 'izquierda' | 'centro' | 'derecha' | 'primer_plano';
export type EstadoDeWite =
  | 'QUEUED' | 'ANALYZING' | 'TRACKING' | 'TRANSFORMING' | 'AUDIO_PROCESSING' | 'COMPOSITING' | 'QUALITY_CHECK' | 'RENDERING'
  | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface PersonajeDeWite {
  characterId: string;
  nombre: string;
  imagen: string | null;
  propio: boolean;
  permisos: { visual: 'permitido' | 'sin_referencia'; voz: 'no_disponible' };
}

export interface TrabajoDeWite {
  jobId: string;
  status: EstadoDeWite;
  decision: 'pendiente' | 'aceptado' | 'descartado';
  sourceUrl: string;
  sourceAssetId: string | null;
  sourceDurationSec: number;
  characterId: string;
  outputUrl: string | null;
  outputAssetId: string | null;
  demo: boolean;
  estimatedCredits: number;
  actualCredits: number | null;
  reservedCredits: number | null;
  calidadDecidida?: { resolucion: string; motivos: string[]; siguiente: string | null } | null;
  calidad: { ok: boolean; demo: boolean; avisos: string[] } | null;
  error: { code: string; reason?: string } | null;
}

/** «cara» solo cambia el rostro; «completo», a la persona entera. El precio de cada uno lo da el servidor. */
export type ModoDeWite = 'cara' | 'completo';

/** Lo que se transforma: un vídeo de hasta 15 s o una foto. */
export type TipoDeWite = 'video' | 'foto';

export interface PeticionDeWite {
  tipo: TipoDeWite;
  requestId: string;
  sourceUrl: string;
  sourceDurationSec: number;
  characterId: string;
  sujeto: SujetoDeWite;
  modo: ModoDeWite;
  cambiarRopa: boolean;
  audio: 'original' | 'personaje';
  /** Otra resolución, pedida después de ver un resultado (con su coste aparte). */
  resolucion?: '360p' | '480p';
  consentimiento: { soyLaPersonaTransformada: boolean; losDemasNoSeModifican: boolean };
}

/** «Entra en la escena»: tu selfie + una escena y, si quieres, una figura histórica. */
export interface PeticionDeEscena {
  tipo: 'escena';
  requestId: string;
  sourceUrl: string;
  escenaId: string;
  figuraId: string | null;
  consentimiento: { soyLaPersonaTransformada: boolean };
}

export type RespuestaDeWite ={ status: string; reason?: string; code?: string; jobId?: string; credits?: number; [k: string]: unknown };

/** Lo mismo que el servidor: ModelArk acepta un vídeo de referencia de hasta 200 MB, mp4 o mov. */
export const BYTES_MAXIMOS_DE_WITE = 200 * 1024 * 1024;
export const DURACION_MINIMA_DE_WITE = 4;
/* Hasta 30 s (dueño, 2026-11-28): hasta 15 s edita Seedance 2.0 y de más, Seedance 2.5. El modelo lo elige el SERVIDOR
 * con la duración medida; la app solo enseña lo que contesta. */
export const DURACION_MAXIMA_DE_WITE = 30;
/** Solo para los textos de «más de 15 s» cuando el servidor contesta `price_pending` (Seedance 2.5 aún sin tarifa). */
export const DURACION_SIN_MODELO_LARGO = 15;
/** La foto original: lo mismo que el servidor y las reglas de Storage. */
export const BYTES_MAXIMOS_DE_FOTO_WITE = 20 * 1024 * 1024;
const TIPOS_DE_FOTO: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };

const llamar = async (datos: Record<string, unknown>, timeout: number): Promise<RespuestaDeWite> => {
  const fn = httpsCallable<Record<string, unknown>, RespuestaDeWite>(functions, 'generateVideo', { timeout });
  const r = await fn({ transformarIdentidad: datos });
  return r.data;
};

export const witeService = {
  nuevoRequestId: (): string => newRequestId('wite').replace(/[^A-Za-z0-9_-]/g, '_'),

  /** Sube el original sin tocarlo (ni recorta, ni recomprime) y devuelve su URL del Storage de Weë. Vídeo o foto. */
  subirOriginal: async (cuentaUid: string, uri: string, tipo: TipoDeWite = 'video'): Promise<string> => {
    if (!storage) throw new Error('storage-sin-inicializar');
    const blob = await (await fetch(uri)).blob();
    let contentType: string;
    let extension: string;
    if (tipo === 'foto') {
      if (blob.size > BYTES_MAXIMOS_DE_FOTO_WITE) throw new Error('foto-demasiado-grande');
      contentType = TIPOS_DE_FOTO[blob.type] ? blob.type : 'image/jpeg';
      extension = TIPOS_DE_FOTO[contentType];
    } else {
      if (blob.size > BYTES_MAXIMOS_DE_WITE) throw new Error('video-demasiado-grande');
      contentType = blob.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
      extension = contentType === 'video/quicktime' ? 'mov' : 'mp4';
    }
    const destino = ref(storage, `users/${cuentaUid}/identity-sources/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`);
    await uploadBytes(destino, blob, { contentType });
    return getDownloadURL(destino);
  },

  personajes: () => llamar({ accion: 'personajes' }, 30_000),
  cotizar: (p: PeticionDeWite) => llamar({ accion: 'cotizar', ...p }, 30_000),
  /** La transformación: la llamada vive lo que la puerta del vídeo (25 min); el progreso llega por el trabajo. */
  ejecutar: (p: PeticionDeWite, creditosCotizados: number) => llamar({ accion: 'ejecutar', ...p, creditosCotizados }, 25 * 60 * 1000),
  /** «Entra en la escena»: mismo camino que la foto, con su escena y su figura (ids del catálogo cerrado). */
  cotizarEscena: (p: PeticionDeEscena) => llamar({ accion: 'cotizar', ...p }, 30_000),
  ejecutarEscena: (p: PeticionDeEscena, creditosCotizados: number) => llamar({ accion: 'ejecutar', ...p, creditosCotizados }, 5 * 60 * 1000),
  /** «Animar»: una foto de WITE ya terminada → un clip corto. Es un trabajo nuevo (`requestId` propio). */
  cotizarAnimacion: (jobId: string, requestId: string) => llamar({ accion: 'cotizarAnimacion', jobId, requestId }, 30_000),
  animar: (jobId: string, requestId: string, creditosCotizados: number) => llamar({ accion: 'animar', jobId, requestId, creditosCotizados }, 10 * 60 * 1000),
  cancelar: (jobId: string) => llamar({ accion: 'cancelar', jobId }, 30_000),
  decidir: (jobId: string, decision: 'aceptado' | 'descartado') => llamar({ accion: 'decidir', jobId, decision }, 30_000),

  /*
   * Verificación de persona real en BytePlus (una vez por persona, con su consentimiento expreso). El enlace abre la
   * página de BytePlus; al terminar, BytePlus vuelve a Weë y el servidor confirma: la app se entera escuchando su
   * documento (`seguirVerificacion`), sin leer nada de la URL.
   */
  iniciarVerificacion: (locale: string) => llamar({ accion: 'iniciarVerificacion', consentimiento: true, locale }, 30_000),
  retirarVerificacion: () => llamar({ accion: 'retirarVerificacion' }, 30_000),
  seguirVerificacion: (cuentaUid: string, alCambiar: (verificada: boolean, estado: string) => void): (() => void) => {
    if (!db) return () => undefined;
    return onSnapshot(
      doc(db, 'realPersonVerifications', cuentaUid),
      (snap) => {
        const d = snap.data() as { estado?: string; groupId?: string } | undefined;
        alCambiar(d?.estado === 'verificada' && !!d.groupId, d?.estado ?? 'ninguna');
      },
      () => alCambiar(false, 'ninguna'),
    );
  },

  idDelTrabajo: (requestId: string): string => `wite_${requestId}`,

  /** Sigue el trabajo en vivo. Lo escribe solo el servidor; la cuenta dueña lo lee. */
  seguir: (jobId: string, alCambiar: (t: TrabajoDeWite | null) => void): (() => void) => {
    if (!db) return () => undefined;
    return onSnapshot(
      doc(db, 'identityTransformJobs', jobId),
      (snap) => alCambiar(snap.exists() ? (snap.data() as TrabajoDeWite) : null),
      () => alCambiar(null),
    );
  },
};

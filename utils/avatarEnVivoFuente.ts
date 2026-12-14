/*
 * DE DÓNDE SALE EL AVATAR EN VIVO (decisión del dueño, 2026-11-29).
 *
 * El avatar en vivo SOLO puede ser la foto del propio Perfil Weë de quien graba: su cara se reemplaza por la de SU
 * Perfil Weë. Nunca la galería, nunca el Perfil Real, nunca la imagen de otra persona. La galería existe únicamente
 * en la pantalla de pruebas (`PruebaAvatarEnVivoScreen`, que solo se monta con PRUEBA_AVATAR).
 *
 * Función pura: la pantalla le dice qué hay y ella decide. Con el Perfil Weë activo, `perfil` ES el Perfil Weë.
 */

export interface PerfilConFoto {
  aiAvatarPortraitUrl?: string | null;
  photoURL?: string | null;
}

export interface EntradaFuenteAvatar {
  /** ¿Se está componiendo un Weël? Solo ahí hay grabador con avatar. */
  esWeel: boolean;
  /** ¿Está activo el Perfil Weë (`activeProfileType === 'hidi'`)? */
  perfilActivo: boolean;
  /** El perfil activo de la cuenta; con el Perfil Weë activo es el Perfil Weë. */
  perfil: PerfilConFoto | null | undefined;
  /** ¿Puede este dispositivo grabar con avatar (`puedeGrabarConAvatar()`)? */
  disponible: boolean;
}

export type FuenteDelAvatar =
  | { tipo: 'avatar'; imagen: string }
  | { tipo: 'sin-foto' }
  | { tipo: 'camara-normal' };

const limpia = (v: string | null | undefined): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s : null;
};

export function fuenteDelAvatar({ esWeel, perfilActivo, perfil, disponible }: EntradaFuenteAvatar): FuenteDelAvatar {
  if (!esWeel || !perfilActivo || !disponible) return { tipo: 'camara-normal' };
  const imagen = limpia(perfil?.aiAvatarPortraitUrl) ?? limpia(perfil?.photoURL);
  return imagen ? { tipo: 'avatar', imagen } : { tipo: 'sin-foto' };
}

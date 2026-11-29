/* Funciones del módulo nativo (sin vista). En web y en builds sin el módulo, `modulo` es null y nada se rompe. */
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { DeteccionDeAvatar, ModuloAvatarEnVivo } from './AvatarEnVivo.types';

const modulo = requireOptionalNativeModule<ModuloAvatarEnVivo>('AvatarEnVivo');

/** true si este dispositivo puede usar el avatar en vivo (módulo presente + OpenGL ES 3 + cámara + H.264). */
export function avatarEnVivoDisponible(): boolean {
  try {
    return !!modulo && modulo.estaDisponible();
  } catch {
    return false;
  }
}

/** Detecta la cara en la imagen del avatar, en el dispositivo. Lanza si el módulo no está. */
export async function detectarAvatar(uriImagen: string): Promise<DeteccionDeAvatar> {
  if (!modulo) throw new Error('avatar-en-vivo: módulo nativo no disponible');
  return modulo.detectarAvatar(uriImagen);
}

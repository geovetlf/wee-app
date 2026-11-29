/* En web el avatar en vivo vive en la PoC (poc/avatar-en-vivo) y aún no está en la app: esta vista no pinta nada.
 * El compositor solo la monta si `avatarEnVivoDisponible()` es true, que en web es false. */
import * as React from 'react';
import type { AvatarEnVivoViewProps, AvatarEnVivoViewRef } from './AvatarEnVivo.types';

export const AvatarEnVivoView = React.forwardRef<AvatarEnVivoViewRef, AvatarEnVivoViewProps>(() => null);
AvatarEnVivoView.displayName = 'AvatarEnVivoView';

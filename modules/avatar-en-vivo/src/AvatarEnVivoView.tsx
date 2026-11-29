/* La vista de cámara con el avatar encima. Los métodos (grabar, pararGrabacion, recalibrar) van por ref. */
import * as React from 'react';
import { requireNativeViewManager } from 'expo-modules-core';
import type { AvatarEnVivoViewProps, AvatarEnVivoViewRef } from './AvatarEnVivo.types';

type Nativa = React.ComponentType<AvatarEnVivoViewProps & { ref?: React.Ref<AvatarEnVivoViewRef> }>;

let VistaNativa: Nativa | null = null;
function vista(): Nativa {
  if (!VistaNativa) VistaNativa = requireNativeViewManager('AvatarEnVivo') as Nativa;
  return VistaNativa;
}

export const AvatarEnVivoView = React.forwardRef<AvatarEnVivoViewRef, AvatarEnVivoViewProps>((props, ref) => {
  const V = vista();
  return <V {...props} ref={ref} />;
});
AvatarEnVivoView.displayName = 'AvatarEnVivoView';

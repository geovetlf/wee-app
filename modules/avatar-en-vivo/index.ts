/*
 * Weë · Avatar en vivo — punto de entrada del módulo Expo local. PLANO: ./PLANO.md
 * Todo en el dispositivo y gratis: la cara de la persona no sale del teléfono y no se llama a ninguna IA.
 */
export * from './src/AvatarEnVivo.types';
export { avatarEnVivoDisponible, detectarAvatar } from './src/AvatarEnVivoModule';
export { AvatarEnVivoView } from './src/AvatarEnVivoView';
export { construirAvatarPreparado, validarAvatarPreparado } from './src/prepararAvatar';

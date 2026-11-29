/*
 * Puerta de la PANTALLA DE PRUEBA del avatar en vivo (screens/PruebaAvatarEnVivoScreen.tsx).
 * Existe en desarrollo y en los APK de prueba compilados con EXPO_PUBLIC_PRUEBA_AVATAR=1 (el valor se fija al
 * empaquetar el JS). En la app publicada no existe: ni ruta, ni enlace, ni fila en Configuración.
 */
export const PRUEBA_AVATAR: boolean = __DEV__ || process.env.EXPO_PUBLIC_PRUEBA_AVATAR === '1';

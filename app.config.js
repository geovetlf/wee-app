/*
 * GUARDA (auditoría correctiva, ronda 2): EXPO_PUBLIC_PRUEBA_AVATAR=1 abre la pantalla de PRUEBA del avatar en vivo y
 * el detalle técnico de los errores (constants/pruebaAvatar.ts). Solo vale para los APK de prueba
 * (modules/avatar-en-vivo/scripts/apk-prueba.mjs). Una build publicada —perfil de EAS production/preview, Vercel o
 * WEE_BUILD_PUBLICADA=1— que la traiga encendida FALLA aquí, antes de empaquetar nada.
 */
const PRUEBA_AVATAR = process.env.EXPO_PUBLIC_PRUEBA_AVATAR === '1';
const BUILD_PUBLICADA =
  ['production', 'preview'].includes(process.env.EAS_BUILD_PROFILE || '') ||
  !!process.env.VERCEL ||
  process.env.WEE_BUILD_PUBLICADA === '1';
if (PRUEBA_AVATAR && BUILD_PUBLICADA) {
  throw new Error('EXPO_PUBLIC_PRUEBA_AVATAR=1 en una build publicada: la pantalla de prueba del avatar no puede salir a la tienda ni a la web.');
}

module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile:
      process.env.GOOGLE_SERVICES_JSON ?? config.android.googleServicesFile,
  },
  ios: {
    ...config.ios,
    googleServicesFile:
      process.env.GOOGLE_SERVICES_PLIST ?? config.ios.googleServicesFile,
  },
});

/*
 * El plugin de «Iniciar sesión con Apple» (`expo-apple-authentication`) está declarado en app.json para las builds de
 * iOS, donde EAS instala las dependencias. En una copia de trabajo cuyo node_modules todavía no lo tiene (las de
 * revisión comparten uno), Expo no podría resolverlo y Metro no arrancaría: ahí se deja fuera. La app ya lo carga de
 * forma perezosa (`utils/appleAuth.ts`), así que sin el paquete el botón de Apple simplemente no aparece.
 */
const instalado = (paquete) => {
  try {
    require.resolve(`${paquete}/package.json`, { paths: [__dirname] });
    return true;
  } catch {
    return false;
  }
};
const nombreDelPlugin = (p) => (Array.isArray(p) ? p[0] : p);
const OPCIONALES = ['expo-apple-authentication'];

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
  plugins: (config.plugins || []).filter((p) => !OPCIONALES.includes(nombreDelPlugin(p)) || instalado(nombreDelPlugin(p))),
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

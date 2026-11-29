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

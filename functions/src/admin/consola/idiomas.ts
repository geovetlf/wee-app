/**
 * LOS LOCALES DE LA APP, PARA LOS AGREGADOS DE IDIOMA DE LA CONSOLA. Copia de `LOCALES_CONTEMPLADOS` de `i18n/idiomas.ts`
 * de la línea del PR #50 (46 locales para 38 códigos de idioma, contados el 2026-11-28). El servidor no puede importar
 * `i18n/` (está fuera de `functions/`), así que la lista vive aquí y una prueba la compara con la de la app cuando ambas
 * estén en el mismo árbol (`admin-consola.test.mjs`, K). Al integrar en `main`, se sustituye por la importación del
 * catálogo compartido si el alcance de `tsconfig` lo permite.
 *
 * El idioma es lo que la persona ELIGE (`users.language`, locale completo); nunca se deduce del país (regla 8).
 */
export const CATALOGO_DE_LOCALES: readonly string[] = Object.freeze([
  'fil-PH', 'es-PE', 'es-ES', 'es-MX', 'en-US', 'en-GB', 'it-IT', 'fr-FR', 'fr-CA', 'de-DE', 'de-CH', 'pt-BR', 'pt-PT',
  'sv-SE', 'da-DK', 'ar-EG', 'he-IL', 'fa-IR', 'id-ID', 'ms-MY', 'hr-HR', 'bs-BA', 'sr-RS', 'cnr-ME', 'pl-PL', 'ca-ES',
  'el-GR', 'nl-NL', 'vi-VN', 'hu-HU', 'fi-FI', 'mn-MN', 'nb-NO', 'is-IS', 'kl-GL', 'ga-IE', 'km-KH', 'ro-RO', 'tr-TR',
  'ja-JP', 'zh-CN', 'zh-TW', 'ko-KR', 'ru-RU', 'hi-IN', 'ar-SA',
]);

const FORMA_DE_LOCALE = /^[a-z]{2,3}(-[A-Z]{2})?$/;
/** Un locale con forma válida, o null (lo que no la tiene cuenta como «sin idioma»). */
export const localeValido = (v: unknown): string | null => (typeof v === 'string' && FORMA_DE_LOCALE.test(v) ? v : null);

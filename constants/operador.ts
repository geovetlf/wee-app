/**
 * QUIÉN OPERA WEË (decisión del dueño, 2026-11-11: D-01/D-02).
 *
 * Son DATOS de la empresa, no frases de interfaz: la frase que los rodea vive en `i18n/textos/<idioma>/help.ts`
 * (`help.legalOperator`) y estos valores entran por interpolación. El nombre de la empresa es un nombre propio y no se
 * traduce.
 *
 * Lo que falta está marcado a la vista a propósito —no se inventa—: el dueño tiene que darlo (y revisarlo un abogado)
 * antes de publicar en las tiendas. Cuando llegue, se cambia AQUÍ y en `legal/*.html` / `public/*.html`, y
 * `functions/test/apple-ugc-legal.test.mjs` deja de exigir el marcador correspondiente.
 */
export const OPERADOR = Object.freeze({
  empresa: 'Wee Technologies SAC',
  ruc: '[RUC PENDIENTE]',
  domicilio: '[DOMICILIO PENDIENTE]',
  correo: '[CORREO PENDIENTE]',
});

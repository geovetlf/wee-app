/*
 * FILTROS GRATIS DE LA CÁMARA DEL WEËL (decisión del dueño, 2026-11-29). Todo ocurre en la GPU del teléfono
 * (modules/avatar-en-vivo: FiltrosDeColor.kt, retoque en Shaders.kt): no cuesta nada ni a Weë ni a la persona, y lo
 * que se ve es lo que se graba en el MP4. Orden de construcción: color → retoque de piel → texto → efectos en la cara →
 * stickers → marcos y fondos.
 *
 * CATÁLOGO DE CLAVES, no de frases (CLAUDE.md, regla 8): este archivo se importa fuera de React, así que guarda el id
 * (viaja al módulo nativo y NO se traduce) y la clave i18n del nombre; quien pinta resuelve con `t(filtro.clave)`.
 * Los ids deben ser exactamente los de FiltrosDeColor.CATALOGO (lo vigila modules/avatar-en-vivo/__tests__/filtros-weel.test.mjs).
 * Nombres e ideas de tono: propuesta de LISTA-PARA-DISENAR.md § 1, pendientes de que el dueño los confirme.
 */

export interface FiltroDeColorWeel {
  /** Id estable del módulo nativo. */
  id: string;
  /** Clave i18n del nombre que se lee. */
  clave: string;
  /** Color de la muestra redonda del selector (solo decoración, no es texto). */
  muestra: string;
}

export const FILTRO_ORIGINAL = 'original';

export const FILTROS_DE_COLOR: readonly FiltroDeColorWeel[] = [
  { id: 'original', clave: 'weelCamera.filterOriginal', muestra: '#D4D4D4' },
  { id: 'natural', clave: 'weelCamera.filterNatural', muestra: '#E8C9A8' },
  { id: 'dorado', clave: 'weelCamera.filterGolden', muestra: '#F5B731' },
  { id: 'lima', clave: 'weelCamera.filterLima', muestra: '#C9D1D9' },
  { id: 'noche', clave: 'weelCamera.filterNight', muestra: '#3B5B8C' },
  { id: 'bn', clave: 'weelCamera.filterBlackWhite', muestra: '#6B7280' },
  { id: 'cine', clave: 'weelCamera.filterCinema', muestra: '#4E7C73' },
  { id: 'vintage', clave: 'weelCamera.filterVintage', muestra: '#B89B72' },
  { id: 'vivo', clave: 'weelCamera.filterVivid', muestra: '#EF4444' },
  { id: 'pastel', clave: 'weelCamera.filterPastel', muestra: '#F9C6D3' },
  { id: 'verano', clave: 'weelCamera.filterSummer', muestra: '#F59E0B' },
];

/** Pasos del retoque de piel (0 = apagado). El módulo recibe intensidad / 100. */
export const PASOS_DE_RETOQUE: readonly number[] = [0, 25, 50, 75, 100];

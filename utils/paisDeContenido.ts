import { localesDelAparato } from '../i18n/aparato';

/**
 * EL PAÍS DE LOS TITULARES (decisión del dueño, 2026-11-27: «si se abre en España, sobre España; si se abre en Arabia,
 * sobre Arabia»).
 *
 * Sale del AJUSTE DE REGIÓN del teléfono o del navegador (`es-ES` → ES, `ar-SA` → SA), nunca del GPS ni de la IP, y la
 * persona lo puede cambiar en «Tus secciones» (un peruano en Madrid elige Perú). Solo decide qué titulares LOCALES ve:
 * el idioma de Weë no depende de esto (CLAUDE.md, regla 8: el idioma nunca se deduce de la ubicación).
 */
export const FORMA_DE_PAIS = /^[A-Z]{2}$/;

/** La región del primer locale del aparato que la traiga, o null (sin región, se ven todos los titulares). */
export const paisDelAparato = (locales: readonly string[] = localesDelAparato()): string | null => {
  for (const l of locales) {
    const m = /^[a-z]{2,3}(?:-[A-Za-z]{4})?-([A-Z]{2})\b/.exec(l.replace(/_/g, '-'));
    if (m) return m[1];
  }
  return null;
};

/** El país que manda: el elegido por la persona; si no eligió, el de su aparato. */
export const paisEfectivo = (elegido: string | null | undefined, delAparato: string | null): string | null =>
  (elegido && FORMA_DE_PAIS.test(elegido) ? elegido : null) ?? delAparato;

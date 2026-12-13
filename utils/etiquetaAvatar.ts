/*
 * ETIQUETA «Con avatar» (decisión del dueño, 2026-11-29): por defecto NO se ve nada en los Weëls con avatar.
 * El metadato interno `conAvatar: true` siempre se guarda; la etiqueta se enciende POR PAÍS desde el servidor
 * (documento Firestore `publicSettings/etiquetaAvatar` con `{ paises: ['PE', ...] }`, ISO-3166 alfa-2).
 * Sin documento, con la lectura fallida o con la lista vacía: apagada.
 *
 * El país NUNCA se deduce del idioma de la app (regla 8 de CLAUDE.md).
 */

export interface EntradaEtiquetaAvatar {
  conAvatar: boolean | undefined | null;
  paisEspectador: string | null | undefined;
  paises: readonly string[] | null | undefined;
}

const norma = (p: unknown): string => (typeof p === 'string' ? p.trim().toLocaleUpperCase('en-US') : '');

export function mostrarEtiquetaAvatar({ conAvatar, paisEspectador, paises }: EntradaEtiquetaAvatar): boolean {
  if (conAvatar !== true) return false;
  const pais = norma(paisEspectador);
  if (!pais || !Array.isArray(paises) || paises.length === 0) return false;
  return paises.some((p) => norma(p) === pais);
}

/** Lo que llega del documento: solo se aceptan códigos de dos letras; cualquier otra forma se descarta. */
export function paisesValidos(dato: unknown): string[] {
  const lista = (dato as { paises?: unknown } | null | undefined)?.paises;
  if (!Array.isArray(lista)) return [];
  return lista.map(norma).filter((p) => /^[A-Z]{2}$/.test(p));
}

/**
 * País efectivo del espectador: el del perfil (`country`, ISO, el que ya usa la app para lugares) y, si no hay,
 * la región del locale del DISPOSITIVO (no el idioma elegido en la app).
 */
export function paisEfectivo(paisDelPerfil: string | null | undefined, localeDelDispositivo?: string): string | null {
  const delPerfil = norma(paisDelPerfil);
  if (/^[A-Z]{2}$/.test(delPerfil)) return delPerfil;
  try {
    const loc = localeDelDispositivo ?? Intl.DateTimeFormat().resolvedOptions().locale;
    const region = norma(new Intl.Locale(loc).region);
    return /^[A-Z]{2}$/.test(region) ? region : null;
  } catch {
    return null;
  }
}

/*
 * EL NÚMERO DE CUENTA, TAL COMO LO ENSEÑA LA CONSOLA (decisión del dueño, 2026-11-28).
 *
 *   · 12 dígitos, en texto. Los DOS ÚLTIMOS dicen qué entidad es:
 *       …00 = la cuenta y su billetera de Credits · …01 = Perfil Real · …02 = Perfil Weë · …03 a …99 = Páginas.
 *   · En pantalla, en grupos: `0084 3217 50·00`.
 *   · Formato antiguo de 9 dígitos (IDENTITY.md §3): se admite mientras aparezca en los datos y se escribe `008 432 175`.
 *
 * USO SOLO INTERNO: este número y su relación con las caras no salen nunca de la consola (IDENTITY.md §10). Ver qué
 * Perfil Weë (…02) es de qué cuenta es la «revelación» del dueño, con motivo y auditoría: la búsqueda normal no lo da.
 * Puro: sin React, sin red.
 */
export type FormatoDeNumero = '12' | '9';

/** Solo los dígitos: se aceptan espacios, puntos, guiones y el `·` de la pantalla. */
export const soloDigitos = (texto: string): string => texto.replace(/[\s.·\-_]/g, '');

export interface NumeroLeido {
  formato: FormatoDeNumero;
  /** La base de la cuenta: 10 dígitos (12) o los 9 antiguos. */
  base: string;
  /** El sufijo de entidad (solo en 12); `00` si se escribió la base sola. */
  entidad?: string;
}

/** Lo que alguien escribió en el buscador → número reconocible, o `null` si no lo es. 10 dígitos = base sin entidad. */
export const leerNumeroDeCuenta = (texto: string): NumeroLeido | null => {
  const d = soloDigitos(texto);
  if (!/^\d+$/.test(d)) return null;
  if (d.length === 12) return { formato: '12', base: d.slice(0, 10), entidad: d.slice(10) };
  if (d.length === 10) return { formato: '12', base: d, entidad: '00' };
  if (d.length === 9) return { formato: '9', base: d };
  return null;
};

/** `008432175000` → `0084 3217 50·00`; `008432175` → `008 432 175`. Lo que no es un número conocido se deja tal cual. */
export const formatearNumeroDeCuenta = (numero: string | undefined | null, entidad?: number | string): string => {
  if (!numero) return '';
  const d = soloDigitos(numero);
  if (d.length === 9) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  if (d.length === 12 || d.length === 10) {
    const base = d.slice(0, 10);
    const sufijo = entidad !== undefined ? String(entidad).padStart(2, '0') : d.length === 12 ? d.slice(10) : '00';
    return `${base.slice(0, 4)} ${base.slice(4, 8)} ${base.slice(8)}·${sufijo}`;
  }
  return numero;
};

/** Qué tipo de entidad es una secuencia: 0 cuenta/billetera, 1 Perfil Real, 2 Perfil Weë, 3–99 Página. */
export type TipoDeEntidad = 'cuenta' | 'real' | 'wee' | 'pagina';
export const tipoDeSecuencia = (secuencia: number): TipoDeEntidad =>
  secuencia === 0 ? 'cuenta' : secuencia === 1 ? 'real' : secuencia === 2 ? 'wee' : 'pagina';

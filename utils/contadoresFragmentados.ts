/**
 * LOS CONTADORES DE UNA PUBLICACIÓN = LO DEL POST + SUS FRAGMENTOS (ronda 2 de la auditoría correctiva, A-5).
 *
 * Lógica pura, sin Firebase, para poder probarla. El servidor ya no escribe reacciones, comentarios ni reposts en el
 * documento del post: los suma a fragmentos `posts/{id}/contadores/{0..N-1}` (functions/src/social/fragmentos.ts,
 * `totalesDeLaPublicacion` es la misma cuenta del lado del servidor). Lo que se enseña es lo que el post ya tenía —lo
 * acumulado antes del cambio, que no se migra— más la suma de sus fragmentos, sin bajar de cero.
 */
export const CAMPOS_FRAGMENTADOS = ['agreementCount', 'disagreementCount', 'fireCount', 'laughCount', 'comments', 'reposts'] as const;
export type CampoFragmentado = (typeof CAMPOS_FRAGMENTADOS)[number];
export type SumaDeFragmentos = Record<CampoFragmentado, number>;

/** La marca de una publicación cuyos contadores ya incluyen sus fragmentos (no se vuelven a sumar). */
export const MARCA_DE_SUMADOS = 'contadoresSumados' as const;

const entero = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);

/** La suma de los fragmentos, campo a campo (sin lo del post). */
export const sumarFragmentos = (fragmentos: readonly (Record<string, unknown> | undefined | null)[]): SumaDeFragmentos => {
  const out = {} as SumaDeFragmentos;
  for (const campo of CAMPOS_FRAGMENTADOS) out[campo] = fragmentos.reduce((acc, f) => acc + entero(f?.[campo]), 0);
  return out;
};

/** Un contador para enseñar: lo del post más lo de los fragmentos, nunca por debajo de cero. */
export const totalDe = (post: Record<string, unknown> | undefined | null, campo: CampoFragmentado, suma?: SumaDeFragmentos | null): number =>
  Math.max(0, entero(post?.[campo]) + (suma ? suma[campo] : 0));

/**
 * La publicación con sus contadores ya sumados y marcada, para que nadie los sume otra vez (una tarjeta que la recibe
 * así no vuelve a leer sus fragmentos). Si ya venía marcada, se devuelve tal cual.
 */
export const conFragmentos = <T extends object>(post: T, suma: SumaDeFragmentos | null): T => {
  const p = post as T & Record<string, unknown>;
  if (!suma || p[MARCA_DE_SUMADOS] === true) return post;
  const out: Record<string, unknown> = { ...p, [MARCA_DE_SUMADOS]: true };
  for (const campo of CAMPOS_FRAGMENTADOS) out[campo] = totalDe(p, campo, suma);
  return out as T;
};

export const yaSumados = (post: object | null | undefined): boolean => (post as Record<string, unknown> | null | undefined)?.[MARCA_DE_SUMADOS] === true;

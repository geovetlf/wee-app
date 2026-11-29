import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

/** Lo común de los lectores de la consola v2: conversiones que nunca lanzan con un dato raro, y días en UTC. */
export const DIA_MS = 86_400_000;

export const ms = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v instanceof Timestamp) return v.toMillis();
  const f = (v as { toMillis?: () => number } | null | undefined)?.toMillis;
  return typeof f === 'function' ? f.call(v) : null;
};
export const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
export const numONulo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const txt = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
export const reg = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

export const diaUtc = (t: number): string => new Date(t).toISOString().slice(0, 10);
export const inicioDelDiaUtc = (t: number): number => Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), new Date(t).getUTCDate());
/** Los últimos `n` días (UTC), del más antiguo a hoy. */
export const ultimosDias = (ahora: number, n: number): string[] => Array.from({ length: n }, (_, i) => diaUtc(inicioDelDiaUtc(ahora) - (n - 1 - i) * DIA_MS));

export const argumento = (mensaje: string) => new HttpsError('invalid-argument', mensaje);

/** Un recuento con `count()`; si el SDK o el emulador no lo dan, se cuenta lo que se pueda leer (con techo). */
export const contar = async (q: FirebaseFirestore.Query, techo = 5000): Promise<number> => {
  const agregada = (q as unknown as { count?: () => { get: () => Promise<{ data: () => { count: number } }> } }).count;
  if (typeof agregada === 'function') return (await agregada.call(q).get()).data().count;
  return (await q.limit(techo).get()).size;
};

/** Seudónimo estable de una cuenta para la cola: deja ver que es «la misma persona» sin decir quién. */
export const seudonimo = (cuenta: unknown): string | null =>
  typeof cuenta === 'string' && cuenta ? `per_${createHash('sha256').update(`wee-consola|${cuenta}`, 'utf8').digest('hex').slice(0, 10)}` : null;

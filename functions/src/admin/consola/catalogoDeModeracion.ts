/**
 * EL CATÁLOGO DE MODERACIÓN DE LA CONSOLA: los 14 motivos (los 10 de producción + los 4 del PR #50), su gravedad, el
 * plazo de decisión y lo que cuenta una falta. Puro: sin Firestore. Fuente: `_admin-moderacion-2026-11-28/PLAZOS-Y-IA.md`
 * §1–§2, PROPUESTA pendiente de que el dueño la ratifique (plazos, caducidades, umbral). Al integrar el Moderation Core,
 * este catálogo se le entrega al Core (`MINOR_SAFETY` crítico, que el Core aún no conoce) y no se duplica.
 *
 * Los textos visibles NO están aquí: la consola los pinta con sus claves (`admin.moderacion.motivos.<MOTIVO>`).
 */
export type Gravedad = 'critica' | 'alta' | 'media' | 'baja';
export const GRAVEDADES: readonly Gravedad[] = Object.freeze(['critica', 'alta', 'media', 'baja'] as const);
export const ORDEN_DE_GRAVEDAD: Readonly<Record<Gravedad, number>> = Object.freeze({ critica: 0, alta: 1, media: 2, baja: 3 });

export const MOTIVOS_DE_LA_CONSOLA = Object.freeze([
  'SPAM', 'HARASSMENT', 'HATE', 'SEXUAL_CONTENT', 'VIOLENCE', 'SCAM', 'IMPERSONATION', 'ILLEGAL_CONTENT', 'SELF_HARM', 'OTHER',
  'MINOR_SAFETY', 'INTELLECTUAL_PROPERTY', 'RESTRICTED_GOODS', 'FALSE_INFORMATION',
] as const);
export type MotivoDeLaConsola = (typeof MOTIVOS_DE_LA_CONSOLA)[number];
export const esMotivoDeLaConsola = (v: unknown): v is MotivoDeLaConsola => typeof v === 'string' && (MOTIVOS_DE_LA_CONSOLA as readonly string[]).includes(v);

export interface FichaDeMotivo {
  gravedad: Gravedad;
  /** ¿Una decisión confirmada por este motivo cuenta como falta? Autolesiones nunca: es una señal de ayuda. */
  cuentaFalta: boolean;
  /** La IA solo puede ver el texto y los metadatos, nunca imágenes ni vídeo (sospecha de abuso infantil). */
  iaSoloTexto: boolean;
}

export const FICHAS: Readonly<Record<MotivoDeLaConsola, FichaDeMotivo>> = Object.freeze({
  MINOR_SAFETY: { gravedad: 'critica', cuentaFalta: true, iaSoloTexto: true },
  SELF_HARM: { gravedad: 'critica', cuentaFalta: false, iaSoloTexto: false },
  VIOLENCE: { gravedad: 'critica', cuentaFalta: true, iaSoloTexto: false },
  ILLEGAL_CONTENT: { gravedad: 'critica', cuentaFalta: true, iaSoloTexto: true },
  SEXUAL_CONTENT: { gravedad: 'alta', cuentaFalta: true, iaSoloTexto: false },
  HATE: { gravedad: 'alta', cuentaFalta: true, iaSoloTexto: false },
  HARASSMENT: { gravedad: 'alta', cuentaFalta: true, iaSoloTexto: false },
  SCAM: { gravedad: 'alta', cuentaFalta: true, iaSoloTexto: false },
  INTELLECTUAL_PROPERTY: { gravedad: 'media', cuentaFalta: true, iaSoloTexto: false },
  IMPERSONATION: { gravedad: 'media', cuentaFalta: true, iaSoloTexto: false },
  RESTRICTED_GOODS: { gravedad: 'media', cuentaFalta: true, iaSoloTexto: false },
  FALSE_INFORMATION: { gravedad: 'media', cuentaFalta: true, iaSoloTexto: false },
  SPAM: { gravedad: 'baja', cuentaFalta: true, iaSoloTexto: false },
  OTHER: { gravedad: 'baja', cuentaFalta: true, iaSoloTexto: false },
});

const HORA = 3_600_000;
const DIA = 24 * HORA;

/** Plazo MÁXIMO de decisión (desde la primera denuncia) y el objetivo. Crítico: ≤ 1 h despierto, 12 h como máximo. */
export const PLAZOS: Readonly<Record<Gravedad, { maximoMs: number; objetivoMs: number }>> = Object.freeze({
  critica: { maximoMs: 12 * HORA, objetivoMs: 1 * HORA },
  alta: { maximoMs: 24 * HORA, objetivoMs: 24 * HORA },
  media: { maximoMs: 72 * HORA, objetivoMs: 72 * HORA },
  baja: { maximoMs: 7 * DIA, objetivoMs: 7 * DIA },
});

/** Las faltas caducan: medias y bajas a los 90 días, altas y críticas a los 180. */
export const CADUCIDAD_DE_FALTA_MS: Readonly<Record<Gravedad, number>> = Object.freeze({ critica: 180 * DIA, alta: 180 * DIA, media: 90 * DIA, baja: 90 * DIA });

/** Faltas confirmadas VIGENTES que suspenden la cuenta (decisión del dueño, 2026-11-28). */
export const UMBRAL_DE_SUSPENSION = 3;
/** Duración propuesta de la suspensión por 3.ª falta (30 días la primera vez). */
export const DURACION_DE_SUSPENSION_MS = 30 * DIA;

/** Los motivos de una gravedad (para consultar la cola por gravedad con `reason in`). */
export const motivosDe = (g: Gravedad): MotivoDeLaConsola[] => MOTIVOS_DE_LA_CONSOLA.filter((m) => FICHAS[m].gravedad === g);

export const fichaDe = (motivo: unknown): FichaDeMotivo => (esMotivoDeLaConsola(motivo) ? FICHAS[motivo] : FICHAS.OTHER);
export const gravedadDe = (motivo: unknown): Gravedad => fichaDe(motivo).gravedad;

/** La gravedad de un caso: la del motivo más grave entre sus denuncias. */
export const gravedadDeCaso = (motivos: readonly unknown[]): Gravedad =>
  motivos.map(gravedadDe).sort((a, b) => ORDEN_DE_GRAVEDAD[a] - ORDEN_DE_GRAVEDAD[b])[0] ?? 'baja';

/** El motivo que manda en un caso: el más grave y, a igual gravedad, el más denunciado. */
export const motivoPrincipal = (motivos: readonly string[]): string => {
  const cuenta = new Map<string, number>();
  for (const m of motivos) cuenta.set(m, (cuenta.get(m) ?? 0) + 1);
  return [...cuenta.entries()].sort(([a, na], [b, nb]) => (ORDEN_DE_GRAVEDAD[gravedadDe(a)] - ORDEN_DE_GRAVEDAD[gravedadDe(b)]) || nb - na)[0]?.[0] ?? 'OTHER';
};

export type EstadoDePlazo = 'vencido' | 'por-vencer' | 'en-plazo';
/** «Por vencer»: queda menos de una cuarta parte del plazo. */
export const estadoDePlazo = (venceEn: number, gravedad: Gravedad, ahora: number): EstadoDePlazo => {
  if (ahora >= venceEn) return 'vencido';
  return venceEn - ahora <= PLAZOS[gravedad].maximoMs / 4 ? 'por-vencer' : 'en-plazo';
};

/** Una decisión de la consola, y lo que exige cada una (nombres del Moderation Core). */
export const DECISIONES = Object.freeze(['mantener', 'ocultar', 'retirar', 'restaurar'] as const);
export type Decision = (typeof DECISIONES)[number];
export const PERMISO_DE_DECISION = Object.freeze({
  mantener: 'moderation.review',
  ocultar: 'moderation.content.hide',
  retirar: 'moderation.content.remove',
  restaurar: 'moderation.content.restore',
} as const);

/** Los motivos cerrados por los que el dueño puede revelar qué caras son de una cuenta. */
export const MOTIVOS_DE_REVELACION = Object.freeze(['caso-de-moderacion', 'peticion-legal', 'seguridad', 'soporte-a-la-persona'] as const);

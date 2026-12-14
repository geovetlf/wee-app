import { CapabilityId } from '../../creator/types';
import { ModelSpec, ProviderAdapter, ProviderOutcome, ProviderRunRequest } from '../types';
import { env, fetchJson, persistRemoteFile, pollUntil, ProviderError, readImage, toDataUri } from '../http';
import { MecanismoDeContinuidad, materialDeLaEntrada, traducirContinuidad } from '../continuidad';
import { arkBase, arkHeaders, isArkConfigured } from './ark';
import type { AvisoNormalizado, DesenlaceDelProveedor } from '../../runtime/aviso';
import type { ResolutorDeEstadoDeProveedor } from '../../runtime/reconciliacion';

/**
 * ByteDance Seedance — familia de modelos de video de Weë Studio, por la API
 * oficial de BytePlus ModelArk (plataforma internacional de ByteDance):
 *
 *   POST {ARK_BASE_URL}/contents/generations/tasks   → { id }
 *   GET  {ARK_BASE_URL}/contents/generations/tasks/{id} → { status: running | succeeded | failed, content.video_url, usage.completion_tokens, … }
 *   Cabecera: Authorization: Bearer ARK_API_KEY. Base por defecto https://ark.ap-southeast.bytepluses.com/api/v3.
 *
 * Modelos (docs.byteplus.com/en/docs/ModelArk, septiembre 2026):
 *   dreamina-seedance-2-5-260628      Seedance 2.5  — 480p/720p/1080p, 4–30 s, hasta 30 imágenes y 10 videos/audios de referencia, mp4/mov
 *   dreamina-seedance-2-0-260128      Seedance 2.0  — 480p/720p/1080p/4K, 4–15 s, hasta 9 imágenes, 3 videos y 3 audios de referencia
 *   dreamina-seedance-2-0-fast-260128 Seedance 2.0 fast — 480p/720p, 4–15 s
 *   dreamina-seedance-2-0-mini-260615 Seedance 2.0 mini — 480p/720p, 4–15 s
 *
 * Capacidades: texto → video, imagen → video (primer y último cuadro, ratio "adaptive"),
 * referencia omni → video (imágenes, videos y audios de referencia), audio generado.
 * La URL del video vale 24 h: se descarga y se guarda en Weë Storage.
 * Precio: tokens ≈ (segundos de video de entrada + salida) × ancho × alto × 24 / 1024,
 * a la tarifa por millón de tokens de cada modelo; el coste real sale de usage.completion_tokens.
 */
export const SEEDANCE_MODEL_IDS = {
  SEEDANCE_2_5: env('SEEDANCE_2_5_MODEL') || 'dreamina-seedance-2-5-260628',
  SEEDANCE_2_0: env('SEEDANCE_2_0_MODEL') || 'dreamina-seedance-2-0-260128',
  SEEDANCE_2_0_FAST: env('SEEDANCE_2_0_FAST_MODEL') || 'dreamina-seedance-2-0-fast-260128',
  SEEDANCE_2_0_MINI: env('SEEDANCE_2_0_MINI_MODEL') || 'dreamina-seedance-2-0-mini-260615',
} as const;

export type SeedanceKey = keyof typeof SEEDANCE_MODEL_IDS;
export type SeedanceResolution = '480p' | '720p' | '1080p' | '4k';

export interface SeedanceSpec {
  key: SeedanceKey;
  resolutions: SeedanceResolution[];
  minDurationSec: number;
  maxDurationSec: number;
  maxReferenceImages: number;
  maxReferenceClips: number;
  /** R22 · segundos de vídeo de entrada como máximo (oficial): con vídeos de referencia se cotiza este techo. */
  maxReferenceTotalSec: number;
  /** USD por millón de tokens (precio de lista oficial): sin video de entrada / con video de entrada. */
  rates: Partial<Record<SeedanceResolution, { text: number; video: number }>>;
}

export const SEEDANCE_SPECS: Record<string, SeedanceSpec> = {
  [SEEDANCE_MODEL_IDS.SEEDANCE_2_5]: {
    key: 'SEEDANCE_2_5',
    resolutions: ['480p', '720p', '1080p'],
    minDurationSec: 4,
    maxDurationSec: 30,
    maxReferenceImages: 30,
    maxReferenceClips: 10,
    maxReferenceTotalSec: 30,
    rates: { '480p': { text: 10.7, video: 6.4 }, '720p': { text: 10.7, video: 6.4 }, '1080p': { text: 11.7, video: 7.0 } },
  },
  [SEEDANCE_MODEL_IDS.SEEDANCE_2_0]: {
    key: 'SEEDANCE_2_0',
    resolutions: ['480p', '720p', '1080p', '4k'],
    minDurationSec: 4,
    maxDurationSec: 15,
    maxReferenceImages: 9,
    maxReferenceClips: 3,
    maxReferenceTotalSec: 15,
    rates: { '480p': { text: 7.0, video: 4.3 }, '720p': { text: 7.0, video: 4.3 }, '1080p': { text: 7.7, video: 4.7 }, '4k': { text: 4.0, video: 2.4 } },
  },
  [SEEDANCE_MODEL_IDS.SEEDANCE_2_0_FAST]: {
    key: 'SEEDANCE_2_0_FAST',
    resolutions: ['480p', '720p'],
    minDurationSec: 4,
    maxDurationSec: 15,
    maxReferenceImages: 9,
    maxReferenceClips: 3,
    maxReferenceTotalSec: 15,
    rates: { '480p': { text: 5.6, video: 3.3 }, '720p': { text: 5.6, video: 3.3 } },
  },
  [SEEDANCE_MODEL_IDS.SEEDANCE_2_0_MINI]: {
    key: 'SEEDANCE_2_0_MINI',
    resolutions: ['480p', '720p'],
    minDurationSec: 4,
    maxDurationSec: 15,
    maxReferenceImages: 9,
    maxReferenceClips: 3,
    maxReferenceTotalSec: 15,
    rates: { '480p': { text: 3.5, video: 2.1 }, '720p': { text: 3.5, video: 2.1 } },
  },
};

const VIDEO_CAPS: CapabilityId[] = ['video.generate', 'video.image_to_video', 'video.reference'];

/**
 * DÓNDE NO SE PUEDE USAR SEEDANCE (Fase 1 — cierre pre-lanzamiento, 2026-10-07). Es DATO del registro, no lógica: lo
 * aplica la regla común (`engine/elegibilidad.ts`) en el router vivo, en el gateway del Core y en el puente del
 * registro, con la jurisdicción que el SERVIDOR lee del Perfil Real (`engine/jurisdiccion.ts`).
 *   · EE. UU., India y China continental: BytePlus Model Services no ofrece el servicio ahí → bloqueado.
 *   · País desconocido (sin país del catálogo en el Perfil Real): la regla común falla cerrado (JURISDICTION_UNKNOWN).
 *   · El resto: el territorio NO lo excluye y sigue la evaluación normal (configuración y activación).
 * NO es una aprobación contractual de ningún territorio: el estado contractual de Weë como «Platform Customer» sigue
 * sin verificar (`estadoTerritorial` lo dice como CONTRACTUAL_STATUS_UNKNOWN). Hong Kong, Macao y Taiwán tienen su
 * propio código ISO y no caen en «CN».
 */
export const TERRITORIO_DE_SEEDANCE = Object.freeze({
  bloqueadas: Object.freeze(['US', 'IN', 'CN']),
  aprobadas: Object.freeze([]),
  resto: 'APPROVED' as const,
  fuente: 'Documentación pública de BytePlus Model Services (ModelArk) revisada para la Fase 1 (scratchpad/byteplus-empresa): '
    + 'servicio no disponible en EE. UU. ni a usuarios finales de allí; India y China continental nunca en la lista de regiones. '
    + 'Restricción territorial explícita → bloqueo; el resto, según la política de Weë (decisión del dueño, 2026-10-06).',
});

/** ModelSpec.cost.usd = precio de lista por segundo a 720p 16:9 (solo para ordenar candidatos). */
export const seedanceModels: ModelSpec[] = [
  { id: SEEDANCE_MODEL_IDS.SEEDANCE_2_5, provider: 'seedance', capabilities: VIDEO_CAPS, territorio: TERRITORIO_DE_SEEDANCE, quality: 5, speed: 2, cost: { unit: 'second', usd: 0.231 }, maxDurationSec: 30, tags: ['seedance 2.5', 'hasta 30 s', 'audio'], verified: false, note: 'Seedance 2.5: máxima calidad, hasta 30 s, 1080p.' },
  { id: SEEDANCE_MODEL_IDS.SEEDANCE_2_0, provider: 'seedance', capabilities: VIDEO_CAPS, territorio: TERRITORIO_DE_SEEDANCE, quality: 4, speed: 3, cost: { unit: 'second', usd: 0.15 }, maxDurationSec: 15, tags: ['seedance 2.0', '4k', 'audio'], verified: false, note: 'Seedance 2.0: hasta 15 s, 480p a 4K.' },
  { id: SEEDANCE_MODEL_IDS.SEEDANCE_2_0_FAST, provider: 'seedance', capabilities: VIDEO_CAPS, territorio: TERRITORIO_DE_SEEDANCE, quality: 3, speed: 4, cost: { unit: 'second', usd: 0.12 }, maxDurationSec: 15, tags: ['seedance 2.0 fast', 'rápido'], verified: false },
  { id: SEEDANCE_MODEL_IDS.SEEDANCE_2_0_MINI, provider: 'seedance', capabilities: VIDEO_CAPS, territorio: TERRITORIO_DE_SEEDANCE, quality: 2, speed: 4, cost: { unit: 'second', usd: 0.08 }, maxDurationSec: 15, tags: ['seedance 2.0 mini', 'económico'], verified: false },
];

export const specOf = (modelId: string): SeedanceSpec => SEEDANCE_SPECS[modelId] || SEEDANCE_SPECS[SEEDANCE_MODEL_IDS.SEEDANCE_2_0];

const RATIOS = new Set(['21:9', '16:9', '4:3', '1:1', '3:4', '9:16', 'adaptive']);

/**
 * Píxeles por resolución y ratio. Estos valores reproducen exactamente los
 * ejemplos de precio publicados por BytePlus para la serie Seedance 2.x
 * (docs.byteplus.com/en/docs/ModelArk/1544106): 720p 16:9 de 5 s en Seedance 2.5
 * = 108 000 tokens = USD 1.156, y en Seedance 2.0 = USD 0.756.
 */
const PIXELS: Record<SeedanceResolution, Record<string, [number, number]>> = {
  '480p': { '16:9': [854, 480], '4:3': [640, 480], '1:1': [480, 480], '21:9': [1120, 480] },
  '720p': { '16:9': [1280, 720], '4:3': [960, 720], '1:1': [720, 720], '21:9': [1680, 720] },
  '1080p': { '16:9': [1920, 1080], '4:3': [1440, 1080], '1:1': [1080, 1080], '21:9': [2520, 1080] },
  '4k': { '16:9': [3840, 2160], '4:3': [2880, 2160], '1:1': [2160, 2160], '21:9': [5040, 2160] },
};
const FPS = 24;

const canonicalRatio = (ratio: string): string => (ratio === '9:16' ? '16:9' : ratio === '3:4' ? '4:3' : ratio);

/**
 * LO QUE COSTARÁ «adaptive»: EL TECHO DE LA TABLA OFICIAL.
 *
 * Con `adaptive` la proporción la decide ModelArk a partir de la foto (en
 * imagen a video, Seedance 2.5 solo admite eso y conserva la proporción del
 * primer cuadro). Weë no sabe de antemano qué píxeles saldrán, así que no se
 * inventa un coste: se cotiza la proporción más cara de la tabla para esa
 * resolución, la misma regla que el R22 aplica a los vídeos de referencia. Antes
 * se cotizaba la proporción que declaraba quien llamaba, y se enviaba otra.
 */
const pixelesDeAdaptive = (resolution: SeedanceResolution): [number, number] =>
  Object.values(PIXELS[resolution]).reduce((max, p) => (p[0] * p[1] > max[0] * max[1] ? p : max));

/**
 * LA SERIE 2.0 A 480p 16:9 SALE A 864×496, NO A 854×480 (revisión de precios 2×, 2026-12-14).
 *
 * Los ejemplos oficiales de BytePlus (docs.byteplus.com/en/docs/ModelArk/1544106, «Last updated: December 9, 2026»)
 * para la serie Seedance 2.0 a 480p 16:9 y 5 s —2.0 USD 0.35, 2.0 fast 0.28, 2.0 mini 0.18— solo cuadran con 864×496
 * (10 044 tokens por segundo); con 854×480 la tabla quedaba un 4,5 % por debajo. Es además lo que se midió en la
 * primera generación real (2026-09-08: 864×496 entregados, coste 5,6 % por encima de lo estimado). Seedance 2.5 sí
 * cuadra con 854×480 (USD 0.514), así que la corrección es solo de la serie 2.0. Las demás proporciones a 480p de la
 * serie 2.0 no tienen ejemplo oficial y siguen como estaban (pendiente de medir: PRECIOS-2X.md, P-7).
 */
const PIXELS_480P_16_9_SERIE_2_0: [number, number] = [864, 496];
const esSerie20 = (modelId?: string): boolean => !!modelId && specOf(modelId).key.startsWith('SEEDANCE_2_0') && !!SEEDANCE_SPECS[modelId];

/** Tokens estimados = (entrada + salida en segundos) × ancho × alto × fps / 1024. */
export function seedanceTokens(resolution: SeedanceResolution, ratio: string, outputSec: number, inputVideoSec = 0, modelId?: string): number {
  const serie20a480 = resolution === '480p' && ratio !== 'adaptive' && canonicalRatio(ratio) === '16:9' && esSerie20(modelId);
  const [w, h] = serie20a480 ? PIXELS_480P_16_9_SERIE_2_0 : ratio === 'adaptive' ? pixelesDeAdaptive(resolution) : PIXELS[resolution][canonicalRatio(ratio)] || PIXELS[resolution]['16:9'];
  return Math.round(((inputVideoSec + outputSec) * w * h * FPS) / 1024);
}

/** USD de lista por millón de tokens para un modelo, resolución y tipo de entrada. */
export function seedanceRate(modelId: string, resolution: SeedanceResolution, withVideoInput: boolean): number {
  const spec = specOf(modelId);
  const rate = spec.rates[resolution] || spec.rates['720p'] || { text: 7, video: 4.3 };
  return withVideoInput ? rate.video : rate.text;
}

export const seedanceUsd = (tokens: number, ratePerMillion: number): number => (tokens * ratePerMillion) / 1_000_000;

/** R22 · el techo de vídeo de entrada de un modelo: lo que se cotiza si lleva vídeos de referencia. */
export const techoDeVideoDeEntrada = (modelId: string): number => specOf(modelId).maxReferenceTotalSec;

/**
 * Coste oficial estimado en USD de una generación, con la fórmula y las tarifas
 * publicadas por BytePlus. Es lo que usa el Credit Engine para fijar el precio
 * antes de generar; el coste real que se registra sale de usage.completion_tokens.
 */
export function seedanceCostUsd(input: { modelId: string; resolution: SeedanceResolution; durationSec: number; ratio?: string; inputVideoSec?: number }): { usd: number; tokens: number; ratePerMillion: number } {
  const outputSec = input.durationSec === -1 ? specOf(input.modelId).maxDurationSec : Math.max(1, input.durationSec);
  const inputVideoSec = Math.max(0, Number(input.inputVideoSec ?? 0));
  const tokens = seedanceTokens(input.resolution, input.ratio || '16:9', outputSec, inputVideoSec, input.modelId);
  const ratePerMillion = seedanceRate(input.modelId, input.resolution, inputVideoSec > 0);
  return { usd: seedanceUsd(tokens, ratePerMillion), tokens, ratePerMillion };
}

/** Resolución permitida para el modelo según la calidad pedida o la explícita. */
export function resolveResolution(modelId: string, wanted: unknown, quality?: string): SeedanceResolution {
  const spec = specOf(modelId);
  const explicit = String(wanted ?? '').toLowerCase() as SeedanceResolution;
  if (spec.resolutions.includes(explicit)) return explicit;
  const byQuality: SeedanceResolution = quality === 'max' ? '1080p' : quality === 'standard' ? '480p' : '720p';
  return spec.resolutions.includes(byQuality) ? byQuality : spec.resolutions[spec.resolutions.length - 1];
}

export function clampDuration(modelId: string, wanted: unknown): number {
  const spec = specOf(modelId);
  const n = Math.round(Number(wanted));
  if (!Number.isFinite(n)) return 5;
  if (n === -1) return -1;
  return Math.min(spec.maxDurationSec, Math.max(spec.minDurationSec, n));
}

const asList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && !!v) : []);

/* ── Lo que viaja en el texto no puede ser un parámetro ─────────────────────── */

/**
 * LOS PARÁMETROS QUE MODELARK SABE LEER DENTRO DEL TEXTO.
 *
 * Su documentación (API de vídeo y tutorial, 2026-09-28) admite dos vías para
 * resolution, ratio, duration, frames, seed, camera_fixed y watermark: los campos
 * del cuerpo, con validación estricta, o el «método heredado», `--[parámetro]
 * valor` escrito tras el prompt, con validación laxa. No documenta cuál gana si
 * se contradicen. Weë no se apoya en esa precedencia: los parámetros salen SOLO
 * de los campos, y el texto de la persona no puede expresarlos.
 *
 * La lista lleva los nombres largos, las abreviaturas documentadas y las
 * variantes razonables. Un nombre que no esté aquí lo cubre la regla genérica de
 * abajo.
 */
export const PARAMETROS_EN_LINEA_DE_SEEDANCE: readonly string[] = [
  'rs', 'resolution', 'rt', 'ratio', 'aspectratio', 'aspect_ratio', 'ar',
  'dur', 'duration', 'frames', 'frame', 'fs', 'fps', 'framepersecond', 'framespersecond',
  'wm', 'watermark', 'seed', 'cf', 'camerafixed', 'camera_fixed',
  'generate_audio', 'generateaudio', 'audio', 'model', 'draft', 'service_tier', 'servicetier', 'priority',
];

/* Guiones que una lectura laxa podría tomar por `-`: el ASCII, los tipográficos, el signo menos y los anchos. */
const GUION = '[\\-\\u2010-\\u2015\\u2212\\uFE58\\uFE63\\uFF0D]';
/* Invisibles que no deben poder separar el guion del nombre (de anchura cero, marcas de dirección, BOM). */
const INVISIBLE = '[\\u00AD\\u180E\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\uFEFF]';
const NOMBRES = [...PARAMETROS_EN_LINEA_DE_SEEDANCE].sort((a, b) => b.length - a.length).join('|');
const FIN_DE_PALABRA = '(?![\\p{L}\\p{N}_])';
/*
 * Regla 1, la lista, con UN guion o más: solo al empezar una palabra. Así «-rs 4k»
 * se neutraliza y un compuesto legítimo como «alta-resolución» no se toca.
 */
const RESERVADO = new RegExp(`(?<![\\p{L}\\p{N}_])((?:${GUION}${INVISIBLE}*)+)(${NOMBRES})${FIN_DE_PALABRA}`, 'giu');
/* Regla 1b, la lista, con DOS guiones o más: en cualquier sitio y aunque haya espacios hasta el nombre. */
const RESERVADO_SEPARADO = new RegExp(`((?:${GUION}${INVISIBLE}*){2,}\\s*)(${NOMBRES})${FIN_DE_PALABRA}`, 'giu');
/* Regla 2, la gramática: dos o más guiones pegados a una letra son la forma `--[parámetro]`, sea cual sea el nombre. */
const GRAMATICA = new RegExp(`((?:${GUION}${INVISIBLE}*){2,})(?=\\p{L})`, 'gu');
const LETRA_O_CIFRA = /[\p{L}\p{N}_]/u;

/**
 * Quita el guion y deja la palabra. Si los guiones venían pegados a otra palabra
 * («cielo--rs»), se deja un espacio para no fundirlas en una sola.
 */
const quitarGuiones = (texto: string, patron: RegExp): { texto: string; veces: number } => {
  let veces = 0;
  const limpio = texto.replace(patron, (...args: unknown[]) => {
    veces++;
    const offset = args[args.length - 2] as number;
    const entero = args[args.length - 1] as string;
    const nombre = typeof args[2] === 'string' ? (args[2] as string) : '';
    const pegado = offset > 0 && LETRA_O_CIFRA.test(entero[offset - 1]);
    return `${pegado ? ' ' : ''}${nombre}`;
  });
  return { texto: limpio, veces };
};

const pasada = (texto: string): { texto: string; veces: number } => {
  const a = quitarGuiones(texto, RESERVADO_SEPARADO);
  const b = quitarGuiones(a.texto, RESERVADO);
  const c = quitarGuiones(b.texto, GRAMATICA);
  return { texto: c.texto, veces: a.veces + b.veces + c.veces };
};

/** ¿Queda algo que una lectura laxa —sin invisibles, con anchos y compatibles normalizados— pudiera tomar por un parámetro? */
const quedaSintaxis = (texto: string): boolean => {
  const plano = texto.normalize('NFKC').replace(new RegExp(INVISIBLE, 'gu'), '');
  RESERVADO.lastIndex = 0; RESERVADO_SEPARADO.lastIndex = 0; GRAMATICA.lastIndex = 0;
  const hay = RESERVADO.test(plano) || RESERVADO_SEPARADO.test(plano) || GRAMATICA.test(plano);
  RESERVADO.lastIndex = 0; RESERVADO_SEPARADO.lastIndex = 0; GRAMATICA.lastIndex = 0;
  return hay;
};

/**
 * EL TEXTO DE LA PERSONA, SIN SINTAXIS DE PARÁMETROS. Determinista y pura.
 *
 * Quita los guiones de `--rs 4k`, `--dur 30`, `—wm false`… y deja la palabra:
 * «Un perro corriendo --dur 30» viaja como «Un perro corriendo dur 30», que ya no
 * es un comando para nadie. Un guion normal no se toca: «escena normal con --
 * palabra» (guiones sueltos) y «bien-hecho» llegan igual.
 *
 * Y si alguien lo disfraza —letras de ancho completo, invisibles entre el guion
 * y el nombre—, se cierra en falso: el texto se normaliza (NFKC, sin invisibles)
 * y se vuelve a limpiar. Esa forma solo la recibe quien intentó colarlo.
 */
export function neutralizarParametrosEnLinea(texto: string): { texto: string; neutralizados: number } {
  const primera = pasada(texto);
  if (!quedaSintaxis(primera.texto)) return { texto: primera.texto, neutralizados: primera.veces };
  const normalizado = primera.texto.normalize('NFKC').replace(new RegExp(INVISIBLE, 'gu'), '');
  const segunda = pasada(normalizado);
  return { texto: segunda.texto, neutralizados: primera.veces + segunda.veces };
}

/* ── La petición efectiva: una sola verdad para el precio y para el cuerpo ──── */

/**
 * LO QUE SE ENVIARÁ A MODELARK, DECIDIDO UNA VEZ.
 *
 * Antes, el precio (`priceVideo`) y el cuerpo (`buildSeedanceBody`) llamaban por
 * separado a las mismas reglas con datos distintos —el precio, con la proporción
 * declarada; el cuerpo, con `adaptive` en imagen a vídeo— y podían no coincidir.
 * Ahora los dos leen ESTO: lo que cuesta es exactamente lo que viaja.
 *
 * Pura: no lee imágenes ni red. Sale solo de la capacidad, el modelo y el input
 * normalizado; nunca del texto de la persona.
 */
export interface PeticionEfectivaDeSeedance {
  readonly capability: CapabilityId;
  readonly modelId: string;
  readonly resolution: SeedanceResolution;
  readonly ratio: string;
  /** La duración que viaja: -1 = la elige el modelo. */
  readonly duration: number;
  /** Los segundos que se cotizan: con -1, el techo del modelo. */
  readonly outputSec: number;
  readonly inputVideoSec: number;
  readonly withVideoInput: boolean;
  readonly generateAudio: boolean;
  readonly watermark: false;
  readonly estimatedTokens: number;
  readonly ratePerMillion: number;
  readonly usd: number;
}

export function peticionEfectivaDeSeedance(
  capability: CapabilityId,
  modelId: string,
  input: Record<string, unknown>,
  prefs: { quality?: unknown; durationSec?: unknown } = {},
): PeticionEfectivaDeSeedance {
  const spec = specOf(modelId);
  const quality = typeof prefs.quality === 'string' && prefs.quality !== 'auto' ? prefs.quality : String(input.quality ?? '');
  const resolution = resolveResolution(modelId, input.resolution, quality);
  const duration = clampDuration(modelId, prefs.durationSec ?? input.durationSec ?? 5);
  let ratio = String(input.aspectRatio ?? input.ratio ?? '16:9');
  if (!RATIOS.has(ratio)) ratio = '16:9';
  /* Primer/último cuadro: "adaptive" (obligatorio en 2.5, recomendado en 2.0). Se cotiza su techo. */
  if (capability === 'video.image_to_video') ratio = 'adaptive';
  /*
   * Editar un vídeo (omni_reference_task_type "edit"): la documentación oficial de ModelArk exige `ratio: adaptive` y
   * `duration: -1` —la proporción y la duración son las del vídeo original—. Antes la duración ya salía -1 pero la
   * proporción viajaba como 16:9 y la tarea se habría rechazado. Se cotiza su techo, como en imagen a vídeo (WITE, 2026-11-26).
   */
  if (capability === 'video.reference' && input.taskType === 'edit') ratio = 'adaptive';
  const videos = capability === 'video.reference' ? asList(input.referenceVideos).slice(0, spec.maxReferenceClips) : [];
  const withVideoInput = videos.length > 0;
  /* R22 · con vídeos de referencia se cotiza el techo de entrada del modelo, no lo que declare quien llama. */
  const inputVideoSec = withVideoInput ? spec.maxReferenceTotalSec : 0;
  const outputSec = duration === -1 ? spec.maxDurationSec : duration;
  const estimatedTokens = seedanceTokens(resolution, ratio, outputSec, inputVideoSec, modelId);
  const ratePerMillion = seedanceRate(modelId, resolution, withVideoInput);
  return {
    capability,
    modelId,
    resolution,
    ratio,
    duration,
    outputSec,
    inputVideoSec,
    withVideoInput,
    generateAudio: input.generateAudio === undefined ? true : Boolean(input.generateAudio),
    watermark: false,
    estimatedTokens,
    ratePerMillion,
    usd: seedanceUsd(estimatedTokens, ratePerMillion),
  };
}

/** Las fotos de la persona viven en Storage privado: viajan en línea (data URI), nunca como URL. */
/* Un activo autorizado de la biblioteca de ModelArk (`asset://<id>`) viaja tal cual: lo resuelve BytePlus. */
const imageContent = async (url: string, role: string) => ({ type: 'image_url', image_url: { url: url.startsWith('data:') || url.startsWith('asset://') ? url : toDataUri(await readImage(url, 'seedance')) }, role });

/** Errores del proveedor que no se reintentan con otro modelo (entrada rechazada). */
const isInputRejection = (message: string): boolean => /sensitive|moderat|face|portrait|InvalidParameter|InputImage|InputVideo|TaskType/i.test(message);

export interface SeedanceRequestBody {
  model: string;
  content: any[];
  resolution: SeedanceResolution;
  ratio: string;
  duration: number;
  generate_audio: boolean;
  watermark: boolean;
  seed?: number;
  camera_fixed?: boolean;
  omni_reference_task_type?: 'auto' | 'reference' | 'edit' | 'extend';
  callback_url?: string;
  /** Cuánto puede estar la tarea en cola o ejecutándose antes de que ModelArk la dé por `expired`. En segundos. */
  execution_expires_after?: number;
}

/**
 * LO QUE ESTE ADAPTADOR SABE HACER DE VERDAD CON LA CONTINUIDAD.
 *
 * Y depende de la capacidad, no solo del modelo: los huecos de referencia
 * —`reference_image`, `reference_video`— existen únicamente en `video.reference`.
 * Un texto a video no tiene dónde meter nada, y un primer cuadro es un punto de
 * partida, no una referencia que se conserve.
 *
 * Controles dedicados: ninguno. Hay condicionamiento por referencia, que ayuda
 * sin prometer, y eso es todo lo que se puede declarar sin mentir.
 */
const mecanismoDeContinuidad = (capability: CapabilityId, modelId: string): MecanismoDeContinuidad => {
  const spec = specOf(modelId);
  const conReferencias = capability === 'video.reference';
  return {
    referenciasDeImagen: conReferencias ? spec.maxReferenceImages : 0,
    referenciasDeVideo: conReferencias ? spec.maxReferenceClips : 0,
    controlesDedicados: [],
    admiteFuerza: false,
  };
};

/**
 * OLA 3b · LAS ETIQUETAS DE WEË, EN EL IDIOMA DEL PROVEEDOR.
 *
 * Weë etiqueta cada referencia por tipo y por orden —`@imagen1`, `@video1`, `@audio1`
 * (`core/model-capability.ts`, `etiquetasDeReferencias`)— y esa etiqueta puede estar en el texto de la persona.
 * Cómo las llama ModelArk es asunto de este adaptador: aquí se traducen. NO VERIFICADO contra la documentación
 * oficial; una sola constante para corregirla tras el primer canary.
 */
export const ETIQUETA_DE_PROVEEDOR: Readonly<Record<'imagen' | 'video' | 'audio', string>> = Object.freeze({ imagen: 'Image', video: 'Video', audio: 'Audio' });

export const traducirEtiquetasDeReferencia = (texto: string): string =>
  texto.replace(/@(imagen|video|audio)(\d{1,2})\b/gi, (_m, tipo: string, n: string) => `@${ETIQUETA_DE_PROVEEDOR[tipo.toLowerCase() as 'imagen' | 'video' | 'audio']}${n}`);

/** Traduce el input abstracto de Weë al cuerpo oficial de ModelArk (función pura salvo la lectura de imágenes). */
export async function buildSeedanceBody(request: ProviderRunRequest): Promise<{ body: SeedanceRequestBody; estimatedTokens: number; rate: number; withVideoInput: boolean; efectiva: PeticionEfectivaDeSeedance; neutralizados: number }> {
  const { capability, input, model, prefs } = request;
  /*
   * El texto se limpia ANTES de recortarlo: quitar guiones no puede crear
   * sintaxis nueva, y recortar después no puede partir un comando a medias.
   */
  const limpio = neutralizarParametrosEnLinea(String(input.prompt ?? input.purpose ?? ''));
  const prompt = (capability === 'video.reference' ? traducirEtiquetasDeReferencia(limpio.texto) : limpio.texto).slice(0, 3000);
  if (!prompt.trim()) throw new ProviderError('seedance: falta la descripción del video', 'seedance', undefined, false);
  const spec = specOf(model.id);
  /* Resolución, proporción, duración, audio y marca de agua: SOLO de aquí, la misma verdad que cotizó el precio. */
  const efectiva = peticionEfectivaDeSeedance(capability, model.id, input, prefs);
  const content: any[] = [{ type: 'text', text: prompt }];
  let taskType: SeedanceRequestBody['omni_reference_task_type'] | undefined;

  if (capability === 'video.image_to_video') {
    const first = String(input.imageUrl ?? '');
    if (!first) throw new ProviderError('seedance: este modelo necesita una imagen de partida', 'seedance', undefined, false);
    content.push(await imageContent(first, 'first_frame'));
    const last = String(input.lastFrameUrl ?? '');
    if (last) content.push(await imageContent(last, 'last_frame'));
  } else if (capability === 'video.reference') {
    const images = asList(input.referenceImages).slice(0, spec.maxReferenceImages);
    const videos = asList(input.referenceVideos).slice(0, spec.maxReferenceClips);
    const audios = asList(input.referenceAudios).slice(0, Math.max(0, spec.maxReferenceClips - videos.length));
    if (!images.length && !videos.length && !audios.length) throw new ProviderError('seedance: faltan las referencias del video', 'seedance', undefined, false);
    for (const url of images) content.push(await imageContent(url, 'reference_image'));
    for (const url of videos) content.push({ type: 'video_url', video_url: { url }, role: 'reference_video' });
    for (const url of audios) content.push({ type: 'audio_url', audio_url: { url }, role: 'reference_audio' });
    taskType = (input.taskType as SeedanceRequestBody['omni_reference_task_type']) || 'reference';
  }

  const body: SeedanceRequestBody = {
    model: efectiva.modelId,
    content,
    resolution: efectiva.resolution,
    ratio: efectiva.ratio,
    duration: efectiva.duration,
    generate_audio: efectiva.generateAudio,
    watermark: efectiva.watermark,
  };
  if (Number.isFinite(Number(input.seed))) body.seed = Number(input.seed);
  if (input.cameraFixed === true) body.camera_fixed = true;
  if (taskType) body.omni_reference_task_type = taskType;
  /*
   * EL PLAZO DE LA TAREA, solo cuando se acepta y se suelta. Lo decide quien pide
   * —`plazos.ts`, por la puerta— y aquí solo se traduce a su nombre. Sin él, ModelArk
   * aplica el suyo, mucho más largo, y una tarea colgada retenía la reserva días.
   * El sondeo de siempre no lo manda: espera dentro de la llamada y su plazo es otro.
   */
  const vidaEnElProveedor = Number(input.vidaEnElProveedorSec);
  if (request.acceptAsync === true && Number.isInteger(vidaEnElProveedor) && vidaEnElProveedor > 0) body.execution_expires_after = vidaEnElProveedor;
  const callback = env('SEEDANCE_CALLBACK_URL');
  if (callback) body.callback_url = env('SEEDANCE_CALLBACK_TOKEN') ? `${callback}${callback.includes('?') ? '&' : '?'}token=${encodeURIComponent(env('SEEDANCE_CALLBACK_TOKEN') as string)}` : callback;

  return {
    body,
    estimatedTokens: efectiva.estimatedTokens,
    rate: efectiva.ratePerMillion,
    withVideoInput: efectiva.withVideoInput,
    efectiva,
    neutralizados: limpio.neutralizados,
  };
}

export const seedanceAdapter: ProviderAdapter = {
  continuidad: (capability, modelId) => mecanismoDeContinuidad(capability, modelId),
  id: 'seedance',
  name: 'ByteDance Seedance (BytePlus ModelArk)',
  modalities: ['video'],
  models: seedanceModels,
  isConfigured: isArkConfigured,
  supports: (capability) => VIDEO_CAPS.includes(capability),
  async run(request: ProviderRunRequest): Promise<ProviderOutcome> {
    const { model, ctx } = request;
    const start = Date.now();
    /* Qué se pidió conservar y hasta dónde llega esto. No cambia el cuerpo: lo declara. */
    const continuidad = traducirContinuidad(
      request.hints?.continuity,
      mecanismoDeContinuidad(request.capability, model.id),
      materialDeLaEntrada(request.input)
    );
    const fichaDeContinuidad = continuidad
      ? {
          continuityUncovered: continuidad.noCubiertos.length,
          continuityReferences: continuidad.referenciasUsadas,
          continuityDropped: continuidad.referenciasDescartadas,
        }
      : {};
    const headers = arkHeaders('seedance');
    const { body, estimatedTokens, rate, withVideoInput, neutralizados } = await buildSeedanceBody(request);
    /* Cuántos parámetros escritos en el texto se neutralizaron: queda en el libro, sin el texto. */
    const fichaDeTexto = neutralizados > 0 ? { inlineParamsNeutralized: neutralizados } : {};

    let task: any;
    try {
      task = await fetchJson<any>(`${arkBase()}/contents/generations/tasks`, { provider: 'seedance', headers, body, timeoutMs: 60_000 });
    } catch (error) {
      // Entrada rechazada (moderación, rostros reales, parámetros): no se reintenta
      if (error instanceof ProviderError && error.status && error.status < 500 && error.status !== 429) throw new ProviderError(error.message, 'seedance', error.status, false);
      throw error;
    }
    const taskId = String(task.id ?? '');
    if (!taskId) throw new ProviderError(`seedance: ${task.error?.message ?? 'no devolvió id de tarea'}`, 'seedance');
    if (request.onStatus) await request.onStatus('PROCESSING', { providerTaskId: taskId, estimatedTokens, estimatedUsd: seedanceUsd(estimatedTokens, rate), resolution: body.resolution });

    /*
     * AQUÍ SE SEPARAN LOS DOS CAMINOS, Y LA LLAMADA AL PROVEEDOR ES LA MISMA.
     *
     * El POST de arriba es todo lo que hay que hacer para que ModelArk empiece:
     * contesta en segundos con el id de la tarea y sigue por su cuenta. Lo que
     * viene después —sondear cada diez segundos hasta media hora— no es hablar
     * con el proveedor: es un proceso de Weë esperando sentado.
     *
     * Quien sabe esperar sin ocupar a nadie lo dice con `acceptAsync`, y
     * entonces esto termina aquí: la tarea queda viva del otro lado, con su
     * nombre apuntado, y el desenlace llegará por el aviso del proveedor o
     * porque alguien le pregunte. El camino de siempre —Weë Studio, los pasos
     * de Weë Creator— no lo pide y sigue sondeando exactamente igual que antes.
     */
    if (request.acceptAsync) {
      return {
        accepted: { operationId: taskId },
        costUSD: seedanceUsd(estimatedTokens, rate),
        latencyMs: Date.now() - start,
        model: model.id,
        meta: {
          providerTaskId: taskId,
          resolution: body.resolution,
          ratio: body.ratio,
          estimatedTokens,
          estimatedUsd: seedanceUsd(estimatedTokens, rate),
          withVideoInput,
          generateAudio: body.generate_audio,
          ...fichaDeTexto,
          /* Lo que se le pidió durar: sin esto, quien reconcilie no sabe qué esperaba. */
          requestedDurationSec: body.duration,
          ...fichaDeContinuidad,
        },
      };
    }

    /*
     * QUEUED → PROCESSING → COMPLETED | FAILED: sondeo cada 10 s.
     *
     * El estado y el vídeo los da SIEMPRE el GET a ModelArk, nunca el aviso del
     * webhook (auditoría H0, escenario #21). Antes, con SEEDANCE_CALLBACK_URL
     * puesto, se aceptaba como resultado lo que hubiera escrito el aviso: un
     * «failed» falsificado hacía abandonar —y reembolsar— una tarea que el
     * proveedor seguía haciendo y cobrando. En get-wee no hay
     * SEEDANCE_CALLBACK_URL, así que en producción esto no cambia nada.
     */
    const finished = await pollUntil<Record<string, any>>(
      async () => {
        const state = await fetchJson<any>(`${arkBase()}/contents/generations/tasks/${taskId}`, { provider: 'seedance', headers, timeoutMs: 30_000 });
        const status = String(state.status ?? '');
        if (status === 'failed' || status === 'cancelled' || status === 'expired') {
          const message = String(state.error?.message ?? state.error?.code ?? `la tarea terminó en estado ${status}`);
          return { done: true, error: isInputRejection(message) ? `rechazo de entrada: ${message}` : message };
        }
        if (status === 'succeeded') return { done: true, value: state };
        return { done: false };
      },
      { intervalMs: 10_000, timeoutMs: request.timeoutMs, provider: 'seedance' }
    );

    const remote = String(finished.content?.video_url ?? '');
    if (!remote) throw new ProviderError('seedance: terminó sin video', 'seedance');
    const url = await persistRemoteFile(ctx.userId, remote, 'seedance', 'weel');
    const actualTokens = Number(finished.usage?.completion_tokens ?? finished.usage?.total_tokens ?? estimatedTokens);
    const durationSec = Number(finished.duration ?? (body.duration === -1 ? 0 : body.duration)) || undefined;

    return {
      output: { kind: 'video', url, durationSec },
      usage: { tokens: actualTokens, estimatedTokens, seconds: durationSec || 0 },
      costUSD: seedanceUsd(actualTokens, rate),
      latencyMs: Date.now() - start,
      model: model.id,
      meta: {
        providerTaskId: taskId,
        resolution: String(finished.resolution ?? body.resolution),
        ratio: String(finished.ratio ?? body.ratio),
        framesPerSecond: Number(finished.framespersecond ?? FPS),
        estimatedTokens,
        actualTokens,
        estimatedUsd: seedanceUsd(estimatedTokens, rate),
        withVideoInput,
        generateAudio: body.generate_audio,
        ...fichaDeTexto,
        ...fichaDeContinuidad,
      },
    };
  },
};

/** Para pruebas y para el Video Engine: convierte un error del proveedor en un motivo legible. */
export const seedanceFailureReason = (message: string): 'input_rejected' | 'provider' => (isInputRejection(message) ? 'input_rejected' : 'provider');

/* ── Lo que cuenta ModelArk cuando la tarea cambia ─────────────────────────── */

/**
 * EL VOCABULARIO DE MODELARK, TRADUCIDO A PALABRAS DE WEË.
 *
 * Los estados publicados son seis: `queued`, `running`, `cancelled`,
 * `succeeded`, `failed` y `expired`. Traducirlos es trabajo del adaptador
 * —él es quien conoce esta API—, y el motor razona igual venga de donde venga.
 *
 * `cancelled` y `expired` caen los dos en «falló» por decisión explícita: son
 * finales definitivos del otro lado —no va a llegar resultado— y el Core no
 * abre un estado nuevo para representar el vocabulario de un proveedor. Lo que
 * él dijo se conserva palabra por palabra en `providerStatus`, así que no se
 * pierde nada al traducir.
 *
 * Cualquier otra cosa es DESCONOCIDO, nunca un fallo: un estado que no
 * reconocemos no es prueba de que algo saliera mal, y tratarlo como tal
 * devolvería Credits de tareas que siguen vivas.
 */
const DESENLACE_DE_SEEDANCE: Record<string, DesenlaceDelProveedor> = {
  queued: 'en_marcha',
  running: 'en_marcha',
  succeeded: 'terminado',
  failed: 'fallado',
  expired: 'fallado',
  cancelled: 'fallado',
};

/**
 * DE UN CUERPO QUE LLEGÓ POR LA RED A UN AVISO LEGIBLE. Pura y desconfiada.
 *
 * El cuerpo es de quien lo mandó: aquí no se cree nada de él salvo la forma. No
 * trae —ni se le lee— cuenta, trabajo ni intento: eso se resuelve después,
 * buscando por el nombre de la operación en lo que Weë guardó. Lo único que
 * sale de aquí es «esta operación, este estado».
 *
 * Sirve igual para el aviso que manda ModelArk y para lo que contesta al
 * preguntarle: son el mismo objeto, y por eso la reconciliación no necesita
 * otro traductor.
 */
export const leerAvisoDeSeedance = (cuerpo: unknown): AvisoNormalizado | undefined => {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) return undefined;
  const b = cuerpo as Record<string, any>;
  const operationId = String(b.id ?? b.task_id ?? '').trim();
  const providerStatus = String(b.status ?? '').trim().toLowerCase();
  if (!operationId || !providerStatus) return undefined;

  const error = b.error && typeof b.error === 'object' ? (b.error as Record<string, any>) : undefined;
  const mensaje = error ? String(error.message ?? error.code ?? '') : '';
  const usage = b.usage && typeof b.usage === 'object' ? (b.usage as Record<string, any>) : undefined;
  const tokens = Number(usage?.completion_tokens ?? usage?.total_tokens ?? NaN);

  return {
    providerId: 'seedance',
    operationId,
    providerStatus,
    /* ModelArk numera en segundos epoch. Si no viene, la identidad del aviso se degrada, y se sabrá. */
    ...(Number.isFinite(Number(b.updated_at)) ? { updatedAt: Number(b.updated_at) } : {}),
    desenlace: DESENLACE_DE_SEEDANCE[providerStatus] ?? 'desconocido',
    /* TEMPORAL: vale 24 h y va firmada. Viaja en memoria hasta quien la guarde, y no se escribe en ningún sitio. */
    ...(typeof b.content?.video_url === 'string' && b.content.video_url ? { recurso: String(b.content.video_url) } : {}),
    ...(mensaje ? { motivo: isInputRejection(mensaje) ? `rechazo de entrada: ${mensaje}` : mensaje } : {}),
    ...(error?.code ? { codigo: String(error.code) } : {}),
    ...(Number.isFinite(tokens) ? { usage: { tokens } } : {}),
  };
};

/**
 * PREGUNTARLE A MODELARK QUÉ FUE DE UNA TAREA.
 *
 *   GET {ARK_BASE_URL}/contents/generations/tasks/{id}
 *
 * La respuesta es el MISMO objeto que manda el webhook, así que la traduce el
 * mismo lector: el aviso y la pregunta no pueden contestar cosas distintas
 * porque no hay dos traductores.
 *
 * NO LANZA NUNCA. Un fallo aquí es no saber, y no saber se contesta. Si esto
 * lanzara, quien reconcilia tendría que decidir qué hacer con una excepción —y
 * la decisión fácil, tratarla como un fallo del trabajo, es justo la que
 * devuelve Credits de vídeos que se están haciendo.
 *
 * La ventana de consulta del proveedor es de siete días; pasada, contesta que
 * no la conoce, y eso tampoco es un fallo: es su memoria, no nuestro desenlace.
 */
export const resolutorDeSeedance: ResolutorDeEstadoDeProveedor = {
  async consultar(ref) {
    if (ref.providerId !== 'seedance') return { conocido: false, motivo: 'no_configurado' };
    if (!isArkConfigured()) return { conocido: false, motivo: 'no_configurado' };
    const operationId = String(ref.operationId ?? '').trim();
    /* Se pega a una URL: nada que pueda salirse de su sitio entra aquí. */
    if (!operationId || !/^[A-Za-z0-9_.:-]{1,256}$/.test(operationId)) return { conocido: false, motivo: 'no_configurado' };

    try {
      const estado = await fetchJson<any>(`${arkBase()}/contents/generations/tasks/${encodeURIComponent(operationId)}`, {
        provider: 'seedance',
        headers: arkHeaders('seedance'),
        timeoutMs: 30_000,
      });
      const aviso = leerAvisoDeSeedance(estado);
      return aviso ? { conocido: true, aviso } : { conocido: false, motivo: 'ilegible' };
    } catch (error) {
      /* Que ya no se acuerde de la tarea no es que la tarea fallara. Son cosas distintas y se contestan distinto. */
      const status = error instanceof ProviderError ? error.status : undefined;
      return { conocido: false, motivo: status === 404 ? 'no_la_conoce' : 'no_contesta' };
    }
  },
};


/**
 * PARAR UNA TAREA QUE MODELARK TODAVÍA TIENE EN COLA (Filmmaker Engine, Fase 15 · D11).
 *
 * La API oficial (DELETE …/contents/generations/tasks/{id}) cancela una tarea
 * `queued`; una `running` NO se puede parar; y sobre una terminada —`succeeded`,
 * `failed`, `expired`— el DELETE BORRA su registro, así que su resultado ya no se
 * podría consultar. Por eso primero se PREGUNTA y solo se borra lo que está en
 * cola; después se vuelve a preguntar para saber qué quedó. Ningún otro camino
 * llama a esto: solo la cancelación de una toma, y solo con su puerta abierta
 * (`aiSettings/cancelacion`, cerrada por defecto).
 */
export type ParadaDeSeedance = 'parada' | 'en_proceso' | 'terminada' | 'desconocida';

export const pararTareaDeSeedance = async (ref: { providerId?: string; operationId?: string }): Promise<ParadaDeSeedance> => {
  if (ref.providerId !== 'seedance' || !isArkConfigured()) return 'desconocida';
  const operationId = String(ref.operationId ?? '').trim();
  if (!operationId || !/^[A-Za-z0-9_.:-]{1,256}$/.test(operationId)) return 'desconocida';
  const url = `${arkBase()}/contents/generations/tasks/${encodeURIComponent(operationId)}`;
  const leer = async (): Promise<string> => String((await fetchJson<any>(url, { provider: 'seedance', headers: arkHeaders('seedance'), timeoutMs: 30_000 }))?.status ?? '');
  try {
    const antes = await leer();
    if (antes === 'running') return 'en_proceso';
    if (antes !== 'queued') return antes ? 'terminada' : 'desconocida';
    await fetchJson<any>(url, { provider: 'seedance', method: 'DELETE', headers: arkHeaders('seedance'), timeoutMs: 30_000 });
    const despues = await leer();
    if (despues === 'cancelled') return 'parada';
    if (despues === 'running') return 'en_proceso';
    return despues ? 'terminada' : 'desconocida';
  } catch {
    return 'desconocida';
  }
};

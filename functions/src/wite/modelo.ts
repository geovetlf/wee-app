/**
 * WEË IDENTITY TRANSFORMATION ENGINE (WITE) · el modelo, sin Firebase (docs/WITE.md).
 *
 *   Weëls → generateVideo (la ÚNICA puerta del vídeo) → WITE → Weë Video Engine → adaptador Seedance → ModelArk
 *
 * Aquí vive lo que se puede comprobar sin red: los estados del trabajo y por dónde puede pasar, las dieciséis etapas
 * del motor con su estado REAL (qué hace hoy cada una y qué le falta), la lectura de la puerta y la validación de lo
 * que manda la app. Nada de aquí llama a un proveedor, reserva Credits ni escribe.
 */
import { createHash } from 'node:crypto';
import type { SujetoDeWite } from '../creator/prompts';

/* ── El trabajo ───────────────────────────────────────────────────────────── */

export const COLECCION_WITE = 'identityTransformJobs';

/** Los estados del contrato. Hoy solo se recorren los que corresponden a trabajo real (ver ETAPAS_DE_WITE). */
export const ESTADOS_DE_WITE = [
  'QUEUED', 'ANALYZING', 'TRACKING', 'TRANSFORMING', 'AUDIO_PROCESSING', 'COMPOSITING', 'QUALITY_CHECK', 'RENDERING',
  'COMPLETED', 'FAILED', 'CANCELLED',
] as const;
export type EstadoDeWite = (typeof ESTADOS_DE_WITE)[number];

export const ESTADOS_TERMINALES: readonly EstadoDeWite[] = ['COMPLETED', 'FAILED', 'CANCELLED'];
export const esTerminal = (e: EstadoDeWite): boolean => ESTADOS_TERMINALES.includes(e);

/**
 * El camino que se recorre HOY, en orden. TRACKING, AUDIO_PROCESSING, COMPOSITING y RENDERING existen en el contrato
 * para cuando haya un modelo propio que haga esa etapa por separado; mientras Seedance la haga dentro de la edición,
 * no se pinta un estado que no corresponde a ningún trabajo (no se simula progreso).
 */
export const CAMINO_ACTUAL: readonly EstadoDeWite[] = ['QUEUED', 'ANALYZING', 'TRANSFORMING', 'QUALITY_CHECK', 'COMPLETED'];

/** ¿Se puede pasar de `de` a `a`? Hacia delante por el camino, o a un terminal de error desde cualquier no terminal. */
export const puedePasar = (de: EstadoDeWite, a: EstadoDeWite): boolean => {
  if (esTerminal(de)) return false;
  if (a === 'FAILED') return true;
  if (a === 'CANCELLED') return de === 'QUEUED' || de === 'ANALYZING';
  const i = CAMINO_ACTUAL.indexOf(de);
  const j = CAMINO_ACTUAL.indexOf(a);
  return i >= 0 && j === i + 1;
};

/** La decisión de la persona sobre el resultado. Publicar SIEMPRE es un paso aparte y voluntario. */
export type DecisionDeWite = 'pendiente' | 'aceptado' | 'descartado';

/* ── Las dieciséis etapas del motor, con su verdad de hoy ─────────────────── */

export type EstadoDeEtapa = 'operativa' | 'en_proveedor' | 'bloqueada';
export interface EtapaDeWite {
  id: string;
  estado: EstadoDeEtapa;
  /** Qué la hace hoy, o qué falta para que exista. Para el panel y para la documentación, nunca para la persona. */
  nota: string;
}

/**
 * LA ÚNICA LISTA de qué hace WITE de verdad. «en_proveedor» = la hace Seedance dentro de la edición, sin control ni
 * medida por etapa; «bloqueada» = no existe ningún modelo integrado que la haga y NO se simula.
 */
export const ETAPAS_DE_WITE: readonly EtapaDeWite[] = [
  { id: 'media_ingestion', estado: 'operativa', nota: 'Original en users/{cuenta}/identity-sources, ficha en Content Core; se conserva intacto.' },
  { id: 'video_analysis', estado: 'operativa', nota: 'FFmpeg de Weë: duración, tamaño, códec, fps y sonido reales del original, y movimiento (filtro scene); decide la resolución (calidad.ts).' },
  { id: 'subject_detection', estado: 'bloqueada', nota: 'Sin modelo de detección integrado: la persona elige la posición del protagonista.' },
  { id: 'subject_tracking', estado: 'en_proveedor', nota: 'Seedance edit sigue al sujeto dentro de la tarea; sin seguimiento propio ni medible.' },
  { id: 'video_segmentation', estado: 'bloqueada', nota: 'Sin modelo de segmentación integrado.' },
  { id: 'motion_extraction', estado: 'en_proveedor', nota: 'Implícita en la edición de Seedance; no hay extracción de pose propia.' },
  { id: 'character_identity_resolver', estado: 'operativa', nota: 'Perfil Weë de la cuenta + su retrato en el Storage de la cuenta.' },
  { id: 'character_renderer', estado: 'en_proveedor', nota: 'Seedance 2.5 edit con @imagen1 como referencia del personaje.' },
  { id: 'environmental_integration', estado: 'en_proveedor', nota: 'Seedance conserva escena e iluminación según la instrucción; no verificado con tareas reales.' },
  { id: 'temporal_consistency', estado: 'en_proveedor', nota: 'Responsabilidad del modelo; sin medida propia.' },
  { id: 'audio_identity_engine', estado: 'bloqueada', nota: 'No hay voz por personaje ni conversión de voz (ElevenLabs solo TTS en Weë; catálogo de voces vacío).' },
  { id: 'lip_sync', estado: 'bloqueada', nota: 'Ningún adaptador lo ofrece; lipSync figura como no verificado.' },
  { id: 'compositing', estado: 'operativa', nota: 'La edición devuelve la imagen compuesta; FFmpeg le devuelve el audio original sin reencodar la imagen (medios.ts).' },
  { id: 'quality_engine', estado: 'operativa', nota: 'Comprobaciones automáticas básicas + revisión humana obligatoria antes de publicar.' },
  { id: 'rendering', estado: 'en_proveedor', nota: 'Render de ModelArk; Weë lo guarda en su Storage.' },
  { id: 'asset_registration', estado: 'operativa', nota: 'Resultado en Content Core con sourceAssetIds = original y el trabajo de WITE.' },
];

/* ── La puerta ────────────────────────────────────────────────────────────── */

/** `aiSettings/identityTransform`: CERRADA por defecto, y abierta como mucho a una lista de cuentas. */
export const DOC_DE_LA_PUERTA = 'identityTransform';
export interface PuertaDeWite {
  abierta: boolean;
  cuentas: readonly string[] | null;
  modelo: ModeloDeEdicion;
  /**
   * Quién transforma. Por defecto `seedance` = BytePlus empresarial (decisión del dueño, 2026-11-26: «se va a usar el
   * BytePlus empresarial»): vídeo con Seedance (edición, «cara» y «completo» por instrucción, con el activo de persona
   * real de la persona), foto con Seedream y «Animar» con Seedance imagen→vídeo; todo con la MISMA clave `ARK_API_KEY`.
   * `wavespeed` queda dormido como respaldo explícito (face swap + Wan 2.2 Animate, su propia clave).
   * Se cambia en `aiSettings/identityTransform.proveedor`, sin desplegar.
   */
  proveedor: ProveedorDeWite;
  /**
   * El modelo de imagen de «Transforma tu foto» y «Entra en la escena» (ids del motor). Si la puerta no lo dice, el
   * del proveedor: Seedream 5.0 lite con BytePlus, Nano Banana 2 con WaveSpeed. Se cambia en Firestore, sin desplegar.
   */
  modeloDeFoto: string;
  /**
   * Activos de persona real autorizados en BytePlus, por cuenta y por vídeo original:
   * `{ <accountId>: { <nombre del archivo en identity-sources>: 'asset://<id>' } }`. Los apunta el dueño en Firestore
   * después de que la PERSONA haya pasado la verificación de BytePlus y subido ese mismo vídeo a su grupo de activos.
   */
  activosDePersonaReal: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

const FORMA_DE_ACTIVO = /^asset:\/\/[A-Za-z0-9._-]{4,128}$/;
const FORMA_DE_ARCHIVO = /^[A-Za-z0-9._-]{1,200}$/;
const leerActivos = (v: unknown): PuertaDeWite['activosDePersonaReal'] => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const fuera: Record<string, Record<string, string>> = {};
  for (const [cuenta, mapa] of Object.entries(v as Record<string, unknown>)) {
    if (!mapa || typeof mapa !== 'object' || Array.isArray(mapa) || /[/\s]/.test(cuenta)) continue;
    const limpio: Record<string, string> = {};
    for (const [archivo, activo] of Object.entries(mapa as Record<string, unknown>)) {
      if (FORMA_DE_ARCHIVO.test(archivo) && typeof activo === 'string' && FORMA_DE_ACTIVO.test(activo)) limpio[archivo] = activo;
    }
    if (Object.keys(limpio).length) fuera[cuenta] = limpio;
  }
  return fuera;
};

/** El activo autorizado para ESTE original de ESTA cuenta, o null (y entonces se manda la URL de Weë, que ModelArk rechaza si hay caras reales). */
export const activoParaElOriginal = (p: PuertaDeWite, accountId: string, objectKey: string): string | null => {
  const archivo = objectKey.split('/').pop() ?? '';
  return p.activosDePersonaReal[accountId]?.[archivo] ?? null;
};

/**
 * Los modelos de Seedance que pueden editar, del más barato al más caro (tarifa oficial con vídeo de entrada a 480p:
 * 2,1 · 3,3 · 4,3 · 6,4 USD por millón de tokens). Cuál edita BIEN lo decide un canario real; mientras tanto se
 * elige en Firestore (`aiSettings/identityTransform.modelo`), sin desplegar. Por defecto, el más barato: la prioridad
 * del producto es el menor coste (decisión del dueño, 2026-11-26).
 */
export const MODELOS_DE_EDICION = ['SEEDANCE_2_0_MINI', 'SEEDANCE_2_0_FAST', 'SEEDANCE_2_0', 'SEEDANCE_2_5'] as const;
export type ModeloDeEdicion = (typeof MODELOS_DE_EDICION)[number];
export const MODELO_POR_DEFECTO: ModeloDeEdicion = 'SEEDANCE_2_0_MINI';

export const PROVEEDORES_DE_WITE = ['wavespeed', 'seedance'] as const;
export type ProveedorDeWite = (typeof PROVEEDORES_DE_WITE)[number];
export const PROVEEDOR_POR_DEFECTO: ProveedorDeWite = 'seedance';

/** Los modelos de imagen que pueden hacer las fotos de WITE. Otro id no abre nada raro. Seedream = BytePlus (ARK_API_KEY). */
export const MODELOS_DE_FOTO = [
  /* Solo los Seedream que el catálogo de imagen de Weë ya tarifica (engine/imageModels.ts). */
  'seedream-5-0-lite-260128', 'seedream-4-0-250828',
  'flux-2-klein-9b', 'gemini-3.1-flash-image', 'gemini-3-pro-image',
] as const;
/** El de cada proveedor cuando la puerta no dice ninguno: con BytePlus, todo BytePlus. */
export const MODELO_DE_FOTO_POR_PROVEEDOR: Readonly<Record<ProveedorDeWite, string>> = Object.freeze({
  seedance: 'seedream-5-0-lite-260128',
  wavespeed: 'gemini-3.1-flash-image',
});
export const MODELO_DE_FOTO_POR_DEFECTO = MODELO_DE_FOTO_POR_PROVEEDOR[PROVEEDOR_POR_DEFECTO];
/** Quién sirve cada modelo de foto, para pedirlo por su nombre al motor (nunca cae en otro proveedor a escondidas). */
export const proveedorDelModeloDeFoto = (modelId: string): string | null =>
  /seedream/.test(modelId) ? 'seedream' : /^flux/.test(modelId) ? 'flux' : /^gemini/.test(modelId) ? 'gemini' : null;

/** Lo que se transforma: un vídeo de hasta 15 s o una foto. */
export const TIPOS_DE_WITE = ['video', 'foto'] as const;
export type TipoDeWite = (typeof TIPOS_DE_WITE)[number];
/** Formatos y tamaño de la foto original (lo mismo dicen las reglas de Storage). */
export const FORMATO_DE_FOTO = /^image\/(jpeg|png|webp|heic|heif)$/;
export const BYTES_MAXIMOS_DE_FOTO = 20 * 1024 * 1024;

/** Los dos modos que ve la persona. «cara» solo cambia el rostro; «completo», a la persona entera. */
export const MODOS_DE_WITE = ['cara', 'completo'] as const;
export type ModoDeWite = (typeof MODOS_DE_WITE)[number];
/** Qué modos sabe hacer cada proveedor. Pedir uno que no sabe es un rechazo, nunca un cambio silencioso de modo. */
export const MODOS_POR_PROVEEDOR: Readonly<Record<ProveedorDeWite, readonly ModoDeWite[]>> = Object.freeze({
  wavespeed: ['cara', 'completo'],
  /* Seedance edita por instrucción: «cara» y «completo» son el mismo render con distinto texto (prompts.ts). */
  seedance: ['cara', 'completo'],
});

/** Falla cerrada: sin documento, con forma rara o sin `abierto === true`, cerrada. `cuentas` ausente = todas. */
export const leerPuertaDeWite = (doc: unknown): PuertaDeWite => {
  const cerrada: PuertaDeWite = { abierta: false, cuentas: null, modelo: MODELO_POR_DEFECTO, proveedor: PROVEEDOR_POR_DEFECTO, modeloDeFoto: MODELO_DE_FOTO_POR_DEFECTO, activosDePersonaReal: {} };
  if (!doc || typeof doc !== 'object') return cerrada;
  const d = doc as Record<string, unknown>;
  if (d.abierto !== true) return cerrada;
  /* Un modelo desconocido no abre nada raro: se queda el de por defecto. */
  const modelo = MODELOS_DE_EDICION.includes(d.modelo as ModeloDeEdicion) ? (d.modelo as ModeloDeEdicion) : MODELO_POR_DEFECTO;
  const activosDePersonaReal = leerActivos(d.activosDePersonaReal);
  /* Un proveedor desconocido tampoco: el de por defecto. */
  const proveedor = PROVEEDORES_DE_WITE.includes(d.proveedor as ProveedorDeWite) ? (d.proveedor as ProveedorDeWite) : PROVEEDOR_POR_DEFECTO;
  const modeloDeFoto = (MODELOS_DE_FOTO as readonly string[]).includes(d.modeloDeFoto as string) ? (d.modeloDeFoto as string) : MODELO_DE_FOTO_POR_PROVEEDOR[proveedor];
  if (d.cuentas === undefined) return { abierta: true, cuentas: null, modelo, proveedor, modeloDeFoto, activosDePersonaReal };
  if (!Array.isArray(d.cuentas) || !d.cuentas.every((c) => typeof c === 'string')) return cerrada;
  return { abierta: true, cuentas: d.cuentas as string[], modelo, proveedor, modeloDeFoto, activosDePersonaReal };
};
export const puertaAbiertaPara = (p: PuertaDeWite, accountId: string): boolean => p.abierta && (p.cuentas === null || p.cuentas.includes(accountId));

/* ── Lo que manda la app ──────────────────────────────────────────────────── */

export const SUJETOS: readonly SujetoDeWite[] = ['unico', 'izquierda', 'centro', 'derecha', 'primer_plano'];
export type ModoDeAudio = 'original' | 'personaje';

/**
 * WITE admite originales de 4 a 30 s (decisión del dueño, 2026-11-28: «WITE (opcional) admite vídeos de hasta 30 s»).
 * La edición de ModelArk pide 4 s como mínimo. Hasta 15 s edita la familia Seedance 2.0 configurada en la puerta (la
 * más barata por defecto); de más de 15 s a 30 s solo puede Seedance 2.5 («The reference video must be 4–30 seconds
 * long», salida de la misma duración, `duration: -1`, `ratio: adaptive`, `omni_reference_task_type: edit`;
 * ai.byteplus.com/ark/…/docs/seedance-2-5).
 */
export const DURACION_MINIMA_SEC = 4;
export const DURACION_MAXIMA_SEC = 30;
/** Hasta aquí edita Seedance 2.0 (su tope oficial de vídeo de referencia); más allá, solo Seedance 2.5. */
export const DURACION_MAXIMA_SEEDANCE_20_SEC = 15;
export const MODELO_PARA_MAS_DE_15: ModeloDeEdicion = 'SEEDANCE_2_5';

/**
 * El modelo que edita, decidido en el SERVIDOR con la duración MEDIDA del original (nunca lo pide el cliente): hasta
 * 15 s (con el mismo medio segundo de margen que la validación), el de la puerta; de más, Seedance 2.5.
 */
export const modeloDeEdicionPara = (configurado: ModeloDeEdicion, duracionSec: number): ModeloDeEdicion =>
  duracionSec > DURACION_MAXIMA_SEEDANCE_20_SEC + 0.5 ? MODELO_PARA_MAS_DE_15 : configurado;
/** Límite oficial de cada vídeo de referencia en ModelArk. */
export const BYTES_MAXIMOS = 200 * 1024 * 1024;
export const CARPETA_DE_ORIGINALES = 'identity-sources';

export interface PeticionDeWite {
  /** «video» (lo de siempre) o «foto». Sin decirlo, vídeo. */
  tipo: TipoDeWite;
  requestId: string;
  sourceUrl: string;
  sourceDurationSec: number;
  characterId: string;
  sujeto: SujetoDeWite;
  /** «cara» o «completo». Sin decirlo, «completo» (lo que hacía WITE antes de los modos). */
  modo: ModoDeWite;
  cambiarRopa: boolean;
  audio: ModoDeAudio;
  /** Otra resolución pedida DESPUÉS de ver un resultado (con su coste aparte). Sin ella decide el controlador. */
  resolucion?: '360p' | '480p';
  /** Lo que la persona afirma, con su texto exacto en la app: sin las dos, no hay transformación. */
  consentimiento: { soyLaPersonaTransformada: boolean; losDemasNoSeModifican: boolean };
}

export type MotivoDeRechazo =
  | 'bad_request' | 'needs_video' | 'too_short' | 'too_long' | 'bad_subject' | 'needs_consent' | 'character_voice_unavailable' | 'resolution_unavailable'
  | 'mode_unavailable' | 'needs_photo';

export type Validada = { ok: true; peticion: PeticionDeWite } | { ok: false; motivo: MotivoDeRechazo };

const REQUEST_ID = /^[A-Za-z0-9_-]{8,128}$/;

/** Solo forma: la propiedad del vídeo y del personaje la comprueba el servidor con Firestore y Storage. */
export const validarPeticion = (crudo: unknown): Validada => {
  if (!crudo || typeof crudo !== 'object') return { ok: false, motivo: 'bad_request' };
  const d = crudo as Record<string, unknown>;
  if (typeof d.requestId !== 'string' || !REQUEST_ID.test(d.requestId)) return { ok: false, motivo: 'bad_request' };
  if (typeof d.characterId !== 'string' || !d.characterId || d.characterId.length > 128 || /[/\s]/.test(d.characterId)) return { ok: false, motivo: 'bad_request' };
  const tipo = d.tipo === undefined ? 'video' : d.tipo;
  if (!TIPOS_DE_WITE.includes(tipo as TipoDeWite)) return { ok: false, motivo: 'bad_request' };
  const foto = tipo === 'foto';
  if (typeof d.sourceUrl !== 'string' || !d.sourceUrl || d.sourceUrl.length > 2000) return { ok: false, motivo: foto ? 'needs_photo' : 'needs_video' };
  /* Una foto no tiene duración: lo de los segundos solo vale para el vídeo. */
  const segundos = foto ? 0 : Number(d.sourceDurationSec);
  if (!foto) {
    if (!Number.isFinite(segundos) || segundos <= 0) return { ok: false, motivo: 'needs_video' };
    if (segundos < DURACION_MINIMA_SEC) return { ok: false, motivo: 'too_short' };
    if (segundos > DURACION_MAXIMA_SEC + 0.5) return { ok: false, motivo: 'too_long' };
  }
  if (!SUJETOS.includes(d.sujeto as SujetoDeWite)) return { ok: false, motivo: 'bad_subject' };
  const audio = d.audio === undefined ? 'original' : d.audio;
  if (audio !== 'original' && audio !== 'personaje') return { ok: false, motivo: 'bad_request' };
  /* La voz del personaje no existe todavía en Weë (ETAPAS_DE_WITE · audio_identity_engine): se dice, no se finge. */
  if (audio === 'personaje') return { ok: false, motivo: 'character_voice_unavailable' };
  if (d.resolucion !== undefined && d.resolucion !== '360p' && d.resolucion !== '480p') return { ok: false, motivo: 'resolution_unavailable' };
  const modo = d.modo === undefined ? 'completo' : d.modo;
  if (!MODOS_DE_WITE.includes(modo as ModoDeWite)) return { ok: false, motivo: 'bad_request' };
  const c = (d.consentimiento || {}) as Record<string, unknown>;
  if (c.soyLaPersonaTransformada !== true || c.losDemasNoSeModifican !== true) return { ok: false, motivo: 'needs_consent' };
  return {
    ok: true,
    peticion: {
      tipo: tipo as TipoDeWite,
      requestId: d.requestId,
      sourceUrl: d.sourceUrl,
      sourceDurationSec: Math.round(segundos * 10) / 10,
      characterId: d.characterId,
      sujeto: d.sujeto as SujetoDeWite,
      modo: modo as ModoDeWite,
      /* En «cara» la ropa nunca cambia: el modelo solo toca el rostro. */
      cambiarRopa: modo === 'completo' && d.cambiarRopa === true,
      audio: 'original',
      ...(d.resolucion ? { resolucion: d.resolucion as '360p' | '480p' } : {}),
      consentimiento: { soyLaPersonaTransformada: true, losDemasNoSeModifican: true },
    },
  };
};

/** El original tiene que estar en SU carpeta de originales de WITE, en la cuenta de quien pide. */
/** La duración que vale es la que mide FFmpeg; si no se pudo medir, WITE no sigue (ronda 1, M2: nunca la declarada). */
export const duracionValida = (segundos: number): MotivoDeRechazo | null =>
  segundos < DURACION_MINIMA_SEC ? 'too_short' : segundos > DURACION_MAXIMA_SEC + 0.5 ? 'too_long' : null;

export const esRutaDeOriginal = (objectKey: string, accountId: string): boolean =>
  objectKey.startsWith(`users/${accountId}/${CARPETA_DE_ORIGINALES}/`) && !objectKey.includes('..');

/**
 * Identidades deterministas: repetir la misma petición nunca crea un segundo trabajo, original ni cobro.
 *
 * LIGADAS A LA CUENTA (auditoría L5, ronda 1 y 2): antes el id salía solo del `requestId`, que elige el cliente, así que
 * dos cuentas con el mismo `requestId` apuntaban al MISMO documento (la segunda chocaba con el trabajo de la primera, y
 * el camino del duplicado podía tocarlo). Ahora el id lleva una huella de la cuenta: el mismo `requestId` en otra cuenta
 * es OTRO trabajo, y un trabajo ajeno no se puede ni nombrar desde una petición. La huella es corta y no revela el uid.
 */
export const huellaDeCuentaWite = (accountId: string): string => createHash('sha256').update(`wite|${accountId}`, 'utf8').digest('hex').slice(0, 16);
export const idDelTrabajo = (accountId: string, requestId: string): string => `wite_${huellaDeCuentaWite(accountId)}_${requestId}`;
export const idDelOriginal = (accountId: string, requestId: string): string => `asset_wite_src_${huellaDeCuentaWite(accountId)}_${requestId.replace(/[^A-Za-z0-9]/g, '').slice(0, 64)}`;
/**
 * La forma de un jobId de WITE que llega de la app (cancelar, decidir, animar): el de ahora (`wite_<huella>_<requestId>`)
 * o el de antes (`wite_<requestId>`). Solo filtra la forma: de quién es lo dice SIEMPRE `accountId` del trabajo leído.
 */
export const FORMA_DE_JOB_ID = /^wite_(?:[0-9a-f]{16}_)?[A-Za-z0-9_-]{8,128}$/;
/** El requestId que va al Credit Engine y al proveedor: el de WITE, con su espacio propio. */
export const requestIdDelVideo = (requestId: string): string => `wite-${requestId}`;

/* ── Calidad automática (lo poco que se puede medir sin un modelo) ────────── */

export interface ResultadoParaRevisar { url?: string | null; assetId?: string | null; demo?: boolean; durationSec?: number | null }
export interface InformeDeCalidad { ok: boolean; demo: boolean; avisos: string[] }

/**
 * Lo que de verdad se comprueba: que hay vídeo, que quedó como material de la cuenta, que no es una muestra y que dura
 * lo mismo que el original (la edición conserva la duración). La identidad, el movimiento o los labios NO se miden: no
 * hay modelo para eso, y por eso la revisión humana es obligatoria.
 */
export const revisarResultado = (r: ResultadoParaRevisar, duracionOriginalSec: number): InformeDeCalidad => {
  const avisos: string[] = [];
  if (!r.url) avisos.push('sin_video');
  if (!r.assetId) avisos.push('sin_material');
  if (r.demo) avisos.push('muestra');
  if (typeof r.durationSec === 'number' && Math.abs(r.durationSec - duracionOriginalSec) > 1.5) avisos.push('duracion_distinta');
  return { ok: !!r.url && !r.demo, demo: !!r.demo, avisos };
};

/* ── «Entra en la escena» y «Animar» (2026-11-26) ─────────────────────────── */

/**
 * La petición de «Entra en la escena»: un selfie de la persona (en su carpeta de originales), una escena del catálogo
 * cerrado y, si quiere, una figura histórica. Su consentimiento: es ella la de la foto.
 */
export interface PeticionDeEscena {
  tipo: 'escena';
  requestId: string;
  sourceUrl: string;
  escenaId: string;
  figuraId: string | null;
  consentimiento: { soyLaPersonaTransformada: true; losDemasNoSeModifican: true };
}
export type EscenaValidada = { ok: true; peticion: PeticionDeEscena } | { ok: false; motivo: MotivoDeRechazo | 'bad_scene' | 'bad_figure' };

/** Solo forma; que la escena y la figura existan y estén permitidas lo dice `wite/escenas.ts`. */
export const validarEscena = (crudo: unknown, existeEscena: (id: string) => boolean, existeFigura: (id: string) => boolean): EscenaValidada => {
  if (!crudo || typeof crudo !== 'object') return { ok: false, motivo: 'bad_request' };
  const d = crudo as Record<string, unknown>;
  if (typeof d.requestId !== 'string' || !REQUEST_ID.test(d.requestId)) return { ok: false, motivo: 'bad_request' };
  if (typeof d.sourceUrl !== 'string' || !d.sourceUrl || d.sourceUrl.length > 2000) return { ok: false, motivo: 'needs_photo' };
  if (typeof d.escenaId !== 'string' || !existeEscena(d.escenaId)) return { ok: false, motivo: 'bad_scene' };
  const figuraId = d.figuraId === undefined || d.figuraId === null || d.figuraId === '' ? null : d.figuraId;
  if (figuraId !== null && (typeof figuraId !== 'string' || !existeFigura(figuraId))) return { ok: false, motivo: 'bad_figure' };
  const c = (d.consentimiento || {}) as Record<string, unknown>;
  if (c.soyLaPersonaTransformada !== true) return { ok: false, motivo: 'needs_consent' };
  return {
    ok: true,
    peticion: {
      tipo: 'escena', requestId: d.requestId, sourceUrl: d.sourceUrl, escenaId: d.escenaId, figuraId: figuraId as string | null,
      consentimiento: { soyLaPersonaTransformada: true, losDemasNoSeModifican: true },
    },
  };
};

/** «Animar»: los segundos del clip que sale de una foto. Corto a propósito (lo más barato que sigue luciendo). */
export const SEGUNDOS_DE_ANIMACION = 5;
/** Se anima solo una foto de WITE (transformada o de una escena) ya terminada, real y de la propia cuenta. */
export const TIPOS_ANIMABLES = ['foto', 'escena'] as const;

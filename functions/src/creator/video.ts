import { createHash } from 'crypto';
import { exigirCuentaWeeValida } from '../identity/sesion';
import { exigirRuta, precioPorRuta, rutaPrevia } from './rutaPrevia';
import { getFirestore } from 'firebase-admin/firestore';
import { CallableRequest, onCall } from 'firebase-functions/v2/https';
import { assertText, EngineError, toEngineHttpsError } from '../engine/errors';
import { limiter } from '../engine/limits';
import { loadConfig } from '../engine/config';
import { asegurarVideoPermitido, hayVideoReal, normalizeVideoRequest, videoApagado, videoEngine, VideoModelPreference, VideoQuality, VideoRequest } from '../engine/video';
import { creditEngine } from '../credits/creditEngine';
import { assertRequestId } from '../credits/creditValidation';
import { creditosDeUnCoste, priceVideoRequest } from '../credits/aiPricing';
import { usageTransactionId } from '../credits/creditTransactions';
import { firestoreLedger } from '../engine/ledger';
import { sanitizeForLog } from '../engine/sanitize';
import { ensureAccount } from './credits';
import { assertInputImageUrl } from './inputs';
import { AI_SECRETS } from '../secrets';
import { CapabilityId, Job, POLITICA_DE_TRABAJO, esTrabajoTerminal, operacionAbandonada } from '../core';
import { MARGEN_DE_CIERRE_MS, PLAZOS_DE_VIDEO, atencionDeWee, conductorDeWee, configuracionDeLaPuerta, decidirLiquidacion, decidirRuntime, pedirMedio, politicaDe, reconciliarUno, segundosParaElProveedor, trabajoDelMedioDeWee } from '../runtime';
import { almacenDeTrabajos } from '../runtime/almacen';
import { crearMaterialDesdeUrl, leerMaterial } from '../content';
import { loadCostOverrides } from '../credits/creditCosts';
import { cuentaDelPrincipalEnWee } from '../identity/cuentas';
/* Porte de filmmaker/core (2026-11-18): el lote y la cancelación pasan por ESTA misma puerta; el requisito vale el del servidor. */
import { mismoRequisito, requisitoDelServidor } from './requisitoDelServidor';
import { generarLote, presupuestarLote } from './lotes';
import { atenderTransformacion } from '../wite';
import { canceladaPorLaPersona, cancelarToma } from './cancelacionDeToma';
import { categoriaDelFallo } from './fallos';
import { CAPACIDADES_DE_VIDEO, capacidadesConEstado } from '../engine/capacidadesDeVideo';
import { opcionesDeModelo, validarPreferenciasDeModelo } from '../engine/preferenciasDeModelo';
import { SEEDANCE_MODEL_IDS, pararTareaDeSeedance, resolutorDeSeedance } from '../engine/providers/seedance';
import { MODEL_CAPABILITIES_VERSION } from '../core/model-capability';
import { MODELOS_VALIDADOS_POR_ENTRADA } from './entradasDePlano';
import { LIMITES_DE_PLANO, PLANTILLA_DE_PLANO, PlanoRepresentable, calidadRepresentable, componerPromptDePlano, evaluarPlano, leerRequisitoDePlano } from './plano';
import {
  MAX_TOMAS, TomaExistente, UnidadEnLaProduccion, leerIdentidadDeToma, leerUnidadEnLaProduccion, nodoDeLaUnidad, puedePedirseLaToma, requestIdDeToma, tomaTerminada, tomasDeLaUnidad,
} from './toma';

/**
 * Lo que puede durar esta función, de donde salen los demás plazos.
 *
 * Aquí la cadena SÍ era coherente —el plazo del proveedor (20 min) cabe dentro
 * del de la función (25)—, pero la coherencia era una coincidencia entre dos
 * números escritos en archivos distintos. Ahora el plazo se declara una vez, se
 * usa en la función y baja al motor, que lo RESTA.
 *
 * Y sirve para lo otro: si un proceso muere igualmente —despliegue, memoria,
 * infraestructura—, este número es lo que permite saber después que una
 * autorización de Credits se quedó colgada en vez de estar en marcha.
 */
/** Se exporta: el estado de una toma y el render usan ESTE número, y no una copia. */
export const PLAZO_DE_VIDEO_MS = 1_500_000;
const RESERVA_PARA_LIQUIDAR_MS = 45_000;

/**
 * ── EL CANDADO DEL CANARY DE VÍDEO ──────────────────────────────────────────
 *
 * UNA capacidad, escrita en el CÓDIGO. La configuración de `aiSettings/runtime`
 * puede CERRAR este canary —y lo está por defecto—, pero no puede ampliarlo:
 * aunque alguien escribiera ahí `video.reference` o `image.generate`, esta línea
 * lo impide. Ampliar exige tocar este archivo, con su revisión y su commit.
 *
 * Es el mismo candado que lleva `creator/brain.ts` para el canary de texto, y
 * son DOS candados separados a propósito: cada puerta declara en su código la
 * única capacidad que puede mandar al Core, y ninguna puede abrir la de la otra.
 */
const CAPACIDAD_DEL_CANARY: CapabilityId = 'video.generate';
const EXPERIENCIA_DE_STUDIO = 'studio';

/**
 * ── QUÉ DESENLACE LE PIDE ESTA PUERTA AL PROVEEDOR ──────────────────────────
 *
 * Encendida, el proveedor coge la tarea y suelta; el desenlace llega después
 * por su aviso o porque el barrido le pregunta. Apagada, el adaptador sondea
 * hasta el final y el desenlace llega dentro de esta llamada. El trabajo, el
 * cobro y el material son los mismos; lo único que cambia es quién espera.
 *
 * S6-F la apagó para que el canario recorriera el Core con el desenlace dentro
 * de la llamada. PRE-F1-D la vuelve a encender (decisión del 2026-09-27): con
 * el sondeo dentro de la llamada, un plazo que vence, un GET de estado que falla
 * o una descarga que no llega convertían en reembolso una tarea que ModelArk
 * seguía haciendo —y cobrando—. Aceptada, la tarea ya no depende de esta
 * llamada: el trabajo guarda cómo la llama el proveedor, y solo lo que él
 * conteste decide si se cobra o se devuelve.
 *
 * Tiene nombre porque de ella cuelga el reparto de tiempo de abajo: son la
 * misma decisión, y escribirla dos veces sería dejar que se separen.
 */
const ACEPTA_ASINCRONO: boolean = true;

/**
 * ── Y CUÁNTO PUEDE DURAR UN INTENTO CUANDO SÍ SE ESPERA ─────────────────────
 *
 * No es un número elegido: es lo que sobra. El trabajo vive `maxLifetimeMs`, y
 * de esa vida hay que apartar lo que el conductor necesita para guardar y
 * contestar antes de que la invocación muera. Lo demás es del sondeo.
 *
 *     presupuesto del sondeo = vida del trabajo − margen de cierre
 *
 * Los dos sumandos son constantes que ya existían y que no se tocan: el Job
 * Engine sigue con su `attemptTimeoutMs` de dos minutos para todo lo demás, y
 * el conductor con sus cinco segundos. Lo único nuevo es que este paso —y solo
 * este— dice cuánto dura SU intento, por la costura que el Workflow, el
 * Orchestrator y el conductor ya tenían montada.
 *
 * Por qué hacía falta: dos minutos es la vara del POST asíncrono, y el único
 * vídeo real medido tardó 78 931 ms. Medir un sondeo con esa vara declara
 * vencido un trabajo que iba bien, y deja la ejecución abierta —exactamente el
 * estado en que se quedó `canary-m1b`—.
 */
const PRESUPUESTO_DEL_SONDEO_MS = POLITICA_DE_TRABAJO.maxLifetimeMs - MARGEN_DE_CIERRE_MS;

/**
 * EL PLAZO DEL TRABAJO, que es lo que deja pasar —o no— al presupuesto de arriba.
 *
 * Con la aceptación encendida, el trabajo vive lo que `plazos.ts` le da a un
 * vídeo —dos horas y cuarto—, no lo que tarda esta llamada. Antes eran ciento
 * veinte segundos, el margen de la invocación, y confundir los dos relojes
 * perdía vídeos: un reintento del cliente pasados dos minutos llegaba al
 * trabajador, que vencía el trabajo ACEPTADO; vencido, la liquidación lo aparta
 * como «reconciliar» y nadie vuelve a preguntarle al proveedor. La llamada sigue
 * contestando en segundos —en cuanto ModelArk acusa recibo—: lo que se alarga es
 * la vida del trabajo, no la espera de nadie.
 */
const PLAZO_DEL_TRABAJO_MS = ACEPTA_ASINCRONO ? PLAZOS_DE_VIDEO.vidaDelTrabajoMs : POLITICA_DE_TRABAJO.maxLifetimeMs;

/**
 * LA POLÍTICA DEL TRABAJO DE VÍDEO: los relojes de `plazos.ts` y UN intento.
 *
 * Un intento, sin reintentos del Job Engine (decisión del 2026-09-27). Reintentar
 * un vídeo es un segundo POST a ModelArk —otra generación y otro coste— y en
 * producción no hay nadie que ejecute esos reintentos: un vídeo que el proveedor
 * daba por fallido volvía a la cola y su dinero se quedaba retenido para siempre
 * (RUNTIME.md § 21.4). Con un intento, un fallo del proveedor es final y el
 * barrido desplegado devuelve la reserva exacta.
 *
 * Solo para esta puerta: el Job Engine sigue con sus tres intentos para todo lo
 * demás, y los relojes no se escriben aquí, se leen de `plazos.ts`.
 */
const POLITICA_DEL_VIDEO = politicaDe(PLAZOS_DE_VIDEO, {
  ...POLITICA_DE_TRABAJO,
  retry: { ...POLITICA_DE_TRABAJO.retry, maxAttempts: 1 },
});

/**
 * generateVideo — entrada abstracta del Weë Video Engine para la app.
 *
 *   Weë Studio → generateVideo({ prompt, inputImage, references, durationSec, aspectRatio, quality, model })
 *     → Auth → límites → Credit Engine (reserva) → Weë Video Engine → Seedance → Weë Storage
 *     → Credit Engine (confirma) · si falla → reembolso
 *
 * La app nunca indica proveedor ni versión concreta (model es solo una preferencia
 * dentro de la familia Seedance). requestId hace la operación idempotente:
 * UN REQUEST = UNA GENERACIÓN = UN COBRO.
 */
const MODELS = new Set<VideoModelPreference>(['auto', 'SEEDANCE_2_5', 'SEEDANCE_2_0', 'SEEDANCE_2_0_FAST', 'SEEDANCE_2_0_MINI']);
const QUALITIES = new Set<VideoQuality>(['auto', 'standard', 'high', 'max']);
const MODES = new Set(['reference', 'extend', 'edit']);

interface GenerateVideoInput {
  requestId?: string;
  prompt?: string;
  inputImage?: string;
  inputImageUrl?: string;
  lastFrameImage?: string;
  references?: { images?: string[]; videos?: string[]; audios?: string[]; videoSeconds?: number };
  durationSec?: number;
  aspectRatio?: string;
  resolution?: string;
  quality?: string;
  generateAudio?: boolean;
  model?: string;
  /** reference (por defecto) · extend (continuar un clip) · edit (editarlo). */
  mode?: string;
  /**
   * F1-D · UNA TOMA DE UN PLANO DE WEË FILMMAKER. Con esto, lo de arriba no se
   * usa: el texto, la duración, el formato y el `requestId` los pone el servidor
   * a partir del requisito del plano. Lleva `productionId`, `sceneId`,
   * `unitId`, `revision`, `take`, `quality` —la que la persona eligió— y
   * `requirement`, el `ShotRequirement` que calculó el espejo de F1-A.
   */
  plano?: unknown;
  /** Ola 3b · LEER las capacidades de los modelos de vídeo (`core/model-capability.ts`). Ni cupo, ni reserva, ni proveedor. */
  capacidades?: boolean;
  /** Solo cotizar: qué costaría y si se puede. Ni cupo, ni reserva, ni generación. */
  cotizar?: boolean;
  /** Lo que se le enseñó a la persona. Si el precio cambió desde entonces, no se genera. */
  creditosCotizados?: number;
  /**
   * FILMMAKER · VARIAS UNIDADES DE UNA PRODUCCIÓN (lote). Lleva `productionId`, `revision`, `quality` y, si se quiere,
   * `units`. Con `cotizar`, el presupuesto del lote; sin él, el lote por `creditosCotizados` (el total). Cada unidad
   * vuelve a entrar por esta misma puerta como una toma (`creator/lotes.ts`): no hay cobro del lote.
   */
  produccion?: unknown;
  /** WITE (Weëls · Transform Your Identity): `{ accion, … }`, lo valida `functions/src/wite`. */
  transformarIdentidad?: unknown;
  /** FILMMAKER · CANCELAR la toma que dice `plano` (`productionId`, `sceneId`, `unitId`, `take`). No genera ni cobra (`creator/cancelacionDeToma.ts`). */
  cancelar?: boolean;
}

/**
 * ── F1-D · LO QUE HACE FALTA SABER DE UNA TOMA ANTES DE PEDIRLA ─────────────
 *
 * Todo lo que la nombra lo calcula el servidor (`creator/toma.ts`) y todo lo que
 * se genera lo decide el servidor (`creator/plano.ts`). Si algo no cuadra, aquí
 * no se lanza: se devuelve el motivo, para que la cotización lo pueda enseñar y
 * la generación lo pueda rechazar.
 */
interface TomaPreparada {
  /** Quien la pide: con su uid se leen sus reservas y su trabajo. */
  readonly uid: string;
  readonly accountId: string;
  readonly productionId: string;
  readonly sceneId: string;
  readonly unitId: string;
  readonly revision: number;
  /** La toma que se pide (generar) o la que se ofrece (cotizar). */
  readonly toma: number | null;
  readonly requestId: string | null;
  readonly tomas: readonly TomaExistente[];
  readonly unidad: UnidadEnLaProduccion | null;
  readonly evaluacion: PlanoRepresentable | null;
  readonly peticion: VideoRequest | null;
  readonly motivo?: string;
  readonly detalle?: Readonly<Record<string, unknown>>;
}

const texto128 = (v: unknown): string | undefined => (typeof v === 'string' && /^[A-Za-z0-9_-]{4,128}$/.test(v) ? v : undefined);
const enteroNoNegativo = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined);

const prepararToma = async (uid: string, crudo: unknown, soloCotizar: boolean): Promise<TomaPreparada> => {
  const d = (crudo && typeof crudo === 'object' && !Array.isArray(crudo) ? crudo : {}) as Record<string, unknown>;
  const productionId = typeof d.productionId === 'string' && /^[A-Za-z0-9_-]{20,128}$/.test(d.productionId) ? d.productionId : undefined;
  const sceneId = texto128(d.sceneId);
  const unitId = texto128(d.unitId);
  const revision = enteroNoNegativo(d.revision);
  const pedida = enteroNoNegativo(d.take);
  if (!productionId || !sceneId || !unitId || revision === undefined || (!soloCotizar && (pedida === undefined || pedida < 1 || pedida > MAX_TOMAS))) {
    throw new EngineError('INVALID_REQUEST', 'Esa toma no tiene forma válida.', { reason: 'take_invalid' });
  }
  const requisitoDeLaApp = leerRequisitoDePlano(d.requirement);
  if (!requisitoDeLaApp || requisitoDeLaApp.unitId !== unitId || requisitoDeLaApp.sceneId !== sceneId) {
    throw new EngineError('INVALID_REQUEST', 'Ese plano no tiene forma válida.', { reason: 'shot_invalid' });
  }
  const db = getFirestore();
  const cuenta = await cuentaDelPrincipalEnWee(db, uid);
  if (!cuenta) throw new EngineError('INVALID_REQUEST', 'No encontramos esa producción.', { reason: 'production_not_found' });
  const accountId = cuenta.accountId;

  const leida = await leerUnidadEnLaProduccion(db, accountId, { productionId, sceneId, unitId, revision });
  const tomas = await tomasDeLaUnidad(db, uid, accountId, { productionId, unitId });
  /*
   * FASE 5 · EL REQUISITO QUE VALE ES EL DEL SERVIDOR: el de la producción guardada en esa revisión, calculado con F1-A
   * (`requisitoDelServidor`). De él sale todo —texto, duración, formato—; el de la app solo se compara, más abajo.
   */
  const delServidor = leida.ok ? await requisitoDelServidor(db, accountId, { productionId, sceneId, unitId, revision }) : null;
  const requisito = delServidor?.ok ? delServidor.requisito : requisitoDeLaApp;
  const base = { uid, accountId, productionId, sceneId, unitId, revision };
  const ultima = tomas[tomas.length - 1];
  /* Cotizar ofrece la siguiente, si la que hay ya terminó; generar pide una concreta. */
  const toma = soloCotizar
    ? (ultima && !tomaTerminada(ultima.estado) ? null : tomas.length + 1)
    : (pedida as number);
  const vacia = { ...base, tomas, unidad: leida.ok ? leida.unidad : null, evaluacion: null, peticion: null } as const;
  if (!leida.ok) return { ...vacia, toma, requestId: null, motivo: leida.motivo };
  if (toma === null) return { ...vacia, toma, requestId: null, motivo: 'take_in_flight' };
  const enOrden = puedePedirseLaToma(tomas, toma);
  if (enOrden) return { ...vacia, toma, requestId: null, motivo: enOrden };
  const requestId = requestIdDeToma(accountId, productionId, unitId, toma);

  /* Si el servidor no pudo calcularlo, o la app dice otra cosa, no se genera: ni reserva ni cupo. La app vuelve a leer y a pedir. */
  if (delServidor && !delServidor.ok) {
    return { ...vacia, toma, requestId, motivo: delServidor.motivo, ...(delServidor.causa ? { detalle: { cause: delServidor.causa } } : {}) };
  }
  if (delServidor?.ok && !mismoRequisito(delServidor.requisito, requisitoDeLaApp)) {
    return { ...vacia, toma, requestId, motivo: 'production_changed', detalle: { cause: 'requirement_mismatch' } };
  }

  /*
   * Convergencia (2026-11-18): sobre 15 s solo atiende Seedance 2.5 (`chooseSeedanceModel` lo elige por la duración) y
   * su tope de 30 s lo valida el contrato de capacidades, no una constante de esta ruta. Hasta 15 s, lo de siempre.
   */
  /*
   * Lo que la persona elige del modelo (panel de especificaciones): modelo preferido, variantes y semilla. Opcionales; sin
   * nada, lo de siempre. Se valida contra las capacidades del modelo ANTES de evaluar el plano.
   */
  const prefs = validarPreferenciasDeModelo({ preferredModel: d.preferredModel, variants: d.variants, seed: d.seed });
  if (!prefs.ok) return { ...vacia, toma, requestId, motivo: prefs.codigo, detalle: { field: prefs.campo, ...prefs.parametros } };
  const claveDelModelo = prefs.modelo
    ? (Object.entries(SEEDANCE_MODEL_IDS).find(([, id]) => id === prefs.modelo?.modeloId)?.[0] as keyof typeof SEEDANCE_MODEL_IDS | undefined)
    : undefined;
  if (prefs.modelo && !claveDelModelo) return { ...vacia, toma, requestId, motivo: 'model_not_integrated', detalle: { field: 'preferredModel', model: prefs.modelo.modeloId } };
  const capacidadesElegidas = prefs.modelo
    ? capacidadesConEstado(prefs.modelo.modeloId, new Set([prefs.modelo.modeloId]))
    : requisito.duracionSec > LIMITES_DE_PLANO.duracionMaximaSinModeloSec
      ? capacidadesConEstado(SEEDANCE_MODEL_IDS.SEEDANCE_2_5, new Set([SEEDANCE_MODEL_IDS.SEEDANCE_2_5]))
      : undefined;
  const evaluacion = evaluarPlano(requisito, d.quality, capacidadesElegidas);
  if (!evaluacion.ok) return { ...vacia, toma, requestId, motivo: evaluacion.motivo, ...(evaluacion.detalle ? { detalle: evaluacion.detalle } : {}) };
  return {
    ...vacia,
    toma,
    requestId,
    evaluacion,
    peticion: {
      prompt: componerPromptDePlano(requisito),
      durationSec: evaluacion.duracionSec,
      aspectRatio: evaluacion.proporcion,
      ...(evaluacion.resolucion ? { resolution: evaluacion.resolucion } : {}),
      quality: evaluacion.calidad,
      generateAudio: evaluacion.conSonido,
      model: claveDelModelo ?? 'auto',
      ...(typeof d.seed === 'number' ? { seed: d.seed } : {}),
    },
  };
};

/**
 * OLA 3b · LO QUE LA APP LEE DE LOS MODELOS: sus capacidades declaradas y, por modo, si hoy se pueden usar de verdad
 * (hoy ninguno: las listas de modelos validados por modo están vacías y las puertas cerradas). SIN el proveedor ni las
 * fuentes. Es una lectura de datos del código: no toca Firestore, ni Credits, ni el proveedor, ni el Core.
 */
const capacidadesParaLaApp = () => ({
  status: 'CAPABILITIES' as const,
  version: MODEL_CAPABILITIES_VERSION,
  models: CAPACIDADES_DE_VIDEO.map(({ proveedor: _proveedor, fuentes: _fuentes, ...c }) => ({
    ...c,
    /* Lo que el modelo soporta, listo para pintar: duraciones, formatos, resoluciones, audio, semilla y variantes. */
    options: opcionesDeModelo(c),
    available: {
      referencias: MODELOS_VALIDADOS_POR_ENTRADA.referencias.includes(c.modeloId),
      fotogramas: MODELOS_VALIDADOS_POR_ENTRADA.fotogramas.includes(c.modeloId),
      extender: MODELOS_VALIDADOS_POR_ENTRADA.extender.includes(c.modeloId),
      editar: MODELOS_VALIDADOS_POR_ENTRADA.editar.includes(c.modeloId),
    },
  })),
});

/** Por qué no, dicho como lo lee la app: el motivo y lo que haga falta para explicarlo. */
const noSeGenera = (t: TomaPreparada, motivo = t.motivo ?? 'shot_invalid', detalle = t.detalle): EngineError =>
  new EngineError('INVALID_REQUEST', 'Esa toma no se puede generar así.', { reason: motivo, ...(detalle ?? {}) });

/**
 * CÓMO ACABÓ EL TRABAJO DE UNA TOMA, que puede ir por delante de su reserva: el trabajo ya terminó y la liquidación
 * todavía no ha pasado. Sin esto la app seguiría diciendo «en proceso» de algo que ya no se está haciendo.
 *
 * Solo lectura, y solo tres palabras y una categoría: nada del trabajo por dentro. «Salió hacia el proveedor y no se
 * sabe cómo acabó» no es «falló»: su dinero no vuelve solo, se comprueba (`reconciling`). Porte de filmmaker/core.
 */
export interface DesenlaceDeLaToma {
  outcome?: 'in_progress' | 'succeeded' | 'failed' | 'reconciling';
  failure?: string;
  cancelled?: true;
}

/** El desenlace, de un trabajo ya leído. Pura: el mismo trabajo y el mismo `at` dan lo mismo. */
export const desenlaceDeUnTrabajo = (job: Job, at: number): DesenlaceDeLaToma => {
  if (job.state === 'completed') return { outcome: 'succeeded' };
  if (decidirLiquidacion(job, at).tipo === 'reconciliar') return { outcome: 'reconciling' };
  if (!esTrabajoTerminal(job.state)) return { outcome: 'in_progress' };
  /* La paró la persona. No es un fallo de nadie, y así se dice. */
  if (canceladaPorLaPersona(job)) return { outcome: 'failed', cancelled: true };
  const intento = job.attempts[job.attempts.length - 1];
  return { outcome: 'failed', failure: job.state === 'timed_out' && !intento?.error ? 'TIMEOUT' : categoriaDelFallo(intento?.error) };
};

const desenlaceDeLaToma = async (uid: string, requestId: string): Promise<DesenlaceDeLaToma> => {
  const job = await trabajoDelMedioDeWee(getFirestore(), uid, requestId).catch(() => undefined);
  return job ? desenlaceDeUnTrabajo(job, Date.now()) : {};
};

/** Lo que la cotización cuenta de las tomas que ya existen y del plano del Core. */
const estadoDeLaToma = async (t: TomaPreparada) => {
  const ultima = t.tomas[t.tomas.length - 1];
  return {
    current: ultima ? { take: ultima.toma, requestId: ultima.requestId, status: ultima.estado, ...(await desenlaceDeLaToma(t.uid, ultima.requestId)) } : null,
    next: t.toma !== null && t.requestId !== null ? { take: t.toma, requestId: t.requestId } : null,
    node: await nodoDeLaUnidad(getFirestore(), t.accountId, { productionId: t.productionId, unitId: t.unitId }),
  };
};

/**
 * ¿ESTA OPERACIÓN YA SE RESERVÓ ALGUNA VEZ? Si sí, repetirla no gasta cupo: o es
 * el mismo vídeo, o el Credit Engine la rechaza. Se lee la reserva por su id, y
 * solo cuenta si es de quien pregunta.
 */
const operacionYaReservada = async (uid: string, requestId: string): Promise<boolean> => {
  const snap = await getFirestore().collection('creditTransactions').doc(usageTransactionId(requestId)).get();
  return snap.exists && snap.data()?.userId === uid;
};

const ownUrls = (values: unknown, uid: string, activosAutorizados: readonly string[] = []): string[] | undefined => {
  if (!Array.isArray(values) || !values.length) return undefined;
  /* Un activo autorizado pasa tal cual (lo resuelve ModelArk); cualquier otra cosa tiene que ser de la cuenta en el Storage de Weë. */
  return values.slice(0, 30).map((value) => (typeof value === 'string' && activosAutorizados.includes(value) ? value : assertInputImageUrl(value, uid)));
};

/**
 * LA HUELLA DEL VÍDEO PEDIDO.
 *
 * Con ella el Credit Engine sabe si un `requestId` repetido es de verdad ESTE
 * vídeo: la misma petición da la misma huella, y cualquier otra —otra
 * descripción, otra duración, otra referencia— da otra. Sale solo de lo que ya
 * se validó, y en orden canónico: el orden en que llegaron los campos no la
 * cambia. Es un resumen: no guarda la descripción ni ninguna URL.
 */
const huellaDelVideo = (peticion: VideoRequest): string => {
  const canonico = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(canonico);
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      return Object.fromEntries(Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => [k, canonico(o[k])]));
    }
    return v;
  };
  return createHash('sha256').update(JSON.stringify(canonico({ operacion: 'video', peticion }))).digest('hex');
};

/*
 * UNA RESERVA SIN TRABAJO NO SE QUEDA COLGADA (revisión post-auditoría 2026-10-01,
 * hallazgo server/reembolso/creator/video.ts#generateVideo).
 *
 * En el camino del Core la reserva se hace ANTES de que exista el trabajo. Si algo
 * falla entre medias —montar el conductor, escribir el trabajo— no hay trabajo que
 * la liquidación vaya a cerrar, y la reserva se quedaba AUTHORIZED hasta que alguien
 * repitiera la misma petición pasado el plazo. La regla es la de siempre: si al
 * fallar NO hay trabajo con este requestId, nada llegó al proveedor y devolver es
 * seguro; si lo hay, el dinero es suyo y lo cierra su liquidación; y si ni siquiera
 * se puede saber, NO se devuelve (un desenlace desconocido se reconcilia, no se
 * reembolsa a ciegas).
 */
export const sinReservaHuerfana = async <T>(uid: string, requestId: string, pedir: () => Promise<T>, motivo = 'Weë Studio · el video no se pudo generar'): Promise<T> => {
  try {
    return await pedir();
  } catch (error) {
    const trabajo = await Promise.resolve().then(() => trabajoDelMedioDeWee(getFirestore(), uid, requestId)).then((t) => t ?? null, () => 'desconocido' as const);
    if (trabajo === null) {
      await creditEngine.refundCredits({ userId: uid, requestId, reason: motivo, source: 'weë-studio' })
        .catch((e) => console.error('Weë Studio canary: no se pudo reembolsar una reserva sin trabajo', requestId, e));
      await firestoreLedger.settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: 0 })
        .catch((e) => console.error('Weë Studio canary: no se pudo liquidar el libro', requestId, e));
    } else {
      console.warn(`WEË STUDIO CANARY · fallo con trabajo ${trabajo === 'desconocido' ? 'desconocido' : 'existente'}: la reserva la cierra la liquidación · requestId=${requestId}`);
    }
    throw error;
  }
};

/** Los proveedores que `priceVideoRequest` sabe cotizar con su tarifa oficial (más el demo, que cobra como ellos). */
const TARIFA_PROPIA_DE_VIDEO: readonly string[] = ['seedance', 'mock'];

/**
 * LA PUERTA DEL VÍDEO, POR DENTRO. Es una función con nombre para que el lote le pida cada unidad a ELLA MISMA —la misma
 * sesión, los mismos datos que mandaría la app— sin volver a pasar por la red ni por otra Function. Sin ella, el lote
 * tendría que copiar lo que aquí se decide (porte de filmmaker/core, 2026-11-18).
 */
/**
 * Opciones que SOLO puede poner el propio servidor (nunca viajan en `data`, así que la app no puede pedirlas):
 *   · consumoReal → liquidar lo que el proveedor dice que costó (`usage.completion_tokens` → `costUSD`) y no el techo
 *     cotizado. Lo pide WITE (decisión del dueño, 2026-11-26). Sin ella, todo sigue exactamente como antes.
 */
/**
 * LA MARCA de las opciones internas: un `Symbol` del módulo, que nada fuera de este archivo puede fabricar. `onCall` llama a
 * `atenderVideo` con SU segundo argumento (el objeto de respuesta de la callable): sin esta marca, ese objeto —o cualquier
 * otra cosa— nunca cuenta como opciones. Así la exportación sigue siendo `onCall({...}, atenderVideo)`.
 */
const MARCA_INTERNA: unique symbol = Symbol('opcionesInternasDeVideo');
interface OpcionesInternasDeVideo {
  readonly [MARCA_INTERNA]: true;
  consumoReal?: boolean;
  /**
   * Activos de persona real AUTORIZADOS en BytePlus (`asset://<id>`) que esta llamada puede mandar como referencia.
   * Solo los pone WITE, leyéndolos de la configuración del servidor para la cuenta y el vídeo concretos; la app no
   * puede (nunca viajan en `data`). Sin esto, toda referencia tiene que ser un archivo de la cuenta en el Storage de Weë.
   */
  activosDePersonaReal?: readonly string[];
}

/** Lo que se cobra al cerrar: lo reservado, o el consumo real si se pidió y es menor. Nunca más de lo reservado. */
export const cobroAlCerrar = (reservado: number, consumoReal: boolean, costeUsd: unknown, service: Parameters<typeof creditosDeUnCoste>[0], settings: Parameters<typeof creditosDeUnCoste>[2]): number => {
  if (!consumoReal || typeof costeUsd !== 'number' || !Number.isFinite(costeUsd) || costeUsd < 0) return reservado;
  return Math.min(reservado, creditosDeUnCoste(service, costeUsd, settings));
};

/** Las opciones solo si llevan la marca; si no (p. ej. el objeto de respuesta que pasa `onCall`), ninguna. */
const opcionesInternas = (x: unknown): Partial<OpcionesInternasDeVideo> =>
  x && typeof x === 'object' && (x as Record<symbol, unknown>)[MARCA_INTERNA] === true ? (x as OpcionesInternasDeVideo) : {};

const atenderVideo = async (request: CallableRequest<unknown>, crudas?: unknown): Promise<unknown> => {
  const opciones = opcionesInternas(crudas);
  const deadlineAt = Date.now() + PLAZO_DE_VIDEO_MS - RESERVA_PARA_LIQUIDAR_MS;
  try {
    if (!request.auth) throw new EngineError('UNAUTHORIZED');
    /* Cuenta Weë válida (identity/sesion.ts): autenticada y enrolada (registro 18+ con país). Única condición; sin edad aquí. */
    await exigirCuentaWeeValida(request.auth);
    const uid = request.auth.uid;
    const data = (request.data || {}) as GenerateVideoInput;
    /* Ola 3b: leer las capacidades de los modelos. No genera, no reserva, no cobra: contesta datos del código. */
    if (data.capacidades === true) return capacidadesParaLaApp();
    /*
     * ── VARIOS PLANOS: EL LOTE PASA POR ESTA MISMA PUERTA ───────────────────
     *
     * Cada unidad vuelve a entrar aquí como una toma, con el requisito que calcula el servidor: su cotización, su cupo y
     * su reserva son los de siempre. El lote no cobra, no pone precio y no decide nada de lo que ya decide esta puerta
     * (`creator/lotes.ts`). Sigue siendo `video.generate` por la puerta de siempre: no abre ninguna capacidad nueva.
     */
    if (data.produccion !== undefined) {
      const porUnidad = (datos: Record<string, unknown>): Promise<unknown> => atenderVideo({ ...request, data: datos });
      const lote = { db: getFirestore(), at: Date.now(), vidaDeLaLlamadaMs: PLAZO_DE_VIDEO_MS, porUnidad };
      return data.cotizar === true
        ? await presupuestarLote(uid, data.produccion, lote)
        : await generarLote(uid, data.produccion, data.creditosCotizados, lote);
    }
    /*
     * ── WITE · TRANSFORM YOUR IDENTITY (Weëls, 2026-11-26) ──────────────────
     *
     * Por ESTA puerta, como el lote: la edición de vídeo vuelve a entrar aquí con la misma sesión, y el interruptor, la
     * ruta, la tarifa oficial, el cupo, la reserva y el reembolso son los de siempre. WITE no abre ninguna Function, no
     * monta ninguna clave más y no pasa por el Core (regla 10): solo añade su puerta (`aiSettings/identityTransform`,
     * cerrada por defecto), el personaje, el consentimiento, el trabajo y el linaje (`functions/src/wite`).
     */
    if (data.transformarIdentidad !== undefined) {
      const porVideo = (datos: Record<string, unknown>, extra: { activosDePersonaReal?: readonly string[] } = {}): Promise<unknown> =>
        atenderVideo({ ...request, data: datos }, { [MARCA_INTERNA]: true, consumoReal: true, ...extra });
      return await atenderTransformacion(uid, data.transformarIdentidad, { porVideo, plazoMs: PLAZO_DE_VIDEO_MS });
    }
    /*
     * ── CANCELAR UNA TOMA ───────────────────────────────────────────────────
     *
     * Por esta misma puerta porque es la de la toma y la que tiene la clave del proveedor, la única forma de parar algo
     * que ModelArk ya aceptó —y eso solo con su puerta abierta (`aiSettings/cancelacion`, cerrada por defecto)—. Nada de
     * aquí genera, reserva ni cobra: se para lo que todavía se puede y el dinero se mueve por el puerto de siempre.
     */
    if (data.cancelar === true) {
      const identidad = leerIdentidadDeToma(data.plano);
      if (!identidad) throw new EngineError('INVALID_REQUEST', 'Faltan datos de la toma o no tienen forma válida.');
      const cuenta = await cuentaDelPrincipalEnWee(getFirestore(), uid);
      if (!cuenta) throw new EngineError('UNAUTHORIZED');
      const r = await cancelarToma(getFirestore(), { accountId: cuenta.accountId }, identidad, {
        at: Date.now(),
        vidaDeLaLlamadaMs: PLAZO_DE_VIDEO_MS,
        parar: (operacion) => pararTareaDeSeedance(operacion),
        reconciliar: (job) => reconciliarUno({
          ...atencionDeWee({ db: getFirestore() }), trabajos: almacenDeTrabajos(getFirestore()), resolutores: { seedance: resolutorDeSeedance }, plazos: PLAZOS_DE_VIDEO,
        }, job),
      });
      return r.ok
        ? { status: 'CANCELLED', state: r.estado, ...(r.reembolso ? { refund: r.reembolso } : {}) }
        : { status: 'NOT_CANCELLED', reason: r.motivo };
    }
    /*
     * ── F1-D · UNA TOMA DE UN PLANO ─────────────────────────────────────────
     *
     * Con `plano`, el vídeo lo describe el servidor: la toma se comprueba contra
     * la producción guardada y contra las reservas de las tomas anteriores, el
     * texto se compone desde el requisito y el `requestId` se calcula. Lo que el
     * cliente mande en los campos sueltos de arriba no se usa.
     */
    const cotizar = data.cotizar === true;
    const deToma = data.plano !== undefined ? await prepararToma(uid, data.plano, cotizar) : undefined;
    if (deToma?.motivo) {
      if (!cotizar) throw noSeGenera(deToma);
      return { status: 'QUOTED', allowed: false, reason: deToma.motivo, ...(deToma.detalle ? { detail: deToma.detalle } : {}), takes: await estadoDeLaToma(deToma) };
    }
    if (deToma && !deToma.peticion) throw noSeGenera(deToma);
    const prompt = deToma?.peticion ? deToma.peticion.prompt : assertText(data.prompt, 'la descripción del video', 3000);
    const requestId = deToma?.requestId ? deToma.requestId : assertRequestId(data.requestId);
    const inputImage = deToma ? undefined : data.inputImage || data.inputImageUrl;
    const references = !deToma && data.references
      ? {
        images: ownUrls(data.references.images, uid, opciones.activosDePersonaReal),
        videos: ownUrls(data.references.videos, uid, opciones.activosDePersonaReal),
        audios: ownUrls(data.references.audios, uid),
      }
      : undefined;
    const videoRequest: VideoRequest = deToma?.peticion ? deToma.peticion : {
      prompt,
      inputImage: inputImage ? assertInputImageUrl(inputImage, uid) : undefined,
      lastFrameImage: data.lastFrameImage ? assertInputImageUrl(data.lastFrameImage, uid) : undefined,
      references,
      durationSec: data.durationSec !== undefined ? Number(data.durationSec) : undefined,
      aspectRatio: typeof data.aspectRatio === 'string' ? data.aspectRatio : undefined,
      resolution: ['480p', '720p', '1080p', '4k'].includes(String(data.resolution)) ? (data.resolution as VideoRequest['resolution']) : undefined,
      quality: QUALITIES.has(data.quality as VideoQuality) ? (data.quality as VideoQuality) : 'auto',
      generateAudio: data.generateAudio === undefined ? undefined : Boolean(data.generateAudio),
      model: MODELS.has(data.model as VideoModelPreference) ? (data.model as VideoModelPreference) : 'auto',
      mode: MODES.has(String(data.mode)) ? (data.mode as VideoRequest['mode']) : undefined,
    };

    const { settings } = await loadConfig();

    /*
     * EL INTERRUPTOR DEL VÍDEO (X2), antes de todo lo demás: antes del cupo, de
     * la reserva y del proveedor, y por los dos caminos (el de siempre y el Core).
     * Una cotización de Filmmaker contesta «no» con su motivo; lo demás, «no disponible».
     */
    if (videoApagado(settings) && hayVideoReal()) {
      if (cotizar && deToma) return { status: 'QUOTED', allowed: false, reason: 'video_disabled', takes: await estadoDeLaToma(deToma) };
      asegurarVideoPermitido(settings);
    }

    /*
     * ── LA PUERTA ────────────────────────────────────────────────────────────
     *
     * Una sola decisión, cerrada por defecto, y con la cuenta del PRINCIPAL
     * autenticado: el cliente no la manda y no podría. Sin configuración, con
     * una que no se entienda o si Firestore no contesta, esto sale `legacy` y
     * no cambia absolutamente nada.
     *
     * De aquí salen DOS caminos que nunca se cruzan: o el de siempre —sondeo
     * dentro de la llamada— o el del conductor —el proveedor acepta y suelta—.
     * Nunca los dos, porque serían dos vídeos y dos cobros.
     *
     * Se decide ANTES de reservar (F1-D): una toma de Filmmaker solo va por el
     * Core, y si no puede ir, se dice sin haber tocado ni el cupo ni los Credits.
     * Para todo lo demás la decisión es la misma que antes: solo cambia cuándo
     * se lee, no lo que sale.
     */
    const normalizado = normalizeVideoRequest(videoRequest, settings);
    const puerta = decidirRuntime(await configuracionDeLaPuerta(getFirestore()), {
      capability: normalizado.capability,
      userId: uid,
      experienceId: EXPERIENCIA_DE_STUDIO,
    });
    const porElCore = puerta.runtime === 'core' && normalizado.capability === CAPACIDAD_DEL_CANARY;
    /* Una toma sin el Core no se desvía al camino de siempre: se rechaza, diciendo por qué. */
    if (deToma && !porElCore) {
      if (!cotizar) throw noSeGenera(deToma, 'route_unavailable');
      return { status: 'QUOTED', allowed: false, reason: 'route_unavailable', takes: await estadoDeLaToma(deToma) };
    }

    /*
     * ── LA RUTA ANTES DEL DINERO (simplificación de jurisdicción, 2026-10-07) ──
     *
     * Se le pregunta al Router de siempre —con la MISMA petición normalizada que
     * llegará al proveedor y la jurisdicción que él lee de la cuenta— si hay
     * alguna ruta elegible. Sin ninguna, no se toca el cupo, no se reserva y no
     * se cobra: antes salía −35 +35 y un vídeo del cupo gastado por algo que se
     * sabía de antemano. El mensaje es el genérico: sin proveedor ni región.
     */
    const ruta = await rutaPrevia.decidir({ userId: uid, capability: normalizado.capability, input: normalizado.input, prefs: normalizado.prefs });
    if (!ruta.candidates.length) {
      if (deToma) {
        if (!cotizar) throw noSeGenera(deToma, 'route_unavailable');
        return { status: 'QUOTED', allowed: false, reason: 'route_unavailable', takes: await estadoDeLaToma(deToma) };
      }
      exigirRuta(ruta);
    }

    /*
     * Precio calculado con la tarifa oficial de ByteDance para el modelo que
     * elegirá el Weë Video Engine; el Credit Engine sigue siendo quien cobra.
     * Las sobreescrituras de `creditCosts` se cargan ANTES: si no, una instancia
     * recién arrancada cotizaba con el catálogo del código y otra con el de
     * Firestore, y la misma petición cambiaba de importe —y de identidad—.
     */
    await loadCostOverrides();
    /*
     * PETICIÓN → NORMALIZAR → PRECIO → RESERVA → PROVEEDOR (corrección P0 del
     * 2026-10-07). El precio sale de `normalizado`, el MISMO objeto que llega al
     * proveedor por los dos caminos —el del Core y el de siempre—, y pasa por la
     * misma petición efectiva que construye el cuerpo (`peticionEfectivaDeSeedance`):
     * resolución, proporción —`adaptive` en imagen a vídeo—, duración y, con vídeos
     * de referencia, el techo de entrada del modelo (R22). Antes se cotizaba con la
     * petición cruda y se enviaba otra cosa.
     */
    /* Con la ruta FINAL: la tarifa de Seedance si atiende Seedance (o el demo); si no, la de la ruta elegida. */
    const price = precioPorRuta(priceVideoRequest(normalizado, settings), ruta, TARIFA_PROPIA_DE_VIDEO);

    if (deToma?.evaluacion) {
      /*
       * La calidad elegida tiene que llegar a la resolución de la producción sin
       * rebajar nada. Si no llega, se dice hasta dónde llega ESA calidad con su
       * modelo —un precio que no se cobra, solo se lee— para que la persona elija.
       */
      const modeloDeLaCalidad = normalizeVideoRequest({ ...videoRequest, resolution: undefined }, settings).modelId;
      const deLaCalidad = modeloDeLaCalidad === price.model ? price : priceVideoRequest({ ...normalizado, modelId: modeloDeLaCalidad }, settings);
      const degradada = calidadRepresentable(
        deToma.evaluacion,
        { modelo: modeloDeLaCalidad, resolucion: String(deLaCalidad.detail.resolution) },
        { modelo: price.model, resolucion: String(price.detail.resolution) },
      );
      if (degradada) {
        if (!cotizar) throw noSeGenera(deToma, degradada.motivo, degradada.detalle);
        return { status: 'QUOTED', allowed: false, reason: degradada.motivo, detail: degradada.detalle, takes: await estadoDeLaToma(deToma) };
      }
      if (cotizar) {
        return {
          status: 'QUOTED',
          allowed: true,
          credits: price.credits,
          effective: {
            requestedDurationSec: deToma.evaluacion.duracionPedidaSec,
            durationSec: deToma.evaluacion.duracionSec,
            aspectRatio: deToma.evaluacion.proporcion,
            resolution: String(price.detail.resolution),
            quality: deToma.evaluacion.calidad,
            withSound: deToma.evaluacion.conSonido,
          },
          takes: await estadoDeLaToma(deToma),
        };
      }
      /* Se genera por lo que se enseñó: si el precio cambió, no se reserva y se vuelve a cotizar. */
      if (Number(data.creditosCotizados) !== price.credits) throw noSeGenera(deToma, 'price_changed', { credits: price.credits });
    }

    /*
     * Límites antes de tocar Credits y proveedor. Repetir una operación que ya
     * se reservó —un segundo clic, un reintento, otra pestaña— no gasta cupo: o
     * es el mismo vídeo, o el Credit Engine la rechaza. Y si dos llegan a la vez,
     * el propio cupo la cuenta UNA vez por su `requestId`.
     */
    const repetida = deToma ? (deToma.toma ?? 0) <= deToma.tomas.length : await operacionYaReservada(uid, requestId);
    if (!repetida) await limiter.reserve(uid, { video: 1 }, settings.limits, requestId);
    await ensureAccount(uid);

    const service = price.service;
    const spend = await creditEngine.spendCredits({
      userId: uid,
      service,
      amount: price.credits,
      requestId,
      reason: 'Weë Studio · video',
      source: 'weë-studio',
      /* Lo que se pide: así un requestId repetido solo sirve para ESTE vídeo, y el de otra operación no. */
      fingerprint: huellaDelVideo(videoRequest),
      /*
       * Y, de una toma de Filmmaker, DE QUÉ es: producción, unidad, toma, la
       * revisión y la firma de la unidad cuando se pidió. Es lo que permite
       * enlazar el resultado a su plano, y no hacerlo si el plano cambió.
       */
      meta: {
        model: price.model, estimatedUsd: price.usd, ...price.detail,
        ...(deToma?.unidad ? {
          filmmaker: {
            productionId: deToma.productionId, sceneId: deToma.sceneId, unitId: deToma.unitId, take: deToma.toma,
            revision: deToma.revision, firma: deToma.unidad.firma, plantilla: PLANTILLA_DE_PLANO,
          },
        } : {}),
      },
    });

    // Mismo requestId: UN REQUEST = UNA GENERACIÓN = UN COBRO
    if (spend.duplicate) {
      if (spend.status === 'COMPLETED') {
        // Ya terminó: se devuelve el mismo video sin volver a generar ni cobrar
        const previous = await getFirestore().collection('aiGenerations').where('requestId', '==', requestId).where('status', '==', 'COMPLETED').limit(1).get();
        const doc = previous.docs[0]?.data();
        if (doc?.providerMeta?.videoUrl || doc?.videoUrl) {
          return { generationId: previous.docs[0].id, url: doc.videoUrl || doc.providerMeta.videoUrl, durationSec: doc.videoDurationSec ?? null, credits: 0, demo: doc.provider === 'mock', status: 'COMPLETED', duplicate: true };
        }
        /*
         * TERMINÓ POR EL CORE: su resultado vive en el MATERIAL, no en el libro.
         * El trabajo de esta petición lo nombra, el Content Core lo guarda, y se
         * le devuelve a su dueño sin volver a generar ni a cobrar.
         */
        const delCore = await trabajoDelMedioDeWee(getFirestore(), uid, requestId);
        const hecho = delCore?.state === 'completed' ? delCore.result?.outputRefs?.[0] : undefined;
        const material = hecho ? await leerMaterial(hecho) : null;
        if (material && material.ownerAccountId === uid && material.status === 'ready' && material.delivery?.url) {
          return { generationId: null, assetId: material.assetId, url: material.delivery.url, durationSec: material.durationSec ?? null, credits: 0, demo: false, status: 'COMPLETED', jobId: delCore?.jobId ?? null, duplicate: true };
        }
        /*
         * TERMINÓ Y SE COBRÓ, PERO SU RESULTADO NO ESTÁ AQUÍ.
         *
         * Pasa si la anotación se perdió o si el material ya no se puede
         * entregar. Seguir de largo era generar OTRO vídeo con el cobro del
         * primero: una generación sin cobro. No se hace.
         */
        throw new EngineError('DUPLICATE_REQUEST', 'Esa creación ya terminó y no se vuelve a hacer. Búscala en tus creaciones.', { reason: 'result_not_available' });
      } else if (await trabajoDelMedioDeWee(getFirestore(), uid, requestId)) {
        /*
         * ESTA RESERVA ES DE UN TRABAJO DEL CORE, y de su dinero responde su
         * liquidación: el barrido le pregunta al proveedor y solo con lo que él
         * conteste cobra o devuelve. Aquí no se toca, lleve el tiempo que lleve
         * —un vídeo aceptado puede estar en la cola de ModelArk mucho más de lo
         * que esta función vive— y esté la puerta abierta o cerrada ahora. Se
         * pregunta leyendo, sin montar el conductor. Lo de abajo sigue siendo
         * para lo que nunca tuvo trabajo del Core.
         */
        throw new EngineError('DUPLICATE_REQUEST');
      } else if (operacionAbandonada(true, (spend.authorizedAt ?? Infinity) + PLAZO_DE_VIDEO_MS, Date.now())) {
        /*
         * SE QUEDÓ COLGADA. Pasó más tiempo del que esta función puede vivir y
         * sigue en `AUTHORIZED`: el proceso que la ejecutaba murió sin liquidar.
         * Nada va a recoger ese resultado —no hay quien lo termine fuera de la
         * petición que lo pidió—, así que la persona no recibió nada y hay que
         * devolverle lo retenido en vez de contestarle «duplicado» para siempre.
         */
        await creditEngine.refundCredits({
          userId: uid, requestId,
          reason: 'Weë Studio · el intento anterior se quedó sin tiempo', source: 'weë-studio',
        });
        throw new EngineError('TIMEOUT', 'Ese intento se quedó sin tiempo y te devolví los Credits. Puedes volver a intentarlo.');
      } else {
        // Sigue en marcha (AUTHORIZED): no se lanza una segunda generación con el mismo cobro
        throw new EngineError('DUPLICATE_REQUEST');
      }
    }

    /* El camino lo decidió LA PUERTA, más arriba y una sola vez: aquí solo se toma. */
    if (porElCore) {
      /*
       * ── EL CAMINO ASÍNCRONO ────────────────────────────────────────────────
       *
       * El proveedor coge la tarea y dice cómo la llama; esta llamada se va. Lo
       * que queda vivo es el TRABAJO, con su reserva de Credits dentro, y lo
       * cerrará la reconciliación cuando el vídeo esté hecho.
       *
       * Aquí NO se cobra y NO se devuelve mientras siga en marcha: el dinero de
       * una tarea que sigue viva en casa de otro no se toca.
       */
      const desenlace = await sinReservaHuerfana(uid, requestId, async () => {
      const conductor = await conductorDeWee({
        db: getFirestore(),
        /* LO ÚNICO que enciende la aceptación asíncrona en todo Weë. */
        aceptaAsincrono: ACEPTA_ASINCRONO,
        /* Los relojes del vídeo y UN intento: el trabajo nace con ellos y los lleva dentro hasta que se liquida. */
        politica: POLITICA_DEL_VIDEO,
      });
      return pedirMedio({
        conductor,
        principal: { userId: uid },
        trace: { traceId: requestId, requestId, userId: uid, workplace: EXPERIENCIA_DE_STUDIO },
        capability: normalizado.capability,
        /*
         * Y cuánto puede vivir la tarea en el proveedor, de `plazos.ts` y en sus
         * unidades: dos horas, dentro de las dos horas y cuarto del trabajo. Así
         * una tarea que se queda colgada en ModelArk la vence ÉL, dice `expired`,
         * y el barrido la devuelve exacta mientras el trabajo sigue vivo para
         * oírlo. Solo viaja por este camino: el de siempre no cambia.
         */
        input: { ...normalizado.input, vidaEnElProveedorSec: segundosParaElProveedor(PLAZOS_DE_VIDEO) },
        proposito: 'Crear un vídeo',
        ruteo: { modelId: normalizado.modelId, allowedProviders: ['seedance'] },
        /*
         * Lo que la liquidación leerá del trabajo GUARDADO cuando esta llamada
         * ya no exista. Sin esto, un vídeo terminado no sabría a qué
         * transacción pertenece y el dinero se quedaría retenido para siempre.
         */
        contabilidad: {
          service,
          creditsEstimated: spend.amount,
          estimatedUsd: price.usd,
          creditTransactionId: usageTransactionId(requestId),
          creditRequestId: requestId,
        },
        contexto: { appId: 'wee', operationId: requestId },
        deadlineAt: Date.now() + PLAZO_DEL_TRABAJO_MS,
        /*
         * Y el presupuesto del intento, SOLO cuando esta invocación se queda a
         * esperar. Con la aceptación encendida no se pasa: un POST no necesita
         * diez minutos, y dárselos alargaría la vida de un trabajo que ya no
         * está en nuestras manos.
         */
        ...(ACEPTA_ASINCRONO ? {} : { timeoutMs: PRESUPUESTO_DEL_SONDEO_MS }),
      });
      });

      if (desenlace.estado === 'en_marcha') {
        /* Aceptado y en marcha. Ni cobro, ni reembolso, ni segundo POST: se contesta y se sale. */
        console.log(`WEË STUDIO CANARY · aceptado · job=${desenlace.jobId ?? '?'} estado=${desenlace.estadoDelTrabajo ?? '?'} motivo=${desenlace.motivo}`);
        return {
          generationId: null,
          assetId: null,
          url: null,
          durationSec: null,
          credits: spend.amount,
          demo: false,
          status: 'ACCEPTED',
          jobId: desenlace.jobId ?? null,
          /* Con qué se pidió: es con lo que la app sigue su reserva y, si hace falta, repite. */
          requestId,
          ...(deToma ? { take: deToma.toma } : {}),
          duplicate: false,
        };
      }
      if (desenlace.estado === 'fallado') {
        /* Terminal y mal. Solo se devuelve si devolver es seguro; si no, lo resuelve la liquidación. */
        if (desenlace.reembolsoSeguro) {
          await creditEngine.refundCredits({ userId: uid, requestId, reason: 'Weë Studio · el video no se pudo generar', source: 'weë-studio' })
            .catch((e) => console.error('Weë Studio canary: no se pudo reembolsar', requestId, e));
          await firestoreLedger.settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: 0 })
            .catch((e) => console.error('Weë Studio canary: no se pudo liquidar el libro', requestId, e));
        } else {
          console.warn(`WEË STUDIO CANARY · fallo sin reembolso seguro · job=${desenlace.jobId ?? '?'}: lo cierra la liquidación`);
        }
        throw new EngineError('PROVIDER_ERROR');
      }
      /*
       * TERMINÓ DENTRO DE LA LLAMADA. No es lo que este camino busca —para eso
       * está el de siempre— pero PASA: un proveedor que contesta del tirón, o el
       * modo demo. La primera vez esto contestaba un error, y eso estaba mal:
       * el vídeo existía, era de la persona y estaba pagado, y aun así se le
       * decía que había fallado. Se entrega, con la misma forma de siempre.
       *
       * El dinero NO se cierra aquí: lo cierra la liquidación leyendo el
       * trabajo, igual que en el camino asíncrono. Un solo sitio que cobra.
       */
      const url = desenlace.respuesta.urls?.[0] ?? desenlace.respuesta.content ?? null;
      console.log(`WEË STUDIO CANARY · terminado en la invocación · job=${desenlace.jobId ?? '?'}`);
      return {
        generationId: null,
        assetId: null,
        url,
        durationSec: desenlace.respuesta.durationSec ?? null,
        credits: spend.amount,
        demo: desenlace.sintetico,
        status: 'COMPLETED',
        jobId: desenlace.jobId ?? null,
        duplicate: false,
      };
    }

    /* Con `normalizado`: lo que se cotizó es lo que el motor envía, sin volver a decidirlo (corrección P0 Seedance). */
    try {
      const result = await videoEngine.generate(videoRequest, { userId: uid, experienceId: 'studio', goal: prompt, requestId, service, normalizado, creditTransactionId: usageTransactionId(requestId), deadlineAt });
      if (result.demo) {
        /* Un vídeo de muestra no se cobra (B4-03): se entrega y la reserva se devuelve entera (con un concepto que ya está en el catálogo de movimientos). */
        await creditEngine.refundCredits({ userId: uid, requestId, reason: 'Reembolso por generación fallida', source: 'weë-studio' });
        await firestoreLedger
          .settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: 0 })
          .catch((error) => console.error('Weë Studio: no se pudo liquidar el libro', requestId, error));
        return { generationId: result.generationId, assetId: null, url: result.output.url, durationSec: result.output.durationSec ?? null, credits: 0, demo: true, status: 'COMPLETED', duplicate: false };
      }
      /* Sin URL no hay vídeo que entregar: la reserva se devuelve ENTERA (lo hace el catch de abajo) y nada se cobra (auditoría ronda 2, L6). */
      if (!result.output.url) throw new EngineError('GENERATION_FAILED', undefined, { reason: 'sin_url' });
      await getFirestore().collection('aiGenerations').doc(result.generationId).set({ videoUrl: result.output.url }, { merge: true });
      /*
       * EL VÍDEO PASA A SER MATERIAL DE LA CUENTA. Antes, un vídeo de Weë Studio
       * existía en Storage y en `aiGenerations.videoUrl` y en ningún otro
       * sitio: sin trabajo, sin proyecto, sin pantalla que lo listara. Ahora
       * tiene ficha, dueño y procedencia, y aparece en «Mis creaciones». Si la
       * ficha no se puede crear, el vídeo se devuelve igual: catalogar no puede
       * costarle a la persona lo que ya pagó.
       */
      let assetId: string | null = null;
      if (!result.demo) {
        try {
          const material = await crearMaterialDesdeUrl({
            ownerAccountId: uid,
            url: result.output.url ?? '',
            kind: 'video',
            durationSec: result.output.durationSec,
            provenance: {
              createdAt: Date.now(),
              generationId: result.generationId,
              requestId,
              provider: result.provider,
              model: result.modelId,
            },
          });
          assetId = material?.assetId ?? null;
        } catch (error) {
          console.error('Content: no se pudo crear el material del vídeo', requestId, sanitizeForLog(error, 300));
        }
      }
      /* Con consumoReal (solo WITE), se cobra lo que costó de verdad si es menos que lo reservado: el Credit Engine devuelve la diferencia. */
      const cobrado = cobroAlCerrar(spend.amount, opciones.consumoReal === true, result.costUSD, service, settings);
      await creditEngine.completeCredits({ userId: uid, requestId, ...(cobrado !== spend.amount ? { finalAmount: cobrado } : {}), meta: { generationId: result.generationId, videoUrl: result.output.url } });
      // El desenlace ya se conoce: se liquida el libro con lo capturado.
      await firestoreLedger
        .settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: cobrado })
        .catch((error) => console.error('Weë Studio: no se pudo liquidar el libro', requestId, error));
      return { generationId: result.generationId, assetId, url: result.output.url, durationSec: result.output.durationSec ?? null, credits: spend.duplicate ? 0 : cobrado, ...(cobrado !== spend.amount ? { reserved: spend.amount } : {}), demo: result.demo, status: 'COMPLETED', duplicate: false };
    } catch (error) {
      // FAILED → reembolso exacto e idempotente
      await creditEngine.refundCredits({ userId: uid, requestId, reason: 'Weë Studio · el video no se pudo generar', source: 'weë-studio' }).catch((refundError) => {
        console.error('Weë Video Engine: no se pudo reembolsar', requestId, refundError);
      });
      // Reembolsado: ninguna fila puede quedar diciendo que cobró.
      await firestoreLedger
        .settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: 0 })
        .catch((error) => console.error('Weë Studio: no se pudo liquidar el libro', requestId, error));
      throw error;
    }
  } catch (error) {
    throw toEngineHttpsError(error);
  }
};

export const generateVideo = onCall({ region: 'us-central1', timeoutSeconds: PLAZO_DE_VIDEO_MS / 1000, memory: '1GiB', secrets: AI_SECRETS }, atenderVideo);

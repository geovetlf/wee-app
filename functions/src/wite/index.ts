/**
 * WEË IDENTITY TRANSFORMATION ENGINE (WITE) · el orquestador (docs/WITE.md, docs/WITE-INVENTARIO.md).
 *
 * No es una Function nueva ni un segundo camino de IA: entra por `generateVideo` —la única puerta del vídeo, la que
 * ya tiene la clave de ModelArk, el interruptor del vídeo, la ruta, la tarifa oficial, el cupo, la reserva de Credits,
 * el reembolso y la ficha del resultado— igual que el lote de Filmmaker. WITE solo añade lo que es suyo:
 *
 *   1. la puerta propia `aiSettings/identityTransform` (cerrada por defecto; también elige el modelo de edición);
 *   2. el personaje (de la cuenta, con referencia visual) y el consentimiento, registrados en el trabajo;
 *   3. el análisis del original con el FFmpeg de Weë y UNA resolución decidida antes del render (calidad.ts);
 *   4. el original conservado como material de la cuenta, y el resultado como material aparte con su audio original;
 *   5. el trabajo `identityTransformJobs/{id}` con estados que corresponden a trabajo real;
 *   6. la liquidación por consumo real (nunca más de lo reservado) y la revisión humana obligatoria.
 *
 * Publicar NO está aquí: la persona acepta el resultado y lo publica ella desde el compositor de Weëls.
 */
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { EngineError } from '../engine/errors';
import { loadConfig } from '../engine/config';
import { normalizeVideoRequest, videoApagado, hayVideoReal, VideoRequest, NormalizedVideo } from '../engine/video';
import { referenciaDesdeUrlDeWee, crearMaterialDesdeUrl, anotarOrigenDelDerivado, retirarMaterial } from '../content';
import { direccionDeLaCuenta, saveGeneratedFile, storageBucket } from '../engine/http';
import { SEEDANCE_MODEL_IDS, specOf } from '../engine/providers/seedance';
import { creditosDeUnCoste, priceImage, priceVideoRequest } from '../credits/aiPricing';
import { CreditService } from '../credits/creditCosts';
import { creditEngine } from '../credits/creditEngine';
import { usageTransactionId } from '../credits/creditTransactions';
import { ensureAccount } from '../creator/credits';
import { engine } from '../engine';
import { limiter } from '../engine/limits';
import { firestoreLedger } from '../engine/ledger';
import { MODELO_ANIMAR, MODELO_CARA, MODELO_COMPLETO, costeDeWaveSpeed, wavespeedAdapter } from '../engine/providers/wavespeed';
import { loadCostOverrides } from '../credits/creditCosts';
import { promptDeAnimacion, promptDeEscena, promptDeSustitucionDeIdentidad, promptDeSustitucionEnFoto } from '../creator/prompts';
import { escenaPorId, figuraPorId } from './escenas';
import { sanitizeForLog } from '../engine/sanitize';
import {
  BYTES_MAXIMOS, BYTES_MAXIMOS_DE_FOTO, COLECCION_WITE, FORMATO_DE_FOTO, SEGUNDOS_DE_ANIMACION, TIPOS_ANIMABLES, validarEscena, DOC_DE_LA_PUERTA, ETAPAS_DE_WITE, EstadoDeWite, MODOS_POR_PROVEEDOR, ModeloDeEdicion, PeticionDeWite, ProveedorDeWite, duracionValida, esRutaDeOriginal,
  activoParaElOriginal, proveedorDelModeloDeFoto, esTerminal, FORMA_DE_JOB_ID, huellaDeCuentaWite, idDelOriginal, idDelTrabajo, leerPuertaDeWite, puedePasar, puertaAbiertaPara, requestIdDelVideo, revisarResultado, validarPeticion,
  DURACION_MAXIMA_SEEDANCE_20_SEC, modeloDeEdicionPara,
} from './modelo';
import { DecisionDeCalidad, RasgosDelVideo, decidirResolucion } from './calidad';
import { MediosDeWite, SondaDeWite, mediosDeWee } from './medios';
import { PaqueteDeIdentidad, personajesDeLaCuenta, resolverPersonaje } from './personajes';
import { activosConfigurados, activosParaElVideo, estadoDeVerificacion, grupoDeLaCuenta, iniciar as iniciarVerificacionDeCara, retirar as retirarVerificacionDeCara } from './verificacion';

export interface ContextoDeWite {
  /** Vuelve a entrar en `generateVideo` con la misma sesión: precio, cupo, Credits y proveedor los decide ESA puerta. */
  porVideo: (datos: Record<string, unknown>, extra?: { activosDePersonaReal?: readonly string[] }) => Promise<unknown>;
  /** Lo que vive la puerta del vídeo: pasado eso sin desenlace, el trabajo no se quedó a medias en silencio. */
  plazoMs: number;
  /** FFmpeg de Weë; las pruebas ponen uno de mentira. */
  medios?: MediosDeWite;
}

type Respuesta = Record<string, unknown>;
const rechazo = (reason: string, extra: Respuesta = {}): Respuesta => ({ status: 'REJECTED', reason, ...extra });

const trabajos = () => getFirestore().collection(COLECCION_WITE);

/**
 * ¿ES DE ESTA CUENTA el trabajo que ya existía con ese id? (auditoría correctiva, ronda 1, L5). El id del trabajo sale
 * del requestId (`idDelTrabajo`), que lo elige el cliente: sin esta comprobación, quien repitiera el requestId de otra
 * persona caía en SU trabajo y, si llevaba rato sin desenlace, lo cerraba como abandonado. Ahora es una petición mala.
 */
export const esDeLaCuenta = (trabajo: Respuesta | null | undefined, accountId: string): boolean =>
  !!trabajo && typeof trabajo.accountId === 'string' && trabajo.accountId === accountId;

/** ¿Tiene el modelo tarifa oficial de lista con vídeo de entrada? Sin ella, WITE no cotiza (falla cerrada). */
export const tieneTarifaDeEdicion = (modelId: string): boolean =>
  Object.values(specOf(modelId).rates).some((r) => !!r && Number.isFinite(r.video) && r.video > 0);

const leerPuerta = async () => {
  const snap = await getFirestore().collection('aiSettings').doc(DOC_DE_LA_PUERTA).get();
  return leerPuertaDeWite(snap.exists ? snap.data() : undefined);
};

/**
 * La petición abstracta de vídeo: edición de @video1 con @imagen1, a la resolución que decidió el controlador y SIN
 * audio generado —el audio es el original, que FFmpeg devuelve después—. Nada del proveedor sale de aquí.
 */
export const peticionDeVideo = (p: PeticionDeWite, referencia: string, modelo: ModeloDeEdicion, resolucion: string, fuente: string = p.sourceUrl): VideoRequest => ({
  prompt: promptDeSustitucionDeIdentidad(p.sujeto, p.cambiarRopa, p.modo),
  /* Sin `videoSeconds`: la puerta del vídeo no lo recibe, y la cotización tiene que salir de la MISMA petición normalizada. */
  /* `fuente`: el activo de persona real autorizado si lo hay; si no, la URL del original en el Storage de Weë. */
  references: { images: [referencia], videos: [fuente] },
  mode: 'edit',
  model: modelo,
  resolution: resolucion as VideoRequest['resolution'],
  generateAudio: false,
});

interface Preparada {
  peticion: PeticionDeWite; personaje: PaqueteDeIdentidad; objectKey: string; credits: number; usd: number; service: string;
  /** Quién transforma; con Seedance, `modelo` es su familia; con WaveSpeed, `modelId` es el modelo del modo. */
  proveedor: ProveedorDeWite;
  modelId: string; modelo: ModeloDeEdicion; decision: DecisionDeCalidad; sonda: SondaDeWite | null; rasgos: RasgosDelVideo; duracionSec: number;
  /** El activo de persona real autorizado para este original, o null. */
  activo: string | null;
}

/**
 * Lo común a cotizar y a ejecutar: la puerta, la forma, el original (medido con FFmpeg), el personaje, la resolución y
 * el precio. Devuelve el rechazo con su motivo, o todo lo que hace falta para seguir.
 */
const preparar = async (accountId: string, crudo: unknown, medios: MediosDeWite): Promise<{ ok: true; p: Preparada } | { ok: false; r: Respuesta }> => {
  const puerta = await leerPuerta();
  if (!puertaAbiertaPara(puerta, accountId)) return { ok: false, r: rechazo('not_available') };
  const v = validarPeticion(crudo);
  if (!v.ok) return { ok: false, r: rechazo(v.motivo) };
  /* La URL que llega del cliente solo se acepta del Storage de Weë y de SU carpeta, y aguas abajo viaja REESCRITA. */
  const dir = direccionDeLaCuenta(v.peticion.sourceUrl, accountId);
  if (!dir.ok) return { ok: false, r: rechazo('needs_video') };
  const peticion = { ...v.peticion, sourceUrl: dir.url };

  const ref = referenciaDesdeUrlDeWee(peticion.sourceUrl);
  if (!ref || !esRutaDeOriginal(ref.objectKey, accountId)) return { ok: false, r: rechazo('needs_video') };

  const personaje = await resolverPersonaje(getFirestore(), accountId, peticion.characterId);
  if (!personaje) return { ok: false, r: rechazo('character_not_allowed') };
  if (personaje.permisos.visual !== 'permitido' || !personaje.referenciaVisual) return { ok: false, r: rechazo('character_without_reference') };

  /*
   * ANTES DE LANZAR FFMPEG (auditoría correctiva 2026-11-29, M4): cotizar es gratis y cada vez lanzaba la sonda (30 s)
   * y el filtro de escenas (60 s) sin cupo, en las mismas instancias que el vídeo de pago. Ahora, primero el archivo de
   * verdad —tipo y tamaño máximo, por sus metadatos, sin descargarlo— y después el cupo diario de sondas de la cuenta.
   */
  const defectoDelOriginal = await analizarOriginal(ref.objectKey);
  if (defectoDelOriginal) return { ok: false, r: rechazo(defectoDelOriginal) };
  if (!(await reservarSonda(accountId))) return { ok: false, r: rechazo('rate_limited', { code: 'RATE_LIMITED' }) };

  /*
   * El original, medido de verdad. SIN MEDIDA NO SE SIGUE (auditoría correctiva, ronda 1, M2): antes valía la duración
   * que declaraba la app, y el precio (WaveSpeed cobra por segundo) salía de un número que escribía el cliente. Si
   * FFmpeg no está o no puede leer el archivo, se rechaza antes de cotizar nada; no se cobra lo declarado.
   */
  const sonda = await medios.sondear(peticion.sourceUrl).catch(() => null);
  if (!sonda || typeof sonda.duracionSec !== 'number' || !Number.isFinite(sonda.duracionSec)) return { ok: false, r: rechazo('needs_video', { code: 'NOT_MEASURED' }) };
  const duracionSec = Math.round(sonda.duracionSec * 10) / 10;
  const fuera = duracionValida(duracionSec);
  if (fuera) return { ok: false, r: rechazo(fuera) };
  const rasgos: RasgosDelVideo = {
    ancho: sonda?.ancho, alto: sonda?.alto, fps: sonda?.fps, duracionSec,
    cambiosPorSegundo: sonda ? await medios.cambiosPorSegundo(peticion.sourceUrl, duracionSec).catch(() => undefined) : undefined,
  };

  /* El modo tiene que saberlo hacer quien transforma: nunca se cambia de modo a escondidas. */
  if (!MODOS_POR_PROVEEDOR[puerta.proveedor].includes(peticion.modo)) return { ok: false, r: rechazo('mode_unavailable') };
  /* Más de 15 s solo lo edita Seedance 2.5 (solo familia Seedance, dueño 2026-11-28): WaveSpeed se queda en 15 s. */
  if (puerta.proveedor === 'wavespeed' && duracionSec > DURACION_MAXIMA_SEEDANCE_20_SEC + 0.5) return { ok: false, r: rechazo('too_long') };
  if (puerta.proveedor === 'wavespeed') return prepararParaWaveSpeed(peticion, personaje, ref.objectKey, sonda, rasgos, duracionSec, puerta.modelo);

  /* El modelo, por la duración MEDIDA (dueño, 2026-11-28): hasta 15 s el de la puerta (Seedance 2.0); de más, Seedance 2.5. */
  const modelo = modeloDeEdicionPara(puerta.modelo, duracionSec);
  const modelId = SEEDANCE_MODEL_IDS[modelo];
  /* Sin tarifa oficial con vídeo de entrada para ese modelo no se cotiza: falla cerrada, nunca se inventa un precio. */
  if (!tieneTarifaDeEdicion(modelId)) return { ok: false, r: rechazo('price_pending') };
  /* Una sola resolución, antes del render: la del controlador, o la siguiente si la persona la pidió y existe. */
  const decision = decidirResolucion(rasgos, specOf(modelId).resolutions);
  if (peticion.resolucion && peticion.resolucion !== decision.resolucion) {
    if (peticion.resolucion !== decision.siguiente) return { ok: false, r: rechazo('resolution_unavailable') };
    decision.resolucion = peticion.resolucion;
    decision.motivos.push('pedida_por_la_persona');
  }

  const { settings } = await loadConfig();
  if (videoApagado(settings) && hayVideoReal()) return { ok: false, r: rechazo('video_disabled') };
  await loadCostOverrides();
  const activo = activoParaElOriginal(puerta, accountId, ref.objectKey);
  /* BytePlus empresarial: sin la verificación de la persona, Seedance rechazaría su cara. Se dice AL COTIZAR, sin cobrar. */
  if (!activo && activosConfigurados() && !(await grupoDeLaCuenta(accountId))) return { ok: false, r: rechazo('face_not_verified') };
  const normalizado = normalizeVideoRequest(peticionDeVideo(peticion, personaje.referenciaVisual, modelo, decision.resolucion, activo ?? peticion.sourceUrl), settings);
  const price = priceVideoRequest(normalizado, settings);
  return {
    ok: true,
    p: { peticion, personaje, objectKey: ref.objectKey, credits: price.credits, usd: price.usd, service: price.service, proveedor: 'seedance', modelId: normalizado.modelId, modelo, decision, sonda, rasgos, duracionSec, activo },
  };
};

/** El servicio del Credit Engine de cada modo (catálogo en credits/creditCosts.ts). */
export const SERVICIO_POR_MODO: Readonly<Record<PeticionDeWite['modo'], CreditService>> = Object.freeze({ cara: 'ai_identity_face', completo: 'ai_identity_full' });
/** El modelo de WaveSpeed de cada modo. */
export const MODELO_DE_WAVESPEED: Readonly<Record<PeticionDeWite['modo'], string>> = Object.freeze({ cara: MODELO_CARA, completo: MODELO_COMPLETO });

/**
 * WAVESPEED: el precio es el de su tarifa publicada por los segundos MEDIDOS del original (redondeados hacia arriba,
 * mínimo 3 s), pasado por la misma fórmula de Credits de todo Weë (`creditosDeUnCoste`: margen, modo y suelo del
 * catálogo). «cara» no tiene resolución que elegir (conserva la del original); «completo» va a 480p, la más barata.
 */
const prepararParaWaveSpeed = async (
  peticion: PeticionDeWite, personaje: PaqueteDeIdentidad, objectKey: string, sonda: SondaDeWite | null, rasgos: RasgosDelVideo,
  duracionSec: number, modelo: ModeloDeEdicion,
): Promise<{ ok: true; p: Preparada } | { ok: false; r: Respuesta }> => {
  const { settings } = await loadConfig();
  if (videoApagado(settings) && hayVideoReal()) return { ok: false, r: rechazo('video_disabled') };
  /* Con vídeo real en Weë pero sin la clave de WaveSpeed, no hay quien lo haga: se dice antes de cobrar nada. */
  if (!wavespeedAdapter.isConfigured() && hayVideoReal()) return { ok: false, r: rechazo('not_available') };
  if (peticion.resolucion) return { ok: false, r: rechazo('resolution_unavailable') };
  const decision: DecisionDeCalidad = peticion.modo === 'cara'
    ? { resolucion: 'fuente', preferidaPorElProducto: '480p', motivos: ['cara_conserva_la_resolucion_del_original'], siguiente: null }
    : { resolucion: '480p', preferidaPorElProducto: '480p', motivos: ['la_mas_barata_del_modelo'], siguiente: null };
  await loadCostOverrides();
  const modelId = MODELO_DE_WAVESPEED[peticion.modo];
  /* M-3: se reserva con HOLGURA_DE_MEDIDA_SEC de margen sobre lo medido (lo que sobre se devuelve al cerrar), para poder cobrar siempre 2× lo real. */
  const usd = costeDeWaveSpeed(modelId, duracionSec + HOLGURA_DE_MEDIDA_SEC, decision.resolucion === 'fuente' ? '480p' : decision.resolucion);
  const service = SERVICIO_POR_MODO[peticion.modo];
  return {
    ok: true,
    p: { peticion, personaje, objectKey, credits: creditosDeUnCoste(service, usd, settings), usd, service, proveedor: 'wavespeed', modelId, modelo, decision, sonda, rasgos, duracionSec, activo: null },
  };
};

/*
 * M-3 (auditoría ronda 1 M2 y ronda 2 M-3): WAVESPEED SE COBRA POR LO REAL Y NUNCA POR DEBAJO DE 2× SU COSTE.
 *   · La duración que vale es la MEDIDA por FFmpeg: la del original (sin ella no se cotiza: NOT_MEASURED) y, al terminar,
 *     la del resultado. Se factura la mayor de las dos (WaveSpeed cobra por segundo, redondeado hacia arriba, mínimo 3 s).
 *   · El coste real es el mayor entre lo que dice el adaptador y lo que sale de la duración medida.
 *   · Para poder cobrar 2× lo real sin pasarse de lo reservado (el Credit Engine nunca cobra más de lo apartado), la
 *     reserva lleva HOLGURA_DE_MEDIDA_SEC de margen sobre lo medido; lo que sobre se devuelve en el mismo cierre.
 *   · Si aun así lo real pidiera más que lo reservado, se cobra lo reservado (no se puede más sin otra cotización) y
 *     queda ALERTA en el registro y en el trabajo (`alertaDeCoste`), para revisarlo: nunca en silencio.
 */
export const HOLGURA_DE_MEDIDA_SEC = 1;
/** Los segundos que factura WaveSpeed: la mayor duración medida (original o resultado). Pura. */
export const segundosFacturables = (medidaOriginal: number, medidaResultado: number | null | undefined): number =>
  Math.max(medidaOriginal, typeof medidaResultado === 'number' && Number.isFinite(medidaResultado) && medidaResultado > 0 ? medidaResultado : 0);
/** Lo que se cobra de una reserva: 2× lo real (la fórmula de Credits), nunca más de lo reservado; y si no cabe, se dice. Pura. */
export const cobroDeLaReserva = (reservado: number, creditosReales: number): { cobrado: number; insuficiente: boolean } =>
  ({ cobrado: Math.min(reservado, creditosReales), insuficiente: creditosReales > reservado });
const alertarCoste = (jobId: string, requestId: string, reservado: number, creditosReales: number, costUSD: number) => {
  console.error('WITE: ALERTA de coste — lo real pide más Credits que la reserva', JSON.stringify({ jobId, requestId, reservado, creditosReales, costUSD }));
  return trabajos().doc(jobId).set({ alertaDeCoste: { reservado, creditosReales, costUSD, en: Date.now() } }, { merge: true })
    .catch((e) => console.error('WITE: no se pudo anotar la alerta de coste', jobId, sanitizeForLog(e, 200)));
};

/**
 * UN RENDER POR WAVESPEED, CON EL DINERO DE WEË: cupo → reserva → WEË AI ENGINE (que lo apunta en `aiGenerations` con
 * su coste) → cobro del consumo real (nunca más de lo reservado) → o reembolso exacto si algo falla. Es el mismo
 * patrón que la puerta del vídeo, sin duplicar el Credit Engine: solo lo llama. Devuelve la misma forma que
 * `porVideo`, así que el resto de WITE (audio original, material, calidad) no distingue de dónde vino.
 */
const transformarPorWaveSpeed = async (accountId: string, p: Preparada, jobId: string, sourceAssetId: string, medios: MediosDeWite): Promise<Respuesta> => {
  const { settings } = await loadConfig();
  const requestId = requestIdDelVideo(p.peticion.requestId);
  await limiter.reserve(accountId, { video: 1 }, settings.limits, requestId);
  await ensureAccount(accountId);
  const spend = await creditEngine.spendCredits({
    userId: accountId, service: p.service as CreditService, amount: p.credits, requestId,
    reason: 'Weë · Transformar identidad', source: 'weë-studio',
    meta: { model: p.modelId, estimatedUsd: p.usd, wite: { jobId, modo: p.peticion.modo, duracionSec: p.duracionSec } },
  });
  /* El trabajo es determinista por requestId: una reserva repetida aquí es otra invocación de lo mismo. No se paga dos veces. */
  if (spend.duplicate) throw new EngineError('DUPLICATE_REQUEST');
  const devolver = async (motivo: string) => {
    await creditEngine.refundCredits({ userId: accountId, requestId, reason: motivo, source: 'weë-studio' })
      .catch((e) => console.error('WITE: no se pudo reembolsar', requestId, sanitizeForLog(e, 200)));
    await firestoreLedger.settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: 0 })
      .catch((e) => console.error('WITE: no se pudo liquidar el libro', requestId, sanitizeForLog(e, 200)));
  };
  try {
    const result = await engine.generate({
      userId: accountId, experienceId: 'weels', goal: 'Transformar identidad', requestId, jobId,
      creditTransactionId: usageTransactionId(requestId),
      capability: 'video.reference',
      input: {
        video: p.peticion.sourceUrl, image: p.personaje.referenciaVisual, durationSec: p.duracionSec,
        resolution: p.decision.resolucion === 'fuente' ? '480p' : p.decision.resolucion, modo: p.peticion.modo,
      },
      /* Por su NOMBRE: WaveSpeed no está en ninguna cadena, y así nunca entra como respaldo de nada. */
      prefs: { allowedProviders: ['wavespeed'], modelId: p.modelId, durationSec: p.duracionSec },
    });
    if (result.demo) {
      /* Una muestra no se cobra: se devuelve la reserva entera y la persona puede mirarla, nunca publicarla. */
      await devolver('Reembolso por generación fallida');
      return { status: 'COMPLETED', url: result.output.url ?? null, assetId: null, durationSec: result.output.durationSec ?? null, credits: 0, demo: true, generationId: result.generationId };
    }
    /* Sin URL no hay entrega: no se cobra (ronda 2, L6). El catch de abajo devuelve la reserva entera. */
    if (!result.output.url) throw new EngineError('GENERATION_FAILED');
    /* El resultado, como material de la cuenta (lo retira WITE si consigue la versión con el audio original). */
    const material = await crearMaterialDesdeUrl({
      ownerAccountId: accountId, url: result.output.url, kind: 'video',
      ...(result.output.durationSec ? { durationSec: result.output.durationSec } : {}),
      provenance: { createdAt: Date.now(), generationId: result.generationId, requestId, jobId, provider: result.provider, model: result.modelId, capability: 'video.reference', sourceAssetIds: [sourceAssetId] },
      metadata: { experiencia: 'weels', wite: 'intermedio' },
    }).catch((e) => { console.error('WITE: no se pudo crear la ficha del resultado', jobId, sanitizeForLog(e, 200)); return null; });
    /* M-3: la duración REAL del resultado, medida; se factura la mayor medida, y el coste real es el mayor de los dos cálculos. */
    const medidaDelResultado = await medios.sondear(result.output.url).then((s) => s?.duracionSec ?? null).catch(() => null);
    const facturables = segundosFacturables(p.duracionSec, medidaDelResultado);
    const costeReal = Math.max(Number(result.costUSD) || 0, costeDeWaveSpeed(p.modelId, facturables, p.decision.resolucion === 'fuente' ? '480p' : p.decision.resolucion));
    const { cobrado, insuficiente } = cobroDeLaReserva(spend.amount, creditosDeUnCoste(p.service as CreditService, costeReal, settings));
    if (insuficiente) await alertarCoste(jobId, requestId, spend.amount, creditosDeUnCoste(p.service as CreditService, costeReal, settings), costeReal);
    await creditEngine.completeCredits({ userId: accountId, requestId, ...(cobrado !== spend.amount ? { finalAmount: cobrado } : {}), meta: { generationId: result.generationId, videoUrl: result.output.url, costeRealUsd: costeReal, segundosFacturados: facturables, medidaDelResultadoSec: medidaDelResultado } });
    await firestoreLedger.settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: cobrado })
      .catch((e) => console.error('WITE: no se pudo liquidar el libro', requestId, sanitizeForLog(e, 200)));
    return {
      status: 'COMPLETED', url: result.output.url ?? null, assetId: material?.assetId ?? null, durationSec: result.output.durationSec ?? null,
      credits: cobrado, ...(cobrado !== spend.amount ? { reserved: spend.amount } : {}), demo: false, generationId: result.generationId,
    };
  } catch (error) {
    await devolver('Weë · la transformación no se pudo hacer');
    throw error;
  }
};

const avanzar = async (jobId: string, a: EstadoDeWite, extra: Respuesta = {}): Promise<boolean> => {
  const ref = trabajos().doc(jobId);
  return getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const de = snap.data()?.status as EstadoDeWite | undefined;
    if (!de || !puedePasar(de, a)) return false;
    const at = Date.now();
    tx.update(ref, { status: a, updatedAt: at, [`timestamps.${a}`]: at, ...extra });
    return true;
  });
};

const fallar = async (jobId: string, code: string, reason?: string): Promise<void> => {
  await avanzar(jobId, 'FAILED', { error: { code, ...(reason ? { reason } : {}) } }).catch((e) => console.error('WITE: no se pudo marcar el fallo', jobId, sanitizeForLog(e, 200)));
};

/** Lo que dice un error de la puerta del vídeo (HttpsError con `details.code`), sin texto interno. */
const codigoDelError = (e: unknown): { code: string; reason?: string } => {
  const d = (e as { details?: Record<string, unknown> })?.details;
  const code = typeof d?.code === 'string' ? d.code : e instanceof EngineError ? e.code : 'GENERATION_FAILED';
  const reason = typeof d?.reason === 'string' ? d.reason : undefined;
  return { code, ...(reason ? { reason } : {}) };
};

/**
 * EL CUPO DE SONDAS DE FFMPEG (auditoría correctiva 2026-11-29, M4): cuántas veces al día una cuenta puede hacer que
 * Weë mida un original (cotizar y ejecutar, gratis los dos hasta reservar). Un flujo normal gasta dos (cotizar +
 * ejecutar), así que 30 dan para 15 transformaciones, más que el cupo diario de vídeo. Vive en el mismo documento del
 * día que los límites del motor (`aiRateLimits/{cuenta}_{día}`, campo `witeSondas`), en una transacción: el limitador
 * del motor escribe con `merge` y solo lee sus modalidades, así que no se pisan. No toca el Credit Engine.
 */
export const SONDAS_POR_CUENTA_Y_DIA = 30;
export const quedaSonda = (usadas: unknown, tope: number = SONDAS_POR_CUENTA_Y_DIA): boolean => {
  const n = Number(usadas);
  return !(Number.isFinite(n) && n >= tope);
};
const reservarSonda = async (accountId: string, dia: string = new Date().toISOString().slice(0, 10)): Promise<boolean> => {
  const db = getFirestore();
  const ref = db.collection('aiRateLimits').doc(`${accountId}_${dia}`);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const usadas = Number(snap.get('witeSondas') || 0);
    if (!quedaSonda(usadas)) return false;
    tx.set(ref, { userId: accountId, day: dia, witeSondas: usadas + 1, updatedAt: Timestamp.now() }, { merge: true });
    return true;
  });
};

/** Comprobación real del original en el Storage de Weë: que existe, que es vídeo y que no pasa del límite oficial. */
const analizarOriginal = async (objectKey: string): Promise<string | null> => {
  try {
    const [meta] = await storageBucket().file(objectKey).getMetadata();
    const tipo = typeof meta.contentType === 'string' ? meta.contentType : '';
    const bytes = Number(meta.size);
    if (!/^video\/(mp4|quicktime)$/.test(tipo)) return 'bad_format';
    if (!Number.isFinite(bytes) || bytes <= 0 || bytes > BYTES_MAXIMOS) return 'too_big';
    return null;
  } catch {
    return 'needs_video';
  }
};

/** El material del resultado final: determinista, como el del original (repetir nunca crea dos fichas). */
export const idDelResultado = (accountId: string, requestId: string): string => `asset_wite_out_${huellaDeCuentaWite(accountId)}_${requestId.replace(/[^A-Za-z0-9]/g, '').slice(0, 64)}`;

const ejecutar = async (accountId: string, crudo: unknown, ctx: ContextoDeWite): Promise<Respuesta> => {
  const medios = ctx.medios ?? mediosDeWee();
  const prep = await preparar(accountId, crudo, medios);
  if (!prep.ok) return prep.r;
  const { peticion, personaje, objectKey, credits, modelId, modelo, decision, sonda, rasgos, duracionSec, activo, proveedor } = prep.p;
  /* Se ejecuta por lo que se enseñó: si el precio cambió, no se reserva nada y se vuelve a cotizar. */
  if (Number((crudo as Respuesta).creditosCotizados) !== credits) return rechazo('price_changed', { credits });

  const jobId = idDelTrabajo(accountId, peticion.requestId);
  const ref = trabajos().doc(jobId);
  const at = Date.now();
  const creado = await getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return snap.data() as Respuesta;
    tx.create(ref, {
      jobId,
      accountId,
      requestId: peticion.requestId,
      /* M3 (ronda 2): el requestId de su reserva, para que el barrido sepa qué dinero retiene este trabajo (wite/barrido.ts). */
      creditRequestId: requestIdDelVideo(peticion.requestId),
      experiencia: 'weels',
      sourceUrl: peticion.sourceUrl,
      sourceDurationSec: duracionSec,
      sourceAssetId: null,
      characterId: personaje.characterId,
      characterOwnerId: personaje.ownerAccountId,
      characterVersion: personaje.version,
      provider: proveedor,
      model: proveedor === 'seedance' ? modelo : modelId,
      modelVersion: modelId,
      transformacion: { modo: peticion.modo === 'cara' ? 'face_swap' : 'full_character_replacement', modoVisible: peticion.modo, sujeto: peticion.sujeto, cambiarRopa: peticion.cambiarRopa },
      audio: { modo: peticion.audio },
      /* Lo que se midió y lo que se decidió con ello: una resolución, antes del render. */
      analisis: {
        medido: !!sonda, ancho: rasgos.ancho ?? null, alto: rasgos.alto ?? null, fps: rasgos.fps ?? null, duracionSec,
        cambiosPorSegundo: rasgos.cambiosPorSegundo ?? null, conSonido: sonda?.conSonido ?? null, codec: sonda?.video ?? null,
      },
      calidadDecidida: { resolucion: decision.resolucion, preferida: decision.preferidaPorElProducto, motivos: decision.motivos, siguiente: decision.siguiente },
      /* Consentimiento y permisos, registrados por separado y con su momento. */
      /* Consentimiento de la persona en Weë + el activo de persona real que BytePlus verificó (si se usó). */
      consentimiento: { ...peticion.consentimiento, at, activoDePersonaReal: activo },
      permisos: { visual: personaje.permisos.visual, voz: personaje.permisos.voz },
      estimatedCredits: credits,
      reservedCredits: null,
      actualCredits: null,
      status: 'QUEUED',
      decision: 'pendiente',
      outputAssetId: null,
      outputUrl: null,
      intermediateAssetId: null,
      demo: false,
      calidad: null,
      error: null,
      createdAt: at,
      updatedAt: at,
      timestamps: { QUEUED: at },
    });
    return null;
  });

  if (creado) {
    /* Un requestId que ya usó OTRA cuenta no toca ese trabajo (ni lo cierra, ni dice cómo va): ronda 1, L5. */
    if (!esDeLaCuenta(creado, accountId)) return rechazo('bad_request');
    /* La misma petición otra vez: nunca un segundo trabajo. Si se quedó sin desenlace más allá de la vida de la puerta, se cierra. */
    const estado = creado.status as EstadoDeWite;
    if (!esTerminal(estado) && Date.now() - Number(creado.updatedAt ?? 0) > ctx.plazoMs) {
      await fallar(jobId, 'TIMEOUT', 'abandoned');
      return { status: 'FAILED', jobId, reason: 'abandoned' };
    }
    return { status: esTerminal(estado) ? estado : 'IN_PROGRESS', jobId, duplicate: true };
  }

  /* ANALYZING: el archivo de verdad y su ficha. El original se conserva tal cual; la ficha es idempotente. */
  if (!(await avanzar(jobId, 'ANALYZING'))) return { status: 'CANCELLED', jobId };
  const defecto = await analizarOriginal(objectKey);
  if (defecto) {
    await fallar(jobId, 'INVALID_REQUEST', defecto);
    return { status: 'FAILED', jobId, reason: defecto };
  }
  const original = await crearMaterialDesdeUrl({
    ownerAccountId: accountId,
    assetId: idDelOriginal(accountId, peticion.requestId),
    url: peticion.sourceUrl,
    kind: 'video',
    durationSec: duracionSec,
    ...(sonda?.ancho ? { width: sonda.ancho } : {}),
    ...(sonda?.alto ? { height: sonda.alto } : {}),
    provenance: { createdAt: at },
    metadata: { experiencia: 'weels', wite: 'original' },
  }).catch((e) => { console.error('WITE: no se pudo crear la ficha del original', jobId, sanitizeForLog(e, 200)); return null; });
  if (!original) {
    await fallar(jobId, 'GENERATION_FAILED', 'source_not_registered');
    return { status: 'FAILED', jobId, reason: 'source_not_registered' };
  }

  /* TRANSFORMING: por la puerta del vídeo, UN render. Si alguien canceló mientras se analizaba, aquí se para, antes de cualquier cobro. */
  if (!(await avanzar(jobId, 'TRANSFORMING', { sourceAssetId: original.assetId }))) return { status: 'CANCELLED', jobId };
  /*
   * BYTEPLUS EMPRESARIAL: el vídeo de la persona entra como activo de SU grupo verificado y el retrato del personaje
   * como activo virtual (`wite/verificacion.ts`). Todo ANTES de la puerta del vídeo: si BytePlus no los acepta, no se
   * ha reservado ni un Credit. Un activo apuntado a mano en la puerta sigue mandando.
   */
  let activoDelVideo = activo;
  let referencia = personaje.referenciaVisual as string;
  if (proveedor === 'seedance' && !activo) {
    const activos = await activosParaElVideo(accountId, peticion.sourceUrl, `wite-${peticion.requestId.slice(-40)}`, { characterId: personaje.characterId, referenciaVisual: referencia });
    if (activos && !activos.ok) {
      await fallar(jobId, 'NOT_AVAILABLE', activos.motivo);
      return { status: 'FAILED', jobId, reason: activos.motivo };
    }
    if (activos) {
      activoDelVideo = activos.video;
      referencia = activos.personaje;
      await ref.update({ 'consentimiento.activoDePersonaReal': activos.video, activoDelPersonaje: activos.personaje }).catch(() => undefined);
    }
  }
  const video = peticionDeVideo(peticion, referencia, modelo, decision.resolucion, activoDelVideo ?? peticion.sourceUrl);
  const activosAutorizados = [activoDelVideo, referencia].filter((a): a is string => typeof a === 'string' && a.startsWith('asset://'));
  let resultado: Respuesta;
  try {
    resultado = proveedor === 'wavespeed' ? await transformarPorWaveSpeed(accountId, prep.p, jobId, original.assetId, medios) : (await ctx.porVideo({
      prompt: video.prompt,
      requestId: requestIdDelVideo(peticion.requestId),
      references: { images: video.references?.images, videos: video.references?.videos },
      mode: 'edit',
      model: modelo,
      resolution: decision.resolucion,
      generateAudio: false,
    }, { activosDePersonaReal: activosAutorizados })) as Respuesta;
  } catch (e) {
    /* La puerta ya devolvió los Credits si el fallo era suyo o del proveedor; aquí solo se cuenta. */
    const { code, reason } = codigoDelError(e);
    await fallar(jobId, code, reason);
    return { status: 'FAILED', jobId, code, ...(reason ? { reason } : {}) };
  }
  if (resultado.status !== 'COMPLETED') {
    /* Hoy `video.reference` no va por el Core, así que no hay aceptación asíncrona; si un día la hay, no se finge un final. */
    await fallar(jobId, 'NOT_AVAILABLE', 'async_not_supported');
    return { status: 'FAILED', jobId, reason: 'async_not_supported' };
  }

  /*
   * EL AUDIO ORIGINAL, CON FFMPEG. La imagen de Seedance + la pista del original, sin reencodar la imagen si ya es
   * H.264. Ese archivo es la vista previa Y lo que se publica: no hay un segundo render. El vídeo intermedio (mudo)
   * se retira para que no aparezcan dos en «Mis creaciones». Si FFmpeg no puede, se entrega el intermedio y se avisa.
   */
  const avisosExtra: string[] = [];
  const metadataDelResultado = { experiencia: 'weels', sintetico: true, transformacion: peticion.modo === 'cara' ? 'face_swap' : 'identity_replacement', personaje: personaje.characterId, resolucion: decision.resolucion };
  let salida = { url: (resultado.url as string | null) ?? null, assetId: (resultado.assetId as string | null) ?? null, durationSec: (resultado.durationSec as number | null) ?? null };
  if (resultado.demo !== true && typeof resultado.url === 'string') {
    const sondaDelResultado = await medios.sondear(resultado.url).catch(() => null);
    const bytes = await medios.remezclar(resultado.url, peticion.sourceUrl, sondaDelResultado?.video === 'h264').catch(() => null);
    if (bytes) {
      try {
        const url = await saveGeneratedFile(accountId, bytes, 'video/mp4', `wite-${peticion.requestId.slice(-24)}`);
        const final = await crearMaterialDesdeUrl({
          ownerAccountId: accountId,
          assetId: idDelResultado(accountId, peticion.requestId),
          url,
          kind: 'video',
          ...(sondaDelResultado?.duracionSec !== undefined ? { durationSec: sondaDelResultado.duracionSec } : {}),
          provenance: {
            createdAt: Date.now(), jobId, requestId: requestIdDelVideo(peticion.requestId), provider: proveedor, model: modelId, capability: 'video.reference',
            ...(typeof resultado.generationId === 'string' ? { generationId: resultado.generationId } : {}),
            sourceAssetIds: [original.assetId],
          },
          metadata: metadataDelResultado,
        });
        if (final) {
          if (typeof resultado.assetId === 'string') await retirarMaterial(accountId, resultado.assetId).catch(() => undefined);
          salida = { url, assetId: final.assetId, durationSec: final.durationSec ?? salida.durationSec };
        } else {
          avisosExtra.push('sin_audio_original');
        }
      } catch (e) {
        console.error('WITE: no se pudo guardar el resultado con su audio', jobId, sanitizeForLog(e, 200));
        avisosExtra.push('sin_audio_original');
      }
    } else if (sonda?.conSonido !== false) {
      avisosExtra.push('sin_audio_original');
    }
  }
  if (salida.assetId && salida.assetId === resultado.assetId) {
    await anotarOrigenDelDerivado(accountId, salida.assetId, { sourceAssetIds: [original.assetId], jobId, metadata: metadataDelResultado })
      .catch((e) => console.error('WITE: no se pudo anotar el linaje', jobId, sanitizeForLog(e, 200)));
  }

  /* QUALITY_CHECK: lo medible. Lo demás lo revisa la persona antes de publicar. */
  const informe = revisarResultado({ ...salida, demo: resultado.demo === true }, duracionSec);
  informe.avisos.push(...avisosExtra);
  await avanzar(jobId, 'QUALITY_CHECK', { calidad: informe });
  if (!informe.ok && !informe.demo) {
    await fallar(jobId, 'GENERATION_FAILED', informe.avisos.join(','));
    return { status: 'FAILED', jobId, reason: informe.avisos.join(',') };
  }
  await avanzar(jobId, 'COMPLETED', {
    outputAssetId: salida.assetId,
    outputUrl: salida.url,
    intermediateAssetId: salida.assetId !== resultado.assetId ? (resultado.assetId ?? null) : null,
    demo: informe.demo,
    /* Lo cobrado de verdad (consumo real, nunca más de lo reservado) y lo que se llegó a reservar. */
    actualCredits: typeof resultado.credits === 'number' ? resultado.credits : null,
    reservedCredits: typeof resultado.reserved === 'number' ? resultado.reserved : credits,
    generationId: resultado.generationId ?? null,
  });
  return { status: 'COMPLETED', jobId, demo: informe.demo };
};

/* ── «TRANSFORMA TU FOTO» ─────────────────────────────────────────────────────
 *
 * La misma puerta, el mismo personaje, el mismo consentimiento y el mismo trabajo que el vídeo, con otra entrada: una
 * foto en `identity-sources`. La hace el WEË AI ENGINE con `image.edit` (la foto + el retrato del personaje) y el
 * modelo que diga la puerta (`modeloDeFoto`, por defecto Nano Banana 2). Es síncrona: tarda segundos, no minutos.
 * Precio: el de imagen de todo Weë (`priceImage`, tarifa oficial del modelo), reservado antes y cobrado por lo que
 * costó, nunca más; si falla, se devuelve entero.
 */
/**
 * UNA IMAGEN DE WITE, por el motor: lo común a «Transforma tu foto» y a «Entra en la escena». Cada una prepara su
 * plan (qué foto, qué instrucción, qué referencias, qué precio) y esto hace el resto con el mismo trabajo, el mismo
 * dinero y la misma revisión.
 */
interface PlanDeImagen {
  tipo: 'foto' | 'escena';
  requestId: string; sourceUrl: string; objectKey: string;
  credits: number; usd: number; service: string; modelId: string;
  prompt: string; referencias: string[];
  personaje: PaqueteDeIdentidad | null;
  /** Lo que queda escrito en el trabajo para entender qué se hizo (sin texto libre de la persona). */
  transformacion: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

const precioDeImagen = async (modelId: string, referencias: number) => {
  const { settings } = await loadConfig();
  await loadCostOverrides();
  return priceImage({ capability: 'image.edit', modelId, references: referencias, count: 1 }, settings);
};

const prepararFoto = async (accountId: string, crudo: unknown): Promise<{ ok: true; p: PlanDeImagen } | { ok: false; r: Respuesta }> => {
  const puerta = await leerPuerta();
  if (!puertaAbiertaPara(puerta, accountId)) return { ok: false, r: rechazo('not_available') };
  const v = validarPeticion(crudo);
  if (!v.ok) return { ok: false, r: rechazo(v.motivo) };
  if (v.peticion.tipo !== 'foto') return { ok: false, r: rechazo('bad_request') };
  const dir = direccionDeLaCuenta(v.peticion.sourceUrl, accountId);
  if (!dir.ok) return { ok: false, r: rechazo('needs_photo') };
  const peticion = { ...v.peticion, sourceUrl: dir.url };
  const ref = referenciaDesdeUrlDeWee(peticion.sourceUrl);
  if (!ref || !esRutaDeOriginal(ref.objectKey, accountId)) return { ok: false, r: rechazo('needs_photo') };
  const personaje = await resolverPersonaje(getFirestore(), accountId, peticion.characterId);
  if (!personaje) return { ok: false, r: rechazo('character_not_allowed') };
  if (personaje.permisos.visual !== 'permitido' || !personaje.referenciaVisual) return { ok: false, r: rechazo('character_without_reference') };
  const price = await precioDeImagen(puerta.modeloDeFoto, 2);
  return {
    ok: true,
    p: {
      tipo: 'foto', requestId: peticion.requestId, sourceUrl: peticion.sourceUrl, objectKey: ref.objectKey,
      credits: price.credits, usd: price.usd, service: price.service, modelId: price.model,
      prompt: promptDeSustitucionEnFoto(peticion.sujeto, peticion.modo, peticion.cambiarRopa), referencias: [personaje.referenciaVisual],
      personaje,
      transformacion: { modo: peticion.modo === 'cara' ? 'face_swap' : 'full_character_replacement', modoVisible: peticion.modo, sujeto: peticion.sujeto, cambiarRopa: peticion.cambiarRopa },
      metadata: { transformacion: peticion.modo === 'cara' ? 'face_swap' : 'identity_replacement', personaje: personaje.characterId },
    },
  };
};

/**
 * «ENTRA EN LA ESCENA»: el selfie de la persona + una escena y, si quiere, una figura histórica del catálogo cerrado
 * (`wite/escenas.ts`). No hace falta personaje: la cara es la suya, con su consentimiento.
 */
const prepararEscena = async (accountId: string, crudo: unknown): Promise<{ ok: true; p: PlanDeImagen } | { ok: false; r: Respuesta }> => {
  const puerta = await leerPuerta();
  if (!puertaAbiertaPara(puerta, accountId)) return { ok: false, r: rechazo('not_available') };
  const v = validarEscena(crudo, (id) => !!escenaPorId(id), (id) => !!figuraPorId(id));
  if (!v.ok) return { ok: false, r: rechazo(v.motivo) };
  const dir = direccionDeLaCuenta(v.peticion.sourceUrl, accountId);
  if (!dir.ok) return { ok: false, r: rechazo('needs_photo') };
  const peticion = { ...v.peticion, sourceUrl: dir.url };
  const ref = referenciaDesdeUrlDeWee(peticion.sourceUrl);
  if (!ref || !esRutaDeOriginal(ref.objectKey, accountId)) return { ok: false, r: rechazo('needs_photo') };
  const escena = escenaPorId(peticion.escenaId) as NonNullable<ReturnType<typeof escenaPorId>>;
  const figura = peticion.figuraId ? figuraPorId(peticion.figuraId) : undefined;
  const price = await precioDeImagen(puerta.modeloDeFoto, 1);
  return {
    ok: true,
    p: {
      tipo: 'escena', requestId: peticion.requestId, sourceUrl: peticion.sourceUrl, objectKey: ref.objectKey,
      credits: price.credits, usd: price.usd, service: price.service, modelId: price.model,
      prompt: promptDeEscena(escena.descripcion, figura?.descripcion), referencias: [],
      personaje: null,
      transformacion: { modo: 'escena', escenaId: escena.id, figuraId: figura?.id ?? null },
      metadata: { transformacion: 'escena', escena: escena.id, figura: figura?.id ?? null, recreacionHistorica: !!figura },
    },
  };
};

/** La foto de verdad en el Storage de Weë: que existe, que es una foto y que no pasa del límite. */
const analizarFoto = async (objectKey: string): Promise<{ defecto: string | null; tipo?: string }> => {
  try {
    const [meta] = await storageBucket().file(objectKey).getMetadata();
    const tipo = typeof meta.contentType === 'string' ? meta.contentType : '';
    const bytes = Number(meta.size);
    if (!FORMATO_DE_FOTO.test(tipo)) return { defecto: 'bad_format' };
    if (!Number.isFinite(bytes) || bytes <= 0 || bytes > BYTES_MAXIMOS_DE_FOTO) return { defecto: 'too_big' };
    return { defecto: null, tipo };
  } catch {
    return { defecto: 'needs_photo' };
  }
};

/** Cobrar lo real (nunca más de lo reservado) o devolverlo todo: el mismo cierre para imagen y animación. */
const cerrarDinero = async (accountId: string, requestId: string, service: string, spend: { amount: number }, costUSD: number, meta: Record<string, unknown>) => {
  const { settings } = await loadConfig();
  const reales = creditosDeUnCoste(service as CreditService, costUSD, settings);
  const { cobrado, insuficiente } = cobroDeLaReserva(spend.amount, reales);
  /* M-3: si lo real no cabe en lo reservado, se cobra lo reservado y queda la alerta (nunca en silencio). */
  if (insuficiente) console.error('WITE: ALERTA de coste — lo real pide más Credits que la reserva', JSON.stringify({ requestId, reservado: spend.amount, creditosReales: reales, costUSD }));
  await creditEngine.completeCredits({ userId: accountId, requestId, ...(cobrado !== spend.amount ? { finalAmount: cobrado } : {}), meta });
  await firestoreLedger.settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: cobrado })
    .catch((e) => console.error('WITE: no se pudo liquidar el libro', requestId, sanitizeForLog(e, 200)));
  return cobrado;
};
const devolverDinero = async (accountId: string, requestId: string, motivo: string) => {
  await creditEngine.refundCredits({ userId: accountId, requestId, reason: motivo, source: 'weë-studio' })
    .catch((e) => console.error('WITE: no se pudo reembolsar', requestId, sanitizeForLog(e, 200)));
  await firestoreLedger.settle({ creditTransactionId: usageTransactionId(requestId), finalAmount: 0 })
    .catch((e) => console.error('WITE: no se pudo liquidar el libro', requestId, sanitizeForLog(e, 200)));
};

const ejecutarImagen = async (accountId: string, plan: PlanDeImagen, cotizados: unknown): Promise<Respuesta> => {
  const { requestId: req, credits, usd, service, modelId, personaje } = plan;
  if (Number(cotizados) !== credits) return rechazo('price_changed', { credits });

  const jobId = idDelTrabajo(accountId, req);
  const ref = trabajos().doc(jobId);
  const at = Date.now();
  const creado = await getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return snap.data() as Respuesta;
    tx.create(ref, {
      jobId, accountId, requestId: req, creditRequestId: requestIdDelVideo(req), experiencia: 'weels', tipo: plan.tipo,
      sourceUrl: plan.sourceUrl, sourceDurationSec: 0, sourceAssetId: null,
      characterId: personaje?.characterId ?? null, characterOwnerId: personaje?.ownerAccountId ?? null, characterVersion: personaje?.version ?? null,
      provider: 'motor', model: modelId, modelVersion: modelId,
      transformacion: plan.transformacion,
      consentimiento: { soyLaPersonaTransformada: true, losDemasNoSeModifican: plan.tipo === 'foto', at, activoDePersonaReal: null },
      permisos: personaje ? { visual: personaje.permisos.visual, voz: personaje.permisos.voz } : null,
      estimatedCredits: credits, reservedCredits: null, actualCredits: null,
      status: 'QUEUED', decision: 'pendiente', outputAssetId: null, outputUrl: null, intermediateAssetId: null,
      demo: false, calidad: null, error: null, createdAt: at, updatedAt: at, timestamps: { QUEUED: at },
    });
    return null;
  });
  if (creado) {
    if (!esDeLaCuenta(creado, accountId)) return rechazo('bad_request');
    const estado = creado.status as EstadoDeWite;
    return { status: esTerminal(estado) ? estado : 'IN_PROGRESS', jobId, duplicate: true };
  }

  if (!(await avanzar(jobId, 'ANALYZING'))) return { status: 'CANCELLED', jobId };
  const { defecto, tipo } = await analizarFoto(plan.objectKey);
  if (defecto) {
    await fallar(jobId, 'INVALID_REQUEST', defecto);
    return { status: 'FAILED', jobId, reason: defecto };
  }
  const original = await crearMaterialDesdeUrl({
    ownerAccountId: accountId, assetId: idDelOriginal(accountId, req), url: plan.sourceUrl, kind: 'image',
    ...(tipo ? { mimeType: tipo } : {}),
    provenance: { createdAt: at }, metadata: { experiencia: 'weels', wite: 'original', tipo: plan.tipo },
  }).catch((e) => { console.error('WITE imagen: no se pudo crear la ficha del original', jobId, sanitizeForLog(e, 200)); return null; });
  if (!original) {
    await fallar(jobId, 'GENERATION_FAILED', 'source_not_registered');
    return { status: 'FAILED', jobId, reason: 'source_not_registered' };
  }

  if (!(await avanzar(jobId, 'TRANSFORMING', { sourceAssetId: original.assetId }))) return { status: 'CANCELLED', jobId };
  const { settings } = await loadConfig();
  const requestId = requestIdDelVideo(req);
  let salida: { url: string | null; assetId: string | null; demo: boolean; cobrado: number; reservado: number; generationId: string | null };
  try {
    await limiter.reserve(accountId, { image: 1 }, settings.limits, requestId);
    await ensureAccount(accountId);
    const spend = await creditEngine.spendCredits({
      userId: accountId, service: service as CreditService, amount: credits, requestId,
      reason: 'Weë · Transformar identidad', source: 'weë-studio',
      meta: { model: modelId, estimatedUsd: usd, wite: { jobId, tipo: plan.tipo } },
    });
    if (spend.duplicate) throw new EngineError('DUPLICATE_REQUEST');
    try {
      const result = await engine.generate({
        userId: accountId, experienceId: 'weels', goal: plan.tipo === 'escena' ? 'Entra en la escena' : 'Transformar identidad en una foto', requestId, jobId,
        creditTransactionId: usageTransactionId(requestId),
        capability: 'image.edit',
        input: { prompt: plan.prompt, imageUrl: plan.sourceUrl, ...(plan.referencias.length ? { imageUrls: plan.referencias } : {}), count: 1 },
        /* El modelo Y su proveedor, por su nombre: con BytePlus la foto la hace Seedream, nunca otro a escondidas. */
        prefs: { modelId, ...(proveedorDelModeloDeFoto(modelId) ? { allowedProviders: [proveedorDelModeloDeFoto(modelId) as string] } : {}) },
      });
      const url = result.output.url ?? result.output.urls?.[0] ?? null;
      if (result.demo) {
        await devolverDinero(accountId, requestId, 'Reembolso por generación fallida');
        salida = { url, assetId: null, demo: true, cobrado: 0, reservado: spend.amount, generationId: result.generationId };
      } else {
        /* Ronda 2 (L6): sin URL no hay entrega, así que no se cobra: el catch de abajo devuelve la reserva entera. */
        if (!url) throw new EngineError('GENERATION_FAILED');
        const final = url ? await crearMaterialDesdeUrl({
          ownerAccountId: accountId, assetId: idDelResultado(accountId, req), url, kind: 'image',
          provenance: { createdAt: Date.now(), jobId, requestId, generationId: result.generationId, provider: result.provider, model: result.modelId, capability: 'image.edit', sourceAssetIds: [original.assetId] },
          metadata: { experiencia: 'weels', sintetico: true, tipo: plan.tipo, ...plan.metadata },
        }).catch((e) => { console.error('WITE imagen: no se pudo crear la ficha del resultado', jobId, sanitizeForLog(e, 200)); return null; }) : null;
        const cobrado = await cerrarDinero(accountId, requestId, service, spend, result.costUSD, { generationId: result.generationId, imageUrl: url });
        salida = { url, assetId: final?.assetId ?? null, demo: false, cobrado, reservado: spend.amount, generationId: result.generationId };
      }
    } catch (error) {
      await devolverDinero(accountId, requestId, 'Weë · la transformación no se pudo hacer');
      throw error;
    }
  } catch (e) {
    const { code, reason } = codigoDelError(e);
    await fallar(jobId, code, reason);
    return { status: 'FAILED', jobId, code, ...(reason ? { reason } : {}) };
  }

  const informe = revisarResultado({ url: salida.url, assetId: salida.assetId, demo: salida.demo }, 0);
  await avanzar(jobId, 'QUALITY_CHECK', { calidad: informe });
  if (!informe.ok && !informe.demo) {
    await fallar(jobId, 'GENERATION_FAILED', informe.avisos.join(','));
    return { status: 'FAILED', jobId, reason: informe.avisos.join(',') };
  }
  await avanzar(jobId, 'COMPLETED', {
    outputAssetId: salida.assetId, outputUrl: salida.url, demo: informe.demo,
    actualCredits: salida.cobrado, reservedCredits: salida.reservado, generationId: salida.generationId,
  });
  return { status: 'COMPLETED', jobId, demo: informe.demo };
};

/* ── «ANIMAR» ────────────────────────────────────────────────────────────────
 *
 * Una foto de WITE ya terminada (transformada o de una escena), real y de la propia cuenta, se convierte en un clip de
 * 5 s. La hace WaveSpeed (MiniMax H3 imagen→vídeo, `engine/providers/wavespeed.ts`), pedido por su nombre como todo lo
 * de WITE: Seedance rechazaría la cara real de la persona. Es un trabajo nuevo de `identityTransformJobs` (tipo
 * «animacion») con su propia reserva, cobro y revisión; publicarlo sigue siendo decisión de la persona.
 */
interface PlanDeAnimacion {
  requestId: string; fuente: Respuesta; fuenteJobId: string; credits: number; usd: number;
  /** Quién anima: con BytePlus (por defecto), Seedance imagen→vídeo; con WaveSpeed, MiniMax H3. */
  proveedor: ProveedorDeWite; modelId: string;
  /** Solo con Seedance: la petición ya normalizada (la misma que se cotizó es la que se manda). */
  seedance: NormalizedVideo | null;
}

/** La petición de «Animar» con Seedance: la foto como primer cuadro, 480p, 5 s, sin audio generado. */
export const peticionDeAnimacionSeedance = (fotoUrl: string, conFigura: boolean, modelo: ModeloDeEdicion): VideoRequest => ({
  prompt: promptDeAnimacion(conFigura),
  inputImage: fotoUrl,
  durationSec: SEGUNDOS_DE_ANIMACION,
  resolution: '480p',
  aspectRatio: '9:16',
  model: modelo,
  generateAudio: false,
});

const prepararAnimacion = async (accountId: string, d: Respuesta): Promise<{ ok: true; p: PlanDeAnimacion } | { ok: false; r: Respuesta }> => {
  const puerta = await leerPuerta();
  if (!puertaAbiertaPara(puerta, accountId)) return { ok: false, r: rechazo('not_available') };
  if (typeof d.requestId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(d.requestId)) return { ok: false, r: rechazo('bad_request') };
  if (typeof d.jobId !== 'string' || !FORMA_DE_JOB_ID.test(d.jobId)) return { ok: false, r: rechazo('bad_request') };
  const snap = await trabajos().doc(d.jobId).get();
  const fuente = snap.data() as Respuesta | undefined;
  if (!fuente || fuente.accountId !== accountId) return { ok: false, r: rechazo('not_found') };
  if (!(TIPOS_ANIMABLES as readonly string[]).includes(String(fuente.tipo)) || fuente.status !== 'COMPLETED' || typeof fuente.outputUrl !== 'string') return { ok: false, r: rechazo('not_animatable') };
  if (fuente.demo === true) return { ok: false, r: rechazo('demo_not_publishable') };
  const { settings } = await loadConfig();
  if (videoApagado(settings) && hayVideoReal()) return { ok: false, r: rechazo('video_disabled') };
  await loadCostOverrides();
  if (puerta.proveedor === 'seedance') {
    /* BytePlus: la tarifa oficial de Seedance de ESA petición (la misma normalización que se enviará). */
    const conFigura = !!(fuente.transformacion as Record<string, unknown> | undefined)?.figuraId;
    const seedance = normalizeVideoRequest(peticionDeAnimacionSeedance(fuente.outputUrl as string, conFigura, puerta.modelo), settings);
    const usd = priceVideoRequest(seedance, settings).usd;
    return { ok: true, p: { requestId: d.requestId, fuente, fuenteJobId: d.jobId, credits: creditosDeUnCoste(SERVICIO_DE_ANIMACION, usd, settings), usd, proveedor: 'seedance', modelId: seedance.modelId, seedance } };
  }
  if (!wavespeedAdapter.isConfigured() && hayVideoReal()) return { ok: false, r: rechazo('not_available') };
  const usd = costeDeWaveSpeed(MODELO_ANIMAR, SEGUNDOS_DE_ANIMACION, '480p');
  return { ok: true, p: { requestId: d.requestId, fuente, fuenteJobId: d.jobId, credits: creditosDeUnCoste(SERVICIO_DE_ANIMACION, usd, settings), usd, proveedor: 'wavespeed', modelId: MODELO_ANIMAR, seedance: null } };
};

export const SERVICIO_DE_ANIMACION: CreditService = 'ai_identity_animate';

const ejecutarAnimacion = async (accountId: string, plan: PlanDeAnimacion, cotizados: unknown): Promise<Respuesta> => {
  const { requestId: req, fuente, credits, usd } = plan;
  if (Number(cotizados) !== credits) return rechazo('price_changed', { credits });
  const jobId = idDelTrabajo(accountId, req);
  const ref = trabajos().doc(jobId);
  const at = Date.now();
  const conFigura = !!(fuente.transformacion as Record<string, unknown> | undefined)?.figuraId;
  const creado = await getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return snap.data() as Respuesta;
    tx.create(ref, {
      jobId, accountId, requestId: req, creditRequestId: requestIdDelVideo(req), experiencia: 'weels', tipo: 'animacion', fuenteJobId: plan.fuenteJobId,
      sourceUrl: fuente.outputUrl, sourceDurationSec: 0, sourceAssetId: fuente.outputAssetId ?? null,
      characterId: fuente.characterId ?? null, characterOwnerId: fuente.characterOwnerId ?? null, characterVersion: fuente.characterVersion ?? null,
      provider: plan.proveedor, model: plan.modelId, modelVersion: plan.modelId,
      transformacion: { modo: 'animacion', segundos: SEGUNDOS_DE_ANIMACION, de: fuente.tipo },
      consentimiento: { ...(fuente.consentimiento as Record<string, unknown> | undefined), at },
      estimatedCredits: credits, reservedCredits: null, actualCredits: null,
      status: 'QUEUED', decision: 'pendiente', outputAssetId: null, outputUrl: null, intermediateAssetId: null,
      demo: false, calidad: null, error: null, createdAt: at, updatedAt: at, timestamps: { QUEUED: at },
    });
    return null;
  });
  if (creado) {
    if (!esDeLaCuenta(creado, accountId)) return rechazo('bad_request');
    const estado = creado.status as EstadoDeWite;
    return { status: esTerminal(estado) ? estado : 'IN_PROGRESS', jobId, duplicate: true };
  }
  if (!(await avanzar(jobId, 'ANALYZING'))) return { status: 'CANCELLED', jobId };
  if (!(await avanzar(jobId, 'TRANSFORMING'))) return { status: 'CANCELLED', jobId };
  const { settings } = await loadConfig();
  const requestId = requestIdDelVideo(req);
  let salida: { url: string | null; assetId: string | null; demo: boolean; cobrado: number; reservado: number; generationId: string | null; durationSec: number | null };
  try {
    await limiter.reserve(accountId, { video: 1 }, settings.limits, requestId);
    await ensureAccount(accountId);
    const spend = await creditEngine.spendCredits({
      userId: accountId, service: SERVICIO_DE_ANIMACION, amount: credits, requestId,
      reason: 'Weë · Animar foto', source: 'weë-studio',
      meta: { model: plan.modelId, estimatedUsd: usd, wite: { jobId, tipo: 'animacion', fuente: plan.fuenteJobId } },
    });
    if (spend.duplicate) throw new EngineError('DUPLICATE_REQUEST');
    try {
      const comun = { userId: accountId, experienceId: 'weels', goal: 'Animar foto', requestId, jobId, creditTransactionId: usageTransactionId(requestId) };
      const result = plan.seedance
        /* BytePlus: Seedance imagen→vídeo con la petición YA cotizada, y solo Seedance (la regla del vídeo de Weë). */
        ? await engine.generate({ ...comun, capability: plan.seedance.capability, input: plan.seedance.input, prefs: { ...plan.seedance.prefs, allowedProviders: ['seedance'] } })
        : await engine.generate({
          ...comun,
          capability: 'video.image_to_video',
          input: { image: fuente.outputUrl, prompt: promptDeAnimacion(conFigura), durationSec: SEGUNDOS_DE_ANIMACION, resolution: '480p' },
          /* Por su NOMBRE, como todo WaveSpeed: nunca un respaldo. */
          prefs: { allowedProviders: ['wavespeed'], modelId: MODELO_ANIMAR, durationSec: SEGUNDOS_DE_ANIMACION },
        });
      const url = result.output.url ?? null;
      if (result.demo) {
        await devolverDinero(accountId, requestId, 'Reembolso por generación fallida');
        salida = { url, assetId: null, demo: true, cobrado: 0, reservado: spend.amount, generationId: result.generationId, durationSec: result.output.durationSec ?? null };
      } else {
        /* Ronda 2 (L6): sin URL no hay entrega, así que no se cobra: el catch de abajo devuelve la reserva entera. */
        if (!url) throw new EngineError('GENERATION_FAILED');
        const final = url ? await crearMaterialDesdeUrl({
          ownerAccountId: accountId, assetId: idDelResultado(accountId, req), url, kind: 'video', durationSec: result.output.durationSec ?? SEGUNDOS_DE_ANIMACION,
          provenance: { createdAt: Date.now(), jobId, requestId, generationId: result.generationId, provider: result.provider, model: result.modelId, capability: 'video.image_to_video', ...(fuente.outputAssetId ? { sourceAssetIds: [fuente.outputAssetId as string] } : {}) },
          metadata: { experiencia: 'weels', sintetico: true, tipo: 'animacion', de: String(fuente.tipo) },
        }).catch((e) => { console.error('WITE animar: no se pudo crear la ficha', jobId, sanitizeForLog(e, 200)); return null; }) : null;
        const cobrado = await cerrarDinero(accountId, requestId, SERVICIO_DE_ANIMACION, spend, result.costUSD, { generationId: result.generationId, videoUrl: url });
        salida = { url, assetId: final?.assetId ?? null, demo: false, cobrado, reservado: spend.amount, generationId: result.generationId, durationSec: result.output.durationSec ?? SEGUNDOS_DE_ANIMACION };
      }
    } catch (error) {
      await devolverDinero(accountId, requestId, 'Weë · la animación no se pudo hacer');
      throw error;
    }
  } catch (e) {
    const { code, reason } = codigoDelError(e);
    await fallar(jobId, code, reason);
    return { status: 'FAILED', jobId, code, ...(reason ? { reason } : {}) };
  }
  const informe = revisarResultado({ url: salida.url, assetId: salida.assetId, demo: salida.demo }, 0);
  await avanzar(jobId, 'QUALITY_CHECK', { calidad: informe });
  if (!informe.ok && !informe.demo) {
    await fallar(jobId, 'GENERATION_FAILED', informe.avisos.join(','));
    return { status: 'FAILED', jobId, reason: informe.avisos.join(',') };
  }
  await avanzar(jobId, 'COMPLETED', {
    outputAssetId: salida.assetId, outputUrl: salida.url, demo: informe.demo,
    actualCredits: salida.cobrado, reservedCredits: salida.reservado, generationId: salida.generationId,
  });
  return { status: 'COMPLETED', jobId, demo: informe.demo };
};

const cancelar = async (accountId: string, jobId: unknown): Promise<Respuesta> => {
  if (typeof jobId !== 'string' || !FORMA_DE_JOB_ID.test(jobId)) return rechazo('bad_request');
  const ref = trabajos().doc(jobId);
  const r = await getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const job = snap.data();
    if (!job || job.accountId !== accountId) return 'not_found';
    if (!puedePasar(job.status as EstadoDeWite, 'CANCELLED')) return 'already_at_provider';
    const at = Date.now();
    tx.update(ref, { status: 'CANCELLED', updatedAt: at, 'timestamps.CANCELLED': at });
    return 'ok';
  });
  return r === 'ok' ? { status: 'CANCELLED', jobId } : { status: 'NOT_CANCELLED', reason: r };
};

const decidir = async (accountId: string, jobId: unknown, decision: unknown): Promise<Respuesta> => {
  if (typeof jobId !== 'string' || !FORMA_DE_JOB_ID.test(jobId)) return rechazo('bad_request');
  if (decision !== 'aceptado' && decision !== 'descartado') return rechazo('bad_request');
  const ref = trabajos().doc(jobId);
  const r = await getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const job = snap.data();
    if (!job || job.accountId !== accountId) return 'not_found';
    if (job.status !== 'COMPLETED') return 'not_completed';
    if (job.decision !== 'pendiente') return 'already_decided';
    /* Una muestra del modo demo no es una transformación: se puede mirar, nunca aceptar para publicar. */
    if (decision === 'aceptado' && job.demo === true) return 'demo_not_publishable';
    tx.update(ref, { decision, decidedAt: Date.now(), updatedAt: Date.now() });
    return 'ok';
  });
  return r === 'ok' ? { status: 'DECIDED', jobId, decision } : rechazo(r);
};

/**
 * La entrada de WITE desde `generateVideo` (`data.transformarIdentidad`). La sesión ya es una cuenta Weë válida: lo
 * comprobó la puerta antes de llegar aquí.
 */
export const atenderTransformacion = async (accountId: string, datos: unknown, ctx: ContextoDeWite): Promise<Respuesta> => {
  const d = (datos && typeof datos === 'object' ? datos : {}) as Respuesta;
  switch (d.accion) {
    case 'personajes': {
      if (!puertaAbiertaPara(await leerPuerta(), accountId)) return rechazo('not_available');
      const lista = await personajesDeLaCuenta(getFirestore(), accountId);
      return {
        status: 'OK',
        personajes: lista.map((p) => ({ characterId: p.characterId, nombre: p.nombre, imagen: p.referenciaVisual, propio: p.propio, permisos: p.permisos })),
      };
    }
    case 'cotizar': {
      if (d.tipo === 'foto' || d.tipo === 'escena') {
        const pf = d.tipo === 'escena' ? await prepararEscena(accountId, d) : await prepararFoto(accountId, d);
        if (!pf.ok) return pf.r;
        return { status: 'QUOTED', allowed: true, credits: pf.p.credits, resolucion: null, siguiente: null, tipo: pf.p.tipo };
      }
      const prep = await preparar(accountId, d, ctx.medios ?? mediosDeWee());
      if (!prep.ok) return prep.r;
      /* El importe es el MÁXIMO que se reserva; al terminar se cobra el consumo real si es menor. */
      return {
        status: 'QUOTED', allowed: true, credits: prep.p.credits, resolucion: prep.p.decision.resolucion, siguiente: prep.p.decision.siguiente, modo: prep.p.peticion.modo,
        etapas: ETAPAS_DE_WITE.map(({ id, estado }) => ({ id, estado })),
      };
    }
    case 'ejecutar': {
      if (d.tipo !== 'foto' && d.tipo !== 'escena') return ejecutar(accountId, d, ctx);
      const pf = d.tipo === 'escena' ? await prepararEscena(accountId, d) : await prepararFoto(accountId, d);
      return pf.ok ? ejecutarImagen(accountId, pf.p, d.creditosCotizados) : pf.r;
    }
    case 'cotizarAnimacion': {
      const pa = await prepararAnimacion(accountId, d);
      return pa.ok ? { status: 'QUOTED', allowed: true, credits: pa.p.credits, segundos: SEGUNDOS_DE_ANIMACION } : pa.r;
    }
    case 'animar': {
      const pa = await prepararAnimacion(accountId, d);
      return pa.ok ? ejecutarAnimacion(accountId, pa.p, d.creditosCotizados) : pa.r;
    }
    /* Verificación de persona real en BytePlus (wite/verificacion.ts): solo con la puerta de WITE abierta. */
    case 'estadoVerificacion':
      if (!puertaAbiertaPara(await leerPuerta(), accountId)) return rechazo('not_available');
      return estadoDeVerificacion(accountId);
    case 'iniciarVerificacion':
      if (!puertaAbiertaPara(await leerPuerta(), accountId)) return rechazo('not_available');
      return iniciarVerificacionDeCara(accountId, d);
    case 'retirarVerificacion':
      return retirarVerificacionDeCara(accountId);
    case 'cancelar':
      return cancelar(accountId, d.jobId);
    case 'decidir':
      return decidir(accountId, d.jobId, d.decision);
    default:
      return rechazo('bad_request');
  }
};

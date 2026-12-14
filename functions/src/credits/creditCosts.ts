import { getFirestore } from 'firebase-admin/firestore';
import { CapabilityId } from '../creator/types';
import { PricingMode } from '../engine/types';

/**
 * Catálogo de costos en Credits (docs/CREDITS.md §6).
 * ÚNICO lugar donde se definen los precios. El frontend nunca los conoce por su
 * cuenta: los consulta al Credit Engine (getCreditCost). Se pueden sobreescribir
 * sin desplegar desde Firestore: creditCosts/{servicio} { credits: number }.
 */
/**
 * Precios en Credits. 100 Credits = USD 1.
 *
 * REGLA GENERAL (decisión del dueño, 2026-11-28; docs/CREDITS.md § 6b): todo lo
 * que se cobra con IA cuesta el DOBLE de lo que nos cobra el proveedor —margen del
 * 100 %, uno solo para todos los servicios—, para cubrir las comisiones de pago
 * (Mercado Pago, Google Play, Apple), la infraestructura y los demás gastos:
 *   Credits = techo( coste_USD × creditsPerUsd × (1 + margen) ),  margen = 1
 * El cálculo exacto por operación vive en credits/aiPricing.ts. Estos valores son
 * el SUELO del modo simulated: el doble del coste MÍNIMO real de cada servicio
 * (la operación más barata que puede cobrar), para que nunca empujen el precio por
 * encima de la regla. Donde todavía mandan, el comentario de la línea dice por qué.
 */
export const CREDIT_COSTS = {
  // Imagen — Gemini (ai.google.dev/gemini-api/docs/pricing)
  ai_image_lite: 3,        // FLUX.2 klein 9B a 1K: USD 0.015 (imágenes sencillas, posts, borradores)
  ai_image_enhance_lite: 4,// Edición con FLUX.2 klein 9B: USD 0.017 (salida + 1 MP de entrada)
  ai_image: 9,             // Nano Banana 2 a 512 px: USD 0.045 (a 1K, USD 0.067 → 14)
  ai_image_enhance: 9,     // Edición con Nano Banana 2 a 512 px: USD 0.045 (a 1K, USD 0.067 → 14)
  ai_image_pro: 27,        // Nano Banana Pro (identidad, restauración, logos): USD 0.134
  ai_tryon: 15,            // Prueba virtual de ropa (BFL): coste por megapíxel SIN MEDIR → este suelo manda hasta medirlo
  // Video — Seedance / BytePlus ModelArk (docs.byteplus.com/en/docs/ModelArk/1544106). Suelo = el clip más barato del
  // tramo (4 s, 1:1, el modelo y la resolución más baratos que caen en él); el precio real lo da la regla por segundos.
  ai_video_draft: 16,      // Seedance 2.0 mini a 480p, 4 s: USD 0.076 (10 s con 2.0 fast: USD 0.54 → 108)
  ai_video: 35,            // Seedance 2.0 mini a 720p, 4 s: USD 0.17 (10 s con 2.0 fast: USD 1.21 → 242)
  ai_video_hd: 31,         // Seedance 2.0 a 480p, 4 s: USD 0.15 (10 s a 720p: USD 1.51 → 303)
  ai_video_advanced: 47,   // Seedance 2.5 a 480p, 4 s: USD 0.23 (10 s a 720p: USD 2.31 → 463)
  ai_video_max: 169,       // Seedance 2.0 a 1080p, 4 s: USD 0.84 (10 s con 2.5 a 1080p: USD 5.69 → 1138)
  ai_video_edit: 20,       // Montaje propio con ffmpeg (no es IA ni tiene proveedor: fuera de la regla)
  // WITE (Transformar identidad en Weëls), por WaveSpeed (wavespeed.ai, 2026-11-26). El suelo es el mínimo que cobra
  // WaveSpeed (3 s) con el margen por defecto; cada clip se cotiza por sus segundos medidos (wite/precio.ts).
  ai_identity_face: 4,     // Cambio de cara: USD 0.01 por segundo → 3 s = USD 0.03
  ai_identity_full: 16,    // Sustitución completa (Wan 2.2 Animate, 480p): USD 0.04 por segundo → 3 s = USD 0.12
  ai_identity_animate: 10, // Animar una foto (MiniMax H3 en WaveSpeed): 5 s a 480p = USD 0.10 (cobrado; 0.20 de lista)
  // Audio
  ai_audio: 4,             // ElevenLabs: USD 0.08 por 1 000 caracteres; mínimo facturado 200 caracteres = USD 0.016 → 3.2
  ai_transcribe: 2,        // Gemini 3.5 Flash-Lite: lo mínimo (la salida) ≈ USD 0.006
  ai_music: 30,            // Weë Music pausada: sin proveedor activo (cuando lo tenga, el doble de su coste)
  // 3D — un mundo explorable desde una imagen. Hunyuan World vía fal: USD 0.30 por petición
  // (fal.ai/models/fal-ai/hunyuan_world/image-to-world, 2026-10-05) → techo(0.30 × 100 × 2) = 60.
  // Hoy no se puede usar en ninguna jurisdicción: bloqueado en la UE, el Reino Unido y Corea del Sur por su licencia,
  // en revisión legal en el resto y desactivado (engine/providers/fal-modelos.ts).
  ai_world: 60,
  // Texto
  /*
   * WEË BRAIN TIENE SU PROPIO SERVICIO (decisión del usuario, 2026-09-16).
   *
   * No es un capricho de contabilidad: `ai_text` lo cobran la receta de Weë Chef,
   * los pasos de texto de Weë Studio, Weë Travel, Weë Business y Weë Design. Darle
   * a Brain otro precio a través de `ai_text` se los cambiaba a todos —bajó la
   * receta de Chef de 2 Credits a 1 y lo cazaron las pruebas—.
   *
   * Con servicio propio, Brain se cobra por lo que de verdad cuesta su modelo más
   * su margen (`CREDIT_POLICY`), y `ai_text` se queda exactamente como estaba.
   * Además su consumo queda separado en el historial y en las estadísticas, que es
   * lo que permitirá medir Brain por su cuenta.
   *
   * Desde el 2026-11-29 (decisión del dueño: Brain también va por la regla del
   * doble) este número es el precio de un BLOQUE de doce respuestas, no de una:
   * DeepSeek-V4.1-Flash ≈ USD 0.0036 por respuesta × 12 = USD 0.043, por dos,
   * 8.64 → 9. Es el suelo configurable mientras el coste por respuesta no esté
   * medido; una conversación más cara sube con su coste
   * (`creditosDelBloqueDeBrain` en aiPricing.ts).
   */
  ai_brain: 9,
  ai_text: 1,              // El paso de texto más barato (nivel estándar): ≈ USD 0.0037 → 0.74; la moneda es entera
  ai_text_pro: 2,          // Nivel máximo, lo mínimo ≈ USD 0.007; una novela o un plan largo ≈ USD 0.046 → 10 por la regla
  // Las primeras 5 000 búsquedas de Google al mes son gratis en los modelos Gemini 3.x;
  // a partir de ahí, USD 14 por 1 000 consultas. Lo mínimo: la consulta más el texto ≈ USD 0.020.
  ai_search: 5,
  ai_book: 100,            // Sin proveedor propio (doc.render lo monta Weë): precio fijo, fuera de la regla
  wee_avatar: 30,          // Precio FIJO: UNA llamada a Nano Banana Pro (1K) ≈ USD 0.147 con su texto y razonamiento → 29.4
  /*
   * PASE DE AUTONOMÍA DEL PERSONAJE: 24 h de autonomía con IA del Perfil Weë.
   * Añadido con AUTORIZACIÓN EXPLÍCITA del dueño (2026-11-22) sobre el catálogo
   * congelado (functions/test/job-queue.test.mjs, comprobación 63). Precio
   * provisional dado por el dueño; se ajusta tras medir (creditCosts/{servicio}).
   * Lo que el personaje encargue a Weë AI se cobra con su propio servicio, ese sí
   * con la regla del doble (2026-11-28). El pase es una tarifa plana del dueño, no
   * un coste de proveedor: queda fuera de la regla hasta que él la revise.
   */
  wee_autonomy_pass: 30,
} as const;

export type CreditService = keyof typeof CREDIT_COSTS;
export const CREDIT_SERVICES = Object.keys(CREDIT_COSTS) as CreditService[];

/**
 * CÓMO SE LE PONE PRECIO A CADA SERVICIO (decisión del usuario, 2026-09-16).
 *
 * El catálogo de arriba dice CUÁNTO cuesta cada cosa. Esto dice CÓMO se calcula,
 * y solo para quien necesita algo distinto de lo general:
 *
 *   · `pricingMode: 'real'` → el precio sale del coste del proveedor por el
 *     margen, en vez del número del catálogo.
 *   · `margin` → el margen de ESE servicio, en vez del global de `aiSettings`.
 *
 * Quien no aparezca aquí se comporta exactamente igual que siempre: catálogo y
 * margen global. Imagen, video, voz y búsqueda no aparecen, y por eso no cambian.
 *
 * ── UN SOLO MARGEN (decisión del dueño, 2026-11-28) ──────────────────────────
 *
 * El precio es el DOBLE del coste del proveedor, para TODO, sin excepciones por
 * servicio. Por eso ningún servicio declara aquí un `margin` propio —Weë Brain
 * tenía un 20 %, y lo perdió ese día—: el margen es el global (1 = 100 %). El
 * mecanismo se conserva y `creditCosts/{servicio}.margin` se sigue leyendo, pero
 * dejarlo vacío es parte de la regla (scripts/margen-unico-produccion.mjs lo
 * limpia en producción). `pricingMode` sí puede seguir siendo propio: no cambia
 * cuánto se gana, solo si manda el suelo del catálogo o el coste.
 *
 * ── Por qué Weë Brain está aquí ──────────────────────────────────────────────
 *
 * Brain es la experiencia de uso diario: se entra a preguntar cualquier cosa,
 * muchas veces al día. Su precio tiene que seguir a lo que de verdad cuesta, no
 * a un número de catálogo pensado para otro modelo —`ai_text` se calculó con
 * Gemini 3.8 Flash, que ya no es el que responde—. Hasta el 2026-11-28 tenía
 * además el margen más bajo de Weë (20 %); desde entonces lleva el de todos.
 *
 * Los dos valores se sobreescriben desde Firestore (`creditCosts/{servicio}`,
 * campos `margin` y `pricingMode`) sin desplegar nada.
 *
 * AVISO: el margen NO pasa por el `Math.floor` que recorta los Credits del
 * catálogo. Son cosas distintas —uno es dinero entero, el otro una proporción—
 * y redondear 0.20 lo dejaría en cero.
 */
/**
 * EL MARGEN NUNCA BAJA DE 1 (auditoría correctiva ronda 2, M-2, 2026-11-29): la regla del doble está IMPUESTA en código,
 * no es solo un valor por defecto. Da igual lo que digan `aiSettings/global.margin`, `creditCosts/{servicio}.margin` o
 * `CREDIT_POLICY`: el margen efectivo es como poco 1 (precio ≥ coste × 2). No hay excepciones; añadir una exige cambiar
 * este código con una decisión del dueño escrita aquí y en docs/CREDITS.md § 6b.
 */
export const MARGEN_MINIMO = 1;
export const margenEfectivo = (margen: number): number => (Number.isFinite(margen) ? Math.max(MARGEN_MINIMO, margen) : MARGEN_MINIMO);

export interface PoliticaDeServicio {
  /** Margen sobre el coste (0.2 = 20 %). Sin esto, el margen global. */
  margin?: number;
  /** Cómo se calcula el precio. Sin esto, el modo global. */
  pricingMode?: PricingMode;
}

/*
 * SOLO ENTRA AQUÍ QUIEN NECESITE ALGO DISTINTO DE LO GENERAL.
 *
 * `ai_text` NO está y no puede estar: lo cobran Weë Chef, Weë Studio, Weë Travel,
 * Weë Business y Weë Design, y ponerlo en modo real les cambiaba el precio a
 * todas (la receta de Chef bajó de 2 a 1 Credit y lo cazó
 * `test/estimate-plan.test.mjs`). Por eso Weë Brain tiene servicio propio.
 */
export const CREDIT_POLICY: Partial<Record<CreditService, PoliticaDeServicio>> = {
  ai_brain: { pricingMode: 'real' },
};

/** Nombre que ve la persona por cada servicio (historial, avisos). */
export const SERVICE_LABEL: Record<CreditService, string> = {
  ai_image_lite: 'Imagen estándar',
  ai_image_enhance_lite: 'Edición estándar',
  ai_image: 'Generación de imagen',
  ai_image_enhance: 'Edición de imagen',
  ai_image_pro: 'Imagen de máxima precisión',
  ai_tryon: 'Prueba de ropa',
  ai_video_draft: 'Video de vista previa',
  ai_video: 'Generación de video',
  ai_video_hd: 'Video de alta calidad',
  ai_video_advanced: 'Video avanzado',
  ai_video_max: 'Video de máxima calidad',
  ai_video_edit: 'Montaje de video',
  ai_identity_face: 'Transformar identidad · cara',
  ai_identity_full: 'Transformar identidad · completa',
  ai_identity_animate: 'Animar foto',
  ai_audio: 'Generación de voz',
  ai_transcribe: 'Transcripción y subtítulos',
  ai_music: 'Generación de música',
  ai_world: 'Generación de mundo 3D',
  ai_brain: 'Respuesta de Weë Brain',
  ai_text: 'Generación de texto',
  ai_text_pro: 'Texto largo de máxima calidad',
  ai_search: 'Búsqueda con IA',
  ai_book: 'Creación de libro',
  wee_avatar: 'Avatar Weë',
  wee_autonomy_pass: 'Autonomía del personaje (24 h)',
};

/*
 * SIN BONO DE BIENVENIDA (decisión del dueño, 2026-11-04): una cuenta nueva empieza con 0 Credits. No hay
 * variable de entorno que lo vuelva a encender. El motor conserva el mecanismo (las pruebas lo ejercitan
 * inyectando su propio valor), pero la instancia de producción recibe esto.
 */
export const WELCOME_CREDITS = 0;

/*
 * NO HAY PAQUETES DE CREDITS (decisión del dueño, 2026-11-04). Básico 40/$4,99, Plus 90/$9,99 y Black Pro
 * 200/$19,90 dejaron de existir: se compra por importe, de US$5 a US$100 de 5 en 5, a 100 Credits por dólar
 * (functions/src/payments/compraPorImporte.ts). No queda ni una copia de respaldo.
 */

/** Qué servicio del catálogo cobra cada capacidad del WEË AI ENGINE. */
/**
 * Operaciones de imagen que exigen el modelo de máxima precisión: conservar el
 * rostro de la persona (Beauty, retoque), restaurar una foto antigua o crear la
 * identidad de una marca. La decisión vive aquí, no dentro de cada sección.
 */
const PRO_KINDS = new Set(['restore', 'retouch', 'look', 'identity', 'logo']);
const proImage = (input: Record<string, unknown>): boolean => PRO_KINDS.has(String(input.kind ?? '')) || input.quality === 'max';

export function serviceForCapability(capability: CapabilityId, input: Record<string, unknown> = {}): CreditService {
  switch (capability) {
    case 'image.generate':
    case 'image.reference':
      // El tramo exacto lo decide credits/aiPricing.ts según el modelo elegido;
      // esto es el respaldo cuando todavía no se conoce.
      return proImage(input) ? 'ai_image_pro' : input.quality === 'standard' ? 'ai_image_lite' : 'ai_image';
    case 'image.edit':
    case 'image.background_remove':
    case 'image.upscale':
    case 'image.object_remove':
    case 'image.space_restyle':
      return proImage(input) ? 'ai_image_pro' : input.quality === 'standard' ? 'ai_image_enhance_lite' : 'ai_image_enhance';
    case 'image.try_on':
      return 'ai_tryon';
    case 'image.identity_edit':
      // Conservar el rostro: siempre el modelo de máxima precisión
      return 'ai_image_pro';
    case 'video.generate':
    case 'video.image_to_video':
    case 'video.reference':
      // Precio real por modelo y resolución en credits/aiPricing.ts (priceVideo).
      // Este tramo es el respaldo cuando todavía no se conoce el modelo elegido.
      if (input.quality === 'max' || Number(input.durationSec) > 15) return 'ai_video_advanced';
      if (input.quality === 'high') return 'ai_video_hd';
      return input.resolution === '480p' ? 'ai_video_draft' : 'ai_video';
    case 'video.compose':
    case 'video.montage':
    case 'video.vertical':
      return 'ai_video_edit';
    case 'text.search':
      return 'ai_search';
    case 'voice.tts':
      return 'ai_audio';
    case 'audio.transcribe':
      return 'ai_transcribe';
    case 'doc.read':
      return 'ai_search';
    case 'music.generate':
    case 'audio.sfx':
      return 'ai_music';
    case 'world.generate':
      return 'ai_world';
    case 'doc.render':
      return input.kind === 'book' ? 'ai_book' : 'ai_text';
    default:
      // Un texto que pide el mejor modelo de la cadena cuesta mucho más que uno corto
      return input.quality === 'max' ? 'ai_text_pro' : 'ai_text';
  }
}

// ── Sobreescrituras desde Firestore (administración), con caché ──
const CACHE_MS = 60_000;
let overrides: { at: number; values: Partial<Record<CreditService, number>>; policies: Partial<Record<CreditService, PoliticaDeServicio>> } | null = null;

export async function loadCostOverrides(force = false): Promise<Partial<Record<CreditService, number>>> {
  if (!force && overrides && Date.now() - overrides.at < CACHE_MS) return overrides.values;
  const values: Partial<Record<CreditService, number>> = {};
  const policies: Partial<Record<CreditService, PoliticaDeServicio>> = {};
  try {
    const snap = await getFirestore().collection('creditCosts').get();
    snap.forEach((doc) => {
      if (!(CREDIT_SERVICES as string[]).includes(doc.id)) return;
      const service = doc.id as CreditService;
      const data = doc.data() || {};
      const credits = Number(data.credits);
      if (Number.isFinite(credits) && credits >= 0) values[service] = Math.floor(credits);
      /*
       * El margen se lee TAL CUAL: es una proporción, no Credits. Pasarlo por el
       * `Math.floor` de arriba convertiría un 20 % en cero. Se acota a algo
       * sensato para que un dedo torpe en el panel no ponga un margen de 5 000 %.
       */
      const margin = Number(data.margin);
      const mode = data.pricingMode;
      const politica: PoliticaDeServicio = {};
      if (Number.isFinite(margin) && margin >= 0 && margin <= 10) politica.margin = margin;
      if (mode === 'real' || mode === 'simulated') politica.pricingMode = mode;
      if (politica.margin !== undefined || politica.pricingMode !== undefined) policies[service] = politica;
    });
  } catch (error) {
    console.warn('Credit Engine: no se pudieron leer los costos de Firestore, se usa el catálogo:', error);
  }
  overrides = { at: Date.now(), values, policies };
  return values;
}

export const invalidateCostOverrides = (): void => {
  overrides = null;
};

/** Costo vigente de un servicio (catálogo + sobreescritura cargada). Síncrono para el router. */
export function getCreditCost(service: CreditService): number {
  const override = overrides?.values[service];
  return override !== undefined ? override : CREDIT_COSTS[service];
}

/**
 * El margen de un servicio: el suyo si lo tiene, y si no el del motor.
 *
 * Se resuelve igual que el precio —Firestore primero, luego el catálogo del
 * código, luego lo general—, así que no hay dos maneras de averiguar un precio
 * en Weë: hay una, con una excepción declarada por servicio.
 */
export function getCreditMargin(service: CreditService, fallback: number): number {
  const valor = overrides?.policies[service]?.margin ?? CREDIT_POLICY[service]?.margin;
  return margenEfectivo(valor === undefined ? fallback : valor);
}

/** Cómo se le pone precio a un servicio: lo suyo si lo tiene, y si no lo del motor. */
export function getCreditPricingMode(service: CreditService, fallback: PricingMode): PricingMode {
  return overrides?.policies[service]?.pricingMode ?? CREDIT_POLICY[service]?.pricingMode ?? fallback;
}

export const isCreditService = (value: unknown): value is CreditService => typeof value === 'string' && (CREDIT_SERVICES as string[]).includes(value);

export function allCreditCosts(): Record<CreditService, number> {
  const out = {} as Record<CreditService, number>;
  for (const service of CREDIT_SERVICES) out[service] = getCreditCost(service);
  return out;
}

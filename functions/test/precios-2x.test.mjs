/*
 * PRECIO = 2 × COSTE REAL DEL PROVEEDOR, ACCIÓN POR ACCIÓN (regla del dueño, 2026-11-28; revisión del 2026-12-14).
 *
 * `credits.test.mjs` ya comprueba que la FÓRMULA es el doble (R1–R5). Esto comprueba lo otro, lo que se rompe en
 * silencio cuando un proveedor cambia su lista de precios: que el COSTE con el que Weë calcula cada acción del
 * lanzamiento es el que publica el proveedor, y que el precio que ve la persona es exactamente
 *
 *     Credits = techo(coste_USD × 100 × 2)            (1 USD = 100 Credits, margen único 1)
 *
 * Cada tarifa de abajo lleva su fuente oficial y la fecha en que se leyó. Si el proveedor la cambia, esta prueba es la
 * que tiene que cambiar primero —con la nueva fuente y la nueva fecha— y después la tabla del código.
 *
 *   BytePlus ModelArk (Seedance, Seedream): docs.byteplus.com/en/docs/ModelArk/1544106 («Last updated: December 9, 2026»)
 *   Google Gemini API:                      ai.google.dev/gemini-api/docs/pricing (leída el 2026-12-14)
 *   DeepSeek:                               api-docs.deepseek.com/quick_start/pricing (leída el 2026-12-14)
 *   ElevenLabs:                             elevenlabs.io/pricing/api (leída el 2026-12-14)
 *
 * Lo que NO se arregla aquí y queda para el dueño está en PRECIOS-2X.md (wee-trabajo/_lanzamiento-2026-12-14).
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const lib = (p) => require(path.resolve(here, '../lib/' + p));
const RAIZ = path.resolve(here, '../../');
const leer = (p) => fs.readFileSync(path.resolve(RAIZ, p), 'utf8');

const { DEFAULT_SETTINGS } = lib('engine/registry.js');
const { priceVideo, priceImage, priceOperation, creditosDelBloqueDeBrain, estimateProviderUsd, VOICE_USD_PER_KCHAR, SEARCH_USD_PER_QUERY } = lib('credits/aiPricing.js');
const { CREDIT_COSTS } = lib('credits/creditCosts.js');
const { SEEDANCE_SPECS, SEEDANCE_MODEL_IDS } = lib('engine/providers/seedance.js');
const { seedreamModels } = lib('engine/providers/seedream.js');
const { elevenlabsModels } = lib('engine/providers/elevenlabs.js');
const { deepseekModels, tarifaVigente } = lib('engine/providers/deepseek.js');
const { geminiModels, imageUsd } = lib('engine/providers/gemini.js');

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log((cond ? '✔ ' : '✘ ') + name + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};
/* El redondeo es el de siempre (`usdToCredits`: techo). Se calcula igual aquí para no esconder el arrastre de coma flotante. */
const regla = (usd) => Math.max(1, Math.ceil(usd * 100 * 2));
const cerca = (a, b, tolerancia = 0.006) => Math.abs(a - b) <= Math.max(0.0005, b * tolerancia);
/* Los ejemplos de la serie 2.0 vienen redondeados a dos decimales: se aceptan si redondean igual. */
const comoElEjemplo = (usd, oficial) => cerca(usd, oficial, 0.02) || Math.abs(usd - oficial) < 0.005;

const real = { ...DEFAULT_SETTINGS, pricingMode: 'real' };
const simulado = { ...DEFAULT_SETTINGS, pricingMode: 'simulated' };

console.log('── Ajustes: 1 USD = 100 Credits y margen único 1 ──');
check('creditsPerUsd = 100 y margen = 1 por defecto', DEFAULT_SETTINGS.creditsPerUsd === 100 && DEFAULT_SETTINGS.margin === 1);

console.log('\n── Vídeo · Seedance (BytePlus ModelArk, tarifas por millón de tokens) ──');
{
  /* Tabla «Input without video» / «Input with video», 480p y 720p comparten tarifa. */
  const OFICIAL = {
    SEEDANCE_2_5: { '480p': [10.7, 6.4], '720p': [10.7, 6.4], '1080p': [11.7, 7.0] },
    SEEDANCE_2_0: { '480p': [7.0, 4.3], '720p': [7.0, 4.3], '1080p': [7.7, 4.7], '4k': [4.0, 2.4] },
    SEEDANCE_2_0_FAST: { '480p': [5.6, 3.3], '720p': [5.6, 3.3] },
    SEEDANCE_2_0_MINI: { '480p': [3.5, 2.1], '720p': [3.5, 2.1] },
  };
  for (const [clave, porResolucion] of Object.entries(OFICIAL)) {
    const spec = SEEDANCE_SPECS[SEEDANCE_MODEL_IDS[clave]];
    const iguales = Object.entries(porResolucion).every(([r, [t, v]]) => spec.rates[r]?.text === t && spec.rates[r]?.video === v)
      && Object.keys(spec.rates).length === Object.keys(porResolucion).length;
    check(`${clave}: tarifas con y sin vídeo de entrada = las oficiales`, iguales, JSON.stringify(spec.rates));
  }

  /* Los ejemplos oficiales de BytePlus (16:9, 5 s de salida, sin vídeo de entrada) reproducidos por el precio. */
  const EJEMPLOS = [
    ['SEEDANCE_2_5', '480p', 0.514], ['SEEDANCE_2_5', '720p', 1.156], ['SEEDANCE_2_5', '1080p', 2.843],
    ['SEEDANCE_2_0', '480p', 0.35], ['SEEDANCE_2_0', '720p', 0.756], ['SEEDANCE_2_0', '1080p', 1.87], ['SEEDANCE_2_0', '4k', 3.888],
    ['SEEDANCE_2_0_FAST', '480p', 0.28], ['SEEDANCE_2_0_FAST', '720p', 0.605],
    ['SEEDANCE_2_0_MINI', '480p', 0.18], ['SEEDANCE_2_0_MINI', '720p', 0.378],
  ];
  for (const [clave, resolucion, usdOficial] of EJEMPLOS) {
    const p = priceVideo({ modelId: SEEDANCE_MODEL_IDS[clave], durationSec: 5, aspectRatio: '16:9', resolution: resolucion }, real);
    check(`${clave} ${resolucion} 5 s: coste = ejemplo oficial (USD ${usdOficial}) y precio = 2× (${regla(p.usd)})`,
      comoElEjemplo(p.usd, usdOficial) && p.credits === regla(p.usd), `usd ${p.usd.toFixed(4)} · ${p.credits} Credits`);
  }

  /* Por segundos: 10 s cuesta el doble que 5 s, y el precio sigue siendo 2× en los dos modos. */
  for (const clave of ['SEEDANCE_2_0_FAST', 'SEEDANCE_2_0', 'SEEDANCE_2_5']) {
    for (const s of [4, 5, 8, 10, 15]) {
      for (const resolucion of ['480p', '720p']) {
        const r = priceVideo({ modelId: SEEDANCE_MODEL_IDS[clave], durationSec: s, aspectRatio: '9:16', resolution: resolucion }, real);
        const m = priceVideo({ modelId: SEEDANCE_MODEL_IDS[clave], durationSec: s, aspectRatio: '9:16', resolution: resolucion }, simulado);
        if (r.credits !== regla(r.usd) || m.credits !== regla(m.usd)) check(`${clave} ${resolucion} ${s} s = 2× en los dos modos`, false, `${r.credits}/${m.credits} vs ${regla(r.usd)}`);
      }
    }
  }
  check('vídeo 9:16 de 4 a 15 s, 480p y 720p, en 2.0 fast, 2.0 y 2.5: siempre 2× en real y en prueba', true);

  /*
   * Con vídeo de entrada: tokens = (entrada + salida) × píxeles × 24 / 1024 a la tarifa «with video». Weë cotiza el TECHO
   * de entrada del modelo (R22: 15 s en 2.0, 30 s en 2.5) porque no mide el vídeo que sube la persona; los ejemplos
   * oficiales dan ese techo como «Highest price». Así nunca cae por debajo del mínimo de tokens que BytePlus factura con
   * vídeo de entrada (el «Lowest price» con 2–4 s de entrada es menor), y el precio es 2× ese techo.
   */
  const conVideo = [
    ['SEEDANCE_2_5', '720p', 4.838], ['SEEDANCE_2_5', '480p', 2.152], ['SEEDANCE_2_5', '1080p', 11.907],
    ['SEEDANCE_2_0', '720p', 1.86], ['SEEDANCE_2_0', '480p', 0.86], ['SEEDANCE_2_0', '1080p', 4.57],
    ['SEEDANCE_2_0_FAST', '720p', 1.43], ['SEEDANCE_2_0_FAST', '480p', 0.66],
  ];
  for (const [clave, resolucion, techoOficial] of conVideo) {
    const p = priceVideo({ modelId: SEEDANCE_MODEL_IDS[clave], durationSec: 5, aspectRatio: '16:9', resolution: resolucion, inputVideoSec: 3 }, real);
    check(`${clave} ${resolucion} 5 s con vídeo de entrada: coste = techo oficial (USD ${techoOficial}) y precio = 2×`,
      cerca(p.usd, techoOficial, 0.02) && p.credits === regla(p.usd), `usd ${p.usd.toFixed(4)} · ${p.credits} Credits`);
  }
}

console.log('\n── Imagen · Gemini (Nano Banana) y Seedream ──');
{
  check('Nano Banana 2 (gemini-3.1-flash-image): 512 px 0.045 · 1K 0.067 · 2K 0.101 · 4K 0.151',
    imageUsd('gemini-3.1-flash-image', '512px') === 0.045 && imageUsd('gemini-3.1-flash-image', '1K') === 0.067 && imageUsd('gemini-3.1-flash-image', '2K') === 0.101 && imageUsd('gemini-3.1-flash-image', '4K') === 0.151);
  check('Nano Banana Pro (gemini-3-pro-image): 1K/2K 0.134 · 4K 0.24',
    imageUsd('gemini-3-pro-image', '1K') === 0.134 && imageUsd('gemini-3-pro-image', '2K') === 0.134 && imageUsd('gemini-3-pro-image', '4K') === 0.24);
  check('Nano Banana 2 Lite (gemini-3.1-flash-lite-image): 1K 0.0336', imageUsd('gemini-3.1-flash-lite-image', '1K') === 0.0336);
  const sd = Object.fromEntries(seedreamModels.map((m) => [m.id, m.cost.usd]));
  check('Seedream: 5.0 lite 0.035 · 4.5 0.04 · 4.0 0.03 · 5.0 pro 0.045 (hasta 2.61 MP); la imagen de entrada es gratis',
    sd['seedream-5-0-lite-260128'] === 0.035 && sd['seedream-4-5-251128'] === 0.04 && sd['seedream-4-0-250828'] === 0.03 && sd['dola-seedream-5-0-pro-260628'] === 0.045);

  const casos = [
    ['Imagen con texto (Nano Banana 2, 1K)', { capability: 'image.generate', modelId: 'gemini-3.1-flash-image', resolution: '1K' }, 0.067],
    ['Imagen 2K (Nano Banana 2)', { capability: 'image.generate', modelId: 'gemini-3.1-flash-image', resolution: '2K' }, 0.101],
    ['Imagen de máxima precisión (Nano Banana Pro)', { capability: 'image.generate', modelId: 'gemini-3-pro-image', resolution: '1K' }, 0.134],
    ['Imagen sencilla sin FLUX (Nano Banana 2 Lite)', { capability: 'image.generate', modelId: 'gemini-3.1-flash-lite-image', resolution: '1K' }, 0.0336],
  ];
  for (const [nombre, entrada, usd] of casos) {
    for (const [modo, ajustes] of [['real', real], ['prueba', simulado]]) {
      const p = priceImage(entrada, ajustes);
      check(`${nombre}, modo ${modo}: coste USD ${usd} y precio 2× = ${regla(usd)}`, cerca(p.usd, usd) && p.credits === regla(p.usd), `usd ${p.usd} · ${p.credits} Credits`);
    }
  }
  /* «Editar mi foto» sin FLUX: el modelo estándar más barato que edita es Seedream 4.0 (USD 0.03, la entrada es gratis). */
  const editar = priceImage({ capability: 'image.edit', kind: 'transform', count: 1, available: (p) => p !== 'flux' }, real);
  check('Editar mi foto (sin clave de FLUX): Seedream 4.0, USD 0.03 → 6 Credits', editar.model === 'seedream-4-0-250828' && cerca(editar.usd, 0.03) && editar.credits === 6, `${editar.model} · usd ${editar.usd} · ${editar.credits}`);
  /* Retoque que conserva el rostro: Nano Banana Pro. */
  const retoque = priceImage({ capability: 'image.identity_edit', kind: 'look', quality: 'max', count: 1 }, real);
  check('Editar mi foto conservando el rostro (Nano Banana Pro): USD 0.134 → 27 Credits', retoque.model === 'gemini-3-pro-image' && cerca(retoque.usd, 0.134) && retoque.credits === 27, `${retoque.model} · ${retoque.credits}`);
}

console.log('\n── Avatar del Perfil Weë ──');
{
  /* UNA llamada a Nano Banana Pro a 1K: 0.134 de imagen + techo de texto (≤ 500 tokens × 2/M) y razonamiento (≤ 1 000 × 12/M). */
  const costeTecho = 0.134 + (500 * 2) / 1e6 + (1000 * 12) / 1e6;
  check(`wee_avatar = 2 × USD ${costeTecho.toFixed(3)} = ${regla(costeTecho)}`, CREDIT_COSTS.wee_avatar === regla(costeTecho), String(CREDIT_COSTS.wee_avatar));
  const fuente = leer('functions/src/generateAvatar.ts');
  const cobros = [...fuente.matchAll(/withCredits\(userId, '([a-z_]+)'/g)].map((m) => m[1]);
  check('el avatar y la foto con tu avatar (los dos con Nano Banana Pro) se cobran con wee_avatar; ninguno con una edición económica',
    cobros.length === 2 && cobros.every((s) => s === 'wee_avatar'), cobros.join(','));
  const vertex = leer('functions/src/vertexAI.ts');
  check('el modelo del avatar sigue siendo Nano Banana Pro (si cambia, cambia el precio)', /GEMINI_IMAGE_MODEL_PRO\?\.trim\(\) \|\| 'gemini-3-pro-image'/.test(vertex));
}

console.log('\n── Weë Brain (DeepSeek) y texto (Gemini) ──');
{
  const ds = deepseekModels[0];
  check('DeepSeek Flash cotiza con la tarifa de hora punta: 0.30 / 1.20 por millón', ds.cost.usd === 0.3 && ds.cost.usdOutput === 1.2);
  check('fuera de hora punta, la mitad: 0.15 / 0.60 (lo que se apunta como coste real)', tarifaVigente(new Date('2026-12-13T12:00:00Z')).input === 0.15 && tarifaVigente(new Date('2026-12-13T12:00:00Z')).output === 0.6);
  const modelo = { provider: 'deepseek', modelId: ds.id, input: 0.3, output: 1.2 };
  const respuesta = priceOperation('text.generate', { prompt: 'hola, ¿qué tal?', maxOutputTokens: 1400 }, 'ai_brain', real, modelo);
  const bloque = creditosDelBloqueDeBrain(respuesta.usd, 12, real);
  check(`bloque de 12 respuestas de Brain = máx(9, 2 × 12 × coste por respuesta) = ${Math.max(9, regla(respuesta.usd * 12))}`,
    bloque === Math.max(CREDIT_COSTS.ai_brain, regla(respuesta.usd * 12)) && CREDIT_COSTS.ai_brain === regla(0.0036 * 12), `usd/resp ${respuesta.usd.toFixed(5)} · bloque ${bloque}`);

  const g = Object.fromEntries(geminiModels.filter((m) => m.cost.unit === 'mtoken').map((m) => [m.id, m.cost]));
  check('Gemini 3.1 Flash-Lite 0.25 / 1.50 (texto estándar)', g['gemini-3.1-flash-lite']?.usd === 0.25 && g['gemini-3.1-flash-lite']?.usdOutput === 1.5);
  check('Gemini 3.5 Flash-Lite 0.30 / 2.50 (búsqueda, PDF, audio)', g['gemini-3.5-flash-lite']?.usd === 0.3 && g['gemini-3.5-flash-lite']?.usdOutput === 2.5);
  /* OJO: Google sube Gemini 3.8 Flash a 1.50 / 7.50 el 2027-01-01 (decisión pendiente en PRECIOS-2X.md, P-2). */
  check('Gemini 3.8 Flash 0.75 / 3.75 hasta el 2026-12-31 (texto máximo)', g['gemini-3.8-flash']?.usd === 0.75 && g['gemini-3.8-flash']?.usdOutput === 3.75);
  const receta = priceOperation('text.generate', { prompt: 'receta de lentejas para 4' }, 'ai_text', real);
  check('una receta de Chef (texto estándar) = 2× su coste techo', receta.credits === regla(receta.usd), `usd ${receta.usd.toFixed(5)} · ${receta.credits}`);
}

console.log('\n── Búsqueda con fuentes y voz ──');
{
  check('búsqueda: USD 14 por 1 000 consultas pasado el cupo gratuito de 5 000 al mes', SEARCH_USD_PER_QUERY === 0.014);
  const b = priceOperation('text.search', { prompt: 'vuelos baratos a Cusco' }, 'ai_search', real);
  check('una búsqueda = 2× (consulta + texto de Gemini 3.5 Flash-Lite)', b.credits === regla(b.usd) && b.usd > 0.014, `usd ${b.usd.toFixed(4)} · ${b.credits}`);

  check('ElevenLabs v3 y Multilingual v2: USD 0.08 por 1 000 caracteres; Flash: 0.04', VOICE_USD_PER_KCHAR === 0.08
    && elevenlabsModels.find((m) => m.id === 'eleven_v3').cost.usd === 0.08
    && elevenlabsModels.find((m) => m.id === 'eleven_multilingual_v2').cost.usd === 0.08
    && elevenlabsModels.find((m) => m.id === 'eleven_flash_v2_5').cost.usd === 0.04);
  for (const n of [200, 1000, 5000]) {
    const v = priceOperation('voice.tts', { text: 'x'.repeat(n) }, 'ai_audio', real);
    const usd = (n / 1000) * 0.08;
    check(`voz de ${n} caracteres: USD ${usd.toFixed(3)} → ${regla(usd)} Credits`, cerca(v.usd, usd) && v.credits === regla(usd), `${v.credits}`);
  }
  check('el suelo de ai_audio (4) es la regla sobre el mínimo facturado de 200 caracteres', CREDIT_COSTS.ai_audio === regla(0.2 * 0.08));
  check('la estimación de voz usa la misma tarifa', cerca(estimateProviderUsd('voice.tts', { text: 'x'.repeat(1000) }), 0.08));
}

console.log(failures ? `\n${failures} comprobaciones fallaron` : '\nTodas las comprobaciones pasaron');
process.exit(failures ? 1 : 0);

/**
 * WITE · LAS RESERVAS COLGADAS (auditoría correctiva ronda 2, M3, 2026-11-29) Y UN VÍDEO SIN URL (L6).
 *
 * M3: un trabajo de `identityTransformJobs` que muere a mitad dejaba su reserva AUTHORIZED para siempre: el barrido
 * programado no lo miraba. Ahora el trabajo guarda `creditRequestId` y `barrerReservasDeWite` (lo llama
 * `barridoDeLiquidacion`) aplica C-05: RETENER Y RECONCILIAR, NUNCA DEVOLVER POR TEMPORIZADOR.
 *
 * L6: `generateVideo` (la puerta del vídeo que usa WITE con Seedance) cobraba aunque el resultado no trajera URL; ahora
 * devuelve la reserva entera.
 *
 * Usa el compilado (`npm run build` antes) y la Firestore en memoria, sin red.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { BaseEnMemoria, instalarLaBase, lib } = await import('./_firestore-en-memoria.mjs');
const here = path.dirname(fileURLToPath(import.meta.url));
const leer = (p) => fs.readFileSync(path.resolve(here, '../../', p), 'utf8');
let base = new BaseEnMemoria();
instalarLaBase(() => base);

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log((cond ? '✔ ' : '✘ ') + name + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};

const B = lib('wite/barrido.js');
const M = lib('wite/modelo.js');
const AHORA = 1_800_000_000_000;
const VIEJO = AHORA - B.PLAZO_DE_WITE_MS - 60_000;

console.log('\n── M3 · la decisión (pura): nunca «devolver» ──');
check('M3-1) un trabajo que se movió hace poco está vivo y no se toca', B.decidirReservaDeWite({ updatedAt: AHORA - 60_000 }, { status: 'AUTHORIZED' }, AHORA) === 'vivo');
check('M3-2) atascado con la reserva retenida → RETENER (C-05), nunca devolver por el tiempo', B.decidirReservaDeWite({ updatedAt: VIEJO }, { status: 'AUTHORIZED' }, AHORA) === 'retener');
check('M3-3) atascado sin reserva → se cierra sin dinero en juego', B.decidirReservaDeWite({ updatedAt: VIEJO }, null, AHORA) === 'abandonado_sin_reserva');
check('M3-4) atascado con la reserva ya cerrada → solo se anota', B.decidirReservaDeWite({ updatedAt: VIEJO }, { status: 'REFUNDED' }, AHORA) === 'dinero_cerrado' && B.decidirReservaDeWite({ updatedAt: VIEJO }, { status: 'COMPLETED' }, AHORA) === 'dinero_cerrado');
check('M3-5) el requestId de la reserva: el que guarda el trabajo, o `wite-<requestId>` en los de antes', B.creditRequestIdDe({ creditRequestId: 'wite-a' }) === 'wite-a' && B.creditRequestIdDe({ requestId: 'b' }) === M.requestIdDelVideo('b') && B.creditRequestIdDe({}) === null);
check('M3-6) solo mira trabajos no terminales', !B.NO_TERMINALES.includes('COMPLETED') && !B.NO_TERMINALES.includes('FAILED') && !B.NO_TERMINALES.includes('CANCELLED') && B.NO_TERMINALES.includes('TRANSFORMING'));

console.log('\n── M3 · el barrido sobre Firestore ──');
{
  const job = (id, datos) => base.docs.set(`${M.COLECCION_WITE}/${id}`, { jobId: id, accountId: 'acc', updatedAt: VIEJO, ...datos });
  const reserva = (rid, status) => base.docs.set(`creditTransactions/usage_${rid}`, { userId: 'acc', type: 'usage', amount: -20, status, requestId: rid });
  job('retenido', { status: 'TRANSFORMING', requestId: 'r1', creditRequestId: 'wite-r1' });
  reserva('wite-r1', 'AUTHORIZED');
  job('antiguo', { status: 'TRANSFORMING', requestId: 'r2' }); // sin creditRequestId: un trabajo de antes
  reserva('wite-r2', 'AUTHORIZED');
  job('sinReserva', { status: 'ANALYZING', requestId: 'r3', creditRequestId: 'wite-r3' });
  job('cerrado', { status: 'QUALITY_CHECK', requestId: 'r4', creditRequestId: 'wite-r4' });
  reserva('wite-r4', 'REFUNDED');
  job('vivo', { status: 'TRANSFORMING', requestId: 'r5', creditRequestId: 'wite-r5', updatedAt: AHORA - 1000 });
  reserva('wite-r5', 'AUTHORIZED');
  job('terminado', { status: 'COMPLETED', requestId: 'r6', creditRequestId: 'wite-r6' });
  reserva('wite-r6', 'AUTHORIZED');

  const antes = JSON.stringify([...base.docs.entries()].filter(([k]) => k.startsWith('creditTransactions/')));
  const inf = await B.barrerReservasDeWite({ ahora: AHORA });
  const d = (id) => base.docs.get(`${M.COLECCION_WITE}/${id}`);
  check('M3-7) las reservas retenidas se RETIENEN: ni un Credit se devuelve ni se cobra', JSON.stringify([...base.docs.entries()].filter(([k]) => k.startsWith('creditTransactions/'))) === antes);
  check('M3-8) y quedan pendientes de intervención con su motivo y su creditRequestId (también el trabajo de antes)',
    d('retenido').reconciliacion === 'pendiente_de_intervencion' && d('retenido').creditRequestId === 'wite-r1' && d('retenido').reconciliacionMotivo === 'reserva_retenida_sin_desenlace'
    && d('antiguo').reconciliacion === 'pendiente_de_intervencion' && d('antiguo').creditRequestId === 'wite-r2' && d('retenido').status === 'TRANSFORMING');
  check('M3-9) el atascado sin reserva se cierra FAILED; el de dinero cerrado solo se anota', d('sinReserva').status === 'FAILED' && d('sinReserva').error?.reason === 'abandonado_sin_reserva' && d('cerrado').reconciliacion === 'dinero_cerrado' && d('cerrado').status === 'QUALITY_CHECK');
  check('M3-10) lo vivo y lo terminal no se tocan', d('vivo').reconciliacion === undefined && d('terminado').reconciliacion === undefined);
  check('M3-11) el informe cuenta lo que hizo', inf.retenidas === 2 && inf.sinReserva === 1 && inf.cerradas === 1 && inf.errores === 0, JSON.stringify(inf));
  const otra = await B.barrerReservasDeWite({ ahora: AHORA + 60_000 });
  check('M3-12) otra pasada es idempotente: nada cambia, nada se devuelve', JSON.stringify([...base.docs.entries()].filter(([k]) => k.startsWith('creditTransactions/'))) === antes && otra.retenidas === 2 && d('retenido').reconciliacionDesde === AHORA);
}

console.log('\n── M3 · el código: guarda creditRequestId y lo llama el barrido programado ──');
{
  const wite = leer('functions/src/wite/index.ts');
  const prog = leer('functions/src/settlement/programado.ts');
  check('M3-13) los tres trabajos de WITE (vídeo, foto, animación) guardan su creditRequestId', (wite.match(/creditRequestId: requestIdDelVideo\(/g) || []).length === 3);
  check('M3-14) barridoDeLiquidacion llama a barrerReservasDeWite', /await barrerReservasDeWite\(\)/.test(prog));
  check('M3-15) el barrido no devuelve ni cobra nada: ni refundCredits, ni completeCredits, ni spendCredits', !/refundCredits|completeCredits|spendCredits/.test(leer('functions/src/wite/barrido.ts').replace(/\/\*[\s\S]*?\*\//g, '')));
}

console.log('\n── L6 · generateVideo: sin URL, la reserva vuelve entera ──');
{
  const video = leer('functions/src/creator/video.ts');
  const i = video.indexOf("if (!result.output.url) throw new EngineError('GENERATION_FAILED'");
  const j = video.indexOf('await creditEngine.completeCredits({ userId: uid, requestId, ...(cobrado');
  const catchDevuelve = /\} catch \(error\) \{\s*\/\/ FAILED → reembolso exacto e idempotente\s*await creditEngine\.refundCredits\(/.test(video);
  check('L6-1) sin URL se lanza ANTES de cobrar, y el catch de siempre devuelve la reserva entera', i > 0 && j > i && catchDevuelve);
}

console.log(failures ? `\n${failures} comprobación(es) fallaron` : '\nWITE: reservas colgadas retenidas (C-05) y vídeo sin URL sin cobrar');
process.exit(failures ? 1 : 0);

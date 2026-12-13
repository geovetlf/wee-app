import { Firestore, getFirestore } from 'firebase-admin/firestore';
import { usageTransactionId } from '../credits/creditTransactions';
import { sanitizeForLog } from '../engine/sanitize';
import { COLECCION_WITE, ESTADOS_DE_WITE, ESTADOS_TERMINALES, EstadoDeWite, requestIdDelVideo } from './modelo';

/**
 * LAS RESERVAS COLGADAS DE WITE (auditoría correctiva ronda 2, M3, 2026-11-29).
 *
 * Un trabajo de `identityTransformJobs` reserva Credits (`spendCredits`, requestId `wite-<requestId>`) y los cierra él
 * mismo al terminar. Si el proceso muere a mitad, la reserva quedaba AUTHORIZED para siempre: `barridoDeLiquidacion` solo
 * miraba los trabajos del Core y los de `creatorJobs`. Ahora el trabajo guarda su `creditRequestId` y este barrido —que
 * llama la misma tarea programada— lo mira con la política C-05 (decisión del dueño, 2026-11-12):
 *
 *   · RETENER Y RECONCILIAR, NUNCA DEVOLVER POR TEMPORIZADOR. Una reserva retenida de un trabajo sin desenlace no se
 *     devuelve porque pase el tiempo: el proveedor pudo haber hecho (y cobrado) el trabajo. Se marca
 *     `reconciliacion: 'pendiente_de_intervencion'` con su motivo y su `creditRequestId`, y la resuelve una persona (o el
 *     reconciliador cuando sepa preguntar a ese proveedor).
 *   · Un trabajo atascado SIN reserva (murió antes de reservar) no tiene dinero en juego: se cierra como FAILED.
 *   · Un trabajo atascado cuya reserva ya está cerrada (COMPLETED o REFUNDED) solo se anota: el dinero ya está bien.
 *
 * No llama a ningún proveedor, no cobra y no devuelve nada. Es idempotente: dos pasadas a la vez escriben lo mismo.
 */
export const NO_TERMINALES: readonly EstadoDeWite[] = ESTADOS_DE_WITE.filter((e) => !ESTADOS_TERMINALES.includes(e));
/** Un trabajo vivo nunca pasa de aquí sin moverse (el vídeo, lo más largo de WITE, tiene 20 min de plazo): más, y está muerto. */
export const PLAZO_DE_WITE_MS = 45 * 60_000;
const LIMITE_POR_PASADA = 200;

export type DecisionDeReserva = 'vivo' | 'abandonado_sin_reserva' | 'retener' | 'dinero_cerrado';

/** El requestId de su reserva: el que guarda el trabajo, o el que siempre usó WITE para los trabajos de antes. */
export const creditRequestIdDe = (job: { creditRequestId?: unknown; requestId?: unknown }): string | null =>
  typeof job.creditRequestId === 'string' && job.creditRequestId ? job.creditRequestId
    : typeof job.requestId === 'string' && job.requestId ? requestIdDelVideo(job.requestId) : null;

/** Pura: qué hacer con UN trabajo no terminal, a partir de su edad y del estado de su reserva. Nunca «devolver». */
export const decidirReservaDeWite = (job: { updatedAt?: unknown }, reserva: { status?: unknown } | null, ahora: number, plazoMs = PLAZO_DE_WITE_MS): DecisionDeReserva => {
  const movido = typeof job.updatedAt === 'number' ? job.updatedAt : 0;
  if (ahora - movido < plazoMs) return 'vivo';
  if (!reserva) return 'abandonado_sin_reserva';
  return reserva.status === 'AUTHORIZED' || reserva.status === 'PENDING' ? 'retener' : 'dinero_cerrado';
};

export interface InformeDeWite { mirados: number; retenidas: number; sinReserva: number; cerradas: number; errores: number }

export const barrerReservasDeWite = async (deps: { db?: Firestore; ahora?: number; limite?: number } = {}): Promise<InformeDeWite> => {
  const db = deps.db ?? getFirestore();
  const ahora = deps.ahora ?? Date.now();
  const informe: InformeDeWite = { mirados: 0, retenidas: 0, sinReserva: 0, cerradas: 0, errores: 0 };
  /* Solo filtro por estado (índice de un campo): la edad se mira aquí, así que no hace falta índice compuesto. */
  const snap = await db.collection(COLECCION_WITE).where('status', 'in', [...NO_TERMINALES]).limit(deps.limite ?? LIMITE_POR_PASADA).get();
  for (const doc of snap.docs) {
    const job = doc.data() || {};
    informe.mirados++;
    try {
      const creditRequestId = creditRequestIdDe(job);
      const reserva = creditRequestId ? await db.collection('creditTransactions').doc(usageTransactionId(creditRequestId)).get() : null;
      const decision = decidirReservaDeWite(job, reserva?.exists ? reserva.data() || {} : null, ahora);
      if (decision === 'vivo') continue;
      if (decision === 'abandonado_sin_reserva') {
        informe.sinReserva++;
        await db.runTransaction(async (tx) => {
          const actual = await tx.get(doc.ref);
          if (!NO_TERMINALES.includes(actual.data()?.status)) return;
          tx.update(doc.ref, { status: 'FAILED', updatedAt: ahora, 'timestamps.FAILED': ahora, error: { code: 'GENERATION_FAILED', reason: 'abandonado_sin_reserva' } });
        });
      } else if (decision === 'retener') {
        informe.retenidas++;
        if (job.reconciliacion !== 'pendiente_de_intervencion') {
          await doc.ref.update({ reconciliacion: 'pendiente_de_intervencion', reconciliacionMotivo: 'reserva_retenida_sin_desenlace', creditRequestId, reconciliacionDesde: ahora });
        }
      } else {
        informe.cerradas++;
        if (job.reconciliacion !== 'dinero_cerrado') await doc.ref.update({ reconciliacion: 'dinero_cerrado', creditRequestId, reconciliacionDesde: ahora });
      }
    } catch (error) {
      informe.errores++;
      console.error('WITE · barrido: no se pudo revisar un trabajo', doc.id, sanitizeForLog(error, 200));
    }
  }
  if (informe.retenidas || informe.sinReserva || informe.errores) {
    console.log(`WITE · barrido: mirados=${informe.mirados} retenidas_pendientes=${informe.retenidas} sin_reserva_cerrados=${informe.sinReserva} dinero_cerrado=${informe.cerradas} errores=${informe.errores}`);
  }
  return informe;
};

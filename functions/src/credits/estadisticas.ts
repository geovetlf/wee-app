import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { dailyStatsId, STATS_DOC, StatsDelta, statsUpdate } from './creditTransactions';

/**
 * LAS ESTADÍSTICAS DEL CREDIT ENGINE, FUERA DE LA TRANSACCIÓN DEL SALDO Y EN FRAGMENTOS
 * (auditoría correctiva ronda 2, C-1, 2026-11-29).
 *
 * Antes cada gasto, cobro, ajuste, reembolso o abono escribía `creditStats/global` y `creditStats/daily_<día>` DENTRO de
 * su transacción: todas las transacciones de Credits de Weë tocaban los mismos dos documentos y Firestore las
 * serializaba (~1 operación por segundo para todo Weë). Ahora:
 *
 *   1. El movimiento lleva su delta (`creditTransactions/{id}.statsDelta`), escrito en SU transacción y en SU documento:
 *      ningún documento compartido, ninguna contención entre cuentas.
 *   2. Este disparador (`onDocumentCreated` del movimiento) lo suma, FUERA de la transacción del saldo, a un fragmento
 *      al azar de los dos contadores:
 *
 *        creditStats/global/shards/{0..N-1}
 *        creditStats/daily_YYYY-MM-DD/shards/{0..N-1}          (el día del movimiento, en UTC: el id de siempre)
 *
 *   3. Es IDEMPOTENTE: la suma y la marca `statsAplicadas: true` en el movimiento van en UNA transacción; si el
 *      disparador se repite (Firestore entrega «al menos una vez»), ve la marca y no vuelve a sumar.
 *   4. No tumba nada: el cobro ya está hecho cuando esto corre; si falla, se registra y el movimiento queda con su delta
 *      sin aplicar (se puede reaplicar con `aplicarEstadisticaDelMovimiento`).
 *
 * LECTURA: `leerEstadisticas` suma el documento padre (lo acumulado ANTES de este cambio, que no se migra ni se toca)
 * más sus fragmentos. Es lo que deben usar todos los lectores (panel, consola).
 */

/** Fragmentos por contador. Configurable con CREDIT_STATS_SHARDS (1…200); 20 por defecto. */
export const FRAGMENTOS_POR_DEFECTO = 20;
export const fragmentosDeEstadisticas = (): number => {
  const n = Math.floor(Number(process.env.CREDIT_STATS_SHARDS));
  return Number.isFinite(n) && n >= 1 && n <= 200 ? n : FRAGMENTOS_POR_DEFECTO;
};
export const SUBCOLECCION_DE_FRAGMENTOS = 'shards';

/** Lo mínimo de Firestore que esto necesita: así las pruebas le dan una base en memoria. */
interface Documento { exists: boolean; id: string; data(): Record<string, any> | undefined }
interface Ref { id: string; get(): Promise<Documento>; collection(nombre: string): Coleccion }
interface Coleccion { doc(id: string): Ref; get(): Promise<{ docs: Documento[] }> }
interface Tx { get(ref: Ref): Promise<Documento>; set(ref: Ref, data: Record<string, unknown>, opts?: { merge: boolean }): unknown; update(ref: Ref, data: Record<string, unknown>): unknown }
export interface BaseDeEstadisticas { collection(nombre: string): Coleccion; runTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> }

export interface Herramientas {
  increment: (n: number) => unknown;
  now: () => unknown;
  /** [0, 1): qué fragmento toca. */
  azar?: () => number;
  fragmentos?: number;
}

/** El día (UTC) de un movimiento, a partir de su `createdAt` (Timestamp de Firestore, Date o milisegundos). */
const diaDe = (creado: unknown): Date => {
  if (creado && typeof (creado as { toDate?: unknown }).toDate === 'function') return (creado as { toDate: () => Date }).toDate();
  if (creado instanceof Date) return creado;
  if (typeof creado === 'number' && Number.isFinite(creado) && creado > 1e11) return new Date(creado);
  return new Date();
};

/**
 * Aplica el delta de UN movimiento a un fragmento de cada contador, una sola vez. Devuelve si sumó algo.
 * `ref` es `creditTransactions/{id}`.
 */
export async function aplicarEstadisticaDelMovimiento(db: BaseDeEstadisticas, ref: Ref, h: Herramientas): Promise<boolean> {
  const n = h.fragmentos ?? fragmentosDeEstadisticas();
  const k = Math.min(n - 1, Math.floor((h.azar ?? Math.random)() * n));
  return db.runTransaction(async (tx) => {
    const movimiento = await tx.get(ref);
    const datos = movimiento.data();
    if (!movimiento.exists || !datos || datos.statsAplicadas === true || !datos.statsDelta) return false;
    const update = statsUpdate(datos.statsDelta as StatsDelta, h.increment, h.now);
    const stats = db.collection('creditStats');
    tx.set(stats.doc(STATS_DOC).collection(SUBCOLECCION_DE_FRAGMENTOS).doc(String(k)), update, { merge: true });
    tx.set(stats.doc(dailyStatsId(diaDe(datos.createdAt))).collection(SUBCOLECCION_DE_FRAGMENTOS).doc(String(k)), update, { merge: true });
    tx.update(ref, { statsAplicadas: true });
    return true;
  });
}

/* ── Lectura: padre (histórico) + fragmentos ────────────────────────────── */

const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const esObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v) && !esNumero(v);

/** Suma dos acumulados: números se suman, mapas anidados (byService, transactions) se suman por clave; el resto, el más nuevo. */
export const sumarAcumulados = (a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = { ...a };
  for (const [clave, valor] of Object.entries(b)) {
    const actual = out[clave];
    if (esNumero(valor)) out[clave] = (esNumero(actual) ? actual : 0) + valor;
    else if (esObjeto(valor) && (actual === undefined || esObjeto(actual)) && !(typeof (valor as { toDate?: unknown }).toDate === 'function')) {
      out[clave] = sumarAcumulados((actual as Record<string, unknown>) || {}, valor);
    } else if (clave === 'updatedAt') {
      const ms = (v: unknown) => (v && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : esNumero(v) ? v : 0);
      if (actual === undefined || ms(valor) >= ms(actual)) out[clave] = valor;
    } else if (actual === undefined) out[clave] = valor;
  }
  return out;
};

/** Un contador entero: `creditStats/{id}` (lo de antes) + `creditStats/{id}/shards/*`. */
export async function leerContador(db: BaseDeEstadisticas, id: string): Promise<Record<string, unknown>> {
  const padre = db.collection('creditStats').doc(id);
  const [base, fragmentos] = await Promise.all([padre.get(), padre.collection(SUBCOLECCION_DE_FRAGMENTOS).get()]);
  return fragmentos.docs.reduce((acc, d) => sumarAcumulados(acc, d.data() || {}), (base.data() || {}) as Record<string, unknown>);
}

/** Lo que enseña el panel: el global y los últimos `dias` días (UTC), del más reciente al más antiguo, solo los que tienen algo. */
export async function leerEstadisticas(db: BaseDeEstadisticas, dias = 31, hoy = new Date()): Promise<{ global: Record<string, unknown>; daily: Record<string, unknown>[] }> {
  const ids = Array.from({ length: Math.max(0, Math.min(366, dias)) }, (_, i) => dailyStatsId(new Date(hoy.getTime() - i * 86_400_000)));
  const [global, ...diarios] = await Promise.all([leerContador(db, STATS_DOC), ...ids.map((id) => leerContador(db, id))]);
  return { global, daily: diarios.map((d, i) => ({ id: ids[i], ...d })).filter((d) => Object.keys(d).length > 1) };
}

/* ── El disparador ──────────────────────────────────────────────────────── */

const herramientasReales = (): Herramientas => ({ increment: (n) => FieldValue.increment(n), now: () => FieldValue.serverTimestamp() });

/** No lanza nunca: el movimiento (el dinero) ya está escrito; la estadística es secundaria y reaplicable. */
export const estadisticasDeCredits = onDocumentCreated({ document: 'creditTransactions/{movimientoId}', region: 'us-central1' }, async (event) => {
  const snapshot = event.data;
  if (!snapshot || !snapshot.data()?.statsDelta) return null;
  try {
    await aplicarEstadisticaDelMovimiento(getFirestore() as unknown as BaseDeEstadisticas, snapshot.ref as unknown as Ref, herramientasReales());
  } catch (error) {
    console.error('Credit Engine: no se pudo sumar la estadística del movimiento (queda pendiente, reaplicable):', snapshot.id, error);
  }
  return null;
});

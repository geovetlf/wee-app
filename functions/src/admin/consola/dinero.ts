import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { ms, num, numONulo, reg, ultimosDias } from './comun';

/**
 * DINERO: los Credits de Weë. SOLO LEE el libro del Credit Engine; no suma, no resta, no reembolsa (regla 7).
 *
 *   · Totales: `creditStats/global` (los acumula el motor en cada movimiento).
 *   · Serie de 30 días: `creditStats/daily_YYYY-MM-DD`.
 *   · Reservadas: transacciones `AUTHORIZED` (Credits apartados para un trabajo que aún no se liquidó).
 *   · Compras por proveedor de pago: `creditTransactions` de tipo `purchase` del mes, agrupadas por `source`
 *     (google, apple, mercadopago; lo demás, `otros`). Índice compuesto `creditTransactions(type, createdAt)`.
 *   · Suscripciones: aún no existen como producto: hueco preparado.
 *
 * «Otorgados» es la asignación de prueba histórica: se enseña aparte, nunca como ingreso.
 */
/*
 * LOS TECHOS DE LECTURA, CONFIGURABLES (auditoría L10). Antes eran constantes: con más volumen el panel se quedaba
 * `parcial` y subirlos exigía desplegar código. Ahora salen de variables de entorno con un valor por defecto y un
 * máximo DURO (para que una variable mal escrita no convierta un clic en cien mil lecturas):
 *   WEE_CONSOLA_TECHO_COMPRAS        compras del mes examinadas      2 000 por defecto, de 100 a 20 000
 *   WEE_CONSOLA_TECHO_RESERVAS       reservas AUTHORIZED examinadas  1 000 por defecto, de 100 a 10 000
 *   WEE_CONSOLA_RESERVA_COLGADA_H    horas para llamar «colgada»     2 por defecto, de 1 a 168
 * La respuesta dice el techo aplicado (`techo`), y `parcial` sigue avisando cuando se alcanzó.
 */
const entero = (v: string | undefined, min: number, max: number, porDefecto: number): number => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isInteger(n) && n >= min && n <= max ? n : porDefecto;
};
export const techosDeDinero = (env: Record<string, string | undefined> = process.env) => ({
  compras: entero(env.WEE_CONSOLA_TECHO_COMPRAS, 100, 20_000, 2000),
  reservas: entero(env.WEE_CONSOLA_TECHO_RESERVAS, 100, 10_000, 1000),
  colgadaH: entero(env.WEE_CONSOLA_RESERVA_COLGADA_H, 1, 168, 2),
});
/** 1 USD = 100 Credits (referencia del modelo de compra por importe). */
const CREDITS_POR_USD = 100;

export const PROVEEDORES_DE_PAGO = ['google', 'apple', 'mercadopago'] as const;
type ProveedorDePago = (typeof PROVEEDORES_DE_PAGO)[number] | 'otros';
const proveedorDePago = (source: unknown): ProveedorDePago => {
  const s = typeof source === 'string' ? source.toLowerCase() : '';
  if (s.startsWith('google') || s === 'play') return 'google';
  if (s.startsWith('apple') || s === 'appstore') return 'apple';
  if (s.startsWith('mercadopago') || s === 'mp') return 'mercadopago';
  return 'otros';
};

/**
 * Suma en profundidad los campos numéricos de varios documentos (los mismos campos que escribe el Credit Engine:
 * totales, `byService.{s}.{spent,count,refunded}`, `transactions.{tipo}`…). Lo demás (fechas, textos) se ignora.
 */
export const sumarEnProfundidad = (docs: Array<Record<string, unknown>>): Record<string, unknown> => {
  const salida: Record<string, unknown> = {};
  for (const d of docs) {
    for (const [k, v] of Object.entries(d)) {
      if (typeof v === 'number' && Number.isFinite(v)) salida[k] = (typeof salida[k] === 'number' ? salida[k] as number : 0) + v;
      else if (v && typeof v === 'object' && !Array.isArray(v) && typeof (v as { toMillis?: unknown }).toMillis !== 'function') {
        salida[k] = sumarEnProfundidad([reg(salida[k]), v as Record<string, unknown>]);
      }
    }
  }
  return salida;
};

/**
 * Una estadística de Credits con el esquema repartido del Credit Engine (PR #50, `credits/estadisticas.ts`, misma lógica
 * que su `leerEstadisticas`): el documento padre (lo acumulado ANTES del reparto, que no se migra) + la suma de TODOS
 * sus fragmentos `creditStats/{global|daily_YYYY-MM-DD}/shards/{0..N-1}` (N = CREDIT_STATS_SHARDS, 20 por defecto),
 * con los mismos campos. `existe`: si había algo.
 */
/** Más que cualquier N razonable de CREDIT_STATS_SHARDS; si se alcanzara, la suma seguiría siendo de lo leído. */
const TECHO_DE_FRAGMENTOS = 500;

export const leerEstadisticaRepartida = async (db: Firestore, ids: string[]): Promise<{ datos: Record<string, unknown>; existe: boolean }> => {
  const stats = db.collection('creditStats');
  const partes = await Promise.all(ids.map(async (id) => {
    const [base, fragmentos] = await Promise.all([stats.doc(id).get(), stats.doc(id).collection('shards').limit(TECHO_DE_FRAGMENTOS).get()]);
    return [...(base.exists ? [reg(base.data())] : []), ...fragmentos.docs.map((f) => reg(f.data()))];
  }));
  const docs = partes.flat();
  return { datos: sumarEnProfundidad(docs), existe: docs.length > 0 };
};

export const inicioDelMesUtc = (t: number): number => Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), 1);

export const crearDinero = ({ db, ahora = Date.now, env = process.env }: { db: Firestore; ahora?: () => number; env?: Record<string, string | undefined> }) => ({
  async resumen() {
    const t = ahora();
    const { compras: TECHO_COMPRAS, reservas: TECHO_RESERVAS, colgadaH } = techosDeDinero(env);
    const dias = ultimosDias(t, 30);
    const [global, ...diarios] = await Promise.all([
      leerEstadisticaRepartida(db, ['global']),
      ...dias.map((d) => leerEstadisticaRepartida(db, [`daily_${d}`])),
    ]);
    const g = global.datos;

    const desde = inicioDelMesUtc(t);
    const [compras, reservas] = await Promise.all([
      db.collection('creditTransactions').where('type', '==', 'purchase').where('createdAt', '>=', Timestamp.fromMillis(desde)).orderBy('createdAt', 'desc').limit(TECHO_COMPRAS).get(),
      /* Ordenadas por antigüedad (índice status+createdAt): con más de TECHO, la más antigua sigue siendo la de verdad. */
      db.collection('creditTransactions').where('status', '==', 'AUTHORIZED').orderBy('createdAt', 'asc').limit(TECHO_RESERVAS).get(),
    ]);

    const grupos = new Map<ProveedorDePago, { compras: number; credits: number; usd: number }>();
    let usdEstimado = false;
    for (const doc of compras.docs) {
      const c = doc.data();
      if (c.status !== 'COMPLETED' && c.status !== undefined) continue;
      const p = proveedorDePago(c.source);
      const credits = Math.abs(num(c.amount));
      const usdMeta = numONulo(reg(c.meta).amountUsd) ?? numONulo(reg(c.meta).usd);
      if (usdMeta === null) usdEstimado = true;
      const g0 = grupos.get(p) ?? { compras: 0, credits: 0, usd: 0 };
      g0.compras += 1; g0.credits += credits; g0.usd += usdMeta ?? credits / CREDITS_POR_USD;
      grupos.set(p, g0);
    }
    const porProveedor = [...PROVEEDORES_DE_PAGO, 'otros' as const].map((proveedor) => ({ proveedor, ...(grupos.get(proveedor) ?? { compras: 0, credits: 0, usd: 0 }) }))
      .filter((f) => f.proveedor !== 'otros' || f.compras > 0);
    const total = porProveedor.reduce((a, f) => ({ compras: a.compras + f.compras, credits: a.credits + f.credits, usd: a.usd + f.usd }), { compras: 0, credits: 0, usd: 0 });

    let creditsReservados = 0;
    let masAntigua: number | null = null;
    for (const doc of reservas.docs) {
      const r = doc.data();
      creditsReservados += Math.abs(num(r.authorizedAmount ?? r.amount));
      const c = ms(r.createdAt);
      if (c !== null && (masAntigua === null || c < masAntigua)) masAntigua = c;
    }
    const colgadas = reservas.docs.filter((d) => { const c = ms(d.data().createdAt); return c !== null && c < t - colgadaH * 3_600_000; }).length;

    return {
      totales: {
        vendidos: num(g.totalPurchased),
        otorgadosPrueba: num(g.totalGranted),
        gastados: num(g.totalSpent),
        reembolsados: num(g.totalRefunded),
        enCirculacion: num(g.circulating),
        ingresosUsd: num(g.revenueUsd),
        existe: global.existe,
      },
      reservadas: { cantidad: reservas.size, credits: creditsReservados, colgadas, colgadaH, masAntigua, parcial: reservas.size === TECHO_RESERVAS, techo: TECHO_RESERVAS },
      serie: dias.map((dia, i) => {
        const d = diarios[i].datos;
        return { dia, vendidos: num(d.totalPurchased), gastados: num(d.totalSpent), reembolsados: num(d.totalRefunded), ingresosUsd: num(d.revenueUsd) };
      }),
      compras: { desde, porProveedor, total, usdEstimado, examinadas: compras.size, parcial: compras.size === TECHO_COMPRAS, techo: TECHO_COMPRAS },
      suscripciones: { disponible: false as const, motivo: 'sin-producto' },
      fuente: 'creditStats, creditTransactions',
      ventanaDias: 30,
    };
  },
});

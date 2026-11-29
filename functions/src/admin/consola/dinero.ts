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
const TECHO_COMPRAS = 2000;
const TECHO_RESERVAS = 1000;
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

export const inicioDelMesUtc = (t: number): number => Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), 1);

export const crearDinero = ({ db, ahora = Date.now }: { db: Firestore; ahora?: () => number }) => ({
  async resumen() {
    const t = ahora();
    const dias = ultimosDias(t, 30);
    const stats = db.collection('creditStats');
    const [global, ...diarios] = await Promise.all([stats.doc('global').get(), ...dias.map((d) => stats.doc(`daily_${d}`).get())]);
    const g = reg(global.data());

    const desde = inicioDelMesUtc(t);
    const [compras, reservas] = await Promise.all([
      db.collection('creditTransactions').where('type', '==', 'purchase').where('createdAt', '>=', Timestamp.fromMillis(desde)).orderBy('createdAt', 'desc').limit(TECHO_COMPRAS).get(),
      db.collection('creditTransactions').where('status', '==', 'AUTHORIZED').limit(TECHO_RESERVAS).get(),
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
    const colgadas = reservas.docs.filter((d) => { const c = ms(d.data().createdAt); return c !== null && c < t - 2 * 3_600_000; }).length;

    return {
      totales: {
        vendidos: num(g.totalPurchased),
        otorgadosPrueba: num(g.totalGranted),
        gastados: num(g.totalSpent),
        reembolsados: num(g.totalRefunded),
        enCirculacion: num(g.circulating),
        ingresosUsd: num(g.revenueUsd),
        existe: global.exists,
      },
      reservadas: { cantidad: reservas.size, credits: creditsReservados, colgadas, masAntigua, parcial: reservas.size === TECHO_RESERVAS },
      serie: dias.map((dia, i) => {
        const d = reg(diarios[i].data());
        return { dia, vendidos: num(d.totalPurchased), gastados: num(d.totalSpent), reembolsados: num(d.totalRefunded), ingresosUsd: num(d.revenueUsd) };
      }),
      compras: { desde, porProveedor, total, usdEstimado, examinadas: compras.size, parcial: compras.size === TECHO_COMPRAS },
      suscripciones: { disponible: false as const, motivo: 'sin-producto' },
      fuente: 'creditStats, creditTransactions',
      ventanaDias: 30,
    };
  },
});

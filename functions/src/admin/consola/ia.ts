import { FieldPath, type Firestore } from 'firebase-admin/firestore';
import { argumento, diaUtc, num, reg } from './comun';
import { ADAPTADORES_DE_SALDO, CUENTAS_DE_PROVEEDOR, cuentaDeProveedor, type CuentaDeProveedor, type SaldoDeProveedor } from './saldos';

/**
 * GASTO DE IA POR PROVEEDOR: lo que Weë paga a BytePlus, Google y (preparado) Anthropic. Fuente interna fiable: el libro
 * del motor, acumulado por día en `aiUsage/{YYYY-MM-DD}` (`engine/ledger.ts`): `byProvider.{proveedor}.{calls, usd,
 * usdEnRiesgo}` y `{capacidad}.{proveedor}.{calls, failed, usd, …}`. `usd` es el coste MEDIDO o estimado del proveedor
 * (`providerCost`), nunca los Credits cobrados. `evalUsage` (evaluaciones internas) no entra.
 *
 * Proyección de la factura del mes: lineal sobre los días transcurridos (gasto del mes ÷ días con mes en curso × días
 * del mes). Es una estimación sencilla y se dice cuál es (`metodoDeProyeccion`).
 */
const NOMBRE_VISIBLE: Readonly<Record<CuentaDeProveedor | 'otros', string>> = Object.freeze({
  byteplus: 'BytePlus', google: 'Google Gemini', anthropic: 'Anthropic Claude', otros: 'otros',
});

const leerMes = (v: unknown, ahora: number): string => {
  if (v === undefined || v === null || v === '') return diaUtc(ahora).slice(0, 7);
  if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw argumento('mes inválido');
  return v;
};

export const diasDelMes = (mes: string): number => {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
};

export const proyectar = (usdDelMes: number, diasTranscurridos: number, totalDias: number): number =>
  diasTranscurridos <= 0 ? 0 : (usdDelMes / diasTranscurridos) * totalDias;

interface Acumulado { llamadas: number; fallos: number; usd: number; usdEnRiesgo: number; serie: Map<string, { usd: number; llamadas: number }> }

export const crearIa = ({ db, ahora = Date.now, saldos = ADAPTADORES_DE_SALDO }: { db: Firestore; ahora?: () => number; saldos?: typeof ADAPTADORES_DE_SALDO }) => ({
  async gasto(d: Record<string, unknown>) {
    const t = ahora();
    const mes = leerMes(d.mes, t);
    const totalDias = diasDelMes(mes);
    const hoy = diaUtc(t);
    const enCurso = hoy.slice(0, 7) === mes;
    const diasTranscurridos = enCurso ? Number(hoy.slice(8, 10)) : (mes < hoy.slice(0, 7) ? totalDias : 0);

    const snap = await db.collection('aiUsage')
      .where(FieldPath.documentId(), '>=', `${mes}-01`)
      .where(FieldPath.documentId(), '<=', `${mes}-31`)
      .get();

    const cuentas = new Map<CuentaDeProveedor | 'otros', Acumulado>();
    const nuevo = (): Acumulado => ({ llamadas: 0, fallos: 0, usd: 0, usdEnRiesgo: 0, serie: new Map() });
    const porCapacidad: Array<{ capacidad: string; proveedor: string; cuenta: CuentaDeProveedor | 'otros'; llamadas: number; fallos: number; usd: number }> = [];

    for (const doc of snap.docs) {
      const dia = doc.id;
      const datos = doc.data();
      for (const [capacidad, proveedores] of Object.entries(datos)) {
        if (capacidad === 'updatedAt' || capacidad === 'byProvider') continue;
        for (const [proveedor, crudo] of Object.entries(reg(proveedores))) {
          const p = reg(crudo);
          const cuenta = cuentaDeProveedor(proveedor);
          const a = cuentas.get(cuenta) ?? nuevo();
          a.llamadas += num(p.calls); a.fallos += num(p.failed); a.usd += num(p.usd); a.usdEnRiesgo += num(p.usdEnRiesgo);
          const s = a.serie.get(dia) ?? { usd: 0, llamadas: 0 };
          s.usd += num(p.usd); s.llamadas += num(p.calls);
          a.serie.set(dia, s);
          cuentas.set(cuenta, a);
          const fila = porCapacidad.find((f) => f.capacidad === capacidad && f.proveedor === proveedor);
          if (fila) { fila.llamadas += num(p.calls); fila.fallos += num(p.failed); fila.usd += num(p.usd); }
          else porCapacidad.push({ capacidad, proveedor, cuenta, llamadas: num(p.calls), fallos: num(p.failed), usd: num(p.usd) });
        }
      }
    }

    const diasDeLaSerie = Array.from({ length: totalDias }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`);
    const saldosLeidos = await Promise.all(CUENTAS_DE_PROVEEDOR.map(async (c): Promise<[CuentaDeProveedor, SaldoDeProveedor]> => {
      try { return [c, await saldos[c].saldoDisponible()]; } catch { return [c, { estado: 'error', disponibleUsd: null, actualizadoEn: null, requiere: [], fuente: 'adaptador' }]; }
    }));
    const saldoDe = new Map(saldosLeidos);

    const ids: Array<CuentaDeProveedor | 'otros'> = [...CUENTAS_DE_PROVEEDOR, ...(cuentas.has('otros') ? ['otros' as const] : [])];
    const proveedores = ids.map((id) => {
      const a = cuentas.get(id) ?? nuevo();
      return {
        id,
        nombre: NOMBRE_VISIBLE[id],
        llamadas: a.llamadas,
        fallos: a.fallos,
        usd: a.usd,
        usdEnRiesgo: a.usdEnRiesgo,
        proyeccionUsd: proyectar(a.usd, diasTranscurridos, totalDias),
        serie: diasDeLaSerie.map((dia) => ({ dia, usd: a.serie.get(dia)?.usd ?? 0, llamadas: a.serie.get(dia)?.llamadas ?? 0 })),
        saldo: id === 'otros' ? null : saldoDe.get(id) ?? null,
        /* Anthropic: el adaptador de saldo y el de moderación existen; mientras la IA de moderación esté apagada no hay gasto. */
        preparado: id === 'anthropic' && a.llamadas === 0,
      };
    });
    const total = proveedores.reduce((x, p) => ({ usd: x.usd + p.usd, usdEnRiesgo: x.usdEnRiesgo + p.usdEnRiesgo, proyeccionUsd: x.proyeccionUsd + p.proyeccionUsd, llamadas: x.llamadas + p.llamadas }), { usd: 0, usdEnRiesgo: 0, proyeccionUsd: 0, llamadas: 0 });

    return {
      mes,
      diasDelMes: totalDias,
      diasTranscurridos,
      diasConDatos: snap.size,
      proveedores,
      total,
      porCapacidad: porCapacidad.sort((a, b) => b.usd - a.usd),
      metodoDeProyeccion: 'lineal-dias-transcurridos' as const,
      fuente: 'aiUsage',
    };
  },
});

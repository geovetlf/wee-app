import { HttpsError } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { diaUtc } from './comun';

/**
 * EL LÍMITE DE FRECUENCIA DE LA REVELACIÓN (auditoría M9). Revelar qué caras son de una cuenta queda auditado, pero
 * con una sesión de dueño robada se podría hacer en bucle. Un contador TRANSACCIONAL por persona y día
 * (`adminRateLimits/{uid}_{YYYY-MM-DD}`, cerrado a los clientes) lo frena: por defecto 20 al día, configurable con
 * `WEE_ADMIN_REVELACIONES_DIA` y nunca más de 50. Pasado el tope: `resource-exhausted` (`details.motivo =
 * 'limite-de-revelaciones'`), y quien llama deja la entrada `denegado` en la auditoría.
 */
export const COLECCION_DE_LIMITES = 'adminRateLimits';
export const TOPE_MAXIMO_DE_REVELACIONES = 50;
export const TOPE_POR_DEFECTO_DE_REVELACIONES = 20;

export const topeDeRevelaciones = (env: Record<string, string | undefined> = process.env): number => {
  const n = Number(env.WEE_ADMIN_REVELACIONES_DIA);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, TOPE_MAXIMO_DE_REVELACIONES) : TOPE_POR_DEFECTO_DE_REVELACIONES;
};

export const crearLimiteDeRevelaciones = ({ db, env = process.env }: { db: Firestore; env?: Record<string, string | undefined> }) =>
  async (uid: string, ahora: number): Promise<{ usadas: number; tope: number }> => {
    const tope = topeDeRevelaciones(env);
    const dia = diaUtc(ahora);
    const ref = db.collection(COLECCION_DE_LIMITES).doc(`${uid}_${dia}`);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const usadas = Number(snap.data()?.revelaciones) || 0;
      if (usadas >= tope) throw new HttpsError('resource-exhausted', 'limite-de-revelaciones', { motivo: 'limite-de-revelaciones', tope });
      tx.set(ref, { uid, dia, revelaciones: usadas + 1, actualizadoEn: ahora });
      return { usadas: usadas + 1, tope };
    });
  };

/**
 * EL TOPE DE `comunidad.recalcular` (auditoría ronda 2, B-5). Recalcular es caro (hasta 60 días de agregados en una sola
 * llamada) y, con una sesión de dueño robada, se podría repetir en bucle. Además de exigir autenticación reciente
 * (`sensible`), un contador TRANSACCIONAL GLOBAL por día (`adminRateLimits/recalculo_{YYYY-MM-DD}`) pone:
 *   · FRECUENCIA: entre dos recálculos manuales, al menos `WEE_CONSOLA_RECALCULO_INTERVALO_MIN` minutos (15 por defecto,
 *     de 1 a 1 440);
 *   · COSTE: como mucho `WEE_CONSOLA_RECALCULO_DIAS_DIA` días recalculados en total por día UTC (120 por defecto, de 1 a
 *     366). Cada día recalculado cuesta un número acotado de agregados `count()` (`estadisticas.ts`), así que este tope
 *     es el techo de lecturas que se pueden gastar a mano en un día.
 * Pasado cualquiera: `resource-exhausted` con `details.motivo` = `recalculo-reciente` o `recalculo-sin-cupo`, y la
 * entrada `denegado` en la auditoría (la deja `escrituraAuditada`). El programado horario no pasa por aquí.
 */
export const INTERVALO_POR_DEFECTO_DE_RECALCULO_MIN = 15;
export const DIAS_POR_DEFECTO_DE_RECALCULO = 120;
const enRango = (v: unknown, min: number, max: number, porDefecto: number): number => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isInteger(n) && n >= min && n <= max ? n : porDefecto;
};
export const topesDeRecalculo = (env: Record<string, string | undefined> = process.env) => ({
  intervaloMin: enRango(env.WEE_CONSOLA_RECALCULO_INTERVALO_MIN, 1, 1440, INTERVALO_POR_DEFECTO_DE_RECALCULO_MIN),
  diasPorDia: enRango(env.WEE_CONSOLA_RECALCULO_DIAS_DIA, 1, 366, DIAS_POR_DEFECTO_DE_RECALCULO),
});

export const crearLimiteDeRecalculo = ({ db, env = process.env }: { db: Firestore; env?: Record<string, string | undefined> }) =>
  async (dias: number, ahora: number): Promise<{ recalculos: number; diasUsados: number; diasPorDia: number }> => {
    const { intervaloMin, diasPorDia } = topesDeRecalculo(env);
    const dia = diaUtc(ahora);
    const ref = db.collection(COLECCION_DE_LIMITES).doc(`recalculo_${dia}`);
    return db.runTransaction(async (tx) => {
      const datos = (await tx.get(ref)).data() ?? {};
      const recalculos = Number(datos.recalculos) || 0;
      const diasUsados = Number(datos.dias) || 0;
      const ultimo = Number(datos.ultimoEn);
      if (Number.isFinite(ultimo) && ultimo > 0 && ahora - ultimo < intervaloMin * 60_000) {
        throw new HttpsError('resource-exhausted', 'recalculo-reciente', { motivo: 'recalculo-reciente', esperarMs: intervaloMin * 60_000 - (ahora - ultimo) });
      }
      if (diasUsados + dias > diasPorDia) {
        throw new HttpsError('resource-exhausted', 'recalculo-sin-cupo', { motivo: 'recalculo-sin-cupo', quedan: Math.max(0, diasPorDia - diasUsados), diasPorDia });
      }
      tx.set(ref, { dia, recalculos: recalculos + 1, dias: diasUsados + dias, ultimoEn: ahora, actualizadoEn: ahora });
      return { recalculos: recalculos + 1, diasUsados: diasUsados + dias, diasPorDia };
    });
  };

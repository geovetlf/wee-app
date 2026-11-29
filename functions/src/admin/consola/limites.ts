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

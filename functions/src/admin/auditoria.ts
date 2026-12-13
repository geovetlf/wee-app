import { randomBytes } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { sanitizeForLog } from '../engine/sanitize';
import { HttpsError } from 'firebase-functions/v2/https';
import type { RolDePlataforma } from './permisos';

/**
 * EL REGISTRO DE AUDITORÍA DE ADMINISTRACIÓN: `adminAudit/{id}`.
 *
 * Quién hizo qué, sobre qué, cuándo, con qué resultado y con qué correlación. Las reglas lo cierran a todos los
 * clientes; lo escribe solo el servidor y SOLO lo CREA: este módulo no ofrece actualizar ni borrar, y `create` falla si
 * el documento ya existe. La consola no tiene forma de modificarlo.
 *
 * Lo usan todas las puertas de administración (`autorizacion.ts`). Es **solo añadir**: un mismo acto son varias entradas
 * con la misma `correlationId`. `intento` se escribe antes de una escritura, y `ok` o `error` cuando se sabe cómo
 * acabó. Un `intento` sin cierre es lo que hay que conciliar; nunca se registra éxito por adelantado.
 *
 * No guarda secretos: `metadatos` solo admite valores simples, descarta las claves que parecen credenciales y pasa
 * los textos por `sanitizeForLog`.
 */
export const COLECCION_DE_AUDITORIA = 'adminAudit';
export const VERSION_DE_AUDITORIA = 1;

export type ResultadoDeAuditoria = 'intento' | 'ok' | 'denegado' | 'error';

export interface EntradaDeAuditoria {
  actorUid: string;
  actorRol: RolDePlataforma | null;
  /** `callable.action`. */
  accion: string;
  recurso: { tipo: string; id?: string };
  resultado: ResultadoDeAuditoria;
  correlationId: string;
  codigoDeError?: string;
  /** Lo que dio quien actúa, si lo dio. Saneado y recortado; nunca un texto de otra persona. */
  motivo?: string;
  /** El motivo de una lista cerrada (p. ej. de la revelación), y el texto que lo explica, en campos separados (L7). */
  motivoCodigo?: string;
  detalle?: string;
  metadatos?: Record<string, unknown>;
}

export type RegistroDeAuditoria = EntradaDeAuditoria & { v: number; en: number; entorno: string };

export const RESULTADOS_DE_AUDITORIA: readonly ResultadoDeAuditoria[] = ['intento', 'ok', 'denegado', 'error'];
/** Los filtros que admite la lectura del registro (L9): todos de igualdad. */
export interface FiltrosDeAuditoria { resultado?: ResultadoDeAuditoria; accion?: string; actorUid?: string }

const CLAVE_SENSIBLE = /pass|secret|token|credential|api[_-]?key|authorization|cookie|private/i;
const MAX_METADATOS = 20;
const MAX_TEXTO = 200;
const MAX_ACTOR = 128;
const MAX_DETALLE = 300;

/** Solo valores simples, sin claves que parezcan credenciales y con los textos saneados. Lo demás no se guarda. */
export const metadatosSeguros = (entrada: Record<string, unknown> | undefined): Record<string, string | number | boolean> => {
  const salida: Record<string, string | number | boolean> = {};
  for (const [clave, valor] of Object.entries(entrada ?? {}).slice(0, MAX_METADATOS)) {
    if (CLAVE_SENSIBLE.test(clave)) continue;
    if (typeof valor === 'string') salida[clave] = sanitizeForLog(valor, MAX_TEXTO);
    else if (typeof valor === 'boolean' || (typeof valor === 'number' && Number.isFinite(valor))) salida[clave] = valor;
  }
  return salida;
};

export const nuevaCorrelacion = (): string => `adm_${randomBytes(12).toString('hex')}`;

export interface DepsDeAuditoria {
  db: Firestore;
  ahora?: () => number;
  /** El proyecto en el que corre (`GCLOUD_PROJECT`): cada entrada dice de qué entorno es. */
  entorno?: string;
}

/**
 * La entrada tal como se guarda. Pura, para quien tiene que escribirla DENTRO de su propia transacción (la decisión de
 * moderación de la consola v2): mismo esquema, mismo saneado, misma colección.
 */
export const registroDeAuditoria = (e: EntradaDeAuditoria, { en, entorno }: { en: number; entorno: string }): RegistroDeAuditoria => ({
  v: VERSION_DE_AUDITORIA,
  en,
  entorno,
  actorUid: String(e.actorUid).slice(0, MAX_ACTOR),
  actorRol: e.actorRol,
  accion: sanitizeForLog(e.accion, MAX_TEXTO),
  recurso: { tipo: sanitizeForLog(e.recurso.tipo, MAX_TEXTO), ...(e.recurso.id ? { id: sanitizeForLog(e.recurso.id, MAX_TEXTO) } : {}) },
  resultado: e.resultado,
  correlationId: sanitizeForLog(e.correlationId, MAX_TEXTO),
  ...(e.codigoDeError ? { codigoDeError: sanitizeForLog(e.codigoDeError, MAX_TEXTO) } : {}),
  ...(e.motivo ? { motivo: sanitizeForLog(e.motivo, MAX_TEXTO) } : {}),
  ...(e.motivoCodigo ? { motivoCodigo: sanitizeForLog(e.motivoCodigo, 64) } : {}),
  ...(e.detalle ? { detalle: sanitizeForLog(e.detalle, MAX_DETALLE) } : {}),
  metadatos: metadatosSeguros(e.metadatos),
});

export const entornoActual = (): string => process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'desconocido';

export const crearAuditoria = ({ db, ahora = Date.now, entorno = entornoActual() }: DepsDeAuditoria) => {
  const coleccion = () => db.collection(COLECCION_DE_AUDITORIA);
  return {
    /**
     * Crea la entrada; si no se puede, lanza. Quien llama decide: una lectura de administración NO devuelve datos si no
     * ha quedado constancia, y una escritura no se hace si no ha podido dejar su `intento`.
     */
    async registrar(e: EntradaDeAuditoria): Promise<RegistroDeAuditoria> {
      const registro = registroDeAuditoria(e, { en: ahora(), entorno });
      await coleccion().doc().create(registro);
      return registro;
    },
    /**
     * Las entradas, de más a menos reciente, con FILTROS en el servidor y CURSOR (auditoría L9). Antes solo había «las
     * últimas N», y filtrar era buscar en lo cargado: lo que pasó hace mil entradas no se podía encontrar.
     *   · Filtros (igualdad, combinables): `resultado`, `accion`, `actorUid`. Índices `(campo, en DESC)` en
     *     `firestore.indexes.json`; varios filtros a la vez los combina Firestore (fusión de índices).
     *   · Cursor: el id de la última entrada devuelta. Se sigue DESPUÉS de ese documento (`startAfter(doc)`), así que dos
     *     entradas con el mismo `en` no se repiten ni se pierden. Si el documento ya no existe, se dice.
     * Devuelve `cursor` solo si la página vino llena (puede haber más).
     */
    async leer({ limit, cursor, filtros = {} }: { limit: number; cursor?: string; filtros?: FiltrosDeAuditoria }): Promise<{ items: RegistroDeAuditoria[]; cursor?: string }> {
      let q: FirebaseFirestore.Query = coleccion();
      if (filtros.resultado) q = q.where('resultado', '==', filtros.resultado);
      if (filtros.accion) q = q.where('accion', '==', filtros.accion);
      if (filtros.actorUid) q = q.where('actorUid', '==', filtros.actorUid);
      q = q.orderBy('en', 'desc');
      if (cursor) {
        const ultimo = await coleccion().doc(cursor).get();
        if (!ultimo.exists) throw new HttpsError('failed-precondition', 'El punto de continuación ya no existe');
        q = q.startAfter(ultimo);
      }
      const snap = await q.limit(limit).get();
      const items = snap.docs.map((d) => d.data() as RegistroDeAuditoria);
      return { items, ...(snap.docs.length === limit ? { cursor: snap.docs[snap.docs.length - 1].id } : {}) };
    },
  };
};

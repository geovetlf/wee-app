import { HttpsError } from 'firebase-functions/v2/https';
import { nuevaCorrelacion } from '../auditoria';
import { autorizarAdministracion, escrituraAuditada, lecturaAuditada, lecturaSinAuditar, type DepsDeOperacion } from '../autorizacion';
import { soloFichas } from '../operaciones';
import { rolDe, type Permiso, type SesionDeAuth } from '../permisos';
import { PERMISO_DE_DECISION, DECISIONES, type Decision } from './catalogoDeModeracion';
import { crearComunidad } from './comunidad';
import { crearConfig } from './config';
import { crearCuentas, leerRevelacion } from './cuentas';
import { crearDinero } from './dinero';
import { crearIa } from './ia';
import { crearModeracionDeConsola, leerCasoId, leerDecision } from './moderacion';

/**
 * `consolaAdmin`: LO QUE LA CONSOLA v2 NECESITA DEL SERVIDOR. Una callable, una acción por pantalla, todas por la MISMA
 * puerta que `opsAdmin` (`autorizacion.ts`: relee Auth en cada llamada, matriz de `permisos.ts`, rechazos auditados):
 *
 *   acción                    permiso                       constancia
 *   dinero.resumen            finance.read                  agregado (sin personas): no se audita
 *   ia.gasto                  finance.read                  agregado
 *   comunidad.resumen         community.read                agregado
 *   config.puertas            config.read                   agregado
 *   cuentas.revelarVinculo    moderation.identity.read      lectura auditada CON motivo (solo el dueño)
 *   moderacion.cola           moderation.read               lectura auditada
 *   moderacion.caso           moderation.read               lectura auditada (recurso = el caso)
 *   moderacion.metricas       moderation.read               agregado
 *   moderacion.ia             moderation.read               agregado
 *   moderacion.decidir        según la decisión (Core)      en la MISMA transacción que la decisión
 *   moderacion.sugerir        moderation.ai.suggest         escritura auditada (puede gastar dinero de Weë)
 *
 * Nada aquí mueve Credits, ni cambia configuración, ni toca Firebase Auth.
 */
export interface DepsDeConsola extends DepsDeOperacion {
  dinero: ReturnType<typeof crearDinero>;
  ia: ReturnType<typeof crearIa>;
  comunidad: ReturnType<typeof crearComunidad>;
  config: ReturnType<typeof crearConfig>;
  cuentas: ReturnType<typeof crearCuentas>;
  moderacion: ReturnType<typeof crearModeracionDeConsola>;
}

export const ACCIONES_DE_CONSOLA = Object.freeze([
  'dinero.resumen', 'ia.gasto', 'comunidad.resumen', 'config.puertas', 'cuentas.revelarVinculo',
  'moderacion.cola', 'moderacion.caso', 'moderacion.metricas', 'moderacion.ia', 'moderacion.decidir', 'moderacion.sugerir',
] as const);

const accionDe = (data: Record<string, unknown>): string => (typeof data.action === 'string' ? data.action : '');
const conHora = <T extends object>(datos: T) => ({ ...datos, generadoEn: Date.now() });

export const atenderConsola = async (d: DepsDeConsola, auth: SesionDeAuth | undefined, data: Record<string, unknown>): Promise<unknown> => {
  const action = accionDe(data);
  const accion = `consolaAdmin.${action}`;
  const agregado = <T extends object>(permiso: Permiso, tipo: string, fn: () => Promise<T>) =>
    lecturaSinAuditar({ accion, permiso, recurso: { tipo } }, auth, async () => conHora(await fn()), d);

  switch (action) {
    case 'dinero.resumen': return agregado('finance.read', 'creditStats', () => d.dinero.resumen());
    case 'ia.gasto': return agregado('finance.read', 'aiUsage', () => d.ia.gasto(data));
    case 'comunidad.resumen': return agregado('community.read', 'comunidad', () => d.comunidad.resumen());
    case 'config.puertas': return agregado('config.read', 'puertas', () => d.config.puertas());
    case 'moderacion.metricas': return agregado('moderation.read', 'reports', () => d.moderacion.metricas());
    case 'moderacion.ia': return agregado('moderation.read', 'aiSettings', () => d.moderacion.estadoDeIa());

    case 'cuentas.revelarVinculo': {
      /* Sin motivo válido no hay revelación, y la entrada inválida no llega ni a la auditoría con datos raros. */
      const p = leerRevelacion(data);
      return lecturaAuditada({
        accion, permiso: 'moderation.identity.read', recurso: { tipo: 'vinculoDeCaras', id: p.perfilId ?? p.casoId },
        motivo: `${p.motivo}: ${p.detalle}`, metadatos: soloFichas({ motivo: p.motivo, ...(p.casoId ? { casoId: p.casoId } : {}) }),
      }, auth, () => d.cuentas.revelarVinculo(p), d);
    }
    case 'moderacion.cola':
      return lecturaAuditada({ accion, permiso: 'moderation.read', recurso: { tipo: 'colaDeModeracion' }, metadatos: soloFichas({ limit: data.limit }) }, auth, () => d.moderacion.cola(data), d);
    case 'moderacion.caso': {
      const casoId = (() => { try { return leerCasoId(data.casoId).casoId; } catch { return undefined; } })();
      return lecturaAuditada({ accion, permiso: 'moderation.read', recurso: { tipo: 'casoDeModeracion', ...(casoId ? { id: casoId } : {}) } }, auth, () => d.moderacion.caso(data), d);
    }
    case 'moderacion.sugerir': {
      const casoId = leerCasoId(data.casoId).casoId;
      return escrituraAuditada({ accion, permiso: 'moderation.ai.suggest', recurso: { tipo: 'casoDeModeracion', id: casoId } }, auth, () => d.moderacion.sugerir(data), d);
    }
    case 'moderacion.decidir': {
      const correlationId = nuevaCorrelacion();
      const decision = typeof data.decision === 'string' && (DECISIONES as readonly string[]).includes(data.decision) ? data.decision as Decision : null;
      const casoId = (() => { try { return leerCasoId(data.casoId).casoId; } catch { return undefined; } })();
      const recurso = { tipo: 'casoDeModeracion', ...(casoId ? { id: casoId } : {}) };
      /* Primero quién y con qué permiso (una decisión desconocida pide el permiso mínimo y luego se rechaza). */
      const sesion = await autorizarAdministracion(d, auth, { accion, permiso: decision ? PERMISO_DE_DECISION[decision] : 'moderation.review', recurso, metadatos: soloFichas({ decision: decision ?? 'invalida' }) }, correlationId);
      try {
        const p = leerDecision(data);
        return await d.moderacion.decidir(sesion, p, correlationId);
      } catch (e) {
        /* La transacción no hizo nada: se apunta el intento fallido (sin el motivo libre) y se devuelve el error tal cual. */
        try {
          await d.auditoria.registrar({ actorUid: sesion.uid, actorRol: rolDe(sesion), accion, recurso, resultado: 'error', correlationId, codigoDeError: e instanceof HttpsError ? (e.message.match(/^[a-z-]+$/) ? e.message : e.code) : 'internal', metadatos: soloFichas({ decision: decision ?? 'invalida' }) });
        } catch { /* sin constancia del fallo: la decisión tampoco se hizo */ }
        throw e;
      }
    }
    default:
      return lecturaSinAuditar({ accion: 'consolaAdmin.desconocida', permiso: 'ops.read', recurso: { tipo: 'consolaAdmin' } }, auth, () => {
        throw new HttpsError('invalid-argument', 'Acción desconocida');
      }, d);
  }
};

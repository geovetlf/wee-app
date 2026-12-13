import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { assertUserId } from '../credits/creditValidation';
import { leerNumeroDeCuenta } from './consola/numeros';
import { crearAuditoria, RESULTADOS_DE_AUDITORIA, type FiltrosDeAuditoria, type ResultadoDeAuditoria } from './auditoria';
import { crearRegistroDeAccesos, dependencias, lecturaAuditada, lecturaSinAuditar, puertaDeConsola, sesionAdministrativa, type DepsDeOperacion, type RegistroDeAccesos } from './autorizacion';
import { capacidades, crearLecturas, leerLimite, type Visibilidad } from './lecturas';
import { soloFichas } from './operaciones';
import { atenderConsola, type DepsDeConsola } from './consola';
import { crearComunidad } from './consola/comunidad';
import { crearConfig } from './consola/config';
import { crearCuentas, leerPerfilId } from './consola/cuentas';
import { crearDinero } from './consola/dinero';
import { crearIa } from './consola/ia';
import { crearModeracionDeConsola } from './consola/moderacion';
import { crearLimiteDeRevelaciones } from './consola/limites';
import { calcularDia, calcularTotales } from './consola/estadisticas';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { CONSOLA_SECRETS } from '../secrets';
import { permisosDe, rolDe, tienePermiso, type Permiso, type SesionDeAuth } from './permisos';

/**
 * LAS LECTURAS DE ADMINISTRACIÓN: `opsAdmin` y `accountsAdmin`. SOLO LEEN: no ejecutan trabajos, no tocan cuentas, ni
 * Credits, ni configuración. Lo único que escriben es su propia constancia en `adminAudit`.
 *
 * Orden en cada llamada, sin excepciones (`autorizacion.ts`):
 *   1. ¿hay sesión, sigue siendo administración AHORA y tiene el permiso? Un intento denegado de alguien que SÍ es
 *      administración queda en la auditoría; el de cualquier otra sesión solo va al registro, para que nadie pueda
 *      llenar la colección a golpes.
 *   2. Se valida la entrada y se lee.
 *   3. Se registra en `adminAudit`. **Si no queda constancia, no se devuelven los datos** (`unavailable`).
 *
 * `quienSoy` y `capacidades` no devuelven datos de nadie y no se auditan. `quienSoy` responde a cualquier administración,
 * también sin rol, para que la consola sepa qué enseñar; a una sesión que no es administración le dice `permission-denied`.
 */
const OPTS = { region: 'us-central1' as const, timeoutSeconds: 30 };

type Sesion = SesionDeAuth | undefined;

export interface DepsDeAdministracion extends DepsDeOperacion {
  /** Los intentos de entrar de quien no es administración (con tope). Por defecto, sobre la Firestore real. */
  accesos?: RegistroDeAccesos;
  lecturas: ReturnType<typeof crearLecturas>;
  /** Una cara de una cuenta (`accountsAdmin.perfil`). Por defecto, sobre la Firestore real. */
  cuentas?: ReturnType<typeof crearCuentas>;
}

const deps = (): DepsDeAdministracion => ({
  auditoria: crearAuditoria({ db: dependencias.db() }),
  accesos: crearRegistroDeAccesos({ db: dependencias.db() }),
  lecturas: crearLecturas({ db: dependencias.db(), auth: dependencias.auth }),
});

const visibilidad = (auth: SesionDeAuth): Visibilidad => ({ cuentas: tienePermiso(auth, 'accounts.read'), costes: tienePermiso(auth, 'finance.read') });

/** Solo los filtros: ni identificadores largos ni texto libre. */
const filtros = (data: Record<string, unknown>, claves: string[]): Record<string, unknown> =>
  soloFichas(Object.fromEntries(claves.filter((k) => data[k] !== undefined).map((k) => [k, data[k]])));

/**
 * La consulta del registro de auditoría (L9), validada: `resultado` de la lista cerrada, `accion` con forma de
 * `callable.accion`, `actorUid` con forma de uid y `cursor` con forma de id de documento. Lo demás se rechaza.
 */
export const leerConsultaDeAuditoria = (data: Record<string, unknown>): { cursor?: string; filtros: FiltrosDeAuditoria } => {
  const vacio = (v: unknown) => v === undefined || v === null || v === '';
  const mal = (campo: string) => new HttpsError('invalid-argument', `${campo} inválido`);
  const filtros: FiltrosDeAuditoria = {};
  if (!vacio(data.resultado)) {
    if (typeof data.resultado !== 'string' || !(RESULTADOS_DE_AUDITORIA as readonly string[]).includes(data.resultado)) throw mal('resultado');
    filtros.resultado = data.resultado as ResultadoDeAuditoria;
  }
  if (!vacio(data.accion)) {
    if (typeof data.accion !== 'string' || !/^[A-Za-z][A-Za-z0-9]{0,40}(\.[A-Za-z][A-Za-z0-9]{0,40}){1,3}$/.test(data.accion)) throw mal('accion');
    filtros.accion = data.accion;
  }
  if (!vacio(data.actorUid)) {
    const uid = uidValido(data.actorUid);
    if (!uid) throw mal('actorUid');
    filtros.actorUid = uid;
  }
  let cursor: string | undefined;
  if (!vacio(data.cursor)) {
    if (typeof data.cursor !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(data.cursor)) throw mal('cursor');
    cursor = data.cursor;
  }
  return { filtros, ...(cursor ? { cursor } : {}) };
};

/** Nunca `String(x)` sobre lo que llega sin autenticar: `{ toString: 1 }` lanzaría antes de comprobar la sesión. */
const accionDe = (data: Record<string, unknown>): string => (typeof data.action === 'string' ? data.action : '');

/** Un identificador de cuenta solo llega a la auditoría si lo es: quién miró a quién, y nada que no sea eso. */
const uidValido = (v: unknown): string | undefined => {
  try { return assertUserId(v); } catch { return undefined; }
};

export const atenderOps = async (d0: DepsDeAdministracion, auth: Sesion, data: Record<string, unknown>): Promise<unknown> => {
  const action = accionDe(data);
  /* La puerta de la consola (Google, rol, correo verificado) antes que nada; la sesión ya releída se reutiliza. */
  const sesionDeConsola = await puertaDeConsola(d0, auth, `opsAdmin.${action}`);
  const d: DepsDeAdministracion = { ...d0, vigente: async () => sesionDeConsola };
  const peticion = (permiso: Permiso, tipo: string, claves: string[], id?: string) =>
    ({ accion: `opsAdmin.${action}`, permiso, recurso: { tipo, ...(id ? { id } : {}) }, metadatos: filtros(data, claves) });
  const leer = <T extends object>(permiso: Permiso, tipo: string, claves: string[], fn: (ver: Visibilidad) => Promise<T>, id?: string) =>
    lecturaAuditada(peticion(permiso, tipo, claves, id), auth, (sesion) => fn(visibilidad(sesion)), d);

  switch (action) {
    case 'quienSoy': {
      const sesion = await sesionAdministrativa(auth, d);
      return { rol: rolDe(sesion), permisos: permisosDe(sesion), entorno: process.env.GCLOUD_PROJECT ?? 'desconocido' };
    }
    case 'capacidades':
      return lecturaSinAuditar(peticion('ops.read', 'capacidades', []), auth, () => capacidades(), d);
    case 'trabajos':
      return leer('ops.read', 'jobs', ['estado', 'limit'], (ver) => d.lecturas.trabajos(data, ver));
    case 'atascados':
      return leer('ops.read', 'jobs', ['minutos', 'limit'], (ver) => d.lecturas.atascados(data, ver));
    case 'cola':
      return leer('ops.read', 'jobQueue', ['limit'], (ver) => d.lecturas.cola(data, ver));
    case 'creaciones':
      /* Si se busca por cuenta, esa cuenta es justo lo que hay que poder auditar. */
      return leer('ops.read', 'creatorJobs', ['experiencia', 'estado', 'limit'], (ver) => d.lecturas.creaciones(data, ver), uidValido(data.uid));
    case 'creacionesAtascadas':
      return leer('ops.read', 'creatorJobs', ['minutos', 'limit'], (ver) => d.lecturas.creacionesAtascadas(data, ver));
    case 'producciones':
      return leer('ops.read', 'productions', ['limit'], (ver) => d.lecturas.producciones(data, ver));
    case 'generaciones':
      return leer('ai.read', 'aiGenerations', ['experiencia', 'proveedor', 'limit'], (ver) => d.lecturas.generaciones(data, ver));
    case 'usoIa':
      return leer('ai.read', 'aiUsage', ['dia'], (ver) => d.lecturas.usoIa(data, ver));
    case 'reservas':
      return leer('finance.read', 'creditTransactions', ['minutos', 'limit'], (ver) => d.lecturas.reservas(data, ver));
    case 'auditoria':
      /* L9: filtros en el servidor (resultado, acción, quién) y cursor. Los filtros se validan antes de leer. */
      return leer('audit.read', 'adminAudit', ['limit', 'resultado', 'accion'], async () => {
        const limit = leerLimite(data.limit);
        const consulta = leerConsultaDeAuditoria(data);
        const { items, cursor } = await d.auditoria.leer({ limit, ...consulta });
        return { items, fuente: 'adminAudit', truncado: cursor !== undefined, ...(cursor ? { cursor } : {}) };
      }, uidValido(data.actorUid));
    default:
      return lecturaSinAuditar({ accion: 'opsAdmin.desconocida', permiso: 'ops.read', recurso: { tipo: 'opsAdmin' } }, auth, () => {
        throw new HttpsError('invalid-argument', 'Acción desconocida');
      }, d);
  }
};

export const atenderCuentas = async (d0: DepsDeAdministracion, auth: Sesion, data: Record<string, unknown>): Promise<unknown> => {
  const action = accionDe(data);
  const sesionDeConsola = await puertaDeConsola(d0, auth, `accountsAdmin.${action}`);
  const d: DepsDeAdministracion = { ...d0, vigente: async () => sesionDeConsola };
  if (action === 'perfil') {
    /* UNA cara, por su id o su @usuario: nunca la cuenta que hay detrás ni la otra cara. */
    const id = (() => { try { return leerPerfilId(data.perfilId); } catch { return undefined; } })();
    return lecturaAuditada({ accion: 'accountsAdmin.perfil', permiso: 'accounts.read', recurso: { tipo: 'perfil', ...(id ? { id } : {}) } }, auth, () => (d.cuentas ?? crearCuentas({ db: dependencias.db() })).perfil(data), d);
  }
  if (action !== 'buscar') {
    return lecturaSinAuditar({ accion: 'accountsAdmin.desconocida', permiso: 'accounts.read', recurso: { tipo: 'cuenta' } }, auth, () => {
      throw new HttpsError('invalid-argument', 'Acción desconocida');
    }, d);
  }
  /* El identificador consultado es justo lo que hay que poder auditar: quién miró a quién. Lo que no lo es, no se copia. */
  /* Por número: el de la CUENTA (…00 o el de 9), nunca el `…02` que alguien haya tecleado. */
  const objetivo = uidValido(data.uid) ?? leerNumeroDeCuenta(data.numeroDeCuenta)?.cuenta ?? undefined;
  return lecturaAuditada({ accion: 'accountsAdmin.buscar', permiso: 'accounts.read', recurso: { tipo: 'cuenta', ...(objetivo ? { id: objetivo } : {}) } }, auth, () => d.lecturas.buscarCuenta(data), d);
};

const entrada = (r: CallableRequest): Record<string, unknown> => (r.data && typeof r.data === 'object' ? r.data as Record<string, unknown> : {});

export const opsAdmin = onCall(OPTS, async (request) => atenderOps(deps(), request.auth as Sesion, entrada(request)));

const depsDeConsola = (): DepsDeConsola => {
  const db = dependencias.db();
  return {
    auditoria: crearAuditoria({ db }),
    accesos: crearRegistroDeAccesos({ db }),
    limiteDeRevelaciones: crearLimiteDeRevelaciones({ db }),
    dinero: crearDinero({ db }),
    ia: crearIa({ db }),
    comunidad: crearComunidad({ db }),
    config: crearConfig({ db }),
    cuentas: crearCuentas({ db }),
    moderacion: crearModeracionDeConsola({ db }),
  };
};
/** La consola v2 (`consola/index.ts`). No se despliega: `ops/despliegue/grupos.json` → `no_se_despliegan`. */
/* L8: monta SOLO la sal de los seudónimos (`secrets.ts → CONSOLA_SECRETS`), por nombre. */
export const consolaAdmin = onCall({ ...OPTS, secrets: CONSOLA_SECRETS }, async (request) => atenderConsola(depsDeConsola(), request.auth as Sesion, entrada(request)));

/**
 * Las estadísticas de comunidad precalculadas (auditoría A5, `consola/estadisticas.ts`): cada hora, hoy y ayer, y los
 * totales. Una pasada a la vez. No se despliega: `ops/despliegue/grupos.json` → `no_se_despliegan`.
 */
export const estadisticasDeComunidad = onSchedule(
  { schedule: 'every 60 minutes', region: 'us-central1', timeoutSeconds: 540, memory: '512MiB', maxInstances: 1, concurrency: 1 },
  async () => {
    const db = dependencias.db();
    const t = Date.now();
    await calcularDia(db, new Date(t).toISOString().slice(0, 10), t);
    await calcularDia(db, new Date(t - 86_400_000).toISOString().slice(0, 10), t);
    await calcularTotales(db, t);
  },
);
export const accountsAdmin = onCall(OPTS, async (request) => atenderCuentas(deps(), request.auth as Sesion, entrada(request)));

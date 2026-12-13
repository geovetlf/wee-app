import { ACCIONES, DECISIONES_DE_MODERACION, FORMA_DE_CASO, GRAVEDADES, MOTIVOS_DE_REVELACION, ESTADOS_DE_CREACION, ESTADOS_DE_REPORTE, ESTADOS_DE_TRABAJO, EXPERIENCIAS_CON_SERVIDOR, FORMA_DE_ID_DE_REPORTE, LIMITE_MAXIMO, NombreDeAccion, ParametrosPorAccion } from './acciones';
import { ErrorDeAdmin, clasificarError } from './errores';

/*
 * EL CLIENTE DE LA CONSOLA: la única puerta hacia el servidor.
 *
 * Recibe un `invocar(callable, datos)` —en producción, `httpsCallable` (ver `firebase.ts`); en las pruebas, un
 * doble— y sobre él ofrece `llamar(accion, parametros)`. Qué hace de más que pasarlo:
 *   · rechaza cualquier acción que no esté en `ACCIONES` (también si alguien se salta los tipos);
 *   · copia SOLO los parámetros declarados para esa acción: nada más viaja;
 *   · pone `action` el último, para que ningún parámetro pueda cambiarlo;
 *   · valida lo que el servidor también valida, para fallar sin red con un error del tipo `argumento`;
 *   · convierte cualquier fallo en un `ErrorDeAdmin` (ver `errores.ts`).
 */
export type Invocador = (callable: string, datos: Record<string, unknown>) => Promise<unknown>;

export interface ClienteDeAdmin {
  llamar<A extends NombreDeAccion>(accion: A, parametros?: ParametrosPorAccion[A]): Promise<unknown>;
}

const argumentoInvalido = (campo: string) => new ErrorDeAdmin('argumento', `cliente:${campo}`);

const validar = (nombre: string, valor: unknown): unknown => {
  switch (nombre) {
    case 'userId': {
      if (typeof valor !== 'string') throw argumentoInvalido('userId');
      const limpio = valor.trim();
      if (!limpio || limpio.length > 200 || /[/\s]/.test(limpio)) throw argumentoInvalido('userId');
      return limpio;
    }
    case 'limit': {
      if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < 1 || valor > LIMITE_MAXIMO) throw argumentoInvalido('limit');
      return valor;
    }
    case 'status': {
      if (typeof valor !== 'string' || !(ESTADOS_DE_REPORTE as readonly string[]).includes(valor)) throw argumentoInvalido('status');
      return valor;
    }
    case 'uid': {
      if (typeof valor !== 'string') throw argumentoInvalido('uid');
      const limpio = valor.trim();
      if (!limpio || limpio.length > 200 || /[/\s]/.test(limpio)) throw argumentoInvalido('uid');
      return limpio;
    }
    case 'numeroDeCuenta': {
      /* 12 dígitos (…00 cuenta, …01 Real, …02 Weë, …03+ Páginas), 10 (la base) o los 9 antiguos; con espacios o `·`. */
      if (typeof valor !== 'string' || !/^[\d\s.·-]{9,18}$/.test(valor)) throw argumentoInvalido('numeroDeCuenta');
      const digitos = valor.replace(/[^\d]/g, '');
      if (![9, 10, 12].includes(digitos.length)) throw argumentoInvalido('numeroDeCuenta');
      return digitos;
    }
    case 'mes': {
      if (typeof valor !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(valor)) throw argumentoInvalido('mes');
      return valor;
    }
    case 'gravedad': {
      if (typeof valor !== 'string' || !(GRAVEDADES as readonly string[]).includes(valor)) throw argumentoInvalido('gravedad');
      return valor;
    }
    case 'casoId': {
      if (typeof valor !== 'string' || !FORMA_DE_CASO.test(valor)) throw argumentoInvalido('casoId');
      return valor;
    }
    case 'decision': {
      if (typeof valor !== 'string' || !(DECISIONES_DE_MODERACION as readonly string[]).includes(valor)) throw argumentoInvalido('decision');
      return valor;
    }
    case 'motivo': {
      /* El motivo de una decisión (texto, 5–500) o el de una revelación (lista cerrada). */
      if (typeof valor !== 'string') throw argumentoInvalido('motivo');
      const limpio = valor.trim();
      if ((MOTIVOS_DE_REVELACION as readonly string[]).includes(limpio)) return limpio;
      if (limpio.length < 5 || limpio.length > 500) throw argumentoInvalido('motivo');
      return limpio;
    }
    case 'detalle': {
      if (typeof valor !== 'string' || valor.trim().length < 10 || valor.trim().length > 300) throw argumentoInvalido('detalle');
      return valor.trim();
    }
    case 'contarFalta': {
      if (typeof valor !== 'boolean') throw argumentoInvalido('contarFalta');
      return valor;
    }
    case 'perfilId': {
      if (typeof valor !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(valor.trim())) throw argumentoInvalido('perfilId');
      return valor.trim();
    }
    case 'usuario': {
      if (typeof valor !== 'string') throw argumentoInvalido('usuario');
      const limpio = valor.trim().replace(/^@/, '');
      if (!/^[A-Za-z0-9_.]{1,40}$/.test(limpio)) throw argumentoInvalido('usuario');
      return limpio;
    }
    case 'estado': {
      if (typeof valor !== 'string' || !([...ESTADOS_DE_TRABAJO, ...ESTADOS_DE_CREACION] as readonly string[]).includes(valor)) throw argumentoInvalido('estado');
      return valor;
    }
    case 'experiencia': {
      if (typeof valor !== 'string' || !(EXPERIENCIAS_CON_SERVIDOR as readonly string[]).includes(valor)) throw argumentoInvalido('experiencia');
      return valor;
    }
    case 'minutos': {
      if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < 5 || valor > 43_200) throw argumentoInvalido('minutos');
      return valor;
    }
    case 'dia': {
      if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw argumentoInvalido('dia');
      return valor;
    }
    /* Los filtros de la auditoría (L9): los mismos que acepta el servidor (`leerConsultaDeAuditoria`). */
    case 'resultado': {
      if (typeof valor !== 'string' || !['ok', 'intento', 'denegado', 'error'].includes(valor)) throw argumentoInvalido('resultado');
      return valor;
    }
    case 'accion': {
      if (typeof valor !== 'string' || !/^[A-Za-z][A-Za-z0-9]{0,40}(\.[A-Za-z][A-Za-z0-9]{0,40}){1,3}$/.test(valor.trim())) throw argumentoInvalido('accion');
      return valor.trim();
    }
    case 'actorUid': {
      if (typeof valor !== 'string') throw argumentoInvalido('actorUid');
      const limpio = valor.trim();
      if (!limpio || limpio.length > 128 || /[/\s]/.test(limpio)) throw argumentoInvalido('actorUid');
      return limpio;
    }
    case 'cursor': {
      if (typeof valor !== 'string' || !/^[A-Za-z0-9_.:-]{1,400}$/.test(valor)) throw argumentoInvalido('cursor');
      return valor;
    }
    case 'reportId': {
      if (typeof valor !== 'string' || !FORMA_DE_ID_DE_REPORTE.test(valor)) throw argumentoInvalido('reportId');
      return valor;
    }
    default:
      throw argumentoInvalido(nombre);
  }
};

export const crearCliente = (invocar: Invocador): ClienteDeAdmin => ({
  async llamar(accion, parametros) {
    if (!Object.prototype.hasOwnProperty.call(ACCIONES, accion)) throw new ErrorDeAdmin('argumento', 'cliente:accion');
    const definicion = ACCIONES[accion];
    const recibidos = (parametros ?? {}) as Record<string, unknown>;

    const datos: Record<string, unknown> = {};
    for (const nombre of definicion.parametros as readonly string[]) {
      if (recibidos[nombre] !== undefined) datos[nombre] = validar(nombre, recibidos[nombre]);
    }
    if ((definicion.parametros as readonly string[]).some((p) => p === 'userId' || p === 'reportId') && datos.userId === undefined && datos.reportId === undefined) {
      throw argumentoInvalido('falta-identificador');
    }
    /* Las acciones sobre un caso no salen sin su caso; una decisión, tampoco sin motivo. */
    if (accion === 'consolaAdmin.moderacion.caso' || accion === 'consolaAdmin.moderacion.decidir' || accion === 'consolaAdmin.moderacion.sugerir') {
      if (datos.casoId === undefined) throw argumentoInvalido('falta-caso');
    }
    if (accion === 'consolaAdmin.moderacion.decidir' && (datos.decision === undefined || datos.motivo === undefined)) throw argumentoInvalido('falta-motivo');
    if (accion === 'consolaAdmin.cuentas.revelarVinculo' && (datos.motivo === undefined || datos.detalle === undefined || (datos.perfilId === undefined && datos.casoId === undefined))) {
      throw argumentoInvalido('falta-motivo');
    }
    datos.action = definicion.accion;

    try {
      return await invocar(definicion.callable, datos);
    } catch (error) {
      throw clasificarError(error);
    }
  },
});

/*
 * LA LISTA PERMITIDA. Todo lo que la consola puede pedirle al servidor está aquí, y nada más.
 *
 * Solo lectura. Ocho acciones de tres callables antiguas y las de `opsAdmin` y `accountsAdmin`: todas pasan por la misma
 * puerta del servidor (functions/src/admin/autorizacion.ts), que relee el permiso en Auth y, si la lectura es de una
 * persona, deja constancia en `adminAudit`. Las acciones de escritura de esos mismos callables (`setProvider`, `setRouting`,
 * `setSettings`, `seedDefaults`, `resetHealth`, `setCost`, `review`) y los callables `grantCredits` /
 * `refundCredits` NO están, y el cliente no tiene cómo construirlas: `cliente.ts` solo acepta una clave de este
 * mapa y solo copia los parámetros que aquí se declaran. El test `cliente.test.ts` fija la lista exacta.
 *
 * Esto es una cerradura de la CONSOLA, no de seguridad: la autorización real está en el servidor.
 */
export const ACCIONES = {
  'engineAdmin.status': { callable: 'engineAdmin', accion: 'status', parametros: [] },
  'creditsAdmin.stats': { callable: 'creditsAdmin', accion: 'stats', parametros: [] },
  'creditsAdmin.balance': { callable: 'creditsAdmin', accion: 'balance', parametros: ['userId'] },
  'creditsAdmin.userHistory': { callable: 'creditsAdmin', accion: 'userHistory', parametros: ['userId', 'limit'] },
  'creditsAdmin.failed': { callable: 'creditsAdmin', accion: 'failed', parametros: ['limit'] },
  'creditsAdmin.costs': { callable: 'creditsAdmin', accion: 'costs', parametros: [] },
  'moderationAdmin.list': { callable: 'moderationAdmin', accion: 'list', parametros: ['status', 'limit'] },
  'moderationAdmin.history': { callable: 'moderationAdmin', accion: 'history', parametros: ['reportId'] },
  'opsAdmin.quienSoy': { callable: 'opsAdmin', accion: 'quienSoy', parametros: [] },
  'opsAdmin.capacidades': { callable: 'opsAdmin', accion: 'capacidades', parametros: [] },
  'opsAdmin.trabajos': { callable: 'opsAdmin', accion: 'trabajos', parametros: ['estado', 'limit', 'cursor'] },
  'opsAdmin.atascados': { callable: 'opsAdmin', accion: 'atascados', parametros: ['minutos', 'limit', 'cursor'] },
  'opsAdmin.cola': { callable: 'opsAdmin', accion: 'cola', parametros: ['limit', 'cursor'] },
  'opsAdmin.creaciones': { callable: 'opsAdmin', accion: 'creaciones', parametros: ['experiencia', 'estado', 'limit', 'cursor'] },
  'opsAdmin.creacionesAtascadas': { callable: 'opsAdmin', accion: 'creacionesAtascadas', parametros: ['minutos', 'limit', 'cursor'] },
  'opsAdmin.generaciones': { callable: 'opsAdmin', accion: 'generaciones', parametros: ['experiencia', 'limit', 'cursor'] },
  'opsAdmin.usoIa': { callable: 'opsAdmin', accion: 'usoIa', parametros: ['dia'] },
  'opsAdmin.reservas': { callable: 'opsAdmin', accion: 'reservas', parametros: ['minutos', 'limit', 'cursor'] },
  'opsAdmin.auditoria': { callable: 'opsAdmin', accion: 'auditoria', parametros: ['limit', 'resultado', 'accion', 'actorUid', 'cursor'] },
  'accountsAdmin.buscar': { callable: 'accountsAdmin', accion: 'buscar', parametros: ['uid', 'numeroDeCuenta'] },
  'accountsAdmin.perfil': { callable: 'accountsAdmin', accion: 'perfil', parametros: ['perfilId', 'usuario'] },
  /* Consola v2 (functions/src/admin/consola): agregados, moderación con decisión y la revelación del dueño. */
  'consolaAdmin.dinero.resumen': { callable: 'consolaAdmin', accion: 'dinero.resumen', parametros: [] },
  'consolaAdmin.ia.gasto': { callable: 'consolaAdmin', accion: 'ia.gasto', parametros: ['mes'] },
  'consolaAdmin.comunidad.resumen': { callable: 'consolaAdmin', accion: 'comunidad.resumen', parametros: [] },
  'consolaAdmin.config.puertas': { callable: 'consolaAdmin', accion: 'config.puertas', parametros: [] },
  'consolaAdmin.comunidad.recalcular': { callable: 'consolaAdmin', accion: 'comunidad.recalcular', parametros: [] },
  'consolaAdmin.moderacion.cola': { callable: 'consolaAdmin', accion: 'moderacion.cola', parametros: ['gravedad', 'cursor'] },
  'consolaAdmin.moderacion.caso': { callable: 'consolaAdmin', accion: 'moderacion.caso', parametros: ['casoId'] },
  'consolaAdmin.moderacion.decidir': { callable: 'consolaAdmin', accion: 'moderacion.decidir', parametros: ['casoId', 'decision', 'motivo', 'contarFalta'] },
  'consolaAdmin.moderacion.metricas': { callable: 'consolaAdmin', accion: 'moderacion.metricas', parametros: [] },
  'consolaAdmin.moderacion.sugerir': { callable: 'consolaAdmin', accion: 'moderacion.sugerir', parametros: ['casoId'] },
  'consolaAdmin.cuentas.revelarVinculo': { callable: 'consolaAdmin', accion: 'cuentas.revelarVinculo', parametros: ['perfilId', 'casoId', 'motivo', 'detalle'] },
} as const;

/** Las únicas acciones que ESCRIBEN algo en Weë (además de la constancia). La consola pide confirmación y motivo antes. */
export const ACCIONES_DE_ESCRITURA: readonly NombreDeAccion[] = ['consolaAdmin.moderacion.decidir', 'consolaAdmin.comunidad.recalcular'];

export type NombreDeAccion = keyof typeof ACCIONES;

export const NOMBRES_DE_ACCION = Object.keys(ACCIONES) as NombreDeAccion[];

export const ESTADOS_DE_REPORTE = ['RECEIVED', 'REVIEWING', 'ACTIONED', 'DISMISSED', 'ESCALATED'] as const;
export type EstadoDeReporte = (typeof ESTADOS_DE_REPORTE)[number];

export interface ParametrosPorAccion {
  'engineAdmin.status': undefined;
  'creditsAdmin.stats': undefined;
  'creditsAdmin.balance': { userId: string };
  'creditsAdmin.userHistory': { userId: string; limit?: number };
  'creditsAdmin.failed': { limit?: number };
  'creditsAdmin.costs': undefined;
  'moderationAdmin.list': { status?: EstadoDeReporte; limit?: number };
  'moderationAdmin.history': { reportId: string };
  'opsAdmin.quienSoy': undefined;
  'opsAdmin.capacidades': undefined;
  'opsAdmin.trabajos': { estado?: string; limit?: number; cursor?: string };
  'opsAdmin.atascados': { minutos?: number; limit?: number; cursor?: string };
  'opsAdmin.cola': { limit?: number; cursor?: string };
  'opsAdmin.creaciones': { experiencia?: string; estado?: string; limit?: number; cursor?: string };
  'opsAdmin.creacionesAtascadas': { minutos?: number; limit?: number; cursor?: string };
  'opsAdmin.generaciones': { experiencia?: string; limit?: number; cursor?: string };
  'opsAdmin.usoIa': { dia?: string };
  'opsAdmin.reservas': { minutos?: number; limit?: number; cursor?: string };
  'opsAdmin.auditoria': { limit?: number; resultado?: string; accion?: string; actorUid?: string; cursor?: string };
  'accountsAdmin.buscar': { uid?: string; numeroDeCuenta?: string };
  'accountsAdmin.perfil': { perfilId?: string; usuario?: string };
  'consolaAdmin.dinero.resumen': undefined;
  'consolaAdmin.ia.gasto': { mes?: string } | undefined;
  'consolaAdmin.comunidad.resumen': undefined;
  'consolaAdmin.config.puertas': undefined;
  'consolaAdmin.moderacion.cola': { gravedad?: Gravedad; cursor?: string } | undefined;
  'consolaAdmin.comunidad.recalcular': undefined;
  'consolaAdmin.moderacion.caso': { casoId: string };
  'consolaAdmin.moderacion.decidir': { casoId: string; decision: DecisionDeModeracion; motivo: string; contarFalta?: boolean };
  'consolaAdmin.moderacion.metricas': undefined;
  'consolaAdmin.moderacion.sugerir': { casoId: string };
  'consolaAdmin.cuentas.revelarVinculo': { perfilId?: string; casoId?: string; motivo: MotivoDeRevelacion; detalle: string };
}

export const DECISIONES_DE_MODERACION = ['mantener', 'ocultar', 'retirar', 'restaurar'] as const;
export type DecisionDeModeracion = (typeof DECISIONES_DE_MODERACION)[number];
export const MOTIVOS_DE_REVELACION = ['caso-de-moderacion', 'peticion-legal', 'seguridad', 'soporte-a-la-persona'] as const;
export type MotivoDeRevelacion = (typeof MOTIVOS_DE_REVELACION)[number];
/** Los 14 motivos de denuncia (10 de producción + 4 del PR #50). Sus textos, en `admin.moderacion.motivos.*`. */
export const MOTIVOS_DE_DENUNCIA = ['MINOR_SAFETY', 'SELF_HARM', 'VIOLENCE', 'ILLEGAL_CONTENT', 'SEXUAL_CONTENT', 'HATE', 'HARASSMENT', 'SCAM', 'INTELLECTUAL_PROPERTY', 'IMPERSONATION', 'RESTRICTED_GOODS', 'FALSE_INFORMATION', 'SPAM', 'OTHER'] as const;
export const GRAVEDADES = ['critica', 'alta', 'media', 'baja'] as const;
export type Gravedad = (typeof GRAVEDADES)[number];
export const FORMA_DE_CASO = /^[A-Z]{2,12}\.[A-Za-z0-9_-]{1,128}$/;

export const ESTADOS_DE_TRABAJO = ['queued', 'running', 'waiting', 'cancel_requested', 'completed', 'failed', 'timed_out', 'cancelled'] as const;
export const ESTADOS_DE_CREACION = ['asking', 'planned', 'running', 'done', 'failed', 'cancelled'] as const;
/**
 * Los identificadores de experiencia que el servidor todavía guarda en `creatorJobs`/`aiGenerations`. Ya no hay
 * experiencias con nombre propio (WeëAI = Imagen · Vídeo corto · Editar mi foto, más las sorpresas): se enseñan como
 * «id histórico», sin marca, solo para filtrar el registro técnico.
 */
export const EXPERIENCIAS_CON_SERVIDOR = ['studio', 'photo', 'writer', 'beauty', 'chef', 'home', 'business', 'travel', 'brain'] as const;
export const LIMITE_MAXIMO = 50;
export const FORMA_DE_ID_DE_REPORTE = /^rep_[0-9a-f]{32}$/;

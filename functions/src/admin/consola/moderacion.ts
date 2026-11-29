import { HttpsError } from 'firebase-functions/v2/https';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { transicionarReporte, idDeEntrada, FORMA_DE_ID_DE_REPORTE, type Report, type ReportStatus } from '../../core/moderation';
import { COLECCION_DE_AUDITORIA, registroDeAuditoria, entornoActual } from '../auditoria';
import { rolDe, tienePermiso, type SesionDeAuth } from '../permisos';
import { exigirAccionSensible } from '../autorizacion';
import { argumento, contar, diaUtc, DIA_MS, ms, num, reg, seudonimo, txt, ultimosDias } from './comun';
import { idVisibleDeCara } from './cuentas';
import {
  CADUCIDAD_DE_FALTA_MS, DECISIONES, DURACION_DE_SUSPENSION_MS, GRAVEDADES, MOTIVOS_DE_LA_CONSOLA, ORDEN_DE_GRAVEDAD, PLAZOS, UMBRAL_DE_SUSPENSION,
  estadoDePlazo, fichaDe, gravedadDeCaso, gravedadDe, motivoPrincipal, motivosDe, type Decision, type Gravedad,
} from './catalogoDeModeracion';

/**
 * MODERACIÓN EN LA CONSOLA v2: la cola por gravedad con su plazo, el caso con lo denunciado, y DECIDIR.
 *
 * ── Es un PUENTE, con los verbos y los nombres del Moderation Core ──────────────────────────────────────────────────
 * El Moderation Core (PR #41 + la política de `ejec/moderacion`) es el sistema de verdad y aún no está en `main`. Hasta
 * que se integre, la consola necesita poder moderar. Este módulo hace lo MÍNIMO, sobre lo que ya existe y con las formas
 * del Core para no crear un segundo sistema:
 *   · lee `reports` (la colección de producción) y agrupa por objetivo en «casos» al vuelo, sin colección nueva;
 *   · cambia el estado de cada reporte con `transicionarReporte` (el único sitio donde un reporte cambia de estado);
 *   · deja el contenido «oculto» o «retirado» en `{colección}/{id}.moderacion` (la app tiene que respetarlo: pendiente
 *     en el repo principal, ver 03-construccion.md);
 *   · apunta las faltas por CUENTA (las dos caras) en `moderationStrikes/{cuenta}/faltas`, con caducidad;
 *   · la 3.ª falta vigente escribe la suspensión en `moderationEnforcement/{cuenta}` con la MISMA forma que el ejecutor
 *     del Core (`sancion: { level, until, operaciones, sanctionIds }`), así que lo que la app lea para restringir es lo
 *     mismo hoy y con el Core. No toca Firebase Auth (como el Core: el corte de acceso es otra operación).
 *   · la constancia va en `adminAudit` DENTRO de la misma transacción: si no se puede escribir, no se decide nada.
 * Al integrar el Core: la consola cambia su adaptador a `moderationConsole` + las acciones del Core y este módulo se retira.
 *
 * Privacidad: la cola y el caso nunca devuelven la cuenta de nadie. Denunciantes = seudónimos estables (`per_…`); el autor
 * se enseña por SU cara (la que publicó); sus faltas se cuentan por cuenta sin decir cuál.
 */
export const REPORTES = 'reports';
export const HISTORIAL = 'history';
export const FALTAS = 'moderationStrikes';
export const EJECUCION = 'moderationEnforcement';
const ABIERTOS: readonly ReportStatus[] = ['RECEIVED', 'REVIEWING', 'ESCALATED'];
/** Reportes que cierra una decisión en una transacción (M7); con más, se repite la decisión. */
export const LOTE_DE_DECISION = 150;
const TECHO_METRICAS = 3000;
const FORMA_DE_CASO = /^([A-Z_]+)\.([A-Za-z0-9_-]{1,128})$/;
/** Lo que veda una suspensión, según la tabla PROPUESTA del Core (`VEDADAS_POR_DEFECTO.SUSPENDED`): WeeTalk no. */
export const VEDADAS_AL_SUSPENDER = Object.freeze(['publicar', 'comentar', 'interactuar', 'econtact', 'paginas', 'comunidades']);

const COLECCION_DEL_OBJETIVO: Readonly<Record<string, string>> = Object.freeze({ POST: 'posts', PUBLICATION: 'posts', COMMENT: 'comments', ENTITY: 'entities' });

export const leerCasoId = (v: unknown): { casoId: string; tipo: string; id: string } => {
  const m = typeof v === 'string' ? FORMA_DE_CASO.exec(v) : null;
  if (!m) throw argumento('casoId inválido');
  return { casoId: v as string, tipo: m[1], id: m[2] };
};
const casoIdDe = (r: { targetType?: unknown; targetId?: unknown }): string | null =>
  typeof r.targetType === 'string' && typeof r.targetId === 'string' ? `${r.targetType}.${r.targetId}` : null;

/** La cuenta dueña de lo denunciado: la que más reportes señalan (la leyó el servidor al recibir la denuncia). */
const cuentaDelAutor = (reportes: readonly Record<string, unknown>[]): string | null => {
  const n = new Map<string, number>();
  for (const r of reportes) { const c = txt(r.targetOwnerAccountId); if (c) n.set(c, (n.get(c) ?? 0) + 1); }
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

export interface EntradaParaIa { casoId: string; motivo: string; gravedad: Gravedad; texto: string | null; detalles: string[]; imagenes: string[]; soloTexto: boolean }
export interface SugerenciaDeIa { decision: Decision; gravedad: Gravedad; confianza: number; motivo: string; modelo: string }
/**
 * La IA de moderación (Claude Haiku) detrás de un puerto. El de por defecto NO llama a nada: la integración real pasa por
 * el WEË AI ENGINE (`engine/providers/claude.ts`, modelo `claude-haiku-5-5`), con su registro en `aiGenerations`, cuando
 * el dueño la autorice. Mientras la puerta `aiSettings/moderacionIa` esté cerrada, ni siquiera se consulta el puerto.
 */
export interface PuertoDeIaDeModeracion { sugerir(e: EntradaParaIa): Promise<SugerenciaDeIa | { estado: 'sin-conectar' }> }
export const IA_SIN_CONECTAR: PuertoDeIaDeModeracion = { sugerir: async () => ({ estado: 'sin-conectar' as const }) };
export const MODELO_DE_IA = 'claude-haiku-5-5';
export const PRECIO_DE_IA = Object.freeze({ entradaUsdPorMillon: 0.1, salidaUsdPorMillon: 0.5, hastaTokensDePrompt: 100_000 });

export interface DepsDeModeracion {
  db: Firestore;
  ahora?: () => number;
  ia?: PuertoDeIaDeModeracion;
  entorno?: string;
}

export const crearModeracionDeConsola = ({ db, ahora = Date.now, ia = IA_SIN_CONECTAR, entorno = entornoActual() }: DepsDeModeracion) => {
  const leerEstadoDeIa = async () => {
    const d = await db.collection('aiSettings').doc('moderacionIa').get();
    const x = reg(d.data());
    const activa = x.abierta === true;
    const modo = x.modo === 'sugerir' ? 'sugerir' as const : 'sombra' as const;
    return { estado: (activa ? (modo === 'sugerir' ? 'activa' : 'sombra') : 'apagada') as 'apagada' | 'sombra' | 'activa', activa, modo, modelo: MODELO_DE_IA, proveedor: 'anthropic', precio: PRECIO_DE_IA, configurada: d.exists };
  };

  const leerContenido = async (tipo: string, id: string) => {
    const coleccion = COLECCION_DEL_OBJETIVO[tipo];
    if (!coleccion) return { existe: false, tipo: 'otro' as const };
    const snap = await db.collection(coleccion).doc(id).get();
    if (!snap.exists) return { existe: false, tipo: tipo === 'COMMENT' ? 'comentario' as const : tipo === 'ENTITY' ? 'perfil' as const : 'publicacion' as const };
    const c = snap.data() as Record<string, unknown>;
    const estadoDeModeracion = (txt(reg(c.moderacion).estado) ?? 'visible') as 'visible' | 'oculto' | 'retirado';
    const autorDe = async (perfilId: unknown) => {
      const pid = txt(perfilId);
      if (!pid) return null;
      const u = await db.collection('users').doc(pid).get();
      const p = reg(u.data());
      return { perfilId: idVisibleDeCara(pid, p), tipo: p.profileType === 'hidi' ? 'wee' : p.profileType === 'real' ? 'real' : 'otra', nombre: txt(p.displayName), usuario: txt(p.username) };
    };
    if (tipo === 'ENTITY') {
      const u = await db.collection('users').where('entityId', '==', id).limit(1).get();
      const p = reg(u.docs[0]?.data());
      return {
        existe: true, tipo: 'perfil' as const, texto: txt(p.bio), imagenes: [txt(p.photoURL)].filter(Boolean) as string[], video: null, esWeel: false,
        autor: u.empty ? null : { perfilId: idVisibleDeCara(u.docs[0].id, p), tipo: p.profileType === 'hidi' ? 'wee' : 'real', nombre: txt(p.displayName), usuario: txt(p.username) },
        creado: ms(p.createdAt), estadoDeModeracion,
      };
    }
    const imagenes = (Array.isArray(c.imageUrls) ? c.imageUrls : [c.imageUrl]).filter((x): x is string => typeof x === 'string' && /^https?:\/\//.test(x)).slice(0, 10);
    return {
      existe: true,
      tipo: tipo === 'COMMENT' ? 'comentario' as const : 'publicacion' as const,
      texto: txt(c.content) ?? txt(c.text),
      imagenes,
      video: typeof c.videoUrl === 'string' && /^https?:\/\//.test(c.videoUrl) ? c.videoUrl : null,
      esWeel: c.isWeel === true,
      autor: await autorDe(c.userId),
      creado: ms(c.createdAt),
      estadoDeModeracion,
    };
  };

  const faltasVigentes = async (cuenta: string | null, t: number) => {
    if (!cuenta) return [];
    const snap = await db.collection(FALTAS).doc(cuenta).collection('faltas').where('caducaEn', '>', t).get();
    return snap.docs.map((d) => { const f = d.data(); return { id: d.id, motivo: txt(f.motivo), gravedad: txt(f.gravedad), decision: txt(f.decision), decididaEn: ms(f.decididaEn), caducaEn: ms(f.caducaEn), entidad: txt(f.entidad) }; });
  };

  /**
   * La cara que publicó lo denunciado, como CLAVE INTERNA de la falta (nunca sale a la pantalla): su `entityId` o, en una
   * cara heredada sin entidad, el id de su documento. Sirve para contar las faltas de esa cara sin mezclar la otra.
   */
  const claveDeCara = async (tipo: string, id: string, leer: (ref: FirebaseFirestore.DocumentReference) => Promise<FirebaseFirestore.DocumentSnapshot> = (r) => r.get()): Promise<string | null> => {
    if (tipo === 'ENTITY') return id;
    const coleccion = COLECCION_DEL_OBJETIVO[tipo];
    if (!coleccion) return null;
    const autor = txt((await leer(db.collection(coleccion).doc(id))).data()?.userId);
    if (!autor) return null;
    return txt((await leer(db.collection('users').doc(autor))).data()?.entityId) ?? autor;
  };

  return {
    /**
     * LA COLA, ORDENADA EN LA CONSULTA (auditoría A6): una consulta por gravedad —`status in ABIERTOS`, `reason in` los
     * motivos de esa gravedad, por antigüedad— con el índice `reports(status, reason, createdAt)`. Sin campo nuevo: vale
     * para los reportes ya guardados. Así una denuncia crítica de hoy sale arriba aunque haya miles de bajas antiguas.
     * Paginación POR GRAVEDAD: `gravedad` + `cursor` (el último `reportId` visto) y `siguiente` con el cursor de cada una.
     * Un caso que tenga más reportes que los traídos se agrupa con los que hay en la página (los cuenta `caso`).
     * El resumen cuenta REPORTES abiertos (`count()`), no casos.
     */
    async cola(d: Record<string, unknown>) {
      const t = ahora();
      const limit = d.limit === undefined ? 25 : (typeof d.limit === 'number' && Number.isInteger(d.limit) && d.limit >= 1 && d.limit <= 100 ? d.limit : (() => { throw argumento('limit inválido'); })());
      const pedida = d.gravedad === undefined || d.gravedad === '' ? null : ((GRAVEDADES as readonly string[]).includes(d.gravedad as string) ? d.gravedad as Gravedad : (() => { throw argumento('gravedad inválida'); })());
      const cursor = d.cursor === undefined || d.cursor === '' ? null : (typeof d.cursor === 'string' && FORMA_DE_ID_DE_REPORTE.test(d.cursor) ? d.cursor : (() => { throw argumento('cursor inválido'); })());
      if (cursor && !pedida) throw argumento('cursor sin gravedad');
      const base = (g: Gravedad) => db.collection(REPORTES).where('status', 'in', [...ABIERTOS]).where('reason', 'in', motivosDe(g));
      const desde = cursor ? await db.collection(REPORTES).doc(cursor).get() : null;
      if (cursor && !desde?.exists) throw new HttpsError('failed-precondition', 'El punto de continuación ya no existe');
      const gravedades: Gravedad[] = pedida ? [pedida] : [...GRAVEDADES];
      const paginas = await Promise.all(gravedades.map(async (g) => {
        let q = base(g).orderBy('createdAt', 'asc');
        if (desde) q = q.startAfter(desde);
        return { g, snap: await q.limit(limit).get() };
      }));
      const casos = new Map<string, Record<string, unknown>[]>();
      for (const { snap } of paginas) for (const doc of snap.docs) {
        const r = doc.data();
        const id = casoIdDe(r);
        if (!id) continue;
        casos.set(id, [...(casos.get(id) ?? []), r]);
      }
      const ORDEN_DE_ESTADO: Record<string, number> = { ESCALATED: 0, REVIEWING: 1, RECEIVED: 2 };
      const filas = [...casos.entries()].map(([casoId, rs]) => {
        const motivos = rs.map((r) => String(r.reason));
        const gravedad = gravedadDeCaso(motivos);
        const primeroEn = Math.min(...rs.map((r) => num(r.createdAt)));
        const venceEn = primeroEn + PLAZOS[gravedad].maximoMs;
        const [tipo, ...resto] = casoId.split('.');
        return {
          casoId,
          objetivo: { tipo, id: resto.join('.') },
          motivoPrincipal: motivoPrincipal(motivos),
          motivos: [...new Set(motivos)],
          gravedad,
          reportes: rs.length,
          denunciantes: new Set(rs.map((r) => txt(r.reporterAccountId))).size,
          primeroEn,
          ultimoEn: Math.max(...rs.map((r) => num(r.createdAt))),
          venceEn,
          objetivoEn: primeroEn + PLAZOS[gravedad].objetivoMs,
          estado: estadoDePlazo(venceEn, gravedad, t),
          estadoDeReporte: rs.map((r) => String(r.status)).sort((a, b) => (ORDEN_DE_ESTADO[a] ?? 9) - (ORDEN_DE_ESTADO[b] ?? 9))[0],
          modalidad: txt(rs.find((r) => r.targetModality)?.targetModality),
          autoOculto: false,
        };
      }).sort((a, b) => (ORDEN_DE_GRAVEDAD[a.gravedad] - ORDEN_DE_GRAVEDAD[b.gravedad]) || a.venceEn - b.venceEn);
      const siguiente = Object.fromEntries(GRAVEDADES.map((g) => {
        const pg = paginas.find((x) => x.g === g);
        return [g, pg && pg.snap.size === limit ? pg.snap.docs[pg.snap.size - 1].id : null];
      })) as Record<Gravedad, string | null>;
      /* El resumen, por recuentos (una lectura por cada mil entradas del índice), de los reportes abiertos. */
      const cuentas = await Promise.all(GRAVEDADES.map(async (g) => {
        const max = PLAZOS[g].maximoMs;
        const [abiertos, vencidos, casiVencidos] = await Promise.all([
          contar(base(g)),
          contar(base(g).where('createdAt', '<=', t - max)),
          contar(base(g).where('createdAt', '<=', t - max * 0.75)),
        ]);
        return { g, abiertos, vencidos, porVencer: casiVencidos - vencidos };
      }));
      const porGravedad = Object.fromEntries(cuentas.map((c) => [c.g, c.abiertos])) as Record<Gravedad, number>;
      return {
        casos: filas,
        siguiente,
        resumen: {
          unidad: 'reportes' as const,
          abiertos: cuentas.reduce((a, c) => a + c.abiertos, 0), criticos: porGravedad.critica,
          vencidos: cuentas.reduce((a, c) => a + c.vencidos, 0), porVencer: cuentas.reduce((a, c) => a + c.porVencer, 0), porGravedad,
        },
        examinados: paginas.reduce((n, x) => n + x.snap.size, 0),
        parcial: Object.values(siguiente).some((x) => x !== null),
        truncado: Object.values(siguiente).some((x) => x !== null),
        ia: await leerEstadoDeIa(),
        fuente: 'reports',
      };
    },

    /** Un caso entero: sus denuncias (con seudónimos), lo denunciado, las faltas del autor y el estado de la IA. */
    async caso(d: Record<string, unknown>, { verCuenta = false }: { verCuenta?: boolean } = {}) {
      const t = ahora();
      const { casoId, tipo, id } = leerCasoId(d.casoId);
      /*
       * Ronda 2 (M7, lo que quedaba): con más de 100 denuncias sobre un objetivo viral, `limit(100)` sin filtro podía
       * traer solo reportes YA CERRADOS y el caso salía «cerrado» con denuncias abiertas detrás. Primero los abiertos
       * (la misma consulta que usa `decidir`); el historial cerrado solo si no queda ninguno abierto.
       */
      const deEsteObjetivo = db.collection(REPORTES).where('targetType', '==', tipo).where('targetId', '==', id);
      const abiertosSnap = await deEsteObjetivo.where('status', 'in', [...ABIERTOS]).limit(100).get();
      const snap = abiertosSnap.empty ? await deEsteObjetivo.limit(100).get() : abiertosSnap;
      if (snap.empty) throw new HttpsError('not-found', 'No hay denuncias de ese objetivo');
      const rs = snap.docs.map((x) => x.data());
      const abiertos = rs.filter((r) => ABIERTOS.includes(r.status as ReportStatus));
      const motivos = (abiertos.length ? abiertos : rs).map((r) => String(r.reason));
      const gravedad = gravedadDeCaso(motivos);
      const primeroEn = Math.min(...(abiertos.length ? abiertos : rs).map((r) => num(r.createdAt)));
      const venceEn = primeroEn + PLAZOS[gravedad].maximoMs;
      const cuenta = cuentaDelAutor(rs);
      const [contenido, faltas, ejecucion, estadoIa, sugerencia, clave] = await Promise.all([
        leerContenido(tipo, id),
        faltasVigentes(cuenta, t),
        cuenta ? db.collection(EJECUCION).doc(cuenta).get() : Promise.resolve(null),
        leerEstadoDeIa(),
        db.collection('moderationAiSuggestions').doc(casoId).get(),
        claveDeCara(tipo, id),
      ]);
      const sancion = reg(reg(ejecucion?.data()).sancion);
      const deEstaCara = faltas.filter((f) => clave !== null && f.entidad === clave);
      const s = reg(sugerencia.data());
      return {
        casoId,
        objetivo: { tipo, id },
        gravedad,
        motivoPrincipal: motivoPrincipal(motivos),
        primeroEn,
        venceEn,
        objetivoEn: primeroEn + PLAZOS[gravedad].objetivoMs,
        estado: abiertos.length ? estadoDePlazo(venceEn, gravedad, t) : 'cerrado',
        abierto: abiertos.length > 0,
        reportes: rs.sort((a, b) => num(a.createdAt) - num(b.createdAt)).map((r) => ({
          reportId: txt(r.reportId),
          motivo: txt(r.reason),
          gravedad: gravedadDe(r.reason),
          detalles: txt(r.details),
          superficie: txt(r.surface),
          estado: txt(r.status),
          creado: numOrNull(r.createdAt),
          denunciante: seudonimo(r.reporterAccountId),
          decision: r.decision ? { resultado: txt(reg(r.decision).outcome), en: numOrNull(reg(r.decision).at), nota: txt(reg(r.decision).reason) } : null,
        })),
        contenido,
        /*
         * M6: las faltas se guardan por CUENTA (las dos caras). Quien no puede revelar el vínculo ve solo las de ESTA
         * cara —cuántas y de qué gravedad—, sin ids, fechas, caducidades ni el estado de la cuenta: comparar dos casos
         * ya no une la cara Real y la Weë. El dueño (`moderation.identity.read`) ve además lo de la cuenta.
         */
        autor: {
          faltasDeEstaCara: deEstaCara.length,
          gravedades: deEstaCara.map((f) => f.gravedad).filter(Boolean),
          umbral: UMBRAL_DE_SUSPENSION,
          conocido: cuenta !== null,
          ...(verCuenta ? {
            faltasDeLaCuenta: faltas.length,
            faltas: faltas.map(({ entidad: _e, ...f }) => ({ ...f, deEstaCara: clave !== null && _e === clave })),
            suspendida: sancion.level === 'SUSPENDED' || sancion.level === 'BLOCKED' ? (num(sancion.until) === 0 || num(sancion.until) > t) : false,
            suspendidaHasta: numOrNull(sancion.until),
          } : {}),
        },
        reglas: { cuentaFalta: fichaDe(motivoPrincipal(motivos)).cuentaFalta, iaSoloTexto: motivos.some((m) => fichaDe(m).iaSoloTexto) },
        ia: { ...estadoIa, sugerencia: sugerencia.exists ? { decision: txt(s.decision), gravedad: txt(s.gravedad), confianza: numOrNull(s.confianza), motivo: txt(s.motivo), en: numOrNull(s.en) } : null },
        fuente: 'reports, posts, comments, users, moderationStrikes',
      };
    },

    /**
     * DECIDIR. Una transacción: hasta `LOTE_DE_DECISION` reportes abiertos del objetivo pasan a ACTIONED/DISMISSED con
     * su historial (M7: si quedan más, `quedanAbiertos` y se repite la misma decisión; la falta no se cuenta dos veces
     * por el mismo caso), el contenido queda marcado, la falta se apunta con la cara que la generó, la 3.ª falta de la
     * cuenta suspende (solo el dueño) y la constancia va en `adminAudit` dentro de la misma transacción. Retirar o
     * suspender es una acción sensible: sesión reciente y segundo factor (`exigirAccionSensible`).
     */
    async decidir(sesion: SesionDeAuth, p: PeticionDeDecision, correlationId: string) {
      const t = ahora();
      const { casoId, tipo, id } = leerCasoId(p.casoId);
      const coleccion = COLECCION_DEL_OBJETIVO[tipo];
      const verCuenta = tienePermiso(sesion, 'moderation.identity.read');
      return db.runTransaction(async (tx: Transaction) => {
        const rsSnap = await tx.get(db.collection(REPORTES).where('targetType', '==', tipo).where('targetId', '==', id).where('status', 'in', [...ABIERTOS]).limit(LOTE_DE_DECISION));
        const abiertos = rsSnap.docs.map((x) => ({ ref: x.ref, r: x.data() as Report }));
        let referencia: Report[] = abiertos.map((x) => x.r);
        if (abiertos.length === 0) {
          if (p.decision !== 'restaurar') throw new HttpsError('failed-precondition', 'sin-reportes-abiertos', { motivo: 'sin-reportes-abiertos' });
          const alguno = await tx.get(db.collection(REPORTES).where('targetType', '==', tipo).where('targetId', '==', id).limit(1));
          if (alguno.empty) throw new HttpsError('not-found', 'No hay denuncias de ese objetivo');
          referencia = alguno.docs.map((x) => x.data() as Report);
        }
        const contenidoRef = coleccion ? db.collection(coleccion).doc(id) : null;
        const contenido = contenidoRef ? await tx.get(contenidoRef) : null;
        const cuenta = cuentaDelAutor(referencia as unknown as Record<string, unknown>[]);
        const motivo = motivoPrincipal(referencia.map((r) => String(r.reason)));
        const ficha = fichaDe(motivo);
        const clave = await claveDeCara(tipo, id, (ref) => tx.get(ref));
        const vigentesSnap = cuenta ? await tx.get(db.collection(FALTAS).doc(cuenta).collection('faltas').where('caducaEn', '>', t)) : null;
        const vigentes = vigentesSnap?.size ?? 0;
        const yaContada = !!vigentesSnap?.docs.some((x) => x.data().casoId === casoId);

        const pidioFalta = p.contarFalta ?? p.decision === 'retirar';
        const contarFalta = (p.decision === 'ocultar' || p.decision === 'retirar') && pidioFalta && ficha.cuentaFalta && cuenta !== null && !yaContada;
        const suspende = contarFalta && vigentes + 1 >= UMBRAL_DE_SUSPENSION;
        /*
         * Fuga residual, documentada: al moderador que provocaría la 3.ª falta se le dice «necesita al dueño», y de eso
         * deduce que esa CUENTA ya tiene dos. No sabe cuáles ni de qué cara, y la decisión no se hace.
         */
        if (suspende && !tienePermiso(sesion, 'moderation.account.suspend')) throw new HttpsError('failed-precondition', 'necesita-al-dueno', { motivo: 'necesita-al-dueno' });
        if (p.decision === 'retirar' || suspende) exigirAccionSensible(sesion, t);

        /* Reportes: RECEIVED → REVIEWING → final, por el único camino que existe. */
        const final: ReportStatus | null = p.decision === 'mantener' ? 'DISMISSED' : p.decision === 'restaurar' ? null : 'ACTIONED';
        let cerrados = 0;
        if (final) for (const { ref, r } of abiertos) {
          let actual: Report = r;
          const entradas = [];
          if (actual.status === 'RECEIVED') {
            const paso = transicionarReporte(actual, { to: 'REVIEWING', reviewerId: sesion.uid, at: t });
            if (!paso.ok) throw new HttpsError('failed-precondition', paso.code);
            actual = paso.report; entradas.push(...paso.entradas);
          }
          const paso = transicionarReporte(actual, {
            to: final, reviewerId: sesion.uid, at: t, outcome: final === 'DISMISSED' ? 'ALLOW' : 'BLOCK',
            ...(final === 'ACTIONED' ? { action: p.decision === 'ocultar' ? 'CONTENT_HIDDEN' as const : 'CONTENT_BLOCKED' as const } : {}),
            reason: p.motivo.slice(0, 500),
          });
          if (!paso.ok) throw new HttpsError('failed-precondition', paso.code);
          actual = paso.report; entradas.push(...paso.entradas);
          tx.set(ref, { ...actual });
          for (const e of entradas) tx.create(ref.collection(HISTORIAL).doc(idDeEntrada(e.seq)), { ...e });
          cerrados += 1;
        }

        /* El contenido: oculto o retirado (se conserva, no se borra), o visible otra vez. */
        const estado = p.decision === 'ocultar' ? 'oculto' : p.decision === 'retirar' ? 'retirado' : 'visible';
        if (contenidoRef && contenido?.exists && (p.decision !== 'mantener' || reg(contenido.data()?.moderacion).estado)) {
          tx.set(contenidoRef, { moderacion: { estado, casoId, decision: p.decision, decididoEn: t } }, { merge: true });
        }

        let faltaId: string | null = null;
        if (contarFalta && cuenta) {
          const ref = db.collection(FALTAS).doc(cuenta).collection('faltas').doc();
          faltaId = ref.id;
          tx.create(ref, { motivo, gravedad: ficha.gravedad, decision: p.decision, casoId, ...(clave ? { entidad: clave } : {}), decididaEn: t, decididaPor: sesion.uid, caducaEn: t + CADUCIDAD_DE_FALTA_MS[ficha.gravedad] });
          tx.set(db.collection(FALTAS).doc(cuenta), { cuenta, vigentesAlDecidir: vigentes + 1, actualizadoEn: t }, { merge: true });
        }
        const hasta = suspende ? t + DURACION_DE_SUSPENSION_MS : null;
        if (suspende && cuenta && faltaId) {
          const ids = [...(vigentesSnap?.docs.map((x) => x.id) ?? []), faltaId].sort();
          tx.set(db.collection(EJECUCION).doc(cuenta), {
            contract: '1.0', accountId: cuenta, origen: 'consola-v2-faltas',
            sancion: { level: 'SUSPENDED', until: hasta, operaciones: [...VEDADAS_AL_SUSPENDER], sanctionIds: ids },
            updatedAt: t,
          }, { mergeFields: ['contract', 'accountId', 'origen', 'sancion', 'updatedAt'] });
        }

        /* La constancia, en la MISMA transacción. Sin cuenta: el caso y lo decidido bastan. */
        tx.create(db.collection(COLECCION_DE_AUDITORIA).doc(), registroDeAuditoria({
          actorUid: sesion.uid, actorRol: rolDe(sesion), accion: 'consolaAdmin.moderacion.decidir', recurso: { tipo: 'casoDeModeracion', id: casoId },
          resultado: 'ok', correlationId, motivo: p.motivo,
          metadatos: { decision: p.decision, reportesCerrados: cerrados, falta: contarFalta, suspension: suspende, gravedad: ficha.gravedad, motivoPrincipal: motivo },
        }, { en: t, entorno }));

        return {
          casoId, decision: p.decision, reportesCerrados: cerrados, estadoDelContenido: estado,
          quedanAbiertos: abiertos.length === LOTE_DE_DECISION,
          falta: { contada: contarFalta, umbral: UMBRAL_DE_SUSPENSION, motivoSinFalta: !ficha.cuentaFalta ? 'motivo-sin-falta' : yaContada ? 'ya-contada-en-este-caso' : null, ...(verCuenta ? { vigentesDeLaCuenta: vigentes + (contarFalta ? 1 : 0) } : {}) },
          suspension: { aplicada: suspende, hasta: verCuenta ? hasta : null },
          correlationId,
        };
      });
    },

    /** Métricas de los últimos 30 días: denuncias por día y tiempo hasta la decisión, por gravedad. Solo cifras. */
    async metricas() {
      const t = ahora();
      const dias = ultimosDias(t, 30);
      const desde = t - 30 * DIA_MS;
      const snap = await db.collection(REPORTES).where('createdAt', '>=', desde).orderBy('createdAt', 'desc').limit(TECHO_METRICAS).get();
      const porDia = new Map(dias.map((d) => [d, { total: 0, criticas: 0 }]));
      const tiempos: Record<Gravedad, number[]> = { critica: [], alta: [], media: [], baja: [] };
      const enPlazo: Record<Gravedad, number> = { critica: 0, alta: 0, media: 0, baja: 0 };
      for (const doc of snap.docs) {
        const r = doc.data();
        const c = num(r.createdAt);
        const g = gravedadDe(r.reason);
        const f = porDia.get(diaUtc(c));
        if (f) { f.total += 1; if (g === 'critica') f.criticas += 1; }
        const at = num(reg(r.decision).at);
        if (at > c) { tiempos[g].push(at - c); if (at - c <= PLAZOS[g].maximoMs) enPlazo[g] += 1; }
      }
      const percentil = (xs: number[], q: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
      return {
        porDia: dias.map((dia) => ({ dia, ...(porDia.get(dia) ?? { total: 0, criticas: 0 }) })),
        porGravedad: GRAVEDADES.map((g) => ({
          gravedad: g, decididas: tiempos[g].length, medianaMs: percentil(tiempos[g], 0.5), p90Ms: percentil(tiempos[g], 0.9),
          cumplimiento: tiempos[g].length ? enPlazo[g] / tiempos[g].length : null, plazoMs: PLAZOS[g].maximoMs, objetivoMs: PLAZOS[g].objetivoMs,
        })),
        total: snap.size,
        parcial: snap.size === TECHO_METRICAS,
        fuente: 'reports',
      };
    },

    estadoDeIa: leerEstadoDeIa,

    /** Pedir una sugerencia a la IA. Con la puerta cerrada no se consulta nada y se dice. Nunca decide: solo sugiere. */
    async sugerir(d: Record<string, unknown>) {
      const { casoId, tipo, id } = leerCasoId(d.casoId);
      const estado = await leerEstadoDeIa();
      if (!estado.activa) return { casoId, estado: 'apagada' as const, sugerencia: null };
      const snap = await db.collection(REPORTES).where('targetType', '==', tipo).where('targetId', '==', id).limit(100).get();
      /*
       * Ronda 2: «solo texto» no puede depender de qué 100 denuncias trajo la consulta. Con más de 100, una MINOR_SAFETY
       * o ILLEGAL_CONTENT que quedara fuera mandaba las IMÁGENES a la IA externa. Se pregunta aparte, por motivo.
       */
      const motivosSoloTexto = MOTIVOS_DE_LA_CONSOLA.filter((m) => fichaDe(m).iaSoloTexto);
      /* Si la comprobación falla, se trata como «solo texto»: ante la duda, ninguna imagen sale hacia la IA externa. */
      const algunaSoloTexto = await db.collection(REPORTES).where('targetType', '==', tipo).where('targetId', '==', id).where('reason', 'in', motivosSoloTexto).limit(1).get()
        .then((x) => !x.empty, () => true);
      const rs = snap.docs.map((x) => x.data());
      const motivos = rs.map((r) => String(r.reason));
      const soloTexto = algunaSoloTexto || motivos.some((m) => fichaDe(m).iaSoloTexto);
      const contenido = await leerContenido(tipo, id);
      const entrada: EntradaParaIa = {
        casoId, motivo: motivoPrincipal(motivos), gravedad: gravedadDeCaso(motivos),
        texto: 'texto' in contenido ? contenido.texto ?? null : null,
        detalles: rs.map((r) => txt(r.details)).filter(Boolean) as string[],
        /* Abuso infantil o contenido ilegal grave: NUNCA se envía una imagen a una IA externa. */
        imagenes: soloTexto || !('imagenes' in contenido) ? [] : contenido.imagenes ?? [],
        soloTexto,
      };
      const r = await ia.sugerir(entrada);
      if ('estado' in r) return { casoId, estado: r.estado, sugerencia: null };
      await db.collection('moderationAiSuggestions').doc(casoId).set({ ...r, en: ahora() });
      return { casoId, estado: estado.estado, sugerencia: r };
    },
  };
};

const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : ms(v));

export interface PeticionDeDecision { casoId: string; decision: Decision; motivo: string; contarFalta?: boolean }

/** Valida ANTES de autorizar: lo que se audita es lo que se ejecuta. */
export const leerDecision = (d: Record<string, unknown>): PeticionDeDecision => {
  const { casoId } = leerCasoId(d.casoId);
  if (typeof d.decision !== 'string' || !(DECISIONES as readonly string[]).includes(d.decision)) throw argumento('decision inválida');
  const motivo = typeof d.motivo === 'string' ? d.motivo.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
  if (motivo.length < 5 || motivo.length > 500) throw argumento('motivo: entre 5 y 500 caracteres');
  if (d.contarFalta !== undefined && typeof d.contarFalta !== 'boolean') throw argumento('contarFalta inválido');
  return { casoId, decision: d.decision as Decision, motivo, ...(typeof d.contarFalta === 'boolean' ? { contarFalta: d.contarFalta } : {}) };
};

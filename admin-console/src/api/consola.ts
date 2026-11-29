import { GRAVEDADES, type Gravedad } from './acciones';

/*
 * LOS NORMALIZADORES DE `consolaAdmin` (functions/src/admin/consola). Como los de `modelos.ts`: toleran cualquier cosa sin
 * romper ni inventar. Un número que no llega es `undefined` (la vista dice «—»), nunca un cero.
 */
type R = Record<string, unknown>;
const reg = (v: unknown): R => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as R) : {});
const lista = (v: unknown): R[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'object' && x !== null) as R[] : []);
const txt = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const n0 = (v: unknown): number => num(v) ?? 0;
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const gravedad = (v: unknown): Gravedad => ((GRAVEDADES as readonly string[]).includes(v as string) ? v as Gravedad : 'baja');
const comun = (r: R) => ({ correlationId: txt(r.correlationId), generadoEn: num(r.generadoEn) });

/* ── Dinero ─────────────────────────────────────────────────────────────── */

export const leerDinero = (crudo: unknown) => {
  const r = reg(crudo);
  const t = reg(r.totales), res = reg(r.reservadas), c = reg(r.compras);
  return {
    ...comun(r),
    existe: t.existe !== false,
    totales: { vendidos: num(t.vendidos), pruebaHistorica: num(t.otorgadosPrueba), gastados: num(t.gastados), reembolsados: num(t.reembolsados), enCirculacion: num(t.enCirculacion), ingresosUsd: num(t.ingresosUsd) },
    reservadas: { cantidad: num(res.cantidad), credits: num(res.credits), colgadas: num(res.colgadas), masAntigua: num(res.masAntigua), parcial: res.parcial === true },
    serie: lista(r.serie).map((d) => ({ dia: txt(d.dia) ?? '', vendidos: n0(d.vendidos), gastados: n0(d.gastados), reembolsados: n0(d.reembolsados), ingresosUsd: n0(d.ingresosUsd) })),
    compras: {
      desde: num(c.desde),
      porProveedor: lista(c.porProveedor).map((p) => ({ proveedor: txt(p.proveedor) ?? 'otros', compras: n0(p.compras), credits: n0(p.credits), usd: n0(p.usd) })),
      total: { compras: n0(reg(c.total).compras), credits: n0(reg(c.total).credits), usd: n0(reg(c.total).usd) },
      usdEstimado: c.usdEstimado === true,
      parcial: c.parcial === true,
    },
    suscripciones: { disponible: reg(r.suscripciones).disponible === true },
  };
};
export type DineroVista = ReturnType<typeof leerDinero>;

export const leerGastoIa = (crudo: unknown) => {
  const r = reg(crudo);
  const tot = reg(r.total);
  return {
    ...comun(r),
    mes: txt(r.mes) ?? '',
    diasDelMes: n0(r.diasDelMes),
    diasTranscurridos: n0(r.diasTranscurridos),
    diasConDatos: n0(r.diasConDatos),
    proveedores: lista(r.proveedores).map((p) => {
      const s = reg(p.saldo);
      return {
        id: txt(p.id) ?? 'otros',
        nombre: txt(p.nombre) ?? txt(p.id) ?? '?',
        llamadas: n0(p.llamadas), fallos: n0(p.fallos), usd: n0(p.usd), usdEnRiesgo: n0(p.usdEnRiesgo), proyeccionUsd: n0(p.proyeccionUsd),
        serie: lista(p.serie).map((d) => ({ dia: txt(d.dia) ?? '', usd: n0(d.usd), llamadas: n0(d.llamadas) })),
        saldo: p.saldo ? { estado: txt(s.estado) ?? 'sin-conectar', disponibleUsd: num(s.disponibleUsd), actualizadoEn: num(s.actualizadoEn), requiere: textos(s.requiere), fuente: txt(s.fuente) } : null,
        preparado: p.preparado === true,
      };
    }),
    total: { usd: n0(tot.usd), usdEnRiesgo: n0(tot.usdEnRiesgo), proyeccionUsd: n0(tot.proyeccionUsd), llamadas: n0(tot.llamadas) },
    porCapacidad: lista(r.porCapacidad).map((f) => ({ capacidad: txt(f.capacidad) ?? '?', proveedor: txt(f.proveedor) ?? '?', cuenta: txt(f.cuenta) ?? 'otros', llamadas: n0(f.llamadas), fallos: n0(f.fallos), usd: n0(f.usd) })),
  };
};
export type GastoIaVista = ReturnType<typeof leerGastoIa>;

/* ── Comunidad ──────────────────────────────────────────────────────────── */

export const leerComunidad = (crudo: unknown) => {
  const r = reg(crudo);
  const c = reg(r.cuentas), p = reg(r.perfiles), e = reg(r.econtacts), pa = reg(r.paises), a = reg(r.actividad), tw = reg(a.titularesConWeel);
  const id = reg(r.idiomas), pi = reg(r.paisIdioma), ps = reg(r.idiomasPorSemana);
  const es = reg(r.estadisticas);
  return {
    ...comun(r),
    /* Las cifras salen de agregados precalculados (`communityStats`), no de leer las colecciones en cada carga. */
    estadisticas: { existe: r.estadisticas === undefined ? true : es.existe === true, calculadoEn: num(es.calculadoEn), parcial: es.parcial === true },
    cuentas: { total: num(c.total), hoy: num(c.altasHoy), d7: num(c.altas7d), d30: num(c.altas30d) },
    altasPorDia: lista(r.altasPorDia).map((d) => ({ dia: txt(d.dia) ?? '', altas: n0(d.altas ?? d.cuentas) })),
    perfiles: { reales: num(p.reales), wee: num(p.wee) },
    econtacts: { aceptados: num(e.aceptados), pendientes: num(e.pendientes) },
    paises: { items: lista(pa.items).map((x) => ({ pais: txt(x.pais) ?? '?', cuentas: n0(x.cuentas) })), sinPais: n0(pa.sinPais), examinados: n0(pa.examinados), parcial: pa.parcial === true },
    actividad: {
      publicaciones: num(a.publicaciones), publicaciones7d: num(a.publicaciones7d), weels: num(a.weels), weels7d: num(a.weels7d),
      titulares: num(a.titulares), titulares7d: num(a.titulares7d), weelsSobreTitulares: num(a.weelsSobreTitulares),
      titularesConWeel: { examinados: n0(tw.examinados), conWeel: n0(tw.conWeel), porcentaje: num(tw.porcentaje) },
    },
    porDia: lista(r.porDia).map((d) => ({ dia: txt(d.dia) ?? '', publicaciones: n0(d.publicaciones), weels: n0(d.weels) })),
    idiomas: r.idiomas ? {
      items: lista(id.items).map((x) => ({ locale: txt(x.locale) ?? '?', usuarios: n0(x.usuarios) })),
      sinIdioma: n0(id.sinIdioma), examinados: n0(id.examinados), parcial: id.parcial === true,
      catalogo: textos(id.catalogo), sinUsuarios: textos(id.sinUsuarios),
    } : null,
    paisIdioma: lista(pi.items).map((x) => ({ pais: txt(x.pais) ?? '?', locale: txt(x.locale) ?? '?', usuarios: n0(x.usuarios) })),
    idiomasPorSemana: lista(ps.semanas).map((s) => ({ inicio: txt(s.inicio) ?? '', items: lista(s.items).map((x) => ({ locale: txt(x.locale) ?? '?', altas: n0(x.altas) })) })),
  };
};
export type ComunidadVista = ReturnType<typeof leerComunidad>;

/* ── Configuración ──────────────────────────────────────────────────────── */

export const leerPuertas = (crudo: unknown) => lista(reg(crudo).items).map((p) => ({
  id: txt(p.id) ?? '?', ruta: txt(p.ruta) ?? '', existe: p.existe === true, abierta: p.abierta === true,
  valores: Object.entries(reg(p.valores)).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)) as [string, string | number | boolean][],
  actualizadoEn: num(p.actualizadoEn),
}));

/* ── Moderación ─────────────────────────────────────────────────────────── */

const leerIa = (v: unknown) => {
  const i = reg(v), pr = reg(i.precio), s = reg(i.sugerencia);
  return {
    estado: (txt(i.estado) ?? 'apagada') as 'apagada' | 'sombra' | 'activa' | 'sin-conectar',
    modelo: txt(i.modelo), proveedor: txt(i.proveedor), configurada: i.configurada === true,
    precio: { entrada: num(pr.entradaUsdPorMillon ?? pr.entrada), salida: num(pr.salidaUsdPorMillon ?? pr.salida) },
    sugerencia: i.sugerencia ? { decision: txt(s.decision), gravedad: txt(s.gravedad), confianza: num(s.confianza), motivo: txt(s.motivo) } : null,
  };
};
export type IaDeModeracionVista = ReturnType<typeof leerIa>;

const leerCasoBase = (c: R) => ({
  casoId: txt(c.casoId) ?? '?',
  objetivo: { tipo: txt(reg(c.objetivo).tipo) ?? '?', id: txt(reg(c.objetivo).id) ?? '?' },
  motivoPrincipal: txt(c.motivoPrincipal) ?? 'OTHER',
  motivos: textos(c.motivos),
  gravedad: gravedad(c.gravedad),
  reportes: n0(c.reportes),
  denunciantes: n0(c.denunciantes),
  primeroEn: num(c.primeroEn),
  ultimoEn: num(c.ultimoEn),
  venceEn: num(c.venceEn),
  objetivoEn: num(c.objetivoEn),
  estado: (txt(c.estado) ?? 'en-plazo') as 'vencido' | 'por-vencer' | 'en-plazo',
  modalidad: txt(c.modalidad),
  autoOculto: c.autoOculto === true,
});
export type CasoDeColaVista = ReturnType<typeof leerCasoBase>;

export const leerCola = (crudo: unknown) => {
  const r = reg(crudo), s = reg(r.resumen), pg = reg(s.porGravedad);
  return {
    ...comun(r),
    casos: lista(r.casos).map(leerCasoBase),
    resumen: {
      abiertos: n0(s.abiertos), criticos: n0(s.criticos), vencidos: n0(s.vencidos), porVencer: n0(s.porVencer),
      porGravedad: Object.fromEntries(GRAVEDADES.map((g) => [g, n0(pg[g])])) as Record<Gravedad, number>,
    },
    ia: leerIa(r.ia),
    parcial: r.parcial === true,
    truncado: r.truncado === true,
    /** Desde dónde seguir mirando cada gravedad (la cola se pide ordenada por gravedad y plazo en el servidor). */
    siguiente: Object.fromEntries(GRAVEDADES.map((g) => [g, txt(reg(r.siguiente)[g]) ?? null])) as Record<Gravedad, string | null>,
  };
};
export type ColaVista = ReturnType<typeof leerCola>;

export const leerCaso = (crudo: unknown) => {
  const r = reg(crudo), co = reg(r.contenido), au = reg(co.autor), f = reg(r.autor), reglas = reg(r.reglas);
  return {
    ...comun(r),
    ...leerCasoBase({ ...r, casoId: r.casoId, reportes: lista(r.reportes).length }),
    abierto: r.abierto !== false,
    denuncias: lista(r.reportes).map((x) => ({
      id: txt(x.reportId) ?? '?', motivo: txt(x.motivo) ?? 'OTHER', gravedad: gravedad(x.gravedad), detalles: txt(x.detalles), superficie: txt(x.superficie),
      estado: txt(x.estado), creado: num(x.creado), denunciante: txt(x.denunciante) ?? '—',
    })),
    contenido: {
      existe: co.existe === true, tipo: txt(co.tipo), texto: txt(co.texto), imagenes: textos(co.imagenes), video: txt(co.video), esWeel: co.esWeel === true,
      autor: co.autor ? { perfilId: txt(au.perfilId), tipo: txt(au.tipo), nombre: txt(au.nombre), usuario: txt(au.usuario) } : null,
      creado: num(co.creado), estadoDeModeracion: (txt(co.estadoDeModeracion) ?? 'visible') as 'visible' | 'oculto' | 'retirado',
    },
    /*
     * Las faltas, POR CARA para quien modera (sin fechas ni ids, que permitirían cruzar dos casos y unir las caras). La
     * cuenta entera (las dos caras, la suspensión y la lista con fechas) solo llega a quien puede revelar: el dueño.
     */
    autor: {
      conocido: f.conocido !== false,
      faltasDeEstaCara: n0(f.faltasDeEstaCara ?? f.faltasVigentes),
      gravedades: textos(f.gravedades),
      umbral: num(f.umbral) ?? 3,
      deLaCuenta: f.faltasDeLaCuenta !== undefined ? {
        faltas: n0(f.faltasDeLaCuenta), suspendida: f.suspendida === true, suspendidaHasta: num(f.suspendidaHasta),
        lista: lista(f.faltas).map((x) => ({ id: txt(x.id) ?? '?', motivo: txt(x.motivo), gravedad: txt(x.gravedad), decididaEn: num(x.decididaEn), caducaEn: num(x.caducaEn) })),
      } : null,
    },
    reglas: { cuentaFalta: reglas.cuentaFalta !== false, iaSoloTexto: reglas.iaSoloTexto === true },
    ia: leerIa(r.ia),
  };
};
export type CasoVista = ReturnType<typeof leerCaso>;

export const leerDecision = (crudo: unknown) => {
  const r = reg(crudo), f = reg(r.falta), s = reg(r.suspension);
  return {
    reportesCerrados: n0(r.reportesCerrados), estadoDelContenido: txt(r.estadoDelContenido),
    /** Más de 150 denuncias sobre lo mismo: se cierran por lotes y hay que repetir la decisión. */
    quedanAbiertos: r.quedanAbiertos === true || n0(r.quedanAbiertos) > 0,
    falta: { contada: f.contada === true, vigentes: n0(f.vigentes), umbral: num(f.umbral) ?? 3, sinFalta: !!f.motivoSinFalta },
    suspension: { aplicada: s.aplicada === true, hasta: num(s.hasta) },
    correlationId: txt(r.correlationId),
  };
};

export const leerMetricas = (crudo: unknown) => {
  const r = reg(crudo);
  return {
    porDia: lista(r.porDia).map((d) => ({ dia: txt(d.dia) ?? '', total: n0(d.total), criticas: n0(d.criticas) })),
    porGravedad: lista(r.porGravedad).map((g) => ({ gravedad: gravedad(g.gravedad), decididas: n0(g.decididas), medianaMs: num(g.medianaMs), p90Ms: num(g.p90Ms), cumplimiento: num(g.cumplimiento), plazoMs: num(g.plazoMs) })),
  };
};

export const leerSugerencia = (crudo: unknown) => {
  const r = reg(crudo);
  return { estado: txt(r.estado) ?? 'apagada', sugerencia: r.sugerencia ? leerIa({ sugerencia: r.sugerencia }).sugerencia : null };
};

/* ── Cuentas ────────────────────────────────────────────────────────────── */

const leerEntidades = (v: unknown) => lista(v).map((e) => ({ secuencia: n0(e.secuencia), tipo: txt(e.tipo) ?? '?', id: txt(e.id), creado: num(e.creado), nombre: txt(e.nombre) }));

export const leerCuentaV2 = (crudo: unknown) => {
  const r = reg(crudo), ac = reg(r.acceso), cu = reg(r.cuenta), b = reg(r.billetera);
  if (r.encontrada !== true) return { encontrada: false as const };
  return {
    encontrada: true as const,
    ...comun(r),
    uid: txt(r.uid),
    numeroDeCuenta: txt(r.numeroDeCuenta) ?? txt(cu.numero),
    formatoNumero: txt(r.formatoNumero),
    estado: txt(cu.estado),
    creada: num(cu.creada),
    entidades: leerEntidades(r.entidades),
    perfilReal: r.perfilReal ? { id: txt(reg(r.perfilReal).id), creado: num(reg(r.perfilReal).creado) } : null,
    vinculoProtegido: reg(r.vinculo).protegido === true,
    billetera: r.billetera ? { saldo: num(b.saldo) } : null,
    acceso: r.acceso ? { deshabilitado: ac.deshabilitado === true, correoVerificado: ac.correoVerificado === true, tieneCorreo: ac.tieneCorreo === true, proveedores: textos(ac.proveedores), creado: txt(ac.creado), ultimoAcceso: txt(ac.ultimoAcceso) } : null,
  };
};
export type CuentaV2Vista = ReturnType<typeof leerCuentaV2>;

export const leerPerfil = (crudo: unknown) => {
  const r = reg(crudo), p = reg(r.perfil);
  if (!r.perfil) return { encontrado: false as const };
  return { encontrado: true as const, perfil: { id: txt(p.id), tipo: txt(p.tipo), nombre: txt(p.nombre), usuario: txt(p.usuario), pais: txt(p.pais), creado: num(p.creado) } };
};

export const leerRevelacion = (crudo: unknown) => {
  const r = reg(crudo);
  return {
    numeroDeCuenta: txt(r.numeroDeCuenta),
    cuenta: txt(r.cuenta),
    entidades: leerEntidades(r.entidades),
    otrasCaras: lista(r.otrasCaras).map((c) => ({ id: txt(c.id), tipo: txt(c.tipo) })),
    anomalia: txt(r.anomalia) ?? (r.anomalia === true ? 'si' : undefined),
    correlationId: txt(r.correlationId),
  };
};

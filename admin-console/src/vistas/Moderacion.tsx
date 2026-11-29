import { useEffect, useState, type FormEvent } from 'react';
import type { leerDecision as LeerDecision } from '../api/consola';
import { DECISIONES_DE_MODERACION, GRAVEDADES, type DecisionDeModeracion, type Gravedad } from '../api/acciones';
import { leerCaso, leerCola, leerDecision, leerMetricas, type CasoDeColaVista, type CasoVista, type ColaVista, type IaDeModeracionVista } from '../api/consola';
import { Cargable } from '../componentes/Cargable';
import { BarrasEnElTiempo } from '../componentes/Graficos';
import { Icono } from '../componentes/Iconos';
import { Alertas, ChipDeGravedad, Cifra, Cifras, Pendiente, type Alerta } from '../componentes/Panel';
import { Procedencia } from '../componentes/Procedencia';
import { Seccion, Tabla } from '../componentes/Piezas';
import { Vista } from '../componentes/Vista';
import { useAccion, useOperacion, useRefrescoPeriodico } from '../hooks';
import { AvisoDeReautenticacion, useOperacionSensible } from '../componentes/Reautenticacion';
import { useIdioma } from '../i18n/i18n';
import { Revelar } from './Cuentas';

/*
 * MODERACIÓN. La cola por GRAVEDAD (crítica → baja) y, dentro de cada gravedad, lo que vence antes. Cada caso junta
 * todas las denuncias sobre un mismo contenido. Se ve lo denunciado, quién lo publicó (su cara, nunca su cuenta), sus
 * faltas vigentes, y se decide: mantener · ocultar · retirar · restaurar, con motivo y confirmación.
 *
 *   · 3 faltas confirmadas vigentes = suspensión. La 3.ª solo la puede confirmar quien tiene permiso de suspender (dueño).
 *   · Autolesiones nunca cuenta como falta (lo decide el servidor, no esta pantalla).
 *   · La IA (Claude Haiku) solo sugiere y está APAGADA hasta que el dueño la active (`aiSettings/moderacionIa`).
 *   · La cola se vuelve a pedir cada minuto mientras la pestaña está a la vista: varias personas pueden moderar a la vez
 *     desde varias computadoras, y el servidor resuelve los cruces (un caso ya decidido no se decide dos veces).
 */
const REFRESCO_MS = 60_000;

export const Moderacion = (props: { casoId?: string; permisos: readonly string[] }) => {
  const { t } = useIdioma();
  return <Vista titulo={t('admin.moderacion.titulo')} descripcion={t('admin.moderacion.descripcionV2')}><Cuerpo {...props} /></Vista>;
};

const Cuerpo = ({ casoId, permisos }: { casoId?: string; permisos: readonly string[] }) => {
  const { t } = useIdioma();
  const cola = useAccion('consolaAdmin.moderacion.cola', undefined, leerCola);
  useRefrescoPeriodico(cola.recargar, REFRESCO_MS);
  const caso = casoId ? decodeURIComponent(casoId) : undefined;
  /*
   * «Ver más» de una gravedad: el servidor ordena por gravedad y plazo y devuelve desde dónde seguir en cada una. Lo
   * añadido se descarta cuando la cola se vuelve a pedir entera (cada minuto), para no mezclar lecturas de momentos distintos.
   */
  const mas = useOperacion('consolaAdmin.moderacion.cola', leerCola);
  const [extra, setExtra] = useState<{ casos: CasoDeColaVista[]; siguiente: Partial<Record<Gravedad, string | null>> }>({ casos: [], siguiente: {} });
  const leidoEn = cola.estado.fase === 'ok' ? cola.estado.leidoEn : 0;
  useEffect(() => { setExtra({ casos: [], siguiente: {} }); }, [leidoEn]);
  const verMas = async (g: Gravedad, cursor: string) => {
    const r = await mas.ejecutar({ gravedad: g, cursor });
    if (r) setExtra((e) => ({ casos: [...e.casos, ...r.casos.filter((x) => !e.casos.some((y) => y.casoId === x.casoId))], siguiente: { ...e.siguiente, [g]: r.siguiente[g] } }));
  };
  return (
    <>
      <Cargable estado={cola.estado} recargar={cola.recargar} hijos={(c) => <Resumen c={c} />} />
      <div className={`moderacion${caso ? ' con-caso' : ''}`}>
        <Seccion titulo={t('admin.moderacion.cola')} ayuda={t('admin.moderacion.colaAyuda')} className="cola">
          <Cargable estado={cola.estado} recargar={cola.recargar} vacio={t('admin.moderacion.colaVacia')} hijos={(c) => <Cola casos={[...c.casos, ...extra.casos.filter((x) => !c.casos.some((y) => y.casoId === x.casoId))]} activo={caso} parcial={c.parcial || c.truncado}
            siguiente={{ ...c.siguiente, ...extra.siguiente }} cargando={mas.estado.fase === 'enviando'} alVerMas={(g, cur) => void verMas(g, cur)} />} />
        </Seccion>
        {caso
          ? <Caso key={caso} casoId={caso} permisos={permisos} alDecidir={cola.recargar} />
          : <div className="caso-vacio"><Icono nombre="moderacion" tamano={28} /><p>{t('admin.moderacion.eligeCaso')}</p></div>}
      </div>
      <Metricas />
      <Cargable estado={cola.estado} hijos={(c) => <PanelDeIa ia={c.ia} />} />
      <Procedencia fuente="consolaAdmin.moderacion.cola (reports)" estado={cola.estado} />
    </>
  );
};

const Resumen = ({ c }: { c: ColaVista }) => {
  const { t } = useIdioma();
  const alertas: Alerta[] = [];
  const criticoVencido = c.casos.find((x) => x.gravedad === 'critica' && x.estado === 'vencido');
  if (c.resumen.criticos > 0) alertas.push({ id: 'criticos', tono: 'error', texto: t('admin.moderacion.alertaCriticos', { n: c.resumen.criticos }), enlace: `#/moderacion/${encodeURIComponent((criticoVencido ?? c.casos[0]).casoId)}`, accion: t('admin.moderacion.abrirPrimero') });
  if (c.resumen.vencidos > 0) alertas.push({ id: 'vencidos', tono: 'atencion', texto: t('admin.moderacion.alertaVencidos', { n: c.resumen.vencidos }) });
  return (
    <>
      <Alertas alertas={alertas} todoBien={t('admin.moderacion.todoBien')} />
      <Cifras columnas={4}>
        <Cifra icono="error" etiqueta={t('admin.moderacion.criticos')} valor={c.resumen.criticos} contexto={t('admin.moderacion.plazoCritico')} tono={c.resumen.criticos > 0 ? 'error' : 'neutro'} />
        <Cifra icono="atencion" etiqueta={t('admin.moderacion.vencidos')} valor={c.resumen.vencidos} contexto={t('admin.moderacion.porVencer', { n: c.resumen.porVencer })} tono={c.resumen.vencidos > 0 ? 'atencion' : 'neutro'} />
        <Cifra icono="moderacion" etiqueta={t('admin.moderacion.abiertos')} valor={c.resumen.abiertos} contexto={GRAVEDADES.map((g) => `${t(`admin.moderacion.gravedad.${g}`)} ${c.resumen.porGravedad[g]}`).join(' · ')} />
        <Cifra icono="motor" etiqueta={t('admin.moderacion.ia')} valor={t(`admin.moderacion.iaEstado.${c.ia.estado}`)} contexto={c.ia.modelo ?? ''} />
      </Cifras>
    </>
  );
};

/** «Vence en 3 h», «Venció hace 2 h». */
const useTiempo = () => {
  const { t } = useIdioma();
  return (venceEn: number | undefined, ahora: number) => {
    if (venceEn === undefined) return t('admin.comun.sinDato');
    const dif = venceEn - ahora;
    const h = Math.abs(dif) / 3_600_000;
    const texto = h < 1 ? t('admin.moderacion.minutos', { n: Math.max(1, Math.round(h * 60)) }) : h < 48 ? t('admin.moderacion.horas', { n: Math.round(h) }) : t('admin.moderacion.dias', { n: Math.round(h / 24) });
    return dif >= 0 ? t('admin.moderacion.venceEn', { tiempo: texto }) : t('admin.moderacion.vencioHace', { tiempo: texto });
  };
};

const Cola = ({ casos, activo, parcial, siguiente, cargando, alVerMas }: { casos: CasoDeColaVista[]; activo?: string; parcial: boolean; siguiente: Record<Gravedad, string | null>; cargando: boolean; alVerMas: (g: Gravedad, cursor: string) => void }) => {
  const { t } = useIdioma();
  const tiempo = useTiempo();
  const ahora = Date.now();
  const [gravedad, setGravedad] = useState('');
  const visibles = casos.filter((c) => !gravedad || c.gravedad === gravedad);
  return (
    <>
      <div className="filtros-chip" role="group" aria-label={t('admin.moderacion.filtrarGravedad')}>
        {['', ...GRAVEDADES].map((g) => (
          <button key={g || 'todas'} type="button" className={`chip${gravedad === g ? ' activo' : ''}`} aria-pressed={gravedad === g} onClick={() => setGravedad(g)}>
            {g ? t(`admin.moderacion.gravedad.${g}`) : t('admin.moderacion.todas')}
            <span className="chip-n">{g ? casos.filter((c) => c.gravedad === g).length : casos.length}</span>
          </button>
        ))}
      </div>
      <ul className="lista-casos">
        {visibles.map((c) => (
          <li key={c.casoId}>
            <a href={`#/moderacion/${encodeURIComponent(c.casoId)}`} className={`caso-fila ${c.estado}${c.casoId === activo ? ' activo' : ''}`} aria-current={c.casoId === activo ? 'true' : undefined}>
              <span className="caso-fila-cabeza">
                <ChipDeGravedad gravedad={c.gravedad} />
                <span className={`plazo ${c.estado}`}>{tiempo(c.venceEn, ahora)}</span>
              </span>
              <span className="caso-fila-motivo">{t(`admin.moderacion.motivos.${c.motivoPrincipal}`)}</span>
              <span className="caso-fila-meta">
                {t(`admin.moderacion.tipoObjetivo.${c.objetivo.tipo}`)} · {t('admin.moderacion.nDenuncias', { n: c.reportes })} · {t('admin.moderacion.nPersonas', { n: c.denunciantes })}
                {c.autoOculto ? ` · ${t('admin.moderacion.autoOculto')}` : ''}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {GRAVEDADES.filter((g) => (!gravedad || g === gravedad) && siguiente[g]).map((g) => (
        <button key={g} type="button" className="boton ver-mas" disabled={cargando} onClick={() => alVerMas(g, siguiente[g] as string)}>
          {t('admin.moderacion.verMas', { gravedad: t(`admin.moderacion.gravedad.${g}`) })}
        </button>
      ))}
      {parcial && <p className="nota">{t('admin.moderacion.colaParcial')}</p>}
    </>
  );
};

const Caso = ({ casoId, permisos, alDecidir }: { casoId: string; permisos: readonly string[]; alDecidir: () => void }) => {
  const { t, fecha } = useIdioma();
  const tiempo = useTiempo();
  const { estado, recargar } = useAccion('consolaAdmin.moderacion.caso', { casoId }, leerCaso);
  /* El resultado de la decisión se guarda aquí: al recargar, el caso llega cerrado y el formulario desaparece. */
  const [hecho, setHecho] = useState<ReturnType<typeof LeerDecision> | null>(null);
  return (
    <section className="caso" aria-label={t('admin.moderacion.caso')}>
      <a href="#/moderacion" className="volver"><Icono nombre="flecha" tamano={14} />{t('admin.moderacion.volverACola')}</a>
      <Cargable estado={estado} recargar={recargar} hijos={(c) => (
        <>
          <header className="caso-cabeza">
            <ChipDeGravedad gravedad={c.gravedad} />
            <h2>{t(`admin.moderacion.motivos.${c.motivoPrincipal}`)}</h2>
            <span className={`plazo ${c.estado}`}>{tiempo(c.venceEn, Date.now())}</span>
          </header>
          <p className="nota">{t('admin.moderacion.casoMeta', { tipo: t(`admin.moderacion.tipoObjetivo.${c.objetivo.tipo}`), primera: fecha(c.primeroEn), n: c.denuncias.length })}</p>
          <Contenido c={c} />
          <div className="rejilla-2 caso-datos">
            <Denuncias c={c} />
            <Autor c={c} puedeRevelar={permisos.includes('moderation.identity.read')} />
          </div>
          {c.ia.sugerencia && <Sugerencia ia={c.ia} />}
          {hecho && <DecisionHecha r={hecho} />}
          {(!hecho || hecho.quedanAbiertos) && (c.abierto
            ? <Decidir key={hecho ? 'otra' : 'primera'} c={c} permisos={permisos} alDecidir={(r) => { setHecho(r); recargar(); alDecidir(); }} />
            : !hecho && <p className="estado vacio">{t('admin.moderacion.casoCerrado')}</p>)}
        </>
      )} />
    </section>
  );
};

const Contenido = ({ c }: { c: CasoVista }) => {
  const { t, fecha } = useIdioma();
  const [verMedios, setVerMedios] = useState(false);
  const co = c.contenido;
  /* Lo de menores e ilegal no se enseña sin pedirlo, y lo demás va difuminado hasta que se pulse. */
  const sensible = c.gravedad === 'critica' || c.gravedad === 'alta';
  return (
    <div className="contenido-denunciado">
      <div className="contenido-cabeza">
        <span className="etiqueta neutro">{t(`admin.moderacion.estadoContenido.${co.estadoDeModeracion}`)}</span>
        {co.esWeel && <span className="etiqueta neutro">{t('admin.moderacion.weel')}</span>}
        {co.autor && <span className="contenido-autor">{co.autor.nombre ?? '—'}{co.autor.usuario ? ` · @${co.autor.usuario}` : ''} · {t(`admin.cuentas.entidad.${co.autor.tipo === 'wee' ? 'wee' : 'real'}`)}</span>}
        {co.creado && <span className="nota">{fecha(co.creado)}</span>}
      </div>
      {!co.existe ? <p className="estado vacio">{t('admin.moderacion.contenidoNoExiste')}</p> : (
        <>
          {co.texto ? <blockquote className="contenido-texto">{co.texto}</blockquote> : <p className="nota">{t('admin.moderacion.sinTexto')}</p>}
          {(co.imagenes.length > 0 || co.video) && (
            <div className={`medios${verMedios || !sensible ? '' : ' difuminados'}`}>
              {co.imagenes.map((src) => <img key={src} src={src} alt={t('admin.moderacion.imagenDenunciada')} loading="lazy" referrerPolicy="no-referrer" />)}
              {co.video && <video src={co.video} controls={verMedios || !sensible} preload="none" />}
              {sensible && !verMedios && (
                <button type="button" className="boton ver-medios" onClick={() => setVerMedios(true)}><Icono nombre="atencion" tamano={16} />{t('admin.moderacion.verMedios')}</button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

const Denuncias = ({ c }: { c: CasoVista }) => {
  const { t, fecha } = useIdioma();
  return (
    <div>
      <h3 className="subtitulo">{t('admin.moderacion.denuncias')}</h3>
      <ul className="denuncias">
        {c.denuncias.map((d) => (
          <li key={d.id}>
            <div><ChipDeGravedad gravedad={d.gravedad} /> <strong>{t(`admin.moderacion.motivos.${d.motivo}`)}</strong></div>
            <small className="nota">{d.denunciante} · {fecha(d.creado)}{d.superficie ? ` · ${d.superficie}` : ''}</small>
            {d.detalles && <p className="denuncia-texto">{d.detalles}</p>}
          </li>
        ))}
      </ul>
      <p className="nota">{t('admin.moderacion.seudonimos')}</p>
    </div>
  );
};

/*
 * Quien lo publicó: SUS faltas, las de esta cara (cuántas y de qué gravedad, sin fechas ni ids, que dejarían cruzar dos
 * casos y unir las caras). La cuenta entera —las dos caras, la suspensión y la lista con fechas— solo la ve el dueño.
 */
const Autor = ({ c, puedeRevelar }: { c: CasoVista; puedeRevelar: boolean }) => {
  const { t, fecha } = useIdioma();
  const a = c.autor;
  const cuenta = a.deLaCuenta;
  const n = cuenta ? cuenta.faltas : a.faltasDeEstaCara;
  return (
    <div>
      <h3 className="subtitulo">{t('admin.moderacion.autor')}</h3>
      {!a.conocido ? <p className="nota">{t('admin.moderacion.autorDesconocido')}</p> : (
        <>
          <div className="faltas" aria-label={t(cuenta ? 'admin.moderacion.faltasDe' : 'admin.moderacion.faltasDeEstaCara', { n, umbral: a.umbral })}>
            {Array.from({ length: a.umbral }, (_, i) => <span key={i} className={`falta${i < n ? ' puesta' : ''}`} aria-hidden="true" />)}
            <strong>{t(cuenta ? 'admin.moderacion.faltasDe' : 'admin.moderacion.faltasDeEstaCara', { n, umbral: a.umbral })}</strong>
          </div>
          {!cuenta && a.gravedades.length > 0 && <p className="nota">{a.gravedades.map((g) => t(`admin.moderacion.gravedad.${g}`)).join(' · ')}</p>}
          {cuenta?.suspendida && <p className="estado error">{t('admin.moderacion.suspendida', { fecha: fecha(cuenta.suspendidaHasta) })}</p>}
          {cuenta && cuenta.lista.length > 0 && (
            <ul className="lista-faltas">
              {cuenta.lista.map((f) => <li key={f.id}>{t(`admin.moderacion.motivos.${f.motivo ?? 'OTHER'}`)} · {fecha(f.decididaEn)} · {t('admin.moderacion.caduca', { fecha: fecha(f.caducaEn) })}</li>)}
            </ul>
          )}
          <p className="nota">{t(cuenta ? 'admin.moderacion.faltasPorCuenta' : 'admin.moderacion.faltasPorCara')}</p>
          {puedeRevelar && <Revelar casoId={c.casoId} />}
        </>
      )}
    </div>
  );
};

const Sugerencia = ({ ia }: { ia: IaDeModeracionVista }) => {
  const { t, pct } = useIdioma();
  const s = ia.sugerencia;
  if (!s) return null;
  return (
    <div className="sugerencia-ia">
      <strong><Icono nombre="motor" tamano={16} /> {t('admin.moderacion.sugerenciaIa', { modo: t(`admin.moderacion.iaEstado.${ia.estado}`) })}</strong>
      <p>{s.decision ? t(`admin.moderacion.decisiones.${s.decision}`) : '—'} · {t('admin.moderacion.confianza', { pct: pct(s.confianza) })}</p>
      {s.motivo && <p className="nota">{s.motivo}</p>}
      <p className="nota">{t('admin.moderacion.iaSoloSugiere')}</p>
    </div>
  );
};

const PERMISO: Record<DecisionDeModeracion, string> = { mantener: 'moderation.review', ocultar: 'moderation.content.hide', retirar: 'moderation.content.remove', restaurar: 'moderation.content.restore' };

const Decidir = ({ c, permisos, alDecidir }: { c: CasoVista; permisos: readonly string[]; alDecidir: (r: ReturnType<typeof LeerDecision>) => void }) => {
  const { t } = useIdioma();
  const posibles = DECISIONES_DE_MODERACION.filter((d) => permisos.includes(PERMISO[d]) && (d !== 'restaurar' || c.contenido.estadoDeModeracion !== 'visible'));
  const [decision, setDecision] = useState<DecisionDeModeracion | ''>('');
  const [motivo, setMotivo] = useState('');
  const [contarFalta, setContarFalta] = useState(true);
  const [confirmando, setConfirmando] = useState(false);
  const op = useOperacionSensible('consolaAdmin.moderacion.decidir', leerDecision);
  useEffect(() => { setContarFalta(decision === 'retirar' || decision === 'ocultar'); setConfirmando(false); }, [decision]);
  const conFalta = (decision === 'ocultar' || decision === 'retirar') && c.reglas.cuentaFalta && contarFalta;
  /* Solo el dueño sabe cuántas faltas tiene la cuenta; a quien modera se lo dirá el servidor si hace falta el dueño. */
  const terceraFalta = conFalta && !!c.autor.deLaCuenta && c.autor.deLaCuenta.faltas + 1 >= c.autor.umbral;
  const puedeSuspender = permisos.includes('moderation.account.suspend');
  const valido = decision !== '' && motivo.trim().length >= 5 && motivo.trim().length <= 500 && !(terceraFalta && !puedeSuspender);

  if (posibles.length === 0) return <p className="nota">{t('admin.moderacion.sinPermisoDecidir')}</p>;
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!valido || !decision) return;
    if (!confirmando) { setConfirmando(true); return; }
    void op.ejecutar({ casoId: c.casoId, decision, motivo, ...((decision === 'ocultar' || decision === 'retirar') ? { contarFalta } : {}) }).then((r) => { if (r) alDecidir(r); });
  };
  return (
    <form className="decidir" onSubmit={enviar}>
      <h3 className="subtitulo">{t('admin.moderacion.decidir')}</h3>
      <div className="opciones-decision" role="radiogroup" aria-label={t('admin.moderacion.decidir')}>
        {posibles.map((d) => (
          <label key={d} className={`opcion-decision ${d}${decision === d ? ' elegida' : ''}`}>
            <input type="radio" name="decision" value={d} checked={decision === d} onChange={() => setDecision(d)} />
            <strong>{t(`admin.moderacion.decisiones.${d}`)}</strong>
            <small>{t(`admin.moderacion.decisionesAyuda.${d}`)}</small>
          </label>
        ))}
      </div>
      <label className="filtro ancho">
        <span>{t('admin.moderacion.motivoDecision')}</span>
        <textarea className="campo" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={t('admin.moderacion.motivoPlaceholder')} />
      </label>
      {(decision === 'ocultar' || decision === 'retirar') && (
        c.reglas.cuentaFalta
          ? <label className="casilla"><input type="checkbox" checked={contarFalta} onChange={(e) => setContarFalta(e.target.checked)} />{c.autor.deLaCuenta ? t('admin.moderacion.contarFalta', { n: c.autor.deLaCuenta.faltas + 1, umbral: c.autor.umbral }) : t('admin.moderacion.contarFaltaCara', { n: c.autor.faltasDeEstaCara })}</label>
          : <p className="nota">{t('admin.moderacion.motivoSinFalta')}</p>
      )}
      {terceraFalta && <p className={`estado ${puedeSuspender ? 'atencion' : 'error'}`} role="alert">{t(puedeSuspender ? 'admin.moderacion.terceraFalta' : 'admin.moderacion.terceraFaltaSinPermiso')}</p>}
      <AvisoDeReautenticacion motivo={op.motivo} reautenticar={op.reautenticar} pidiendo={op.pidiendo} puede={op.puedeReautenticar} conGoogle={op.conGoogle} />
      {op.estado.fase === 'error' && op.motivo !== 'reautenticar' && op.motivo !== 'segundo-factor' && <p className="estado error" role="alert">{op.motivo === 'necesita-al-dueno' || op.motivo === 'necesita-permiso-de-suspension' || op.estado.error.codigo?.endsWith('failed-precondition') ? t('admin.moderacion.necesitaDueno') : t(`admin.errores.${op.estado.error.tipo}`)}</p>}
      {confirmando && decision !== '' && <p className="confirmar" role="alert">{t('admin.moderacion.confirmar', { decision: t(`admin.moderacion.decisiones.${decision}`) })}</p>}
      <div className="acciones-formulario">
        {confirmando && <button type="button" className="boton" onClick={() => setConfirmando(false)}>{t('admin.comun.cancelar')}</button>}
        <button type="submit" className={`boton ${confirmando ? 'peligro' : 'primario'}`} disabled={!valido || op.estado.fase === 'enviando'}>
          {op.estado.fase === 'enviando' ? t('admin.comun.enviando') : confirmando ? t('admin.moderacion.confirmarBoton') : t('admin.moderacion.continuar')}
        </button>
      </div>
    </form>
  );
};

const DecisionHecha = ({ r }: { r: ReturnType<typeof LeerDecision> }) => {
  const { t } = useIdioma();
  return (
    <div className="decision-hecha" role="status">
      <Icono nombre="correcto" />
      <div>
        <strong>{t('admin.moderacion.decisionHecha', { n: r.reportesCerrados })}</strong>
        {r.quedanAbiertos && <p className="estado atencion">{t('admin.moderacion.quedanAbiertos')}</p>}
        <p>{r.falta.contada ? t('admin.moderacion.faltaContada', { n: r.falta.vigentes, umbral: r.falta.umbral }) : r.falta.sinFalta ? t('admin.moderacion.motivoSinFalta') : t('admin.moderacion.sinFalta')}</p>
        {r.suspension.aplicada && <p className="estado error">{t('admin.moderacion.suspensionAplicada')}</p>}
        <p className="nota">{t('admin.moderacion.quedaEnAuditoria', { id: r.correlationId ?? '—' })}</p>
      </div>
    </div>
  );
};

const Metricas = () => {
  const { t, numero, dia, pct } = useIdioma();
  const { estado, recargar } = useAccion('consolaAdmin.moderacion.metricas', undefined, leerMetricas);
  const horas = (ms?: number) => (ms === undefined ? t('admin.comun.sinDato') : t('admin.moderacion.horas', { n: Math.round((ms / 3_600_000) * 10) / 10 }));
  return (
    <Seccion titulo={t('admin.moderacion.metricas')} ayuda={t('admin.moderacion.metricasAyuda')} pie={<Procedencia fuente="consolaAdmin.moderacion.metricas" estado={estado} />}>
      <Cargable estado={estado} recargar={recargar} hijos={(m) => (
        <div className="metricas">
          <BarrasEnElTiempo titulo={t('admin.moderacion.denunciasPorDia')} etiquetas={m.porDia.map((d) => dia(d.dia))} formato={(n) => numero(n)}
            series={[{ id: 's1', nombre: t('admin.moderacion.noCriticas'), valores: m.porDia.map((d) => d.total - d.criticas) }, { id: 's4', nombre: t('admin.moderacion.gravedad.critica'), valores: m.porDia.map((d) => d.criticas) }]} />
          <Tabla cabeceras={[t('admin.moderacion.gravedadCol'), t('admin.moderacion.decididas'), t('admin.moderacion.mediana'), t('admin.moderacion.p90'), t('admin.moderacion.dentroDePlazo')]} numericas={[1, 2, 3, 4]}>
            {m.porGravedad.map((g) => (
              <tr key={g.gravedad}><th scope="row"><ChipDeGravedad gravedad={g.gravedad} /></th><td>{numero(g.decididas)}</td><td>{horas(g.medianaMs)}</td><td>{horas(g.p90Ms)}</td><td>{g.cumplimiento === undefined ? t('admin.comun.sinDato') : pct(g.cumplimiento)}</td></tr>
            ))}
          </Tabla>
        </div>
      )} />
    </Seccion>
  );
};

const PanelDeIa = ({ ia }: { ia: IaDeModeracionVista }) => {
  const { t, usd } = useIdioma();
  return (
    <Seccion titulo={t('admin.moderacion.iaTitulo')} ayuda={t('admin.moderacion.iaAyuda')}>
      {ia.estado === 'apagada'
        ? (
          <Pendiente titulo={t('admin.moderacion.iaApagada')} requiere={[t('admin.moderacion.iaRequiere.puerta'), t('admin.moderacion.iaRequiere.clave'), t('admin.moderacion.iaRequiere.privacidad')]}>
            <p>{t('admin.moderacion.iaQueHara')}</p>
            <p className="nota">{t('admin.moderacion.iaModelo', { modelo: ia.modelo ?? 'claude-haiku-5-5', entrada: usd(ia.precio.entrada, 2), salida: usd(ia.precio.salida, 2) })}</p>
          </Pendiente>
        )
        : <p>{t('admin.moderacion.iaEncendida', { modo: t(`admin.moderacion.iaEstado.${ia.estado}`), modelo: ia.modelo ?? '' })}</p>}
    </Seccion>
  );
};

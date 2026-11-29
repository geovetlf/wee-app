import { useMemo, useState } from 'react';
import { leerDinero, leerGastoIa, type GastoIaVista } from '../api/consola';
import { Cargable } from '../componentes/Cargable';
import { BarrasDeReparto, BarrasEnElTiempo, COLOR_DE_SERIE, Proyeccion } from '../componentes/Graficos';
import { Alertas, Cifra, Cifras, Pendiente, type Alerta } from '../componentes/Panel';
import { Procedencia } from '../componentes/Procedencia';
import { Aviso, Seccion, Tabla } from '../componentes/Piezas';
import { Vista } from '../componentes/Vista';
import { useAccion } from '../hooks';
import { useIdioma } from '../i18n/i18n';

const PROVEEDORES_DE_PAGO = ['google', 'apple', 'mercadopago'] as const;

/** Credits: vendidos, gastados, reservados y reembolsos; compras por proveedor de pago; suscripciones (preparado). */
export const Dinero = () => {
  const { t } = useIdioma();
  return <Vista titulo={t('admin.dinero.titulo')} descripcion={t('admin.dinero.descripcion')}><CuerpoDeDinero /></Vista>;
};

const CuerpoDeDinero = () => {
  const { t, numero, usd, dia, fecha } = useIdioma();
  const { estado, recargar } = useAccion('consolaAdmin.dinero.resumen', undefined, leerDinero);
  return (
    <>
      <Cargable estado={estado} recargar={recargar} hijos={(d) => {
        const alertas: Alerta[] = [];
        if ((d.reservadas.colgadas ?? 0) > 0) alertas.push({ id: 'colgadas', tono: 'atencion', texto: t('admin.dinero.alertaColgadas', { n: d.reservadas.colgadas ?? 0 }), enlace: '#/operaciones', accion: t('admin.dinero.verReservas') });
        const etiquetas = d.serie.map((s) => dia(s.dia));
        const compras = d.compras.porProveedor;
        return (
          <>
            <Alertas alertas={alertas} todoBien={t('admin.dinero.todoBien')} />
            {!d.existe && <Aviso titulo={t('admin.dinero.sinLibroTitulo')}>{t('admin.dinero.sinLibro')}</Aviso>}
            <Cifras columnas={4}>
              <Cifra icono="credits" etiqueta={t('admin.dinero.vendidos')} valor={numero(d.totales.vendidos)} contexto={t('admin.dinero.ingresos', { importe: usd(d.totales.ingresosUsd) })} tendencia={d.serie.map((s) => s.vendidos)} />
              <Cifra icono="operaciones" etiqueta={t('admin.dinero.gastados')} valor={numero(d.totales.gastados)} contexto={t('admin.dinero.enCirculacion', { n: numero(d.totales.enCirculacion) })} tendencia={d.serie.map((s) => s.gastados)} />
              <Cifra icono="candado" etiqueta={t('admin.dinero.reservados')} valor={numero(d.reservadas.credits)}
                contexto={t('admin.dinero.reservadosContexto', { n: d.reservadas.cantidad ?? 0 })} tono={(d.reservadas.colgadas ?? 0) > 0 ? 'atencion' : 'neutro'} />
              <Cifra icono="refrescar" etiqueta={t('admin.dinero.reembolsados')} valor={numero(d.totales.reembolsados)} contexto={t('admin.dinero.reembolsadosContexto')} />
            </Cifras>
            <div className="rejilla-2">
              <Seccion titulo={t('admin.dinero.vendidosPorDia')} ayuda={t('admin.dinero.ultimos30')}>
                <BarrasEnElTiempo titulo={t('admin.dinero.vendidosPorDia')} etiquetas={etiquetas} series={[{ id: 'unica', nombre: t('admin.dinero.vendidos'), valores: d.serie.map((s) => s.vendidos) }]} formato={(n) => numero(n)} resaltarUltima />
              </Seccion>
              <Seccion titulo={t('admin.dinero.gastadosPorDia')} ayuda={t('admin.dinero.ultimos30')}>
                <BarrasEnElTiempo titulo={t('admin.dinero.gastadosPorDia')} etiquetas={etiquetas} series={[{ id: 'unica', nombre: t('admin.dinero.gastados'), valores: d.serie.map((s) => s.gastados) }]} formato={(n) => numero(n)} resaltarUltima />
              </Seccion>
            </div>
            <div className="rejilla-2">
              <Seccion titulo={t('admin.dinero.comprasDelMes')} ayuda={d.compras.desde ? t('admin.dinero.desde', { fecha: fecha(d.compras.desde) }) : undefined}
                pie={<p className="nota">{d.compras.usdEstimado ? t('admin.dinero.usdEstimado') : t('admin.dinero.usdReal')}{d.compras.parcial ? ` ${t('admin.comun.parcial')}` : ''}</p>}>
                <p className="cifra-grande">{usd(d.compras.total.usd)} <small>{t('admin.dinero.comprasTotal', { compras: d.compras.total.compras, credits: numero(d.compras.total.credits) })}</small></p>
                <BarrasDeReparto titulo={t('admin.dinero.comprasDelMes')} formato={(n) => usd(n)}
                  items={[...PROVEEDORES_DE_PAGO.map((p) => compras.find((c) => c.proveedor === p) ?? { proveedor: p, compras: 0, credits: 0, usd: 0 }), ...compras.filter((c) => !(PROVEEDORES_DE_PAGO as readonly string[]).includes(c.proveedor))]
                    .map((c) => ({ clave: c.proveedor, etiqueta: <>{t(`admin.dinero.pago.${(PROVEEDORES_DE_PAGO as readonly string[]).includes(c.proveedor) ? c.proveedor : 'otros'}`)}<small>{t('admin.dinero.nCompras', { n: c.compras })}</small></>, texto: c.proveedor, valor: c.usd }))} />
              </Seccion>
              <Seccion titulo={t('admin.dinero.suscripciones')}>
                <Pendiente titulo={t('admin.dinero.suscripcionesPendiente')}>{t('admin.dinero.suscripcionesTexto')}</Pendiente>
                {d.totales.pruebaHistorica ? <p className="nota">{t('admin.dinero.pruebaHistorica', { n: numero(d.totales.pruebaHistorica) })}</p> : null}
              </Seccion>
            </div>
          </>
        );
      }} />
      <Procedencia fuente="consolaAdmin.dinero.resumen (creditStats, creditTransactions)" estado={estado} />
    </>
  );
};

const mesesRecientes = (n: number): string[] => {
  const ahora = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - i, 1));
    return d.toISOString().slice(0, 7);
  });
};

/** Lo que cuesta la IA a Weë, por cuenta de proveedor: gastado, proyección de la factura del mes y cuánto queda. */
export const GastoIa = () => {
  const { t } = useIdioma();
  return <Vista titulo={t('admin.gasto.titulo')} descripcion={t('admin.gasto.descripcion')}><CuerpoDeGasto /></Vista>;
};

const CuerpoDeGasto = () => {
  const { t, numero, usd, dia, locale } = useIdioma();
  const meses = useMemo(() => mesesRecientes(6), []);
  const [mes, setMes] = useState(meses[0]);
  const { estado, recargar } = useAccion('consolaAdmin.ia.gasto', mes === meses[0] ? undefined : { mes }, leerGastoIa);
  const nombreDeMes = (m: string) => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));
  return (
    <>
      <div className="filtros">
        <label className="filtro">
          <span>{t('admin.gasto.mes')}</span>
          <select className="campo" value={mes} onChange={(e) => setMes(e.target.value)}>
            {meses.map((m) => <option key={m} value={m}>{nombreDeMes(m)}</option>)}
          </select>
        </label>
      </div>
      <Cargable estado={estado} recargar={recargar} hijos={(g) => pintarGasto(g, mes === meses[0])} />
      <Procedencia fuente="consolaAdmin.ia.gasto (aiUsage)" estado={estado} />
    </>
  );
  function pintarGasto(g: GastoIaVista, esMesActual: boolean) {
    const alertas: Alerta[] = [];
    if (g.total.usdEnRiesgo > 0) alertas.push({ id: 'riesgo', tono: 'atencion', texto: t('admin.gasto.alertaRiesgo', { importe: usd(g.total.usdEnRiesgo) }) });
    if (g.proveedores.some((p) => p.saldo && p.saldo.estado !== 'conectado' && p.usd > 0)) alertas.push({ id: 'saldo', tono: 'info', texto: t('admin.gasto.alertaSaldo') });
    /* Del mes en curso solo los días que ya pasaron: los que faltan no son ceros. */
    const hasta = esMesActual && g.diasTranscurridos > 0 ? g.diasTranscurridos : undefined;
    const etiquetas = (g.proveedores[0]?.serie ?? []).slice(0, hasta).map((s) => dia(s.dia));
    const conGasto = g.proveedores.filter((p) => p.serie.some((s) => s.usd > 0));
    return (
      <>
        <Alertas alertas={alertas} todoBien={t('admin.gasto.todoBien')} />
        <Cifras columnas={4}>
          <Cifra icono="credits" etiqueta={t('admin.gasto.gastado')} valor={usd(g.total.usd)} contexto={t('admin.gasto.diasConDatos', { dias: g.diasTranscurridos, total: g.diasDelMes })} />
          <Cifra icono="operaciones" etiqueta={t(esMesActual ? 'admin.gasto.proyeccion' : 'admin.gasto.cierre')} valor={usd(esMesActual ? g.total.proyeccionUsd : g.total.usd)} contexto={t('admin.gasto.metodo')} tono="neutro" />
          <Cifra icono="motor" etiqueta={t('admin.gasto.llamadas')} valor={numero(g.total.llamadas)} contexto={t('admin.gasto.costeMedio', { importe: g.total.llamadas ? usd(g.total.usd / g.total.llamadas, 4) : t('admin.comun.sinDato') })} />
          <Cifra icono="atencion" etiqueta={t('admin.gasto.enRiesgo')} valor={usd(g.total.usdEnRiesgo)} contexto={t('admin.gasto.enRiesgoContexto')} tono={g.total.usdEnRiesgo > 0 ? 'atencion' : 'neutro'} />
        </Cifras>
        <div className="proveedores">
          {g.proveedores.map((p) => (
            <article key={p.id} className="proveedor">
              <header><i style={{ background: COLOR_DE_SERIE[p.id] ?? COLOR_DE_SERIE.otros }} aria-hidden="true" /><h3>{p.nombre}</h3>{p.preparado ? <span className="etiqueta parcial">{t('admin.gasto.preparado')}</span> : null}</header>
              <Proyeccion actual={p.usd} proyectado={esMesActual ? p.proyeccionUsd : p.usd} formato={(n) => usd(n)} etiquetaActual={t('admin.gasto.gastado')} etiquetaProyeccion={t(esMesActual ? 'admin.gasto.proyeccion' : 'admin.gasto.cierre')} />
              <p className="nota">{t('admin.gasto.llamadasFallos', { llamadas: numero(p.llamadas), fallos: numero(p.fallos) })}</p>
              {p.saldo && (
                <div className="saldo">
                  <span className="saldo-titulo">{t('admin.gasto.cuantoQueda')}</span>
                  {p.saldo.estado === 'conectado' && p.saldo.disponibleUsd !== undefined
                    ? <strong>{usd(p.saldo.disponibleUsd)}</strong>
                    : <>
                      <span className="etiqueta noIntegrada">{t('admin.gasto.sinConectar')}</span>
                      <details><summary>{t('admin.gasto.queHaceFalta')}</summary><ul>{p.saldo.requiere.map((r) => <li key={r}>{t(`admin.gasto.requiere.${r.replace(/\./g, '_')}`)}</li>)}</ul></details>
                    </>}
                </div>
              )}
            </article>
          ))}
        </div>
        <Seccion titulo={t('admin.gasto.porDia')} ayuda={t('admin.gasto.porDiaAyuda')}>
          <BarrasEnElTiempo titulo={t('admin.gasto.porDia')} etiquetas={etiquetas} formato={(n) => usd(n)} alto={180}
            series={(conGasto.length ? conGasto : g.proveedores.slice(0, 1)).map((p) => ({ id: p.id, nombre: p.nombre, valores: p.serie.slice(0, hasta).map((s) => s.usd) }))} />
        </Seccion>
        <Seccion titulo={t('admin.gasto.porCapacidad')} ayuda={t('admin.gasto.porCapacidadAyuda')}>
          {g.porCapacidad.length === 0 ? <p className="estado vacio">{t('admin.gasto.sinGasto')}</p> : (
            <Tabla cabeceras={[t('admin.gasto.capacidad'), t('admin.gasto.proveedor'), t('admin.gasto.llamadas'), t('admin.gasto.fallos'), t('admin.gasto.gastado')]} numericas={[2, 3, 4]}>
              {g.porCapacidad.slice(0, 12).map((f) => (
                <tr key={`${f.capacidad}-${f.proveedor}`}><th scope="row"><code>{f.capacidad}</code></th><td>{f.proveedor}</td><td>{numero(f.llamadas)}</td><td>{numero(f.fallos)}</td><td>{usd(f.usd)}</td></tr>
              ))}
            </Tabla>
          )}
        </Seccion>
      </>
    );
  }
};

import type { ReactElement } from 'react';
import { leerCola, leerComunidad, leerDinero, leerGastoIa } from '../api/consola';
import { Cargable } from '../componentes/Cargable';
import { BarrasEnElTiempo } from '../componentes/Graficos';
import { Alertas, Cifra, Cifras, type Alerta } from '../componentes/Panel';
import { Aviso, Seccion } from '../componentes/Piezas';
import { Vista } from '../componentes/Vista';
import { useAccion, useRefrescoPeriodico, type EstadoDeCarga } from '../hooks';
import { useIdioma } from '../i18n/i18n';

/*
 * PANORAMA: la portada. Responde en diez segundos a «¿cómo va Weë?»:
 *   1. arriba, lo que pide atención ahora (denuncias críticas, plazos vencidos, gasto en riesgo, reservas colgadas);
 *   2. cuatro cifras: denuncias abiertas, cuentas, ventas del mes y gasto de IA con su proyección;
 *   3. dos tendencias: altas y gasto de IA por día.
 * Cada bloque solo se pide si el rol lo puede ver (lo dice el servidor con `quienSoy`), y un bloque que falla no tumba
 * los demás. Son lecturas AGREGADAS: no traen a ninguna persona. Se repiten cada 2 minutos con la pestaña a la vista.
 */
const REFRESCO_MS = 120_000;

export const Panorama = (props: { permisos: readonly string[]; rutaSinPermiso?: boolean }) => {
  const { t } = useIdioma();
  /* Las lecturas viven DENTRO de la vista: así «Actualizar» las repite y la cabecera dice su hora. */
  return <Vista titulo={t('admin.panorama.titulo')} descripcion={t('admin.panorama.descripcionV2')}><Cuerpo {...props} /></Vista>;
};

const Cuerpo = ({ permisos, rutaSinPermiso }: { permisos: readonly string[]; rutaSinPermiso?: boolean }) => {
  const { t, numero, usd, dia } = useIdioma();
  const puede = (p: string) => permisos.includes(p);
  const cola = useAccion('consolaAdmin.moderacion.cola', puede('moderation.read') ? undefined : null, leerCola);
  const comunidad = useAccion('consolaAdmin.comunidad.resumen', puede('community.read') ? undefined : null, leerComunidad);
  const dinero = useAccion('consolaAdmin.dinero.resumen', puede('finance.read') ? undefined : null, leerDinero);
  const gasto = useAccion('consolaAdmin.ia.gasto', puede('finance.read') ? undefined : null, leerGastoIa);
  useRefrescoPeriodico(cola.recargar, REFRESCO_MS);

  const alertas: Alerta[] = [];
  if (cola.estado.fase === 'ok') {
    const r = cola.estado.datos.resumen;
    if (r.criticos > 0) alertas.push({ id: 'criticos', tono: 'error', texto: t('admin.panorama.alertaCriticos', { n: r.criticos }), enlace: '#/moderacion', accion: t('admin.panorama.irAModeracion') });
    if (r.vencidos > 0) alertas.push({ id: 'vencidos', tono: 'atencion', texto: t('admin.panorama.alertaVencidos', { n: r.vencidos }), enlace: '#/moderacion', accion: t('admin.panorama.irAModeracion') });
  }
  if (gasto.estado.fase === 'ok' && gasto.estado.datos.total.usdEnRiesgo > 0) alertas.push({ id: 'riesgo', tono: 'atencion', texto: t('admin.gasto.alertaRiesgo', { importe: usd(gasto.estado.datos.total.usdEnRiesgo) }), enlace: '#/gasto', accion: t('admin.panorama.verGasto') });
  if (dinero.estado.fase === 'ok' && (dinero.estado.datos.reservadas.colgadas ?? 0) > 0) alertas.push({ id: 'colgadas', tono: 'atencion', texto: t('admin.dinero.alertaColgadas', { n: dinero.estado.datos.reservadas.colgadas ?? 0 }), enlace: '#/dinero', accion: t('admin.panorama.verDinero') });
  const g = gasto.estado.fase === 'ok' ? gasto.estado.datos : null;
  const hastaHoy = g?.diasTranscurridos || undefined;
  const errores = [cola, comunidad, dinero, gasto].filter((x) => x.estado.fase === 'error').length;

  return (
    <>
      {rutaSinPermiso && <Aviso tono="atencion">{t('admin.panorama.rutaSinPermiso')}</Aviso>}
      <Alertas alertas={alertas} todoBien={errores ? t('admin.panorama.algunosBloquesFallan', { n: errores }) : t('admin.panorama.todoBien')} />
      <Cifras columnas={4}>
        <Bloque estado={cola.estado} recargar={cola.recargar} etiqueta={t('admin.panorama.denuncias')} hijos={(c) => (
          <Cifra icono="moderacion" enlace="#/moderacion" etiqueta={t('admin.panorama.denuncias')} valor={numero(c.resumen.abiertos)} tono={c.resumen.criticos > 0 ? 'error' : 'neutro'}
            contexto={t('admin.panorama.denunciasContexto', { criticas: c.resumen.criticos, vencidas: c.resumen.vencidos })} />
        )} />
        <Bloque estado={comunidad.estado} recargar={comunidad.recargar} etiqueta={t('admin.panorama.cuentas')} hijos={(c) => (
          <Cifra icono="cuentas" enlace="#/comunidad" etiqueta={t('admin.panorama.cuentas')} valor={numero(c.cuentas.total)} tendencia={c.altasPorDia.map((d) => d.altas)}
            contexto={t('admin.comunidad.altasResumen', { hoy: numero(c.cuentas.hoy), semana: numero(c.cuentas.d7) })} />
        )} />
        <Bloque estado={dinero.estado} recargar={dinero.recargar} etiqueta={t('admin.panorama.ventas')} hijos={(d) => (
          <Cifra icono="credits" enlace="#/dinero" etiqueta={t('admin.panorama.ventas')} valor={usd(d.compras.total.usd)} tendencia={d.serie.map((s) => s.vendidos)}
            contexto={t('admin.panorama.ventasContexto', { n: d.compras.total.compras, credits: numero(d.compras.total.credits) })} />
        )} />
        <Bloque estado={gasto.estado} recargar={gasto.recargar} etiqueta={t('admin.panorama.gastoIa')} hijos={(g) => (
          <Cifra icono="motor" enlace="#/gasto" etiqueta={t('admin.panorama.gastoIa')} valor={usd(g.total.usd)}
            tendencia={(g.proveedores[0]?.serie ?? []).slice(0, g.diasTranscurridos || undefined).map((_, i) => g.proveedores.reduce((s, p) => s + (p.serie[i]?.usd ?? 0), 0))}
            contexto={t('admin.panorama.gastoContexto', { proyeccion: usd(g.total.proyeccionUsd) })} />
        )} />
      </Cifras>
      <div className="rejilla-2">
        {comunidad.estado.fase === 'ok' && (
          <Seccion titulo={t('admin.comunidad.altasPorDia')} ayuda={t('admin.comunidad.ultimos30')}>
            <BarrasEnElTiempo titulo={t('admin.comunidad.altasPorDia')} etiquetas={comunidad.estado.datos.altasPorDia.map((d) => dia(d.dia))} series={[{ id: 'unica', nombre: t('admin.comunidad.altas'), valores: comunidad.estado.datos.altasPorDia.map((d) => d.altas) }]} formato={(n) => numero(n)} resaltarUltima />
          </Seccion>
        )}
        {g && (
          <Seccion titulo={t('admin.gasto.porDia')} ayuda={t('admin.panorama.gastoAyuda')}>
            <BarrasEnElTiempo titulo={t('admin.gasto.porDia')} etiquetas={(g.proveedores[0]?.serie ?? []).slice(0, hastaHoy).map((s) => dia(s.dia))} formato={(n) => usd(n)}
              series={g.proveedores.filter((p) => p.serie.some((s) => s.usd > 0)).map((p) => ({ id: p.id, nombre: p.nombre, valores: p.serie.slice(0, hastaHoy).map((s) => s.usd) }))} />
          </Seccion>
        )}
      </div>
    </>
  );
};

/** Una cifra que depende de una lectura: mientras carga o si falla, su hueco lo dice (sin inventar un cero). */
function Bloque<T>({ estado, recargar, etiqueta, hijos }: { estado: EstadoDeCarga<T>; recargar: () => void; etiqueta: string; hijos: (d: T) => ReactElement }) {
  if (estado.fase === 'inactivo') return null;
  if (estado.fase === 'ok') return hijos(estado.datos);
  return <article className="cifra"><div className="cifra-cabeza"><span className="cifra-etiqueta">{etiqueta}</span></div><Cargable estado={estado} recargar={recargar} hijos={() => null} /></article>;
}

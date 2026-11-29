import { useMemo, useState } from 'react';
import { leerComunidad, type ComunidadVista } from '../api/consola';
import { Cargable } from '../componentes/Cargable';
import { BarrasDeReparto, BarrasEnElTiempo } from '../componentes/Graficos';
import { Cifra, Cifras } from '../componentes/Panel';
import { Procedencia } from '../componentes/Procedencia';
import { Seccion, Tabla } from '../componentes/Piezas';
import { Vista } from '../componentes/Vista';
import { useAccion, useOperacion } from '../hooks';
import { Pendiente } from '../componentes/Panel';
import { useIdioma } from '../i18n/i18n';

/*
 * CUENTAS Y COMUNIDAD: cuántas personas hay, de dónde son, qué idioma usan y qué hacen. SOLO AGREGADOS: aquí no sale
 * ninguna persona, ni la relación entre un Perfil Real y un Perfil Weë (la ficha de una cuenta está en «Buscar cuenta»).
 */
export const Comunidad = ({ permisos }: { permisos: readonly string[] }) => {
  const { t } = useIdioma();
  return <Vista titulo={t('admin.comunidad.titulo')} descripcion={t('admin.comunidad.descripcion')}><Lectura puedeRecalcular={permisos.includes('stats.recompute')} /></Vista>;
};

const Lectura = ({ puedeRecalcular }: { puedeRecalcular: boolean }) => {
  const { t, fecha } = useIdioma();
  const { estado, recargar } = useAccion('consolaAdmin.comunidad.resumen', undefined, leerComunidad);
  const recalculo = useOperacion('consolaAdmin.comunidad.recalcular', (x) => x);
  const recalcular = async () => { if (await recalculo.ejecutar(undefined)) recargar(); };
  const boton = puedeRecalcular
    ? <button type="button" className="boton" disabled={recalculo.estado.fase === 'enviando'} onClick={() => void recalcular()}>{recalculo.estado.fase === 'enviando' ? t('admin.comun.enviando') : t('admin.comunidad.recalcular')}</button>
    : null;
  return (
    <>
      <Cargable estado={estado} recargar={recargar} hijos={(c) => (!c.estadisticas.existe
        ? <Pendiente titulo={t('admin.comunidad.sinEstadisticas')}><p>{t('admin.comunidad.sinEstadisticasTexto')}</p>{boton}</Pendiente>
        : <>
          <p className="nota">{t('admin.comunidad.calculadas', { fecha: fecha(c.estadisticas.calculadoEn) })}{c.estadisticas.parcial ? ` ${t('admin.comun.parcial')}` : ''} {boton}</p>
          <Contenido c={c} />
        </>)} />
      {recalculo.estado.fase === 'error' && <p className="estado error" role="alert">{t(`admin.errores.${recalculo.estado.error.tipo}`)}</p>}
      <Procedencia fuente="consolaAdmin.comunidad.resumen (accounts, users, econtacts, posts)" estado={estado} />
    </>
  );
};

const Contenido = ({ c }: { c: ComunidadVista }) => {
  const { t, numero, pct, dia, pais, idiomaDe } = useIdioma();
  const [paisElegido, setPaisElegido] = useState('');
  const etiquetas = c.altasPorDia.map((d) => dia(d.dia));
  const totalPerfiles = (c.perfiles.reales ?? 0) + (c.perfiles.wee ?? 0);
  const paises = useMemo(() => [...new Set(c.paisIdioma.map((x) => x.pais))].sort(), [c.paisIdioma]);
  const cruce = c.paisIdioma.filter((x) => !paisElegido || x.pais === paisElegido).sort((a, b) => b.usuarios - a.usuarios);
  /* Lo llamativo del cruce: gente cuyo idioma no es el «natural» de su país (p. ej. en Perú con la app en inglés). */
  const llamativos = c.paisIdioma.filter((x) => x.locale.split('-')[1] && x.locale.split('-')[1] !== x.pais && x.usuarios > 0).sort((a, b) => b.usuarios - a.usuarios).slice(0, 4);
  return (
    <>
      <Cifras columnas={4}>
        <Cifra icono="cuentas" etiqueta={t('admin.comunidad.cuentas')} valor={numero(c.cuentas.total)} contexto={t('admin.comunidad.altasResumen', { hoy: numero(c.cuentas.hoy), semana: numero(c.cuentas.d7) })} tendencia={c.altasPorDia.map((d) => d.altas)} />
        <Cifra icono="panorama" etiqueta={t('admin.comunidad.perfilesWee')} valor={numero(c.perfiles.wee)}
          contexto={t('admin.comunidad.perfilesReales', { n: numero(c.perfiles.reales), pct: totalPerfiles ? pct((c.perfiles.wee ?? 0) / Math.max(1, c.perfiles.reales ?? 0)) : t('admin.comun.sinDato') })} />
        <Cifra icono="dominios" etiqueta={t('admin.comunidad.econtacts')} valor={numero(c.econtacts.aceptados)} contexto={t('admin.comunidad.econtactsPendientes', { n: numero(c.econtacts.pendientes) })} />
        <Cifra icono="operaciones" etiqueta={t('admin.comunidad.publicaciones')} valor={numero(c.actividad.publicaciones7d)} contexto={t('admin.comunidad.publicacionesContexto', { total: numero(c.actividad.publicaciones), weels: numero(c.actividad.weels7d) })} tendencia={c.porDia.map((d) => d.publicaciones)} />
      </Cifras>
      <p className="nota privacidad">{t('admin.comunidad.privacidad')}</p>

      <div className="rejilla-2">
        <Seccion titulo={t('admin.comunidad.altasPorDia')} ayuda={t('admin.comunidad.ultimos30')}>
          <BarrasEnElTiempo titulo={t('admin.comunidad.altasPorDia')} etiquetas={etiquetas} series={[{ id: 'unica', nombre: t('admin.comunidad.altas'), valores: c.altasPorDia.map((d) => d.altas) }]} formato={(n) => numero(n)} resaltarUltima />
        </Seccion>
        <Seccion titulo={t('admin.comunidad.paises')} ayuda={t('admin.comunidad.paisesAyuda')} pie={<p className="nota">{t('admin.comunidad.sinPais', { n: numero(c.paises.sinPais) })}{c.paises.parcial ? ` ${t('admin.comun.parcial')}` : ''}</p>}>
          <BarrasDeReparto titulo={t('admin.comunidad.paises')} formato={(n) => numero(n)} otros={t('admin.comunidad.otrosPaises')}
            items={c.paises.items.map((p) => ({ clave: p.pais, etiqueta: pais(p.pais), texto: p.pais, valor: p.cuentas }))} />
        </Seccion>
      </div>

      <Seccion titulo={t('admin.comunidad.actividad')} ayuda={t('admin.comunidad.actividadAyuda')}>
        <Cifras columnas={4}>
          <Cifra etiqueta={t('admin.comunidad.weels')} valor={numero(c.actividad.weels7d)} contexto={t('admin.comunidad.totalHistorico', { n: numero(c.actividad.weels) })} tendencia={c.porDia.map((d) => d.weels)} />
          <Cifra etiqueta={t('admin.comunidad.titulares')} valor={numero(c.actividad.titulares7d)} contexto={t('admin.comunidad.totalHistorico', { n: numero(c.actividad.titulares) })} enlace="#/titulares" />
          <Cifra etiqueta={t('admin.comunidad.titularesConWeel')} valor={c.actividad.titularesConWeel.porcentaje === undefined ? t('admin.comun.sinDato') : pct(c.actividad.titularesConWeel.porcentaje)}
            contexto={t('admin.comunidad.titularesConWeelContexto', { con: c.actividad.titularesConWeel.conWeel, de: c.actividad.titularesConWeel.examinados })} />
          <Cifra etiqueta={t('admin.comunidad.weelsSobreTitulares')} valor={numero(c.actividad.weelsSobreTitulares)} contexto={t('admin.comunidad.ultimos30')} />
        </Cifras>
        <BarrasEnElTiempo titulo={t('admin.comunidad.publicacionesPorDia')} etiquetas={c.porDia.map((d) => dia(d.dia))} formato={(n) => numero(n)}
          series={[{ id: 's1', nombre: t('admin.comunidad.publicacionesSinWeel'), valores: c.porDia.map((d) => d.publicaciones - d.weels) }, { id: 's2', nombre: t('admin.comunidad.weels'), valores: c.porDia.map((d) => d.weels) }]} />
      </Seccion>

      <Seccion titulo={t('admin.comunidad.idiomas')} ayuda={t('admin.comunidad.idiomasAyuda')}>
        {!c.idiomas ? <p className="estado vacio">{t('admin.comunidad.sinIdiomas')}</p> : (
          <>
            <div className="rejilla-2">
              <div>
                <h3 className="subtitulo">{t('admin.comunidad.porIdioma')}</h3>
                <BarrasDeReparto titulo={t('admin.comunidad.porIdioma')} formato={(n) => numero(n)} otros={t('admin.comunidad.otrosIdiomas')} maximoDeFilas={10}
                  items={c.idiomas.items.map((i) => ({ clave: i.locale, etiqueta: <>{idiomaDe(i.locale)}<small>{i.locale}</small></>, texto: i.locale, valor: i.usuarios }))} />
                <p className="nota">{t('admin.comunidad.sinIdioma', { n: numero(c.idiomas.sinIdioma) })}{c.idiomas.parcial ? ` ${t('admin.comun.parcial')}` : ''}</p>
              </div>
              <div>
                <h3 className="subtitulo">{t('admin.comunidad.paisIdioma')}</h3>
                {llamativos.length > 0 && (
                  <ul className="destacados">
                    {llamativos.map((x) => <li key={`${x.pais}-${x.locale}`}>{t('admin.comunidad.llamativo', { n: numero(x.usuarios), pais: pais(x.pais), idioma: idiomaDe(x.locale) })}</li>)}
                  </ul>
                )}
                <label className="filtro">
                  <span>{t('admin.comunidad.filtrarPais')}</span>
                  <select className="campo" value={paisElegido} onChange={(e) => setPaisElegido(e.target.value)}>
                    <option value="">{t('admin.comunidad.todosLosPaises')}</option>
                    {paises.map((p) => <option key={p} value={p}>{pais(p)}</option>)}
                  </select>
                </label>
                <Tabla cabeceras={[t('admin.comunidad.pais'), t('admin.comunidad.idioma'), t('admin.comunidad.usuarios')]} numericas={[2]}>
                  {cruce.slice(0, 12).map((x) => <tr key={`${x.pais}-${x.locale}`}><th scope="row">{pais(x.pais)}</th><td>{idiomaDe(x.locale)} <small className="tenue">{x.locale}</small></td><td>{numero(x.usuarios)}</td></tr>)}
                </Tabla>
              </div>
            </div>
            {c.idiomasPorSemana.length > 0 && <IdiomasPorSemana semanas={c.idiomasPorSemana} />}
            {c.idiomas.sinUsuarios.length > 0 && (
              <details className="sin-usuarios">
                <summary>{t('admin.comunidad.idiomasSinUsuarios', { n: c.idiomas.sinUsuarios.length, total: c.idiomas.catalogo.length })}</summary>
                <p>{c.idiomas.sinUsuarios.map((l) => idiomaDe(l)).join(' · ')}</p>
              </details>
            )}
          </>
        )}
      </Seccion>
    </>
  );
};

/** Las altas de las últimas semanas por idioma: los 3 idiomas con más altas, el resto junto. */
const IdiomasPorSemana = ({ semanas }: { semanas: ComunidadVista['idiomasPorSemana'] }) => {
  const { t, numero, dia, idiomaDe } = useIdioma();
  const totales = new Map<string, number>();
  for (const s of semanas) for (const i of s.items) totales.set(i.locale, (totales.get(i.locale) ?? 0) + i.altas);
  const top = [...totales.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l]) => l);
  const ids = ['s1', 's2', 's3'];
  const series = [
    ...top.map((l, i) => ({ id: ids[i], nombre: idiomaDe(l), valores: semanas.map((s) => s.items.find((x) => x.locale === l)?.altas ?? 0) })),
    { id: 's4', nombre: t('admin.comunidad.otrosIdiomas'), valores: semanas.map((s) => s.items.filter((x) => !top.includes(x.locale)).reduce((a, x) => a + x.altas, 0)) },
  ];
  return (
    <>
      <h3 className="subtitulo">{t('admin.comunidad.idiomasPorSemana')}</h3>
      <BarrasEnElTiempo titulo={t('admin.comunidad.idiomasPorSemana')} etiquetas={semanas.map((s) => dia(s.inicio))} series={series} formato={(n) => numero(n)} alto={140} />
    </>
  );
};

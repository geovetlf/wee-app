import { leerComunidad, leerPuertas } from '../api/consola';
import { Cargable } from '../componentes/Cargable';
import { Icono } from '../componentes/Iconos';
import { Cifra, Cifras, Pendiente } from '../componentes/Panel';
import { Procedencia } from '../componentes/Procedencia';
import { Etiqueta, Seccion } from '../componentes/Piezas';
import { Vista } from '../componentes/Vista';
import { useAccion } from '../hooks';
import { useIdioma } from '../i18n/i18n';

/*
 * TITULARES (Wäll) Y CONFIGURACIÓN. Dos pantallas cortas que dicen la verdad de lo que hay:
 *   · Titulares: lo que ya se mide (titulares publicados, % con un Weël local) y lo que falta, que vive en el servidor de
 *     motores del PR #50 (`functions/src/motores`) y aún no está en esta rama: fuentes RSS, aprobación y puertas por país.
 *   · Configuración: las puertas de Weë (qué está encendido en producción), en solo lectura, y tu rol.
 */
export const Titulares = ({ permisos }: { permisos: readonly string[] }) => {
  const { t } = useIdioma();
  return <Vista titulo={t('admin.titulares.titulo')} descripcion={t('admin.titulares.descripcion')}><CuerpoDeTitulares permisos={permisos} /></Vista>;
};

const CuerpoDeTitulares = ({ permisos }: { permisos: readonly string[] }) => {
  const { t, numero, pct } = useIdioma();
  const comunidad = useAccion('consolaAdmin.comunidad.resumen', permisos.includes('community.read') ? undefined : null, leerComunidad);
  const puertas = useAccion('consolaAdmin.config.puertas', permisos.includes('config.read') ? undefined : null, leerPuertas);
  return (
    <>
      <Cargable estado={comunidad.estado} recargar={comunidad.recargar} hijos={(c) => (
        <Cifras columnas={4}>
          <Cifra icono="operaciones" etiqueta={t('admin.titulares.publicados7d')} valor={numero(c.actividad.titulares7d)} contexto={t('admin.comunidad.totalHistorico', { n: numero(c.actividad.titulares) })} />
          <Cifra icono="correcto" etiqueta={t('admin.comunidad.titularesConWeel')} valor={c.actividad.titularesConWeel.porcentaje === undefined ? t('admin.comun.sinDato') : pct(c.actividad.titularesConWeel.porcentaje)}
            contexto={t('admin.comunidad.titularesConWeelContexto', { con: c.actividad.titularesConWeel.conWeel, de: c.actividad.titularesConWeel.examinados })} />
          <Cifra icono="panorama" etiqueta={t('admin.comunidad.weelsSobreTitulares')} valor={numero(c.actividad.weelsSobreTitulares)} contexto={t('admin.comunidad.ultimos30')} />
          <Cargable estado={puertas.estado} hijos={(ps) => {
            const p = ps.find((x) => x.id === 'motoresDeTitulares');
            return <Cifra icono="candado" etiqueta={t('admin.titulares.puerta')} valor={p?.abierta ? t('admin.config.abierta') : t('admin.config.cerrada')} contexto={p?.ruta ?? 'contentEngine/global'} tono={p?.abierta ? 'ok' : 'neutro'} />;
          }} />
        </Cifras>
      )} />
      <Seccion titulo={t('admin.titulares.fuentes')}>
        <Pendiente titulo={t('admin.titulares.fuentesPendiente')} requiere={[t('admin.titulares.requiere.motores'), t('admin.titulares.requiere.pais'), t('admin.titulares.requiere.apagar')]}>
          <p>{t('admin.titulares.fuentesTexto')}</p>
        </Pendiente>
      </Seccion>
      <Procedencia fuente="consolaAdmin.comunidad.resumen (posts.motor)" estado={comunidad.estado} />
    </>
  );
};

export const Configuracion = (props: { rol?: string; permisos: readonly string[] }) => {
  const { t } = useIdioma();
  return <Vista titulo={t('admin.config.titulo')} descripcion={t('admin.config.descripcion')}><CuerpoDeConfiguracion {...props} /></Vista>;
};

const CuerpoDeConfiguracion = ({ rol, permisos }: { rol?: string; permisos: readonly string[] }) => {
  const { t, fecha } = useIdioma();
  const { estado, recargar } = useAccion('consolaAdmin.config.puertas', permisos.includes('config.read') ? undefined : null, leerPuertas);
  return (
    <>
      <Seccion titulo={t('admin.config.puertas')} ayuda={t('admin.config.puertasAyuda')} pie={<Procedencia fuente="consolaAdmin.config.puertas" estado={estado} />}>
        {!permisos.includes('config.read') ? <p className="nota">{t('admin.config.sinPermiso')}</p> : (
          <Cargable estado={estado} recargar={recargar} hijos={(ps) => (
            <ul className="puertas">
              {ps.map((p) => (
                <li key={p.id} className="puerta">
                  <div className="puerta-cabeza">
                    <strong>{t(`admin.config.nombres.${p.id}`)}</strong>
                    <Etiqueta tono={p.abierta ? 'atencion' : 'neutro'}>{p.abierta ? t('admin.config.abierta') : t('admin.config.cerrada')}</Etiqueta>
                  </div>
                  <code className="puerta-ruta">{p.ruta}</code>
                  <p className="nota">{t(`admin.config.ayudas.${p.id}`)}</p>
                  <small className="nota">{!p.existe ? t('admin.config.noExiste') : p.actualizadoEn ? t('admin.config.actualizada', { fecha: fecha(p.actualizadoEn) }) : ''}</small>
                  {p.valores.length > 0 && (
                    <details><summary>{t('admin.config.valores')}</summary><dl className="valores">{p.valores.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl></details>
                  )}
                </li>
              ))}
            </ul>
          )} />
        )}
        <p className="nota">{t('admin.config.cambiar')}</p>
      </Seccion>
      <Seccion titulo={t('admin.config.tuAcceso')}>
        <dl className="datos">
          <div className="dato"><dt>{t('admin.config.rol')}</dt><dd>{rol ? t(`admin.config.roles.${rol}`) : t('admin.config.sinRol')}</dd></div>
          <div className="dato"><dt>{t('admin.config.permisos')}</dt><dd className="permisos">{permisos.map((p) => <code key={p}>{p}</code>)}</dd></div>
        </dl>
      </Seccion>
      <Seccion titulo={t('admin.config.sesiones')}>
        <p><Icono nombre="info" tamano={16} /> {t('admin.config.sesionesTexto')}</p>
      </Seccion>
    </>
  );
};

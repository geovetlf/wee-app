import type { ReactNode } from 'react';
import type { Gravedad } from '../api/acciones';
import { useT } from '../i18n/i18n';
import { Icono, type NombreDeIcono } from './Iconos';
import { MiniTendencia } from './Graficos';

/*
 * LAS PIEZAS DEL PANEL v2 (sistema visual: `docs/admin-console/CONSOLA-V2-DISENO.md`). Pensadas para que el dueño
 * entienda en diez segundos cómo va Weë: arriba lo que pide atención, luego las cifras clave, luego las tendencias.
 */

/** Una cifra clave: número grande, qué es, una línea de contexto y, si la hay, su tendencia. */
export const Cifra = ({ etiqueta, valor, contexto, tendencia, icono, enlace, tono = 'neutro', pie }: {
  etiqueta: string;
  valor: ReactNode;
  contexto?: ReactNode;
  tendencia?: number[];
  icono?: NombreDeIcono;
  enlace?: string;
  tono?: 'neutro' | 'atencion' | 'error' | 'ok';
  pie?: ReactNode;
}) => {
  const contenido = (
    <>
      <div className="cifra-cabeza">
        {icono ? <Icono nombre={icono} tamano={16} /> : null}
        <span className="cifra-etiqueta">{etiqueta}</span>
      </div>
      <div className="cifra-valor">{valor}</div>
      {contexto ? <div className="cifra-contexto">{contexto}</div> : null}
      {tendencia ? <MiniTendencia valores={tendencia} etiqueta={etiqueta} /> : null}
      {pie ? <div className="cifra-pie">{pie}</div> : null}
    </>
  );
  return enlace
    ? <a className={`cifra enlazada ${tono}`} href={enlace}>{contenido}</a>
    : <article className={`cifra ${tono}`}>{contenido}</article>;
};

export const Cifras = ({ children, columnas }: { children: ReactNode; columnas?: 3 | 4 }) => <div className={`cifras${columnas ? ` c${columnas}` : ''}`}>{children}</div>;

export interface Alerta { id: string; tono: 'error' | 'atencion' | 'info'; texto: string; enlace?: string; accion?: string }

/** Lo que pide atención AHORA, arriba de todo. Si no hay nada, lo dice en una línea tranquila. */
export const Alertas = ({ alertas, todoBien }: { alertas: Alerta[]; todoBien: string }) => {
  if (alertas.length === 0) {
    return <p className="alertas-ok"><Icono nombre="correcto" tamano={16} />{todoBien}</p>;
  }
  return (
    <ul className="alertas" aria-live="polite">
      {alertas.map((a) => (
        <li key={a.id} className={`alerta ${a.tono}`}>
          <Icono nombre={a.tono === 'info' ? 'info' : a.tono === 'error' ? 'error' : 'atencion'} tamano={16} />
          <span className="alerta-texto">{a.texto}</span>
          {a.enlace ? <a className="alerta-enlace" href={a.enlace}>{a.accion}<Icono nombre="flecha" tamano={14} /></a> : null}
        </li>
      ))}
    </ul>
  );
};

/** La gravedad de un caso: siempre con texto (nunca solo el color). */
export const ChipDeGravedad = ({ gravedad }: { gravedad: Gravedad }) => {
  const t = useT();
  return <span className={`chip-gravedad ${gravedad}`}><i aria-hidden="true" />{t(`admin.moderacion.gravedad.${gravedad}`)}</span>;
};

/** Las subsecciones de una sección (enlaces, no pestañas: cada una tiene su dirección y su historial). */
export const SubNavegacion = ({ etiqueta, rutas, activa }: { etiqueta: string; rutas: { ruta: string; texto: string }[]; activa: string }) => (
  <nav className="subnav" aria-label={etiqueta}>
    {rutas.map((r) => (
      <a key={r.ruta} href={`#/${r.ruta}`} className={r.ruta === activa ? 'activa' : undefined} aria-current={r.ruta === activa ? 'page' : undefined}>{r.texto}</a>
    ))}
  </nav>
);

/** Un bloque preparado pero sin conectar: dice qué falta y de quién depende, sin cifras inventadas. */
export const Pendiente = ({ titulo, children, requiere }: { titulo: string; children: ReactNode; requiere?: string[] }) => {
  const t = useT();
  return (
    <div className="pendiente">
      <div className="pendiente-cabeza"><Icono nombre="noIntegrada" tamano={16} /><strong>{titulo}</strong></div>
      <div className="pendiente-cuerpo">{children}</div>
      {requiere && requiere.length > 0 && (
        <div className="pendiente-requiere">
          <span>{t('admin.comun.requiere')}</span>
          <ul>{requiere.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      )}
    </div>
  );
};

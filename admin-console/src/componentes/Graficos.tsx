import { useId, useState, type ReactNode } from 'react';
import { useIdioma } from '../i18n/i18n';

/*
 * LOS GRÁFICOS DE LA CONSOLA. Sin biblioteca: barras en HTML/CSS (nítidas a cualquier ancho, sin texto deformado) y una
 * tabla escondida para lectores de pantalla en cada uno. Reglas (skill dataviz):
 *   · una sola escala por gráfico; base en cero; barras finas con el extremo redondeado anclado a la base;
 *   · color por ENTIDAD (cada cuenta de proveedor tiene su color fijo, `COLOR_DE_SERIE`), nunca por posición;
 *   · el texto siempre en tinta de texto, nunca del color de la serie; con 2+ series hay leyenda siempre;
 *   · al pasar el ratón (o enfocar con el teclado) una barra dice su valor.
 * La paleta categórica se validó con `validate_palette.js` (claro): pasa banda, croma y visión normal; la separación
 * CVD de un par queda en 7,9 y por eso va siempre con leyenda, etiqueta y tabla.
 */
export const COLOR_DE_SERIE: Readonly<Record<string, string>> = Object.freeze({
  byteplus: '#2563EB',
  google: '#D69E00',
  anthropic: '#0E9384',
  otros: '#A23B8C',
  /* Series genéricas (no proveedores): mismos tonos, en el mismo orden fijo. */
  s1: '#2563EB', s2: '#D69E00', s3: '#0E9384', s4: '#A23B8C',
  /* Una sola serie: el oro de Weë, un punto más oscuro para que la barra se lea sobre blanco. */
  unica: '#C78F00',
  secundaria: '#9CA3AF',
});

export type Formateador = (n: number) => string;

/** Tabla solo para lectores de pantalla: lo que el gráfico enseña, en filas. */
const TablaOculta = ({ titulo, columnas, filas }: { titulo: string; columnas: string[]; filas: (string | number)[][] }) => (
  /* El envoltorio lleva la clase: una <table> no respeta width:1px y empujaría el ancho de la página en un móvil. */
  <div className="solo-lectores"><table>
    <caption>{titulo}</caption>
    <thead><tr>{columnas.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
    <tbody>{filas.map((f, i) => <tr key={i}>{f.map((v, j) => (j === 0 ? <th key={j} scope="row">{v}</th> : <td key={j}>{v}</td>))}</tr>)}</tbody>
  </table></div>
);

export interface Serie { id: string; nombre: string; valores: number[] }

/**
 * Barras verticales en el tiempo. Con una serie, barras simples; con varias, apiladas (cada segmento con su hueco de 2 px).
 * `etiquetas` son las del eje X (días); solo se pintan la primera, la del medio y la última, para que no choquen.
 */
export const BarrasEnElTiempo = ({ titulo, etiquetas, series, formato, alto = 160, resaltarUltima = false }: {
  titulo: string;
  etiquetas: string[];
  series: Serie[];
  formato: Formateador;
  alto?: number;
  resaltarUltima?: boolean;
}) => {
  const { t } = useIdioma();
  const [activa, setActiva] = useState<number | null>(null);
  const id = useId();
  const totales = etiquetas.map((_, i) => series.reduce((s, x) => s + (x.valores[i] ?? 0), 0));
  const maximo = Math.max(0, ...totales);
  const vacio = maximo === 0;
  const marcas = new Set([0, Math.floor((etiquetas.length - 1) / 2), etiquetas.length - 1]);
  const varias = series.length > 1;
  const colorDe = (s: Serie) => (varias ? COLOR_DE_SERIE[s.id] ?? COLOR_DE_SERIE.otros : COLOR_DE_SERIE.unica);
  return (
    <figure className="grafico" aria-labelledby={id}>
      <figcaption id={id} className="solo-lectores">{titulo}</figcaption>
      {varias && <Leyenda series={series.map((s) => ({ id: s.id, nombre: s.nombre, color: colorDe(s) }))} />}
      <div className="barras-tiempo" style={{ height: alto }} aria-hidden="true">
        <span className="eje-max">{vacio ? '' : formato(maximo)}</span>
        {etiquetas.map((e, i) => {
          const total = totales[i];
          return (
            <div key={e} className={`barra-col${activa === i ? ' activa' : ''}${resaltarUltima && i === etiquetas.length - 1 ? ' ultima' : ''}`}
              onMouseEnter={() => setActiva(i)} onMouseLeave={() => setActiva(null)}>
              <div className="pila" style={{ height: vacio ? 0 : `${(total / maximo) * 100}%` }}>
                {series.map((s) => {
                  const v = s.valores[i] ?? 0;
                  return v > 0 ? <span key={s.id} className="segmento" style={{ flexGrow: v, background: colorDe(s) }} /> : null;
                })}
              </div>
              {activa === i && (
                <div className="globo" role="presentation">
                  <strong>{e}</strong>
                  {varias
                    ? series.map((s) => <span key={s.id}><i style={{ background: colorDe(s) }} />{`${s.nombre}: ${formato(s.valores[i] ?? 0)}`}</span>)
                    : <span>{formato(total)}</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="eje-x" aria-hidden="true">
        {etiquetas.map((e, i) => <span key={e}>{marcas.has(i) ? e : ''}</span>)}
      </div>
      {vacio && <p className="nota grafico-vacio">{t('admin.graficos.sinMovimiento')}</p>}
      <TablaOculta titulo={titulo} columnas={[t('admin.graficos.dia'), ...series.map((s) => s.nombre)]} filas={etiquetas.map((e, i) => [e, ...series.map((s) => formato(s.valores[i] ?? 0))])} />
    </figure>
  );
};

export const Leyenda = ({ series }: { series: { id: string; nombre: string; color: string }[] }) => (
  <ul className="leyenda">
    {series.map((s) => <li key={s.id}><i style={{ background: s.color }} aria-hidden="true" />{s.nombre}</li>)}
  </ul>
);

/** Barras horizontales para un reparto (países, idiomas, proveedores de pago). Valor y porcentaje escritos al lado. */
export const BarrasDeReparto = ({ titulo, items, formato, total, maximoDeFilas = 8, otros }: {
  titulo: string;
  items: { clave: string; etiqueta: ReactNode; texto: string; valor: number; color?: string }[];
  formato: Formateador;
  total?: number;
  maximoDeFilas?: number;
  /** Texto para la fila que junta el resto. */
  otros?: string;
}) => {
  const { t, pct } = useIdioma();
  const orden = [...items].sort((a, b) => b.valor - a.valor);
  const visibles = orden.slice(0, maximoDeFilas);
  const resto = orden.slice(maximoDeFilas).reduce((s, x) => s + x.valor, 0);
  const filas = resto > 0 && otros ? [...visibles, { clave: '__otros', etiqueta: otros, texto: otros, valor: resto }] : visibles;
  const suma = total ?? orden.reduce((s, x) => s + x.valor, 0);
  const maximo = Math.max(1, ...filas.map((f) => f.valor));
  return (
    <figure className="reparto" aria-label={titulo}>
      <ul>
        {filas.map((f) => (
          <li key={f.clave}>
            <span className="reparto-etiqueta">{f.etiqueta}</span>
            <span className="reparto-barra" aria-hidden="true"><i style={{ width: `${(f.valor / maximo) * 100}%`, background: ('color' in f && f.color) || COLOR_DE_SERIE.unica }} /></span>
            <span className="reparto-valor">{formato(f.valor)}{suma > 0 ? <small>{pct(f.valor / suma)}</small> : null}</span>
          </li>
        ))}
      </ul>
      {filas.length === 0 && <p className="nota">{t('admin.comun.vacio')}</p>}
    </figure>
  );
};

/** Una tendencia mínima para una tarjeta de cifra: la forma, sin ejes. */
export const MiniTendencia = ({ valores, etiqueta }: { valores: number[]; etiqueta: string }) => {
  const max = Math.max(0, ...valores);
  if (valores.length < 2 || max === 0) return null;
  const ancho = 100, alto = 28;
  const puntos = valores.map((v, i) => `${(i / (valores.length - 1)) * ancho},${alto - (v / max) * (alto - 2) - 1}`).join(' ');
  return (
    <svg className="mini-tendencia" viewBox={`0 0 ${ancho} ${alto}`} preserveAspectRatio="none" role="img" aria-label={etiqueta}>
      <polyline points={puntos} fill="none" stroke={COLOR_DE_SERIE.unica} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};

/** Lo gastado frente a lo proyectado: una barra con la parte ya gastada llena y la proyección como contorno. */
export const Proyeccion = ({ actual, proyectado, formato, etiquetaActual, etiquetaProyeccion }: {
  actual: number; proyectado: number; formato: Formateador; etiquetaActual: string; etiquetaProyeccion: string;
}) => {
  const tope = Math.max(actual, proyectado, 0.000001);
  return (
    <div className="proyeccion">
      <div className="proyeccion-barra" aria-hidden="true">
        <i className="proyectado" style={{ width: `${(proyectado / tope) * 100}%` }} />
        <i className="actual" style={{ width: `${(actual / tope) * 100}%` }} />
      </div>
      <dl className="proyeccion-leyenda">
        <div><dt><i className="actual" aria-hidden="true" />{etiquetaActual}</dt><dd>{formato(actual)}</dd></div>
        <div><dt><i className="proyectado" aria-hidden="true" />{etiquetaProyeccion}</dt><dd>{formato(proyectado)}</dd></div>
      </dl>
    </div>
  );
};

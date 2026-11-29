import { useState, type FormEvent } from 'react';
import { MOTIVOS_DE_REVELACION, type MotivoDeRevelacion } from '../api/acciones';
import { leerCuentaV2, leerPerfil, leerRevelacion } from '../api/consola';
import { Cargable } from '../componentes/Cargable';
import { Icono } from '../componentes/Iconos';
import { Aviso, Seccion } from '../componentes/Piezas';
import { Vista } from '../componentes/Vista';
import { useAccion } from '../hooks';
import { AvisoDeReautenticacion, useOperacionSensible } from '../componentes/Reautenticacion';
import { useIdioma } from '../i18n/i18n';
import { formatearNumeroDeCuenta, leerNumeroDeCuenta, tipoDeSecuencia } from '../numeroDeCuenta';

/*
 * BUSCAR UNA CUENTA. Por su NÚMERO (12 dígitos, `0084 3217 50·00`; o los 9 antiguos), por su uid, o por una cara
 * (@usuario o id de perfil). Reglas de privacidad (IDENTITY.md §10, PRIV-07A):
 *   · buscar una cuenta enseña la cuenta, su billetera, su Perfil Real (·01) y sus Páginas (·03+). NUNCA su Perfil Weë (·02);
 *   · buscar una cara enseña ESA cara, sin decir de qué cuenta es;
 *   · unir una cara Weë con su cuenta es la «revelación»: solo el dueño, con motivo, y queda en la auditoría.
 * Nada se consulta solo: cada lectura es una persona mirando a otra, y queda escrita.
 */
type Consulta = { tipo: 'cuenta'; uid?: string; numeroDeCuenta?: string } | { tipo: 'perfil'; perfilId?: string; usuario?: string };

const interpretar = (texto: string): Consulta | null => {
  const limpio = texto.trim();
  if (!limpio) return null;
  if (limpio.startsWith('@')) return { tipo: 'perfil', usuario: limpio };
  if (leerNumeroDeCuenta(limpio)) return { tipo: 'cuenta', numeroDeCuenta: limpio };
  if (/^(perfil|profile):/i.test(limpio)) return { tipo: 'perfil', perfilId: limpio.replace(/^[a-z]+:/i, '') };
  return { tipo: 'cuenta', uid: limpio };
};

export const Cuentas = ({ permisos }: { permisos: readonly string[] }) => {
  const { t } = useIdioma();
  const [texto, setTexto] = useState('');
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [error, setError] = useState(false);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const c = interpretar(texto);
    setError(!c);
    if (c) setConsulta(c);
  };
  return (
    <Vista titulo={t('admin.cuentas.titulo')} descripcion={t('admin.cuentas.descripcionV2')} refrescable={false}>
      <form className="buscador-cuenta" onSubmit={enviar} role="search">
        <label htmlFor="buscar-cuenta">{t('admin.cuentas.buscarEtiqueta')}</label>
        <div className="buscador-fila">
          <input id="buscar-cuenta" className="campo" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={t('admin.cuentas.placeholder')} autoComplete="off" spellCheck={false} aria-invalid={error || undefined} aria-describedby="buscar-ayuda" />
          <button type="submit" className="boton primario"><Icono nombre="buscar" tamano={16} />{t('admin.cuentas.buscar')}</button>
        </div>
        <p id="buscar-ayuda" className="nota">{error ? t('admin.cuentas.formatoInvalido') : t('admin.cuentas.buscarAyuda')}</p>
      </form>
      {consulta?.tipo === 'cuenta' && <FichaDeCuenta key={JSON.stringify(consulta)} consulta={consulta} />}
      {consulta?.tipo === 'perfil' && <FichaDePerfil key={JSON.stringify(consulta)} consulta={consulta} puedeRevelar={permisos.includes('moderation.identity.read')} />}
      <Aviso titulo={t('admin.cuentas.privacidadTitulo')}>{t('admin.cuentas.privacidad')}</Aviso>
    </Vista>
  );
};

const nombreDeEntidad = (t: (k: string) => string, secuencia: number) => t(`admin.cuentas.entidad.${tipoDeSecuencia(secuencia)}`);

const FichaDeCuenta = ({ consulta }: { consulta: Extract<Consulta, { tipo: 'cuenta' }> }) => {
  const { t, numero, fecha } = useIdioma();
  const { estado, recargar } = useAccion('accountsAdmin.buscar', { uid: consulta.uid, numeroDeCuenta: consulta.numeroDeCuenta }, leerCuentaV2, undefined, { manual: true });
  return (
    <Cargable estado={estado} recargar={recargar} hijos={(c) => {
      if (!c.encontrada) return <p className="estado vacio">{t('admin.cuentas.noEncontrada')}</p>;
      const num = c.numeroDeCuenta;
      return (
        <Seccion titulo={num ? formatearNumeroDeCuenta(num, c.formatoNumero === '9' ? undefined : 0) : t('admin.cuentas.sinNumero')} ayuda={t('admin.cuentas.fichaAyuda')}>
          {c.formatoNumero === '9' && <p className="nota">{t('admin.cuentas.formatoAntiguo')}</p>}
          <ul className="entidades">
            <li className="entidad cuenta">
              <span className="entidad-num">{num ? formatearNumeroDeCuenta(num, c.formatoNumero === '9' ? undefined : 0) : '—'}</span>
              <span className="entidad-tipo">{t('admin.cuentas.entidad.cuenta')}</span>
              <span className="entidad-dato">{c.billetera?.saldo !== undefined ? t('admin.cuentas.saldo', { n: numero(c.billetera.saldo) }) : t('admin.cuentas.saldoSinDato')}</span>
            </li>
            {c.entidades.filter((e) => e.secuencia !== 2).map((e) => (
              <li key={`${e.secuencia}-${e.id}`} className={`entidad ${tipoDeSecuencia(e.secuencia)}`}>
                <span className="entidad-num">{num && c.formatoNumero !== '9' ? formatearNumeroDeCuenta(num, e.secuencia) : `· ${e.secuencia}`}</span>
                <span className="entidad-tipo">{nombreDeEntidad(t, e.secuencia)}{e.nombre ? ` · ${e.nombre}` : ''}</span>
                <span className="entidad-dato">{e.creado ? t('admin.cuentas.creado', { fecha: fecha(e.creado) }) : ''}</span>
              </li>
            ))}
            {c.vinculoProtegido && (
              <li className="entidad protegida">
                <span className="entidad-num"><Icono nombre="candado" tamano={14} /></span>
                <span className="entidad-tipo">{t('admin.cuentas.vinculoProtegido')}</span>
                <span className="entidad-dato">{t('admin.cuentas.vinculoProtegidoAyuda')}</span>
              </li>
            )}
          </ul>
          <dl className="datos">
            <div className="dato"><dt>{t('admin.cuentas.estado')}</dt><dd>{c.estado && ['ACTIVE', 'SUSPENDED', 'CLOSED'].includes(c.estado) ? t(`admin.cuentas.estados.${c.estado}`) : c.estado ?? '—'}</dd></div>
            <div className="dato"><dt>{t('admin.cuentas.creada')}</dt><dd>{fecha(c.creada)}</dd></div>
            {c.acceso && <>
              <div className="dato"><dt>{t('admin.cuentas.acceso')}</dt><dd>{c.acceso.deshabilitado ? t('admin.cuentas.deshabilitada') : t('admin.cuentas.habilitada')}</dd></div>
              <div className="dato"><dt>{t('admin.cuentas.ultimoAcceso')}</dt><dd>{c.acceso.ultimoAcceso ?? '—'}</dd></div>
              <div className="dato"><dt>{t('admin.cuentas.metodos')}</dt><dd>{c.acceso.proveedores.join(', ') || '—'}</dd></div>
            </>}
          </dl>
        </Seccion>
      );
    }} />
  );
};

const FichaDePerfil = ({ consulta, puedeRevelar }: { consulta: Extract<Consulta, { tipo: 'perfil' }>; puedeRevelar: boolean }) => {
  const { t, fecha, pais } = useIdioma();
  const { estado, recargar } = useAccion('accountsAdmin.perfil', { perfilId: consulta.perfilId, usuario: consulta.usuario }, leerPerfil, undefined, { manual: true });
  return (
    <Cargable estado={estado} recargar={recargar} hijos={(r) => {
      if (!r.encontrado) return <p className="estado vacio">{t('admin.cuentas.perfilNoEncontrado')}</p>;
      const p = r.perfil;
      return (
        <Seccion titulo={p.nombre ?? p.usuario ?? t('admin.cuentas.perfil')} ayuda={t('admin.cuentas.perfilAyuda')}>
          <dl className="datos">
            <div className="dato"><dt>{t('admin.cuentas.cara')}</dt><dd>{p.tipo === 'wee' ? t('admin.cuentas.entidad.wee') : t('admin.cuentas.entidad.real')}</dd></div>
            <div className="dato"><dt>{t('admin.cuentas.usuario')}</dt><dd>{p.usuario ? `@${p.usuario}` : '—'}</dd></div>
            <div className="dato"><dt>{t('admin.cuentas.pais')}</dt><dd>{p.pais ? pais(p.pais) : '—'}</dd></div>
            <div className="dato"><dt>{t('admin.cuentas.fechaCreacion')}</dt><dd>{fecha(p.creado)}</dd></div>
          </dl>
          {p.tipo === 'wee' && (puedeRevelar && p.id
            ? <Revelar perfilId={p.id} />
            : <p className="nota"><Icono nombre="candado" tamano={14} /> {t(p.id ? 'admin.cuentas.soloDueno' : 'admin.cuentas.revelarDesdeCaso')}</p>)}
        </Seccion>
      );
    }} />
  );
};

/** La revelación del dueño: motivo de una lista cerrada + explicación. Queda en `adminAudit` antes de enseñar nada. */
export const Revelar = ({ perfilId, casoId }: { perfilId?: string; casoId?: string }) => {
  const { t } = useIdioma();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState<MotivoDeRevelacion | ''>('');
  const [detalle, setDetalle] = useState('');
  const op = useOperacionSensible('consolaAdmin.cuentas.revelarVinculo', leerRevelacion);
  const valido = motivo !== '' && detalle.trim().length >= 10 && detalle.trim().length <= 300;
  if (op.estado.fase === 'ok') {
    const r = op.estado.datos;
    return (
      <div className="revelado" role="status">
        <strong><Icono nombre="candado" tamano={14} /> {t('admin.cuentas.revelado')}</strong>
        <ul className="entidades">
          {r.entidades.map((e) => (
            <li key={`${e.secuencia}-${e.id}`} className={`entidad ${tipoDeSecuencia(e.secuencia)}`}>
              <span className="entidad-num">{r.numeroDeCuenta ? formatearNumeroDeCuenta(r.numeroDeCuenta, e.secuencia) : `· ${e.secuencia}`}</span>
              <span className="entidad-tipo">{t(`admin.cuentas.entidad.${tipoDeSecuencia(e.secuencia)}`)}{e.nombre ? ` · ${e.nombre}` : ''}</span>
            </li>
          ))}
        </ul>
        {r.anomalia && <p className="nota">{t('admin.cuentas.anomalia')}</p>}
        <p className="nota">{t('admin.cuentas.reveladoAuditado', { id: r.correlationId ?? '—' })}</p>
      </div>
    );
  }
  if (!abierto) return <button type="button" className="boton" onClick={() => setAbierto(true)}><Icono nombre="candado" tamano={16} />{t('admin.cuentas.revelar')}</button>;
  return (
    <form className="revelar" onSubmit={(e) => { e.preventDefault(); if (valido) void op.ejecutar({ perfilId, casoId, motivo: motivo as MotivoDeRevelacion, detalle }); }}>
      <p className="nota">{t('admin.cuentas.revelarExplicacion')}</p>
      <label className="filtro">
        <span>{t('admin.cuentas.motivo')}</span>
        <select className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoDeRevelacion)} required>
          <option value="">{t('admin.cuentas.eligeMotivo')}</option>
          {MOTIVOS_DE_REVELACION.map((m) => <option key={m} value={m}>{t(`admin.cuentas.motivos.${m}`)}</option>)}
        </select>
      </label>
      <label className="filtro ancho">
        <span>{t('admin.cuentas.detalle')}</span>
        <textarea className="campo" rows={3} maxLength={300} value={detalle} onChange={(e) => setDetalle(e.target.value)} required />
        <small className="nota">{t('admin.cuentas.detalleAyuda', { n: detalle.trim().length })}</small>
      </label>
      <AvisoDeReautenticacion motivo={op.motivo} reautenticar={op.reautenticar} pidiendo={op.pidiendo} puede={op.puedeReautenticar} conGoogle={op.conGoogle} />
      {op.estado.fase === 'error' && op.motivo !== 'reautenticar' && op.motivo !== 'segundo-factor' && <p className="estado error" role="alert">{op.motivo === 'limite-de-revelaciones' || op.estado.error.codigo?.endsWith('resource-exhausted') ? t('admin.cuentas.limiteRevelaciones') : t(`admin.errores.${op.estado.error.tipo}`)}</p>}
      <div className="acciones-formulario">
        <button type="button" className="boton" onClick={() => setAbierto(false)}>{t('admin.comun.cancelar')}</button>
        <button type="submit" className="boton primario" disabled={!valido || op.estado.fase === 'enviando'}>{op.estado.fase === 'enviando' ? t('admin.comun.enviando') : t('admin.cuentas.confirmarRevelar')}</button>
      </div>
    </form>
  );
};

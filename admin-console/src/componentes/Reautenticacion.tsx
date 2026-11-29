import { useCallback, useContext, useRef, useState, type FormEvent } from 'react';
import type { NombreDeAccion, ParametrosPorAccion } from '../api/acciones';
import { useOperacion, type EstadoDeOperacion } from '../hooks';
import { useT } from '../i18n/i18n';
import { ContextoDeSesion } from '../servicios';
import { Icono } from './Iconos';

/*
 * ACCIONES SENSIBLES (revelar, retirar, suspender). El servidor exige una autenticación RECIENTE (≤ 10 min) y, en un
 * proyecto real, el segundo factor. Si responde `details.motivo = 'reautenticar'`, la consola pide la contraseña, renueva
 * el token y repite la acción UNA vez con los mismos parámetros. Si pide `segundo-factor`, lo dice: hasta que Identity
 * Platform esté activo no hay segundo factor que ofrecer, y la acción no se hace. Nada de esto sustituye al servidor.
 */
export function useOperacionSensible<A extends NombreDeAccion, T>(accion: A, leer: (crudo: unknown) => T) {
  const op = useOperacion(accion, leer);
  const sesion = useContext(ContextoDeSesion);
  const ultimos = useRef<ParametrosPorAccion[A] | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  const ejecutar = useCallback(async (parametros: ParametrosPorAccion[A]) => {
    ultimos.current = parametros;
    const r = await op.ejecutar(parametros);
    return r;
  }, [op]);
  const motivo = op.estado.fase === 'error' ? op.estado.error.motivo : undefined;
  /* Con Google, la reautenticación es la ventana de Google (la consola no pide contraseñas); con contraseña, solo en la demo. */
  const conGoogle = sesion?.proveedor?.() === 'google' && !!sesion?.reautenticarConGoogle;
  const reautenticar = useCallback(async (clave: string): Promise<boolean> => {
    if (!ultimos.current || !sesion) return false;
    if (!conGoogle && !sesion.reautenticar) return false;
    setPidiendo(true);
    try {
      if (conGoogle && sesion.reautenticarConGoogle) await sesion.reautenticarConGoogle();
      else if (sesion.reautenticar) await sesion.reautenticar(clave);
    } catch {
      setPidiendo(false);
      return false;
    }
    setPidiendo(false);
    await op.ejecutar(ultimos.current);
    return true;
  }, [sesion, op, conGoogle]);
  return { estado: op.estado as EstadoDeOperacion<T>, ejecutar, reiniciar: op.reiniciar, motivo, reautenticar, pidiendo, puedeReautenticar: conGoogle || !!sesion?.reautenticar, conGoogle };
}

/** El aviso que aparece cuando el servidor pide volver a autenticarse (o un segundo factor que aún no existe). */
export const AvisoDeReautenticacion = ({ motivo, reautenticar, pidiendo, puede, conGoogle = false }: {
  motivo?: string;
  reautenticar: (clave: string) => Promise<boolean>;
  pidiendo: boolean;
  puede: boolean;
  conGoogle?: boolean;
}) => {
  const t = useT();
  const [clave, setClave] = useState('');
  const [fallo, setFallo] = useState(false);
  if (motivo === 'segundo-factor') return <p className="estado error" role="alert"><Icono nombre="candado" tamano={14} /> {t('admin.sensible.segundoFactor')}</p>;
  if (motivo !== 'reautenticar') return null;
  if (!puede) return <p className="estado error" role="alert">{t('admin.sensible.sinReautenticacion')}</p>;
  if (conGoogle) {
    return (
      <div className="reautenticar" role="alert">
        <p><Icono nombre="candado" tamano={14} /> {t('admin.sensible.reautenticarGoogle')}</p>
        {fallo && <p className="estado error">{t('admin.sensible.googleFallo')}</p>}
        <div className="acciones-formulario">
          <button type="button" className="boton primario" disabled={pidiendo} onClick={() => void reautenticar('').then((ok) => setFallo(!ok))}>{pidiendo ? t('admin.comun.enviando') : t('admin.sensible.confirmarGoogle')}</button>
        </div>
      </div>
    );
  }
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!clave) return;
    const ok = await reautenticar(clave);
    setFallo(!ok);
    setClave('');
  };
  return (
    <form className="reautenticar" onSubmit={(e) => void enviar(e)} role="alert">
      <p><Icono nombre="candado" tamano={14} /> {t('admin.sensible.reautenticar')}</p>
      <label className="filtro ancho">
        <span>{t('admin.login.clave')}</span>
        <input className="campo" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} />
      </label>
      {fallo && <p className="estado error">{t('admin.sensible.claveIncorrecta')}</p>}
      <div className="acciones-formulario">
        <button type="submit" className="boton primario" disabled={!clave || pidiendo}>{pidiendo ? t('admin.comun.enviando') : t('admin.sensible.confirmar')}</button>
      </div>
    </form>
  );
};

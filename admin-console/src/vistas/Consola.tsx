import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ClienteDeAdmin } from '../api/cliente';
import { clasificarError } from '../api/errores';
import type { ServicioDeSesion, UsuarioDeSesion } from '../auth/sesion';
import { Cargable } from '../componentes/Cargable';
import { Icono, type NombreDeIcono } from '../componentes/Iconos';
import { Marca, SelectorDeIdioma } from '../componentes/Marco';
import { useAccion } from '../hooks';
import { useIdioma, useT } from '../i18n/i18n';
import { ContextoDeCliente, ContextoDeSesion } from '../servicios';
import { AccesoDenegado } from './AccesoDenegado';
import { Credits } from './Credits';
import { leerIdentidad } from '../api/operaciones';
import { Auditoria } from './Auditoria';
import { Comunidad } from './Comunidad';
import { Cuentas } from './Cuentas';
import { Dinero, GastoIa } from './Dinero';
import { Moderacion } from './Moderacion';
import { Operaciones } from './Operaciones';
import { Panorama } from './Panorama';
import { Resumen } from './Resumen';
import { Configuracion, Titulares } from './Sistema';
import { SubNavegacion } from '../componentes/Panel';

/*
 * LA NAVEGACIÓN v2 (docs/admin-console/CONSOLA-V2-DISENO.md): siete secciones, en el orden en que el dueño mira Weë.
 *   Panorama · Moderación · Cuentas y comunidad · Dinero e IA · Titulares · Configuración · Auditoría
 * Algunas secciones tienen subsecciones (enlaces con su propia dirección): Dinero e IA = Resumen · Gasto de IA · Credits
 * por cuenta · Motor · Operaciones. Las direcciones antiguas (`#/resumen`, `#/credits`, `#/operaciones`, `#/cuentas`)
 * siguen funcionando: ahora son subsecciones. `#/dominios` (el catálogo A–P) se retiró y cae en la portada.
 */
type Ruta = 'panorama' | 'moderacion' | 'comunidad' | 'cuentas' | 'dinero' | 'gasto' | 'credits' | 'resumen' | 'operaciones' | 'titulares' | 'configuracion' | 'auditoria';
const RUTAS: Ruta[] = ['panorama', 'moderacion', 'comunidad', 'cuentas', 'dinero', 'gasto', 'credits', 'resumen', 'operaciones', 'titulares', 'configuracion', 'auditoria'];
export type RutaDeConsola = Ruta;
type ClaveDeSeccion = 'panorama' | 'moderacion' | 'comunidad' | 'dinero' | 'titulares' | 'configuracion' | 'auditoria';
const SECCIONES: readonly { clave: ClaveDeSeccion; icono: NombreDeIcono; rutas: readonly Ruta[] }[] = [
  { clave: 'panorama', icono: 'panorama', rutas: ['panorama'] },
  { clave: 'moderacion', icono: 'moderacion', rutas: ['moderacion'] },
  { clave: 'comunidad', icono: 'cuentas', rutas: ['comunidad', 'cuentas'] },
  { clave: 'dinero', icono: 'credits', rutas: ['dinero', 'gasto', 'credits', 'resumen', 'operaciones'] },
  { clave: 'titulares', icono: 'titulares', rutas: ['titulares'] },
  { clave: 'configuracion', icono: 'ajustes', rutas: ['configuracion'] },
  { clave: 'auditoria', icono: 'auditoria', rutas: ['auditoria'] },
];
const seccionDe = (r: Ruta) => SECCIONES.find((s) => s.rutas.includes(r)) ?? SECCIONES[0];
/**
 * Lo que hace falta para VER cada sección, tal como lo informa el servidor (`opsAdmin.quienSoy`). Ocultarla es
 * comodidad, no seguridad: el servidor comprueba el permiso en cada llamada. Pero tiene que ser exacto: una sesión que
 * pide lo que no puede ve «acceso denegado» en toda la consola, y con razón.
 *
 * Administración SIN rol conserva solo el Motor y Credits, porque el servidor le conserva esas operaciones antiguas
 * (functions/src/admin/permisos.ts); todo lo nuevo exige un rol.
 */
const PERMISO_DE_RUTA: Partial<Record<Ruta, readonly string[]>> = {
  moderacion: ['moderation.read'],
  comunidad: ['community.read'],
  cuentas: ['accounts.read'],
  dinero: ['finance.read'],
  gasto: ['finance.read'],
  credits: ['finance.read'],
  resumen: ['ai.read'],
  operaciones: ['ops.read', 'ai.read', 'finance.read'],
  titulares: ['community.read'],
  auditoria: ['audit.read'],
};
const RUTAS_ANTIGUAS: readonly Ruta[] = ['resumen', 'credits'];
const SOLO_CON_ROL: readonly Ruta[] = ['panorama', 'configuracion'];

interface Identidad { rol?: string; permisos: readonly string[] }

const puedeVer = (ruta: Ruta, { rol, permisos }: Identidad): boolean => {
  if (!rol) return RUTAS_ANTIGUAS.includes(ruta);
  if (SOLO_CON_ROL.includes(ruta)) return true;
  const hacen = PERMISO_DE_RUTA[ruta];
  return !hacen || hacen.some((p) => permisos.includes(p));
};

/** Para los bloques de las secciones antiguas: con rol, su permiso; sin rol, lo de siempre. */
export type PuedeLeer = (permiso: string) => boolean;
const lectorDe = ({ rol, permisos }: Identidad): PuedeLeer => (permiso) => !rol || permisos.includes(permiso);

/** `#/moderacion/POST.abc` abre un caso; el resto, una sección. Lo que no se reconoce cae en la portada. */
const rutaDelHash = (): { ruta: Ruta; detalle?: string } => {
  const [h, detalle] = (typeof window === 'undefined' ? '' : window.location.hash).replace(/^#\/?/, '').split('/');
  return (RUTAS as string[]).includes(h) ? { ruta: h as Ruta, detalle } : { ruta: 'panorama' };
};

/**
 * La consola con sesión iniciada. Vigila TODAS las respuestas del servidor: si cualquiera dice «sin permiso» o
 * «sin sesión», la consola entera se sustituye por la pantalla de acceso denegado (las vistas se desmontan y con
 * ellas sus datos). La decisión de verdad la toma el servidor; esto solo la hace visible.
 */
export const Consola = ({ usuario, cliente, sesion, alSinAcceso }: { usuario: UsuarioDeSesion; cliente: ClienteDeAdmin; sesion: ServicioDeSesion; alSinAcceso?: () => void }) => {
  const [{ ruta, detalle }, setRuta] = useState(rutaDelHash);
  const [rechazo, setRechazo] = useState<'denegado' | 'sin-sesion' | null>(null);

  useEffect(() => {
    const alCambiar = () => setRuta(rutaDelHash());
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, []);

  const vigilado = useMemo<ClienteDeAdmin>(() => ({
    llamar: async (accion, parametros) => {
      try {
        return await cliente.llamar(accion, parametros);
      } catch (error) {
        const clasificado = clasificarError(error);
        const tipo = clasificado.tipo;
        /* «Esta cuenta no tiene acceso»: fuera y con la sesión cerrada; una cuenta ajena no se queda dentro de la consola. */
        if (clasificado.motivo === 'sin-acceso' && alSinAcceso) { alSinAcceso(); throw error; }
        if (tipo === 'denegado' || tipo === 'sin-sesion') setRechazo(tipo);
        throw error;
      }
    },
  }), [cliente, alSinAcceso]);

  if (rechazo) return <AccesoDenegado motivo={rechazo} alSalir={() => void sesion.salir()} />;

  return (
    <ContextoDeCliente.Provider value={vigilado}><ContextoDeSesion.Provider value={sesion}>
      <ComprobacionDePermiso sesion={sesion} hijos={(identidad) => <Interior usuario={usuario} sesion={sesion} ruta={ruta} detalle={detalle} identidad={identidad} />} />
    </ContextoDeSesion.Provider></ContextoDeCliente.Provider>
  );
};

/**
 * ANTES de pintar el menú o cualquier vista, una lectura al servidor confirma que esta sesión es de administración y
 * qué puede (`opsAdmin.quienSoy`, la única que responde a toda administración, tenga el rol que tenga, y que mira Auth
 * en ese momento). Mientras tanto solo se ve «Comprobando permisos…»; si el servidor dice «sin permiso» o «sin sesión»,
 * el cliente vigilado ya cambia la consola entera por la pantalla de acceso denegado. Si falla por otra cosa, no se
 * entra: se dice y se deja reintentar. Esto NO sustituye a la comprobación del servidor en cada llamada.
 */
const ComprobacionDePermiso = ({ hijos, sesion }: { hijos: (identidad: Identidad) => ReactNode; sesion: ServicioDeSesion }) => {
  const t = useT();
  const { estado, recargar } = useAccion('opsAdmin.quienSoy', undefined, leerIdentidad);
  if (estado.fase === 'ok') return <>{hijos(estado.datos)}</>;
  return (
    <main className="pantalla-central">
      <div className="tarjeta-central">
        <div className="barra-minima"><Marca /><SelectorDeIdioma /></div>
        {estado.fase === 'cargando' || estado.fase === 'inactivo'
          ? <p className="estado" role="status">{t('admin.sesion.comprobando')}</p>
          : (
            <>
              <Cargable estado={estado} recargar={recargar} hijos={() => null} />
              {/* Si el servidor no responde, nadie se queda dentro de una sesión de la que no puede salir. */}
              <button type="button" className="boton" onClick={() => void sesion.salir()}>{t('admin.sesion.salir')}</button>
            </>
          )}
      </div>
    </main>
  );
};

/** La media query de `estilos.css` a partir de la cual el menú deja de ser un cajón. */
const ESCRITORIO = '(min-width: 56.3125rem)';

const Interior = ({ usuario, sesion, ruta: rutaPedida, detalle, identidad }: { usuario: UsuarioDeSesion; sesion: ServicioDeSesion; ruta: Ruta; detalle?: string; identidad: Identidad }) => {
  const { t } = useIdioma();
  const { rol, permisos } = identidad;
  const puedeLeer = lectorDe(identidad);
  const inicio: Ruta = RUTAS.find((r) => puedeVer(r, identidad)) ?? 'panorama';
  const ruta: Ruta = puedeVer(rutaPedida, identidad) ? rutaPedida : inicio;
  const seccion = seccionDe(ruta);
  const subrutas = seccion.rutas.filter((r) => puedeVer(r, identidad));
  const [cajonAbierto, setCajonAbierto] = useState(false);
  const [contraido, setContraido] = useState(false);
  const botonDeMenu = useRef<HTMLButtonElement>(null);
  const cerrarCajon = useRef<HTMLButtonElement>(null);
  const principal = useRef<HTMLElement>(null);
  const correo = usuario.email ?? t('admin.sesion.sinCorreo');

  const devolverFoco = useRef(false);
  const cerrar = () => {
    devolverFoco.current = true;
    setCajonAbierto(false);
  };

  /* El cajón es modal: Escape lo cierra y el foco entra y sale con él. Si la ventana crece, deja de ser cajón. */
  useEffect(() => {
    if (!cajonAbierto) {
      if (devolverFoco.current) { devolverFoco.current = false; botonDeMenu.current?.focus(); }
      return;
    }
    cerrarCajon.current?.focus();
    const alPulsar = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar(); };
    const medio = window.matchMedia?.(ESCRITORIO);
    const alCrecer = () => { if (medio?.matches) setCajonAbierto(false); };
    window.addEventListener('keydown', alPulsar);
    medio?.addEventListener('change', alCrecer);
    return () => {
      window.removeEventListener('keydown', alPulsar);
      medio?.removeEventListener('change', alCrecer);
    };
  }, [cajonAbierto]);

  useEffect(() => { document.title = `${t(`admin.nav.${ruta}`)} · Weë ${t('admin.app.titulo')}`; }, [ruta, t]);
  /* Al cambiar de sección el foco va al contenido: si no, se queda en un enlace y quien usa lector de pantalla no se entera. */
  const primeraVista = useRef(true);
  useEffect(() => {
    window.scrollTo?.(0, 0);
    if (primeraVista.current) { primeraVista.current = false; return; }
    principal.current?.focus({ preventScroll: true });
  }, [ruta, detalle]);

  return (
    <div className={`consola${contraido ? ' contraida' : ''}${cajonAbierto ? ' cajon-abierto' : ''}`}>
      <a className="saltar" href="#contenido" onClick={(e) => { e.preventDefault(); principal.current?.focus(); }}>{t('admin.nav.saltar')}</a>
      <div className="barra-movil" inert={cajonAbierto}>
        <button ref={botonDeMenu} type="button" className="boton-icono" aria-label={t('admin.nav.abrirMenu')} aria-expanded={cajonAbierto} aria-controls="lateral" onClick={() => setCajonAbierto(true)}>
          <Icono nombre="menu" />
        </button>
        <Marca />
      </div>
      <div className="velo" onClick={cerrar} aria-hidden="true" />
      <aside id="lateral" className="lateral">
        <div className="lateral-marca">
          <Marca />
          <button ref={cerrarCajon} type="button" className="boton-icono solo-cajon" aria-label={t('admin.nav.cerrarMenu')} onClick={cerrar}>
            <Icono nombre="cerrar" />
          </button>
        </div>
        <nav aria-label={t('admin.nav.menu')}>
          {SECCIONES.map((sec) => {
            const rutas = sec.rutas.filter((r) => puedeVer(r, identidad));
            if (rutas.length === 0) return null;
            const activa = sec.clave === seccion.clave;
            return (
              <a key={sec.clave} href={`#/${rutas[0]}`} title={contraido ? t(`admin.nav.secciones.${sec.clave}`) : undefined} className={`enlace${activa ? ' activo' : ''}`} aria-current={activa ? 'page' : undefined} onClick={() => setCajonAbierto(false)}>
                <Icono nombre={sec.icono} />
                <span className="enlace-texto">{t(`admin.nav.secciones.${sec.clave}`)}</span>
              </a>
            );
          })}
        </nav>
        <div className="lateral-pie">
          <button type="button" className="enlace contraer" title={contraido ? t('admin.nav.expandir') : undefined} onClick={() => setContraido((c) => !c)}>
            <Icono nombre={contraido ? 'expandir' : 'contraer'} />
            <span className="enlace-texto">{t(contraido ? 'admin.nav.expandir' : 'admin.nav.contraer')}</span>
          </button>
          <div className="usuario">
            <span className="avatar" aria-hidden="true">{correo.charAt(0).toUpperCase()}</span>
            <div className="usuario-datos">
              <small className="usuario-correo" title={correo}>{t('admin.sesion.conectadoComo', { email: correo })}</small>
              {rol && <small>{t('admin.sesion.rol', { rol })}</small>}
            </div>
          </div>
          <span className="insignia"><Icono nombre="candado" tamano={13} /><span className="enlace-texto">{t('admin.app.auditado')}</span></span>
          <div className="lateral-ajustes">
            <SelectorDeIdioma />
            <button type="button" className="boton" title={contraido ? t('admin.sesion.salir') : undefined} onClick={() => void sesion.salir()}>
              <Icono nombre="salir" tamano={16} />
              <span className="enlace-texto">{t('admin.sesion.salir')}</span>
            </button>
          </div>
        </div>
      </aside>
      <main ref={principal} id="contenido" className="contenido" tabIndex={-1} inert={cajonAbierto}>
        {subrutas.length > 1 && <SubNavegacion etiqueta={t(`admin.nav.secciones.${seccion.clave}`)} activa={ruta} rutas={subrutas.map((r) => ({ ruta: r, texto: t(`admin.nav.${r}`) }))} />}
        {ruta === 'panorama' && <Panorama permisos={permisos} rutaSinPermiso={rutaPedida !== ruta} />}
        {ruta === 'moderacion' && <Moderacion casoId={detalle} permisos={permisos} />}
        {ruta === 'comunidad' && <Comunidad permisos={permisos} />}
        {ruta === 'cuentas' && <Cuentas permisos={permisos} />}
        {ruta === 'dinero' && <Dinero />}
        {ruta === 'gasto' && <GastoIa />}
        {ruta === 'credits' && <Credits puedeLeer={puedeLeer} />}
        {ruta === 'resumen' && <Resumen puedeLeer={puedeLeer} />}
        {ruta === 'operaciones' && <Operaciones permisos={permisos} />}
        {ruta === 'titulares' && <Titulares permisos={permisos} />}
        {ruta === 'configuracion' && <Configuracion rol={rol} permisos={permisos} />}
        {ruta === 'auditoria' && <Auditoria />}
      </main>
    </div>
  );
};

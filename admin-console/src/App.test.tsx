import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { NOMBRES_DE_ACCION } from './api/acciones';
import { crearCliente } from './api/cliente';
import type { ServicioDeSesion, UsuarioDeSesion } from './auth/sesion';

const ADMIN: UsuarioDeSesion = { uid: 'admin1', email: 'admin@demo.local' };

const falla = (code: string) => Object.assign(new Error('detalle interno /users/abc SECRETO'), { code });

const ESTADO_MOTOR = {
  source: 'defaults',
  settings: { pricingMode: 'simulated', creditsPerUsd: 100, margin: 0.5, defaultPolicy: 'balanced', allowMockFallback: true },
  providers: [{ id: 'provx', name: 'ProveedorX', modalities: ['text'], configured: true, enabled: true, priority: 5, health: { failures: 0 }, models: [{ id: 'modelo-1', cost: '$1' }] }],
  routing: [{ capability: 'text.generate', policy: 'balanced', chain: [{ provider: 'provx', model: 'modelo-1' }] }],
};

type Respuesta = unknown | ((datos: Record<string, unknown>) => unknown);

const montar = (opciones: { usuario?: UsuarioDeSesion | null; respuestas?: Record<string, Respuesta>; entrar?: ServicioDeSesion['entrar'] } = {}) => {
  const llamadas: { callable: string; datos: Record<string, unknown> }[] = [];
  const respuestas = opciones.respuestas ?? {};
  const invocar = vi.fn(async (callable: string, datos: Record<string, unknown>) => {
    llamadas.push({ callable, datos });
    const r = respuestas[`${callable}.${datos.action}`];
    const valor = typeof r === 'function' ? (r as (d: Record<string, unknown>) => unknown)(datos) : r;
    if (valor instanceof Error) throw valor;
    return valor ?? {};
  });
  let aviso: ((u: UsuarioDeSesion | null) => void) | undefined;
  const sesion: ServicioDeSesion = {
    observar: (cb) => { aviso = cb; cb(opciones.usuario === undefined ? ADMIN : opciones.usuario); return () => undefined; },
    entrar: opciones.entrar ?? vi.fn(async () => undefined),
    salir: vi.fn(async () => { aviso?.(null); }),
  };
  const utils = render(<App servicios={{ cliente: crearCliente(invocar), sesion }} idiomaInicial="en" />);
  return { ...utils, llamadas, invocar, sesion };
};

const ir = async (ruta: string) => { await act(async () => { window.location.hash = `#/${ruta}`; window.dispatchEvent(new HashChangeEvent('hashchange')); }); };
/** Operaciones va por pestañas: solo se consulta, y solo se ve, la que está abierta. */
const pestana = async (nombre: string) => { await userEvent.click(await screen.findByRole('tab', { name: nombre })); };

beforeEach(() => { window.location.hash = ''; });
afterEach(() => cleanup());

describe('acceso', () => {
  it('sin sesión muestra el formulario y no pide ningún dato', async () => {
    const { llamadas } = montar({ usuario: null });
    expect(await screen.findByRole('heading', { name: 'Sign in to the console' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
    expect(llamadas).toEqual([]);
  });

  it('mientras Auth no resuelve la sesión: ni formulario, ni menú, ni una sola petición', async () => {
    let avisar: (u: UsuarioDeSesion | null) => void = () => undefined;
    const invocar = vi.fn(async () => ESTADO_MOTOR);
    const sesion: ServicioDeSesion = { observar: (cb) => { avisar = cb; return () => undefined; }, entrar: vi.fn(), salir: vi.fn() };
    render(<App servicios={{ cliente: crearCliente(invocar), sesion }} idiomaInicial="en" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign in to the console' })).not.toBeInTheDocument();
    expect(invocar).not.toHaveBeenCalled();
    await act(async () => { avisar(ADMIN); });
    expect(invocar).toHaveBeenCalledWith('engineAdmin', { action: 'status' });
  });

  it('si la sesión se cierra en otro sitio, la consola desaparece con sus datos', async () => {
    let avisar: (u: UsuarioDeSesion | null) => void = () => undefined;
    const sesion: ServicioDeSesion = { observar: (cb) => { avisar = cb; cb(ADMIN); return () => undefined; }, entrar: vi.fn(), salir: vi.fn() };
    window.location.hash = '#/resumen';
    render(<App servicios={{ cliente: crearCliente(vi.fn(async () => ESTADO_MOTOR)), sesion }} idiomaInicial="en" />);
    expect(await screen.findByText('ProveedorX')).toBeInTheDocument();
    await act(async () => { avisar(null); });
    expect(await screen.findByRole('heading', { name: 'Sign in to the console' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('ProveedorX');
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
  });

  it('si la comprobación de permiso falla, se puede cerrar la sesión', async () => {
    const { sesion } = montar({ respuestas: { 'opsAdmin.quienSoy': falla('functions/internal') } });
    await screen.findByRole('alert');
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(sesion.salir).toHaveBeenCalled();
    expect(await screen.findByRole('heading', { name: 'Sign in to the console' })).toBeInTheDocument();
  });

  it('un error de inicio de sesión se muestra sin detalles técnicos', async () => {
    const entrar = vi.fn(async () => { throw new Error('auth/invalid-credential'); });
    montar({ usuario: null, entrar });
    await userEvent.type(await screen.findByLabelText('Email'), 'a@b.c');
    await userEvent.type(screen.getByLabelText('Password'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.');
    expect(entrar).toHaveBeenCalledWith('a@b.c', 'x');
  });

  it('acceso denegado: sin menú, sin vistas y sin ningún dato administrativo', async () => {
    const { llamadas, sesion } = montar({ respuestas: { 'opsAdmin.quienSoy': falla('functions/permission-denied') } });
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
    expect(screen.queryByText('Overview')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('ProveedorX');
    expect(document.body.textContent).not.toContain('SECRETO');
    expect(llamadas).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(sesion.salir).toHaveBeenCalled();
    expect(await screen.findByRole('heading', { name: 'Sign in to the console' })).toBeInTheDocument();
  });

  it('si el permiso se pierde a mitad de uso, los datos ya mostrados desaparecen', async () => {
    window.location.hash = '#/resumen';
    montar({ respuestas: { 'engineAdmin.status': ESTADO_MOTOR, 'creditsAdmin.stats': falla('functions/permission-denied') } });
    expect(await screen.findByText('ProveedorX')).toBeInTheDocument();
    await ir('credits');
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('ProveedorX');
  });

  it('una sesión caducada saca de la consola y pide volver a iniciar sesión', async () => {
    const { sesion } = montar({ respuestas: { 'opsAdmin.quienSoy': falla('functions/unauthenticated') } });
    expect(await screen.findByRole('heading', { name: 'Sign in again' })).toBeInTheDocument();
    expect(screen.getByText('The session is no longer valid. Sign in again.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Go to sign in' }));
    expect(sesion.salir).toHaveBeenCalled();
    expect(await screen.findByRole('heading', { name: 'Sign in to the console' })).toBeInTheDocument();
  });

  it('mientras el servidor no confirma el permiso no se ve el menú ni ninguna vista', async () => {
    let confirmar: (v: unknown) => void = () => undefined;
    let n = 0;
    /* La primera llamada (la comprobación) queda pendiente hasta que el test la confirma; las siguientes (la vista Resumen) responden. */
    const { llamadas } = montar({ respuestas: { 'engineAdmin.status': ESTADO_MOTOR, 'opsAdmin.quienSoy': () => (++n === 1 ? new Promise((r) => { confirmar = r; }) : {}) } });
    expect(await screen.findByText('Checking permissions with the server…')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
    expect(screen.queryByText('Overview')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
    /* Solo se ha pedido la comprobación; ninguna vista ha salido a buscar datos. */
    expect(llamadas.map((l) => `${l.callable}.${l.datos.action}`)).toEqual(['opsAdmin.quienSoy']);
    await act(async () => { confirmar({ rol: null, permisos: [] }); });
    expect(await screen.findByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
    /* Administración sin rol (legado) entra por lo único que conserva: Credits y el Motor de IA. */
    expect(await screen.findByRole('heading', { name: 'Credits', level: 1 })).toBeInTheDocument();
  });

  it('si la comprobación falla por la red, no entra: muestra el error y deja reintentar', async () => {
    let n = 0;
    montar({ respuestas: { 'engineAdmin.status': ESTADO_MOTOR, 'opsAdmin.quienSoy': () => (++n === 1 ? falla('functions/unavailable') : {}) } });
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('The server could not serve this request: no connection, or it could not check your permission or record the access. Try again.');
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
    await userEvent.click(within(alerta).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
  });
});

describe('Motor de IA (ruta resumen)', () => {
  beforeEach(() => { window.location.hash = '#/resumen'; });

  it('muestra el estado del motor que informa el servidor', async () => {
    montar({ respuestas: { 'engineAdmin.status': ESTADO_MOTOR } });
    expect(await screen.findByText('ProveedorX')).toBeInTheDocument();
    expect(screen.getByText('Simulated')).toBeInTheDocument();
    expect(screen.getByText('text.generate')).toBeInTheDocument();
    expect(screen.getByText('provx/modelo-1')).toBeInTheDocument();
  });

  it('avisa si la IA está detenida', async () => {
    montar({ respuestas: { 'engineAdmin.status': { ...ESTADO_MOTOR, settings: { ...ESTADO_MOTOR.settings, iaDetenida: true } } } });
    expect(await screen.findByText('The stop switch is on: nothing new is generated.')).toBeInTheDocument();
  });

  it('error del servidor: mensaje traducido, sin filtrar el detalle, y se puede reintentar', async () => {
    let n = 0;
    montar({ respuestas: { 'engineAdmin.status': () => (++n === 1 ? falla('functions/internal') : ESTADO_MOTOR) } });
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('The server failed to respond, or could not be reached. Try again.');
    expect(document.body.textContent).not.toContain('SECRETO');
    await userEvent.click(within(alerta).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('ProveedorX')).toBeInTheDocument();
  });

  it('sin conexión con el servidor lo dice', async () => {
    montar({ respuestas: { 'engineAdmin.status': falla('functions/unavailable') } });
    expect(await screen.findByRole('alert')).toHaveTextContent('The server could not serve this request: no connection, or it could not check your permission or record the access. Try again.');
  });

  it('sin proveedores ni rutas: estados vacíos, no tablas vacías', async () => {
    montar({ respuestas: { 'engineAdmin.status': { source: 'defaults', settings: {}, providers: [], routing: [] } } });
    expect(await screen.findByText('The server did not report any provider.')).toBeInTheDocument();
    expect(screen.getByText('The server did not report any route.')).toBeInTheDocument();
  });
});

describe('Credits', () => {
  const respuestas = {
    'engineAdmin.status': ESTADO_MOTOR,
    'creditsAdmin.stats': { global: { circulating: 1234, totalSpent: 50 }, daily: [{ id: 'daily_2026-10-01', totalSpent: 5 }] },
    'creditsAdmin.failed': { items: [] },
    'creditsAdmin.costs': { costs: { ai_image: 12 } },
  };

  it('muestra la conversión, totales, costes y el estado vacío de las reembolsadas', async () => {
    montar({ respuestas });
    await ir('credits');
    expect(await screen.findByText('US$ 1 = 100 Credits')).toBeInTheDocument();
    expect(screen.queryByText(/different from the Weë reference/)).not.toBeInTheDocument();
    expect(await screen.findByText('1,234')).toBeInTheDocument();
    expect(await screen.findByText('ai_image')).toBeInTheDocument();
    expect(await screen.findByText('There are no refunded operations.')).toBeInTheDocument();
    expect(screen.getByText('2026-10-01')).toBeInTheDocument();
  });

  it('aunque el servidor siga mandando el catálogo heredado de paquetes, no se pinta ningún plan ni precio', async () => {
    montar({
      respuestas: {
        ...respuestas,
        'creditsAdmin.costs': {
          costs: { ai_image: 12 },
          packages: [{ id: 'basic', name: 'Básico', credits: 40, priceUsd: 4.99 }, { id: 'blackpro', name: 'Black Pro', credits: 200, priceUsd: 19.9 }],
        },
      },
    });
    await ir('credits');
    expect(await screen.findByText('ai_image')).toBeInTheDocument();
    /* La única mención permitida es la nota que dice que NO hay planes ni paquetes. */
    const texto = (document.body.textContent ?? '').replace('There are no plans, tiers or packages', '');
    for (const prohibido of [/black\s*pro/i, /básico/i, /\bpackages?\b/i, /\bplans?\b/i, /price \(usd\)/i, /19[.,]9/, /4[.,]99/]) {
      expect(texto).not.toMatch(prohibido);
    }
  });

  it('si el motor informa otra conversión, lo avisa en vez de esconderlo', async () => {
    montar({ respuestas: { ...respuestas, 'engineAdmin.status': { ...ESTADO_MOTOR, settings: { ...ESTADO_MOTOR.settings, creditsPerUsd: 80 } } } });
    await ir('credits');
    expect(await screen.findByText('US$ 1 = 80 Credits')).toBeInTheDocument();
    expect(screen.getByText(/different from the Weë reference \(US\$ 1 = 100 Credits\)/)).toBeInTheDocument();
  });

  it('si el motor no informa la conversión, lo dice sin inventarla', async () => {
    montar({ respuestas: { ...respuestas, 'engineAdmin.status': { ...ESTADO_MOTOR, settings: {} } } });
    await ir('credits');
    expect(await screen.findByText('The server did not report the conversion between dollars and Credits.')).toBeInTheDocument();
    expect(screen.queryByText(/US\$ 1 =/)).not.toBeInTheDocument();
  });

  it('consumo por servicio: tabla del Credit Engine, de más a menos gastado; vacío si no hay', async () => {
    montar({ respuestas: { ...respuestas, 'creditsAdmin.stats': { global: { circulating: 9, byService: { ai_text: { spent: 4, count: 2 }, ai_video: { spent: 26, count: 1 } } }, daily: [] } } });
    await ir('credits');
    const titulo = await screen.findByRole('heading', { name: 'Consumption by service' });
    const filas = within(titulo.nextElementSibling as HTMLElement).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(filas).toEqual(['ai_video261—', 'ai_text42—']);
  });

  it('sin consumo por servicio lo dice', async () => {
    montar({ respuestas });
    await ir('credits');
    expect(await screen.findByText('There is no consumption by service yet.')).toBeInTheDocument();
  });

  it('sin estadísticas: dice que todavía no hay, sin ceros inventados', async () => {
    montar({ respuestas: { ...respuestas, 'creditsAdmin.stats': { global: {}, daily: [] } } });
    await ir('credits');
    expect(await screen.findByText('There are no Credits statistics yet.')).toBeInTheDocument();
  });

  it('consulta una cuenta: saldo e historial con los parámetros exactos', async () => {
    const { invocar } = montar({
      respuestas: {
        ...respuestas,
        'creditsAdmin.balance': { userId: 'uidAna', balance: 77, lifetimeEarned: 100, lifetimeSpent: 23, initialized: true },
        'creditsAdmin.userHistory': { items: [{ id: 'usage_1', type: 'usage', status: 'COMPLETED', amount: -3, service: 'ai_image', reason: 'Imagen', source: 'wee-creator', createdAt: 1_700_000_000_000 }] },
      },
    });
    await ir('credits');
    await userEvent.type(await screen.findByLabelText('account uid'), ' uidAna ');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText('77')).toBeInTheDocument();
    expect(await screen.findByText('Usage')).toBeInTheDocument();
    expect(invocar).toHaveBeenCalledWith('creditsAdmin', { userId: 'uidAna', action: 'balance' });
    expect(invocar).toHaveBeenCalledWith('creditsAdmin', { userId: 'uidAna', limit: 25, action: 'userHistory' });
    /* Se pidió a mano y queda en la auditoría: «Actualizar» repite la vista, no esa consulta. */
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(invocar.mock.calls.filter(([, d]) => d.action === 'stats').length).toBe(2));
    expect(invocar.mock.calls.filter(([, d]) => d.action === 'balance')).toHaveLength(1);
  });

  it('no vende ni concede, y ya no dice que no se puedan comprar Credits', async () => {
    montar({ respuestas });
    await ir('credits');
    expect(await screen.findByText('This screen does not sell or grant Credits')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/cannot be bought/i);
    expect(screen.queryByRole('button', { name: /buy|purchase|top.?up|grant/i })).not.toBeInTheDocument();
  });

  it('si el servidor no manda lo acumulado de una cuenta, no se inventa un cero', async () => {
    montar({ respuestas: { ...respuestas, 'creditsAdmin.balance': { userId: 'u3', balance: 5, initialized: true }, 'creditsAdmin.userHistory': { items: [] } } });
    await ir('credits');
    await userEvent.type(await screen.findByLabelText('account uid'), 'u3');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    const etiqueta = await screen.findByText('Earned in total');
    expect(etiqueta.nextElementSibling).toHaveTextContent('—');
  });

  it('cuenta sin inicializar: lo explica y no inventa movimientos', async () => {
    montar({ respuestas: { ...respuestas, 'creditsAdmin.balance': { userId: 'u2', balance: 0, lifetimeEarned: 0, lifetimeSpent: 0, initialized: false }, 'creditsAdmin.userHistory': { items: [] } } });
    await ir('credits');
    await userEvent.type(await screen.findByLabelText('account uid'), 'u2');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText(/no initialized balance yet/)).toBeInTheDocument();
    expect(await screen.findByText('This account has no movements.')).toBeInTheDocument();
  });

  it('cuenta inexistente: mensaje claro, sin pantalla de error técnica', async () => {
    montar({ respuestas: { ...respuestas, 'creditsAdmin.balance': falla('functions/not-found'), 'creditsAdmin.userHistory': falla('functions/not-found') } });
    await ir('credits');
    await userEvent.type(await screen.findByLabelText('account uid'), 'nadie');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByText('There is no Real Profile for that uid.')).toBeInTheDocument();
  });

  it('un uid con barras no llega a salir al servidor', async () => {
    const { llamadas } = montar({ respuestas });
    await ir('credits');
    await userEvent.type(await screen.findByLabelText('account uid'), 'a/b');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    expect(llamadas.some((l) => l.datos.action === 'balance')).toBe(false);
  });
});

describe('secciones por permiso (lo confirma el servidor con quienSoy)', () => {
  const OWNER = { rol: 'owner', permisos: ['ops.read', 'ai.read', 'finance.read', 'accounts.read', 'audit.read', 'moderation.read'], entorno: 'demo-wee' };
  const base = { 'engineAdmin.status': ESTADO_MOTOR };
  const enlaces = async () => within(await screen.findByRole('navigation', { name: 'Sections' })).getAllByRole('link').map((a) => a.textContent);

  it('administración sin rol: solo el Motor y Credits (lo antiguo), dentro de Dinero e IA', async () => {
    montar({ respuestas: { ...base, 'opsAdmin.quienSoy': { rol: null, permisos: [] } } });
    await screen.findByRole('navigation', { name: 'Sections' });
    await act(async () => { await Promise.resolve(); });
    expect(await enlaces()).toEqual(['Money & AI']);
  });

  it('owner: todas las secciones de su matriz, y dice su rol', async () => {
    montar({ respuestas: { ...base, 'opsAdmin.quienSoy': OWNER } });
    expect(await screen.findByRole('link', { name: 'Audit' })).toBeInTheDocument();
    await act(async () => { await Promise.resolve(); });
    expect(await enlaces()).toEqual(['Overview', 'Moderation', 'Accounts & community', 'Money & AI', 'Settings', 'Audit']);
    expect(screen.getByText('Role: owner')).toBeInTheDocument();
  });

  it('si quienSoy falla, no se entra: nunca más de lo que el servidor confirmó', async () => {
    const { invocar } = montar({ respuestas: { ...base, 'opsAdmin.quienSoy': falla('functions/internal') } });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
    expect(invocar.mock.calls.map(([c, d]) => `${c}.${d.action}`)).toEqual(['opsAdmin.quienSoy']);
  });

  it('A1: un rol limitado solo ve lo suyo y no pide nada de lo que le denegarían', async () => {
    const { invocar } = montar({ respuestas: { ...base, 'opsAdmin.quienSoy': { rol: 'support', permisos: ['accounts.read'] } } });
    expect(await screen.findByRole('link', { name: 'Accounts & community' })).toBeInTheDocument();
    expect(await enlaces()).toEqual(['Overview', 'Accounts & community', 'Settings']);
    await act(async () => { await Promise.resolve(); });
    expect(invocar.mock.calls.every(([c, d]) => `${c}.${d.action}` === 'opsAdmin.quienSoy')).toBe(true);
    expect(screen.queryByRole('heading', { name: 'Access denied' })).not.toBeInTheDocument();
  });

  it('A1: finanzas entra en Credits sin pedir el estado del motor, que no le corresponde', async () => {
    window.location.hash = '#/credits';
    const { invocar } = montar({ respuestas: { ...base, 'opsAdmin.quienSoy': { rol: 'finance', permisos: ['finance.read'] } } });
    expect(await screen.findByRole('heading', { name: 'Credits', level: 1 })).toBeInTheDocument();
    await act(async () => { await Promise.resolve(); });
    expect(invocar.mock.calls.some(([c]) => c === 'engineAdmin')).toBe(false);
    expect(screen.queryByRole('heading', { name: 'Access denied' })).not.toBeInTheDocument();
  });

  it('revocación: si el rol cae a mitad de uso, la consola se va', async () => {
    window.location.hash = '#/operaciones';
    montar({ respuestas: { ...base, 'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read'] }, 'opsAdmin.atascados': falla('functions/permission-denied') } });
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
  });

  it('M4: una ventana vacía y parcial no dice «no hay», y deja seguir mirando', async () => {
    window.location.hash = '#/operaciones';
    const { invocar } = montar({ respuestas: {
      ...base,
      'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read'] },
      'opsAdmin.creaciones': (d: Record<string, unknown>) => (d.cursor
        ? { items: [{ id: 'vieja', experiencia: 'chef', estado: 'done' }], truncado: false, parcial: false, examinados: 1 }
        : { items: [], truncado: true, parcial: true, examinados: 200, cursor: 'c200' }),
    } });
    await pestana('Creations');
    expect(await screen.findByText('Nothing in what has been checked. That does not mean there is none: keep looking.')).toBeInTheDocument();
    expect(screen.queryByText('No creations match these filters.')).not.toBeInTheDocument();
    expect(screen.getByText(/The latest 200 documents were checked/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check the next ones' }));
    expect(await screen.findByText('vieja')).toBeInTheDocument();
    expect(invocar).toHaveBeenCalledWith('opsAdmin', { limit: 25, cursor: 'c200', action: 'creaciones' });
    await userEvent.click(screen.getByRole('button', { name: 'Back to the start' }));
    expect(await screen.findByText(/The latest 200 documents were checked/)).toBeInTheDocument();
  });

  it('M4: cambiar de filtro vuelve a empezar, sin arrastrar el punto de continuación', async () => {
    window.location.hash = '#/operaciones';
    const { invocar } = montar({ respuestas: { ...base, 'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read'] }, 'opsAdmin.creaciones': { items: [], truncado: true, parcial: true, examinados: 200, cursor: 'c200' } } });
    await pestana('Creations');
    await userEvent.click(await screen.findByRole('button', { name: 'Check the next ones' }));
    await userEvent.selectOptions(screen.getByLabelText('Experience'), 'travel');
    await waitFor(() => expect(invocar).toHaveBeenLastCalledWith('opsAdmin', expect.objectContaining({ experiencia: 'travel', action: 'creaciones' })));
    await waitFor(() => expect(invocar.mock.calls.at(-1)?.[1]).not.toHaveProperty('cursor'));
  });

  it('M5: toda lista cortada lo dice, también Reservas', async () => {
    window.location.hash = '#/operaciones';
    montar({ respuestas: {
      ...base,
      'opsAdmin.quienSoy': { rol: 'owner', permisos: ['ops.read', 'finance.read'] },
      'opsAdmin.reservas': { items: [{ id: 't1', servicio: 'ai_video' }], truncado: true, cursor: 't1' },
    } });
    await pestana('Credits reservations');
    expect(await screen.findByText('ai_video')).toBeInTheDocument();
    expect(screen.getByText('There may be more than what is shown here.', { exact: false })).toBeInTheDocument();
  });

  it('Operaciones: solo consulta la pestaña abierta, y las pestañas se manejan con el teclado', async () => {
    window.location.hash = '#/operaciones';
    const { invocar } = montar({ respuestas: { ...base, 'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read', 'ai.read'] }, 'opsAdmin.capacidades': { noDisponibles: [] } } });
    const primera = await screen.findByRole('tab', { name: 'Needs attention' });
    await waitFor(() => expect(invocar).toHaveBeenCalledWith('opsAdmin', expect.objectContaining({ action: 'cola' })));
    const hechas = () => invocar.mock.calls.map(([, d]) => d.action);
    expect(hechas()).not.toContain('creaciones');
    expect(hechas()).not.toContain('generaciones');
    primera.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Creations' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Creations' })).toHaveFocus();
    await waitFor(() => expect(hechas()).toContain('creaciones'));
    /* Finanzas no está en este rol: ni su pestaña existe. */
    expect(screen.queryByRole('tab', { name: 'Credits reservations' })).not.toBeInTheDocument();
  });

  it('Operaciones: sin permiso de finanzas no hay columna de coste', async () => {
    window.location.hash = '#/operaciones';
    montar({ respuestas: { ...base, 'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read', 'ai.read'] }, 'opsAdmin.generaciones': { items: [{ id: 'g1', capacidad: 'image.generate', estado: 'COMPLETED' }], truncado: false } } });
    await pestana('Generations and AI');
    expect(await screen.findByText('image.generate')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Cost (USD)' })).not.toBeInTheDocument();
  });

  it('M6: la cola y las creaciones atascadas se ven, y la cola vacía no habla de las creaciones', async () => {
    window.location.hash = '#/operaciones';
    montar({ respuestas: {
      ...base,
      'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read'] },
      'opsAdmin.creacionesAtascadas': { items: [{ id: 'sin-plazo', experiencia: 'chef', estado: 'running' }], truncado: false },
      'opsAdmin.cola': { items: [] },
    } });
    expect(await screen.findByText('sin-plazo')).toBeInTheDocument();
    expect(await screen.findByText('The Job Engine queue is empty. This says nothing about creations.')).toBeInTheDocument();
  });

  it('M6: un trabajo dentro de plazo y un aviso apartado se distinguen de un atasco', async () => {
    window.location.hash = '#/operaciones';
    montar({ respuestas: {
      ...base,
      'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read'] },
      'opsAdmin.atascados': { items: [{ jobId: 'espera-video', estado: 'waiting', dentroDePlazo: true }], truncado: false },
      'opsAdmin.cola': { items: [{ jobId: 'envenenado', apartado: true }], truncado: false },
    } });
    expect(await screen.findByText('Within deadline')).toBeInTheDocument();
    expect(await screen.findByText('Set aside: will not be delivered again')).toBeInTheDocument();
    expect(screen.queryByText('Delayed')).not.toBeInTheDocument();
  });


  it('una ruta directa a una sección sin permiso cae en la portada, lo dice y no pide sus datos', async () => {
    window.location.hash = '#/auditoria';
    const { invocar } = montar({ respuestas: { ...base, 'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read', 'ai.read'] } } });
    expect(await screen.findByRole('heading', { name: 'Overview', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('That section is not available for your role: you are back on the overview.')).toBeInTheDocument();
    await act(async () => { await Promise.resolve(); });
    expect(invocar.mock.calls.some(([c, d]) => c === 'opsAdmin' && d.action === 'auditoria')).toBe(false);
  });

  it('si el servidor niega una sección nueva, la consola entera se va: ocultarla no era la seguridad', async () => {
    window.location.hash = '#/auditoria';
    montar({ respuestas: { ...base, 'opsAdmin.quienSoy': OWNER, 'opsAdmin.auditoria': falla('functions/permission-denied') } });
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
  });

  it('Operaciones: cada bloque solo si hay permiso, y sin pedir lo que no se puede ver', async () => {
    window.location.hash = '#/operaciones';
    const { invocar } = montar({ respuestas: {
      ...base,
      'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read', 'ai.read'] },
      'opsAdmin.atascados': { items: [{ jobId: 'job-a', estado: 'running', capacidad: 'video.generate', proveedor: 'seedance', modelo: 'm1', cuenta: 'cuen…23', actualizado: 5, intentos: 2 }], examinados: 2, truncado: false, fuente: 'jobs' },
      'opsAdmin.creaciones': { items: [{ id: 'c1', experiencia: 'chef', estado: 'running', abandonado: true, pasos: 2, pasosFallidos: 1, creditsCobrados: 0, cuenta: 'cuen…23' }], examinados: 2, truncado: false },
      'opsAdmin.capacidades': { noDisponibles: [{ id: 'incidentes', motivo: 'x', dependencia: 'registro de incidentes' }] },
    } });
    expect(await screen.findByText('job-a')).toBeInTheDocument();
    await pestana('Creations');
    expect(await screen.findByText('Abandoned')).toBeInTheDocument();
    expect(await screen.findByText('2 (1 failed)')).toBeInTheDocument();
    await pestana('No source');
    expect(await screen.findByText('Incidents: an incident record is missing.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Open Credits reservations' })).not.toBeInTheDocument();
    expect(invocar.mock.calls.some(([, d]) => d.action === 'reservas')).toBe(false);
  });

  it('Operaciones: el filtro por experiencia llega al servidor, y un fallo de un bloque no tumba los demás', async () => {
    window.location.hash = '#/operaciones';
    const { invocar } = montar({ respuestas: { ...base, 'opsAdmin.quienSoy': { rol: 'operations', permisos: ['ops.read'] }, 'opsAdmin.atascados': falla('functions/internal'), 'opsAdmin.creaciones': { items: [] }, 'opsAdmin.trabajos': { items: [] } } });
    expect(await screen.findByText('The server failed to respond, or could not be reached. Try again.')).toBeInTheDocument();
    /* El fallo de un bloque no tapa los de su lado: la cola, en la misma pestaña, sigue. */
    expect(await screen.findByText('The Job Engine queue is empty. This says nothing about creations.')).toBeInTheDocument();
    await pestana('Creations');
    expect(await screen.findByText('There are no creations with these filters.')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Experience'), 'travel');
    await waitFor(() => expect(invocar).toHaveBeenCalledWith('opsAdmin', { experiencia: 'travel', limit: 25, action: 'creaciones' }));
  });

  it('Auditoría: se lee y no ofrece ninguna acción sobre las entradas; su único botón abre el detalle', async () => {
    window.location.hash = '#/auditoria';
    montar({ respuestas: { ...base, 'opsAdmin.quienSoy': OWNER, 'opsAdmin.auditoria': { items: [{ en: 5, actorUid: 'duena', actorRol: 'owner', accion: 'accountsAdmin.buscar', recurso: { tipo: 'cuenta', id: 'uidAna' }, resultado: 'ok', correlationId: 'adm_1', entorno: 'demo-wee', codigoDeError: 'not-found', metadatos: { limit: 5, apiKey: 'SECRETO' } }], truncado: false } } });
    expect(await screen.findByText('accountsAdmin.buscar')).toBeInTheDocument();
    expect(screen.getByText('cuenta · uidAna')).toBeInTheDocument();
    expect(screen.getByText('adm_1')).toBeInTheDocument();
    const fila = screen.getByText('adm_1').closest('tr')!;
    expect(within(fila).getAllByRole('button').map((b) => b.textContent)).toEqual(['View']);
    await userEvent.click(within(fila).getByRole('button', { name: 'View' }));
    expect(await screen.findByText('not-found')).toBeInTheDocument();
    expect(screen.getByText('limit')).toBeInTheDocument();
    /* Lo que parezca una credencial no se pinta, aunque llegara. */
    expect(document.body.textContent).not.toContain('SECRETO');
    expect(document.body.textContent).not.toContain('apiKey');
  });

  it('Auditoría: un intento sin cierre se distingue, y uno cerrado no; denegadas y fallidas tienen su etiqueta', async () => {
    window.location.hash = '#/auditoria';
    const { invocar } = montar({ respuestas: { ...base, 'opsAdmin.quienSoy': OWNER, 'opsAdmin.auditoria': { items: [
      { en: 9, accion: 'a.denegada', resultado: 'denegado', correlationId: 'adm_d' },
      { en: 8, accion: 'a.cierre', resultado: 'ok', correlationId: 'adm_c' },
      { en: 7, accion: 'a.abierto', resultado: 'intento', correlationId: 'adm_a' },
      { en: 6, accion: 'a.cerrado', resultado: 'intento', correlationId: 'adm_c' },
      { en: 5, accion: 'a.fallida', resultado: 'error', correlationId: 'adm_f' },
    ], truncado: true } } });
    const filaDe = async (accion: string) => (await screen.findByText(accion)).closest('tr')!;
    expect(within(await filaDe('a.abierto')).getByText('Not closed')).toBeInTheDocument();
    expect(within(await filaDe('a.cerrado')).queryByText('Not closed')).not.toBeInTheDocument();
    expect(within(await filaDe('a.denegada')).getByText('Denied')).toBeInTheDocument();
    expect(within(await filaDe('a.fallida')).getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText('There may be more than what is shown here.', { exact: false })).toBeInTheDocument();
    /* Los filtros son sobre lo cargado, y lo dicen. */
    expect(screen.getByText(/Text search only acts on the 5 loaded entries/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Result'), 'denegado');
    /* L9: el resultado lo filtra el SERVIDOR (vuelve a pedir con el filtro) y, además, lo cargado. */
    await waitFor(() => expect(invocar).toHaveBeenCalledWith('opsAdmin', { limit: 50, resultado: 'denegado', action: 'auditoria' }));
    expect(await screen.findByText('a.denegada')).toBeInTheDocument();
    expect(screen.queryByText('a.fallida')).not.toBeInTheDocument();
  });
});

describe('orden y búsqueda sobre lo cargado', () => {
  const OWNER = { rol: 'owner', permisos: ['ops.read', 'moderation.read', 'audit.read'] };

  it('ordena desde la cabecera, lo dice, y no pide nada más al servidor', async () => {
    window.location.hash = '#/auditoria';
    const { invocar } = montar({ respuestas: { 'opsAdmin.quienSoy': OWNER, 'opsAdmin.auditoria': { items: [
      { en: 5, accion: 'b.acc', resultado: 'ok', correlationId: 'c1' }, { en: 9, accion: 'a.acc', resultado: 'ok', correlationId: 'c2' }, { en: 1, resultado: 'ok', correlationId: 'c3' },
    ], truncado: false } } });
    await screen.findByText('b.acc');
    const antes = invocar.mock.calls.length;
    expect(screen.queryByText(/Sorting only acts on what is loaded/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Action/ }));
    expect(screen.getByRole('columnheader', { name: /^Action/ })).toHaveAttribute('aria-sort', 'ascending');
    const filas = () => screen.getAllByRole('row').slice(1).map((f) => f.querySelector('td:nth-child(3)')?.textContent);
    /* Lo que no tiene dato, al final, también al invertir. */
    expect(filas()).toEqual(['a.acc', 'b.acc', '—']);
    await userEvent.click(screen.getByRole('button', { name: /^Action/ }));
    expect(filas()).toEqual(['b.acc', 'a.acc', '—']);
    expect(screen.getByText(/Sorting only acts on what is loaded/)).toBeInTheDocument();
    expect(invocar.mock.calls.length).toBe(antes);
  });

  it('buscar en una lista paginada no va al servidor y avisa de que solo mira lo cargado', async () => {
    window.location.hash = '#/operaciones';
    const { invocar } = montar({ respuestas: { 'opsAdmin.quienSoy': OWNER, 'opsAdmin.creaciones': { items: [{ id: 'crea-uno', estado: 'done' }, { id: 'crea-dos', estado: 'done' }], truncado: true, cursor: 'x' } } });
    await pestana('Creations');
    await screen.findByText('crea-uno');
    const antes = invocar.mock.calls.filter(([, d]) => d.action === 'creaciones').length;
    expect(screen.getByText('Searches only what is loaded: the server does not search by this.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Search by creation or account'), 'zzz');
    expect(screen.getByText('Nothing loaded matches the search.')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Search by creation or account'));
    await userEvent.type(screen.getByLabelText('Search by creation or account'), 'dos');
    expect(screen.queryByText('crea-uno')).not.toBeInTheDocument();
    expect(screen.getByText('crea-dos')).toBeInTheDocument();
    expect(invocar.mock.calls.filter(([, d]) => d.action === 'creaciones').length).toBe(antes);
    /* Sigue el aviso de que puede haber más: buscar no convierte una página en la lista entera. */
    expect(screen.getByText('There may be more than what is shown here.', { exact: false })).toBeInTheDocument();
  });
});

describe('lo que la consola pide al servidor', () => {
  it('recorrer todas las vistas solo invoca acciones de la lista permitida, y ninguna escribe por sí sola', async () => {
    const TODO = ['ops.read', 'ai.read', 'finance.read', 'accounts.read', 'audit.read', 'moderation.read', 'community.read', 'config.read', 'moderation.identity.read', 'moderation.review', 'moderation.content.hide', 'moderation.content.remove', 'moderation.content.restore', 'moderation.account.suspend'];
    const { invocar } = montar({
      respuestas: {
        'opsAdmin.quienSoy': { rol: 'owner', permisos: TODO },
        'engineAdmin.status': ESTADO_MOTOR,
        'creditsAdmin.stats': { global: { circulating: 1 }, daily: [] },
        'creditsAdmin.failed': { items: [] },
        'creditsAdmin.costs': { costs: { ai_text: 1 } },
      },
    });
    await screen.findByText('Overview', { selector: 'h1' });
    for (const r of ['moderacion', 'comunidad', 'cuentas', 'dinero', 'gasto', 'credits', 'resumen', 'operaciones', 'titulares', 'configuracion', 'auditoria']) {
      await ir(r);
      await act(async () => { await Promise.resolve(); });
    }
    await waitFor(() => expect(invocar).toHaveBeenCalledWith('engineAdmin', expect.anything()));
    const permitidas = new Set(NOMBRES_DE_ACCION as string[]);
    const hechas = invocar.mock.calls.map(([callable, datos]) => `${callable}.${datos.action}`);
    expect(hechas.length).toBeGreaterThanOrEqual(10);
    for (const h of hechas) expect(permitidas.has(h), h).toBe(true);
    /* Mirar no decide nada ni revela a nadie: eso solo pasa si una persona lo pide con motivo. */
    expect(hechas).not.toContain('consolaAdmin.moderacion.decidir');
    expect(hechas).not.toContain('consolaAdmin.cuentas.revelarVinculo');
  });
});

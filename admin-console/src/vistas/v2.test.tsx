import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { crearCliente } from '../api/cliente';
import type { ServicioDeSesion, UsuarioDeSesion } from '../auth/sesion';
import { formatearNumeroDeCuenta, leerNumeroDeCuenta, tipoDeSecuencia } from '../numeroDeCuenta';

/*
 * CONSOLA v2: Panorama, Moderación (cola por gravedad, caso, decidir), Cuentas (número de 12 dígitos, revelación del
 * dueño), Dinero, Gasto de IA y Comunidad (idiomas). Con un servidor de mentira: lo que se prueba es lo que la consola
 * enseña y lo que PIDE (parámetros exactos), no el servidor (functions/test/admin-consola.test.mjs).
 */
const ADMIN: UsuarioDeSesion = { uid: 'duena1', email: 'duena@demo.local' };
const TODO = ['stats.recompute', 'ops.read', 'ai.read', 'finance.read', 'accounts.read', 'audit.read', 'moderation.read', 'community.read', 'config.read', 'moderation.identity.read', 'moderation.review', 'moderation.content.hide', 'moderation.content.remove', 'moderation.content.restore', 'moderation.account.suspend'];
const DUENO = { rol: 'owner', permisos: TODO };
const MODERADOR = { rol: 'moderation', permisos: ['moderation.read', 'moderation.review', 'moderation.content.hide', 'moderation.content.remove', 'moderation.content.restore'] };
const ahora = Date.now();
const H = 3_600_000;

type Respuesta = unknown | ((d: Record<string, unknown>) => unknown);
const montar = (respuestas: Record<string, Respuesta>, quien: unknown = DUENO, reautenticar?: (c: string) => Promise<void>) => {
  const invocar = vi.fn(async (callable: string, datos: Record<string, unknown>) => {
    if (callable === 'opsAdmin' && datos.action === 'quienSoy') return quien;
    const r = respuestas[`${callable}.${datos.action}`];
    const v = typeof r === 'function' ? (r as (d: Record<string, unknown>) => unknown)(datos) : r;
    if (v instanceof Error) throw v;
    return v ?? {};
  });
  const sesion: ServicioDeSesion = { observar: (cb) => { cb(ADMIN); return () => undefined; }, entrar: vi.fn(), salir: vi.fn(), ...(reautenticar ? { reautenticar } : {}) };
  render(<App servicios={{ cliente: crearCliente(invocar), sesion }} idiomaInicial="es" />);
  return { invocar, pedidas: () => invocar.mock.calls.map(([c, d]) => `${c}.${d.action}`) };
};
const falla = (code: string, motivo?: string) => Object.assign(new Error('interno'), { code, ...(motivo ? { details: { motivo } } : {}) });

const COLA = {
  casos: [
    { casoId: 'POST.p1', objetivo: { tipo: 'POST', id: 'p1' }, motivoPrincipal: 'MINOR_SAFETY', motivos: ['MINOR_SAFETY'], gravedad: 'critica', reportes: 2, denunciantes: 2, primeroEn: ahora - 14 * H, venceEn: ahora - 2 * H, estado: 'vencido' },
    { casoId: 'POST.p2', objetivo: { tipo: 'POST', id: 'p2' }, motivoPrincipal: 'SPAM', motivos: ['SPAM'], gravedad: 'baja', reportes: 1, denunciantes: 1, primeroEn: ahora - H, venceEn: ahora + 100 * H, estado: 'en-plazo' },
  ],
  resumen: { abiertos: 2, criticos: 1, vencidos: 1, porVencer: 0, porGravedad: { critica: 1, alta: 0, media: 0, baja: 1 } },
  ia: { estado: 'apagada', modelo: 'claude-haiku-5-5', proveedor: 'anthropic', precio: { entradaUsdPorMillon: 0.1, salidaUsdPorMillon: 0.5 } },
};
const CASO = (faltas: number, motivo = 'SCAM', cuentaFalta = true, deLaCuenta?: number) => ({
  casoId: 'POST.p1', objetivo: { tipo: 'POST', id: 'p1' }, motivoPrincipal: motivo, gravedad: 'alta', primeroEn: ahora - H, venceEn: ahora + 20 * H, estado: 'en-plazo', abierto: true,
  reportes: [{ reportId: 'rep_1', motivo, gravedad: 'alta', detalles: 'Pide dinero por adelantado', estado: 'RECEIVED', creado: ahora - H, denunciante: 'per_abc123' }],
  contenido: { existe: true, tipo: 'publicacion', texto: 'Gana 500 USD al día', imagenes: [], video: null, esWeel: false, autor: { perfilId: 'ent_1', tipo: 'wee', nombre: 'Lobo', usuario: 'lobo' }, estadoDeModeracion: 'visible' },
  autor: { faltasDeEstaCara: faltas, gravedades: Array(faltas).fill('alta'), umbral: 3, conocido: true, ...(deLaCuenta !== undefined ? { faltasDeLaCuenta: deLaCuenta, suspendida: false, faltas: [] } : {}) },
  reglas: { cuentaFalta, iaSoloTexto: false },
  ia: COLA.ia,
});

beforeEach(() => { window.location.hash = ''; });
afterEach(() => cleanup());

describe('número de cuenta (12 dígitos, …00 cuenta · …01 Real · …02 Weë · …03+ Páginas)', () => {
  it('se lee con espacios y ·, se escribe en grupos, y admite el antiguo de 9', () => {
    expect(leerNumeroDeCuenta('0084 3217 50·00')).toEqual({ formato: '12', base: '0084321750', entidad: '00' });
    expect(leerNumeroDeCuenta('008432175')).toEqual({ formato: '9', base: '008432175' });
    expect(leerNumeroDeCuenta('12ab')).toBeNull();
    expect(formatearNumeroDeCuenta('008432175000')).toBe('0084 3217 50·00');
    expect(formatearNumeroDeCuenta('008432175000', 2)).toBe('0084 3217 50·02');
    expect(formatearNumeroDeCuenta('008432175')).toBe('008 432 175');
    expect([0, 1, 2, 3, 99].map(tipoDeSecuencia)).toEqual(['cuenta', 'real', 'wee', 'pagina', 'pagina']);
  });
});

describe('navegación v2', () => {
  it('siete secciones para el dueño, y Dinero e IA con sus subsecciones', async () => {
    montar({});
    const menu = await screen.findByRole('navigation', { name: 'Secciones' });
    expect(within(menu).getAllByRole('link').map((a) => a.textContent)).toEqual(['Panorama', 'Moderación', 'Cuentas y comunidad', 'Dinero e IA', 'Titulares', 'Configuración', 'Auditoría']);
    await act(async () => { window.location.hash = '#/gasto'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
    const sub = await screen.findByRole('navigation', { name: 'Dinero e IA' });
    expect(within(sub).getAllByRole('link').map((a) => a.textContent)).toEqual(['Resumen', 'Gasto de IA', 'Credits por cuenta', 'Motor de IA', 'Operaciones']);
  });

  it('la dirección retirada del catálogo de dominios cae en la portada', async () => {
    window.location.hash = '#/dominios/c';
    montar({});
    expect(await screen.findByRole('heading', { name: 'Panorama', level: 1 })).toBeInTheDocument();
  });
});

describe('Panorama', () => {
  it('pone arriba lo urgente y pide solo agregados', async () => {
    const { pedidas } = montar({ 'consolaAdmin.moderacion.cola': COLA });
    expect(await screen.findByText('1 denuncia(s) crítica(s) esperando decisión.')).toBeInTheDocument();
    expect(screen.getByText('1 caso(s) fuera de plazo.')).toBeInTheDocument();
    await waitFor(() => expect(pedidas()).toEqual(expect.arrayContaining(['consolaAdmin.moderacion.cola', 'consolaAdmin.comunidad.resumen', 'consolaAdmin.dinero.resumen', 'consolaAdmin.ia.gasto'])));
    expect(pedidas().every((p) => p === 'opsAdmin.quienSoy' || p.startsWith('consolaAdmin.'))).toBe(true);
  });

  it('un rol sin esos permisos no pide nada de lo que le negarían', async () => {
    const { pedidas } = montar({}, { rol: 'support', permisos: ['accounts.read'] });
    expect(await screen.findByRole('heading', { name: 'Panorama', level: 1 })).toBeInTheDocument();
    await act(async () => { await Promise.resolve(); });
    expect(pedidas()).toEqual(['opsAdmin.quienSoy']);
  });
});

describe('Moderación', () => {
  const ir = async (hash: string) => { await act(async () => { window.location.hash = hash; window.dispatchEvent(new HashChangeEvent('hashchange')); }); };

  it('la cola por gravedad dice motivo, plazo y número de personas, sin cuentas', async () => {
    window.location.hash = '#/moderacion';
    montar({ 'consolaAdmin.moderacion.cola': COLA });
    const primero = await screen.findByRole('link', { name: /Un menor en riesgo/ });
    expect(primero).toHaveTextContent('Crítica');
    expect(primero).toHaveTextContent(/Venció hace 2 h/);
    expect(primero).toHaveTextContent('personas: 2');
    expect(screen.getByText('Elige un caso de la cola para verlo.')).toBeInTheDocument();
    expect(screen.getByText('Apagada: la activa el dueño')).toBeInTheDocument();
  });

  it('decidir exige motivo y confirmación, y envía exactamente la decisión', async () => {
    window.location.hash = '#/moderacion/POST.p1';
    const { invocar } = montar({
      'consolaAdmin.moderacion.cola': COLA, 'consolaAdmin.moderacion.caso': CASO(0),
      'consolaAdmin.moderacion.decidir': { reportesCerrados: 1, falta: { contada: true, vigentes: 1, umbral: 3 }, suspension: { aplicada: false }, correlationId: 'adm_9' },
    });
    expect(await screen.findByText('Gana 500 USD al día')).toBeInTheDocument();
    expect(screen.getByText('per_abc123 ·', { exact: false })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /Retirar/ }));
    const continuar = screen.getByRole('button', { name: 'Continuar' });
    expect(continuar).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: /Motivo/ }), 'Estafa clara');
    expect(screen.getByRole('checkbox', { name: /Cuenta como falta/ })).toBeChecked();
    await userEvent.click(continuar);
    expect(screen.getByText(/¿Confirmas «Retirar»\?/)).toBeInTheDocument();
    expect(invocar.mock.calls.some(([c, d]) => c === 'consolaAdmin' && d.action === 'moderacion.decidir')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar decisión' }));
    expect(await screen.findByText('Decisión aplicada. Denuncias cerradas: 1.')).toBeInTheDocument();
    expect(invocar).toHaveBeenCalledWith('consolaAdmin', { casoId: 'POST.p1', decision: 'retirar', motivo: 'Estafa clara', contarFalta: true, action: 'moderacion.decidir' });
    await ir('#/moderacion');
  });

  it('quien modera ve las faltas de ESTA cara (sin fechas) y, si la decisión suspendería, el servidor pide al dueño', async () => {
    window.location.hash = '#/moderacion/POST.p1';
    montar({ 'consolaAdmin.moderacion.cola': COLA, 'consolaAdmin.moderacion.caso': CASO(2), 'consolaAdmin.moderacion.decidir': falla('functions/failed-precondition', 'necesita-al-dueno') }, MODERADOR);
    await screen.findByText('Gana 500 USD al día');
    expect(screen.getByText('Esta cara: 2 falta(s) vigente(s)')).toBeInTheDocument();
    expect(screen.queryByText(/caduca/)).not.toBeInTheDocument();
    expect(screen.queryByText(/de 3 faltas vigentes/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Revelar/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /Ocultar/ }));
    await userEvent.type(screen.getByRole('textbox', { name: /Motivo/ }), 'Reincide');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar decisión' }));
    expect(await screen.findByText('Esta decisión suspendería la cuenta: necesita al dueño.')).toBeInTheDocument();
  });

  it('el dueño ve el total de la cuenta y el aviso de la 3.ª falta', async () => {
    window.location.hash = '#/moderacion/POST.p1';
    montar({ 'consolaAdmin.moderacion.cola': COLA, 'consolaAdmin.moderacion.caso': CASO(1, 'SCAM', true, 2) });
    await screen.findByText('Gana 500 USD al día');
    expect(screen.getByText('2 de 3 faltas vigentes')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /Ocultar/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('la cuenta quedará suspendida 30 días');
  });

  it('acción sensible: si el servidor pide reautenticar, se pide la contraseña y se repite la decisión una vez', async () => {
    window.location.hash = '#/moderacion/POST.p1';
    let n = 0;
    const reautenticar = vi.fn(async () => undefined);
    const { invocar } = montar({
      'consolaAdmin.moderacion.cola': COLA, 'consolaAdmin.moderacion.caso': CASO(0),
      'consolaAdmin.moderacion.decidir': () => (++n === 1 ? falla('functions/failed-precondition', 'reautenticar') : { reportesCerrados: 1, falta: { contada: true, vigentes: 1, umbral: 3 }, suspension: { aplicada: false } }),
    }, DUENO, reautenticar);
    await screen.findByText('Gana 500 USD al día');
    await userEvent.click(screen.getByRole('radio', { name: /Retirar/ }));
    await userEvent.type(screen.getByRole('textbox', { name: /Motivo/ }), 'Estafa clara');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar decisión' }));
    expect(await screen.findByText(/vuelve a escribir tu contraseña/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar y continuar' }));
    expect(await screen.findByText('Decisión aplicada. Denuncias cerradas: 1.')).toBeInTheDocument();
    expect(reautenticar).toHaveBeenCalledWith('clave-de-prueba');
    expect(invocar.mock.calls.filter(([, d]) => d.action === 'moderacion.decidir')).toHaveLength(2);
  });

  it('si el servidor exige segundo factor, lo dice y no hace nada', async () => {
    window.location.hash = '#/moderacion/POST.p1';
    montar({ 'consolaAdmin.moderacion.cola': COLA, 'consolaAdmin.moderacion.caso': CASO(0), 'consolaAdmin.moderacion.decidir': falla('functions/failed-precondition', 'segundo-factor') });
    await screen.findByText('Gana 500 USD al día');
    await userEvent.click(screen.getByRole('radio', { name: /Retirar/ }));
    await userEvent.type(screen.getByRole('textbox', { name: /Motivo/ }), 'Estafa clara');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar decisión' }));
    expect(await screen.findByText(/exige el segundo factor/)).toBeInTheDocument();
  });

  it('la cola pide lo siguiente de una gravedad con su cursor («Ver más»)', async () => {
    window.location.hash = '#/moderacion';
    const { invocar } = montar({ 'consolaAdmin.moderacion.cola': (d: Record<string, unknown>) => (d.gravedad === 'baja'
      ? { casos: [{ casoId: 'POST.p9', objetivo: { tipo: 'POST', id: 'p9' }, motivoPrincipal: 'OTHER', gravedad: 'baja', reportes: 1, denunciantes: 1, venceEn: ahora + H, estado: 'en-plazo' }], resumen: COLA.resumen, ia: COLA.ia, siguiente: { baja: null } }
      : { ...COLA, siguiente: { critica: null, alta: null, media: null, baja: 'rep_ultimo' } }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Ver más · Baja' }));
    expect(await screen.findByRole('link', { name: /Otro/ })).toBeInTheDocument();
    expect(invocar).toHaveBeenCalledWith('consolaAdmin', { gravedad: 'baja', cursor: 'rep_ultimo', action: 'moderacion.cola' });
    expect(screen.queryByRole('button', { name: 'Ver más · Baja' })).not.toBeInTheDocument();
  });

  it('autolesiones: no ofrece contar falta', async () => {
    window.location.hash = '#/moderacion/POST.p1';
    montar({ 'consolaAdmin.moderacion.cola': COLA, 'consolaAdmin.moderacion.caso': CASO(0, 'SELF_HARM', false) });
    await screen.findByText('Gana 500 USD al día');
    await userEvent.click(screen.getByRole('radio', { name: /Ocultar/ }));
    expect(screen.queryByRole('checkbox', { name: /Cuenta como falta/ })).not.toBeInTheDocument();
    expect(screen.getByText(/nunca cuenta como falta/)).toBeInTheDocument();
  });

  it('si el servidor dice que hace falta el dueño, lo explica sin sacar de la consola', async () => {
    window.location.hash = '#/moderacion/POST.p1';
    montar({ 'consolaAdmin.moderacion.cola': COLA, 'consolaAdmin.moderacion.caso': CASO(0), 'consolaAdmin.moderacion.decidir': falla('functions/failed-precondition') });
    await screen.findByText('Gana 500 USD al día');
    await userEvent.click(screen.getByRole('radio', { name: /Mantener/ }));
    await userEvent.type(screen.getByRole('textbox', { name: /Motivo/ }), 'No incumple nada');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar decisión' }));
    expect(await screen.findByText('Esta decisión suspendería la cuenta: necesita al dueño.')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Secciones' })).toBeInTheDocument();
  });
});

describe('Cuentas y comunidad', () => {
  const CUENTA = {
    encontrada: true, uid: 'demoC001', numeroDeCuenta: '286152885700', formatoNumero: '12',
    entidades: [{ secuencia: 1, tipo: 'real', id: 'ent_r' }, { secuencia: 3, tipo: 'pagina', id: 'ent_p', nombre: 'Café Miraflores' }],
    perfilReal: { id: 'demoC001' }, vinculo: { protegido: true }, billetera: { numero: '286152885700', saldo: 1100 },
    cuenta: { estado: 'ACTIVE' },
  };

  it('por número con ·: viajan solo los dígitos, y se ven la cuenta, el Real y las Páginas; nunca el Weë', async () => {
    window.location.hash = '#/cuentas';
    const { invocar } = montar({ 'accountsAdmin.buscar': CUENTA });
    await userEvent.type(await screen.findByLabelText('Número de cuenta, @usuario o uid'), '2861 5288 57·00');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText('Saldo: 1100 Credits')).toBeInTheDocument();
    expect(invocar).toHaveBeenCalledWith('accountsAdmin', { numeroDeCuenta: '286152885700', action: 'buscar' });
    expect(screen.getByText('2861 5288 57·01')).toBeInTheDocument();
    expect(screen.getByText('2861 5288 57·03')).toBeInTheDocument();
    expect(screen.queryByText('2861 5288 57·02')).not.toBeInTheDocument();
    expect(screen.getByText('Otras caras: protegido')).toBeInTheDocument();
  });

  it('una cara Weë por @usuario: la revelación exige motivo y explicación, y la pide el dueño', async () => {
    window.location.hash = '#/cuentas';
    const { invocar } = montar({
      'accountsAdmin.perfil': { perfil: { id: 'ent_w', tipo: 'wee', nombre: 'Lobo', usuario: 'lobo' } },
      'consolaAdmin.cuentas.revelarVinculo': { numeroDeCuenta: '286152885700', entidades: [{ secuencia: 1, tipo: 'real' }, { secuencia: 2, tipo: 'wee' }], correlationId: 'adm_r' },
    });
    await userEvent.type(await screen.findByLabelText('Número de cuenta, @usuario o uid'), '@lobo');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(invocar).toHaveBeenCalledWith('accountsAdmin', { usuario: 'lobo', action: 'perfil' });
    await userEvent.click(await screen.findByRole('button', { name: 'Revelar la cuenta (dueño)' }));
    const enviar = screen.getByRole('button', { name: 'Revelar y dejar constancia' });
    expect(enviar).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('Motivo'), 'peticion-legal');
    await userEvent.type(screen.getByLabelText(/Explicación/), 'Oficio de fiscalía n.º 123');
    await userEvent.click(enviar);
    expect(await screen.findByText('2861 5288 57·02')).toBeInTheDocument();
    expect(invocar).toHaveBeenCalledWith('consolaAdmin', { perfilId: 'ent_w', motivo: 'peticion-legal', detalle: 'Oficio de fiscalía n.º 123', action: 'cuentas.revelarVinculo' });
  });

  it('idiomas por país: destaca lo llamativo (en Perú con la app en inglés)', async () => {
    window.location.hash = '#/comunidad';
    montar({ 'consolaAdmin.comunidad.resumen': {
      cuentas: { total: 150, altasHoy: 3, altas7d: 20, altas30d: 90 }, perfiles: { reales: 150, wee: 60 }, econtacts: { aceptados: 200, pendientes: 5 },
      paises: { items: [{ pais: 'PE', cuentas: 60 }], sinPais: 0 },
      idiomas: { items: [{ locale: 'es-PE', usuarios: 50 }, { locale: 'en-US', usuarios: 4 }], sinIdioma: 6, catalogo: ['es-PE', 'en-US', 'pt-BR'], sinUsuarios: ['pt-BR'] },
      paisIdioma: { items: [{ pais: 'PE', locale: 'es-PE', usuarios: 50 }, { pais: 'PE', locale: 'en-US', usuarios: 4 }] },
    } });
    expect(await screen.findByText(/4 en Perú usan Weë en inglés/)).toBeInTheDocument();
    expect(screen.getByText('1 de los 3 idiomas de la app todavía no los usa nadie')).toBeInTheDocument();
  });
});

describe('agregados y límites', () => {
  it('Comunidad sin estadísticas calculadas: lo dice y el dueño puede lanzar el cálculo', async () => {
    window.location.hash = '#/comunidad';
    let calculado = false;
    const { invocar } = montar({
      'consolaAdmin.comunidad.resumen': () => (calculado ? { estadisticas: { existe: true, calculadoEn: ahora }, cuentas: { total: 9 } } : { estadisticas: { existe: false } }),
      'consolaAdmin.comunidad.recalcular': () => { calculado = true; return { dias: 30 }; },
    });
    expect(await screen.findByText('Las cifras aún no se han calculado')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Recalcular ahora' }));
    expect(await screen.findByText(/Cifras calculadas/)).toBeInTheDocument();
    expect(invocar).toHaveBeenCalledWith('consolaAdmin', { action: 'comunidad.recalcular' });
  });

  it('la revelación con el límite del día agotado lo explica', async () => {
    window.location.hash = '#/cuentas';
    montar({
      'accountsAdmin.perfil': { perfil: { id: 'ent_w', tipo: 'wee', nombre: 'Lobo', usuario: 'lobo' } },
      'consolaAdmin.cuentas.revelarVinculo': falla('functions/resource-exhausted', 'limite-de-revelaciones'),
    });
    await userEvent.type(await screen.findByLabelText('Número de cuenta, @usuario o uid'), '@lobo');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Revelar la cuenta (dueño)' }));
    await userEvent.selectOptions(screen.getByLabelText('Motivo'), 'seguridad');
    await userEvent.type(screen.getByLabelText(/Explicación/), 'Cuenta comprometida, verificación');
    await userEvent.click(screen.getByRole('button', { name: 'Revelar y dejar constancia' }));
    expect(await screen.findByText(/límite de revelaciones de hoy/)).toBeInTheDocument();
  });
});

describe('Dinero e IA', () => {
  it('compras del mes por proveedor y ningún texto de «no se puede comprar»', async () => {
    window.location.hash = '#/dinero';
    montar({ 'consolaAdmin.dinero.resumen': {
      totales: { vendidos: 10000, gastados: 4000, reembolsados: 50, enCirculacion: 6000, ingresosUsd: 100, existe: true },
      reservadas: { cantidad: 2, credits: 30, colgadas: 1 }, serie: [],
      compras: { porProveedor: [{ proveedor: 'google', compras: 3, credits: 1500, usd: 15 }, { proveedor: 'mercadopago', compras: 1, credits: 500, usd: 5 }], total: { compras: 4, credits: 2000, usd: 20 } },
      suscripciones: { disponible: false },
    } });
    expect(await screen.findByText('Google Play')).toBeInTheDocument();
    expect(screen.getByText('Mercado Pago')).toBeInTheDocument();
    expect(screen.getByText('Apple')).toBeInTheDocument();
    expect(screen.getByText(/1 reserva\(s\) de Credits/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/no se puede comprar/i);
  });

  it('gasto de IA: proyección de la factura y saldo sin conectar con lo que hace falta; Anthropic preparado', async () => {
    window.location.hash = '#/gasto';
    const saldo = (requiere: string[]) => ({ estado: 'sin-conectar', disponibleUsd: null, requiere });
    montar({ 'consolaAdmin.ia.gasto': {
      mes: '2026-11', diasDelMes: 30, diasTranscurridos: 15,
      proveedores: [
        { id: 'byteplus', nombre: 'BytePlus', llamadas: 10, fallos: 1, usd: 50, usdEnRiesgo: 0, proyeccionUsd: 100, serie: [], saldo: saldo(['byteplus.akSk']) },
        { id: 'google', nombre: 'Google Gemini', llamadas: 100, fallos: 0, usd: 10, usdEnRiesgo: 0, proyeccionUsd: 20, serie: [], saldo: saldo(['google.billingBudget']) },
        { id: 'anthropic', nombre: 'Anthropic (Claude Haiku)', llamadas: 0, fallos: 0, usd: 0, usdEnRiesgo: 0, proyeccionUsd: 0, serie: [], saldo: saldo(['anthropic.adminKey']), preparado: true },
      ],
      total: { usd: 60, usdEnRiesgo: 0, proyeccionUsd: 120, llamadas: 110 }, porCapacidad: [],
    } });
    expect(await screen.findByRole('heading', { name: 'BytePlus' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Anthropic (Claude Haiku)' })).toBeInTheDocument();
    expect(screen.getByText('Preparado')).toBeInTheDocument();
    expect(screen.getAllByText('Sin conectar')).toHaveLength(3);
    expect(screen.getByText('Un par AK/SK de BytePlus con permiso solo de facturación')).toBeInTheDocument();
    expect(screen.getAllByText(/120,00/).length).toBeGreaterThan(0);
  });
});

describe('cliente: lo nuevo no sale mal formado', () => {
  it('una decisión sin motivo o con un caso raro no llega al servidor', async () => {
    const invocar = vi.fn(async () => ({}));
    const cliente = crearCliente(invocar);
    await expect(cliente.llamar('consolaAdmin.moderacion.decidir', { casoId: 'POST.p1', decision: 'retirar', motivo: 'no' })).rejects.toMatchObject({ tipo: 'argumento' });
    await expect(cliente.llamar('consolaAdmin.moderacion.caso', { casoId: '../users/x' })).rejects.toMatchObject({ tipo: 'argumento' });
    await expect(cliente.llamar('consolaAdmin.cuentas.revelarVinculo', { perfilId: 'ent_1', motivo: 'peticion-legal', detalle: 'corto' })).rejects.toMatchObject({ tipo: 'argumento' });
    expect(invocar).not.toHaveBeenCalled();
  });
});

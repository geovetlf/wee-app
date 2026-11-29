import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { crearCliente } from '../api/cliente';
import type { ServicioDeSesion, UsuarioDeSesion } from '../auth/sesion';

/*
 * ACCESO CON GOOGLE (decisión del dueño, 2026-11-29): en un proyecto real solo Google; la contraseña solo en la demo.
 * Quién entra lo decide el servidor: una cuenta sin acceso sale con la sesión cerrada y el aviso. Las acciones sensibles
 * se confirman con la ventana de Google, no con una contraseña.
 */
const DUENA: UsuarioDeSesion = { uid: 'duena1', email: null };
const TODO = ['moderation.read', 'moderation.review', 'moderation.content.remove', 'moderation.identity.read', 'accounts.read'];
const falla = (code: string, motivo?: string) => Object.assign(new Error('interno'), { code, ...(motivo ? { details: { motivo } } : {}) });

const sesionDe = (extra: Partial<ServicioDeSesion>, usuario: UsuarioDeSesion | null = null) => {
  let avisar: (u: UsuarioDeSesion | null) => void = () => undefined;
  const sesion: ServicioDeSesion = {
    observar: (cb) => { avisar = cb; cb(usuario); return () => undefined; },
    entrar: vi.fn(async () => undefined),
    salir: vi.fn(async () => { avisar(null); }),
    ...extra,
  };
  return { sesion, avisar: (u: UsuarioDeSesion | null) => avisar(u) };
};

beforeEach(() => { window.location.hash = ''; });
afterEach(() => cleanup());

describe('pantalla de acceso', () => {
  it('en un proyecto real solo ofrece Google: ni correo ni contraseña', async () => {
    const entrarConGoogle = vi.fn(async () => undefined);
    const { sesion } = sesionDe({ metodos: ['google'], entrarConGoogle });
    render(<App servicios={{ cliente: crearCliente(vi.fn()), sesion }} idiomaInicial="es" />);
    await userEvent.click(await screen.findByRole('button', { name: /Entrar con Google/ }));
    expect(entrarConGoogle).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Correo')).not.toBeInTheDocument();
  });

  it('en la demo (emulador demo-*) Google y, aparte, correo y contraseña', async () => {
    const { sesion } = sesionDe({ metodos: ['google', 'clave'], entrarConGoogle: vi.fn() });
    render(<App servicios={{ cliente: crearCliente(vi.fn()), sesion }} idiomaInicial="es" />);
    expect(await screen.findByRole('button', { name: /Entrar con Google/ })).toBeInTheDocument();
    expect(screen.getByText(/solo en la demo local/)).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
  });

  it('cerrar la ventana de Google no es un error', async () => {
    const { sesion } = sesionDe({ metodos: ['google'], entrarConGoogle: vi.fn(async () => { throw new Error('auth/popup-closed-by-user'); }) });
    render(<App servicios={{ cliente: crearCliente(vi.fn()), sesion }} idiomaInicial="es" />);
    await userEvent.click(await screen.findByRole('button', { name: /Entrar con Google/ }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('el servidor decide quién entra', () => {
  it('una cuenta de Google sin acceso: sesión cerrada y «Esta cuenta no tiene acceso», sin menú ni datos', async () => {
    const { sesion } = sesionDe({ metodos: ['google'], entrarConGoogle: vi.fn() }, DUENA);
    const invocar = vi.fn(async () => { throw falla('functions/permission-denied', 'sin-acceso'); });
    render(<App servicios={{ cliente: crearCliente(invocar), sesion }} idiomaInicial="es" />);
    expect(await screen.findByText(/Esta cuenta no tiene acceso/)).toBeInTheDocument();
    expect(sesion.salir).toHaveBeenCalled();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(invocar).toHaveBeenCalledTimes(1);
  });

  it('acción sensible con una sesión de Google: se confirma con la ventana de Google y se repite una vez', async () => {
    window.location.hash = '#/cuentas';
    const reautenticarConGoogle = vi.fn(async () => undefined);
    const reautenticar = vi.fn(async () => undefined);
    const { sesion } = sesionDe({ metodos: ['google'], proveedor: () => 'google', reautenticarConGoogle, reautenticar }, DUENA);
    let n = 0;
    const invocar = vi.fn(async (callable: string, d: Record<string, unknown>) => {
      if (callable === 'opsAdmin' && d.action === 'quienSoy') return { rol: 'owner', permisos: TODO };
      if (d.action === 'perfil') return { perfil: { id: 'ent_w', tipo: 'wee', nombre: 'Lobo', usuario: 'lobo' } };
      if (d.action === 'cuentas.revelarVinculo') {
        if (++n === 1) throw falla('functions/failed-precondition', 'reautenticar');
        return { numeroDeCuenta: '286152885700', entidades: [{ secuencia: 2, tipo: 'wee' }], correlationId: 'adm_g' };
      }
      return {};
    });
    render(<App servicios={{ cliente: crearCliente(invocar), sesion }} idiomaInicial="es" />);
    await userEvent.type(await screen.findByLabelText('Número de cuenta, @usuario o uid'), '@lobo');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Revelar la cuenta (dueño)' }));
    await userEvent.selectOptions(screen.getByLabelText('Motivo'), 'peticion-legal');
    await userEvent.type(screen.getByLabelText(/Explicación/), 'Oficio de fiscalía n.º 9');
    await userEvent.click(screen.getByRole('button', { name: 'Revelar y dejar constancia' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar con Google' }));
    expect(await screen.findByText('2861 5288 57·02')).toBeInTheDocument();
    expect(reautenticarConGoogle).toHaveBeenCalledTimes(1);
    expect(reautenticar).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument();
    await act(async () => { await Promise.resolve(); });
  });
});

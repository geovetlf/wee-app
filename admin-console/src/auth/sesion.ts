/** Lo que la consola necesita de la sesión. Firebase Auth lo cumple en `firebase.ts`; las pruebas, con un doble. */
export interface UsuarioDeSesion {
  uid: string;
  email: string | null;
}

/** Cómo se entra. En un proyecto real, SOLO Google (decisión del dueño, 2026-11-28); la contraseña solo en el emulador demo-*. */
export type MetodoDeAcceso = 'google' | 'clave';

export interface ServicioDeSesion {
  /** Los métodos que ofrece la pantalla de acceso. Sin declarar = solo contraseña (los dobles de las pruebas antiguas). */
  metodos?: readonly MetodoDeAcceso[];
  /** Google: ventana emergente y, si el navegador la bloquea o es un móvil, redirección. */
  entrarConGoogle?(): Promise<void>;
  /** Con qué se entró en esta sesión: decide cómo se reautentica una acción sensible. */
  proveedor?(): MetodoDeAcceso | null;
  /** Reautenticación de una acción sensible con la misma cuenta de Google (ventana emergente). */
  reautenticarConGoogle?(): Promise<void>;
  /** Avisa ya con el estado actual y luego en cada cambio. Devuelve cómo dejar de observar. */
  observar(alCambiar: (usuario: UsuarioDeSesion | null) => void): () => void;
  /** Rechaza con un Error cuyo mensaje es el código de Auth (`auth/invalid-credential`…). */
  entrar(email: string, clave: string): Promise<void>;
  salir(): Promise<void>;
  /**
   * Vuelve a pedir la contraseña de la sesión abierta (acciones sensibles: revelar, retirar, suspender). El servidor
   * comprueba que la autenticación es reciente; el segundo factor lo añadirá Identity Platform.
   */
  reautenticar?(clave: string): Promise<void>;
}

export type ErrorDeInicioDeSesion = 'credenciales' | 'correo' | 'demasiados' | 'red' | 'cancelado' | 'otro';

/** El código de Auth, reducido a lo que se le dice a la persona (sin distinguir «no existe» de «clave mala»). */
export const clasificarErrorDeInicio = (error: unknown): ErrorDeInicioDeSesion => {
  const codigo = error instanceof Error ? error.message : '';
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/user-disabled'].includes(codigo)) return 'credenciales';
  if (codigo === 'auth/invalid-email') return 'correo';
  if (codigo === 'auth/too-many-requests') return 'demasiados';
  if (codigo === 'auth/network-request-failed') return 'red';
  if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'].includes(codigo)) return 'cancelado';
  return 'otro';
};

export interface FaltasDelFormulario {
  correo?: 'vacio' | 'formato';
  clave?: 'vacia';
}

/** Lo que se puede decir sin preguntar al servidor. De la contraseña solo si falta: sus reglas no se le enseñan a nadie. */
export const validarAcceso = (email: string, clave: string): FaltasDelFormulario => ({
  ...(email === '' ? { correo: 'vacio' as const } : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? {} : { correo: 'formato' as const }),
  ...(clave === '' ? { clave: 'vacia' as const } : {}),
});

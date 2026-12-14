/*
 * LA CARA ACTIVA SOBREVIVE A CERRAR LA APP (decisión del dueño, 2026-12-14).
 *
 * Al cerrar y abrir Weë la persona sigue dentro de su sesión (Firebase Auth la guarda: AsyncStorage en el teléfono,
 * el almacén del navegador en la web; `config/firebase.ts`) y con la cara que tenía puesta: el Perfil Real o uno de
 * sus Perfiles Weë. Aquí vive SOLO la lógica pura, sin React ni módulos nativos, para que la ejecuten las pruebas:
 *
 *   · `claveDeCara(cuenta)`: la cara se guarda POR CUENTA. Otra cuenta en el mismo aparato lee la suya, nunca esta.
 *   · `caraAlArrancar(guardada, alterEgos)`: lo guardado solo vale si es un alter ego que la cuenta TODAVÍA tiene
 *     (los alter egos los da el servidor). Si no —retirado, de otra cuenta, basura, nada guardado—, el Perfil Real.
 *   · `temaDeArranque`: el tema con el que se pinta el PRIMER fotograma, antes de que lleguen los perfiles, para que
 *     quien cerró con su Perfil Weë (app oscura) no vea un fogonazo claro. Va atado a la cuenta: si al llegar la
 *     sesión es otra, o no hay sesión, manda el perfil (TemaDelPerfil) y el tema se corrige.
 *
 * Todo es una COMODIDAD del aparato, no un dato: si el almacén falla, se sigue con el Perfil Real y el tema claro.
 */

/** Lo mínimo de un almacén clave-valor asíncrono: AsyncStorage en la app; un doble en las pruebas. */
export interface AlmacenDeCara {
  getItem(clave: string): Promise<string | null>;
  setItem(clave: string, valor: string): Promise<void>;
  removeItem(clave: string): Promise<void>;
}

/** El valor guardado cuando la cara puesta es el Perfil Real. */
export const CARA_REAL = 'real';

export const claveDeCara = (cuenta: string): string => `wee.caraActiva.v1.${cuenta}`;

/**
 * La cara con la que arranca la cuenta: el id del alter ego guardado si la cuenta lo sigue teniendo; si no, `null`
 * (= el Perfil Real).
 */
export const caraAlArrancar = (guardada: string | null | undefined, alterEgos: ReadonlyArray<{ uid?: string | null }>): string | null => {
  if (!guardada || guardada === CARA_REAL) return null;
  return alterEgos.some((a) => !!a.uid && a.uid === guardada) ? guardada : null;
};

export const leerCaraGuardada = async (almacen: AlmacenDeCara, cuenta: string): Promise<string | null> => {
  try {
    return await almacen.getItem(claveDeCara(cuenta));
  } catch {
    return null;
  }
};

/** `alterEgo` = el id del alter ego puesto, o `null` con el Perfil Real. */
export const guardarCara = (almacen: AlmacenDeCara, cuenta: string, alterEgo: string | null): void => {
  try {
    void almacen.setItem(claveDeCara(cuenta), alterEgo ?? CARA_REAL).catch(() => undefined);
  } catch {
    /* Sin almacén local: no se recuerda, nada más. */
  }
};

/* ── El tema del primer fotograma ─────────────────────────────────────────────────────────────────────────────── */

export type ModoDeArranque = 'light' | 'dark';

export const CLAVE_TEMA_DE_ARRANQUE = 'wee.temaDeArranque.v1';

/** Lo guardado → el modo del primer fotograma. Cualquier cosa rara, claro. */
export const modoDeArranque = (crudo: string | null | undefined): { cuenta: string | null; modo: ModoDeArranque } => {
  try {
    const v = crudo ? JSON.parse(crudo) : null;
    if (v && typeof v.cuenta === 'string' && v.modo === 'dark') return { cuenta: v.cuenta, modo: 'dark' };
  } catch {
    /* basura: claro */
  }
  return { cuenta: null, modo: 'light' };
};

export const leerTemaDeArranque = async (almacen: AlmacenDeCara): Promise<{ cuenta: string | null; modo: ModoDeArranque }> => {
  try {
    return modoDeArranque(await almacen.getItem(CLAVE_TEMA_DE_ARRANQUE));
  } catch {
    return { cuenta: null, modo: 'light' };
  }
};

/** Se apunta cada vez que el tema sigue al perfil. Sin sesión se borra: la próxima vez se arranca claro. */
export const apuntarTemaDeArranque = (almacen: AlmacenDeCara, cuenta: string | null, modo: ModoDeArranque): void => {
  try {
    const p = cuenta ? almacen.setItem(CLAVE_TEMA_DE_ARRANQUE, JSON.stringify({ cuenta, modo })) : almacen.removeItem(CLAVE_TEMA_DE_ARRANQUE);
    void p.catch(() => undefined);
  } catch {
    /* idem */
  }
};

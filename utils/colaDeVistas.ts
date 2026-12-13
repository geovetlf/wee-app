/**
 * LA COLA DE VISTAS (auditoría correctiva 2026-11-29, A2): lógica pura, sin Firebase, para poder probarla.
 *
 * Una vista ya no es una escritura sobre el documento del post —un post viral eran miles por segundo sobre UN
 * documento, y cualquiera podía sumar las que quisiera—. La app apunta aquí lo que se vio y, cada cierto tiempo o al
 * llenarse, manda UN lote a `postViewBatches` (firestore.rules); el servidor (`agregarVistas`) cuenta una vista por
 * cuenta y publicación en cada pasada y la suma de una vez.
 *
 *   · cada publicación cuenta UNA vez por sesión de la app (volver a pasar por ella no suma);
 *   · un lote lleva 100 ids como mucho, sin repetidos (lo mismo que exige la regla);
 *   · solo ids con forma de id de Firestore: lo demás (una vista previa, un id raro) no viaja.
 */
export const MAXIMO_POR_LOTE = 100;
const FORMA_DE_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface ColaDeVistas {
  /** Apunta una vista; contesta si el lote ya está lleno y conviene mandarlo. */
  apuntar(postId: string): boolean;
  /** Saca el siguiente lote (hasta 100 ids) para mandarlo; vacío si no hay nada. */
  sacarLote(): string[];
  /** Devuelve un lote que no se pudo mandar (se reintenta en el siguiente envío, sin duplicar). */
  devolver(lote: readonly string[]): void;
  pendientes(): number;
}

export const crearColaDeVistas = (): ColaDeVistas => {
  const vistasEnLaSesion = new Set<string>();
  let pendientes: string[] = [];
  return {
    apuntar(postId) {
      if (typeof postId !== 'string' || !FORMA_DE_ID.test(postId) || vistasEnLaSesion.has(postId)) return false;
      vistasEnLaSesion.add(postId);
      pendientes.push(postId);
      return pendientes.length >= MAXIMO_POR_LOTE;
    },
    sacarLote() {
      const lote = pendientes.slice(0, MAXIMO_POR_LOTE);
      pendientes = pendientes.slice(MAXIMO_POR_LOTE);
      return lote;
    },
    devolver(lote) {
      const ya = new Set(pendientes);
      pendientes = [...lote.filter((id) => !ya.has(id)), ...pendientes];
    },
    pendientes: () => pendientes.length,
  };
};

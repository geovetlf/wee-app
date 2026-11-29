import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { esPublicacionOcultable, ocultasService } from '../services/ocultasService';

/**
 * LAS PUBLICACIONES QUE LA CUENTA NO QUIERE VER, compartidas por toda la app (el mismo patrón que `useBloqueados`): una
 * sola suscripción a Firestore por sesión, y cada tarjeta pregunta al mismo conjunto en memoria.
 *
 * Dos preguntas distintas:
 *  - `estaOculta(id)`: la cuenta la ocultó, ahora o antes.
 *  - `ocultaAhora(id)`: la ocultó EN ESTA SESIÓN. Esa no desaparece sin más: en su sitio queda el aviso con
 *    «Deshacer», para que un toque equivocado se arregle al momento. Las que se ocultaron antes ya no se pintan.
 */
type Oyente = (ids: string[]) => void;

let uidActual: string | null = null;
let ocultas: string[] = [];
const ocultadasEnLaSesion = new Set<string>();
let soltar: (() => void) | null = null;
const oyentes = new Set<Oyente>();

const avisar = () => oyentes.forEach((o) => o(ocultas));

const asegurarSuscripcion = (uid: string | null) => {
  if (uid === uidActual) return;
  if (soltar) { soltar(); soltar = null; }
  uidActual = uid;
  ocultas = [];
  ocultadasEnLaSesion.clear();
  avisar();
  if (!uid) return;
  soltar = ocultasService.suscribir(uid, (ids) => { ocultas = ids; avisar(); });
};

export const useOcultas = () => {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [ids, setIds] = useState<string[]>(ocultas);

  useEffect(() => {
    asegurarSuscripcion(uid);
    oyentes.add(setIds);
    setIds(ocultas);
    return () => { oyentes.delete(setIds); };
  }, [uid]);

  const estaOculta = useCallback((postId?: string | null) => !!postId && ids.includes(postId), [ids]);
  const ocultaAhora = useCallback((postId?: string | null) => !!postId && ids.includes(postId) && ocultadasEnLaSesion.has(postId), [ids]);
  /** Lo que un muro o el visor de Weëls deja fuera: lo oculto de antes. Lo de esta sesión se queda, con su «Deshacer». */
  const debeQuitarse = useCallback((postId?: string | null) => !!postId && ids.includes(postId) && !ocultadasEnLaSesion.has(postId), [ids]);

  /** Oculta o vuelve a mostrar. Optimista: la suscripción corrige si Firestore contesta otra cosa. Lanza si falla. */
  const cambiar = useCallback(async (postId: string, ocultar: boolean) => {
    if (!uid || !esPublicacionOcultable(postId)) return;
    const antes = ocultas;
    if (ocultar) ocultadasEnLaSesion.add(postId);
    ocultas = ocultar ? [postId, ...antes.filter((i) => i !== postId)] : antes.filter((i) => i !== postId);
    avisar();
    try {
      if (ocultar) await ocultasService.ocultar(uid, postId);
      else await ocultasService.mostrar(uid, postId);
    } catch (error) {
      ocultas = antes;
      avisar();
      throw error;
    }
  }, [uid]);

  return {
    estaOculta,
    ocultaAhora,
    debeQuitarse,
    ocultar: (postId: string) => cambiar(postId, true),
    mostrar: (postId: string) => cambiar(postId, false),
    conSesion: !!uid,
  };
};

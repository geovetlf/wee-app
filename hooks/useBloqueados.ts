import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { bloqueadosService, esIdentidadBloqueable } from '../services/bloqueadosService';

/**
 * LOS BLOQUEADOS DE LA CUENTA, compartidos por toda la app (el mismo patrón que `useBookmarks`): una sola suscripción
 * a Firestore por sesión, y cada tarjeta, comentario o conversación pregunta al mismo conjunto en memoria.
 */
type Oyente = (ids: string[]) => void;

let uidActual: string | null = null;
let bloqueados: string[] = [];
let soltar: (() => void) | null = null;
const oyentes = new Set<Oyente>();

const avisar = () => oyentes.forEach((o) => o(bloqueados));

const asegurarSuscripcion = (uid: string | null) => {
  if (uid === uidActual) return;
  if (soltar) { soltar(); soltar = null; }
  uidActual = uid;
  bloqueados = [];
  avisar();
  if (!uid) return;
  soltar = bloqueadosService.suscribir(uid, (ids) => { bloqueados = ids; avisar(); });
};

export const useBloqueados = () => {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [ids, setIds] = useState<string[]>(bloqueados);

  useEffect(() => {
    asegurarSuscripcion(uid);
    oyentes.add(setIds);
    setIds(bloqueados);
    return () => { oyentes.delete(setIds); };
  }, [uid]);

  const estaBloqueado = useCallback((identidad?: string | null) => !!identidad && ids.includes(identidad), [ids]);

  /** Bloquea o desbloquea. Optimista: la suscripción corrige si Firestore contesta otra cosa. Lanza si falla. */
  const cambiar = useCallback(async (identidad: string, bloquear: boolean) => {
    if (!uid || !esIdentidadBloqueable(identidad) || identidad === uid) return;
    const antes = bloqueados;
    bloqueados = bloquear ? [identidad, ...antes.filter((i) => i !== identidad)] : antes.filter((i) => i !== identidad);
    avisar();
    try {
      if (bloquear) await bloqueadosService.bloquear(uid, identidad);
      else await bloqueadosService.desbloquear(uid, identidad);
    } catch (error) {
      bloqueados = antes;
      avisar();
      throw error;
    }
  }, [uid]);

  return {
    bloqueados: ids,
    estaBloqueado,
    bloquear: (identidad: string) => cambiar(identidad, true),
    desbloquear: (identidad: string) => cambiar(identidad, false),
    conSesion: !!uid,
  };
};

/**
 * ¿Es esta identidad una de MIS caras? El Perfil Real, el Perfil Weë o cualquiera de los alter egos de la cuenta. Lo
 * propio no se denuncia ni se bloquea. Se LEE del contexto; nada se compone a partir de un prefijo.
 */
export const useEsCaraPropia = () => {
  const { user } = useAuth();
  const { userProfile, realProfile, weeProfile, alterEgos = [] } = useUserProfile();
  return useCallback(
    (identidad?: string | null) => !!identidad && (
      [user?.uid, userProfile?.uid, realProfile?.uid, weeProfile?.uid, userProfile?.entityId, realProfile?.entityId, weeProfile?.entityId]
        .filter(Boolean).includes(identidad)
      || alterEgos.some((a) => a.uid === identidad || a.entityId === identidad)
    ),
    [user?.uid, userProfile?.uid, realProfile?.uid, weeProfile?.uid, userProfile?.entityId, realProfile?.entityId, weeProfile?.entityId, alterEgos],
  );
};

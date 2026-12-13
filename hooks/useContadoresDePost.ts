import { useEffect, useState } from 'react';
import { leerFragmentos } from '../services/contadoresService';
import { CampoFragmentado, SumaDeFragmentos, totalDe, yaSumados } from '../utils/contadoresFragmentados';

/**
 * UN CONTADOR DE UNA PUBLICACIÓN PARA ENSEÑAR: lo del post más sus fragmentos (ronda 2 de la auditoría correctiva, A-5).
 *
 * Para los números que no tienen su propio hook optimista (los comentarios). Las reacciones las suma `useVote` y los
 * reposts `useReposts`, con la misma lectura (cacheada: una por publicación aunque la pidan tres hooks). Si la
 * publicación ya viene sumada del muro (`contadoresSumados`), no lee nada.
 */
export function useContadorDePost(post: ({ id?: string } & Record<string, any>) | null | undefined, campo: CampoFragmentado): number {
  const postId = post?.id;
  const sumados = yaSumados(post);
  const [suma, setSuma] = useState<{ postId: string; suma: SumaDeFragmentos } | null>(null);

  useEffect(() => {
    let vivo = true;
    if (postId && !sumados) {
      leerFragmentos(postId).then((s) => {
        if (vivo && s) setSuma({ postId, suma: s });
      });
    }
    return () => {
      vivo = false;
    };
  }, [postId, sumados]);

  return totalDe(post, campo, !sumados && suma && suma.postId === postId ? suma.suma : null);
}

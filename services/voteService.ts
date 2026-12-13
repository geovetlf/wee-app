import { Post } from './firestoreService';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  updateDoc,
  query,
  where,
  increment,
  Timestamp,
  writeBatch,
  onSnapshot,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { invalidarContadores, leerFragmentos } from './contadoresService';
import { sumarFragmentos, totalDe } from '../utils/contadoresFragmentados';

// Tipos para votación
/*
 * Las reacciones de una PUBLICACIÓN: «de acuerdo», «en desacuerdo» (que ya no se pinta, pero sus votos guardados siguen contando)
 * y, desde 2026-11-16, Fuego y Risa. Los votos de COMENTARIOS siguen siendo solo agree/disagree (las reglas no admiten otra cosa ahí).
 */
export type VoteType = 'agree' | 'disagree' | 'fire' | 'laugh';
export type CommentVoteType = 'agree' | 'disagree';

/** Contador de la publicación que mueve cada tipo de voto (las reglas solo admiten estos cuatro). */
export const CONTADOR_DE_VOTO: Record<VoteType, 'agreementCount' | 'disagreementCount' | 'fireCount' | 'laughCount'> = {
  agree: 'agreementCount',
  disagree: 'disagreementCount',
  fire: 'fireCount',
  laugh: 'laughCount',
};

export interface Vote {
  id?: string;
  postId: string;
  userId: string; // userId del votante
  type: VoteType;
  createdAt: Timestamp;
}

export interface VoteStats {
  agreementCount: number;
  disagreementCount: number;
  fireCount?: number;
  laughCount?: number;
  totalVotes: number;
  agreementPercentage: number; // 0-100
  userVote: VoteType | null;
}

// Servicio de votación
export const voteService = {
  // Generar ID único para el voto (evita duplicados)
  getVoteId: (postId: string, userId: string): string => {
    return `${userId}_${postId}`;
  },

  /*
   * VOTAR ES ESCRIBIR SOLO EL VOTO (ronda 2 de la auditoría correctiva, A-5). Antes el voto iba en un lote con un
   * `increment` sobre `posts/{id}`: un post viral recibía una escritura por voto sobre UN documento (contención,
   * `ABORTED`, «no se pudo votar»). Ahora el contador lo mueve el servidor al ver el voto (`alEscribirVoto`, a un
   * fragmento de `posts/{id}/contadores`) y la app enseña el número al momento de forma optimista (`useVote`).
   */
  vote: async (postId: string, userId: string, type: VoteType): Promise<void> => {
    try {
      const voteRef = doc(db, 'votes', voteService.getVoteId(postId, userId));
      const existingVote = await getDoc(voteRef);

      if (existingVote.exists()) {
        // Mismo voto, no hacer nada; si es otro, se cambia el tipo (el servidor mueve los dos contadores).
        if ((existingVote.data().type as VoteType) === type) return;
        await updateDoc(voteRef, { type, createdAt: Timestamp.now() });
      } else {
        await setDoc(voteRef, { postId, userId, type, createdAt: Timestamp.now() });
      }
      invalidarContadores(postId);
    } catch (error) {
      console.error('Error voting:', error);
      throw error;
    }
  },

  // Votar "de acuerdo"
  voteAgree: async (postId: string, userId: string): Promise<void> => {
    return voteService.vote(postId, userId, 'agree');
  },

  // Votar "en desacuerdo"
  voteDisagree: async (postId: string, userId: string): Promise<void> => {
    return voteService.vote(postId, userId, 'disagree');
  },

  // Eliminar voto (el servidor resta su contador al ver que se quitó)
  removeVote: async (postId: string, userId: string): Promise<void> => {
    try {
      const voteRef = doc(db, 'votes', voteService.getVoteId(postId, userId));
      const existingVote = await getDoc(voteRef);
      if (!existingVote.exists()) return; // No hay voto que eliminar
      await deleteDoc(voteRef);
      invalidarContadores(postId);
    } catch (error) {
      console.error('Error removing vote:', error);
      throw error;
    }
  },

  // Obtener voto del usuario para un post
  getUserVote: async (postId: string, userId: string): Promise<VoteType | null> => {
    try {
      const voteId = voteService.getVoteId(postId, userId);
      const voteRef = doc(db, 'votes', voteId);
      const voteSnap = await getDoc(voteRef);

      if (!voteSnap.exists()) {
        return null;
      }

      return voteSnap.data().type as VoteType;
    } catch (error) {
      console.error('Error getting user vote:', error);
      return null;
    }
  },

  // Calcular porcentaje de acuerdo
  getAgreementPercentage: (agreementCount: number, disagreementCount: number): number => {
    const total = agreementCount + disagreementCount;
    if (total === 0) return 0;
    return Math.round((agreementCount / total) * 100);
  },

  // Formatear porcentaje para mostrar
  formatAgreementText: (agreementCount: number, disagreementCount: number): string => {
    const total = agreementCount + disagreementCount;
    if (total === 0) {
      return 'Sé el primero en opinar';
    }
    const percentage = voteService.getAgreementPercentage(agreementCount, disagreementCount);
    return `${percentage}% de acuerdo`;
  },

  // Obtener estadísticas completas de votación para un post
  getVoteStats: async (postId: string, userId?: string): Promise<VoteStats> => {
    try {
      const postRef = doc(db, 'posts', postId);
      const postSnap = await getDoc(postRef);

      if (!postSnap.exists()) {
        return {
          agreementCount: 0,
          disagreementCount: 0,
          totalVotes: 0,
          agreementPercentage: 0,
          userVote: null,
        };
      }

      // Lo del post (lo acumulado antes de los fragmentos) más sus fragmentos (A-5).
      const postData = postSnap.data();
      const suma = await leerFragmentos(postId);
      const agreementCount = totalDe(postData, 'agreementCount', suma);
      const disagreementCount = totalDe(postData, 'disagreementCount', suma);
      const fireCount = totalDe(postData, 'fireCount', suma);
      const laughCount = totalDe(postData, 'laughCount', suma);
      const totalVotes = agreementCount + disagreementCount;
      const agreementPercentage = voteService.getAgreementPercentage(agreementCount, disagreementCount);

      let userVote: VoteType | null = null;
      if (userId) {
        userVote = await voteService.getUserVote(postId, userId);
      }

      return {
        agreementCount,
        disagreementCount,
        fireCount,
        laughCount,
        totalVotes,
        agreementPercentage,
        userVote,
      };
    } catch (error) {
      console.error('Error getting vote stats:', error);
      return {
        agreementCount: 0,
        disagreementCount: 0,
        totalVotes: 0,
        agreementPercentage: 0,
        userVote: null,
      };
    }
  },

  // Suscribirse a cambios en los votos de un post (tiempo real): el post (lo de antes) y sus fragmentos (A-5).
  subscribeToVoteStats: (
    postId: string,
    userId: string | undefined,
    callback: (stats: VoteStats) => void
  ): (() => void) => {
    let postData: Record<string, unknown> | null = null;
    let suma: ReturnType<typeof sumarFragmentos> | null = null;
    let vivo = true;

    const emitir = async () => {
      if (!postData) {
        callback({ agreementCount: 0, disagreementCount: 0, totalVotes: 0, agreementPercentage: 0, userVote: null });
        return;
      }
      const agreementCount = totalDe(postData, 'agreementCount', suma);
      const disagreementCount = totalDe(postData, 'disagreementCount', suma);
      const userVote = userId ? await voteService.getUserVote(postId, userId) : null;
      if (!vivo) return;
      callback({
        agreementCount,
        disagreementCount,
        fireCount: totalDe(postData, 'fireCount', suma),
        laughCount: totalDe(postData, 'laughCount', suma),
        totalVotes: agreementCount + disagreementCount,
        agreementPercentage: voteService.getAgreementPercentage(agreementCount, disagreementCount),
        userVote,
      });
    };

    const dejarPost = onSnapshot(doc(db, 'posts', postId), (snapshot) => {
      postData = snapshot.exists() ? (snapshot.data() as Record<string, unknown>) : null;
      void emitir();
    });
    const dejarFragmentos = onSnapshot(collection(db, 'posts', postId, 'contadores'), (snap) => {
      suma = sumarFragmentos(snap.docs.map((d) => d.data()));
      void emitir();
    });
    return () => {
      vivo = false;
      dejarPost();
      dejarFragmentos();
    };
  },

  /**
   * Qué votó esta persona en un comentario, si es que votó.
   *
   * El identificador del voto es determinista —`comment_<uid>_<comentario>`—, así
   * que se lee de un tirón sin consultar nada. Es la lectura que le faltaba a
   * `voteOnComment`: sin ella los pulgares se pintan igual hayas votado o no.
   */
  getUserCommentVote: async (commentId: string, userId: string): Promise<CommentVoteType | null> => {
    try {
      const voteSnap = await getDoc(doc(db, 'commentVotes', `comment_${userId}_${commentId}`));
      return voteSnap.exists() ? (voteSnap.data().type as CommentVoteType) : null;
    } catch (error) {
      console.error('Error getting user comment vote:', error);
      return null;
    }
  },

  // Votar en un comentario (misma lógica pero para comentarios)
  voteOnComment: async (commentId: string, userId: string, type: CommentVoteType): Promise<void> => {
    try {
      const voteId = `comment_${userId}_${commentId}`;
      const voteRef = doc(db, 'commentVotes', voteId);
      const commentRef = doc(db, 'comments', commentId);

      const existingVote = await getDoc(voteRef);
      const batch = writeBatch(db);

      if (existingVote.exists()) {
        const oldType = existingVote.data().type as VoteType;

        if (oldType === type) return;

        if (oldType === 'agree') {
          batch.update(commentRef, {
            agreementCount: increment(-1),
            disagreementCount: increment(1),
          });
        } else {
          batch.update(commentRef, {
            agreementCount: increment(1),
            disagreementCount: increment(-1),
          });
        }

        batch.update(voteRef, {
          type,
          createdAt: Timestamp.now(),
        });
      } else {
        batch.set(voteRef, {
          commentId,
          userId,
          type,
          createdAt: Timestamp.now(),
        });

        if (type === 'agree') {
          batch.update(commentRef, {
            agreementCount: increment(1),
          });
        } else {
          batch.update(commentRef, {
            disagreementCount: increment(1),
          });
        }
      }

      await batch.commit();
    } catch (error) {
      console.error('Error voting on comment:', error);
      throw error;
    }
  },

  // Toggle voto (si ya votó lo mismo, quita el voto; si votó diferente, cambia)
  toggleVote: async (postId: string, userId: string, type: VoteType): Promise<VoteType | null> => {
    try {
      const currentVote = await voteService.getUserVote(postId, userId);

      if (currentVote === type) {
        // Quitar voto
        await voteService.removeVote(postId, userId);
        return null;
      } else {
        // Agregar o cambiar voto
        await voteService.vote(postId, userId, type);
        return type;
      }
    } catch (error) {
      console.error('Error toggling vote:', error);
      throw error;
    }
  },

  // Obtener todos los posts donde el usuario votó "agree" (para tab de Likes en perfil)
  getUserAgreedPosts: async (userId: string, limitCount = 50): Promise<any[]> => {
    try {
      const votesRef = collection(db, 'votes');
      const q = query(
        votesRef,
        where('userId', '==', userId),
        where('type', '==', 'agree')
      );

      const querySnapshot = await getDocs(q);
      const postIds: string[] = [];

      querySnapshot.forEach((docSnap) => {
        const vote = docSnap.data() as Vote;
        postIds.push(vote.postId);
      });

      if (postIds.length === 0) {
        return [];
      }

      // Obtener los posts completos
      const postsPromises = postIds.slice(0, limitCount).map(async (postId) => {
        const postRef = doc(db, 'posts', postId);
        const postDoc = await getDoc(postRef);

        if (postDoc.exists()) {
          return { id: postDoc.id, ...(postDoc.data() as object) } as Post;
        }
        return null;
      });

      const posts = await Promise.all(postsPromises);

      // Filtrar posts que no existen (fueron eliminados) y ordenar por fecha
      return posts
        .filter(post => post !== null)
        .sort((a, b) => {
          const dateA = a.createdAt?.toDate?.() || new Date(0);
          const dateB = b.createdAt?.toDate?.() || new Date(0);
          return dateB.getTime() - dateA.getTime();
        });
    } catch (error) {
      console.error('Error getting user agreed posts:', error);
      return [];
    }
  },
};

export default voteService;

import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';

/**
 * «NO QUIERO VER ESTO» (2026-11-28 · docs/MODERATION.md § 3).
 *
 * Ocultar una publicación NO es denunciarla: no llega a moderación, no cuenta como señal y no se le avisa a nadie. Solo
 * deja de verse para esta cuenta. Por eso es lo mismo que los bloqueados, pero de una publicación: la lista es PRIVADA y
 * de la CUENTA —`users/{uid de la sesión}/hiddenPosts/{postId}`—, con cualquiera de sus dos caras, y solo su dueño la
 * lee y la escribe (`firestore.rules`). Cada documento es el id de la publicación y la fecha, nada más.
 *
 * Se deshace con «Deshacer», en el mismo sitio y al momento.
 */
const FORMA_DE_ID = /^[A-Za-z0-9_-]{1,128}$/;

const referencia = (uid: string, postId: string) => doc(db, 'users', uid, 'hiddenPosts', postId);

export const esPublicacionOcultable = (postId: unknown): postId is string =>
  typeof postId === 'string' && FORMA_DE_ID.test(postId);

export const ocultasService = {
  ocultar: (uid: string, postId: string) =>
    setDoc(referencia(uid, postId), { postId, createdAt: serverTimestamp() }),

  mostrar: (uid: string, postId: string) => deleteDoc(referencia(uid, postId)),

  /** Las publicaciones ocultas por la cuenta, en tiempo real. Si no se puede leer, ninguna (se reintenta al reabrir). */
  suscribir: (uid: string, alCambiar: (ids: string[]) => void) =>
    onSnapshot(
      collection(db, 'users', uid, 'hiddenPosts'),
      (snap) => alCambiar(snap.docs.map((d) => d.id)),
      () => alCambiar([]),
    ),
};

import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';

/**
 * BLOQUEADOS (pauta 1.2 de Apple: bloquear a quien publica).
 *
 * La lista es PRIVADA y de la CUENTA: vive en `users/{uid de la sesión}/blockedUsers/{identidad}` y solo su dueño la
 * lee y la escribe (`firestore.rules`). Así, bloquear con el Perfil Real o con el Perfil Weë es lo mismo: una persona
 * con dos caras es una persona.
 *
 * Cada documento es la IDENTIDAD bloqueada —el `uid` del perfil que firma lo que se ve (`post.userId`,
 * `comment.userId`, el otro participante de WeeTalk)—. No se deduce ni se busca la cuenta que hay detrás: eso
 * rompería la separación entre las dos caras de esa persona frente a terceros. Se bloquea la cara que se ve.
 *
 * Bloquear OCULTA en el cliente: el muro, los Weëls, los comentarios y WeeTalk dejan de enseñar a esa identidad. No se
 * le avisa, no se borra nada suyo y se deshace con «Desbloquear».
 */
const FORMA_DE_IDENTIDAD = /^[A-Za-z0-9_-]{1,128}$/;

const referencia = (uid: string, identidad: string) => doc(db, 'users', uid, 'blockedUsers', identidad);

export const esIdentidadBloqueable = (identidad: unknown): identidad is string =>
  typeof identidad === 'string' && FORMA_DE_IDENTIDAD.test(identidad);

export const bloqueadosService = {
  bloquear: (uid: string, identidad: string) =>
    setDoc(referencia(uid, identidad), { blockedId: identidad, createdAt: serverTimestamp() }),

  desbloquear: (uid: string, identidad: string) => deleteDoc(referencia(uid, identidad)),

  /** Las identidades bloqueadas por la cuenta, en tiempo real. Si no se puede leer, ninguna (y se vuelve a intentar al reabrir). */
  suscribir: (uid: string, alCambiar: (identidades: string[]) => void) =>
    onSnapshot(
      collection(db, 'users', uid, 'blockedUsers'),
      (snap) => alCambiar(snap.docs.map((d) => d.id)),
      () => alCambiar([]),
    ),
};

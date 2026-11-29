import { AppState } from 'react-native';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { crearColaDeVistas } from '../utils/colaDeVistas';

/**
 * LAS VISTAS VAN POR LOTES (auditoría correctiva 2026-11-29, A2).
 *
 * Antes cada tarjeta escribía `views: increment(1)` en el documento del post: un post viral recibía miles de
 * escrituras por segundo sobre UN documento (contención, reintentos, latencia) y cualquiera podía sumar vistas en
 * bucle. Ahora la app apunta lo visto en una cola (`utils/colaDeVistas.ts`, una vez por publicación y sesión) y
 * manda UN documento a `postViewBatches` cada 20 s, al llenarse (50) o al irse la app a segundo plano. El servidor
 * (`agregarVistas`, functions/src/social/contadores.ts) los suma a `posts.views` cada 5 minutos y los borra.
 *
 * Sin sesión no se manda nada (la regla lo exige). Si un envío falla, el lote vuelve a la cola y sale en el
 * siguiente; perder una vista no es un error que haya que enseñar a nadie.
 */
const PLAZO_MS = 20_000;
const cola = crearColaDeVistas();
let reloj: ReturnType<typeof setTimeout> | null = null;
let escuchando = false;

const mandar = async (): Promise<void> => {
  if (reloj) { clearTimeout(reloj); reloj = null; }
  const uid = auth?.currentUser?.uid;
  if (!uid || !db) return;
  for (let lote = cola.sacarLote(); lote.length > 0; lote = cola.sacarLote()) {
    try {
      await addDoc(collection(db, 'postViewBatches'), { uid, postIds: lote, createdAt: serverTimestamp() });
    } catch (error) {
      cola.devolver(lote);
      console.warn('No se pudieron mandar las vistas; se reintentará:', error);
      return;
    }
  }
};

const escucharSegundoPlano = () => {
  if (escuchando) return;
  escuchando = true;
  try {
    AppState.addEventListener('change', (estado) => { if (estado !== 'active') void mandar(); });
  } catch {
    /* Sin AppState (pruebas, entornos raros): el reloj basta. */
  }
};

export const vistasService = {
  /** Apunta que esta sesión vio la publicación. No escribe en el post. */
  apuntar(postId: string): void {
    escucharSegundoPlano();
    const lleno = cola.apuntar(postId);
    if (lleno) { void mandar(); return; }
    if (!reloj && cola.pendientes() > 0) reloj = setTimeout(() => { void mandar(); }, PLAZO_MS);
  },
  /** Manda ya lo pendiente (al cerrar sesión, por ejemplo). */
  mandarYa: mandar,
};

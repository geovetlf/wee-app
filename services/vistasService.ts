import { AppState } from 'react-native';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { crearColaDeVistas } from '../utils/colaDeVistas';

/**
 * LAS VISTAS VAN POR LOTES (auditoría correctiva 2026-11-29, A2).
 *
 * Antes cada tarjeta escribía `views: increment(1)` en el documento del post: un post viral recibía miles de
 * escrituras por segundo sobre UN documento (contención, reintentos, latencia) y cualquiera podía sumar vistas en
 * bucle. Ahora la app apunta lo visto en una cola (`utils/colaDeVistas.ts`, una vez por publicación y sesión) y
 * manda UN documento a `postViewBatches` cada 60 s, al llenarse (100) o al irse la app a segundo plano. El servidor
 * (`agregarVistas`, functions/src/social/contadores.ts) los suma a `posts.views` cada minuto y los borra.
 *
 * Sin sesión no se manda nada (la regla lo exige). Si un envío falla, el lote vuelve a la cola y sale en el
 * siguiente; perder una vista no es un error que haya que enseñar a nadie.
 *
 * Ronda 2 de la auditoría correctiva (M-1): el lote va a `postViewBatches/<uid>_<ranura>`, con diez ranuras (0-9)
 * que se van turnando. La regla solo deja CREAR esas diez y nunca reescribirlas, así que una cuenta no puede llenar la
 * cola; si la ranura sigue ocupada (el servidor aún no la ha vaciado), se prueba la siguiente y, si tampoco, el lote
 * vuelve a la cola para el próximo envío. El servidor vacía la cola cada minuto.
 *
 * Cierre de M-1: lotes más grandes y menos frecuentes (hasta 100 ids, uno por minuto como mucho, antes 50 cada 20 s):
 * cada documento de la cola lleva más vistas, y la misma pasada del servidor atiende a unas tres veces más personas
 * (capacidad y cuándo cambiar de modelo: functions/src/social/contadores.ts, «Vistas por lotes»).
 */
const PLAZO_MS = 60_000;
export const RANURAS_DE_VISTAS = 10;
/** Cuántas ranuras se prueban en un mismo envío antes de dejarlo para el siguiente. */
const INTENTOS_POR_ENVIO = 3;
const cola = crearColaDeVistas();
let reloj: ReturnType<typeof setTimeout> | null = null;
let escuchando = false;
let ranura = Math.floor(Math.random() * RANURAS_DE_VISTAS);

/** El id del lote: el uid de la sesión y una de sus diez ranuras (firestore.rules, `ranuraDeVistas`). */
export const idDelLoteDeVistas = (uid: string, n: number): string => `${uid}_${((n % RANURAS_DE_VISTAS) + RANURAS_DE_VISTAS) % RANURAS_DE_VISTAS}`;

const mandarLote = async (uid: string, lote: string[]): Promise<boolean> => {
  for (let intento = 0; intento < INTENTOS_POR_ENVIO; intento++) {
    const id = idDelLoteDeVistas(uid, ranura);
    ranura = (ranura + 1) % RANURAS_DE_VISTAS;
    try {
      await setDoc(doc(db, 'postViewBatches', id), { uid, postIds: lote, createdAt: serverTimestamp() });
      return true;
    } catch {
      /* Ranura ocupada (o sin red): se prueba la siguiente. */
    }
  }
  return false;
};

const mandar = async (): Promise<void> => {
  if (reloj) { clearTimeout(reloj); reloj = null; }
  const uid = auth?.currentUser?.uid;
  if (!uid || !db) return;
  for (let lote = cola.sacarLote(); lote.length > 0; lote = cola.sacarLote()) {
    if (!(await mandarLote(uid, lote))) {
      cola.devolver(lote);
      console.warn('No se pudieron mandar las vistas; se reintentará.');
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

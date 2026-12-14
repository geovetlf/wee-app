/*
 * «SUGERENCIAS PARA TI» — DE DÓNDE SALEN LAS CANDIDATAS (cabezal A, decisión del dueño del 2026-11-29).
 *
 * Las reglas viven en utils/sugerencias.ts y las vigila functions/test/sugerencias-privacidad.test.mjs. Aquí solo se
 * leen datos PÚBLICOS y se descartan:
 *
 *  · Personas: perfiles públicos (`publicProfiles`, la copia con lista blanca: `users` solo lo lee su dueño desde el
 *    cierre de users) del MISMO tipo que la cara puesta (Real → `profileType == 'real'`; Weë → el valor guardado del
 *    Perfil Weë), los más recientes (índice `profileType + createdAt`). De cada perfil se copian solo nombre, foto y su
 *    referencia pública: el vínculo con la cuenta no se lee ni se guarda. Las comunidades de OTRA persona no son
 *    públicas (`joinedCommunities` no está en la lista blanca y los miembros de una comunidad no se leen desde el
 *    cliente), así que ya no se cruzan aquí: si el dueño quiere esa señal, la calcula el servidor.
 *  · Una cara Weë sin referencia de entidad no se sugiere: su `uid` lleva la cuenta dentro (utils/identidadPublica.ts).
 *  · Páginas: las publicadas (`pages.status == 'published'`), lo único que las reglas dejan consultar.
 *  · «No me interesa»: `sugerenciasDescartadas/{cara}__{objetivo}`, uno por cara; solo lo lee y lo escribe esa cara
 *    (firestore.rules). Caduca a los 90 días.
 */
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, Timestamp, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { referenciaDelataLaCuenta, referenciaPublicaDe } from '../utils/identidadPublica';
import { Candidata, TipoDeCara, hastaDelDescarte } from '../utils/sugerencias';
import { pagesService } from './pagesService';

/** Lo que `profileType` guarda para cada cara (el valor heredado del Perfil Weë no se renombra sin migración). */
const VALOR_DEL_TIPO: Record<TipoDeCara, string> = { real: 'real', wee: 'hidi' };
const COLECCION_DESCARTES = 'sugerenciasDescartadas';
/** La cara pública de cada perfil (functions/src/identity/perfilPublico.ts). `users` ya no se lista. */
const COLECCION_PERFILES_PUBLICOS = 'publicProfiles';
const CANDIDATAS_POR_CONSULTA = 25;

const idDelDescarte = (cara: string, objetivo: string) => `${cara}__${objetivo}`;

const aCandidata = (datos: Record<string, unknown>, tipo: TipoDeCara): Candidata | null => {
  const uid = typeof datos.uid === 'string' ? datos.uid : undefined;
  const ref = referenciaPublicaDe({ uid, entityId: typeof datos.entityId === 'string' ? datos.entityId : undefined });
  if (!ref) return null;
  if (tipo === 'wee' && referenciaDelataLaCuenta(ref)) return null;
  const nombre = typeof datos.displayName === 'string' && datos.displayName ? datos.displayName : typeof datos.username === 'string' ? datos.username : '';
  if (!nombre) return null;
  const foto = typeof datos.photoURLThumbnail === 'string' ? datos.photoURLThumbnail : typeof datos.photoURL === 'string' ? datos.photoURL : undefined;
  const creada = datos.createdAt as { toMillis?: () => number } | undefined;
  return {
    id: ref,
    uid: uid && uid !== ref ? uid : undefined,
    clase: 'persona',
    tipo,
    nombre,
    foto,
    comunidades: Array.isArray(datos.joinedCommunities) ? (datos.joinedCommunities as unknown[]).filter((c): c is string => typeof c === 'string') : [],
    creadaMs: creada?.toMillis?.(),
  };
};

export const sugerenciasService = {
  /** Personas del MISMO tipo que la cara puesta, de su copia pública (las más recientes). */
  personas: async (tipo: TipoDeCara): Promise<Candidata[]> => {
    const base = collection(db, COLECCION_PERFILES_PUBLICOS);
    const q = query(base, where('profileType', '==', VALOR_DEL_TIPO[tipo]), orderBy('createdAt', 'desc'), limit(CANDIDATAS_POR_CONSULTA));
    const snap = await getDocs(q);
    return snap.docs.map((d) => aCandidata(d.data() as Record<string, unknown>, tipo)).filter((c): c is Candidata => !!c);
  },

  /** Páginas publicadas. La referencia de quien la presenta viaja solo para poder excluir las tuyas. */
  paginas: async (): Promise<Candidata[]> => {
    const paginas = await pagesService.publicadas(10);
    return paginas.map((p) => ({ id: p.id, clase: 'pagina' as const, nombre: p.name, foto: p.logoURL || undefined, presentadaPor: p.presenterRef || undefined }));
  },

  /**
   * Lo TUYO que nunca se te sugiere, aunque la cara que lo presenta no esté cargada en este momento: tus Páginas (son de
   * la cuenta, las mismas desde cualquiera de tus caras) y la referencia de la cara que presenta cada una. Solo sirve
   * para EXCLUIR; es la lectura que las reglas ya dejan hacer a la cuenta dueña (pagesService.mias).
   */
  propias: async (cuentaDeLaSesion: string): Promise<string[]> => {
    const mias = await pagesService.mias(cuentaDeLaSesion);
    return mias.flatMap((p) => [p.id, p.presenterRef]).filter((x): x is string => typeof x === 'string' && x.length > 0);
  },

  /** Los «No me interesa» vigentes de ESTA cara: id → hasta cuándo (ms). */
  descartadas: async (cara: string): Promise<Record<string, number>> => {
    const snap = await getDocs(query(collection(db, COLECCION_DESCARTES), where('identidad', '==', cara)));
    const salida: Record<string, number> = {};
    snap.docs.forEach((d) => {
      const datos = d.data() as { objetivo?: string; hasta?: { toMillis?: () => number } };
      if (datos.objetivo) salida[datos.objetivo] = datos.hasta?.toMillis?.() ?? 0;
    });
    return salida;
  },

  /** «No me interesa»: 90 días sin volver a sugerirla a ESTA cara. */
  descartar: async (cara: string, objetivo: string): Promise<number> => {
    const hasta = hastaDelDescarte(Date.now());
    await setDoc(doc(db, COLECCION_DESCARTES, idDelDescarte(cara, objetivo)), {
      identidad: cara,
      objetivo,
      hasta: Timestamp.fromMillis(hasta),
      creadoEn: serverTimestamp(),
    });
    return hasta;
  },
};

export default sugerenciasService;

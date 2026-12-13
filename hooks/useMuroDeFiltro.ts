/*
 * EL MURO DE LAS PESTAÑAS «ËCONTACTS/ẄCONTACTS» Y «COMUNIDADES» (cabezal A, decisión del dueño del 2026-11-29).
 *
 * «Para ti» sigue siendo el muro general de siempre (`getMuroGeneralPaginado`) y lo cargan las portadas como antes. Las
 * otras dos pestañas leen el MISMO `posts`, acotado a una lista de la CARA PUESTA y de nadie más:
 *
 *  · contactos → las conexiones aceptadas de la cara activa (`econtactService.misContactos(identidad)`), y sus
 *    publicaciones (`userId in …`);
 *  · comunidades → las comunidades de la cara activa (`joinedCommunities` de su perfil), y sus publicaciones
 *    (`communityId in …`).
 *
 * Al cambiar de cara se vacía y se vuelve a pedir: nunca se mezcla la agenda de una cara con la de la otra. La
 * paginación es por lotes con cursor (utils/muroPorLotes.ts, docs/MURO-FILTROS.md).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentSnapshot } from 'firebase/firestore';
import { postsService, Post } from '../services/firestoreService';
import { econtactService } from '../services/econtactService';
import type { FiltroDeInicio } from '../components/inicio/PestanasDeInicio';

type EstadoDeLotes = { lotes: string[][]; cursores: (DocumentSnapshot | null)[]; agotados: boolean[] };

const POR_TANDA = 20;

export const useMuroDeFiltro = (filtro: FiltroDeInicio, identidad: string | null, comunidadesDeLaCara: readonly string[]) => {
  const [posts, setPosts] = useState<Post[]>([]);
  const [cargando, setCargando] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [hayMas, setHayMas] = useState(false);
  const estado = useRef<EstadoDeLotes | undefined>(undefined);
  const lista = useRef<string[]>([]);
  /* Cada carga lleva su vuelta: si cambias de pestaña o de cara a mitad, la respuesta vieja no pisa la nueva. */
  const vuelta = useRef(0);
  const clave = `${filtro}|${identidad ?? ''}|${comunidadesDeLaCara.join(',')}`;

  const recargar = useCallback(async () => {
    const mia = ++vuelta.current;
    estado.current = undefined;
    setPosts([]);
    setHayMas(false);
    if (filtro === 'paraTi' || !identidad) return;
    setCargando(true);
    try {
      lista.current = filtro === 'contactos' ? await econtactService.misContactos(identidad) : [...comunidadesDeLaCara];
      const campo = filtro === 'contactos' ? 'userId' : 'communityId';
      const pagina = await postsService.getMuroDeListaPaginado(campo, lista.current, POR_TANDA);
      if (mia !== vuelta.current) return;
      estado.current = pagina.estado;
      setPosts(pagina.visibles);
      setHayMas(pagina.hayMas);
    } catch (error) {
      if (mia === vuelta.current) console.error('Error cargando el muro de la pestaña:', error);
    } finally {
      if (mia === vuelta.current) setCargando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  const cargarMas = useCallback(async () => {
    if (filtro === 'paraTi' || cargando || cargandoMas || !hayMas || !estado.current) return;
    const mia = vuelta.current;
    setCargandoMas(true);
    try {
      const campo = filtro === 'contactos' ? 'userId' : 'communityId';
      const pagina = await postsService.getMuroDeListaPaginado(campo, lista.current, POR_TANDA, estado.current);
      if (mia !== vuelta.current) return;
      estado.current = pagina.estado;
      setPosts((previas) => [...previas, ...pagina.visibles.filter((p) => !previas.some((q) => q.id === p.id))]);
      setHayMas(pagina.hayMas);
    } catch (error) {
      console.error('Error cargando más del muro de la pestaña:', error);
    } finally {
      setCargandoMas(false);
    }
  }, [filtro, cargando, cargandoMas, hayMas]);

  useEffect(() => {
    recargar();
  }, [recargar]);

  return { posts, cargando, cargandoMas, hayMas, cargarMas, recargar };
};

export default useMuroDeFiltro;

/*
 * «SUGERENCIAS PARA TI» de la CARA PUESTA (cabezal A, decisión del dueño del 2026-11-29).
 *
 * Todo lo que entra al cálculo es de la cara activa: sus contactos, sus comunidades, sus descartes. Tus otras caras solo
 * se usan para EXCLUIRLAS (utils/sugerencias.ts). Al cambiar de cara se recalcula desde cero; lo calculado se recuerda
 * por cara durante la sesión para no volver a leer en cada pintado.
 */
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useIdentidadActiva } from './useEContact';
import { econtactService } from '../services/econtactService';
import { communityService } from '../services/communityService';
import { sugerenciasService } from '../services/sugerenciasService';
import { misCaras } from '../utils/misCaras';
import { filtrarSugerencias, Sugerencia } from '../utils/sugerencias';

/** Por cara, lo ya calculado en esta sesión. */
const recordadas = new Map<string, { sugerencias: Sugerencia[]; comunidades: Record<string, string> }>();

export const useSugerencias = (activas: boolean) => {
  const { user } = useAuth();
  const { userProfile, realProfile, weeProfile, alterEgos } = useUserProfile();
  const { identidad, tipo } = useIdentidadActiva();
  /*
   * TUS CARAS, CON TODOS SUS NOMBRES, SOLO PARA EXCLUIRLAS. Una cara se conoce hacia fuera por su referencia de entidad
   * (`ent_…`), no por su uid: sin esto, una Página que presenta tu Perfil Weë (presenterRef = su entidad) se le sugería a
   * tu Perfil Real, que es justo el vínculo que no puede verse.
   */
  const caras = [realProfile, weeProfile, userProfile, ...(Array.isArray(alterEgos) ? alterEgos : [])] as ({ uid?: string; entityId?: string } | null | undefined)[];
  const referenciasDeMisCaras = caras.flatMap((c) => [c?.uid, c?.entityId]).filter((x): x is string => typeof x === 'string' && x.length > 0);
  const claveDeMisCaras = [...new Set(referenciasDeMisCaras)].sort().join(',');
  const comunidadesDeLaCara: string[] = Array.isArray(userProfile?.joinedCommunities) ? userProfile!.joinedCommunities : [];
  const claveComunidades = comunidadesDeLaCara.join(',');
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([]);
  const [nombresDeComunidades, setNombres] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!activas || !user || !identidad || !tipo) {
      setSugerencias([]);
      return;
    }
    const ya = recordadas.get(identidad);
    if (ya) {
      setSugerencias(ya.sugerencias);
      setNombres(ya.comunidades);
      return;
    }
    let vigente = true;
    (async () => {
      try {
        const [personas, paginas, contactos, descartadas, propias] = await Promise.all([
          sugerenciasService.personas(tipo, comunidadesDeLaCara).catch(() => []),
          sugerenciasService.paginas().catch(() => []),
          econtactService.misContactos(identidad).catch(() => [] as string[]),
          sugerenciasService.descartadas(identidad).catch(() => ({} as Record<string, number>)),
          sugerenciasService.propias(user.uid).catch(() => [] as string[]),
        ]);
        const lista = filtrarSugerencias([...personas, ...paginas], {
          caraActiva: identidad,
          tipoActiva: tipo,
          /* Solo para EXCLUIR: tus caras con todos sus nombres, y tus Páginas y las caras que las presentan (aunque esa cara aún no esté cargada aquí). */
          misCaras: [...misCaras(user.uid), ...referenciasDeMisCaras, ...propias],
          contactos,
          comunidadesDeLaCara,
          descartadas,
          ahora: Date.now(),
        });
        /* El nombre de las comunidades del motivo («Popular en …»): solo las de esta cara que salen en la lista. */
        const ids = [...new Set(lista.map((s) => (s.motivo.clave === 'home.suggestionPopularIn' ? s.motivo.comunidad : '')).filter(Boolean))];
        const nombres: Record<string, string> = {};
        await Promise.all(ids.map(async (id) => {
          const c = await communityService.getCommunityById(id).catch(() => null);
          if (c?.name) nombres[id] = c.name;
        }));
        if (!vigente) return;
        recordadas.set(identidad, { sugerencias: lista, comunidades: nombres });
        setSugerencias(lista);
        setNombres(nombres);
      } catch (error) {
        console.error('Error calculando sugerencias:', error);
      }
    })();
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activas, user?.uid, identidad, tipo, claveComunidades, claveDeMisCaras]);

  /** «No me interesa»: sale al instante y se apunta 90 días para esta cara. */
  const descartar = useCallback(async (objetivo: string) => {
    if (!identidad) return;
    setSugerencias((previas) => {
      const quedan = previas.filter((s) => s.id !== objetivo);
      const ya = recordadas.get(identidad);
      if (ya) recordadas.set(identidad, { ...ya, sugerencias: quedan });
      return quedan;
    });
    try {
      await sugerenciasService.descartar(identidad, objetivo);
    } catch (error) {
      console.error('No se pudo guardar «No me interesa»:', error);
    }
  }, [identidad]);

  return { sugerencias, nombresDeComunidades, descartar };
};

export default useSugerencias;

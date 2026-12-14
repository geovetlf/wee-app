import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { apuntarTemaDeArranque } from '../utils/caraActiva';

/**
 * EL TEMA SALE DEL PERFIL, EN UN SOLO SITIO. No pinta nada.
 *
 * Perfil Real = app clara; Perfil Weë = app oscura. Siempre. Quien cambia de perfil ya llama a `setThemeMode`, pero el
 * perfil también vuelve a Real por caminos que no pasan por ningún selector —al cerrar sesión estando en el Perfil Weë,
 * `UserProfileContext` lo devuelve a Real— y ahí la app se quedaba oscura. Aquí se sigue al perfil, venga de donde venga.
 *
 * SIN PARPADEO AL ARRANCAR (decisión del dueño, 2026-12-14): la app arranca con el tema de la cara con la que se cerró
 * (`App.tsx` lo lee de `utils/caraActiva.ts` antes del primer fotograma). Mientras la sesión y los perfiles de la
 * cuenta no han llegado, aquí NO se toca el tema: si no, el Perfil Real provisional del arranque pintaría un fotograma
 * claro antes de devolver el Perfil Weë. Cuando llegan, manda el perfil y se apunta para el próximo arranque.
 */
const TemaDelPerfil = () => {
  const { user, loading: cargandoSesion } = useAuth();
  const { activeProfileType, realProfile, loading: cargandoPerfil, error } = useUserProfile();
  const { setThemeMode } = useTheme();
  const decidido = !cargandoSesion && (!user || (!cargandoPerfil && (realProfile?.uid === user.uid || !!error)));
  useEffect(() => {
    if (!decidido) return;
    const modo = activeProfileType === 'hidi' ? 'dark' : 'light';
    setThemeMode(modo);
    apuntarTemaDeArranque(AsyncStorage, user?.uid ?? null, modo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decidido, activeProfileType, user?.uid]);
  return null;
};

export default TemaDelPerfil;

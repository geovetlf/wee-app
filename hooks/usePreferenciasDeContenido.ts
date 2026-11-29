import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useIdioma } from '../contexts/IdiomaContext';
import { NivelDeSeccion, PreferenciasDeContenido, leerPaisElegido, leerPreferencias } from '../utils/preferenciasDeContenido';
import { paisDelAparato, paisEfectivo } from '../utils/paisDeContenido';

/**
 * Guarda el nivel de UNA sección sin suscribirse a nada: lo usa el ⋯ de un titular («Ocultar la sección…», 2026-11-28),
 * donde montar una escucha por tarjeta sería una por cada titular del muro. El mismo documento y la misma forma que
 * `cambiar` de abajo.
 */
export const guardarNivelDeSeccion = (cuenta: string, seccion: string, nivel: NivelDeSeccion) =>
  setDoc(doc(db, 'users', cuenta, 'preferencias', 'contenido'), { secciones: { [seccion]: nivel }, updatedAt: Date.now() }, { merge: true });

/**
 * Las preferencias de secciones de la CUENTA (las mismas con las dos caras): `users/{cuenta}/preferencias/contenido`,
 * que solo lee y escribe su dueño (firestore.rules). Sin sesión, todo «normal».
 */
export const usePreferenciasDeContenido = () => {
  const { user } = useAuth();
  const cuenta = user?.uid ?? null;
  const [prefs, setPrefs] = useState<PreferenciasDeContenido>({});
  const [paisElegido, setPaisElegido] = useState<string | null>(null);
  const [delAparato] = useState<string | null>(() => paisDelAparato());
  /* El país que la persona declaró al registrarse: el último recurso si el aparato no trae región. */
  const { realProfile } = useUserProfile();
  const delRegistro = typeof realProfile?.country === 'string' ? realProfile.country : null;
  /* El idioma de Weë de la persona (el que eligió o el del aparato): los titulares ajenos a su país, en ese idioma. */
  const { locale } = useIdioma();

  useEffect(() => {
    if (!cuenta || !db) { setPrefs({}); setPaisElegido(null); return; }
    return onSnapshot(doc(db, 'users', cuenta, 'preferencias', 'contenido'), (s) => { setPrefs(leerPreferencias(s.data())); setPaisElegido(leerPaisElegido(s.data())); }, () => setPrefs({}));
  }, [cuenta]);

  const cambiar = useCallback(async (seccion: string, nivel: NivelDeSeccion) => {
    if (!cuenta || !db) return;
    setPrefs((p) => ({ ...p, [seccion]: nivel }));
    await guardarNivelDeSeccion(cuenta, seccion, nivel);
  }, [cuenta]);

  /** El país de los titulares elegido a mano; null vuelve al de la región del aparato. */
  const cambiarPais = useCallback(async (pais: string | null) => {
    if (!cuenta || !db) return;
    setPaisElegido(pais);
    await setDoc(doc(db, 'users', cuenta, 'preferencias', 'contenido'), { pais: pais ?? null, updatedAt: Date.now() }, { merge: true });
  }, [cuenta]);

  return { prefs, cambiar, conSesion: !!cuenta, pais: paisEfectivo(paisElegido, delAparato, delRegistro), idioma: locale, paisElegido, delAparato, cambiarPais };
};

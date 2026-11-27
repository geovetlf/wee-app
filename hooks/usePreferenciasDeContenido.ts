import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from '../contexts/AuthContext';
import { NivelDeSeccion, PreferenciasDeContenido, leerPaisElegido, leerPreferencias } from '../utils/preferenciasDeContenido';
import { paisDelAparato, paisEfectivo } from '../utils/paisDeContenido';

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

  useEffect(() => {
    if (!cuenta || !db) { setPrefs({}); setPaisElegido(null); return; }
    return onSnapshot(doc(db, 'users', cuenta, 'preferencias', 'contenido'), (s) => { setPrefs(leerPreferencias(s.data())); setPaisElegido(leerPaisElegido(s.data())); }, () => setPrefs({}));
  }, [cuenta]);

  const cambiar = useCallback(async (seccion: string, nivel: NivelDeSeccion) => {
    if (!cuenta || !db) return;
    setPrefs((p) => ({ ...p, [seccion]: nivel }));
    await setDoc(doc(db, 'users', cuenta, 'preferencias', 'contenido'), { secciones: { [seccion]: nivel }, updatedAt: Date.now() }, { merge: true });
  }, [cuenta]);

  /** El país de los titulares elegido a mano; null vuelve al de la región del aparato. */
  const cambiarPais = useCallback(async (pais: string | null) => {
    if (!cuenta || !db) return;
    setPaisElegido(pais);
    await setDoc(doc(db, 'users', cuenta, 'preferencias', 'contenido'), { pais: pais ?? null, updatedAt: Date.now() }, { merge: true });
  }, [cuenta]);

  return { prefs, cambiar, conSesion: !!cuenta, pais: paisEfectivo(paisElegido, delAparato), paisElegido, delAparato, cambiarPais };
};

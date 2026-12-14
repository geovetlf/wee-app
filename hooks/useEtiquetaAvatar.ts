import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { paisesValidos } from '../utils/etiquetaAvatar';

/**
 * Países donde se ve la etiqueta «Con avatar» (`publicSettings/etiquetaAvatar`). Una sola lectura por sesión,
 * compartida por todas las tarjetas. Si falla o no existe: lista vacía = apagada.
 */
let cache: string[] | null = null;
let pendiente: Promise<string[]> | null = null;

const cargar = (): Promise<string[]> => {
  if (!pendiente) {
    pendiente = getDoc(doc(db, 'publicSettings', 'etiquetaAvatar'))
      .then((s) => (s.exists() ? paisesValidos(s.data()) : []))
      .catch(() => [])
      .then((p) => {
        cache = p;
        return p;
      });
  }
  return pendiente;
};

export function useEtiquetaAvatar(): string[] {
  const [paises, setPaises] = useState<string[]>(cache ?? []);
  useEffect(() => {
    let vivo = true;
    if (cache === null) cargar().then((p) => vivo && setPaises(p));
    return () => {
      vivo = false;
    };
  }, []);
  return paises;
}

/*
 * AVATAR PREPARADO PARA LA CÁMARA EN VIVO.
 *
 * Convierte la URL de la imagen del avatar del Perfil Weë en el formato «avatar preparado» que pinta la cámara
 * (detección en el teléfono + `construirAvatarPreparado`). Todo es local y gratis: ninguna IA, nada sale del teléfono.
 *
 * PROVISIONAL: el formato se calculará y guardará al crear el Perfil Weë (decisión pendiente de dónde). Mientras
 * tanto se calcula la primera vez que hace falta y se guarda en memoria y en AsyncStorage, por URL. Cuando el
 * formato venga ya guardado con el Perfil Weë, este hook se reduce a leerlo y deja de detectar.
 *
 * Nunca lanza: si algo falla, `estado` es 'error' y el compositor graba con la cámara sin filtro.
 */
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  avatarEnVivoDisponible,
  detectarAvatar,
} from '../modules/avatar-en-vivo';
import type { AvatarPreparado } from '../modules/avatar-en-vivo';
import {
  construirAvatarPreparado,
  validarAvatarPreparado,
} from '../modules/avatar-en-vivo/src/prepararAvatar';

export type EstadoAvatarPreparado = 'sin-avatar' | 'preparando' | 'listo' | 'error';

export interface ResultadoAvatarPreparado {
  avatar: AvatarPreparado | null;
  estado: EstadoAvatarPreparado;
}

const PREFIJO_CLAVE = 'avatarPreparado:v2:';

/** Caché de la sesión: evita volver a leer disco o a detectar al reabrir el compositor. */
const enMemoria = new Map<string, AvatarPreparado>();
/** Preparaciones en curso, para que dos montajes seguidos no detecten dos veces la misma imagen. */
const enCurso = new Map<string, Promise<AvatarPreparado | null>>();

async function leerDeDisco(url: string): Promise<AvatarPreparado | null> {
  try {
    const crudo = await AsyncStorage.getItem(PREFIJO_CLAVE + url);
    if (!crudo) return null;
    return validarAvatarPreparado(JSON.parse(crudo));
  } catch {
    return null;
  }
}

async function guardarEnDisco(url: string, avatar: AvatarPreparado): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIJO_CLAVE + url, JSON.stringify(avatar));
  } catch {
    /* Sin disco el avatar funciona igual: solo se recalcula la próxima vez. */
  }
}

async function preparar(url: string): Promise<AvatarPreparado | null> {
  const guardado = enMemoria.get(url);
  if (guardado) return guardado;
  try {
    let avatar = await leerDeDisco(url);
    // Una foto sin cara reconocible («simple») no se pega entera ni se guarda (revisión experta R5): si mejora la
    // detección o la persona cambia la foto, se vuelve a intentar. Las guardadas de antes también se ignoran.
    if (avatar?.tipo === 'simple') avatar = null;
    if (!avatar) {
      const deteccion = await detectarAvatar(url);
      avatar = construirAvatarPreparado(deteccion);
      if (avatar.tipo !== 'simple') await guardarEnDisco(url, avatar);
    }
    if (avatar.tipo !== 'simple') enMemoria.set(url, avatar);
    return avatar;
  } catch {
    return null;
  }
}

function prepararUnaVez(url: string): Promise<AvatarPreparado | null> {
  const previa = enCurso.get(url);
  if (previa) return previa;
  const nueva = preparar(url).finally(() => {
    enCurso.delete(url);
  });
  enCurso.set(url, nueva);
  return nueva;
}

export function useAvatarPreparado(urlAvatar: string | null): ResultadoAvatarPreparado {
  const [resultado, setResultado] = useState<ResultadoAvatarPreparado>(() => {
    if (!urlAvatar || !avatarEnVivoDisponible()) return { avatar: null, estado: 'sin-avatar' };
    const enCache = enMemoria.get(urlAvatar);
    return enCache ? { avatar: enCache, estado: 'listo' } : { avatar: null, estado: 'preparando' };
  });

  useEffect(() => {
    if (!urlAvatar || !avatarEnVivoDisponible()) {
      setResultado({ avatar: null, estado: 'sin-avatar' });
      return;
    }
    const enCache = enMemoria.get(urlAvatar);
    if (enCache) {
      setResultado({ avatar: enCache, estado: 'listo' });
      return;
    }
    let vigente = true;
    setResultado({ avatar: null, estado: 'preparando' });
    prepararUnaVez(urlAvatar).then((avatar) => {
      if (!vigente) return;
      setResultado(avatar ? { avatar, estado: 'listo' } : { avatar: null, estado: 'error' });
    });
    return () => {
      vigente = false;
    };
  }, [urlAvatar]);

  return resultado;
}

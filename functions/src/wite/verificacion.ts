import { createHash } from 'node:crypto';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { env } from '../engine/http';
import { sanitizeForLog } from '../engine/sanitize';
import {
  activosConfigurados, borrarGrupo, crearActivo, crearGrupoVirtual, esperarActivo, iniciarVerificacion, resultadoDeVerificacion,
} from '../engine/providers/byteplusActivos';

/**
 * WITE · VERIFICACIÓN DE PERSONA REAL CON BYTEPLUS (2026-11-26, BytePlus empresarial).
 *
 * Para que Seedance acepte el vídeo de una persona, BytePlus tiene que haberla verificado: UNA prueba de vida suya, en
 * la página de BytePlus, con su consentimiento expreso (reglas de uso de BytePlus: consentimiento activo, sin casillas
 * premarcadas, con registro). Nadie puede hacerla por ella, y Weë no la sustituye con nada propio.
 *
 *   1. `iniciar`: la persona acepta (consentimiento con su versión y su momento) → BytePlus da un enlace (H5) de un uso
 *      → se guarda SOLO la huella del token, nunca el token.
 *   2. La persona hace la prueba en BytePlus, que redirige a `witeVerificacion` (HTTP) con el token → `confirmar`
 *      busca la cuenta por la huella y le pide a BytePlus el resultado: lo único que cuenta es el GRUPO que devuelve
 *      BytePlus, nunca el `resultCode` de la URL (no viene firmado).
 *   3. Cada vídeo de WITE se sube a ESE grupo y se usa como `asset://`; el retrato del personaje, a un grupo virtual.
 *   4. `retirar`: la persona retira su consentimiento → se borran sus grupos en BytePlus y su verificación en Weë.
 *
 * Documento `realPersonVerifications/{cuenta}`: la persona lo LEE (para saber si ya está verificada); solo el servidor
 * escribe (firestore.rules).
 */
/** WITE no habla con proveedores salvo por aquí: si la biblioteca de BytePlus tiene sus llaves AK/SK. */
export { activosConfigurados };
export const COLECCION_VERIFICACIONES = 'realPersonVerifications';
/** La versión del aviso que la persona aceptó (texto en i18n `weels.witeVerify*`). Cambiar el aviso = subirla. */
export const VERSION_DEL_AVISO = '2026-11-26';

const huella = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');
const doc = (accountId: string) => getFirestore().collection(COLECCION_VERIFICACIONES).doc(accountId);

/** Dónde vuelve la persona tras la prueba: la función HTTP `witeVerificacion` (o la que diga `WITE_URL_DE_RETORNO`). */
export const urlDeRetorno = (): string => {
  const fijada = env('WITE_URL_DE_RETORNO');
  if (fijada) return fijada;
  const proyecto = process.env.GCLOUD_PROJECT || JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId || 'get-wee';
  /* En el emulador la redirección es del navegador de la misma máquina, así que 127.0.0.1 sirve. */
  return process.env.FUNCTIONS_EMULATOR === 'true'
    ? `http://127.0.0.1:5001/${proyecto}/us-central1/witeVerificacion`
    : `https://us-central1-${proyecto}.cloudfunctions.net/witeVerificacion`;
};

export type Respuesta = Record<string, unknown>;

export const estadoDeVerificacion = async (accountId: string): Promise<Respuesta> => {
  const d = (await doc(accountId).get()).data();
  return { status: 'OK', disponible: activosConfigurados(), verificada: d?.estado === 'verificada' && typeof d?.groupId === 'string', estado: d?.estado ?? 'ninguna' };
};

export const iniciar = async (accountId: string, crudo: unknown): Promise<Respuesta> => {
  const d = (crudo && typeof crudo === 'object' ? crudo : {}) as Respuesta;
  /* Consentimiento expreso: exactamente `true`, nunca deducido. */
  if (d.consentimiento !== true) return { status: 'REJECTED', reason: 'needs_consent' };
  if (!activosConfigurados()) return { status: 'REJECTED', reason: 'not_available' };
  const locale = typeof d.locale === 'string' ? d.locale.slice(0, 16) : undefined;
  const { bytedToken, h5Link } = await iniciarVerificacion(urlDeRetorno(), locale);
  const at = Date.now();
  await doc(accountId).set({
    accountId, estado: 'pendiente', tokenHash: huella(bytedToken), sesionCreadaEn: at,
    consentimiento: { aceptado: true, version: VERSION_DEL_AVISO, at, procesador: 'BytePlus' },
    updatedAt: at,
  }, { merge: true });
  return { status: 'OK', h5Link };
};

/** La vuelta desde BytePlus. Devuelve si quedó verificada; nunca lanza hacia la página. */
export const confirmar = async (bytedToken: unknown, resultCode: unknown): Promise<'verificada' | 'fallida' | 'desconocida'> => {
  if (typeof bytedToken !== 'string' || bytedToken.length < 8 || bytedToken.length > 512) return 'desconocida';
  const snap = await getFirestore().collection(COLECCION_VERIFICACIONES).where('tokenHash', '==', huella(bytedToken)).limit(1).get();
  const encontrado = snap.docs[0];
  if (!encontrado) return 'desconocida';
  const at = Date.now();
  if (String(resultCode) !== '10000') {
    await encontrado.ref.update({ estado: 'fallida', tokenHash: FieldValue.delete(), updatedAt: at });
    return 'fallida';
  }
  try {
    const groupId = await resultadoDeVerificacion(bytedToken);
    await encontrado.ref.update({ estado: 'verificada', groupId, verificadaEn: at, tokenHash: FieldValue.delete(), updatedAt: at });
    return 'verificada';
  } catch (e) {
    console.error('WITE verificación: BytePlus no dio el grupo', sanitizeForLog(e, 200));
    await encontrado.ref.update({ estado: 'fallida', tokenHash: FieldValue.delete(), updatedAt: at });
    return 'fallida';
  }
};

export const retirar = async (accountId: string): Promise<Respuesta> => {
  const d = (await doc(accountId).get()).data();
  for (const grupo of [d?.groupId, d?.grupoVirtual]) {
    if (typeof grupo === 'string') await borrarGrupo(grupo).catch((e) => console.error('WITE verificación: no se pudo borrar el grupo', sanitizeForLog(e, 200)));
  }
  await doc(accountId).delete();
  return { status: 'OK' };
};

/** El grupo de persona real de la cuenta, si BytePlus la verificó. */
export const grupoDeLaCuenta = async (accountId: string): Promise<string | null> => {
  const d = (await doc(accountId).get()).data();
  return d?.estado === 'verificada' && typeof d.groupId === 'string' ? d.groupId : null;
};

/** El retrato del personaje como activo VIRTUAL (`AIGC`), una vez por retrato: se recuerda por la huella de su URL. */
export const activoVirtualDelPersonaje = async (accountId: string, urlDelRetrato: string, characterId: string): Promise<string> => {
  const ref = doc(accountId);
  const d = (await ref.get()).data() ?? {};
  const clave = huella(urlDelRetrato).slice(0, 32);
  const guardado = (d.activosVirtuales as Record<string, string> | undefined)?.[clave];
  if (guardado) return guardado;
  const grupo = typeof d.grupoVirtual === 'string' ? d.grupoVirtual : await crearGrupoVirtual(`wee-${huella(accountId).slice(0, 16)}`);
  const activo = await esperarActivo(await crearActivo(grupo, urlDelRetrato, 'Image', `personaje-${characterId}`), 120_000);
  await ref.set({ grupoVirtual: grupo, activosVirtuales: { [clave]: activo }, updatedAt: Date.now() }, { merge: true });
  return activo;
};

/**
 * LO QUE NECESITA UN RENDER DE WITE CON SEEDANCE: el vídeo de la persona como activo de SU grupo verificado y el
 * retrato del personaje como activo virtual. Sin la biblioteca configurada, `null` (WITE sigue como antes); sin
 * verificación, el motivo, para que la app le ofrezca verificarse ANTES de cobrar nada.
 */
export const activosParaElVideo = async (
  accountId: string, sourceUrl: string, nombre: string, personaje: { characterId: string; referenciaVisual: string },
): Promise<{ ok: true; video: string; personaje: string } | { ok: false; motivo: string } | null> => {
  if (!activosConfigurados()) return null;
  const grupo = await grupoDeLaCuenta(accountId);
  if (!grupo) return { ok: false, motivo: 'face_not_verified' };
  try {
    const [video, retrato] = await Promise.all([
      crearActivo(grupo, sourceUrl, 'Video', nombre).then((id) => esperarActivo(id)),
      activoVirtualDelPersonaje(accountId, personaje.referenciaVisual, personaje.characterId),
    ]);
    return { ok: true, video, personaje: retrato };
  } catch (e) {
    console.error('WITE: BytePlus no aceptó los activos', sanitizeForLog(e, 200));
    /* Lo típico: la cara del vídeo no es la verificada, o sale más de una persona. */
    return { ok: false, motivo: 'face_not_accepted' };
  }
};

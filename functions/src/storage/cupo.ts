import { onObjectDeleted, onObjectFinalized } from 'firebase-functions/v2/storage';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { storageBucket } from '../engine/http';
import { cuentaDeIdentidadLeida } from '../identity/compatibilidad';
import { COLECCION_DE_USO, RutaConCupo, cabeEnElCupo, cupoDeStorage, idDelApunte, rutaConCupo } from './cupoModelo';

/*
 * EL CUPO DE STORAGE POR CUENTA (auditoría correctiva L4; el modelo puro en ./cupoModelo.ts).
 *
 *   · Al terminar de subirse un archivo a una carpeta con cupo, se apunta en `storageUsage/{cuenta}` (bytes y
 *     archivos) y en `storageUsage/{cuenta}/objetos/{huella}`, en UNA transacción: si el apunte ya existe, el
 *     disparador se repitió y no se suma dos veces (Eventarc entrega al menos una vez).
 *   · Si no cabe, NO se apunta y el archivo se BORRA: el cupo no se puede rebasar subiendo más rápido, porque la
 *     comprobación y la suma van en la misma transacción.
 *   · Al borrarse un archivo apuntado (lo borra el servidor al borrar la publicación o el material), se resta.
 *   · La cuenta: `users/{uid}/…` ya es la cuenta (la regla exige uid == sesión); una cara de publicaciones se LEE
 *     con `cuentaDeIdentidadLeida` (nunca del prefijo). Si no se puede resolver, el cupo se lleva por la cara.
 *   · Solo lo usa el servidor: `storageUsage` está cerrada a los clientes en firestore.rules.
 *   · Sin IA ni Credits.
 */
const db = () => getFirestore();

/** El mismo truco que personajes/materialServidor.ts: fuera de Firebase el disparador necesita un bucket con nombre. */
const BUCKET_FUERA_DE_FIREBASE = 'wee-sin-firebase-config.invalid';
const bucketFueraDeFirebase = process.env.FIREBASE_CONFIG ? undefined : (process.env.STORAGE_BUCKET || '').trim() || BUCKET_FUERA_DE_FIREBASE;
const OPCIONES = { region: 'us-central1', memory: '256MiB' as const, timeoutSeconds: 60, maxInstances: 10, ...(bucketFueraDeFirebase ? { bucket: bucketFueraDeFirebase } : {}) };

const cuentaDeLaRuta = async (r: RutaConCupo): Promise<string> =>
  r.esLaCuenta ? r.propietario : ((await cuentaDeIdentidadLeida(db(), r.propietario).catch(() => null)) ?? r.propietario);

export const apuntarEnElCupo = onObjectFinalized(OPCIONES, async (event) => {
  const ruta = event.data.name || '';
  const r = rutaConCupo(ruta);
  if (!r) return;
  const bytes = Number(event.data.size) || 0;
  const cuenta = await cuentaDeLaRuta(r);
  const cupo = cupoDeStorage();
  const uso = db().collection(COLECCION_DE_USO).doc(cuenta);
  const apunte = uso.collection('objetos').doc(idDelApunte(ruta));
  const cabe = await db().runTransaction(async (tx) => {
    const [a, u] = await Promise.all([tx.get(apunte), tx.get(uso)]);
    if (a.exists) return true; // el disparador se repitió: ya se apuntó
    const actual = { bytes: Number(u.get('bytes')) || 0, archivos: Number(u.get('archivos')) || 0 };
    if (!cabeEnElCupo(actual, bytes, cupo)) return false;
    tx.create(apunte, { ruta, bytes, carpeta: r.carpeta, en: Date.now() });
    tx.set(uso, { bytes: FieldValue.increment(bytes), archivos: FieldValue.increment(1), actualizadoEn: Date.now() }, { merge: true });
    return true;
  });
  if (cabe) return;
  console.warn('Storage: archivo fuera de cupo, se borra', JSON.stringify({ carpeta: r.carpeta, bytes }));
  await storageBucket().file(ruta).delete({ ignoreNotFound: true }).catch(() => undefined);
});

export const restarDelCupo = onObjectDeleted(OPCIONES, async (event) => {
  const ruta = event.data.name || '';
  const r = rutaConCupo(ruta);
  if (!r) return;
  const cuenta = await cuentaDeLaRuta(r);
  const uso = db().collection(COLECCION_DE_USO).doc(cuenta);
  const apunte = uso.collection('objetos').doc(idDelApunte(ruta));
  await db().runTransaction(async (tx) => {
    const a = await tx.get(apunte);
    if (!a.exists) return; // nunca se apuntó (fuera de cupo) o ya se restó
    const bytes = Number(a.get('bytes')) || 0;
    tx.delete(apunte);
    tx.set(uso, { bytes: FieldValue.increment(-bytes), archivos: FieldValue.increment(-1), actualizadoEn: Date.now() }, { merge: true });
  });
});

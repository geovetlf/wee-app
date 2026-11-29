import type { Firestore } from 'firebase-admin/firestore';
import { ms, txt } from './comun';

/**
 * EL NÚMERO DE CUENTA EN LA CONSOLA (decisión cerrada del dueño, 2026-11-28; `docs/IDENTITY.md` §3 del PR #50).
 *
 *   · 12 dígitos, texto: 10 de base + 2 de posición. `…00` = la cuenta y su billetera de Credits, `…01` = Perfil Real,
 *     `…02` = Perfil Weë, `…03`–`…99` = Páginas. Lo guardado (`accounts.accountNumber`, `accountNumbers/{n}`) es el `…00`.
 *   · Mientras dure la migración, también el de 9 dígitos de antes. Su base de doce es `0` + los nueve (§14), así que
 *     se busca de las dos formas.
 *   · Uso SOLO interno. El formato de pantalla (`0084 3217 50·00`) lo pone la consola.
 *
 * PRIVACIDAD: buscar `…02` (o cualquier `…NN`) resuelve EXACTAMENTE lo mismo que `…00`: la cuenta. Nunca se confirma que
 * exista una cara Weë por su número; eso solo lo dice `cuentas.revelarVinculo` (dueño, motivo, auditoría).
 */
export type FormatoDeNumero = '12' | '9';
export interface NumeroLeido { formato: FormatoDeNumero; /** El número de la CUENTA (…00, o el de 9). */ cuenta: string; alternativas: string[] }

const SEPARADORES = /[\s.\-·]/g;

/** Normaliza lo que escribió quien busca. Sin rellenar con ceros: un número corto no es otro número. */
export const leerNumeroDeCuenta = (v: unknown): NumeroLeido | null => {
  if (typeof v !== 'string' || v.length > 40) return null;
  const d = v.replace(SEPARADORES, '');
  if (/^\d{12}$/.test(d)) {
    const base = d.slice(0, 10);
    if (/^0+$/.test(base)) return null;
    const cuenta = `${base}00`;
    /* Una cuenta de nueve que ya migró tiene base `0` + sus nueve; si aún no migró, se encuentra por los nueve. */
    return { formato: '12', cuenta, alternativas: base.startsWith('0') && /^0\d{9}$/.test(base) ? [base.slice(1)] : [] };
  }
  if (/^\d{9}$/.test(d) && d !== '000000000') return { formato: '9', cuenta: d, alternativas: [`0${d}00`] };
  return null;
};

export const formatoDe = (numero: unknown): FormatoDeNumero | null =>
  typeof numero === 'string' ? (/^\d{10}00$/.test(numero) ? '12' : /^\d{9}$/.test(numero) ? '9' : null) : null;

/** El número de una entidad: base + secuencia. Solo con un número de doce y una secuencia 1–99. */
export const numeroDeEntidad = (numeroDeCuenta: string | null, secuencia: number | null): string | null =>
  numeroDeCuenta && formatoDe(numeroDeCuenta) === '12' && secuencia !== null && Number.isInteger(secuencia) && secuencia >= 1 && secuencia <= 99
    ? `${numeroDeCuenta.slice(0, 10)}${String(secuencia).padStart(2, '0')}` : null;

/** La cuenta de un número (`accountNumbers/{n}` → `accountId`), probando el de doce y su equivalente de nueve. */
export const cuentaPorNumero = async (db: Firestore, n: NumeroLeido): Promise<string | null> => {
  for (const candidato of [n.cuenta, ...n.alternativas]) {
    const indice = await db.collection('accountNumbers').doc(candidato).get();
    const id = txt(indice.data()?.accountId);
    if (id) return id;
  }
  return null;
};

export type TipoDeEntidad = 'real' | 'wee' | 'pagina';
export interface EntidadDeCuenta { secuencia: number | null; tipo: TipoDeEntidad; id: string; numero: string | null; estado: string | null; creado: number | null; nombre?: string | null }

const TIPO: Readonly<Record<string, TipoDeEntidad>> = Object.freeze({ REAL_PROFILE: 'real', WEE_PROFILE: 'wee', PAGE: 'pagina' });

/**
 * Las entidades de una cuenta (`entities` con `ownerAccountId`), con su número derivado. `incluirWee: false` deja fuera
 * la cara Weë (secuencia 2) SIN dejar rastro de que exista: es lo que ve todo el que no ha revelado el vínculo.
 * Si la cuenta aún no tiene entidades (heredada), se cae al Perfil Real de `users` como secuencia 1.
 */
export const entidadesDeCuenta = async (db: Firestore, cuenta: string, numeroDeCuenta: string | null, { incluirWee }: { incluirWee: boolean }): Promise<EntidadDeCuenta[]> => {
  const snap = await db.collection('entities').where('ownerAccountId', '==', cuenta).limit(110).get();
  const filas: EntidadDeCuenta[] = [];
  for (const doc of snap.docs) {
    const e = doc.data();
    const tipo = TIPO[String(e.entityType)];
    if (!tipo || (tipo === 'wee' && !incluirWee)) continue;
    const secuencia = typeof e.entitySequence === 'number' ? e.entitySequence : null;
    filas.push({ secuencia, tipo, id: txt(e.entityId) ?? doc.id, numero: numeroDeEntidad(numeroDeCuenta, secuencia), estado: txt(e.status), creado: ms(e.createdAt) });
  }
  /* El nombre de cada Página (público, lo escribió su dueño): por `pageId` de la entidad. */
  await Promise.all(filas.filter((f) => f.tipo === 'pagina').map(async (f) => {
    const e = snap.docs.find((d) => (txt(d.data().entityId) ?? d.id) === f.id)?.data();
    const pageId = txt(e?.pageId);
    f.nombre = pageId ? txt((await db.collection('pages').doc(pageId).get()).data()?.name) : null;
  }));
  if (!filas.some((f) => f.tipo === 'real')) {
    const real = await db.collection('users').where('uid', '==', cuenta).limit(3).get();
    const doc = real.docs.find((d) => d.data().profileType !== 'hidi');
    if (doc) filas.push({ secuencia: 1, tipo: 'real', id: txt(doc.data().entityId) ?? doc.id, numero: numeroDeEntidad(numeroDeCuenta, 1), estado: null, creado: ms(doc.data().createdAt) });
  }
  return filas.sort((a, b) => (a.secuencia ?? 999) - (b.secuencia ?? 999));
};

/** La billetera cuelga del número de la cuenta (no tiene otro). El saldo lo escribe solo el Credit Engine. */
export const billeteraDe = (numeroDeCuenta: string | null, perfilReal: Record<string, unknown> | undefined, cuentaDoc: Record<string, unknown> | undefined) => {
  const saldo = typeof perfilReal?.creditsBalance === 'number' ? perfilReal.creditsBalance : typeof cuentaDoc?.creditsBalance === 'number' ? cuentaDoc.creditsBalance : null;
  return { numero: numeroDeCuenta, saldo, fuente: typeof perfilReal?.creditsBalance === 'number' ? 'users.creditsBalance' : saldo === null ? null : 'accounts.creditsBalance' };
};

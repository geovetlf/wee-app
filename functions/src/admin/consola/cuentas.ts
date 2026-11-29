import { HttpsError } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { argumento, ms, txt } from './comun';
import { MOTIVOS_DE_REVELACION } from './catalogoDeModeracion';
import { entidadesDeCuenta, formatoDe } from './numeros';

/**
 * LAS DOS CARAS DE UNA CUENTA. La garantía de Weë es la separación frente a terceros: nadie, tampoco el personal, debe
 * poder ver qué Perfil Weë es de qué cuenta. Así que:
 *
 *   · `perfil` enseña UNA cara (la que se busca o la que publicó lo denunciado): su tipo, nombre y @usuario. Nunca la
 *     cuenta que hay detrás ni la otra cara.
 *   · `revelarVinculo` es la única lectura que une las dos caras. Exige `moderation.identity.read` (solo el dueño), un
 *     motivo de una lista cerrada y un detalle escrito, y deja la constancia CON ese motivo en `adminAudit` antes de
 *     devolver nada (`lecturaAuditada`).
 *
 * Las caras: el Perfil Real es `users/{id}` con `profileType: 'real'` y `uid` = la cuenta; el Perfil Weë es
 * `profileType: 'hidi'` (identificador heredado) y su cuenta se LEE en `linkedAccountId`, nunca se deduce del prefijo.
 */
const FORMA_DE_PERFIL = /^[A-Za-z0-9_-]{1,128}$/;
const FORMA_DE_USUARIO = /^@?[A-Za-z0-9_.]{2,40}$/;
const FORMA_DE_CASO = /^[A-Z_]+\.[A-Za-z0-9_-]{1,128}$/;

export const leerPerfilId = (v: unknown): string => {
  if (typeof v !== 'string' || !FORMA_DE_PERFIL.test(v)) throw argumento('perfilId inválido');
  return v;
};

type Cara = 'real' | 'wee';
const caraDe = (p: Record<string, unknown>): Cara | null => (p.profileType === 'hidi' ? 'wee' : p.profileType === 'real' ? 'real' : null);

/**
 * El identificador con el que la consola puede nombrar una cara SIN revelar la cuenta. El del Perfil Weë heredado es
 * `hidi_<uid de la cuenta>`: llevarlo a la pantalla sería revelar el vínculo. Así que una cara Weë se nombra por su
 * `entityId` (opaco, sin la cuenta dentro) y, si no lo tiene, no se nombra (`null`): para revelarla se usa el caso.
 * El Perfil Real es la cara principal de la cuenta: su identificador no revela nada que no sea suyo.
 */
export const idVisibleDeCara = (id: string, p: Record<string, unknown>): string | null =>
  caraDe(p) === 'wee' ? txt(p.entityId) : id;

export const fichaPublica = (id: string, p: Record<string, unknown>) => ({
  id: idVisibleDeCara(id, p),
  tipo: caraDe(p) ?? 'otra',
  nombre: txt(p.displayName),
  usuario: txt(p.username),
  /* El país solo es dato del Perfil Real (lo declara al registrarse); el Perfil Weë no lo enseña. */
  pais: caraDe(p) === 'real' ? txt(p.country) : null,
  foto: txt(p.photoURLThumbnail) ?? txt(p.photoURL),
  creado: ms(p.createdAt),
});

/** Se revela por la cara (su id visible) o por el caso (la cara que publicó lo denunciado). */
export interface PeticionDeRevelacion { perfilId?: string; motivo: (typeof MOTIVOS_DE_REVELACION)[number]; detalle: string; casoId?: string }

/** Valida ANTES de autorizar lo que irá a la auditoría: si no hay motivo válido, no hay revelación. */
export const leerRevelacion = (d: Record<string, unknown>): PeticionDeRevelacion => {
  const perfilId = d.perfilId === undefined || d.perfilId === '' ? undefined : leerPerfilId(d.perfilId);
  if (!perfilId && (d.casoId === undefined || d.casoId === '')) throw argumento('Indica perfilId o casoId');
  if (typeof d.motivo !== 'string' || !(MOTIVOS_DE_REVELACION as readonly string[]).includes(d.motivo)) throw argumento('motivo inválido');
  const detalle = typeof d.detalle === 'string' ? d.detalle.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
  if (detalle.length < 10 || detalle.length > 300) throw argumento('detalle: entre 10 y 300 caracteres');
  const casoId = d.casoId === undefined || d.casoId === '' ? undefined : (typeof d.casoId === 'string' && FORMA_DE_CASO.test(d.casoId) ? d.casoId : (() => { throw argumento('casoId inválido'); })());
  return { ...(perfilId ? { perfilId } : {}), motivo: d.motivo as PeticionDeRevelacion['motivo'], detalle, ...(casoId ? { casoId } : {}) };
};

const COLECCION_DEL_OBJETIVO: Readonly<Record<string, string>> = Object.freeze({ POST: 'posts', PUBLICATION: 'posts', COMMENT: 'comments' });

export const crearCuentas = ({ db }: { db: Firestore }) => {
  /** La cara: por su id de documento, por su `entityId`, o la que firmó lo denunciado en el caso. */
  const buscarCara = async (p: { perfilId?: string; casoId?: string }) => {
    if (p.perfilId) {
      const directo = await db.collection('users').doc(p.perfilId).get();
      if (directo.exists) return directo;
      const porEntidad = await db.collection('users').where('entityId', '==', p.perfilId).limit(1).get();
      return porEntidad.empty ? null : porEntidad.docs[0];
    }
    const [tipo, ...resto] = String(p.casoId).split('.');
    const id = resto.join('.');
    if (tipo === 'ENTITY') {
      const porEntidad = await db.collection('users').where('entityId', '==', id).limit(1).get();
      return porEntidad.empty ? null : porEntidad.docs[0];
    }
    const coleccion = COLECCION_DEL_OBJETIVO[tipo];
    if (!coleccion) return null;
    const contenido = await db.collection(coleccion).doc(id).get();
    const autor = txt(contenido.data()?.userId);
    if (!autor) return null;
    const cara = await db.collection('users').doc(autor).get();
    return cara.exists ? cara : null;
  };
  return {
  /** UNA cara, por su identificador o por su @usuario. `encontrado: false` es una respuesta, no un error. */
  async perfil(d: Record<string, unknown>) {
    const dadoId = d.perfilId !== undefined && d.perfilId !== '';
    const dadoUsuario = d.usuario !== undefined && d.usuario !== '';
    if (dadoId === dadoUsuario) throw argumento('Indica perfilId o usuario, uno de los dos');
    let id: string | null = null;
    let datos: Record<string, unknown> | undefined;
    if (dadoId) {
      /*
       * A4: por id de DOCUMENTO nunca sale una cara Weë (su id heredado es `hidi_<uid de la cuenta>`): responde lo mismo
       * que «no existe», sin distinguirlo. Una cara Weë solo se encuentra por su @ público o por su `entityId` opaco.
       */
      const pedido = leerPerfilId(d.perfilId);
      const snap = await db.collection('users').doc(pedido).get();
      if (snap.exists && caraDe(snap.data() as Record<string, unknown>) !== 'wee') { id = pedido; datos = snap.data(); }
      else if (!snap.exists) {
        const porEntidad = await db.collection('users').where('entityId', '==', pedido).limit(1).get();
        if (!porEntidad.empty) { id = porEntidad.docs[0].id; datos = porEntidad.docs[0].data(); }
      }
    } else {
      if (typeof d.usuario !== 'string' || !FORMA_DE_USUARIO.test(d.usuario)) throw argumento('usuario inválido');
      const snap = await db.collection('users').where('username', '==', d.usuario.replace(/^@/, '')).limit(1).get();
      if (!snap.empty) { id = snap.docs[0].id; datos = snap.docs[0].data(); }
    }
    if (!id || !datos) return { encontrado: false as const, fuente: 'users' };
    return { encontrado: true as const, perfil: fichaPublica(id, datos), fuente: 'users' };
  },

  /** La única lectura que une las dos caras. La autorización y la constancia con motivo las pone quien la llama. */
  async revelarVinculo(p: PeticionDeRevelacion) {
    const snap = await buscarCara(p);
    if (!snap) throw new HttpsError('not-found', 'No existe ese perfil');
    const datos = snap.data() as Record<string, unknown>;
    const cara = caraDe(datos);
    const cuenta = cara === 'wee' ? txt(datos.linkedAccountId) : cara === 'real' ? txt(datos.uid) : null;
    if (!cuenta) return { perfil: fichaPublica(snap.id, datos), cuenta: null, numeroDeCuenta: null, formatoNumero: null, entidades: [], otrasCaras: [], anomalia: 'sin-cuenta-enlazada' as const };
    const [reales, wees, cuentaDoc, entidadesTodas] = await Promise.all([
      db.collection('users').where('uid', '==', cuenta).limit(5).get(),
      db.collection('users').where('linkedAccountId', '==', cuenta).limit(5).get(),
      db.collection('accounts').doc(cuenta).get(),
      db.collection('accounts').doc(cuenta).get().then((c) => entidadesDeCuenta(db, cuenta, txt(c.data()?.accountNumber), { incluirWee: true })),
    ]);
    const vistos = new Set<string>([snap.id]);
    const otrasCaras = [...reales.docs, ...wees.docs]
      .filter((x) => { if (vistos.has(x.id)) return false; vistos.add(x.id); return caraDe(x.data()) !== null; })
      .map((x) => fichaPublica(x.id, x.data()));
    const perfilesWee = [...reales.docs, ...wees.docs].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i && caraDe(x.data()) === 'wee').length;
    return {
      perfil: fichaPublica(snap.id, datos),
      cuenta,
      numeroDeCuenta: txt(cuentaDoc.data()?.accountNumber),
      formatoNumero: formatoDe(txt(cuentaDoc.data()?.accountNumber)),
      /* Completas, con la secuencia 2 (Perfil Weë): esto es justo lo que la revelación autoriza a ver. */
      entidades: entidadesTodas,
      otrasCaras,
      /* Hoy hay UN Perfil Weë por cuenta; más de uno es una anomalía heredada que se enseña como tal. */
      anomalia: perfilesWee > 1 ? 'varios-perfiles-wee' as const : null,
    };
  },
};
};

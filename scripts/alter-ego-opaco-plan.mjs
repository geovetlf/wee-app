/*
 * PRIV-07A — LA CARA HEREDADA `hidi_<cuenta>` PASA A SER UN ALTER EGO OPACO `ent_…`. LO QUE DECIDE, SIN TOCAR NADA.
 *
 * Decisión del dueño (2026-11-27): un tercero no puede poder unir un Perfil Weë con su Perfil Real. El identificador
 * heredado del primer Perfil Weë de cada cuenta es literalmente `hidi_` + el uid de la cuenta (utils/econtactModel.ts,
 * `identidadWeeDe`), y ese id está en `users`, `publicProfiles`, `posts.userId`, comentarios, votos, follows,
 * ËContact, conversaciones, avisos, rutas de Storage… Quitar el prefijo basta para llegar al Perfil Real. Los alter
 * egos nuevos ya nacen opacos (`users/ent_…`, sin vínculo con la cuenta: functions/src/identity/compatibilidad.ts,
 * `perfilNuevoDeAlterEgo`); esta migración convierte la cara heredada en uno de ellos, con el id de SU entidad.
 *
 * Este módulo es PURO: ni Firestore, ni Storage, ni red. Lo usa el ejecutor (scripts/migrar-alter-ego-opaco.mjs) y lo
 * ejecutan las pruebas (functions/test/privacidad-priv07a.test.mjs). Plan completo en docs/PRIV-07A-MIGRACION.md.
 *
 *   reescribir(valor, H, E)            → el valor con H cambiado por E (ids, claves de mapas, rutas de Storage)
 *   nuevoDestino(coleccion, id, datos) → qué hacer con un documento que menciona H (actualizar, mover, fusionar…)
 *   perfilOpaco(perfilHeredado, E)     → el documento `users/E`, sin `linkedAccountId` ni nada de la cuenta
 *   rutaDeStorageNueva(ruta, H, E)     → la ruta del objeto copiado
 *   rastros(id, datos, H, cuenta, esDeLaCara) → lo que delataría todavía a la cuenta (para verificar)
 */

/** La forma del id de una entidad (functions/src/core/account-identity.ts, FORMA_DE_ID_DE_ENTIDAD). */
export const FORMA_DE_ENTIDAD = /^ent_[0-9abcdefghjkmnpqrstvwxyz]{26}$/;
/** El prefijo heredado. Solo aquí y en las reglas: es dato histórico, no vocabulario. */
export const PREFIJO_HEREDADO = 'hidi_';
/** Un uid de cuenta de Firebase Auth: sin separadores, que es lo que hace inequívocos los ids compuestos. */
const FORMA_DE_CUENTA = /^[A-Za-z0-9]{6,128}$/;

export const caraHeredadaDe = (cuenta) => {
  if (typeof cuenta !== 'string' || !FORMA_DE_CUENTA.test(cuenta)) throw new Error('cuenta no válida');
  return PREFIJO_HEREDADO + cuenta;
};

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * H como TOKEN dentro de un texto: no vale «contiene», porque `hidi_abc` está dentro de `hidi_abcd` (otra cuenta).
 * Delante: inicio, algo que no sea letra o cifra (`/`, `_`, `"`…) o `%2F` (ruta codificada en una URL de descarga).
 * Detrás: fin o algo que no sea letra o cifra. Así se reconocen `hidi_abc`, `hidi_abc_p1` (id de voto),
 * `images/profile/hidi_abc/x.jpg` y `images%2Fprofile%2Fhidi_abc%2Fx.jpg`, y no `hidi_abcd`.
 */
const patronDe = (H) => new RegExp(`(?:(?<=%2[Ff])|(?<![A-Za-z0-9]))${escapar(H)}(?![A-Za-z0-9])`, 'g');

const OPACOS = new Set(['DocumentReference', 'Timestamp', 'GeoPoint', 'FieldValue', 'Buffer', 'Date']);
const esOpaco = (v) => !!v && typeof v === 'object' && !!v.constructor && OPACOS.has(v.constructor.name);

/**
 * El valor con cada aparición de H como token cambiada por E: cadenas, elementos de listas y CLAVES de mapas
 * (`participantsData[H]`). Lo opaco (Timestamp, referencias) se copia tal cual. Devuelve `{ valor, cambios }`.
 */
export const reescribir = (valor, H, E) => {
  if (typeof H !== 'string' || !H || typeof E !== 'string' || !E) throw new Error('H y E son obligatorios');
  const patron = patronDe(H);
  let cambios = 0;
  const ir = (v) => {
    if (typeof v === 'string') {
      const n = v.replace(patron, () => { cambios++; return E; });
      return n;
    }
    if (Array.isArray(v)) return v.map(ir);
    if (!v || typeof v !== 'object' || esOpaco(v)) return v;
    const fuera = {};
    for (const [k, x] of Object.entries(v)) {
      const k2 = k.replace(patron, () => { cambios++; return E; });
      fuera[k2] = ir(x);
    }
    return fuera;
  };
  return { valor: ir(valor), cambios };
};

/** ¿Menciona H en algún sitio (id, claves o valores)? */
export const menciona = (id, datos, H) => patronDe(H).test(String(id ?? '')) || reescribir(datos ?? null, H, '\u0000').cambios > 0;

/**
 * EL DOCUMENTO `users/E`. El perfil heredado con su `uid` y su `entityId` = E, sin `linkedAccountId` (el alter ego
 * opaco no lleva vínculo: de quién es lo dice `entities/E.ownerAccountId`, que solo lee su dueño) y con cada mención a
 * H reescrita (la foto, la portada…). Lo de la cuenta que un documento antiguo pudiera arrastrar tampoco pasa.
 */
export const CAMPOS_DE_CUENTA_QUE_NO_PASAN = Object.freeze([
  'linkedAccountId', 'email', 'realName', 'birthDate', 'gender', 'country', 'language',
  'creditsBalance', 'creditsLifetimeEarned', 'creditsLifetimeSpent', 'creditsInitializedAt',
  'accountNumber', 'accountId',
]);
export const perfilOpaco = (perfilHeredado, H, E) => {
  if (!FORMA_DE_ENTIDAD.test(String(E))) throw new Error('E no es un id de entidad');
  const { valor } = reescribir(perfilHeredado ?? {}, H, E);
  const fuera = { ...valor };
  for (const campo of CAMPOS_DE_CUENTA_QUE_NO_PASAN) delete fuera[campo];
  fuera.uid = E;
  fuera.entityId = E;
  fuera.profileType = 'hidi'; // el valor guardado de hoy para un Perfil Weë (compatibilidad.ts); no se inventa otro
  return fuera;
};

/** La ruta del objeto copiado en Storage, o null si la ruta no es de la cara. */
export const rutaDeStorageNueva = (ruta, H, E) => {
  if (typeof ruta !== 'string') return null;
  const { valor, cambios } = reescribir(ruta, H, E);
  return cambios > 0 ? valor : null;
};

/** Las carpetas de Storage donde una cara deja objetos públicos o suyos (storage.rules). */
export const CARPETAS_DE_LA_CARA = (H) => Object.freeze([
  `images/posts/${H}/`, `images/profile/${H}/`, `images/comments/${H}/`, `images/communities/${H}/`,
  `videos/posts/${H}/`, `users/${H}/`,
]);

/*
 * QUÉ SE HACE CON CADA DOCUMENTO QUE MENCIONA H. Las colecciones cuyo id SE COMPONE con la identidad necesitan su
 * propia regla, porque cambiar H por E dentro del id no siempre da el id correcto:
 *
 *   votes / commentVotes  UN VOTO POR CUENTA (firestore.rules). El voto heredado de la cara pasa a la CUENTA; si la
 *                         cuenta ya votó esa publicación, el de la cara se descarta y su contador se descuenta.
 *   econtacts             el id es la pareja ORDENADA (`idDeContacto`): se reordena tras el cambio.
 *   follows               `{seguidor}_{seguido}`, de los campos.
 *   users                 `users/H` → `users/E` con `perfilOpaco`; el Perfil Real pierde `linkedAccountId`.
 *   publicProfiles        la copia de H se borra; el espejo (`espejoDelPerfilPublico`) crea la de E.
 *   resto                 si el id contiene H se mueve al id reescrito; si no, se actualiza en su sitio.
 */
export const CONTADOR_DE_VOTO = Object.freeze({ agree: 'agreementCount', disagree: 'disagreementCount', fire: 'fireCount', laugh: 'laughCount' });

/**
 * @param {string} coleccion  la ruta de la colección (`votes`, `communities/c1/members`…)
 * @param {string} id         el id del documento
 * @param {object} datos      sus datos actuales
 * @param {{H:string,E:string,cuenta:string, existe:(ruta:string)=>boolean}} ctx  `existe` responde por lo ya leído
 * @returns {{accion:'actualizar'|'mover'|'fusionar-voto'|'descartar-voto'|'borrar'|'nada', destino?:string,
 *            datos?:object, ajuste?:{ruta:string,campo:string,delta:number}}}
 */
export const nuevoDestino = (coleccion, id, datos, ctx) => {
  const dec = destinoBase(coleccion, id, datos, ctx);
  if (!dec.datos || !dec.destino) return dec;
  /*
   * Lo que firma la cara no puede llevar medios de la carpeta de la CUENTA (fotos de perfil subidas antes del arreglo
   * del cliente, resultados de Weë AI publicados tal cual). Se reubican: se copian a la carpeta de E y la URL se
   * reescribe. En una conversación, solo la ficha de la cara (`participantsData[E]`).
   */
  const colDestino = dec.destino.slice(0, dec.destino.lastIndexOf('/'));
  const { E, cuenta } = ctx;
  if (ES_DE_LA_CARA(colDestino, dec.datos, E)) {
    const r = reubicarMediosDeLaCuenta(dec.datos, cuenta, E);
    return r.copias.length ? { ...dec, datos: r.valor, copias: r.copias } : dec;
  }
  if (colDestino === 'conversations' && dec.datos.participantsData && dec.datos.participantsData[E]) {
    const r = reubicarMediosDeLaCuenta(dec.datos.participantsData[E], cuenta, E);
    if (r.copias.length) {
      return { ...dec, datos: { ...dec.datos, participantsData: { ...dec.datos.participantsData, [E]: r.valor } }, copias: r.copias };
    }
  }
  return dec;
};

/**
 * LA MISMA REUBICACIÓN PARA UN ALTER EGO QUE YA ES OPACO (`ent_…`). Su id no delata nada, pero lo que publicó antes
 * del arreglo del cliente puede llevar medios de la carpeta de la cuenta. Devuelve 'actualizar' con las copias, o 'nada'.
 */
export const reubicacionDeCaraOpaca = (coleccion, id, datos, cuenta, E) => {
  const d = { accion: 'actualizar', destino: `${coleccion}/${id}`, datos };
  if (ES_DE_LA_CARA(coleccion, datos, E)) {
    const r = reubicarMediosDeLaCuenta(datos, cuenta, E);
    return r.copias.length ? { ...d, datos: r.valor, copias: r.copias } : { accion: 'nada' };
  }
  if (coleccion === 'conversations' && datos?.participantsData?.[E]) {
    const r = reubicarMediosDeLaCuenta(datos.participantsData[E], cuenta, E);
    return r.copias.length
      ? { ...d, datos: { ...datos, participantsData: { ...datos.participantsData, [E]: r.valor } }, copias: r.copias }
      : { accion: 'nada' };
  }
  return { accion: 'nada' };
};

/**
 * LA RUTA NUEVA DE UN OBJETO DE LA CARPETA DE LA CUENTA que firma la cara, o null si la ruta no es de la cuenta.
 *   images/{profile|posts|comments|communities}/<cuenta>/x, videos/posts/<cuenta>/x  → la misma carpeta de E
 *   users/<cuenta>/{ai-generations|avatar-replacement}/x                               → images|videos/posts/<E>/x
 *   users/<cuenta>/ai-avatar/x                                                         → images/profile/<E>/x
 * Lo demás de `users/<cuenta>/` (selfies, entradas de Weë AI, WeeTalk de la cuenta) no lo firma la cara: null.
 */
export const rutaReubicada = (ruta, cuenta, E) => {
  if (typeof ruta !== 'string' || typeof cuenta !== 'string' || !cuenta) return null;
  const c = escapar(cuenta);
  const publica = ruta.match(new RegExp(`^(images/(?:profile|posts|comments|communities)|videos/posts)/${c}/(.+)$`));
  if (publica) return `${publica[1]}/${E}/${publica[2]}`;
  const servidor = ruta.match(new RegExp(`^users/${c}/(ai-generations|avatar-replacement|ai-avatar)/(.+)$`));
  if (!servidor) return null;
  if (servidor[1] === 'ai-avatar') return `images/profile/${E}/${servidor[2]}`;
  const esVideo = /\.(mp4|mov|webm|m4v)$/i.test(servidor[2]);
  return `${esVideo ? 'videos' : 'images'}/posts/${E}/${servidor[2]}`;
};

/** La ruta del objeto dentro de una URL de Storage (descarga `/o/<ruta codificada>`, `storage.googleapis.com`, `gs://`). */
export const rutaDeUrlDeStorage = (url) => {
  if (typeof url !== 'string') return null;
  const o = url.match(/\/o\/([^?#]+)/);
  if (o && /firebasestorage|\/v0\/b\//.test(url)) { try { return { ruta: decodeURIComponent(o[1]), forma: 'o', crudo: o[1] }; } catch { return null; } }
  const g = url.match(/^(?:gs:\/\/|https:\/\/storage\.googleapis\.com\/)[^/]+\/([^?#]+)/);
  return g ? { ruta: g[1], forma: 'g', crudo: g[1] } : null;
};

/** Deep: cada URL de Storage de la carpeta de la cuenta, reescrita a la de E. Devuelve `{ valor, copias: [{de, a}] }`. */
export const reubicarMediosDeLaCuenta = (valor, cuenta, E) => {
  const copias = [];
  const ir = (v) => {
    if (typeof v === 'string') {
      const u = rutaDeUrlDeStorage(v);
      const nueva = u ? rutaReubicada(u.ruta, cuenta, E) : null;
      if (!u || !nueva) return v;
      copias.push({ de: u.ruta, a: nueva });
      return v.replace(u.crudo, u.forma === 'o' ? encodeURIComponent(nueva) : nueva);
    }
    if (Array.isArray(v)) return v.map(ir);
    if (!v || typeof v !== 'object' || esOpaco(v)) return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ir(x)]));
  };
  return { valor: ir(valor), copias };
};

const destinoBase = (coleccion, id, datos, ctx) => {
  const { H, E, cuenta } = ctx;
  const ultima = String(coleccion).split('/').pop();
  const colNueva = reescribir(String(coleccion), H, E).valor; // `users/H/character` → `users/E/character`
  if (!menciona(`${coleccion}/${id}`, datos, H)) return { accion: 'nada' };

  if (ultima === 'publicProfiles' && (id === H || datos?.uid === H)) return { accion: 'borrar' };
  /* Por el CAMPO `uid`, no por el id: hay perfiles antiguos con id automático. */
  if (coleccion === 'users' && datos?.uid === H) return { accion: 'mover', destino: `users/${E}`, datos: perfilOpaco(datos, H, E) };
  if (coleccion === 'users' && datos?.uid === cuenta) {
    /* El Perfil Real: su `linkedAccountId` apuntaba a H. Reescrito daría E —el vínculo público con el alter ego—: se quita. */
    const { valor } = reescribir(datos, H, E);
    const fuera = { ...valor };
    delete fuera.linkedAccountId;
    return { accion: 'actualizar', destino: `users/${id}`, datos: fuera, quitar: ['linkedAccountId'] };
  }

  if ((ultima === 'votes' || ultima === 'commentVotes') && datos && datos.userId === H) {
    const esComentario = ultima === 'commentVotes';
    const objetivo = esComentario ? datos.commentId : datos.postId;
    if (typeof objetivo !== 'string' || !objetivo) return { accion: 'borrar' };
    const destino = `${coleccion}/${esComentario ? `comment_${cuenta}_${objetivo}` : `${cuenta}_${objetivo}`}`;
    if (ctx.existe(destino)) {
      const campo = CONTADOR_DE_VOTO[datos.type];
      const padre = esComentario ? `comments/${objetivo}` : `posts/${objetivo}`;
      return { accion: 'descartar-voto', ...(campo ? { ajuste: { ruta: padre, campo, delta: -1 } } : {}) };
    }
    return { accion: 'fusionar-voto', destino, datos: { ...datos, userId: cuenta } };
  }

  const { valor } = reescribir(datos ?? {}, H, E);
  const actual = `${coleccion}/${id}`;
  const comoQuede = (destino, d) => ({ accion: destino === actual ? 'actualizar' : 'mover', destino, datos: d });
  if (ultima === 'econtacts' && Array.isArray(valor.users) && valor.users.length === 2) {
    /* `users` va ordenado y el id es esa pareja ordenada: con E en lugar de H el orden puede cambiar. */
    const users = [...valor.users].sort();
    return comoQuede(`${colNueva}/${users[0]}_${users[1]}`, { ...valor, users });
  }
  if (ultima === 'follows' && typeof valor.followerId === 'string' && typeof valor.followingId === 'string') {
    return comoQuede(`${colNueva}/${valor.followerId}_${valor.followingId}`, valor);
  }
  return comoQuede(`${colNueva}/${reescribir(id, H, E).valor}`, valor);
};

/**
 * LO QUE TODAVÍA DELATARÍA A LA CUENTA, para la verificación final. Un documento no puede mencionar H en ningún
 * sitio; y uno que pertenece a la cara (su perfil, sus publicaciones, comentarios, mensajes) tampoco puede llevar el
 * uid de la cuenta como token ni un `linkedAccountId`. Devuelve una lista de motivos (vacía = limpio). Sin valores.
 */
export const rastros = (id, datos, H, cuenta, esDeLaCara) => {
  const motivos = [];
  if (menciona(id, datos, H)) motivos.push('menciona la cara heredada');
  if (esDeLaCara) {
    if (datos && Object.prototype.hasOwnProperty.call(datos, 'linkedAccountId')) motivos.push('lleva linkedAccountId');
    if (menciona(id, datos, cuenta)) motivos.push('lleva el uid de la cuenta');
  }
  return motivos;
};

/*
 * DÓNDE SE BUSCA. Producción es pequeña: se leen enteras (como scripts/media-legacy.mjs). Lo que no esté aquí y
 * mencione H lo encuentra la verificación, que recorre las mismas colecciones y además las de `COLECCIONES_A_VIGILAR`.
 */
export const COLECCIONES = Object.freeze([
  'users', 'publicProfiles', 'posts', 'comments', 'votes', 'commentVotes', 'likes', 'follows', 'econtacts',
  'conversations', 'notifications', 'communities', 'characterAutonomy', 'characterMemories', 'characterEncargos',
  'pageFollows', 'businessFollows', 'reports', 'entities', 'accounts', 'boostCampaigns',
]);
/** Subcolecciones, por grupo (collectionGroup). `pollVotes`, `bookmarks` y `preferencias` van por CUENTA: no se tocan. */
export const GRUPOS = Object.freeze([
  'messages', 'members', 'blockedUsers', 'character', 'characterInbox', 'characterLog', 'characterMaterial', 'history',
]);
/** Colecciones cuyos documentos son de la cara si mencionan E: su autor (para `rastros(..., esDeLaCara)`). */
export const ES_DE_LA_CARA = (coleccion, datos, E) => {
  const ultima = String(coleccion).split('/').pop();
  if (coleccion === 'users' || ultima === 'publicProfiles') return datos?.uid === E;
  if (ultima === 'posts' || ultima === 'comments') return datos?.userId === E;
  if (ultima === 'messages') return datos?.senderId === E;
  return false;
};

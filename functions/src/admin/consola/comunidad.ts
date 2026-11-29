import { FieldPath, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { DIA_MS, contar, inicioDelDiaUtc, ms, txt, ultimosDias } from './comun';
import { CATALOGO_DE_LOCALES, localeValido } from './idiomas';

/**
 * CUENTAS Y COMUNIDAD, SOLO AGREGADOS. Nada de esta lectura identifica a nadie: cifras, días y países. En particular,
 * los Perfiles Weë se CUENTAN, pero nunca se dice de qué cuenta es cada uno (eso es `cuentas.revelarVinculo`, solo el
 * dueño, con motivo y auditado).
 *
 * Fuentes (esquema real de la app, PR #50):
 *   · cuentas: `accounts/{id}.createdAt` (número en ms, lo escribe `identity/cuentas.ts`);
 *   · caras: `users.profileType` = 'real' | 'hidi' (Perfil Weë, identificador heredado);
 *   · país: `users.country` (ISO) del Perfil Real, el que declara la persona al registrarse;
 *   · ËContacts: `econtacts.status` = 'accepted' | 'pending';
 *   · publicaciones: `posts` (`isWeel` para los Weëls, `motor` para los titulares de los motores, `respondeA.postId`
 *     para un Weël que comenta otra publicación — «Haz tu Weël sobre esto»).
 *
 * Los recuentos usan `count()` (una lectura por cada 1000 documentos contados). El país se calcula leyendo solo el
 * campo `country` de los Perfiles Reales hasta un techo: por encima, `parcial: true`. Cuando Weë crezca, esto pasa a un
 * agregado que se actualiza al registrarse (pendiente, ver 03-construccion.md).
 */
const TECHO_PAISES = 5000;
const TECHO_TITULARES = 300;

export const crearComunidad = ({ db, ahora = Date.now }: { db: Firestore; ahora?: () => number }) => ({
  async resumen() {
    const t = ahora();
    const hoy0 = inicioDelDiaUtc(t);
    const dias = ultimosDias(t, 30);
    const cuentas = db.collection('accounts');
    const users = db.collection('users');
    const posts = db.collection('posts');
    const desde = (n: number) => hoy0 - (n - 1) * DIA_MS;

    const [total, altasHoy, altas7d, altas30d, reales, wee, aceptados, pendientes, publicaciones, weels, titulares] = await Promise.all([
      contar(cuentas),
      contar(cuentas.where('createdAt', '>=', hoy0)),
      contar(cuentas.where('createdAt', '>=', desde(7))),
      contar(cuentas.where('createdAt', '>=', desde(30))),
      contar(users.where('profileType', '==', 'real')),
      contar(users.where('profileType', '==', 'hidi')),
      contar(db.collection('econtacts').where('status', '==', 'accepted')),
      contar(db.collection('econtacts').where('status', '==', 'pending')),
      contar(posts),
      contar(posts.where('isWeel', '==', true)),
      contar(posts.where('motor.seccion', '>', '')),
    ]);

    /* Altas por día: un recuento por día (30 lecturas agregadas), sin leer las cuentas. */
    const altasPorDia = await Promise.all(dias.map(async (dia, i) => {
      const ini = desde(30) + i * DIA_MS;
      return { dia, altas: await contar(cuentas.where('createdAt', '>=', ini).where('createdAt', '<', ini + DIA_MS)) };
    }));

    /* Publicaciones de los últimos 30 días: solo dos campos de cada una. */
    const recientes = await posts.where('createdAt', '>=', Timestamp.fromMillis(desde(30))).select('createdAt', 'isWeel', 'motor', 'respondeA').get();
    const porDia = new Map(dias.map((d) => [d, { publicaciones: 0, weels: 0 }]));
    let publicaciones7d = 0, weels7d = 0, titulares7d = 0, weelsSobreTitulares = 0;
    const titularesRecientes = new Set<string>();
    const respondidos = new Set<string>();
    for (const doc of recientes.docs) {
      const p = doc.data();
      const c = ms(p.createdAt);
      if (c === null) continue;
      const dia = new Date(c).toISOString().slice(0, 10);
      const f = porDia.get(dia);
      if (f) { f.publicaciones += 1; if (p.isWeel === true) f.weels += 1; }
      const enSemana = c >= desde(7);
      if (enSemana) { publicaciones7d += 1; if (p.isWeel === true) weels7d += 1; }
      if (p.motor && typeof p.motor === 'object') { if (enSemana) { titulares7d += 1; if (titularesRecientes.size < TECHO_TITULARES) titularesRecientes.add(doc.id); } }
      const responde = txt((p.respondeA as { postId?: unknown } | undefined)?.postId);
      if (p.isWeel === true && responde) respondidos.add(responde);
    }
    const conWeel = [...titularesRecientes].filter((id) => respondidos.has(id)).length;
    /* Weëls (30 días) que comentan un titular de los últimos 7 días. */
    weelsSobreTitulares = recientes.docs.filter((d) => { const p = d.data(); const r = txt((p.respondeA as { postId?: unknown } | undefined)?.postId); return p.isWeel === true && !!r && titularesRecientes.has(r); }).length;

    /* Países: el `country` del Perfil Real. Solo ese campo, por identificador, hasta el techo. */
    /* … y el idioma ELEGIDO (`language`) y la fecha de la cara real, para los agregados de idioma. Nada sale por persona. */
    const paisesSnap = await users.where('profileType', '==', 'real').orderBy(FieldPath.documentId()).select('country', 'language', 'createdAt').limit(TECHO_PAISES).get();
    const paises = new Map<string, number>();
    const idiomas = new Map<string, number>();
    const cruce = new Map<string, number>();
    let sinPais = 0, sinIdioma = 0;
    /* Semanas de lunes a domingo (UTC): la actual y las 7 anteriores. */
    const diaSemana = (new Date(hoy0).getUTCDay() + 6) % 7;
    const lunes = hoy0 - diaSemana * DIA_MS;
    const semanas = Array.from({ length: 8 }, (_, i) => lunes - (7 - i) * 7 * DIA_MS);
    const porSemana = semanas.map(() => ({ porLocale: new Map<string, number>(), sinIdioma: 0 }));
    for (const doc of paisesSnap.docs) {
      const x = doc.data();
      const c = txt(x.country);
      const pais = c && /^[A-Z]{2}$/.test(c) ? c : null;
      const locale = localeValido(x.language);
      if (pais) paises.set(pais, (paises.get(pais) ?? 0) + 1); else sinPais += 1;
      if (locale) idiomas.set(locale, (idiomas.get(locale) ?? 0) + 1); else sinIdioma += 1;
      if (pais && locale) cruce.set(`${pais}|${locale}`, (cruce.get(`${pais}|${locale}`) ?? 0) + 1);
      const creado = ms(x.createdAt);
      if (creado !== null && creado >= semanas[0]) {
        const i = Math.min(7, Math.floor((creado - semanas[0]) / (7 * DIA_MS)));
        if (locale) porSemana[i].porLocale.set(locale, (porSemana[i].porLocale.get(locale) ?? 0) + 1); else porSemana[i].sinIdioma += 1;
      }
    }
    const conUsuarios = new Set(idiomas.keys());

    return {
      cuentas: { total, altasHoy, altas7d, altas30d },
      altasPorDia,
      perfiles: { reales, wee },
      econtacts: { aceptados, pendientes },
      paises: { items: [...paises.entries()].map(([pais, cuentas]) => ({ pais, cuentas })).sort((a, b) => b.cuentas - a.cuentas), sinPais, examinados: paisesSnap.size, parcial: paisesSnap.size === TECHO_PAISES },
      idiomas: {
        items: [...idiomas.entries()].map(([locale, usuarios]) => ({ locale, usuarios })).sort((a, b) => b.usuarios - a.usuarios || a.locale.localeCompare(b.locale)),
        sinIdioma,
        examinados: paisesSnap.size,
        parcial: paisesSnap.size === TECHO_PAISES,
        catalogo: [...CATALOGO_DE_LOCALES],
        /* Los locales que ofrece la app y que nadie ha elegido (todavía). */
        sinUsuarios: CATALOGO_DE_LOCALES.filter((l) => !conUsuarios.has(l)),
      },
      /* País del registro × idioma elegido: aquí se ve, p. ej., quién en Perú usa Weë en inglés. */
      paisIdioma: { items: [...cruce.entries()].map(([k, usuarios]) => { const [pais, locale] = k.split('|'); return { pais, locale, usuarios }; }).sort((a, b) => b.usuarios - a.usuarios || a.pais.localeCompare(b.pais)) },
      idiomasPorSemana: {
        semanas: semanas.map((inicio, i) => ({
          inicio: new Date(inicio).toISOString().slice(0, 10),
          items: [...porSemana[i].porLocale.entries()].map(([locale, altas]) => ({ locale, altas })).sort((a, b) => b.altas - a.altas),
          sinIdioma: porSemana[i].sinIdioma,
        })),
      },
      actividad: {
        publicaciones, publicaciones7d, weels, weels7d, titulares, titulares7d, weelsSobreTitulares,
        /* «Titulares con Weël local»: de los titulares de los últimos 7 días, cuántos tienen al menos un Weël que los comenta. */
        titularesConWeel: { examinados: titularesRecientes.size, conWeel: conWeel, porcentaje: titularesRecientes.size ? conWeel / titularesRecientes.size : null },
      },
      porDia: dias.map((dia) => ({ dia, ...(porDia.get(dia) ?? { publicaciones: 0, weels: 0 }) })),
      fuente: 'accounts, users, econtacts, posts',
    };
  },
});

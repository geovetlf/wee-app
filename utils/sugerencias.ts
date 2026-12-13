/*
 * «SUGERENCIAS PARA TI» — LAS REGLAS (cabezal A, decisión del dueño del 2026-11-29). Pura y sin importaciones: la
 * ejecuta functions/test/sugerencias-privacidad.test.mjs, que es la guarda de todo lo de abajo.
 *
 * LA REGLA DE PRIVACIDAD, OBLIGATORIA. Un Perfil Real y un Perfil Weë de la misma persona NUNCA aparecen relacionados ni
 * sugeridos juntos, ni con una señal que deje deducir que son la misma persona. Por eso:
 *
 *  1. SOLO LA CARA PUESTA. Lo que entra aquí —contactos, comunidades, descartes— es de la cara activa y de nadie más. La
 *     cuenta no aparece: este archivo no conoce `linkedAccountId`, ni `cuentaDeIdentidad`, ni `accounts`.
 *  2. NUNCA TUS OTRAS CARAS. Ninguna de las caras de tu cuenta se te sugiere, ni una Página que presente una de ellas.
 *  3. NADA CRUZADO AL LANZAR. Al Perfil Real solo se le sugieren Perfiles Reales; al Perfil Weë, solo Perfiles Weë. Las
 *     Páginas (entidad del Account, no una cara) valen para las dos.
 *  4. MOTIVOS TEMÁTICOS, NUNCA SOCIALES. «Popular en Weë Designers», «Nuevo en Weë», «Página». Jamás «porque sigues a X»
 *     ni «contactos en común»: un recuento así entre caras delataría el vínculo.
 *  5. «NO ME INTERESA» = 90 DÍAS sin volver a ver esa sugerencia, apuntado por la cara que lo pidió.
 */

export type TipoDeCara = 'real' | 'wee';

export interface Candidata {
  /** La referencia PÚBLICA con la que se abre (el uid de la cara o el id de la Página). */
  id: string;
  /** Solo personas: el uid guardado de esa cara, si es distinto de `id`. Sirve SOLO para excluir (tus caras, tus contactos). */
  uid?: string;
  clase: 'persona' | 'pagina';
  /** Solo personas: qué cara es. */
  tipo?: TipoDeCara;
  nombre: string;
  foto?: string;
  /** Solo personas: las comunidades públicas de esa cara. */
  comunidades?: readonly string[];
  /** Solo Páginas: la referencia pública de la cara que la presenta (o vacío). */
  presentadaPor?: string;
  creadaMs?: number;
}

export interface ContextoDeSugerencias {
  /** La cara puesta. Todo lo demás sale de ella. */
  caraActiva: string;
  tipoActiva: TipoDeCara;
  /** TODAS las caras de tu cuenta, para no sugerirte ninguna. Solo se usan para excluir. */
  misCaras: readonly string[];
  /** Los contactos de la cara puesta (ya los tienes: no se sugieren). */
  contactos: readonly string[];
  /** Las comunidades de la cara puesta. */
  comunidadesDeLaCara: readonly string[];
  /** Lo descartado por la cara puesta: id → hasta cuándo (ms). */
  descartadas: Readonly<Record<string, number>>;
  ahora: number;
}

export type Motivo =
  | { clave: 'home.suggestionPopularIn'; comunidad: string }
  | { clave: 'home.suggestionNewOnWee' }
  | { clave: 'home.suggestionPage' };

export interface Sugerencia extends Candidata {
  motivo: Motivo;
}

/** Las únicas claves de motivo que existen: temáticas. La guarda falla si aparece otra. */
export const MOTIVOS_PERMITIDOS = ['home.suggestionPopularIn', 'home.suggestionNewOnWee', 'home.suggestionPage'] as const;
export const DIAS_DE_DESCARTE = 90;
export const MAXIMO_DE_SUGERENCIAS = 5;

/** Hasta cuándo dura un «No me interesa» pedido ahora. */
export const hastaDelDescarte = (ahora: number): number => ahora + DIAS_DE_DESCARTE * 24 * 60 * 60 * 1000;

export const filtrarSugerencias = (candidatas: readonly Candidata[], ctx: ContextoDeSugerencias): Sugerencia[] => {
  const mias = new Set([ctx.caraActiva, ...ctx.misCaras]);
  const contactos = new Set(ctx.contactos);
  const comunidades = new Set(ctx.comunidadesDeLaCara);
  const vistas = new Set<string>();
  const salida: (Sugerencia & { comunes: number })[] = [];

  for (const c of candidatas) {
    if (!c || !c.id || vistas.has(c.id)) continue;
    vistas.add(c.id);
    if (mias.has(c.id) || (c.uid && mias.has(c.uid))) continue; // 2: nunca una cara tuya
    if ((ctx.descartadas[c.id] ?? 0) > ctx.ahora || (c.uid && (ctx.descartadas[c.uid] ?? 0) > ctx.ahora)) continue; // 5: «No me interesa» vigente
    if (c.clase === 'pagina') {
      if (c.presentadaPor && mias.has(c.presentadaPor)) continue; // 2: ni la Página que presenta una cara tuya
      salida.push({ ...c, motivo: { clave: 'home.suggestionPage' }, comunes: 0 });
      continue;
    }
    if (c.tipo !== ctx.tipoActiva) continue; // 3: nada cruzado Real↔Weë
    if (contactos.has(c.id) || (c.uid && contactos.has(c.uid))) continue;
    const comun = (c.comunidades || []).find((id) => comunidades.has(id));
    const comunes = (c.comunidades || []).filter((id) => comunidades.has(id)).length;
    salida.push({ ...c, motivo: comun ? { clave: 'home.suggestionPopularIn', comunidad: comun } : { clave: 'home.suggestionNewOnWee' }, comunes });
  }

  /* Personas primero (las de más comunidades en común con ESTA cara, luego las más nuevas), hasta 4; las Páginas completan. */
  const orden = (a: { comunes: number; creadaMs?: number }, b: { comunes: number; creadaMs?: number }) => b.comunes - a.comunes || (b.creadaMs ?? 0) - (a.creadaMs ?? 0);
  const paginas = salida.filter((s) => s.clase === 'pagina').sort(orden);
  const personas = salida.filter((s) => s.clase === 'persona').sort(orden).slice(0, MAXIMO_DE_SUGERENCIAS - (paginas.length > 0 ? 1 : 0));
  return [...personas, ...paginas].slice(0, MAXIMO_DE_SUGERENCIAS).map(({ comunes: _c, ...s }) => s);
};

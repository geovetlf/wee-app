import type { Post } from '../services/firestoreService';
import { SECCIONES_VISIBLES } from '../constants/motoresDeContenido';
import { idiomaBase } from './paisDeContenido';

/**
 * PREFERENCIAS DE SECCIONES (decisión del dueño, 2026-11-27: los titulares no se moderan; «lo que sí pueden elegir son
 * preferencias de contenido o categorías: hay gente que prefiere más gaming que otro»).
 *
 * Cada persona dice, sección por sección, si quiere ver MÁS, lo NORMAL o NADA de sus titulares. Solo afecta a los
 * titulares de los motores de contenido; lo que publica la gente no se toca. Puro y sin red, para poder probarlo.
 */
export type NivelDeSeccion = 'mas' | 'normal' | 'ninguna';
export const NIVELES: readonly NivelDeSeccion[] = ['mas', 'normal', 'ninguna'];
export type PreferenciasDeContenido = Readonly<Record<string, NivelDeSeccion>>;

/** Solo secciones conocidas y niveles válidos; lo demás se ignora (lo ausente es «normal»). */
export const leerPreferencias = (d: unknown): PreferenciasDeContenido => {
  const o = (d && typeof d === 'object' ? (d as Record<string, unknown>).secciones : null) as Record<string, unknown> | null;
  const fuera: Record<string, NivelDeSeccion> = {};
  if (!o || typeof o !== 'object') return fuera;
  for (const s of SECCIONES_VISIBLES) {
    const v = o[s.id];
    if (v === 'mas' || v === 'ninguna') fuera[s.id] = v;
  }
  return fuera;
};

export const nivelDe = (prefs: PreferenciasDeContenido, seccion: string | undefined): NivelDeSeccion =>
  (seccion && prefs[seccion]) || 'normal';

/** Cuántos puestos sube, como mucho, un titular de una sección elegida con «más» (un empujón suave, no un muro). */
export const SUBIDA_MAXIMA = 3;

/** El país elegido a mano en «Tus secciones», o null (entonces manda el del aparato: `utils/paisDeContenido.ts`). */
export const leerPaisElegido = (d: unknown): string | null => {
  const v = d && typeof d === 'object' ? (d as Record<string, unknown>).pais : null;
  return typeof v === 'string' && /^[A-Z]{2}$/.test(v) ? v : null;
};

/**
 * Aplica las preferencias a una página del feed:
 *   · titulares POR ZONA: un titular nacional de OTRO país no se ve (en España no salen los de Perú); los
 *     internacionales (`motor.pais` null) se ven en todas partes; sin país conocido, se ven todos;
 *   · «ninguna»: sus titulares no se ven;
 *   · «más»: sus titulares suben hasta SUBIDA_MAXIMA puestos (sin saltarse a otro titular «más»);
 *   · titulares EN SU IDIOMA (decisión del dueño, 2026-11-27: «que a cada país le aparezcan las publicaciones
 *     automáticas en su idioma»): los nacionales de MI país se ven siempre (sus medios ya escriben en la lengua del
 *     país); los demás —internacionales, o nacionales cuando no se sabe el país— solo en MI idioma de Weë. Si en esta
 *     página no hay ninguno en mi idioma, se ven los de inglés; si tampoco, todos (nunca se queda vacío por el idioma);
 *   · lo que publica la gente queda tal cual y en su orden.
 */
export const aplicarPreferencias = (
  posts: readonly Post[],
  prefs: PreferenciasDeContenido,
  miPais: string | null = null,
  miIdioma: string | null = null,
): Post[] => {
  const deOtroPais = (p: Post): boolean => !!(p.motor && p.motor.pais && miPais && p.motor.pais !== miPais);
  const delMioPais = (p: Post): boolean => !!(p.motor && p.motor.pais && miPais && p.motor.pais === miPais);
  const porZona = posts.filter((p) => !(p.motor && (nivelDe(prefs, p.motor.seccion) === 'ninguna' || deOtroPais(p))));
  /*
   * Qué idioma se acepta, SECCIÓN POR SECCIÓN, en lo que no es de mi país: el mío, si esa sección lo tiene; si no,
   * inglés; si tampoco, cualquiera. Así ninguna sección se queda vacía (dueño, 2026-11-27: «lo que no se pueda, en
   * inglés, pero que esté lleno»): un filipino ve sus titulares en filipino donde los hay y en inglés donde no.
   */
  const mio = idiomaBase(miIdioma);
  const idiomasPorSeccion = new Map<string, Set<string>>();
  for (const p of porZona) {
    if (!p.motor || delMioPais(p)) continue;
    const s = p.motor.seccion ?? '';
    if (!idiomasPorSeccion.has(s)) idiomasPorSeccion.set(s, new Set());
    idiomasPorSeccion.get(s)!.add(idiomaBase(p.motor.idioma));
  }
  const aceptadoEn = (seccion: string): string | null => {
    const hay = idiomasPorSeccion.get(seccion);
    if (!mio || !hay) return null;
    return hay.has(mio) ? mio : hay.has('en') ? 'en' : null;
  };
  const visibles = porZona.filter((p) => {
    if (!p.motor || delMioPais(p)) return true;
    const aceptado = aceptadoEn(p.motor.seccion ?? '');
    return aceptado === null || idiomaBase(p.motor.idioma) === aceptado;
  });
  const salida = [...visibles];
  for (let i = 0; i < salida.length; i++) {
    const p = salida[i];
    if (!p.motor || nivelDe(prefs, p.motor.seccion) !== 'mas') continue;
    let destino = i;
    while (destino > 0 && i - destino < SUBIDA_MAXIMA) {
      const antes = salida[destino - 1];
      if (antes.motor && nivelDe(prefs, antes.motor.seccion) === 'mas') break;
      destino--;
    }
    if (destino !== i) {
      salida.splice(i, 1);
      salida.splice(destino, 0, p);
    }
  }
  return salida;
};

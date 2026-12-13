/**
 * LO QUE SE PUEDE AÑADIR A MYWEËS, Y CÓMO SE LLAMA.
 *
 * Este catálogo guarda CLAVES, no frases: se importa fuera de React, donde no
 * hay traductor. Quien pinta resuelve —`t(clave)` para lo que es interfaz, el
 * nombre tal cual para lo que es marca—.
 *
 * Solo destinos con ruta real: la tabla de rutas está en `utils/myWees.ts`
 * (`destinoDeAcceso`) y los identificadores son los mismos. Añadir aquí un
 * destino sin su ruta allí no compila.
 */
import { NombreDeIcono } from '../components/icons/trazosDeWee';
import { AccesoDeMyWees, ExperienciaDeMyWees, FuncionDeMyWees } from '../utils/myWees';
import { getExperienceById } from './weeExperiences';
import type { Traductor } from '../i18n/traducir';

/**
 * LOS NOMBRES VISIBLES DE LAS EXPERIENCIAS (decisión del dueño, 2026-11-15).
 *
 * Pegados —WeëStudio, WeëDesign…— salvo Weë Brain. Son marca: se escriben igual
 * en todos los idiomas y no pasan por el diccionario. Los ids no cambian
 * (`business` sigue siendo el de WeëFashion): lo que cambia es lo que se lee.
 *
 * Es la fuente de estos nombres para las superficies del rediseño (MyWeës e
 * Historial). El catálogo de siempre, `constants/weeExperiences.ts`, conserva
 * su grafía hasta que se decida extenderla al resto de la app.
 */
export const NOMBRE_VISIBLE_DE_EXPERIENCIA: Readonly<Record<ExperienciaDeMyWees | 'studio', string>> = {
  /* Sin WeëDesign ni WeëMusic: no existen en el lanzamiento (decisión del dueño, 2026-11-27). */
  studio: 'WeëStudio',
  chef: 'WeëChef',
  business: 'WeëFashion',
  travel: 'WeëTravel',
  brain: 'Weë Brain',
};

/** El nombre corto del chip de Weë Brain en la tarjeta de WeëAI. Marca: igual en todos los idiomas. */
export const NOMBRE_CORTO_DE_BRAIN = 'Brain';

/** El nombre visible de una experiencia por su id; si no es una de las de arriba, el que traiga el catálogo. */
export const nombreVisibleDeExperiencia = (id: string, respaldo: string): string =>
  (NOMBRE_VISIBLE_DE_EXPERIENCIA as Record<string, string>)[id] ?? respaldo;

export interface FuncionAnadible {
  id: FuncionDeMyWees;
  icono: NombreDeIcono;
  /** La clave de i18n del nombre. `null` en la agenda: su nombre —ËContact o ẄContact— depende del perfil activo y lo da `useIdentidadActiva`. */
  clave: string | null;
}

/** Las funciones de Weë que se pueden añadir, en el orden en que se ofrecen. */
export const FUNCIONES_ANADIBLES: FuncionAnadible[] = [
  { id: 'pages', icono: 'documento', clave: 'menu.pages' },
  { id: 'projects', icono: 'carpeta', clave: 'menu.projectsTitle' },
  { id: 'creations', icono: 'galeria', clave: 'creaciones.title' },
  { id: 'saved', icono: 'marcador', clave: 'menu.saved' },
  { id: 'history', icono: 'reloj', clave: 'menu.history' },
  { id: 'communities', icono: 'comunidades', clave: 'menu.communities' },
  { id: 'weels', icono: 'weels', clave: 'menu.weels' },
  { id: 'explore', icono: 'brujula', clave: 'menu.explore' },
  { id: 'contacts', icono: 'econtact', clave: null },
  { id: 'messages', icono: 'weetalk', clave: 'nav.messages' },
  { id: 'credits', icono: 'credits', clave: 'menu.credits' },
];

/**
 * Nombre, icono y grupo de un acceso, resueltos al pintar (la pantalla MyWeës y el desplegable del ☰ usan esta misma).
 * Lo que es marca no se traduce; lo que escribió una persona (el nombre de una página o de un proyecto), tampoco.
 * `nombreVivo` es el nombre leído ahora del destino, si quien pinta lo tiene; si no, el guardado.
 */
export const pintarAcceso = (
  a: AccesoDeMyWees,
  t: Traductor,
  nombreLista: string,
  nombreVivo?: string,
): { nombre: string; icono: NombreDeIcono; detalle: string } => {
  if (a.tipo === 'experiencia') {
    const exp = getExperienceById(a.ref);
    return { nombre: nombreVisibleDeExperiencia(a.ref, exp?.name ?? a.ref), icono: (exp?.icono as NombreDeIcono) ?? 'capas', detalle: t('mywees.groupExperiences') };
  }
  if (a.tipo === 'funcion') {
    const fn = FUNCIONES_ANADIBLES.find((f) => f.id === a.ref);
    return { nombre: fn?.clave ? t(fn.clave) : nombreLista, icono: fn?.icono ?? 'capas', detalle: t('mywees.groupFeatures') };
  }
  const nombre = nombreVivo || a.titulo || t('common.notAvailable');
  return a.tipo === 'pagina' ? { nombre, icono: 'documento', detalle: t('menu.pages') } : { nombre, icono: 'carpeta', detalle: t('menu.projectsTitle') };
};

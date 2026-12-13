/**
 * EL ALCANCE DE WEËAI EN EL LANZAMIENTO (decisión del dueño, 2026-11-27).
 *
 * WeëAI sirve para tres cosas: crear Weëls (vídeos de hasta 30 s), subir o crear imágenes y cambiar la foto del Perfil
 * Real o del Perfil Weë («Editar mi foto» / «Transforma tu foto»). Además:
 *
 *  · Weë Music y Weë Design NO EXISTEN en el lanzamiento, ni escondidos: sin puerta, sin fila, sin nombre y sin ruta que se
 *    abra escribiendo la dirección. El id `design` sigue vivo POR DENTRO porque es el de «Imagen»
 *    (`utils/publicacionDeWeeAi.ts`, `EXPERIENCIA_DE`) y viaja en los trabajos ya guardados: lo que se retira es el
 *    producto con su nombre y su pantalla (`DesignScreen`), no la capacidad de crear imágenes.
 *  · Weë Filmmaker deja de existir como producto: solo quedan los cortos de «Video corto». Su puerta sigue siendo
 *    `FILMMAKER_EN_LA_APP` (constants/studioExperiences.ts), cerrada, y con ella la producción (`Production`); el mundo 3D,
 *    `MUNDO_3D_EN_LA_APP`, cerrada.
 *  · Weë Chef y Weë Travel son FUNCIONES SORPRESA (aclaración del dueño, 2026-11-27: NO escondidas): no son la acción
 *    principal —esa sigue siendo Imagen, Video corto y Editar mi foto—, pero se ven y se tocan directamente en la portada
 *    de WeëAI, en una fila de chips pequeños y discretos (`SORPRESAS_DE_WEEAI`, pintada por
 *    `components/weeai/SorpresasDeWeeAi.tsx`), junto a otras funciones que ya existen de verdad (Moda, el avatar del
 *    Perfil Weë) y un «Ver todos» que abre Herramientas. Cada chip abre la función REAL con su camino de siempre: de
 *    Chef, la conversación guiada desde la foto de la nevera; de Travel, la conversación guiada que arma el viaje
 *    (`CreatorFlow` con `travel`), nunca las pantallas de la demo YC.
 *
 * Es un catálogo de visibilidad, no un router (CLAUDE.md regla 10): nadie decide aquí qué IA trabaja. Nada se borra del
 * servidor ni de los datos: es apagar y ocultar. Lo vigila `functions/test/weeai-lanzamiento.test.mjs`.
 */
import type { MainStackParamList } from '../navigation/MainStackNavigator';
import { experienceLabel } from './weeExperiences';
import { nombreVisibleDeExperiencia } from './myWeesDestinos';
import { tipoDeExperiencia, TipoDeCreacion } from '../utils/publicacionDeWeeAi';

/** Las experiencias retiradas del lanzamiento: sin puerta en ninguna parte y sin pantalla propia. */
export const EXPERIENCIAS_RETIRADAS: readonly string[] = Object.freeze(['music', 'design']);

/** Las experiencias que entran como funciones sorpresa (chips de la portada de WeëAI, Herramientas y la derivación de Weë Brain). */
export const FUNCIONES_SORPRESA: readonly string[] = Object.freeze(['chef', 'travel']);

/** La pantalla propia de Weë Design (`Design`, `/design`). Cerrada: el producto no existe en el lanzamiento. */
export const WEE_DESIGN_EN_LA_APP = false;

/** Las pantallas DEMO de Weë Travel (`Travel`, `/travel/...`, datos inventados de la demo YC). Cerradas: lo alcanzable es la conversación real. */
export const TRAVEL_DEMO_EN_LA_APP = false;

export const estaRetirada = (id: string | null | undefined): boolean => !!id && EXPERIENCIAS_RETIRADAS.includes(id);

/** El nombre de las tres acciones de WeëAI, con las claves de sus puertas (las mismas de la portada). */
const CLAVE_DE_ACCION: Record<TipoDeCreacion, string> = { imagen: 'publicar.puertaImagen', video: 'publicar.puertaVideo', editar: 'publicar.puertaEditar' };

/**
 * CÓMO SE ROTULA UNA EXPERIENCIA EN LO QUE SE VE DESPUÉS DE CREAR (Historial, la derivación de Weë Brain): las tres
 * acciones de WeëAI con el nombre de su puerta («Imagen», «Video corto», «Editar mi foto») —nunca «WeëDesign» ni
 * «WeëStudio»—; una retirada (Weë Music), «WeëAI»; lo demás, con su nombre visible de siempre.
 */
export const rotuloDeExperiencia = (exp: { id: string; name: string }, t: (clave: string) => string): string => {
  const tipo = tipoDeExperiencia(exp.id);
  if (tipo) return t(CLAVE_DE_ACCION[tipo]);
  if (estaRetirada(exp.id)) return t('nav.weeAi');
  return nombreVisibleDeExperiencia(exp.id, experienceLabel(exp, t));
};

/** Una navegación de la pila principal, escrita aquí y nunca leída de la dirección. */
export interface DestinoCerrado {
  ruta: keyof MainStackParamList;
  params?: Record<string, unknown>;
}

/**
 * A dónde va quien abre `Specialist { id }` de una sección que no se ofrece así en el lanzamiento —por la dirección
 * (`/weeai/seccion/music`), un acceso viejo de MyWeës o un enlace antiguo—. `null` = la sección se abre como siempre.
 *
 *  · Music y Design: a la portada de WeëAI, sin nada que lo recuerde.
 *  · Travel: a su conversación real, no a la portada de la demo.
 */
export const destinoDeSeccionCerrada = (id: string | null | undefined): DestinoCerrado | null => {
  if (estaRetirada(id)) return { ruta: 'WeeCreator' };
  if (id === 'travel' && !TRAVEL_DEMO_EN_LA_APP) return { ruta: 'CreatorFlow', params: { experienceId: 'travel' } };
  return null;
};

/**
 * LOS CHIPS DE «TAMBIÉN PUEDES…» DE LA PORTADA DE WEËAI (aclaración del dueño, 2026-11-27).
 *
 * Guarda CLAVES, no frases (CLAUDE.md regla 8): quien pinta resuelve con `t()`. Los `preset` y los ids viajan al servidor
 * tal cual —son los de las tarjetas de siempre de `constants/specialists.ts`—, así que el chip no inventa ningún camino:
 * abre la misma conversación guiada que ya abría la tarjeta de Chef o de Travel, con su pregunta respondida.
 *
 *  · `destino: 'flujo'`: `CreatorFlow` con la experiencia, el `preset` y el objetivo (`claveObjetivo`, traducido al pintar).
 *  · `destino: 'seccion'`: `Specialist { id }`, la pantalla real de esa sección (hoy, Moda = `business`).
 *  · `destino: 'avatar'`: el avatar del Perfil Weë (o crearlo, si aún no hay), como en Herramientas.
 */
export type DestinoDeSorpresa =
  | { tipo: 'flujo'; experienceId: string; preset: { questionId: string; optionId: string }; claveObjetivo: string }
  | { tipo: 'seccion'; id: string }
  | { tipo: 'avatar' };

export interface SorpresaDeWeeAi {
  id: string;
  /** Un nombre de la familia IconoWee: no se traduce. */
  icono: 'gorro' | 'avion' | 'vestido' | 'perfilWee';
  /** La clave de i18n del texto del chip. */
  clave: string;
  destino: DestinoDeSorpresa;
}

export const SORPRESAS_DE_WEEAI: readonly SorpresaDeWeeAi[] = Object.freeze([
  /* Chef: la foto de la nevera → receta (la tarjeta «Usar mis ingredientes» de siempre, preset `cook`, que pide la foto). */
  { id: 'chef', icono: 'gorro', clave: 'weeai.sorpresaReceta', destino: { tipo: 'flujo', experienceId: 'chef', preset: { questionId: 'what', optionId: 'cook' }, claveObjetivo: 'catalogo.chefAcIngredientsGoal' } },
  /* Travel: te arma el viaje (la tarjeta «Planificar un viaje», preset `plan`): la conversación real, no la demo. */
  { id: 'travel', icono: 'avion', clave: 'weeai.sorpresaViaje', destino: { tipo: 'flujo', experienceId: 'travel', preset: { questionId: 'what', optionId: 'plan' }, claveObjetivo: 'catalogo.travelAcPlanGoal' } },
  /* Moda: la sección de siempre (id histórico `business`). */
  { id: 'moda', icono: 'vestido', clave: 'weeai.filterFashion', destino: { tipo: 'seccion', id: 'business' } },
  /* El avatar del Perfil Weë: cambiar la imagen de la cara Weë, una de las tres cosas para las que sirve WeëAI. */
  { id: 'avatar', icono: 'perfilWee', clave: 'weeai.sorpresaAvatar', destino: { tipo: 'avatar' } },
]);

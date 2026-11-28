/**
 * MOTORES DE CONTENIDO (2026-11-26) · las secciones que PINTA la app.
 *
 * Solo ids, emojis y claves i18n: el nombre visible es «Weë» + el de la sección (`weels.motorSeccion_<id>`), y «Weë» es
 * marca. Las reglas (qué fuentes, qué filtros, cuántos titulares) viven en el servidor (`functions/src/motores`); la
 * app solo enseña lo que el servidor publicó. `motores.test.mjs` comprueba que los ids de aquí y los del servidor son
 * exactamente los mismos.
 */
export interface SeccionVisible { id: string; emoji: string; clave: string }

const s = (id: string, emoji: string): SeccionVisible => ({ id, emoji, clave: `weels.motorSeccion_${id}` });

export const SECCIONES_VISIBLES: readonly SeccionVisible[] = [
  s('mundo', '🌍'), s('pais', '📍'), s('latinoamerica', '🌎'), s('politica', '🏛️'), s('economia', '📈'),
  s('emprendimiento', '🚀'), s('tecnologia', '💻'), s('ciencia', '🔬'), s('salud', '🩺'), s('medio_ambiente', '🌱'),
  s('deportes', '🏅'), s('futbol', '⚽'), s('gaming', '🎮'), s('anime', '🎌'), s('cine_series', '🎬'),
  s('musica', '🎵'), s('arte_diseno', '🎨'), s('fotografia', '📷'), s('moda', '👗'), s('belleza', '💄'),
  s('recetas', '🍳'), s('viajes', '✈️'), s('esoterico', '🔮'), s('mascotas', '🐾'), s('motor', '🚗'),
  s('fitness', '💪'), s('educacion', '🎓'), s('libros', '📚'), s('hogar', '🏠'), s('familia', '👨‍👩‍👧'),
  s('curiosidades', '💡'), s('cultura_internet', '📱'),
];

export const seccionVisible = (id: unknown): SeccionVisible | undefined => SECCIONES_VISIBLES.find((x) => x.id === id);

/** Cuántos Weëls «sobre esto» se enseñan en la fila bajo el titular. */
export const WEELS_SOBRE_ESTO = 10;

/**
 * REGIÓN COMÚN EN «TUS SECCIONES» (leyes de UX §2.12, decisión del dueño del 2026-11-27): las 32 secciones ya no son una
 * lista plana de 96 botones, sino seis grupos con su cabecera. Solo ids y claves (CLAUDE.md regla 8): quien pinta
 * resuelve con `t()`. Los ids de las secciones son los de arriba, tal cual —viajan al servidor en las preferencias—; el
 * grupo es solo cómo se enseñan. `leyes-ux.test.mjs` comprueba que cada sección está en un grupo, y en uno solo.
 */
export interface GrupoDeSecciones { id: string; clave: string; secciones: readonly string[] }

export const GRUPOS_DE_SECCIONES: readonly GrupoDeSecciones[] = [
  { id: 'actualidad', clave: 'weels.motorGrupo_actualidad', secciones: ['mundo', 'pais', 'latinoamerica', 'politica', 'economia', 'emprendimiento'] },
  { id: 'ciencia', clave: 'weels.motorGrupo_ciencia', secciones: ['tecnologia', 'ciencia', 'salud', 'medio_ambiente', 'educacion'] },
  { id: 'deportes', clave: 'weels.motorGrupo_deportes', secciones: ['deportes', 'futbol', 'fitness', 'motor'] },
  { id: 'ocio', clave: 'weels.motorGrupo_ocio', secciones: ['gaming', 'anime', 'cine_series', 'musica', 'libros', 'curiosidades', 'cultura_internet', 'esoterico'] },
  { id: 'estilo', clave: 'weels.motorGrupo_estilo', secciones: ['arte_diseno', 'fotografia', 'moda', 'belleza'] },
  { id: 'vida', clave: 'weels.motorGrupo_vida', secciones: ['recetas', 'viajes', 'mascotas', 'hogar', 'familia'] },
];

/**
 * SUGERENCIA EN CONTEXTO BAJO EL TITULAR (leyes de UX §2.10 y §2.14, decisión del dueño del 2026-11-27): bajo un titular
 * de recetas o de viajes, un enlace pequeño —uno por tarjeta, sin precio— a la función REAL de WeëAI que va con él. El
 * destino NO se inventa aquí: es el id de una función sorpresa de `SORPRESAS_DE_WEEAI` (constants/weeAiLanzamiento.ts),
 * que abre la misma conversación guiada que el chip de la portada. `claveDetalle` es la línea corta que dice qué hace.
 */
export const SUGERENCIA_DE_SECCION: Readonly<Record<string, { sorpresa: string; claveDetalle: string }>> = {
  recetas: { sorpresa: 'chef', claveDetalle: 'catalogo.chefAcIngredientsSubtitle' },
  viajes: { sorpresa: 'travel', claveDetalle: 'catalogo.travelAcPlanSubtitle' },
};

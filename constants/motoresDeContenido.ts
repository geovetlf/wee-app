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

/**
 * MOTORES DE CONTENIDO · LAS SECCIONES (decisión del dueño, 2026-11-26: «Noticias del mundo y todas las secciones
 * posibles»). Cada sección es una cuenta oficial de Weë (su WeëPage) que publica titulares con enlace a su fuente.
 *
 * Aquí solo hay ids, emojis y la página de cada una: los NOMBRES que se ven viven en i18n (`motores.seccion_<id>`),
 * porque un catálogo del servidor no tiene traductor (CLAUDE.md, regla 8). `sensible` marca las secciones que piden más
 * cuidado (política): se pueden pausar en bloque, p. ej. en épocas electorales.
 */
export interface SeccionDeMotor {
  id: string;
  emoji: string;
  /** La WeëPage oficial que firma sus publicaciones. */
  pageId: string;
  sensible?: boolean;
}

const seccion = (id: string, emoji: string, sensible = false): SeccionDeMotor => ({ id, emoji, pageId: `weepage_motor_${id}`, ...(sensible ? { sensible } : {}) });

export const SECCIONES: readonly SeccionDeMotor[] = Object.freeze([
  seccion('mundo', '🌍'),
  /* «Tu país» (2026-11-27): las noticias del país de cada persona (en Perú, Perú; en España, España…). */
  seccion('pais', '📍'),
  seccion('latinoamerica', '🌎'),
  seccion('politica', '🏛️', true),
  seccion('economia', '📈'),
  seccion('emprendimiento', '🚀'),
  seccion('tecnologia', '💻'),
  seccion('ciencia', '🔬'),
  seccion('salud', '🩺'),
  seccion('medio_ambiente', '🌱'),
  seccion('deportes', '🏅'),
  seccion('futbol', '⚽'),
  seccion('gaming', '🎮'),
  seccion('anime', '🎌'),
  seccion('cine_series', '🎬'),
  seccion('musica', '🎵'),
  seccion('arte_diseno', '🎨'),
  seccion('fotografia', '📷'),
  seccion('moda', '👗'),
  seccion('belleza', '💄'),
  seccion('recetas', '🍳'),
  seccion('viajes', '✈️'),
  seccion('esoterico', '🔮'),
  seccion('mascotas', '🐾'),
  seccion('motor', '🚗'),
  seccion('fitness', '💪'),
  seccion('educacion', '🎓'),
  seccion('libros', '📚'),
  seccion('hogar', '🏠'),
  seccion('familia', '👨‍👩‍👧'),
  seccion('curiosidades', '💡'),
  seccion('cultura_internet', '📱'),
]);

export const seccionPorId = (id: unknown): SeccionDeMotor | undefined => SECCIONES.find((s) => s.id === id);

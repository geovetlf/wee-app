/**
 * «ENTRA EN LA ESCENA» (2026-11-26; docs/WITE.md §2.3) · el catálogo que PINTA la app.
 *
 * Solo ids, emojis y claves i18n (los nombres viven en `weels.escena_*` / `weels.figura_*`). Las instrucciones para la
 * IA, el año de muerte de cada figura y la regla de los 100 años viven en el servidor (`functions/src/wite/escenas.ts`):
 * la app no decide qué está permitido, solo enseña lo que el servidor acepta. `wite.test.mjs` comprueba que los ids de
 * aquí y los del servidor son exactamente los mismos.
 */
export interface EscenaVisible { id: string; emoji: string; clave: string }
export interface FiguraVisible { id: string; clave: string }

const escena = (id: string, emoji: string): EscenaVisible => ({ id, emoji, clave: `weels.escena_${id}` });
const figura = (id: string): FiguraVisible => ({ id, clave: `weels.figura_${id}` });

export const ESCENAS_VISIBLES: readonly EscenaVisible[] = [
  escena('independencia_peru', '🎆'),
  escena('machu_picchu_inca', '⛰️'),
  escena('rodaje_accion', '🎬'),
  escena('concierto_azotea', '🎸'),
  escena('estudio_grabacion', '🎙️'),
  escena('barco_epoca', '🚢'),
  escena('alfombra_roja', '⭐'),
  escena('nave_espacial', '🚀'),
  escena('lejano_oeste', '🤠'),
  escena('antigua_roma', '🏛️'),
];

export const FIGURAS_VISIBLES: readonly FiguraVisible[] = [
  figura('pachacutec'),
  figura('tupac_amaru_ii'),
  figura('miguel_grau'),
  figura('san_martin'),
  figura('simon_bolivar'),
  figura('abraham_lincoln'),
  figura('napoleon'),
  figura('julio_cesar'),
  figura('cleopatra'),
  figura('leonardo_da_vinci'),
  figura('juana_de_arco'),
  figura('shakespeare'),
  figura('mozart'),
];

/**
 * Dónde vive (decisión del dueño, 2026-11-26): en WeëAI → Herramientas, NO en el compositor de Weëls, que se queda
 * limpio (solo «Transforma tu foto / tu video»). Oculta mientras esté en false; el servidor tiene además su propia puerta.
 */
export const ENTRA_EN_LA_ESCENA_EN_WEEAI: boolean = false;

/** Los segundos del clip de «Animar» (lo mismo que el servidor). */
export const SEGUNDOS_DE_ANIMACION = 5;

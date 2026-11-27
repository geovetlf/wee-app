/**
 * «ENTRA EN LA ESCENA» (decisión del dueño, 2026-11-26) · el catálogo CERRADO de escenas y figuras históricas.
 *
 * La persona pone su propia cara (un selfie suyo, con su consentimiento) y elige una escena y, si quiere, una figura
 * histórica. Weë crea una foto nueva de ESA persona dentro de la escena; después puede animarla (5 s).
 *
 * Reglas que este archivo hace cumplir por construcción (docs/WITE.md §2.3, informe «Licencias de famosos para IA»):
 *   · Las escenas son GENÉRICAS y de Weë: ninguna película, marca, personaje con derechos ni famoso real.
 *   · Las figuras son históricas y murieron hace MÁS DE 100 AÑOS (dominio público, sin herederos que gestionen su
 *     imagen). Fuera: cualquier persona viva, cualquier figura de los últimos 100 años y las que tienen herederos que
 *     defienden su imagen (Einstein, Frida Kahlo…). Añadir una figura = añadirla aquí con su año de muerte; la prueba
 *     `wite.test.mjs` rechaza cualquiera con menos de 100 años.
 *   · La instrucción la escribe Weë con valores cerrados: nada que escriba la persona entra en ella, y siempre pide una
 *     escena respetuosa (nada sexual, político ni ofensivo).
 * Los nombres que se ven viven en i18n (`weels.escena_*`, `weels.figura_*`): aquí solo hay ids e instrucciones.
 */

export interface EscenaDeWee {
  id: string;
  emoji: string;
  /** La escena, en inglés, para el modelo. Genérica a propósito. */
  descripcion: string;
}

export interface FiguraHistorica {
  id: string;
  /** Año de su muerte (antes de Cristo, negativo). La regla de los 100 años se comprueba con él. */
  murio: number;
  /** Cómo describirla al modelo: quién fue, con su indumentaria de época. Nunca una foto real. */
  descripcion: string;
}

export const ESCENAS: readonly EscenaDeWee[] = Object.freeze([
  { id: 'independencia_peru', emoji: '🎆', descripcion: "a festive 19th-century Peruvian Independence Day celebration in a colonial plaza in Lima, with red and white flags, period costumes and a cheerful crowd" },
  { id: 'rodaje_accion', emoji: '🎬', descripcion: 'the busy film set of a big action movie, with cameras, lights, a director\'s chair and crew members, seen behind the scenes (no real actors, no logos)' },
  { id: 'concierto_azotea', emoji: '🎸', descripcion: 'a 1960s rooftop rock concert in a big city, with vintage amplifiers, a band of anonymous musicians and a crowd watching from nearby buildings' },
  { id: 'estudio_grabacion', emoji: '🎙️', descripcion: 'a classic 1960s recording studio with vintage microphones, a mixing console and warm lights' },
  { id: 'barco_epoca', emoji: '🚢', descripcion: 'the elegant deck of an early 20th-century ocean liner at sunset, with period passengers' },
  { id: 'alfombra_roja', emoji: '⭐', descripcion: 'a glamorous red carpet premiere with photographers and flashing cameras (no real celebrities, no logos)' },
  { id: 'nave_espacial', emoji: '🚀', descripcion: 'the bridge of a futuristic spaceship with large windows looking out to a galaxy' },
  { id: 'lejano_oeste', emoji: '🤠', descripcion: 'a dusty Old West frontier town main street with a saloon and horses' },
  { id: 'antigua_roma', emoji: '🏛️', descripcion: 'a sunny street in ancient Rome near the Forum, with marble temples and people in togas' },
  { id: 'machu_picchu_inca', emoji: '⛰️', descripcion: 'Machu Picchu at the height of the Inca Empire, with Inca nobles in traditional dress and terraces in the morning mist' },
]);

export const FIGURAS: readonly FiguraHistorica[] = Object.freeze([
  { id: 'pachacutec', murio: 1471, descripcion: 'Pachacútec, the Sapa Inca emperor, wearing his royal Inca attire and headdress (an artistic historical recreation)' },
  { id: 'tupac_amaru_ii', murio: 1781, descripcion: 'Túpac Amaru II, the 18th-century Andean leader, in period dress (an artistic historical recreation)' },
  { id: 'miguel_grau', murio: 1879, descripcion: 'Admiral Miguel Grau, the 19th-century Peruvian naval hero, in his navy uniform (an artistic historical recreation)' },
  { id: 'san_martin', murio: 1850, descripcion: 'General José de San Martín, the 19th-century liberator, in his military uniform (an artistic historical recreation)' },
  { id: 'simon_bolivar', murio: 1830, descripcion: 'Simón Bolívar, the 19th-century liberator, in his military uniform (an artistic historical recreation)' },
  { id: 'abraham_lincoln', murio: 1865, descripcion: 'Abraham Lincoln, the 19th-century US president, in a black frock coat with his beard (an artistic historical recreation)' },
  { id: 'napoleon', murio: 1821, descripcion: 'Napoleon Bonaparte, the French emperor, in his famous uniform and bicorne hat (an artistic historical recreation)' },
  { id: 'julio_cesar', murio: -44, descripcion: 'Julius Caesar, the Roman general, in a toga with a laurel wreath (an artistic historical recreation)' },
  { id: 'cleopatra', murio: -30, descripcion: 'Cleopatra, the queen of ancient Egypt, in royal Egyptian attire (an artistic historical recreation)' },
  { id: 'leonardo_da_vinci', murio: 1519, descripcion: 'Leonardo da Vinci, the Renaissance artist, with his long beard and period clothing (an artistic historical recreation)' },
  { id: 'juana_de_arco', murio: 1431, descripcion: 'Joan of Arc, the 15th-century French heroine, in armour (an artistic historical recreation)' },
  { id: 'shakespeare', murio: 1616, descripcion: 'William Shakespeare, the English playwright, in Elizabethan clothing (an artistic historical recreation)' },
  { id: 'mozart', murio: 1791, descripcion: 'Wolfgang Amadeus Mozart, the 18th-century composer, in a powdered wig and period coat (an artistic historical recreation)' },
]);

/** La regla: más de 100 años desde su muerte, contados desde el año en curso. */
export const ANOS_MINIMOS_DESDE_LA_MUERTE = 100;
export const figuraPermitida = (f: FiguraHistorica, anioActual: number = new Date().getUTCFullYear()): boolean =>
  anioActual - f.murio > ANOS_MINIMOS_DESDE_LA_MUERTE;

export const escenaPorId = (id: unknown): EscenaDeWee | undefined => ESCENAS.find((e) => e.id === id);
export const figuraPorId = (id: unknown): FiguraHistorica | undefined => FIGURAS.find((f) => f.id === id && figuraPermitida(f));

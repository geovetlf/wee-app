/*
 * PIEZAS DE LA CÁMARA DEL WEËL: efectos en la cara, stickers y marcos. LAS DISEÑA EL DUEÑO (LISTA-PARA-DISENAR.md);
 * aquí no se inventa ninguna ni se copia nada de otras apps. El cargador nativo es genérico (Piezas.kt): cada pieza es
 * un PNG con transparencia más unos números que dicen dónde va (`PiezaColocada`).
 *
 * CÓMO SE AÑADE UNA PIEZA DEL DUEÑO cuando llegue:
 *   1. El PNG a assets/filtros-weel/<tipo>/<tipo-nombre>.png (caras 1024×1024 de frente y centradas; stickers
 *      512×512; marcos 1080×1920 con el centro transparente).
 *   2. Una entrada en PIEZAS_DISENADAS con su `ancla` (dónde va en la cara), su `centro` (el «punto rojo» de la copia
 *      marcada, en fracciones 0..1 de la imagen) y su `ancho` (en anchos de cara).
 *   3. Su nombre en i18n (`weelCamera.piece_<id>` en todos los idiomas). Los stickers con frases: el texto aparte.
 *
 * Catálogo de CLAVES (CLAUDE.md, regla 8): id, recurso y números se copian tal cual; solo `clave` se traduce.
 */
import { PRUEBA_AVATAR } from './pruebaAvatar';
import type { AnclaDePieza, TipoDePieza } from '../modules/avatar-en-vivo';

export interface PiezaDelCatalogo {
  id: string;
  tipo: TipoDePieza;
  /** Clave i18n del nombre. */
  clave: string;
  /** require() del PNG (lo resuelve `resolverPieza`). */
  recurso: number;
  ancla?: AnclaDePieza;
  centro?: [number, number];
  ancho?: number;
  posicion?: [number, number];
}

/** Las piezas del dueño. VACÍO hasta que entregue sus diseños. */
export const PIEZAS_DISENADAS: readonly PiezaDelCatalogo[] = [];

/**
 * Dianas geométricas de CALIBRACIÓN (modules/avatar-en-vivo/scripts/piezas-de-prueba.mjs): prueban que el cargador
 * coloca, sigue y graba cada tipo. Solo en desarrollo y en los APK de prueba; nunca en la app publicada.
 */
export const PIEZAS_DE_PRUEBA: readonly PiezaDelCatalogo[] = [
  {
    id: 'prueba-cara', tipo: 'cara', clave: 'weelCamera.pieceTestFace',
    recurso: require('../assets/filtros-weel/prueba/cara-prueba.png'),
    ancla: 'ojos', centro: [0.5, 0.5], ancho: 1.15,
  },
  {
    id: 'prueba-sticker', tipo: 'sticker', clave: 'weelCamera.pieceTestSticker',
    recurso: require('../assets/filtros-weel/prueba/sticker-prueba.png'),
    posicion: [0.78, 0.3], ancho: 0.22,
  },
  {
    id: 'prueba-marco', tipo: 'marco', clave: 'weelCamera.pieceTestFrame',
    recurso: require('../assets/filtros-weel/prueba/marco-prueba.png'),
  },
];

/** Lo que se ofrece en la cámara. Sin piezas, la pestaña «Efectos» no aparece. */
export const PIEZAS_WEEL: readonly PiezaDelCatalogo[] = [...PIEZAS_DISENADAS, ...(PRUEBA_AVATAR ? PIEZAS_DE_PRUEBA : [])];

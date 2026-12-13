/*
 * Avatar en vivo de Weë — contrato común (web, Android, iOS). PLANO: ../PLANO.md
 *
 * Todo ocurre en el dispositivo: la cara de la persona nunca sale del teléfono y no se llama a ninguna IA de pago.
 * Este archivo es la ÚNICA definición de los tipos; Kotlin (Contratos.kt) y Swift (Contratos.swift) la copian.
 */

/**
 * Versión del formato «avatar preparado». Si cambia la forma, se sube y los lectores rechazan lo que no conocen.
 * v2 (2026-11-29): profundidad por vértice, giro pseudo-3D, dientes de la foto y párpado con la piel de la foto.
 * Los lectores aceptan SOLO la versión 2: un v1 guardado se vuelve a preparar.
 */
export const VERSION_AVATAR_PREPARADO = 2 as const;

export type RGB = [number, number, number];

/**
 * Lo que devuelve la detección NATIVA sobre la imagen del avatar (MediaPipe Face Landmarker en modo IMAGE).
 * Es la materia prima: `construirAvatarPreparado` (TypeScript, una sola implementación) la convierte en
 * `AvatarPreparado`, que es lo que se guarda junto al Perfil Weë.
 */
export type DeteccionDeAvatar =
  | {
      tipo: 'cara';
      /** Tamaño de la imagen analizada (la original reducida a 768 px de lado mayor como mucho). */
      ancho: number;
      alto: number;
      /** 468 puntos (sin iris) en PÍXELES de esa imagen, sin espejo: [x0, y0, x1, y1, …] (936 números). */
      puntos: number[];
      /**
       * Profundidad de cada uno de los 468 puntos: la `z` de MediaPipe multiplicada por el ancho, en PÍXELES.
       * Negativa = más cerca de la cámara (la nariz). 468 números.
       */
      profundidad: number[];
      /** Color medio de piel alrededor de PUNTOS_PIEL (radio 4 px, ignorando píxeles con alfa < 200). */
      piel: RGB;
      /** Color más oscuro (luminancia 0,3R+0,59G+0,11B) cerca de PUNTOS_PESTANA (ventana x−2..x+2, y−3..y+2). */
      pestana: RGB;
      /** true si la imagen tiene píxeles con alfa < 250 (muestreo cada 97 píxeles). */
      transparente: boolean;
    }
  | { tipo: 'sin-cara'; ancho: number; alto: number; transparente: boolean };

/** El avatar listo para animar. Se calcula UNA vez al crear el Perfil Weë y se guarda (solo datos de la imagen). */
export type AvatarPreparado = AvatarPreparadoMalla | AvatarPreparadoSimple;

interface AvatarPreparadoBase {
  version: typeof VERSION_AVATAR_PREPARADO;
  /** Tamaño en píxeles de la imagen a la que se refieren `vertices`. La textura puede ser de otra resolución (se usa `uv`). */
  ancho: number;
  alto: number;
  origen: { detector: 'mediapipe-face-landmarker'; modelo: 'float16/1'; fecha: string };
}

export interface AvatarPreparadoMalla extends AvatarPreparadoBase {
  tipo: 'malla';
  /** V vértices en píxeles de la imagen: 468 de la cara + 4 anillos × 36 del óvalo + 2 centros de ojo (V = 614). [x, y]×V */
  vertices: number[];
  /** Coordenadas de textura 0..1 de cada vértice (vertices / [ancho, alto]). [u, v]×V */
  uv: number[];
  /**
   * Triángulos ORIENTADOS (orientarTriangulos: producto cruzado ≥ 0 en coordenadas de imagen) del modo «solo cara»
   * y del modo «avatar». Los primeros `nTriCara` índices son la CARA (teselación + abanicos de ojo); el resto son las
   * tiras de pelo y cuello (anillos), que se pintan sin descarte de caras traseras.
   */
  triCara: number[];
  triCabeza: number[];
  /** Alfa por vértice de cada modo (0 = borde difuminado). V números. */
  alfaCara: number[];
  alfaCabeza: number[];
  /** Índices de los vértices centro de ojo derecho e izquierdo (de la persona). */
  cDer: number;
  cIzq: number;
  /** Colores leídos de la imagen para pintar el párpado cerrado (capa sin IA). */
  piel: RGB;
  pestana: RGB;
  /** Profundidad de cada vértice en píxeles (V números). Los anillos van detrás del óvalo; los centros, la media de su contorno. */
  z: number[];
  /** Radio medio del óvalo, en píxeles. Escala la profundidad de los anillos y la normalización de Zn. Mayor que 0. */
  radio: number;
  /** Número de índices de triCara/triCabeza que son la cara (múltiplo de 3). El resto son anillos. */
  nTriCara: number;
  /** Triángulos del hueco de la boca con índices LOCALES a los 20 puntos del interior de la boca (0..19). Múltiplo de 3. */
  triBoca: number[];
  /** Piel de la foto para el párpado de la persona: 34 números (16 contorno + centro, [u, v]). Derecho. */
  uvParpadoDer: number[];
  /** Igual que uvParpadoDer, para el ojo izquierdo de la persona. 34 números. */
  uvParpadoIzq: number[];
  /** Bandas de dientes de la foto pegadas al labio superior: 2 filas × 11 puntos, [u, v] (44 números). */
  uvDientesSup: number[];
  /** Bandas de dientes de la foto pegadas al labio inferior: 2 filas × 11 puntos, [u, v] (44 números). */
  uvDientesInf: number[];
}

export interface AvatarPreparadoSimple extends AvatarPreparadoBase {
  tipo: 'simple';
  /** Altura relativa (0..1) de la línea de la boca del «títere»: la parte de abajo baja con jawOpen. */
  bocaY: number;
  /** true si la imagen es opaca: el pintor recorta un óvalo difuminado (no se toca la imagen guardada). */
  recorteOvalo: boolean;
}

/** Qué se pinta encima de la cámara. Por defecto, con el Perfil Weë: 'avatar'. */
export type ModoAvatar = 'avatar' | 'cara' | 'off';

export type CamaraAvatar = 'frontal' | 'trasera';

/** Estado que la vista nativa manda ~1 vez por segundo y cada vez que cambia `cara`. */
export interface EstadoAvatarEnVivo {
  cara: 'detectada' | 'sin-cara' | 'calibrando';
  fps: number;
  msDeteccion: number;
  delegado: 'GPU' | 'CPU';
  grabando: boolean;
  /** Segundos grabados (0 si no graba). */
  segundos: number;
  /**
   * true si el teléfono está muy caliente (THERMAL_STATUS_SEVERE o peor): se pinta a 15 fps, la detección de la cara
   * se suspende (el avatar se queda quieto) y el retoque se apaga hasta que se enfríe. Auditoría B-6.
   */
  calor?: boolean;
}

/**
 * Filtros gratis de la cámara del Weël (todo en la GPU del teléfono, sin coste): se ven en la vista previa y se graban
 * en el MP4. Los ids de color son los de `constants/filtrosWeel.ts` (y FiltrosDeColor.kt); un id desconocido = 'original'.
 */
export type TipoDePieza = 'cara' | 'sticker' | 'marco';

/** Punto de la cara al que se ancla una pieza de tipo 'cara'. */
export type AnclaDePieza =
  | 'ojos'
  | 'frente'
  | 'coronilla'
  | 'sobre-cabeza'
  | 'nariz'
  | 'labio'
  | 'barbilla'
  | 'mejillas'
  | 'cabeza';

/**
 * Una pieza diseñada por el dueño (efecto en la cara, sticker o marco) lista para pintar. Formato de entrega:
 * LISTA-PARA-DISENAR.md (PNG con transparencia; caras 1024×1024 de frente y centradas, stickers 512×512, marcos
 * 1080×1920 con el centro transparente). Como mucho 8 piezas y un marco; lo que no vale se descarta sin parar la cámara.
 */
export interface PiezaColocada {
  /** [a-z0-9-], estable. */
  id: string;
  tipo: TipoDePieza;
  /** file://, content:// o https:// del Storage de Weë (cualquier otro host se rechaza). */
  imagen: string;
  /** Solo 'cara' (obligatoria): dónde se ancla. */
  ancla?: AnclaDePieza;
  /** Qué punto de la imagen (0..1) cae sobre el ancla: el «punto rojo» del diseño. Por defecto [0,5, 0,5]. */
  centro?: [number, number];
  /** 'cara': ancho en anchos de cara (por defecto 1). 'sticker': fracción del ancho del vídeo (por defecto 0,3). */
  ancho?: number;
  /** 'sticker': centro en el vídeo (0..1). Por defecto el centro. */
  posicion?: [number, number];
  /** 'sticker': grados. */
  rotacion?: number;
  /** 0..1, por defecto 1. */
  opacidad?: number;
}

export interface OpcionesDeGrabacion {
  /** Tope en segundos; se recorta a [1, 30]. Por defecto 30. */
  maxSegundos?: number;
  /** Si el vídeo se guarda como se ve (espejo en la frontal). Por defecto true. */
  espejarGrabacion?: boolean;
}

export interface ResultadoDeGrabacion {
  /** file://… de un MP4 (H.264 + AAC) con la duración en la cabecera (moov no fragmentado). */
  uri: string;
  duracionMs: number;
  ancho: number;
  alto: number;
  conAudio: boolean;
  /** true si paró solo al llegar al tope. */
  porTope: boolean;
}

export type CodigoDeError =
  | 'sin-permiso-camara'
  | 'sin-permiso-microfono'
  | 'camara-ocupada'
  | 'detector-no-disponible'
  | 'avatar-invalido'
  | 'grabacion-fallida'
  | 'ya-grabando'
  | 'no-grabando'
  | 'no-soportado'
  | 'pieza-invalida';

export interface ErrorAvatarEnVivo {
  codigo: CodigoDeError;
  /** Detalle técnico en inglés, solo para registros. La interfaz traduce `codigo` con i18n. */
  detalle?: string;
}

export interface AvatarEnVivoViewProps {
  style?: unknown;
  /** Si la cámara está abierta. false la libera (al cerrar el compositor). */
  activa: boolean;
  camara?: CamaraAvatar;
  modo?: ModoAvatar;
  /** Formato preparado (JSON). null/undefined = sin avatar (se ve la cámara sin filtro). */
  avatar?: AvatarPreparado | null;
  /** Imagen del avatar: file://, content:// o https:// (Storage de Weë). Obligatoria si hay `avatar`. */
  imagenAvatar?: string | null;
  /** Ganancia del gesto, 0,5..1,8. Por defecto 1,1 (como la PoC). */
  intensidad?: number;
  /** Escala del avatar respecto a la cara, 0,8..1,5. Por defecto 1. */
  escala?: number;
  /** Filtro de color (id de `constants/filtrosWeel.ts`). Por defecto 'original'. */
  filtro?: string;
  /** Retoque de piel 0..1 (0 = apagado). Solo sobre la cara de la cámara, con la máscara de MediaPipe. */
  retoque?: number;
  /** Efectos en la cara, stickers y marco. */
  piezas?: PiezaColocada[];
  onEstado?: (e: { nativeEvent: EstadoAvatarEnVivo }) => void;
  onError?: (e: { nativeEvent: ErrorAvatarEnVivo }) => void;
}

/** Métodos imperativos de la vista (ref). */
export interface AvatarEnVivoViewRef {
  grabar(opciones?: OpcionesDeGrabacion): Promise<ResultadoDeGrabacion>;
  /** Para la grabación en curso; la promesa de `grabar` se resuelve con el vídeo. */
  pararGrabacion(): Promise<void>;
  /** Vuelve a tomar la postura neutra (15 fotogramas). */
  recalibrar(): Promise<void>;
}

/** Funciones del módulo (sin vista). */
export interface ModuloAvatarEnVivo {
  /** true si el dispositivo tiene lo necesario (OpenGL ES 3, cámara, codificador H.264). */
  estaDisponible(): boolean;
  /** Detecta la cara en la imagen del avatar (modo IMAGE). No guarda nada ni sale del teléfono. */
  detectarAvatar(uriImagen: string): Promise<DeteccionDeAvatar>;
}

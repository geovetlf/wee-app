/*
 * Avatar en vivo de Weë — contrato común (web, Android, iOS). PLANO: ../PLANO.md
 *
 * Todo ocurre en el dispositivo: la cara de la persona nunca sale del teléfono y no se llama a ninguna IA de pago.
 * Este archivo es la ÚNICA definición de los tipos; Kotlin (Contratos.kt) y Swift (Contratos.swift) la copian.
 */

/** Versión del formato «avatar preparado». Si cambia la forma, se sube y los lectores rechazan lo que no conocen. */
export const VERSION_AVATAR_PREPARADO = 1 as const;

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
  /** Índices de triángulos (UNSIGNED_SHORT) del modo «solo cara» y del modo «avatar» (cabeza entera). */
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
  | 'no-soportado';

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

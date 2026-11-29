/**
 * Avatar preparado: convierte la detección de la imagen del avatar (DeteccionDeAvatar) en el formato
 * «avatar preparado» v1 (AvatarPreparado) que se guarda como JSON junto al Perfil Weë.
 *
 * Port exacto de construirMalla de poc/avatar-en-vivo/js/malla.js. Los vértices, uv y alfas se guardan
 * en Float32Array, como en la PoC y como en el nativo (FloatArray), para que los valores sean los mismos
 * bit a bit; después se pasan a number[] para que el resultado sea JSON.
 *
 * Solo contiene datos de la IMAGEN del avatar; nunca de la cara de la persona.
 */
import { VERSION_AVATAR_PREPARADO } from './AvatarEnVivo.types';
import type {
  AvatarPreparado,
  AvatarPreparadoMalla,
  AvatarPreparadoSimple,
  DeteccionDeAvatar,
  RGB,
} from './AvatarEnVivo.types';
import {
  ANILLOS,
  CONTORNO_DER,
  CONTORNO_IZQ,
  N_CARA,
  OVALO,
  triangulosDeTeselacion,
} from './geometria';
import { FACE_LANDMARKS_TESSELATION } from './teselacion';

/** Altura por defecto de la línea de la boca del modo simple (sin cara detectable). */
const BOCA_Y_POR_DEFECTO = 0.7;

/** Vértices de la malla: 468 de la cara + 4 anillos × 36 del óvalo + 2 centros de ojo. */
const V_MALLA = N_CARA + ANILLOS.length * OVALO.length + 2;

/** Origen fijo del detector con el que se calculan las mallas v1. */
const ORIGEN_DETECTOR = {
  detector: 'mediapipe-face-landmarker',
  modelo: 'float16/1',
} as const;

export interface OpcionesDeAvatarPreparado {
  /** Altura relativa (0..1) de la boca del modo simple. Por defecto 0,7. */
  bocaY?: number;
  /** Fecha ISO del cálculo. Por defecto, la actual (se pasa explícita en las pruebas). */
  fecha?: string;
}

/** Resultado interno de la malla, antes de ponerla en el formato JSON. */
interface MallaCalculada {
  V: number;
  vertices: Float32Array;
  uv: Float32Array;
  triCara: number[];
  triCabeza: number[];
  alfaCara: Float32Array;
  alfaCabeza: Float32Array;
  cDer: number;
  cIzq: number;
}

/**
 * Prepara la malla de un avatar cuya cara se ha detectado. `puntos` = 468 puntos [x, y] en píxeles
 * de la imagen de W×H, sin espejo.
 */
function construirMalla(puntos: ReadonlyArray<number>, W: number, H: number): MallaCalculada {
  if (puntos.length !== 2 * N_CARA) {
    throw new Error(`Se esperaban ${2 * N_CARA} coordenadas de la cara y llegaron ${puntos.length}.`);
  }
  const R = ANILLOS.length;
  const nO = OVALO.length;
  const V = V_MALLA;

  // Los puntos se guardan en Float32Array: redondeo idéntico al de la PoC.
  const A = new Float32Array(2 * V);
  for (let i = 0; i < 2 * N_CARA; i++) A[i] = puntos[i];

  // Centro del óvalo (media de sus puntos).
  let cx = 0;
  let cy = 0;
  for (const k of OVALO) {
    cx += A[2 * k];
    cy += A[2 * k + 1];
  }
  cx /= nO;
  cy /= nO;

  // Anillos: el óvalo escalado alrededor de su centro, recortado a la imagen.
  for (let r = 0; r < R; r++) {
    for (let j = 0; j < nO; j++) {
      const k = OVALO[j];
      const v = N_CARA + r * nO + j;
      A[2 * v] = Math.min(W, Math.max(0, cx + (A[2 * k] - cx) * ANILLOS[r]));
      A[2 * v + 1] = Math.min(H, Math.max(0, cy + (A[2 * k + 1] - cy) * ANILLOS[r]));
    }
  }

  // Centros de ojo: media de los contornos de cada ojo de la persona.
  const cDer = N_CARA + R * nO;
  const cIzq = cDer + 1;
  for (const [cv, contorno] of [
    [cDer, CONTORNO_DER],
    [cIzq, CONTORNO_IZQ],
  ] as const) {
    let x = 0;
    let y = 0;
    for (const k of contorno) {
      x += A[2 * k];
      y += A[2 * k + 1];
    }
    A[2 * cv] = x / contorno.length;
    A[2 * cv + 1] = y / contorno.length;
  }

  // Coordenadas de textura: posición dividida por el tamaño de la imagen.
  const uv = new Float32Array(2 * V);
  for (let v = 0; v < V; v++) {
    uv[2 * v] = A[2 * v] / W;
    uv[2 * v + 1] = A[2 * v + 1] / H;
  }

  // Triángulos del modo «solo cara»: teselación + abanicos de los ojos.
  const cara = triangulosDeTeselacion(FACE_LANDMARKS_TESSELATION);
  for (const [cv, contorno] of [
    [cDer, CONTORNO_DER],
    [cIzq, CONTORNO_IZQ],
  ] as const) {
    for (let i = 0; i < contorno.length; i++) {
      cara.push(cv, contorno[i], contorno[(i + 1) % contorno.length]);
    }
  }

  // Tira entre dos anillos consecutivos del óvalo (6 índices por cuadrilátero).
  const tira = (L1: ReadonlyArray<number>, L2: ReadonlyArray<number>, out: number[]): void => {
    for (let j = 0; j < nO; j++) {
      const j2 = (j + 1) % nO;
      out.push(L1[j], L2[j], L1[j2], L1[j2], L2[j], L2[j2]);
    }
  };
  const anillo = (r: number): number[] => OVALO.map((_, j) => N_CARA + r * nO + j);

  const triCara = [...cara];
  tira(OVALO, anillo(0), triCara);

  const triCabeza = [...cara];
  tira(OVALO, anillo(0), triCabeza);
  for (let r = 0; r < R - 1; r++) tira(anillo(r), anillo(r + 1), triCabeza);

  // Alfa por vértice: 0 en el primer anillo (modo cara) y en el último (modo avatar).
  const alfaCara = new Float32Array(V).fill(1);
  const alfaCabeza = new Float32Array(V).fill(1);
  for (let j = 0; j < nO; j++) {
    alfaCara[N_CARA + j] = 0; // borde difuminado de «solo cara»
    alfaCabeza[N_CARA + (R - 1) * nO + j] = 0; // último anillo transparente
  }

  return { V, vertices: A, uv, triCara, triCabeza, alfaCara, alfaCabeza, cDer, cIzq };
}

/** Copia un color RGB a una tupla nueva (no comparte referencia con la detección). */
function copiarRGB(c: RGB): RGB {
  return [c[0], c[1], c[2]];
}

/**
 * Convierte la detección del avatar en el formato «avatar preparado» v1.
 * - Cara detectada → malla (`tipo: 'malla'`), con la teselación de MediaPipe.
 * - Sin cara → modo simple (`tipo: 'simple'`) con la altura de la boca y si hay que recortar un óvalo.
 */
export function construirAvatarPreparado(
  det: DeteccionDeAvatar,
  opciones?: OpcionesDeAvatarPreparado,
): AvatarPreparado {
  const origen = {
    detector: ORIGEN_DETECTOR.detector,
    modelo: ORIGEN_DETECTOR.modelo,
    fecha: opciones?.fecha ?? new Date().toISOString(),
  } as const;

  if (det.tipo === 'sin-cara') {
    const simple: AvatarPreparadoSimple = {
      version: VERSION_AVATAR_PREPARADO,
      tipo: 'simple',
      ancho: det.ancho,
      alto: det.alto,
      origen,
      bocaY: opciones?.bocaY ?? BOCA_Y_POR_DEFECTO,
      recorteOvalo: !det.transparente,
    };
    return simple;
  }

  const m = construirMalla(det.puntos, det.ancho, det.alto);
  const malla: AvatarPreparadoMalla = {
    version: VERSION_AVATAR_PREPARADO,
    tipo: 'malla',
    ancho: det.ancho,
    alto: det.alto,
    origen,
    vertices: Array.from(m.vertices),
    uv: Array.from(m.uv),
    triCara: m.triCara,
    triCabeza: m.triCabeza,
    alfaCara: Array.from(m.alfaCara),
    alfaCabeza: Array.from(m.alfaCabeza),
    cDer: m.cDer,
    cIzq: m.cIzq,
    piel: copiarRGB(det.piel),
    pestana: copiarRGB(det.pestana),
  };
  return malla;
}

// ---------- Validación del JSON guardado (reglas de PLANO § 3) ----------

function esObjeto(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function esNumeroFinito(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

function esEntero(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x);
}

/** Array de números finitos, con longitud exacta si se indica. */
function esArrayDeNumeros(x: unknown, longitud?: number): x is number[] {
  if (!Array.isArray(x)) return false;
  if (longitud !== undefined && x.length !== longitud) return false;
  return x.every(esNumeroFinito);
}

/** Array de índices enteros de vértice, de longitud múltiplo de 3 y todos < V. */
function esTriangulos(x: unknown, V: number): x is number[] {
  if (!Array.isArray(x) || x.length % 3 !== 0) return false;
  return x.every((i) => esEntero(i) && i >= 0 && i < V);
}

/** Índice entero de un vértice (centro de ojo). */
function esIndiceDeVertice(x: unknown, V: number): x is number {
  return esEntero(x) && x >= 0 && x < V;
}

function esRGB(x: unknown): x is RGB {
  return (
    Array.isArray(x) &&
    x.length === 3 &&
    x.every((c) => esEntero(c) && c >= 0 && c <= 255)
  );
}

/** Lee el bloque `origen`: solo acepta el detector y el modelo de la v1 y una fecha en texto. */
function leerOrigen(x: unknown): AvatarPreparado['origen'] | null {
  if (!esObjeto(x)) return null;
  if (x.detector !== ORIGEN_DETECTOR.detector || x.modelo !== ORIGEN_DETECTOR.modelo) return null;
  if (typeof x.fecha !== 'string') return null;
  return { detector: ORIGEN_DETECTOR.detector, modelo: ORIGEN_DETECTOR.modelo, fecha: x.fecha };
}

function validarMalla(
  o: Record<string, unknown>,
  base: { ancho: number; alto: number; origen: AvatarPreparado['origen'] },
): AvatarPreparadoMalla | null {
  const V = V_MALLA;
  if (!esArrayDeNumeros(o.vertices, 2 * V)) return null;
  if (!esArrayDeNumeros(o.uv, 2 * V)) return null;
  if (!esTriangulos(o.triCara, V) || !esTriangulos(o.triCabeza, V)) return null;
  if (!esArrayDeNumeros(o.alfaCara, V) || !esArrayDeNumeros(o.alfaCabeza, V)) return null;
  if (!esIndiceDeVertice(o.cDer, V) || !esIndiceDeVertice(o.cIzq, V)) return null;
  if (!esRGB(o.piel) || !esRGB(o.pestana)) return null;

  return {
    version: VERSION_AVATAR_PREPARADO,
    tipo: 'malla',
    ancho: base.ancho,
    alto: base.alto,
    origen: base.origen,
    vertices: o.vertices,
    uv: o.uv,
    triCara: o.triCara,
    triCabeza: o.triCabeza,
    alfaCara: o.alfaCara,
    alfaCabeza: o.alfaCabeza,
    cDer: o.cDer,
    cIzq: o.cIzq,
    piel: copiarRGB(o.piel),
    pestana: copiarRGB(o.pestana),
  };
}

function validarSimple(
  o: Record<string, unknown>,
  base: { ancho: number; alto: number; origen: AvatarPreparado['origen'] },
): AvatarPreparadoSimple | null {
  if (!esNumeroFinito(o.bocaY) || o.bocaY < 0 || o.bocaY > 1) return null;
  if (typeof o.recorteOvalo !== 'boolean') return null;
  return {
    version: VERSION_AVATAR_PREPARADO,
    tipo: 'simple',
    ancho: base.ancho,
    alto: base.alto,
    origen: base.origen,
    bocaY: o.bocaY,
    recorteOvalo: o.recorteOvalo,
  };
}

/**
 * Valida un avatar preparado leído del JSON guardado. Devuelve una copia limpia (solo los campos
 * conocidos) o null si no cumple el formato v1. Si devuelve null, el pintor no usa filtro (avatar-invalido).
 */
export function validarAvatarPreparado(x: unknown): AvatarPreparado | null {
  if (!esObjeto(x)) return null;
  if (x.version !== VERSION_AVATAR_PREPARADO) return null;
  if (!esEntero(x.ancho) || x.ancho <= 0) return null;
  if (!esEntero(x.alto) || x.alto <= 0) return null;
  const origen = leerOrigen(x.origen);
  if (origen === null) return null;

  const base = { ancho: x.ancho, alto: x.alto, origen };
  if (x.tipo === 'malla') return validarMalla(x, base);
  if (x.tipo === 'simple') return validarSimple(x, base);
  return null;
}

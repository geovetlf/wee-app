/**
 * Avatar preparado: convierte la detección de la imagen del avatar (DeteccionDeAvatar) en el formato
 * «avatar preparado» v2 (AvatarPreparado) que se guarda como JSON junto al Perfil Weë.
 *
 * Port exacto de construirMalla (v2) de poc/avatar-en-vivo/js/malla.js. Los vértices, uv, alfas, profundidad y
 * párpados se calculan en Float32Array, como en la PoC y como en el nativo (FloatArray), para que los valores
 * sean los mismos bit a bit; después se pasan a number[] para que el resultado sea JSON.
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
  BOCA_INT,
  CEJA_INF_DER,
  CEJA_INF_IZQ,
  CONTORNO_DER,
  CONTORNO_IZQ,
  LABIO_INT_INF,
  LABIO_INT_SUP,
  N_CARA,
  OJO_DER,
  OJO_IZQ,
  OVALO,
  PARPADO_BANDA_ALTA,
  PARPADO_BANDA_BAJA,
  PROF_ANILLO,
  orientarTriangulos,
  triangulosDeBoca,
  triangulosDeTeselacion,
} from './geometria';
import type { Ojo } from './geometria';
import { FACE_LANDMARKS_TESSELATION } from './teselacion';

/** Altura por defecto de la línea de la boca del modo simple (sin cara detectable). */
const BOCA_Y_POR_DEFECTO = 0.7;

/** Vértices de la malla: 468 de la cara + 4 anillos × 36 del óvalo + 2 centros de ojo. */
const V_MALLA = N_CARA + ANILLOS.length * OVALO.length + 2;

/** Origen fijo del detector con el que se calculan las mallas. */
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

/** Resultado interno de la malla, antes de ponerla en el formato JSON (todo en Float32Array/number[]). */
interface MallaCalculada {
  V: number;
  A: Float32Array;
  Z: Float32Array;
  uv: Float32Array;
  radio: number;
  nTriCara: number;
  triBoca: number[];
  triCara: number[];
  triCabeza: number[];
  alfaCara: Float32Array;
  alfaCabeza: Float32Array;
  cDer: number;
  cIzq: number;
  uvParpadoDer: number[];
  uvParpadoIzq: number[];
  uvDientesSup: number[];
  uvDientesInf: number[];
}

/** Radio medio del óvalo y su centro (port de radioOvalo de malla.js). */
function radioOvalo(A: Float32Array): { cx: number; cy: number; r: number } {
  let cx = 0;
  let cy = 0;
  for (const k of OVALO) {
    cx += A[2 * k];
    cy += A[2 * k + 1];
  }
  cx /= OVALO.length;
  cy /= OVALO.length;
  let r = 0;
  for (const k of OVALO) r += Math.hypot(A[2 * k] - cx, A[2 * k + 1] - cy);
  return { cx, cy, r: r / OVALO.length };
}

/**
 * Coordenadas de textura del párpado cerrado sacadas de la PIEL DE LA FOTO (port de uvParpadoDeFoto).
 * La banda entre el párpado superior y la ceja se estira hacia abajo sobre el ojo. Contorno (sup 9 + inf
 * interior 7) + centro = 17 puntos = 34 números. Arriba toma la piel a PARPADO_BANDA_ALTA de la distancia hacia
 * la ceja; abajo la de justo encima del párpado (PARPADO_BANDA_BAJA), así nunca entra el blanco del ojo.
 */
function uvParpadoDeFoto(A: Float32Array, W: number, H: number, ojo: Ojo, cejaInf: readonly number[]): number[] {
  const n = ojo.sup.length;
  const c0 = ojo.sup[0];
  const c1 = ojo.sup[n - 1];
  let ex = A[2 * c1] - A[2 * c0];
  let ey = A[2 * c1 + 1] - A[2 * c0 + 1];
  const el = Math.hypot(ex, ey) || 1;
  ex /= el;
  ey /= el;
  let nx = -ey;
  let ny = ex; // normal al eje del ojo
  let bx = 0;
  let by = 0;
  let ox = 0;
  let oy = 0;
  for (const k of cejaInf) {
    bx += A[2 * k];
    by += A[2 * k + 1];
  }
  bx /= cejaInf.length;
  by /= cejaInf.length;
  for (const k of ojo.sup) {
    ox += A[2 * k];
    oy += A[2 * k + 1];
  }
  ox /= n;
  oy /= n;
  if ((bx - ox) * nx + (by - oy) * ny < 0) {
    // la normal apunta a la ceja
    nx = -nx;
    ny = -ny;
  }
  const dist = Math.max(1, (bx - ox) * nx + (by - oy) * ny);
  const alta = dist * PARPADO_BANDA_ALTA;
  const baja = dist * PARPADO_BANDA_BAJA;
  const uv: number[] = [];
  const cl = (v: number): number => Math.min(1, Math.max(0, v));
  for (let j = 0; j < n; j++) {
    const k = ojo.sup[j];
    uv.push(cl((A[2 * k] + nx * alta) / W), cl((A[2 * k + 1] + ny * alta) / H));
  }
  for (let j = n - 2; j >= 1; j--) {
    // inf interior, de vuelta: su pareja es sup[j]
    const k = ojo.sup[j];
    uv.push(cl((A[2 * k] + nx * baja) / W), cl((A[2 * k + 1] + ny * baja) / H));
  }
  let mu = 0;
  let mv = 0;
  for (let i = 0; i < uv.length; i += 2) {
    mu += uv[i];
    mv += uv[i + 1];
  }
  uv.push(mu / (uv.length / 2), mv / (uv.length / 2));
  // Float32, como la PoC (new Float32Array(uv)).
  return Array.from(new Float32Array(uv));
}

/** Coordenadas de textura de las bandas de dientes de la foto (port de uvDientes). 44 números cada una. */
function uvDientes(uv: Float32Array): { uvDientesSup: number[]; uvDientesInf: number[] } {
  const sup: number[] = [];
  const inf: number[] = [];
  const nL = LABIO_INT_SUP.length;
  for (let j = 0; j < nL; j++) {
    const k = LABIO_INT_SUP[j];
    sup.push(uv[2 * k], uv[2 * k + 1]);
  }
  const media: number[] = [];
  for (let j = 0; j < nL; j++) {
    const a = LABIO_INT_SUP[j];
    const b = LABIO_INT_INF[j];
    media.push((uv[2 * a] + uv[2 * b]) / 2, (uv[2 * a + 1] + uv[2 * b + 1]) / 2);
  }
  sup.push(...media);
  inf.push(...media);
  for (let j = 0; j < nL; j++) {
    const k = LABIO_INT_INF[j];
    inf.push(uv[2 * k], uv[2 * k + 1]);
  }
  return {
    uvDientesSup: Array.from(new Float32Array(sup)),
    uvDientesInf: Array.from(new Float32Array(inf)),
  };
}

/** Tira entre dos anillos (o entre el óvalo y un anillo): 6 índices por cuadrilátero. */
function tira(L1: ReadonlyArray<number>, L2: ReadonlyArray<number>, out: number[]): void {
  const nO = OVALO.length;
  for (let j = 0; j < nO; j++) {
    const j2 = (j + 1) % nO;
    out.push(L1[j], L2[j], L1[j2], L1[j2], L2[j], L2[j2]);
  }
}

/**
 * Prepara la malla de un avatar cuya cara se ha detectado (port de construirMalla v2 de malla.js).
 * A468 = `puntos` [x, y] de 468 puntos en píxeles de la imagen W×H, sin espejo.
 * Z468 = `profundidad` de esos mismos puntos en píxeles (z de MediaPipe × W). Si falta, ceros.
 */
function construirMalla(
  puntos: ReadonlyArray<number>,
  profundidad: ReadonlyArray<number> | undefined,
  W: number,
  H: number,
  aristas: ReadonlyArray<readonly [number, number]>,
): MallaCalculada {
  if (puntos.length !== 2 * N_CARA) {
    throw new Error(`Se esperaban ${2 * N_CARA} coordenadas de la cara y llegaron ${puntos.length}.`);
  }
  if (profundidad !== undefined && profundidad.length !== N_CARA) {
    throw new Error(`Se esperaban ${N_CARA} profundidades de la cara y llegaron ${profundidad.length}.`);
  }
  const R = ANILLOS.length;
  const nO = OVALO.length;
  const V = V_MALLA;

  // Los puntos se guardan en Float32Array: redondeo idéntico al de la PoC.
  const A = new Float32Array(2 * V);
  for (let i = 0; i < 2 * N_CARA; i++) A[i] = puntos[i];
  const Z = new Float32Array(V);
  if (profundidad) for (let k = 0; k < N_CARA; k++) Z[k] = profundidad[k];

  const ov = radioOvalo(A);
  const cx = ov.cx;
  const cy = ov.cy;

  // Anillos: el óvalo escalado alrededor de su centro, recortado a la imagen. Van detrás (profundidad).
  for (let r = 0; r < R; r++) {
    for (let j = 0; j < nO; j++) {
      const k = OVALO[j];
      const v = N_CARA + r * nO + j;
      A[2 * v] = Math.min(W, Math.max(0, cx + (A[2 * k] - cx) * ANILLOS[r]));
      A[2 * v + 1] = Math.min(H, Math.max(0, cy + (A[2 * k + 1] - cy) * ANILLOS[r]));
      Z[v] = Z[k] + PROF_ANILLO[r] * ov.r;
    }
  }

  // Centros de ojo: media de los contornos de cada ojo de la persona (también en profundidad).
  const cDer = N_CARA + R * nO;
  const cIzq = cDer + 1;
  for (const [cv, contorno] of [
    [cDer, CONTORNO_DER],
    [cIzq, CONTORNO_IZQ],
  ] as const) {
    let x = 0;
    let y = 0;
    let z = 0;
    for (const k of contorno) {
      x += A[2 * k];
      y += A[2 * k + 1];
      z += Z[k];
    }
    A[2 * cv] = x / contorno.length;
    A[2 * cv + 1] = y / contorno.length;
    Z[cv] = z / contorno.length;
  }

  // Coordenadas de textura: posición dividida por el tamaño de la imagen.
  const uv = new Float32Array(2 * V);
  for (let v = 0; v < V; v++) {
    uv[2 * v] = A[2 * v] / W;
    uv[2 * v + 1] = A[2 * v + 1] / H;
  }

  // Triángulos de la cara: teselación + abanicos de los ojos. nTriCara = cuántos índices son cara.
  const cara = triangulosDeTeselacion(aristas);
  for (const [cv, contorno] of [
    [cDer, CONTORNO_DER],
    [cIzq, CONTORNO_IZQ],
  ] as const) {
    for (let i = 0; i < contorno.length; i++) {
      cara.push(cv, contorno[i], contorno[(i + 1) % contorno.length]);
    }
  }
  const nTriCara = cara.length;
  const anillo = (r: number): number[] => OVALO.map((_, j) => N_CARA + r * nO + j);

  const soloCara = [...cara];
  tira(OVALO, anillo(0), soloCara);
  const cabeza = [...cara];
  tira(OVALO, anillo(0), cabeza);
  for (let r = 0; r < R - 1; r++) tira(anillo(r), anillo(r + 1), cabeza);
  orientarTriangulos(soloCara, A);
  orientarTriangulos(cabeza, A);

  // Alfa por vértice: 0 en el primer anillo (modo cara) y en el último (modo avatar).
  const alfaCara = new Float32Array(V).fill(1);
  const alfaCabeza = new Float32Array(V).fill(1);
  for (let j = 0; j < nO; j++) {
    alfaCara[N_CARA + j] = 0; // borde difuminado de «solo cara»
    alfaCabeza[N_CARA + (R - 1) * nO + j] = 0; // último anillo transparente
  }

  return {
    V,
    A,
    Z,
    uv,
    radio: ov.r,
    nTriCara,
    triBoca: triangulosDeBoca(aristas),
    triCara: soloCara,
    triCabeza: cabeza,
    alfaCara,
    alfaCabeza,
    cDer,
    cIzq,
    uvParpadoDer: uvParpadoDeFoto(A, W, H, OJO_DER, CEJA_INF_DER),
    uvParpadoIzq: uvParpadoDeFoto(A, W, H, OJO_IZQ, CEJA_INF_IZQ),
    ...uvDientes(uv),
  };
}

/** Copia un color RGB a una tupla nueva (no comparte referencia con la detección). */
function copiarRGB(c: RGB): RGB {
  return [c[0], c[1], c[2]];
}

/**
 * Convierte la detección del avatar en el formato «avatar preparado» v2.
 * - Cara detectada → malla (`tipo: 'malla'`), con la teselación de MediaPipe y la profundidad por vértice.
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

  const m = construirMalla(det.puntos, det.profundidad, det.ancho, det.alto, FACE_LANDMARKS_TESSELATION);
  const malla: AvatarPreparadoMalla = {
    version: VERSION_AVATAR_PREPARADO,
    tipo: 'malla',
    ancho: det.ancho,
    alto: det.alto,
    origen,
    vertices: Array.from(m.A),
    uv: Array.from(m.uv),
    triCara: m.triCara,
    triCabeza: m.triCabeza,
    alfaCara: Array.from(m.alfaCara),
    alfaCabeza: Array.from(m.alfaCabeza),
    cDer: m.cDer,
    cIzq: m.cIzq,
    piel: copiarRGB(det.piel),
    pestana: copiarRGB(det.pestana),
    z: Array.from(m.Z),
    radio: m.radio,
    nTriCara: m.nTriCara,
    triBoca: m.triBoca,
    uvParpadoDer: m.uvParpadoDer,
    uvParpadoIzq: m.uvParpadoIzq,
    uvDientesSup: m.uvDientesSup,
    uvDientesInf: m.uvDientesInf,
  };
  return malla;
}

// ---------- Validación del JSON guardado (reglas de PLANO § 3 y PLANO-V2 § 2) ----------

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

/** Array de índices enteros, de longitud múltiplo de 3 y todos en [0, limite). */
function esTriangulos(x: unknown, limite: number): x is number[] {
  if (!Array.isArray(x) || x.length % 3 !== 0) return false;
  return x.every((i) => esEntero(i) && i >= 0 && i < limite);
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

/** Lee el bloque `origen`: solo acepta el detector y el modelo de este formato y una fecha en texto. */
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

  // Campos de v2: profundidad, radio, cara/anillos, hueco de la boca, párpados y dientes de la foto.
  if (!esArrayDeNumeros(o.z, V)) return null;
  if (!esNumeroFinito(o.radio) || o.radio <= 0) return null;
  const triCara = o.triCara as number[];
  const triCabeza = o.triCabeza as number[];
  if (
    !esEntero(o.nTriCara) ||
    o.nTriCara < 0 ||
    o.nTriCara % 3 !== 0 ||
    o.nTriCara > triCara.length ||
    o.nTriCara > triCabeza.length
  ) {
    return null;
  }
  // triBoca usa índices LOCALES al interior de la boca (20 puntos: BOCA_INT.length).
  if (!esTriangulos(o.triBoca, BOCA_INT.length)) return null;
  if (!esArrayDeNumeros(o.uvParpadoDer, 34) || !esArrayDeNumeros(o.uvParpadoIzq, 34)) return null;
  if (!esArrayDeNumeros(o.uvDientesSup, 44) || !esArrayDeNumeros(o.uvDientesInf, 44)) return null;

  return {
    version: VERSION_AVATAR_PREPARADO,
    tipo: 'malla',
    ancho: base.ancho,
    alto: base.alto,
    origen: base.origen,
    vertices: o.vertices,
    uv: o.uv,
    triCara,
    triCabeza,
    alfaCara: o.alfaCara,
    alfaCabeza: o.alfaCabeza,
    cDer: o.cDer,
    cIzq: o.cIzq,
    piel: copiarRGB(o.piel),
    pestana: copiarRGB(o.pestana),
    z: o.z,
    radio: o.radio,
    nTriCara: o.nTriCara,
    triBoca: o.triBoca as number[],
    uvParpadoDer: o.uvParpadoDer,
    uvParpadoIzq: o.uvParpadoIzq,
    uvDientesSup: o.uvDientesSup,
    uvDientesInf: o.uvDientesInf,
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
 * conocidos) o null si no cumple el formato v2. Solo acepta la versión 2: un v1 se vuelve a preparar.
 * Si devuelve null, el pintor no usa filtro (avatar-invalido).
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

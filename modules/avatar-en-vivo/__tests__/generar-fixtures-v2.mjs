// Genera los fixtures v2 del avatar en vivo (PLANO-V2 § 4) a partir de la PoC.
//
// Fuente de verdad: poc/avatar-en-vivo/js/malla.js (construirMalla, deformar, estimarPose, girar) y las aristas
// de src/teselacion.ts. Todo es SINTÉTICO y determinista: la cara de prueba es una disposición paramétrica
// (óvalo, ojos, cejas, labios, nariz y su profundidad) generada con un generador de números con semilla.
// No sale de ninguna foto ni de ninguna persona.
//
// Uso (desde la raíz del worktree): node modules/avatar-en-vivo/__tests__/generar-fixtures-v2.mjs
// Escribe: avatar-preparado-caso1.json, pose-casos.json, deformar-caso1.json, seguimiento-caso1.json
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..', '..', '..');
const FIX = join(AQUI, 'fixtures');

const POC = await import(pathToFileURL(join(RAIZ, 'poc', 'avatar-en-vivo', 'js', 'malla.js')).href);
const {
  construirMalla, deformar, ajustar, girar, estimarPose, centroRigido,
  N_CARA, OVALO, OJO_DER, OJO_IZQ, LABIO_INT_SUP, LABIO_INT_INF, RIGIDOS,
} = POC;

// ---------- utilidades ----------
/** Generador determinista (mulberry32). */
function prng(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r2 = (x) => Math.round(x * 100) / 100;
/** JSON no distingue −0 y assert.deepStrictEqual sí: se normaliza. */
const aNumeros = (arr) => Array.from(arr, (x) => (x === 0 ? 0 : x));

// ---------- aristas: src/teselacion.ts (pares [inicio, fin]) ----------
const TESEL = readFileSync(join(RAIZ, 'modules', 'avatar-en-vivo', 'src', 'teselacion.ts'), 'utf8');
const cuerpoTesel = TESEL.slice(TESEL.indexOf('export const FACE_LANDMARKS_TESSELATION'));
const ARISTAS = [...cuerpoTesel.matchAll(/\[\s*(\d+)\s*,\s*(\d+)\s*\]/g)].map((m) => ({
  start: Number(m[1]),
  end: Number(m[2]),
}));
if (ARISTAS.length !== 2556) throw new Error(`Se esperaban 2556 aristas y salieron ${ARISTAS.length}.`);

// ---------- cara sintética ----------
const W = 720;
const H = 1280;
const CX = 360;
const CY = 640;
const RX = 150;
const RY = 200;
// Cejas: 10 por lado (CEJAS[0..9] derecha, CEJAS[10..19] izquierda). Copia de la lista de malla.js.
const CEJAS = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46, 336, 296, 334, 293, 300, 276, 283, 282, 295, 285];
// Labio exterior: copia de la lista de malla.js (no exportada).
const LABIO_EXT = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 146, 91, 181, 84, 17, 314, 405, 321, 375];
const PUNTA_NARIZ = 1;
const BASE_NARIZ = 4;
const PUENTE_NARIZ = 5;

function caraSintetica() {
  const rnd = prng(20261129);
  const pos = new Array(N_CARA);
  // 1) relleno determinista dentro del óvalo
  for (let k = 0; k < N_CARA; k++) {
    const ang = rnd() * 2 * Math.PI;
    const rad = Math.sqrt(rnd()) * 0.8;
    pos[k] = [CX + Math.cos(ang) * RX * rad, CY + Math.sin(ang) * RY * rad];
  }
  // 2) óvalo: 36 puntos sobre la elipse, desde arriba y en sentido horario
  OVALO.forEach((k, j) => {
    const a = (2 * Math.PI * j) / OVALO.length;
    pos[k] = [CX + RX * Math.sin(a), CY - RY * Math.cos(a)];
  });
  // 3) ojos: sup e inf comparten comisuras (mismo punto en los extremos)
  OJO_DER.sup.forEach((k, j) => {
    const t = j / (OJO_DER.sup.length - 1);
    pos[k] = [260 + 60 * t, 575 - 14 * Math.sin(Math.PI * t)];
  });
  OJO_DER.inf.forEach((k, j) => {
    const t = j / (OJO_DER.inf.length - 1);
    pos[k] = [260 + 60 * t, 575 + 9 * Math.sin(Math.PI * t)];
  });
  OJO_IZQ.sup.forEach((k, j) => {
    const t = j / (OJO_IZQ.sup.length - 1);
    pos[k] = [460 - 60 * t, 575 - 14 * Math.sin(Math.PI * t)];
  });
  OJO_IZQ.inf.forEach((k, j) => {
    const t = j / (OJO_IZQ.inf.length - 1);
    pos[k] = [460 - 60 * t, 575 + 9 * Math.sin(Math.PI * t)];
  });
  // 4) cejas: arco por encima de cada ojo
  CEJAS.forEach((k, j) => {
    const t = (j % 10) / 9;
    const x = j < 10 ? 262 + 62 * t : 458 - 62 * t;
    pos[k] = [x, 530 - 18 * Math.sin(Math.PI * t)];
  });
  // 5) labios: interior superior e inferior (comisuras compartidas) y exterior en elipse
  LABIO_INT_SUP.forEach((k, j) => {
    const t = j / 10;
    pos[k] = [320 + 80 * t, 760 - 9 * Math.sin(Math.PI * t)];
  });
  LABIO_INT_INF.forEach((k, j) => {
    const t = j / 10;
    pos[k] = [320 + 80 * t, 760 + 9 * Math.sin(Math.PI * t)];
  });
  LABIO_EXT.forEach((k, j) => {
    const a = Math.PI + (2 * Math.PI * j) / LABIO_EXT.length;
    pos[k] = [CX + 54 * Math.cos(a), 760 + 28 * Math.sin(a)];
  });
  // 6) nariz
  pos[PUNTA_NARIZ] = [360, 668];
  pos[BASE_NARIZ] = [360, 700];
  pos[PUENTE_NARIZ] = [360, 630];
  // 7) profundidad en px: más negativa en la nariz, positiva hacia los bordes del óvalo
  const puntos = [];
  const profundidad = [];
  for (let k = 0; k < N_CARA; k++) {
    const x = r2(pos[k][0]);
    const y = r2(pos[k][1]);
    puntos.push(x, y);
    const rho = Math.hypot((x - CX) / RX, (y - CY) / RY);
    profundidad.push(r2(60 * (rho - 0.5) + (rnd() - 0.5) * 1.0));
  }
  profundidad[PUNTA_NARIZ] = -72;
  profundidad[BASE_NARIZ] = -50;
  profundidad[PUENTE_NARIZ] = -45;
  return { puntos, profundidad };
}

const FECHA = '2026-11-29T00:00:00.000Z';
const PIEL = [224, 172, 140];
const PESTANA = [38, 27, 20];
const cara = caraSintetica();

// ---------- 1. avatar preparado v2 (caso1) ----------
const entrada = {
  tipo: 'cara',
  ancho: W,
  alto: H,
  puntos: cara.puntos,
  profundidad: cara.profundidad,
  piel: PIEL,
  pestana: PESTANA,
  transparente: false,
};
const malla = construirMalla(Float32Array.from(cara.puntos), W, H, ARISTAS, Float32Array.from(cara.profundidad));
const salidaEsperada = {
  version: 2,
  tipo: 'malla',
  ancho: W,
  alto: H,
  origen: { detector: 'mediapipe-face-landmarker', modelo: 'float16/1', fecha: FECHA },
  vertices: aNumeros(malla.A),
  uv: aNumeros(malla.uv),
  triCara: aNumeros(malla.triCara),
  triCabeza: aNumeros(malla.triCabeza),
  alfaCara: aNumeros(malla.alfaCara),
  alfaCabeza: aNumeros(malla.alfaCabeza),
  cDer: malla.cDer,
  cIzq: malla.cIzq,
  piel: PIEL,
  pestana: PESTANA,
  z: aNumeros(malla.Z),
  radio: malla.radio,
  nTriCara: malla.nTriCara,
  triBoca: aNumeros(malla.triBoca),
  uvParpadoDer: aNumeros(malla.uvParpadoDer),
  uvParpadoIzq: aNumeros(malla.uvParpadoIzq),
  uvDientesSup: aNumeros(malla.uvDientesSup),
  uvDientesInf: aNumeros(malla.uvDientesInf),
};
const caso1 = {
  descripcion:
    'Caso sintético determinista (sin datos de personas): cara paramétrica de 468 puntos con profundidad, ' +
    'generada por generar-fixtures-v2.mjs. salidaEsperada = construirMalla v2 de poc/avatar-en-vivo/js/malla.js.',
  entrada,
  opciones: { fecha: FECHA },
  salidaEsperada,
};
writeFileSync(join(FIX, 'avatar-preparado-caso1.json'), JSON.stringify(caso1) + '\n', 'utf8');

// ---------- 2. estimarPose: poses conocidas ----------
const NU = Float32Array.from(cara.puntos);
const NUZ = Float32Array.from(cara.profundidad);
const cN = centroRigido(NU, NUZ);
const CASOS_POSE = [
  { nombre: 'guiñada +20°', guinada: 20, cabeceo: 0, T: { s: 1.04, rot: 6, tx: 18, ty: -9 } },
  { nombre: 'guiñada -20°', guinada: -20, cabeceo: 0, T: { s: 0.93, rot: -8, tx: -12, ty: 14 } },
  { nombre: 'guiñada +35°', guinada: 35, cabeceo: 0, T: { s: 1.1, rot: 3, tx: 25, ty: 6 } },
  { nombre: 'guiñada -35°', guinada: -35, cabeceo: 0, T: { s: 0.97, rot: -4, tx: -20, ty: -10 } },
  { nombre: 'cabeceo +15°', guinada: 0, cabeceo: 15, T: { s: 1.0, rot: 10, tx: 8, ty: 4 } },
  { nombre: 'mixto guiñada +25° cabeceo -15°', guinada: 25, cabeceo: -15, T: { s: 0.95, rot: -12, tx: 15, ty: -20 } },
];
const poses = [];
let errorMaximo = 0;
for (const caso of CASOS_POSE) {
  const gR = (caso.guinada * Math.PI) / 180;
  const pR = (caso.cabeceo * Math.PI) / 180;
  // Persona verdadera: la neutra girada con girar() y después una similitud en el plano (escala, giro, traslación).
  const proy = new Float64Array(2 * N_CARA);
  girar(NU, NUZ, N_CARA, null, cN, gR, pR, proy, null);
  const th = (caso.T.rot * Math.PI) / 180;
  const cs = caso.T.s * Math.cos(th);
  const sn = caso.T.s * Math.sin(th);
  const Uarr = new Array(2 * N_CARA);
  for (let k = 0; k < N_CARA; k++) {
    const x = proy[2 * k];
    const y = proy[2 * k + 1];
    Uarr[2 * k] = r2(cs * x - sn * y + caso.T.tx);
    Uarr[2 * k + 1] = r2(sn * x + cs * y + caso.T.ty);
  }
  const U = Float32Array.from(Uarr);
  const est = estimarPose(NU, NUZ, U, null);
  const errG = Math.abs((est.guinada * 180) / Math.PI - caso.guinada);
  const errP = Math.abs((est.cabeceo * 180) / Math.PI - caso.cabeceo);
  errorMaximo = Math.max(errorMaximo, errG, errP);
  poses.push({
    nombre: caso.nombre,
    entrada: { Nu: aNumeros(NU), NuZ: aNumeros(NUZ), U: aNumeros(U) },
    salida: { guinada: est.guinada, cabeceo: est.cabeceo },
    verdadGrados: { guinada: caso.guinada, cabeceo: caso.cabeceo },
  });
  console.log(`pose ${caso.nombre}: estimada g=${((est.guinada * 180) / Math.PI).toFixed(3)} p=${((est.cabeceo * 180) / Math.PI).toFixed(3)} error max ${Math.max(errG, errP).toFixed(4)}°`);
}
writeFileSync(
  join(FIX, 'pose-casos.json'),
  JSON.stringify({
    descripcion:
      'Casos sintéticos (sin datos de personas): la neutra de avatar-preparado-caso1 girada con girar() y una similitud en el plano. ' +
      'salida = estimarPose(Nu, NuZ, U, null) de poc/avatar-en-vivo/js/malla.js (radianes). verdadGrados = la pose real.',
    casos: poses,
  }) + '\n',
  'utf8',
);
console.log(`estimarPose: error maximo ${errorMaximo.toFixed(4)}° (tolerancia 0,5°) ${errorMaximo <= 0.5 ? 'OK' : 'NO RECUPERA LA POSE'}`);

// ---------- 3. deformar (caso1) ----------
// Nu: neutra de la persona = puntos de la cara escalados 0,96 y trasladados (+20, +30).
const NuArr = Array.from({ length: 2 * N_CARA }, (_, i) => r2(cara.puntos[i] * 0.96 + (i % 2 === 0 ? 20 : 30)));
const NuZArr = cara.profundidad.map((z) => r2(z * 0.96));
const NuD = Float32Array.from(NuArr);
const NuZD = Float32Array.from(NuZArr);
// U: Nu con giro de 8° alrededor de su centro, traslación (+12, −7), boca abierta y ruido ±0,05 px.
const rnd = prng(20261129);
let cxU = 0;
let cyU = 0;
for (let k = 0; k < N_CARA; k++) {
  cxU += NuD[2 * k];
  cyU += NuD[2 * k + 1];
}
cxU /= N_CARA;
cyU /= N_CARA;
const giro8 = (8 * Math.PI) / 180;
const c8 = Math.cos(giro8);
const s8 = Math.sin(giro8);
const labioInf = new Set(LABIO_INT_INF);
const labioSup = new Set(LABIO_INT_SUP);
const UArrD = new Array(2 * N_CARA);
for (let k = 0; k < N_CARA; k++) {
  const x = NuD[2 * k] - cxU;
  const y = NuD[2 * k + 1] - cyU;
  let ux = c8 * x - s8 * y + cxU + 12;
  let uy = s8 * x + c8 * y + cyU - 7;
  if (labioInf.has(k)) uy += 16;
  if (labioSup.has(k)) uy -= 4;
  ux += (rnd() - 0.5) * 0.1;
  uy += (rnd() - 0.5) * 0.1;
  UArrD[2 * k] = r2(ux);
  UArrD[2 * k + 1] = r2(uy);
}
const UD = Float32Array.from(UArrD);
const T0 = ajustar(malla.A, NuD, RIGIDOS);
const gestosD = { cierreDer: 0.7, cierreIzq: 0.2 };
const intensidadD = 1.1;
const poseD = { guinada: 0.3, cabeceo: -0.1 };
const outD = deformar(malla, UD, NuD, NuZD, T0, gestosD, intensidadD, poseD, {});
const deformarFixture = {
  descripcion:
    'Caso sintético determinista (sin datos de personas). malla = construirMalla de avatar-preparado-caso1 (entrada). ' +
    'Nu = puntos de la cara escalados 0,96 y trasladados (+20,+30); U = Nu con giro 8°, traslación (+12,−7), boca abierta y ruido ±0,05 px. ' +
    'T0 = ajustar(A, Nu, RIGIDOS). Salidas de deformar() de poc/avatar-en-vivo/js/malla.js.',
  malla: 'avatar-preparado-caso1.json#salidaEsperada',
  entrada: {
    U: aNumeros(UD),
    Nu: aNumeros(NuD),
    NuZ: aNumeros(NuZD),
    T0: { c: T0.c, s: T0.s, tx: T0.tx, ty: T0.ty },
    gestos: gestosD,
    intensidad: intensidadD,
    pose: poseD,
  },
  salidaEsperada: {
    P: aNumeros(outD.P),
    Zn: aNumeros(outD.Zn),
    boca: aNumeros(outD.boca),
    cavidad: aNumeros(outD.cavidad),
    dientesSup: aNumeros(outD.dientesSup),
    dientesInf: aNumeros(outD.dientesInf),
    parpados: outD.parpados.map((p) => ({ pts: aNumeros(p.pts), alfa: p.alfa })),
  },
};
writeFileSync(join(FIX, 'deformar-caso1.json'), JSON.stringify(deformarFixture) + '\n', 'utf8');

// ---------- 4. seguimiento (20 resultados) ----------
// Copia JS fiel de detectar() de poc/avatar-en-vivo/js/app.js v2 (sin el detector ni el DOM).
// Entrada: resultado del detector ya en píxeles (puntos y profundidad = z × ancho).
const SUAVIZADO = 0.45;
const FOTOGRAMAS_CALIBRACION = 15;
const SIN_CARA_EN = new Set([1, 9, 10]);
const N_FOTOS = 20;
const labios = new Set([...LABIO_INT_SUP, ...LABIO_INT_INF]);
const rndS = prng(7001);
const fotogramas = [];
for (let i = 0; i < N_FOTOS; i++) {
  if (SIN_CARA_EN.has(i)) {
    fotogramas.push({ tipo: 'sin-cara', ancho: W, alto: H });
    continue;
  }
  // deriva de la cabeza y un salto grande en los fotogramas 12-13 (ya calibrada la postura)
  const dx = i * 1.6 + (i >= 12 && i <= 13 ? 26 : 0);
  const dy = Math.sin(i * 0.7) * 5;
  const puntos = [];
  for (let k = 0; k < N_CARA; k++) {
    const ruido = labios.has(k) ? 1.2 : 0.6;
    puntos.push(r2(cara.puntos[2 * k] + dx + (rndS() - 0.5) * ruido), r2(cara.puntos[2 * k + 1] + dy + (rndS() - 0.5) * ruido));
  }
  const profundidad = [];
  for (let k = 0; k < N_CARA; k++) profundidad.push(r2(cara.profundidad[k] + (rndS() - 0.5) * 0.8));
  fotogramas.push({
    tipo: 'cara',
    ancho: W,
    alto: H,
    puntos,
    profundidad,
    blendshapes: {
      eyeBlinkLeft: i % 5 === 0 ? 0.8 : 0.05 + 0.02 * (i % 3),
      eyeBlinkRight: i % 6 === 1 ? 0.7 : 0.04,
      jawOpen: 0.1 + 0.03 * ((i * 7) % 10),
    },
    guinadaMatriz: r2(30 * Math.sin(i * 0.45)),
  });
}

function nuevoEstado() {
  return { U: null, Nu: null, NuZ: null, acumulado: null, acumZ: null, nCal: 0, pose: null, bs: {}, guinada: 0, sinCara: 99 };
}
function detectarCopia(st, r) {
  if (r.tipo !== 'cara') {
    st.sinCara++;
    return;
  }
  st.sinCara = 0;
  const raw = Float32Array.from(r.puntos);
  const rawZ = Float32Array.from(r.profundidad);
  if (!st.U) st.U = raw;
  else {
    // Suavizado adaptativo: poco movimiento → mucho suavizado; mucho movimiento → poco.
    const ancho = Math.hypot(raw[2 * 234] - raw[2 * 454], raw[2 * 234 + 1] - raw[2 * 454 + 1]) || 1;
    let mov = 0;
    for (const k of RIGIDOS) mov += Math.hypot(raw[2 * k] - st.U[2 * k], raw[2 * k + 1] - st.U[2 * k + 1]);
    mov /= RIGIDOS.length * ancho;
    const alfa = Math.min(1, 1 - SUAVIZADO + mov * 12);
    for (let i = 0; i < raw.length; i++) st.U[i] += (raw[i] - st.U[i]) * alfa;
  }
  for (const [nombre, score] of Object.entries(r.blendshapes)) {
    st.bs[nombre] = (st.bs[nombre] ?? score) * 0.4 + score * 0.6;
  }
  if (r.guinadaMatriz !== undefined) st.guinada = r.guinadaMatriz;
  if (!st.Nu) {
    if (!st.acumulado) {
      st.acumulado = new Float32Array(2 * N_CARA);
      st.acumZ = new Float32Array(N_CARA);
    }
    for (let i = 0; i < raw.length; i++) st.acumulado[i] += raw[i];
    for (let k = 0; k < N_CARA; k++) st.acumZ[k] += rawZ[k];
    st.nCal++;
    if (st.nCal >= FOTOGRAMAS_CALIBRACION) {
      st.Nu = st.acumulado.map((v) => v / st.nCal);
      st.NuZ = st.acumZ.map((v) => v / st.nCal);
    }
  } else {
    // Pose pseudo-3D respecto a la neutra, suavizada a medias con la anterior (0,4 / 0,6).
    const p = estimarPose(st.Nu, st.NuZ, st.U, st.pose);
    st.pose = st.pose ? { guinada: st.pose.guinada * 0.4 + p.guinada * 0.6, cabeceo: st.pose.cabeceo * 0.4 + p.cabeceo * 0.6 } : p;
  }
}

const estado = nuevoEstado();
const porFotograma = [];
for (const r of fotogramas) {
  detectarCopia(estado, r);
  porFotograma.push({
    sinCara: estado.sinCara,
    calibrado: estado.Nu !== null,
    pose: estado.pose ? { guinada: estado.pose.guinada, cabeceo: estado.pose.cabeceo } : null,
  });
}
const seguimientoFixture = {
  descripcion:
    'Secuencia sintética determinista de 20 resultados (sin datos de personas): cara paramétrica de avatar-preparado-caso1 ' +
    'con deriva, un salto de cabeza en los fotogramas 12-13 y ruido. Sin cara en los fotogramas 1, 9 y 10. ' +
    'esperado = copia JS fiel de detectar() de poc/avatar-en-vivo/js/app.js v2 (suavizado 0,45, calibración de 15 fotogramas con cara, ' +
    'NuZ, pose con estimarPose y suavizado 0,4/0,6). guinada = la del fotograma (de la matriz de MediaPipe, solo modo simple).',
  ancho: W,
  alto: H,
  suavizado: SUAVIZADO,
  calibracion: FOTOGRAMAS_CALIBRACION,
  fotogramas,
  porFotograma,
  esperado: {
    U: estado.U ? aNumeros(estado.U) : null,
    Nu: estado.Nu ? aNumeros(estado.Nu) : null,
    NuZ: estado.NuZ ? aNumeros(estado.NuZ) : null,
    pose: estado.pose ? { guinada: estado.pose.guinada, cabeceo: estado.pose.cabeceo } : null,
    sinCara: estado.sinCara,
    bs: estado.bs,
    guinada: estado.guinada,
  },
};
writeFileSync(join(FIX, 'seguimiento-caso1.json'), JSON.stringify(seguimientoFixture) + '\n', 'utf8');

console.log(
  `deformar: P=${outD.P.length} Zn=${outD.Zn.length} boca=${outD.boca.length} parpados=${outD.parpados.map((p) => p.pts.length + '/' + p.alfa.toFixed(3)).join(', ')}`,
);
console.log(`seguimiento: sinCara por fotograma=${porFotograma.map((f) => f.sinCara).join(',')} pose final=${estado.pose ? 'sí' : 'no'}`);
console.log(`avatar v2: V=${malla.A.length / 2} nTriCara=${malla.nTriCara} triBoca=${malla.triBoca.length} radio=${malla.radio.toFixed(3)}`);

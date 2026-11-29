// Weë · Avatar en vivo — prueba de concepto web (aislada de la app).
// Cámara → MediaPipe Face Landmarker (en el dispositivo) → malla del avatar en
// WebGL → canvas.captureStream + audio → MediaRecorder (MP4 si se puede).

import { FaceLandmarker, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/vision_bundle.mjs';
import { Pintor, Pintor2D } from './render.js';
import { crearAvatarDeMuestra, crearCaraDePrueba } from './caras.js';
import {
  N_CARA, RIGIDOS, OVALO, BOCA_INT, CONTORNO_DER, CONTORNO_IZQ,
  construirMalla, deformar, ajustar, escalarAlrededor, cierreDeOjo, estimarPose, tiraDeFilas, LABIO_INT_SUP, limiteSuave, LIMITE_GUINADA, LIMITE_CABECEO, UV_CAVIDAD,
} from './malla.js';
import { muestrearPiel, muestrearPestana, texturaSombraParpado, texturaBoca, uvBoca, uvParpado, abanico } from './capas.js';

const VERSION_MEDIAPIPE = '1.2.3';
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION_MEDIAPIPE}/wasm`;
const MODELO = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const MAX_WEEL_SEG = 30;
const FOTOGRAMAS_CALIBRACION = 15;

const $ = (id) => document.getElementById(id);
const lienzo = $('lienzo');
const capa = $('capaDepuracion');
const ctxCapa = capa.getContext('2d');
const video = $('video');
// WebGL si se puede; si no (o con ?pintor=2d), Canvas 2D.
function crearPintor() {
  if (new URLSearchParams(location.search).get('pintor') !== '2d') {
    try { const p = new Pintor(lienzo); p.tipo = 'WebGL'; return p; } catch (e) { console.warn('Sin WebGL, se usa Canvas 2D', e); }
  }
  return new Pintor2D(lienzo);
}
const pintor = crearPintor();
const texVideo = pintor.textura(null);
const texBoca = pintor.textura(texturaBoca());
const UV_BOCA = uvBoca(11, 10);
const IDX_BOCA = abanico(BOCA_INT.length);
const UV_PARPADO = uvParpado(9, 7);
const IDX_PARPADO = abanico(CONTORNO_DER.length);
const IDX_DIENTES = tiraDeFilas(LABIO_INT_SUP.length);

const st = {
  entrada: null, modo: 'avatar', avatarClave: 'ana',
  detector: null, detectorImagen: null, delegado: '—',
  avatar: null, // { tipo: 'malla'|'simple', tex, malla?, texParpado?, bocaY? }
  U: null, Nu: null, NuZ: null, acumulado: null, acumZ: null, nCal: 0, T0: null, pose: null,
  bs: {}, guinada: 0, cabeceo: 0, alabeo: 0, sinCara: 99,
  espejo: true, audio: [], pararEntrada: null, caraPrueba: null,
  ultimoTiempo: -1, grabando: null,
  med: { fps: 0, fpsDet: 0, msDet: 0, cuadros: 0, dets: 0, sumaMs: 0, t: performance.now() },
  salida: {}, historial: [],
};

// ---------------- Arranque de MediaPipe ----------------
const REGISTRO = new URLSearchParams(location.search).has('log');
const log = (...a) => {
  if (!REGISTRO) return;
  console.log('[poc]', ...a);
  navigator.sendBeacon('/registro', a.map(String).join(' '));
};
async function cargarDetectores() {
  log('fileset…');
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  const opciones = (delegate, runningMode) => ({
    baseOptions: { modelAssetPath: MODELO, delegate },
    runningMode, numFaces: 1,
    outputFaceBlendshapes: runningMode === 'VIDEO',
    outputFacialTransformationMatrixes: runningMode === 'VIDEO',
    minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4, minTrackingConfidence: 0.4,
  });
  try {
    // ?delegado=CPU fuerza la CPU (útil para comparar o si la GPU falla).
    if (new URLSearchParams(location.search).get('delegado') === 'CPU') throw new Error('CPU pedida');
    st.detector = await FaceLandmarker.createFromOptions(fileset, opciones('GPU', 'VIDEO'));
    st.delegado = 'GPU';
  } catch (e) {
    console.warn('GPU no disponible, se usa CPU', e);
    st.detector = await FaceLandmarker.createFromOptions(fileset, opciones('CPU', 'VIDEO'));
    st.delegado = 'CPU';
  }
  log('detector vídeo listo', st.delegado);
  st.detectorImagen = await FaceLandmarker.createFromOptions(fileset, opciones(st.delegado, 'IMAGE'));
  log('detector imagen listo');
}

// ---------------- Avatares ----------------
function tieneTransparencia(c) {
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4 * 97) if (d[i] < 250) return true;
  return false;
}

async function prepararAvatar(fuente, { bocaY = 0.7 } = {}) {
  // Copia a un lienzo de tamaño razonable.
  const maxLado = 768;
  const w0 = fuente.naturalWidth || fuente.videoWidth || fuente.width;
  const h0 = fuente.naturalHeight || fuente.videoHeight || fuente.height;
  const f = Math.min(1, maxLado / Math.max(w0, h0));
  const W = Math.round(w0 * f), H = Math.round(h0 * f);
  const lz = document.createElement('canvas');
  lz.width = W; lz.height = H;
  lz.getContext('2d', { willReadFrequently: true }).drawImage(fuente, 0, 0, W, H);

  // Para detectar, sobre fondo gris (las zonas transparentes serían negras).
  const det = document.createElement('canvas');
  det.width = W; det.height = H;
  const dctx = det.getContext('2d');
  dctx.fillStyle = '#9a9a9a'; dctx.fillRect(0, 0, W, H);
  dctx.drawImage(lz, 0, 0);
  const t0 = performance.now();
  log('detectando avatar', W, H);
  const r = st.detectorImagen.detect(det);
  log('avatar detectado', r.faceLandmarks.length, (performance.now() - t0).toFixed(0), 'ms');
  const msDet = performance.now() - t0;
  const transparente = tieneTransparencia(lz);

  if (r.faceLandmarks && r.faceLandmarks.length) {
    const L = r.faceLandmarks[0];
    const A = new Float32Array(2 * N_CARA);
    const Z = new Float32Array(N_CARA);
    for (let k = 0; k < N_CARA; k++) { A[2 * k] = L[k].x * W; A[2 * k + 1] = L[k].y * H; Z[k] = L[k].z * W; }
    log('malla…');
    const malla = construirMalla(A, W, H, FaceLandmarker.FACE_LANDMARKS_TESSELATION, Z);
    const piel = muestrearPiel(lz, A, [27, 257, 223, 443, 50, 280, 101, 330]);
    const pestana = muestrearPestana(lz, A, [159, 160, 158, 386, 385, 387]);
    log('capas listas');
    return {
      tipo: 'malla', W, H, lienzo: lz, malla, msDet, transparente,
      tex: pintor.textura(lz), texParpado: pintor.textura(texturaSombraParpado(piel, pestana)),
      piel: piel.map((v) => v | 0), pestana: pestana.map((v) => v | 0),
    };
  }
  // Modo simple: sin cara detectable. Si la imagen es opaca, se recorta con un óvalo suave.
  if (!transparente) {
    const c = lz.getContext('2d');
    const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.min(W, H) * 0.5);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  return { tipo: 'simple', W, H, lienzo: lz, bocaY, msDet, transparente, tex: pintor.textura(lz) };
}

function cargarImagen(src) {
  return new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = src; });
}

async function elegirAvatar(clave, archivo) {
  let fuente, opciones = {};
  if (clave === 'ana' || clave === 'leo') fuente = crearAvatarDeMuestra(clave);
  else if (clave === 'foto' || clave === 'dueno') fuente = await cargarImagen(`avatares/${clave === 'foto' ? 'foto.jpg' : 'dueno.png'}`); // locales, en .gitignore
  else if (clave === 'robot') { fuente = await cargarImagen('avatares/robot.svg'); opciones = { bocaY: 0.716 }; }
  else if (archivo) {
    const url = URL.createObjectURL(archivo);
    fuente = await cargarImagen(url);
  } else return;
  const viejo = st.avatar;
  st.avatar = await prepararAvatar(fuente, opciones);
  st.avatarClave = clave;
  if (viejo) { pintor.borrarTextura(viejo.tex); pintor.borrarTextura(viejo.texParpado); }
  st.T0 = null;
  estadoAvatar();
}

function estadoAvatar() {
  const a = st.avatar;
  if (!a) return;
  avisoTemporal(a.tipo === 'malla'
    ? 'Avatar listo: cara detectada, deformación completa'
    : 'Este avatar no tiene una cara detectable: modo simple');
}

// ---------------- Entradas ----------------
async function pararEntrada() {
  if (st.pararEntrada) st.pararEntrada();
  st.pararEntrada = null; st.caraPrueba = null;
  video.pause(); video.srcObject = null; video.removeAttribute('src');
  reiniciarSeguimiento();
}

function reiniciarSeguimiento() {
  st.U = null; st.Nu = null; st.NuZ = null; st.acumulado = null; st.acumZ = null; st.nCal = 0; st.T0 = null; st.pose = null; st.sinCara = 99; st.ultimoTiempo = -1;
}

async function usarCamara() {
  await pararEntrada();
  aviso('Pidiendo permiso de cámara y micrófono…');
  try {
    const s = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    video.srcObject = s;
    st.audio = s.getAudioTracks();
    st.espejo = $('espejo').checked;
    st.pararEntrada = () => s.getTracks().forEach((t) => t.stop());
    await video.play();
    aviso('');
    return true;
  } catch (e) {
    console.warn(e);
    aviso('');
    estado(`No se pudo abrir la cámara (${e.name}). Prueba «Cara de prueba» o «Vídeo…».`);
    return false;
  }
}

async function usarCaraDePrueba() {
  log('cara de prueba…');
  await pararEntrada();
  const cara = crearCaraDePrueba(640, 480);
  st.caraPrueba = cara;
  video.srcObject = cara.stream;
  st.espejo = false;
  // Voz sintética (para que el vídeo grabado lleve audio sin micrófono).
  const voz = vozSintetica(cara.estado);
  st.audio = voz.pistas;
  st.pararEntrada = () => { cara.parar(); voz.parar(); };
  log('play…');
  await video.play();
  log('reproduciendo');
  aviso('');
}

function vozSintetica(estadoCara) {
  try {
    const ac = new AudioContext();
    const osc = ac.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 135;
    const filtro = ac.createBiquadFilter(); filtro.type = 'lowpass'; filtro.frequency.value = 900;
    const g = ac.createGain(); g.gain.value = 0;
    const dest = ac.createMediaStreamDestination();
    osc.connect(filtro).connect(g).connect(dest);
    osc.start();
    ac.resume().catch(() => {});
    const id = setInterval(() => {
      g.gain.setTargetAtTime(estadoCara.abre * 0.25, ac.currentTime, 0.02);
      osc.frequency.setTargetAtTime(120 + estadoCara.abre * 60, ac.currentTime, 0.05);
    }, 33);
    return { pistas: dest.stream.getAudioTracks(), parar: () => { clearInterval(id); ac.close(); } };
  } catch {
    return { pistas: [], parar: () => {} };
  }
}

async function usarArchivoDeVideo(archivo) {
  await pararEntrada();
  const url = URL.createObjectURL(archivo);
  video.src = url; video.loop = true; video.muted = true;
  st.espejo = false;
  st.audio = [];
  await video.play();
  try {
    // audio del propio archivo, sin sonar por los altavoces
    const ac = new AudioContext();
    const fuente = ac.createMediaElementSource(video);
    const dest = ac.createMediaStreamDestination();
    video.muted = false;
    fuente.connect(dest);
    st.audio = dest.stream.getAudioTracks();
    st.pararEntrada = () => { ac.close(); URL.revokeObjectURL(url); };
  } catch { st.pararEntrada = () => URL.revokeObjectURL(url); }
  aviso('');
}

// ---------------- Bucle ----------------
const remap = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));

function detectar(W, H) {
  const t0 = performance.now();
  const r = st.detector.detectForVideo(video, t0);
  const ms = performance.now() - t0;
  st.med.dets++; st.med.sumaMs += ms;
  if (!r.faceLandmarks || !r.faceLandmarks.length) { st.sinCara++; return; }
  st.sinCara = 0;
  const L = r.faceLandmarks[0];
  const raw = new Float32Array(2 * N_CARA);
  const rawZ = new Float32Array(N_CARA);
  for (let k = 0; k < N_CARA; k++) { raw[2 * k] = L[k].x * W; raw[2 * k + 1] = L[k].y * H; rawZ[k] = L[k].z * W; }
  // Suavizado adaptativo: poco movimiento → mucho suavizado (sin temblor);
  // mucho movimiento → poco (sin retraso).
  if (!st.U) st.U = raw;
  else {
    const ancho = Math.hypot(raw[2 * 234] - raw[2 * 454], raw[2 * 234 + 1] - raw[2 * 454 + 1]) || 1;
    let mov = 0;
    for (const k of RIGIDOS) mov += Math.hypot(raw[2 * k] - st.U[2 * k], raw[2 * k + 1] - st.U[2 * k + 1]);
    mov /= RIGIDOS.length * ancho;
    const base = 1 - Number($('suavizado').value);
    const alfa = Math.min(1, base + mov * 12);
    for (let i = 0; i < raw.length; i++) st.U[i] += (raw[i] - st.U[i]) * alfa;
  }
  if (r.faceBlendshapes && r.faceBlendshapes[0]) {
    for (const c of r.faceBlendshapes[0].categories) {
      st.bs[c.categoryName] = (st.bs[c.categoryName] ?? c.score) * 0.4 + c.score * 0.6;
    }
  }
  if (r.facialTransformationMatrixes && r.facialTransformationMatrixes[0]) {
    const m = r.facialTransformationMatrixes[0].data;
    const n = Math.hypot(m[0], m[1], m[2]) || 1;
    st.guinada = Math.asin(Math.max(-1, Math.min(1, -m[2] / n))) * 180 / Math.PI;
    st.cabeceo = Math.atan2(m[6], m[10]) * 180 / Math.PI;
    st.alabeo = Math.atan2(m[1], m[0]) * 180 / Math.PI;
  }
  // Calibración de la postura neutra (primeros fotogramas).
  if (!st.Nu) {
    if (!st.acumulado) { st.acumulado = new Float32Array(2 * N_CARA); st.acumZ = new Float32Array(N_CARA); }
    for (let i = 0; i < raw.length; i++) st.acumulado[i] += raw[i];
    for (let k = 0; k < N_CARA; k++) st.acumZ[k] += rawZ[k];
    st.nCal++;
    if (st.nCal >= FOTOGRAMAS_CALIBRACION) {
      st.Nu = st.acumulado.map((v) => v / st.nCal);
      st.NuZ = st.acumZ.map((v) => v / st.nCal);
    }
  } else {
    // Pose pseudo-3D respecto a la neutra (solo con los puntos), suavizada a medias con la anterior.
    const p = estimarPose(st.Nu, st.NuZ, st.U, st.pose);
    st.pose = st.pose ? { guinada: st.pose.guinada * 0.4 + p.guinada * 0.6, cabeceo: st.pose.cabeceo * 0.4 + p.cabeceo * 0.6 } : p;
  }
}

function pintarAvatar() {
  st.avatarPintado = false;
  const a = st.avatar;
  if (!a || !st.U || st.sinCara > 8 || st.modo === 'off') return;
  if (a.tipo === 'malla') {
    if (!st.Nu) return;
    st.avatarPintado = true;
    if (!st.T0) st.T0 = ajustar(a.malla.A, st.Nu, RIGIDOS);
    let cx = 0, cy = 0;
    for (const k of RIGIDOS) { cx += st.Nu[2 * k]; cy += st.Nu[2 * k + 1]; }
    const T0 = escalarAlrededor(st.T0, Number($('escala').value), cx / RIGIDOS.length, cy / RIGIDOS.length);
    const gestos = {
      cierreDer: cierreDeOjo(st.bs.eyeBlinkRight || 0),
      cierreIzq: cierreDeOjo(st.bs.eyeBlinkLeft || 0),
    };
    const pose = st.pose || { guinada: 0, cabeceo: 0 };
    // window.__poseForzada (solo pruebas automáticas): gira el AVATAR (con el límite suave) aunque la cara de prueba no gire.
    const pf = window.__poseForzada;
    const giroAvatar = pf ? { guinada: limiteSuave(pf.guinada, LIMITE_GUINADA), cabeceo: limiteSuave(pf.cabeceo, LIMITE_CABECEO) } : null;
    const o = deformar(a.malla, st.U, st.Nu, st.NuZ, T0, gestos, Number($('intensidad').value), pose, st.salida, giroAvatar);
    // 1) interior de la boca, debajo
    pintor.malla(texBoca, o.boca, UV_BOCA, null, IDX_BOCA);       // abanico desde el centro (caso normal)
    pintor.malla(texBoca, o.cavidad, UV_CAVIDAD, null, IDX_DIENTES); // + tira entre labios (si el contorno se dobla)
    pintor.malla(texBoca, o.boca, UV_BOCA, null, a.malla.triBoca);  // + triángulos del hueco (hoy vacío)
    // 1b) dientes de la propia foto, cada mitad pegada a su labio (solo se ven por el hueco de la boca)
    pintor.malla(a.tex, o.dientesSup, a.malla.uvDientesSup, null, IDX_DIENTES);
    pintor.malla(a.tex, o.dientesInf, a.malla.uvDientesInf, null, IDX_DIENTES);
    // 2) el avatar deformado, en pseudo-3D: test de profundidad, sin descarte de caras traseras.
    //    PRIMERO la cara y DESPUÉS pelo y cuello: los anillos tienen bordes transparentes que, pintados antes,
    //    escribirían profundidad y taparían trozos de la cara al girar.
    const cara = st.modo === 'cara';
    const tris = cara ? a.malla.triCara : a.malla.triCabeza;
    const alfa = cara ? a.malla.alfaCara : a.malla.alfaCabeza;
    const nC = a.malla.nTriCara;
    pintor.tresD(true, false);
    pintor.malla(a.tex, o.P, a.malla.uv, alfa, tris.subarray(0, nC), 1, o.Zn);
    pintor.malla(a.tex, o.P, a.malla.uv, alfa, tris.subarray(nC), 1, o.Zn);
    pintor.tresD(false);
    // 3) párpados cerrados, encima: piel de la foto + sombra del pliegue y pestañas
    for (const p of o.parpados) {
      if (p.alfa < 0.01) continue;
      const n = p.pts.length / 2;
      const pos = new Float32Array(2 * n + 2);
      pos.set(p.pts);
      let x = 0, y = 0;
      for (let i = 0; i < n; i++) { x += p.pts[2 * i]; y += p.pts[2 * i + 1]; }
      pos[2 * n] = x / n; pos[2 * n + 1] = y / n;
      const uvPiel = p === o.parpados[0] ? a.malla.uvParpadoDer : a.malla.uvParpadoIzq;
      pintor.malla(a.tex, pos, uvPiel, null, IDX_PARPADO, p.alfa);
      pintor.malla(a.texParpado, pos, UV_PARPADO, null, IDX_PARPADO, p.alfa);
    }
  } else {
    st.avatarPintado = true;
    pintarSimple(a);
  }
}

// Modo simple: el avatar entero como recorte que sigue posición, escala, giro
// y apertura de boca (la parte de abajo baja como un títere).
function pintarSimple(a) {
  const U = st.U;
  let cx = 0, cy = 0;
  for (const k of OVALO) { cx += U[2 * k]; cy += U[2 * k + 1]; }
  cx /= OVALO.length; cy /= OVALO.length;
  const anchoCara = Math.hypot(U[2 * 454] - U[2 * 234], U[2 * 454 + 1] - U[2 * 234 + 1]);
  const ang = Math.atan2(U[2 * 263 + 1] - U[2 * 33 + 1], U[2 * 263] - U[2 * 33]);
  const sx = 0.8 + 0.2 * Math.cos(st.guinada * Math.PI / 180);
  const w = anchoCara * (st.modo === 'cara' ? 1.2 : 1.75) * Number($('escala').value);
  const h = w * a.H / a.W;
  const m = a.bocaY;
  const baja = remap(st.bs.jawOpen || 0, 0.04, 0.6) * h * 0.13;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const tr = (x, y) => [cx + (x * sx) * cos - y * sin, cy + (x * sx) * sin + y * cos];
  const quad = (x0, y0, x1, y1) => new Float32Array([...tr(x0, y0), ...tr(x1, y0), ...tr(x0, y1), ...tr(x1, y1)]);
  const yb = (m - 0.5) * h;
  if (baja > 1) {
    pintor.cuadro(texBoca, quad(-0.2 * w, yb - 0.012 * h, 0.2 * w, yb + baja + 0.012 * h));
  }
  pintor.cuadro(a.tex, quad(-w / 2, -h / 2, w / 2, yb), new Float32Array([0, 0, 1, 0, 0, m, 1, m]));
  pintor.cuadro(a.tex, quad(-w / 2, yb + baja, w / 2, h / 2 + baja), new Float32Array([0, m, 1, m, 0, 1, 1, 1]));
}

function pintarDepuracion(W, H) {
  if (capa.width !== W || capa.height !== H) { capa.width = W; capa.height = H; }
  ctxCapa.clearRect(0, 0, W, H);
  const verP = $('verPuntos').checked, verM = $('verMalla').checked;
  if (!verP && !verM) return;
  const X = (x) => (st.espejo ? W - x : x);
  if (verP && st.U) {
    ctxCapa.fillStyle = '#00e5ff';
    for (let k = 0; k < N_CARA; k++) ctxCapa.fillRect(X(st.U[2 * k]) - 1, st.U[2 * k + 1] - 1, 2, 2);
  }
  const o = st.salida;
  if (verM && o.P && st.avatar && st.avatar.tipo === 'malla' && st.modo !== 'off') {
    const t = st.modo === 'cara' ? st.avatar.malla.triCara : st.avatar.malla.triCabeza;
    ctxCapa.strokeStyle = 'rgba(245,183,49,0.55)';
    ctxCapa.lineWidth = 0.6;
    ctxCapa.beginPath();
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i], b = t[i + 1], c = t[i + 2];
      ctxCapa.moveTo(X(o.P[2 * a]), o.P[2 * a + 1]);
      ctxCapa.lineTo(X(o.P[2 * b]), o.P[2 * b + 1]);
      ctxCapa.lineTo(X(o.P[2 * c]), o.P[2 * c + 1]);
      ctxCapa.closePath();
    }
    ctxCapa.stroke();
  }
}

let nCuadro = 0;
function cuadro() {
  requestAnimationFrame(cuadro);
  nCuadro++;
  if (nCuadro < 4 || nCuadro % 60 === 0) log('cuadro', nCuadro, video.readyState, video.videoWidth);
  const W = video.videoWidth, H = video.videoHeight;
  if (!W || !H || video.readyState < 2) return;
  if (st.detector && video.currentTime !== st.ultimoTiempo) {
    st.ultimoTiempo = video.currentTime;
    if (nCuadro < 4) log('detectar…');
    detectar(W, H);
    if (nCuadro < 4) log('detectado', st.sinCara);
  }
  pintor.empezar(W, H, st.espejo);
  pintor.subir(texVideo, video);
  pintor.fondo(texVideo);
  if (nCuadro < 4) log('pintar avatar…');
  pintarAvatar();
  // PRIVACIDAD (auditoría ronda 2, igual que MotorGL.soloNegroEnGrabacion): mientras se GRABA, un fotograma sin
  // avatar no lleva la cámara cruda (salvo «Sin filtro» elegido a mano). En la PoC el lienzo es a la vez vista previa y
  // grabación, así que aquí también la vista se queda en negro; en el teléfono la vista previa sí sigue viendo la cámara.
  if (st.grabando && !st.avatarPintado && st.modo !== 'off') pintor.empezar(W, H, st.espejo);
  if (nCuadro < 4) log('pintado');
  pintarDepuracion(W, H);
  if (st.grabando && st.grabando.pistaLienzo.requestFrame) st.grabando.pistaLienzo.requestFrame();
  st.med.cuadros++;
  medir(W, H);
}

function medir(W, H) {
  const ahora = performance.now();
  const dt = ahora - st.med.t;
  if (dt < 1000) return;
  st.med.fps = (st.med.cuadros * 1000) / dt;
  st.med.fpsDet = (st.med.dets * 1000) / dt;
  st.med.msDet = st.med.dets ? st.med.sumaMs / st.med.dets : 0;
  st.med.cuadros = 0; st.med.dets = 0; st.med.sumaMs = 0; st.med.t = ahora;
  // historial por segundo (para medir una grabación de 30 s completa)
  const mem = performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null;
  st.historial.push({ t: +(ahora / 1000).toFixed(1), fps: +st.med.fps.toFixed(1), fpsDet: +st.med.fpsDet.toFixed(1), msDet: +st.med.msDet.toFixed(1), heapMB: mem && +mem.toFixed(1), grabando: !!st.grabando });
  if (st.historial.length > 600) st.historial.shift();
  const nombreEntrada = { camara: 'Cámara', prueba: 'Cara de prueba', archivo: 'Vídeo' }[st.entrada] || '';
  let cara;
  if (st.sinCara > 8) cara = 'sin cara';
  else if (!st.Nu) cara = 'calibrando: mira a la cámara con la boca cerrada';
  else cara = 'cara detectada';
  estado(`${nombreEntrada} · ${cara} · ${st.med.fps.toFixed(0)} fps · detección ${st.med.msDet.toFixed(1)} ms (${st.delegado})`);
  const a = st.avatar;
  const bs = st.bs;
  const f = (v) => (v ?? 0).toFixed(2);
  $('datos').textContent = [
    `pintor ${pintor.tipo} · entrada ${W}×${H} · espejo ${st.espejo ? 'sí' : 'no'} · MediaPipe tasks-vision ${VERSION_MEDIAPIPE} · delegado ${st.delegado}`,
    `pintado ${st.med.fps.toFixed(1)} fps · detección ${st.med.fpsDet.toFixed(1)} fps · ${st.med.msDet.toFixed(1)} ms/fotograma`,
    `avatar: ${a ? `${a.tipo} ${a.W}×${a.H}${a.malla ? ` · ${a.malla.V} vértices · ${a.malla.triCabeza.length / 3} triángulos` : ''} · detección del avatar ${a.msDet.toFixed(0)} ms${a.piel ? ` · piel rgb(${a.piel}) · pestaña rgb(${a.pestana})` : ''}` : '—'}`,
    `pose 3D: guiñada ${st.pose ? (st.pose.guinada * 180 / Math.PI).toFixed(0) : '—'}° cabeceo ${st.pose ? (st.pose.cabeceo * 180 / Math.PI).toFixed(0) : '—'}° · matriz: guiñada ${st.guinada.toFixed(0)}° · cabeceo ${st.cabeceo.toFixed(0)}° · alabeo ${st.alabeo.toFixed(0)}° · neutra ${st.Nu ? 'sí' : `${st.nCal}/${FOTOGRAMAS_CALIBRACION}`}`,
    `gestos: parpadeo D ${f(bs.eyeBlinkRight)} I ${f(bs.eyeBlinkLeft)} · mandíbula ${f(bs.jawOpen)} · cejas ${f(bs.browInnerUp)} · sonrisa ${f(((bs.mouthSmileLeft || 0) + (bs.mouthSmileRight || 0)) / 2)} · morro ${f(bs.mouthPucker)}`,
    `grabación: ${tipoGrabacion() || 'no disponible'}`,
  ].join('\n');
}

// ---------------- Grabación ----------------
const TIPOS = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];
function tipoGrabacion() {
  if (typeof MediaRecorder === 'undefined') return null;
  // ?formato=webm fuerza WebM (para comparar el codificador)
  const forzado = new URLSearchParams(location.search).get('formato');
  return TIPOS.filter((t) => !forzado || t.includes(forzado)).find((t) => MediaRecorder.isTypeSupported(t)) || null;
}

function grabar() {
  if (st.grabando) { st.grabando.rec.stop(); return; }
  const tipo = tipoGrabacion();
  if (!tipo) { estado('Este navegador no puede grabar el lienzo.'); return; }
  // captureStream(0) + requestFrame(): un fotograma grabado por cada fotograma
  // pintado (con captureStream(30) Chrome solo cogía ~11 fps del lienzo WebGL).
  const flujo = lienzo.captureStream(0);
  const pistaLienzo = flujo.getVideoTracks()[0];
  const pistas = [...flujo.getVideoTracks(), ...st.audio.filter((t) => t.readyState === 'live')];
  const rec = new MediaRecorder(new MediaStream(pistas), { mimeType: tipo, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 });
  const trozos = [];
  const inicio = performance.now();
  rec.ondataavailable = (e) => { if (e.data && e.data.size) trozos.push(e.data); };
  rec.onstop = () => {
    clearInterval(st.grabando.reloj);
    const dur = (performance.now() - inicio) / 1000;
    st.grabando = null;
    $('grabar').setAttribute('aria-pressed', 'false');
    $('crono').hidden = true;
    flujo.getVideoTracks().forEach((t) => t.stop());
    const blob = new Blob(trozos, { type: tipo.split(';')[0] });
    mostrarResultado(blob, tipo, dur, pistas.length > 1);
  };
  rec.start(1000);
  st.grabando = {
    rec, pistaLienzo,
    reloj: setInterval(() => {
      const s = (performance.now() - inicio) / 1000;
      $('crono').textContent = `${fmt(s)} / ${fmt(MAX_WEEL_SEG)}`;
      if (s >= MAX_WEEL_SEG && rec.state === 'recording') rec.stop();
    }, 100),
  };
  $('crono').textContent = `00:00 / ${fmt(MAX_WEEL_SEG)}`;
  $('crono').hidden = false;
  $('grabar').setAttribute('aria-pressed', 'true');
  $('resultado').hidden = true;
}
const fmt = (s) => `00:${String(Math.min(99, Math.floor(s))).padStart(2, '0')}`;

function mostrarResultado(blob, tipo, dur, conAudio) {
  const url = URL.createObjectURL(blob);
  const mp4 = tipo.startsWith('video/mp4');
  const ext = mp4 ? 'mp4' : 'webm';
  $('videoResultado').src = url;
  const a = $('descargar');
  a.href = url;
  a.download = `weel-avatar-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.${ext}`;
  $('metaResultado').innerHTML = `${ext.toUpperCase()} · ${dur.toFixed(1)} s · ${(blob.size / 1048576).toFixed(2)} MB · ${conAudio ? 'con audio' : 'sin audio'}` +
    (mp4 ? '' : '<br><span class="alerta">Este navegador no graba MP4: el vídeo sale en WebM. En la app solo se ofrecerá grabar donde haya MP4.</span>');
  $('resultado').hidden = false;
  window.__ultimoResultado = { tipo, dur, bytes: blob.size, conAudio, url };
  // ?guardar=1 + servidor con --guardar: copia el vídeo al disco del portátil para medirlo.
  if (new URLSearchParams(location.search).has('guardar')) {
    fetch(`/resultado?nombre=${encodeURIComponent(a.download)}`, { method: 'POST', body: blob })
      .then((r) => { window.__ultimoResultado.guardado = r.status; })
      .catch(() => { window.__ultimoResultado.guardado = 'error'; });
  }
}

// ---------------- Interfaz ----------------
function estado(t) { $('estado').textContent = t; }
function aviso(t) { $('aviso').textContent = t; }
let idAviso;
function avisoTemporal(t) { aviso(t); clearTimeout(idAviso); idAviso = setTimeout(() => aviso(''), 2500); }

function segmento(id, alElegir) {
  const cont = $(id);
  cont.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const ok = await alElegir(b.dataset.v);
    if (ok === false) return;
    for (const x of cont.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
  });
}
function marcar(id, v) {
  for (const x of $(id).querySelectorAll('button')) x.setAttribute('aria-pressed', String(x.dataset.v === v));
}

async function elegirEntrada(v) {
  if (st.grabando) return false;
  if (v === 'archivo') { $('archivoVideo').click(); return false; }
  st.entrada = v;
  if (v === 'camara') { const ok = await usarCamara(); if (!ok) { st.entrada = null; return false; } }
  if (v === 'prueba') await usarCaraDePrueba();
  $('grabar').disabled = false;
  return true;
}

segmento('segEntrada', elegirEntrada);
segmento('segAvatar', async (v) => {
  if (!st.detectorImagen) return false;
  if (v === 'subir') { $('archivoAvatar').click(); return false; }
  await elegirAvatar(v);
  return true;
});
segmento('segModo', (v) => { st.modo = v; return true; });
$('archivoAvatar').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try { await elegirAvatar('subir', f); marcar('segAvatar', 'subir'); } catch (err) { estado(`No se pudo leer la imagen: ${err.message || err}`); }
  e.target.value = '';
});
$('archivoVideo').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  st.entrada = 'archivo';
  await usarArchivoDeVideo(f);
  marcar('segEntrada', 'archivo');
  $('grabar').disabled = false;
  e.target.value = '';
});
$('grabar').addEventListener('click', grabar);
$('recalibrar').addEventListener('click', () => { st.Nu = null; st.NuZ = null; st.acumulado = null; st.acumZ = null; st.nCal = 0; st.T0 = null; st.pose = null; });
$('espejo').addEventListener('change', (e) => { if (st.entrada === 'camara') st.espejo = e.target.checked; });

// Para pruebas automáticas: ?entrada=prueba&avatar=leo&modo=cara
window.__avatarEnVivo = st;

(async function arrancar() {
  try {
    await cargarDetectores();
  } catch (e) {
    console.error(e);
    estado(`No se pudo cargar MediaPipe: ${e.message || e}`);
    return;
  }
  const q = new URLSearchParams(location.search);
  await elegirAvatar(q.get('avatar') || 'ana');
  marcar('segAvatar', st.avatarClave);
  if (q.get('modo')) { st.modo = q.get('modo'); marcar('segModo', st.modo); }
  estado(`Detector listo (${st.delegado}). Elige «Cámara» o «Cara de prueba».`);
  aviso('Elige una entrada para empezar');
  const entrada = q.get('entrada');
  if (entrada === 'prueba' || entrada === 'camara') { if (await elegirEntrada(entrada)) marcar('segEntrada', entrada); }
  requestAnimationFrame(cuadro);
})();

// Capas de ojo cerrado e interior de boca, preparadas SIN IA (coste 0):
// solo geometría y lectura de píxeles del propio avatar.

/** Color medio de la piel del avatar, leído alrededor de unos puntos de su cara. */
export function muestrearPiel(lienzo, A, indices, radio = 4) {
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  let r = 0, g = 0, b = 0, n = 0;
  for (const k of indices) {
    const x = Math.round(A[2 * k]), y = Math.round(A[2 * k + 1]);
    const d = ctx.getImageData(Math.max(0, x - radio), Math.max(0, y - radio), radio * 2, radio * 2).data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
    }
  }
  if (!n) return [214, 170, 140];
  return [r / n, g / n, b / n];
}

/** Color más oscuro a lo largo del párpado superior (las pestañas del avatar). */
export function muestrearPestana(lienzo, A, indices) {
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  let mejor = [40, 28, 24], lum = 1e9;
  for (const k of indices) {
    const x = Math.round(A[2 * k]), y = Math.round(A[2 * k + 1]);
    const d = ctx.getImageData(Math.max(0, x - 2), Math.max(0, y - 3), 5, 6).data;
    for (let i = 0; i < d.length; i += 4) {
      const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      if (d[i + 3] > 200 && l < lum) { lum = l; mejor = [d[i], d[i + 1], d[i + 2]]; }
    }
  }
  return mejor;
}

const rgb = (c, f = 1) => `rgb(${Math.min(255, c[0] * f) | 0},${Math.min(255, c[1] * f) | 0},${Math.min(255, c[2] * f) | 0})`;

/**
 * Capa que va ENCIMA del párpado hecho con la piel de la foto (v2): sombra suave en el pliegue (arriba),
 * un poco de sombra junto a las pestañas y la línea de pestañas cerca del borde de abajo. Fuera de eso es
 * transparente, así que la piel que se ve es la de la propia foto. Alfa premultiplicado al subirla.
 * Coordenadas: v=0 párpado superior, v=1 párpado inferior.
 */
export function texturaSombraParpado(piel, pestana) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(40,20,15,0.30)');
  g.addColorStop(0.32, 'rgba(40,20,15,0)');
  g.addColorStop(0.7, 'rgba(40,20,15,0)');
  g.addColorStop(0.86, 'rgba(40,20,15,0.22)');
  g.addColorStop(1, 'rgba(40,20,15,0.05)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  // Pestañas: el color muestreado suele salir de la sombra (casi negro): se mezcla con la piel oscurecida.
  const lp = [0, 1, 2].map((i) => Math.round(pestana[i] * 0.7 + piel[i] * 0.5 * 0.3));
  ctx.strokeStyle = `rgba(${lp[0]},${lp[1]},${lp[2]},0.9)`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(3, 52);
  ctx.quadraticCurveTo(32, 60, 61, 52);
  ctx.stroke();
  return c;
}

/**
 * Cavidad de la boca (v2): SOLO fondo oscuro degradado y la lengua. Los dientes ya no se dibujan: si la
 * foto los enseña en reposo, salen de la propia foto (bandas pegadas a cada labio, ver malla.js).
 * v=0 labio superior, v=1 labio inferior.
 */
export function texturaBoca() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 30, 4, 64, 30, 72);
  g.addColorStop(0, '#2a0b0e');
  g.addColorStop(1, '#120405');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 64);
  // lengua, al fondo y abajo, poco saturada
  const gl = ctx.createRadialGradient(64, 70, 4, 64, 70, 44);
  gl.addColorStop(0, '#8a3a41');
  gl.addColorStop(1, '#4a1a1e');
  ctx.fillStyle = gl;
  ctx.beginPath();
  ctx.ellipse(64, 70, 42, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

/** Coordenadas de textura del interior de la boca para el contorno BOCA_INT (+ centro). */
export function uvBoca(nSup, nInf) {
  const uv = [];
  for (let j = 0; j < nSup; j++) uv.push(j / (nSup - 1), 0.02);
  for (let j = nInf - 1; j >= 1; j--) uv.push(j / nInf, 0.98); // inferior, de vuelta
  uv.push(0.5, 0.5);
  return new Float32Array(uv);
}

/** Coordenadas de textura del párpado para el contorno del ojo (+ centro). */
export function uvParpado(nSup, nInfInterior) {
  const uv = [];
  for (let j = 0; j < nSup; j++) uv.push(j / (nSup - 1), 0);
  for (let j = nInfInterior; j >= 1; j--) uv.push(j / (nInfInterior + 1), 1);
  uv.push(0.5, 0.6);
  return new Float32Array(uv);
}

/** Índices de un abanico (centro = último vértice). */
export function abanico(n) {
  const idx = [];
  for (let i = 0; i < n; i++) idx.push(n, i, (i + 1) % n);
  return new Uint16Array(idx);
}

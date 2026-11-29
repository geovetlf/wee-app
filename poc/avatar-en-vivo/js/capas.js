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
 * Textura del párpado cerrado: piel con un poco de sombra arriba y la línea
 * de pestañas en el tercio inferior. Se pinta sobre el contorno del ojo.
 * Coordenadas de textura: v=0 párpado superior, v=1 párpado inferior.
 */
export function texturaParpado(piel, pestana) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, rgb(piel, 0.9));
  g.addColorStop(0.6, rgb(piel, 1.0));
  g.addColorStop(1, rgb(piel, 0.95));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = rgb(pestana);
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2, 40);
  ctx.quadraticCurveTo(32, 52, 62, 40);
  ctx.stroke();
  return c;
}

/**
 * Textura genérica y estilizada del interior de la boca: fondo oscuro,
 * dientes de arriba, lengua. v=0 labio superior, v=1 labio inferior.
 */
export function texturaBoca() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 36, 4, 64, 36, 70);
  g.addColorStop(0, '#4a1418');
  g.addColorStop(1, '#22070a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 64);
  // lengua
  ctx.fillStyle = '#a8434c';
  ctx.beginPath();
  ctx.ellipse(64, 66, 40, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  // dientes de arriba
  ctx.fillStyle = '#eeeae2';
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(110, 0);
  ctx.quadraticCurveTo(64, 26, 18, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,100,90,0.35)';
  ctx.lineWidth = 1;
  for (let x = 34; x <= 94; x += 12) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 9 - Math.abs(x - 64) / 12); ctx.stroke();
  }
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

// Caras dibujadas por código (vectoriales, sin IA, libres de derechos).
// Sirven para dos cosas:
//   1. Avatares de muestra (fondo transparente).
//   2. La «cara de prueba» animada que sustituye a la cámara cuando no la hay.
// Todo se dibuja con Canvas 2D a partir de unos pocos parámetros.

export const AVATARES_DE_MUESTRA = {
  ana: {
    nombre: 'Ana',
    piel: '#e2a77f', pielClara: '#f1c3a0', pielSombra: '#b9785a',
    pelo: '#2b1a12', peinado: 'largo', iris: '#5a3a22', labios: '#b5524f',
    camisa: '#1f2937',
  },
  leo: {
    nombre: 'Leo',
    piel: '#f2cdb4', pielClara: '#fde3d1', pielSombra: '#cf9c80',
    pelo: '#b4532a', peinado: 'corto', iris: '#3f7a4f', labios: '#c4706a',
    camisa: '#F5B731',
  },
};

// Persona de la «cara de prueba» (distinta de los avatares).
export const PERSONA_DE_PRUEBA = {
  piel: '#c98f6b', pielClara: '#dfac88', pielSombra: '#9c6447',
  pelo: '#141010', peinado: 'corto', iris: '#2d1d14', labios: '#a24e4a',
  camisa: '#3b5b7a',
};

const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Dibuja una cara de frente.
 * p: aspecto (colores, peinado) + estado:
 *   abre 0..1 (boca), parpadeo 0..1, ceja 0..1, giro -1..1 (guiñada aparente),
 *   inclina (radianes, alabeo), dx, dy (px), escala.
 */
export function dibujarCara(ctx, W, H, aspecto, estado = {}, fondo = null) {
  const e = { abre: 0, parpadeo: 0, ceja: 0, giro: 0, inclina: 0, dx: 0, dy: 0, escala: 1, ...estado };
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (fondo) pintarFondo(ctx, W, H);

  const a = W * 0.2 * e.escala;      // medio ancho de la cara
  const b = a * 1.32;                // medio alto
  const cx = W / 2 + e.dx;
  const cy = H * 0.47 + e.dy;
  const fx = e.giro * a * 0.22;      // desplazamiento de los rasgos al girar
  const bajo = b * (1 + 0.1 * e.abre); // la mandíbula baja al abrir la boca

  ctx.translate(cx, cy);
  ctx.rotate(e.inclina);

  // Hombros y cuello
  ctx.fillStyle = aspecto.camisa;
  elipse(ctx, 0, b * 2.05, a * 2.5, b * 0.95);
  ctx.fill();
  ctx.fillStyle = aspecto.pielSombra;
  ctx.beginPath();
  ctx.moveTo(-a * 0.42, b * 0.5);
  ctx.lineTo(a * 0.42, b * 0.5);
  ctx.lineTo(a * 0.5, b * 1.45);
  ctx.lineTo(-a * 0.5, b * 1.45);
  ctx.closePath();
  ctx.fill();

  // Pelo de atrás
  ctx.fillStyle = aspecto.pelo;
  if (aspecto.peinado === 'largo') {
    ctx.beginPath();
    ctx.moveTo(-a * 1.18, -b * 0.2);
    ctx.bezierCurveTo(-a * 1.3, -b * 1.25, a * 1.3, -b * 1.25, a * 1.18, -b * 0.2);
    ctx.lineTo(a * 1.25, b * 1.25);
    ctx.quadraticCurveTo(0, b * 1.4, -a * 1.25, b * 1.25);
    ctx.closePath();
    ctx.fill();
  } else {
    elipse(ctx, fx * 0.3, -b * 0.2, a * 1.1, b * 0.98);
    ctx.fill();
  }

  // Orejas
  ctx.fillStyle = aspecto.piel;
  for (const s of [-1, 1]) {
    elipse(ctx, s * a * 0.97 + fx * 0.2, b * 0.02, a * 0.13, b * 0.17);
    ctx.fill();
  }

  // Óvalo de la cara
  const g = ctx.createRadialGradient(fx - a * 0.15, -b * 0.15, a * 0.1, fx * 0.5, 0, a * 1.35);
  g.addColorStop(0, aspecto.pielClara);
  g.addColorStop(0.55, aspecto.piel);
  g.addColorStop(1, aspecto.pielSombra);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -b);
  ctx.bezierCurveTo(a * 0.98, -b, a * 1.02, -b * 0.2, a * 0.95, b * 0.22);
  ctx.bezierCurveTo(a * 0.86, bajo * 0.74, a * 0.42, bajo, 0, bajo);
  ctx.bezierCurveTo(-a * 0.42, bajo, -a * 0.86, bajo * 0.74, -a * 0.95, b * 0.22);
  ctx.bezierCurveTo(-a * 1.02, -b * 0.2, -a * 0.98, -b, 0, -b);
  ctx.fill();

  // Mejillas
  for (const s of [-1, 1]) {
    const m = ctx.createRadialGradient(fx + s * a * 0.55, b * 0.2, 0, fx + s * a * 0.55, b * 0.2, a * 0.3);
    m.addColorStop(0, 'rgba(214,92,92,0.28)');
    m.addColorStop(1, 'rgba(214,92,92,0)');
    ctx.fillStyle = m;
    ctx.fillRect(fx + s * a * 0.55 - a * 0.3, b * 0.2 - a * 0.3, a * 0.6, a * 0.6);
  }

  // Cejas
  const yc = -b * 0.34 - e.ceja * b * 0.07;
  ctx.strokeStyle = oscurecer(aspecto.pelo, 0.1);
  ctx.lineCap = 'round';
  ctx.lineWidth = a * 0.075;
  for (const s of [-1, 1]) {
    const xi = fx + s * a * 0.13, xo = fx + s * a * 0.62;
    ctx.beginPath();
    ctx.moveTo(xi, yc + b * 0.03);
    ctx.quadraticCurveTo(fx + s * a * 0.36, yc - b * 0.06, xo, yc + b * 0.035);
    ctx.stroke();
  }

  // Ojos
  const ye = -b * 0.16;
  const ew = a * 0.2;
  for (const s of [-1, 1]) {
    const xc = fx + s * a * 0.38;
    // sombra de la cuenca
    const so = ctx.createRadialGradient(xc, ye - b * 0.03, 0, xc, ye - b * 0.03, ew * 1.6);
    so.addColorStop(0, 'rgba(90,50,40,0.18)');
    so.addColorStop(1, 'rgba(90,50,40,0)');
    ctx.fillStyle = so;
    ctx.fillRect(xc - ew * 1.6, ye - ew * 1.6, ew * 3.2, ew * 3.2);

    const abierto = Math.max(0.02, 1 - e.parpadeo);
    const eh = b * 0.078 * abierto;
    ctx.save();
    almendra(ctx, xc, ye, ew, eh);
    ctx.fillStyle = '#f5f2ee';
    ctx.fill();
    ctx.clip();
    const ix = xc + e.giro * ew * 0.35;
    const gi = ctx.createRadialGradient(ix, ye, 0, ix, ye, ew * 0.5);
    gi.addColorStop(0, aclarar(aspecto.iris, 0.35));
    gi.addColorStop(1, aspecto.iris);
    ctx.fillStyle = gi;
    circulo(ctx, ix, ye, ew * 0.5); ctx.fill();
    ctx.fillStyle = '#0b0807';
    circulo(ctx, ix, ye, ew * 0.23); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    circulo(ctx, ix - ew * 0.14, ye - ew * 0.14, ew * 0.09); ctx.fill();
    ctx.restore();

    // párpado superior y pestañas
    ctx.strokeStyle = '#1b1210';
    ctx.lineWidth = a * 0.038;
    ctx.beginPath();
    ctx.moveTo(xc - ew * 1.05, ye + 1);
    ctx.quadraticCurveTo(xc, ye - eh * 2.1, xc + ew * 1.05, ye + 1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(80,45,35,0.45)';
    ctx.lineWidth = a * 0.014;
    ctx.beginPath();
    ctx.moveTo(xc - ew * 0.9, ye + 1);
    ctx.quadraticCurveTo(xc, ye + eh * 1.7, xc + ew * 0.9, ye + 1);
    ctx.stroke();
    // pliegue
    ctx.strokeStyle = 'rgba(110,60,45,0.35)';
    ctx.lineWidth = a * 0.016;
    ctx.beginPath();
    ctx.moveTo(xc - ew * 0.85, ye - b * 0.045);
    ctx.quadraticCurveTo(xc, ye - b * 0.13, xc + ew * 0.9, ye - b * 0.04);
    ctx.stroke();
  }

  // Nariz
  ctx.strokeStyle = 'rgba(120,64,44,0.45)';
  ctx.lineWidth = a * 0.035;
  ctx.beginPath();
  ctx.moveTo(fx + a * 0.08, -b * 0.1);
  ctx.quadraticCurveTo(fx + a * 0.14, b * 0.05, fx + a * 0.11, b * 0.13);
  ctx.stroke();
  const gn = ctx.createRadialGradient(fx, b * 0.13, 0, fx, b * 0.14, a * 0.16);
  gn.addColorStop(0, aspecto.pielClara);
  gn.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gn;
  elipse(ctx, fx, b * 0.14, a * 0.16, b * 0.08); ctx.fill();
  ctx.fillStyle = 'rgba(70,30,22,0.75)';
  for (const s of [-1, 1]) { elipse(ctx, fx + s * a * 0.07, b * 0.2, a * 0.038, b * 0.02); ctx.fill(); }
  ctx.strokeStyle = 'rgba(120,64,44,0.5)';
  ctx.lineWidth = a * 0.022;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(fx + s * a * 0.12, b * 0.17, a * 0.06, s > 0 ? -1.2 : Math.PI - 0.5, s > 0 ? 0.5 : Math.PI + 1.2);
    ctx.stroke();
  }

  // Boca
  const ym = b * 0.43;
  const mw = a * 0.33 * (1 - e.abre * 0.12);
  const ap = e.abre * b * 0.2;
  if (ap > 0.5) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-mw * 0.92, ym);
    ctx.quadraticCurveTo(0, ym - b * 0.012, mw * 0.92, ym);
    ctx.quadraticCurveTo(0, ym + ap * 2, -mw * 0.92, ym);
    ctx.fillStyle = '#3a0f12';
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = '#f1ede6';
    ctx.fillRect(-mw, ym - 2, mw * 2, Math.min(ap * 0.5, b * 0.045));
    ctx.fillStyle = '#b3474f';
    elipse(ctx, 0, ym + ap * 1.25, mw * 0.55, ap * 0.45); ctx.fill();
    ctx.restore();
  }
  // labio superior
  ctx.fillStyle = aspecto.labios;
  ctx.beginPath();
  ctx.moveTo(-mw, ym);
  ctx.bezierCurveTo(-mw * 0.6, ym - b * 0.05, -mw * 0.25, ym - b * 0.085, 0, ym - b * 0.055);
  ctx.bezierCurveTo(mw * 0.25, ym - b * 0.085, mw * 0.6, ym - b * 0.05, mw, ym);
  ctx.quadraticCurveTo(0, ym - b * 0.012, -mw, ym);
  ctx.fill();
  // labio inferior
  const gl = ctx.createLinearGradient(0, ym, 0, ym + ap + b * 0.1);
  gl.addColorStop(0, aspecto.labios);
  gl.addColorStop(1, aclarar(aspecto.labios, 0.18));
  ctx.fillStyle = gl;
  ctx.beginPath();
  ctx.moveTo(-mw, ym);
  ctx.quadraticCurveTo(0, ym + ap * 2 + b * 0.005, mw, ym);
  ctx.quadraticCurveTo(mw * 0.5, ym + ap * 2 + b * 0.11, 0, ym + ap * 2 + b * 0.11);
  ctx.quadraticCurveTo(-mw * 0.5, ym + ap * 2 + b * 0.11, -mw, ym);
  ctx.fill();
  if (ap <= 0.5) {
    ctx.strokeStyle = 'rgba(70,20,20,0.75)';
    ctx.lineWidth = a * 0.018;
    ctx.beginPath();
    ctx.moveTo(-mw, ym);
    ctx.quadraticCurveTo(0, ym + b * 0.008, mw, ym);
    ctx.stroke();
  }

  // Flequillo
  ctx.fillStyle = aspecto.pelo;
  ctx.beginPath();
  if (aspecto.peinado === 'largo') {
    ctx.moveTo(-a * 1.04, b * 0.05);
    ctx.bezierCurveTo(-a * 1.15, -b * 1.2, a * 1.15, -b * 1.2, a * 1.04, b * 0.05);
    ctx.bezierCurveTo(a * 0.95, -b * 0.45, a * 0.4, -b * 0.62, fx * 0.4 + a * 0.05, -b * 0.7);
    ctx.bezierCurveTo(-a * 0.5, -b * 0.55, -a * 0.95, -b * 0.4, -a * 1.04, b * 0.05);
  } else {
    ctx.moveTo(-a * 1.0, -b * 0.25);
    ctx.bezierCurveTo(-a * 1.1, -b * 1.18, a * 1.1, -b * 1.18, a * 1.0, -b * 0.25);
    ctx.bezierCurveTo(a * 0.85, -b * 0.6, a * 0.3, -b * 0.72, fx * 0.4, -b * 0.66);
    ctx.bezierCurveTo(-a * 0.4, -b * 0.75, -a * 0.88, -b * 0.6, -a * 1.0, -b * 0.25);
  }
  ctx.fill();

  ctx.restore();
}

function pintarFondo(ctx, W, H) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#d9dde3');
  g.addColorStop(1, '#a9b0ba');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // una ventana y una estantería para que se note qué es «fondo»
  ctx.fillStyle = '#eef3f8';
  ctx.fillRect(W * 0.06, H * 0.08, W * 0.22, H * 0.36);
  ctx.strokeStyle = '#8a929c';
  ctx.lineWidth = 3;
  ctx.strokeRect(W * 0.06, H * 0.08, W * 0.22, H * 0.36);
  ctx.fillStyle = '#7b5a3c';
  ctx.fillRect(W * 0.74, H * 0.2, W * 0.22, H * 0.025);
  ctx.fillRect(W * 0.74, H * 0.38, W * 0.22, H * 0.025);
  const libros = ['#F5B731', '#1f2937', '#9b4d4d', '#4d7a9b'];
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = libros[i % 4];
    ctx.fillRect(W * (0.75 + i * 0.033), H * 0.13, W * 0.026, H * 0.07);
  }
}

function elipse(ctx, x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, Math.PI * 2); }
function circulo(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }
function almendra(ctx, xc, ye, ew, eh) {
  ctx.beginPath();
  ctx.moveTo(xc - ew, ye);
  ctx.quadraticCurveTo(xc, ye - eh * 2, xc + ew, ye);
  ctx.quadraticCurveTo(xc, ye + eh * 1.6, xc - ew, ye);
  ctx.closePath();
}
function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function aRgb([r, g, b]) { return `rgb(${r | 0},${g | 0},${b | 0})`; }
function aclarar(c, t) { return aRgb(hex(c).map((v) => lerp(v, 255, t))); }
function oscurecer(c, t) { return aRgb(hex(c).map((v) => lerp(v, 0, t))); }

/** Lienzo con un avatar de muestra (fondo transparente). */
export function crearAvatarDeMuestra(clave, W = 512, H = 640) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  dibujarCara(c.getContext('2d'), W, H, AVATARES_DE_MUESTRA[clave], { escala: 1.15, dy: H * 0.02 });
  return c;
}

/**
 * Cara de prueba animada: una persona sintética que habla, parpadea, alza las
 * cejas y mueve la cabeza. Devuelve un MediaStream de vídeo (30 fps).
 * Los primeros 1,5 s se queda quieta y con la boca cerrada (para calibrar).
 */
export function crearCaraDePrueba(W = 640, H = 480) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const t0 = performance.now();
  let vivo = true;
  const estado = { abre: 0, parpadeo: 0, ceja: 0, giro: 0, inclina: 0, dx: 0, dy: 0, escala: 1 };
  function paso() {
    if (!vivo) return;
    const t = (performance.now() - t0) / 1000;
    const m = Math.min(1, Math.max(0, (t - 1.5) / 1.0)); // entra el movimiento poco a poco
    // habla a ráfagas
    const silaba = Math.max(0, Math.sin(t * 9.5)) * (0.55 + 0.45 * Math.sin(t * 1.7));
    const hablando = Math.sin(t * 0.8) > -0.3 ? 1 : 0;
    estado.abre = m * hablando * silaba * 0.9;
    // parpadeo cada ~2,8 s
    const fase = (t % 2.8) / 2.8;
    estado.parpadeo = m * (fase > 0.9 ? Math.sin(((fase - 0.9) / 0.1) * Math.PI) : 0);
    estado.ceja = m * Math.max(0, Math.sin(t * 0.55 - 1)) ** 3;
    estado.giro = m * Math.sin(t * 0.6) * 0.55;
    estado.inclina = m * Math.sin(t * 0.85) * 0.14;
    estado.dx = m * Math.sin(t * 0.45) * W * 0.06;
    estado.dy = m * Math.sin(t * 0.7) * H * 0.02;
    estado.escala = 1.15 + m * Math.sin(t * 0.33) * 0.06;
    dibujarCara(ctx, W, H, PERSONA_DE_PRUEBA, estado, true);
    requestAnimationFrame(paso);
  }
  paso();
  const stream = c.captureStream(30);
  return { stream, lienzo: c, estado, parar: () => { vivo = false; stream.getTracks().forEach((t) => t.stop()); } };
}

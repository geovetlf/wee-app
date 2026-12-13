// Genera las PIEZAS DE PRUEBA del cargador genérico de la cámara del Weël (efecto en la cara, sticker y marco).
// Son dianas geométricas de calibración en el dorado de Weë (#F5B731): no imitan ningún efecto de otra app ni
// sustituyen a los diseños del dueño (LISTA-PARA-DISENAR.md). Solo sirven para ver que una pieza se carga, sigue la
// cara, se coloca y se graba. Sin dependencias: PNG con zlib de Node.
//   node modules/avatar-en-vivo/scripts/piezas-de-prueba.mjs     (desde la raíz del worktree)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DESTINO = path.join(process.cwd(), 'assets', 'filtros-weel', 'prueba');
const DORADO = [0xf5, 0xb7, 0x31];
const BLANCO = [0xff, 0xff, 0xff];

const TABLA_CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = TABLA_CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const trozo = (tipo, datos) => {
  const t = Buffer.from(tipo, 'ascii');
  const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, datos])));
  return Buffer.concat([largo, t, datos, crc]);
};
function png(ancho, alto, rgba) {
  const filas = Buffer.alloc((ancho * 4 + 1) * alto);
  for (let y = 0; y < alto; y++) {
    filas[y * (ancho * 4 + 1)] = 0;
    rgba.copy(filas, y * (ancho * 4 + 1) + 1, y * ancho * 4, (y + 1) * ancho * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', ihdr), trozo('IDAT', zlib.deflateSync(filas, { level: 9 })), trozo('IEND', Buffer.alloc(0)),
  ]);
}

/** Lienzo con trazos por distancia (antialias de 1 px). `capas` = [{ color, d(x, y) → distancia al trazo, grosor }]. */
function pintar(ancho, alto, capas) {
  const rgba = Buffer.alloc(ancho * alto * 4);
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (const c of capas) {
      const al = Math.max(0, Math.min(1, c.grosor / 2 + 0.5 - c.d(x + 0.5, y + 0.5))) * (c.alfa ?? 1);
      if (al <= 0) continue;
      // «sobre» con alfa recto
      const na = al + a * (1 - al);
      r = (c.color[0] * al + r * a * (1 - al)) / na;
      g = (c.color[1] * al + g * a * (1 - al)) / na;
      b = (c.color[2] * al + b * a * (1 - al)) / na;
      a = na;
    }
    const i = 4 * (y * ancho + x);
    rgba[i] = Math.round(r); rgba[i + 1] = Math.round(g); rgba[i + 2] = Math.round(b); rgba[i + 3] = Math.round(a * 255);
  }
  return png(ancho, alto, rgba);
}

const segmento = (ax, ay, bx, by) => (x, y) => {
  const vx = bx - ax, vy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(x - ax - t * vx, y - ay - t * vy);
};
const circulo = (cx, cy, r) => (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r);
const disco = (cx, cy, r) => (x, y) => Math.max(0, Math.hypot(x - cx, y - cy) - r);
const rect = (x0, y0, x1, y1) => (x, y) => {
  const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1);
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(x - x0, x1 - x, y - y0, y1 - y);
};
/** Trazo con un borde blanco fino debajo para que se lea sobre cualquier fondo. */
const conBorde = (d, grosor) => [
  { color: BLANCO, d, grosor: grosor + 6, alfa: 0.85 },
  { color: DORADO, d, grosor },
];

fs.mkdirSync(DESTINO, { recursive: true });

// 1) Efecto en la cara, 1024×1024: diana de calibración (cuadrado, cruz y círculo central). Ancla «ojos», centro 0,5.
{
  const N = 1024, c = N / 2;
  const capas = [
    ...conBorde(rect(112, 312, 912, 712), 14),
    ...conBorde(segmento(c, 352, c, 672), 8),
    ...conBorde(segmento(152, c, 872, c), 8),
    ...conBorde(circulo(c, c, 64), 10),
  ];
  fs.writeFileSync(path.join(DESTINO, 'cara-prueba.png'), pintar(N, N, capas));
}
// 2) Sticker, 512×512: anillo con punto central.
{
  const N = 512, c = N / 2;
  const capas = [...conBorde(circulo(c, c, 190), 28), { color: DORADO, d: disco(c, c, 36), grosor: 1 }];
  fs.writeFileSync(path.join(DESTINO, 'sticker-prueba.png'), pintar(N, N, capas));
}
// 3) Marco, 1080×1920: borde fino con marcas en las esquinas y el centro transparente.
{
  const W = 1080, H = 1920, m = 36, L = 140;
  const capas = [
    ...conBorde(rect(m, m, W - m, H - m), 8),
    ...[[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].flatMap(([x, y, sx, sy]) => [
      ...conBorde(segmento(x, y, x + sx * L, y), 20),
      ...conBorde(segmento(x, y, x, y + sy * L), 20),
    ]),
  ];
  fs.writeFileSync(path.join(DESTINO, 'marco-prueba.png'), pintar(W, H, capas));
}
console.log('piezas de prueba en', DESTINO);

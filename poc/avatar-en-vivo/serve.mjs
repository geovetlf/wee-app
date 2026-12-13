// Servidor estático mínimo para la prueba de concepto (sin dependencias).
//   node serve.mjs                 → http://localhost:8130 (solo este equipo)
//   node serve.mjs --lan           → escucha en 0.0.0.0 (red local)
//   node serve.mjs --lan --https --cert cert.pem --key key.pem
//   node serve.mjs --port 9000
// La cámara del navegador exige un «origen seguro»: localhost o https.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const raiz = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const puerto = Number(opt('--port', 8130));
const host = args.includes('--lan') ? '0.0.0.0' : '127.0.0.1';
const usarHttps = args.includes('--https');
const guardar = args.includes('--guardar'); // acepta POST /resultado (solo para medir)

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.json': 'application/json', '.md': 'text/plain; charset=utf-8',
};

function atender(req, res) {
  // Registro de depuración: la página manda líneas con ?log=1 (solo en este equipo).
  if (guardar && req.method === 'POST' && req.url.startsWith('/resultado')) {
    const nombre = path.basename(new URL(req.url, 'http://x').searchParams.get('nombre') || 'resultado.bin').replace(/[^\w.-]/g, '_');
    const dir = path.join(raiz, '_resultados');
    fs.mkdirSync(dir, { recursive: true });
    const destino = path.join(dir, nombre);
    req.pipe(fs.createWriteStream(destino)).on('finish', () => { console.log('[resultado]', destino); res.writeHead(201).end(); });
    return;
  }
  if (req.method === 'POST' && req.url.startsWith('/registro')) {
    let cuerpo = '';
    req.on('data', (d) => { cuerpo += d; if (cuerpo.length > 4096) req.destroy(); });
    req.on('end', () => { console.log('[página]', cuerpo); res.writeHead(204).end(); });
    return;
  }
  let ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (ruta.endsWith('/')) ruta += 'index.html';
  const archivo = path.normalize(path.join(raiz, ruta));
  if (!archivo.startsWith(raiz + path.sep) || path.basename(archivo).startsWith('.') || archivo.endsWith('.pem')) {
    res.writeHead(403).end('Prohibido');
    return;
  }
  fs.stat(archivo, (err, s) => {
    if (err || !s.isFile()) { res.writeHead(404).end('No encontrado'); return; }
    res.writeHead(200, {
      'Content-Type': TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'Permissions-Policy': 'camera=(self), microphone=(self)',
    });
    fs.createReadStream(archivo).pipe(res);
  });
}

const servidor = usarHttps
  ? https.createServer({ cert: fs.readFileSync(opt('--cert', 'cert.pem')), key: fs.readFileSync(opt('--key', 'key.pem')) }, atender)
  : http.createServer(atender);

servidor.listen(puerto, host, () => {
  const esquema = usarHttps ? 'https' : 'http';
  console.log(`Avatar en vivo (PoC) en ${esquema}://localhost:${puerto}`);
  if (host === '0.0.0.0') {
    for (const lista of Object.values(os.networkInterfaces())) {
      for (const i of lista || []) if (i.family === 'IPv4' && !i.internal) console.log(`  en la red local: ${esquema}://${i.address}:${puerto}`);
    }
  }
});

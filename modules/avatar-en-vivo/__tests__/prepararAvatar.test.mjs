// Pruebas de src/prepararAvatar.ts (construirAvatarPreparado y validarAvatarPreparado) con node:test.
// Ejecución: desde la raíz del worktree, `node --test modules/avatar-en-vivo/__tests__/prepararAvatar.test.mjs`.
// Node 24 quita los tipos de los .ts por sí solo; `--experimental-strip-types` también funciona.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(AQUI, 'fixtures');
const SRC = join(AQUI, '..', 'src');
const ARCHIVOS = ['AvatarEnVivo.types.ts', 'geometria.ts', 'teselacion.ts', 'prepararAvatar.ts'];

/**
 * prepararAvatar.ts importa con rutas sin extensión (`from './geometria'`) y el ESM de Node no las resuelve.
 * Se copian los archivos a una carpeta temporal del sistema añadiendo `.ts` a los imports relativos;
 * así Node carga el código tal cual, sin tocar el árbol del proyecto.
 */
function cargarModulo() {
  const dir = mkdtempSync(join(tmpdir(), 'avatar-preparar-'));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}\n', 'utf8');
  for (const nombre of ARCHIVOS) {
    const codigo = readFileSync(join(SRC, nombre), 'utf8').replace(
      /(from\s+')(\.\/[^']+)(')/g,
      (_, apertura, ruta, cierre) => (ruta.endsWith('.ts') ? `${apertura}${ruta}${cierre}` : `${apertura}${ruta}.ts${cierre}`),
    );
    writeFileSync(join(dir, nombre), codigo, 'utf8');
  }
  return { dir, url: pathToFileURL(join(dir, 'prepararAvatar.ts')).href };
}

const { dir, url } = cargarModulo();
after(() => rmSync(dir, { recursive: true, force: true }));
const { construirAvatarPreparado, validarAvatarPreparado } = await import(url);

const caso = JSON.parse(readFileSync(join(FIXTURES, 'avatar-preparado-caso1.json'), 'utf8'));
const { entrada, salidaEsperada } = caso;
const fecha = caso.opciones.fecha;

test('construirAvatarPreparado reproduce la salida esperada del caso1 (malla)', () => {
  const resultado = construirAvatarPreparado(entrada, { fecha });
  assert.deepStrictEqual(resultado, salidaEsperada);
});

test('validarAvatarPreparado acepta la malla del caso1 y la devuelve igual', () => {
  const limpio = validarAvatarPreparado(structuredClone(salidaEsperada));
  assert.notEqual(limpio, null);
  assert.deepStrictEqual(limpio, salidaEsperada);
});

test('validarAvatarPreparado rechaza 5 avatares rotos', () => {
  const rotos = [
    ['versión distinta de 1', (o) => { o.version = 2; }],
    ['origen con otro modelo', (o) => { o.origen.modelo = 'float32/1'; }],
    ['vértices con longitud impar respecto a uv', (o) => { o.vertices.pop(); }],
    ['índice de triángulo fuera de rango (≥ V)', (o) => { o.triCara[0] = o.vertices.length / 2; }],
    ['color de piel con componente fuera de 0–255', (o) => { o.piel = [256, 0, 0]; }],
  ];
  assert.equal(rotos.length, 5);
  for (const [nombre, romper] of rotos) {
    const o = structuredClone(salidaEsperada);
    romper(o);
    assert.equal(validarAvatarPreparado(o), null, `debería rechazar: ${nombre}`);
  }
  assert.equal(validarAvatarPreparado(null), null);
  assert.equal(validarAvatarPreparado('no es un objeto'), null);
});

test('modo simple (sin cara): construir y validar', () => {
  const simple = construirAvatarPreparado(
    { tipo: 'sin-cara', ancho: 720, alto: 1280, transparente: false },
    { fecha },
  );
  assert.deepStrictEqual(simple, {
    version: 1,
    tipo: 'simple',
    ancho: 720,
    alto: 1280,
    origen: { detector: 'mediapipe-face-landmarker', modelo: 'float16/1', fecha },
    bocaY: 0.7,
    recorteOvalo: true,
  });
  assert.deepStrictEqual(validarAvatarPreparado(simple), simple);

  const transparente = construirAvatarPreparado(
    { tipo: 'sin-cara', ancho: 720, alto: 1280, transparente: true },
    { fecha, bocaY: 0.55 },
  );
  assert.equal(transparente.recorteOvalo, false);
  assert.equal(transparente.bocaY, 0.55);

  assert.equal(validarAvatarPreparado({ ...simple, bocaY: 1.5 }), null);
});

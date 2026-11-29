// Pruebas de src/prepararAvatar.ts (construirAvatarPreparado y validarAvatarPreparado, formato v2) con node:test.
// Ejecución: desde la raíz del worktree, `node --test modules/avatar-en-vivo/__tests__/prepararAvatar.test.mjs`.
// Node 24 quita los tipos de los .ts por sí solo; `--experimental-strip-types` también funciona.
// Los fixtures v2 los genera generar-fixtures-v2.mjs (desde la PoC, datos sintéticos).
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

test('construirAvatarPreparado reproduce la salida esperada del caso1 (malla v2)', () => {
  const resultado = construirAvatarPreparado(entrada, { fecha });
  assert.equal(resultado.version, 2);
  assert.deepStrictEqual(resultado, salidaEsperada);
});

test('validarAvatarPreparado acepta la malla v2 del caso1 y la devuelve igual', () => {
  const limpio = validarAvatarPreparado(structuredClone(salidaEsperada));
  assert.notEqual(limpio, null);
  assert.deepStrictEqual(limpio, salidaEsperada);
});

test('sin profundidad en la detección, los 468 puntos de cara tienen z 0 (no falla)', () => {
  const sinProfundidad = { ...entrada };
  delete sinProfundidad.profundidad;
  const resultado = construirAvatarPreparado(sinProfundidad, { fecha });
  assert.equal(resultado.z.length, salidaEsperada.z.length);
  // La cara queda a 0; los anillos conservan su profundidad propia (PROF_ANILLO × radio), como en la PoC.
  assert.ok(resultado.z.slice(0, 468).every((z) => z === 0));
  assert.equal(resultado.z[468], Math.fround(0.12 * resultado.radio));
  assert.notEqual(validarAvatarPreparado(resultado), null);
});

test('validarAvatarPreparado rechaza avatares rotos (v1 y campos nuevos de v2)', () => {
  const rotos = [
    ['versión 1 (formato anterior)', (o) => { o.version = 1; }],
    ['origen con otro modelo', (o) => { o.origen.modelo = 'float32/1'; }],
    ['vértices con longitud impar respecto a uv', (o) => { o.vertices.pop(); }],
    ['índice de triángulo fuera de rango (≥ V)', (o) => { o.triCara[0] = o.vertices.length / 2; }],
    ['color de piel con componente fuera de 0–255', (o) => { o.piel = [256, 0, 0]; }],
    ['sin z (campo de v2)', (o) => { delete o.z; }],
    ['z con longitud distinta de V', (o) => { o.z.pop(); }],
    ['radio igual a 0', (o) => { o.radio = 0; }],
    ['nTriCara que no es múltiplo de 3', (o) => { o.nTriCara = 4; }],
    ['nTriCara mayor que triCara', (o) => { o.nTriCara = o.triCara.length + 3; }],
    ['triBoca con índice local ≥ 20', (o) => { o.triBoca = [20, 0, 1]; }],
    ['uvParpadoDer de 33 números', (o) => { o.uvParpadoDer.pop(); }],
    ['uvDientesSup de 43 números', (o) => { o.uvDientesSup.pop(); }],
  ];
  for (const [nombre, romper] of rotos) {
    const o = structuredClone(salidaEsperada);
    romper(o);
    assert.equal(validarAvatarPreparado(o), null, `debería rechazar: ${nombre}`);
  }
  assert.equal(validarAvatarPreparado(null), null);
  assert.equal(validarAvatarPreparado('no es un objeto'), null);
});

test('modo simple (sin cara): construir y validar (v2)', () => {
  const simple = construirAvatarPreparado(
    { tipo: 'sin-cara', ancho: 720, alto: 1280, transparente: false },
    { fecha },
  );
  assert.deepStrictEqual(simple, {
    version: 2,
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
  assert.equal(validarAvatarPreparado({ ...simple, version: 1 }), null);
});

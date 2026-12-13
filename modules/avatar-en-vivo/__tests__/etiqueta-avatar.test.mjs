// Etiqueta «Con avatar» (decisión del dueño, 2026-11-29): apagada por defecto, se enciende por país desde
// publicSettings/etiquetaAvatar.paises. Y la marca pública no existe sin esa lista.
// node --test modules/avatar-en-vivo/__tests__/etiqueta-avatar.test.mjs   (desde la raíz del worktree)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const leer = (r) => readFileSync(join(RAIZ, r), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'avatar-etiqueta-'));
after(() => rmSync(dir, { recursive: true, force: true }));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}\n', 'utf8');
const { stripTypeScriptTypes } = await import('node:module');
writeFileSync(join(dir, 'etiqueta.mjs'), stripTypeScriptTypes(leer('utils/etiquetaAvatar.ts')), 'utf8');
const { mostrarEtiquetaAvatar, paisesValidos, paisEfectivo } = await import(pathToFileURL(join(dir, 'etiqueta.mjs')).href);

test('por defecto (sin documento / lista vacía) NO se muestra', () => {
  assert.equal(mostrarEtiquetaAvatar({ conAvatar: true, paisEspectador: 'PE', paises: [] }), false);
  assert.equal(mostrarEtiquetaAvatar({ conAvatar: true, paisEspectador: 'PE', paises: null }), false);
  assert.equal(mostrarEtiquetaAvatar({ conAvatar: true, paisEspectador: 'PE', paises: paisesValidos(null) }), false);
});
test('con el país del espectador en la lista, SÍ se muestra', () => {
  assert.equal(mostrarEtiquetaAvatar({ conAvatar: true, paisEspectador: 'pe', paises: ['PE', 'FR'] }), true);
});
test('país fuera de la lista o desconocido: no', () => {
  assert.equal(mostrarEtiquetaAvatar({ conAvatar: true, paisEspectador: 'ES', paises: ['PE'] }), false);
  assert.equal(mostrarEtiquetaAvatar({ conAvatar: true, paisEspectador: null, paises: ['PE'] }), false);
});
test('un post sin conAvatar nunca lleva etiqueta', () => {
  assert.equal(mostrarEtiquetaAvatar({ conAvatar: undefined, paisEspectador: 'PE', paises: ['PE'] }), false);
  assert.equal(mostrarEtiquetaAvatar({ conAvatar: false, paisEspectador: 'PE', paises: ['PE'] }), false);
});
test('paisesValidos descarta formas raras', () => {
  assert.deepEqual(paisesValidos({ paises: ['pe', 'FRA', 1, ' fr '] }), ['PE', 'FR']);
  assert.deepEqual(paisesValidos({}), []);
});
test('país efectivo: el del perfil manda; si no, la región del dispositivo', () => {
  assert.equal(paisEfectivo('pe', 'en-US'), 'PE');
  assert.equal(paisEfectivo(null, 'es-MX'), 'MX');
});
test('PostCard solo pinta la etiqueta a través de mostrarEtiquetaAvatar', () => {
  const pc = leer('components/PostCard.tsx');
  const usos = pc.split("t('avatarLive.withAvatar')").length - 1;
  assert.equal(usos, 1);
  const i = pc.indexOf("t('avatarLive.withAvatar')");
  assert.ok(pc.slice(Math.max(0, i - 600), i).includes('mostrarEtiquetaAvatar('));
});

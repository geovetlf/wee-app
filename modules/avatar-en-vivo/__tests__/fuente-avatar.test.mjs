// Decisión del dueño (2026-11-29): el avatar en vivo SOLO es la foto del propio Perfil Weë de quien graba.
// Ejecución: `node --test modules/avatar-en-vivo/__tests__/fuente-avatar.test.mjs` desde la raíz del worktree.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const leer = (r) => readFileSync(join(RAIZ, r), 'utf8');

const dir = mkdtempSync(join(tmpdir(), 'avatar-fuente-'));
after(() => rmSync(dir, { recursive: true, force: true }));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}\n', 'utf8');
/* El .ts no tiene imports: se quitan los tipos con strip-types de Node (el archivo solo usa anotaciones simples). */
const { stripTypeScriptTypes } = await import('node:module');
writeFileSync(join(dir, 'fuente.mjs'), stripTypeScriptTypes(leer('utils/avatarEnVivoFuente.ts')), 'utf8');
const { fuenteDelAvatar } = await import(pathToFileURL(join(dir, 'fuente.mjs')).href);

const base = { esWeel: true, perfilActivo: true, disponible: true };

test('Perfil Real: cámara normal aunque tenga foto', () => {
  const r = fuenteDelAvatar({ ...base, perfilActivo: false, perfil: { aiAvatarPortraitUrl: 'https://x/a.png', photoURL: 'https://x/b.png' } });
  assert.deepEqual(r, { tipo: 'camara-normal' });
});
test('Perfil Weë sin foto: sin-foto', () => {
  assert.deepEqual(fuenteDelAvatar({ ...base, perfil: {} }), { tipo: 'sin-foto' });
  assert.deepEqual(fuenteDelAvatar({ ...base, perfil: null }), { tipo: 'sin-foto' });
  assert.deepEqual(fuenteDelAvatar({ ...base, perfil: { aiAvatarPortraitUrl: '  ', photoURL: '' } }), { tipo: 'sin-foto' });
});
test('Perfil Weë con retrato: usa esa imagen', () => {
  const r = fuenteDelAvatar({ ...base, perfil: { aiAvatarPortraitUrl: 'https://x/a.png', photoURL: 'https://x/b.png' } });
  assert.deepEqual(r, { tipo: 'avatar', imagen: 'https://x/a.png' });
});
test('Perfil Weë sin retrato: usa la photoURL de ese perfil', () => {
  assert.deepEqual(fuenteDelAvatar({ ...base, perfil: { photoURL: 'https://x/b.png' } }), { tipo: 'avatar', imagen: 'https://x/b.png' });
});
test('Fuera de un Weël: cámara normal', () => {
  assert.deepEqual(fuenteDelAvatar({ ...base, esWeel: false, perfil: { aiAvatarPortraitUrl: 'https://x/a.png' } }), { tipo: 'camara-normal' });
});
test('Módulo no disponible: cámara normal', () => {
  assert.deepEqual(fuenteDelAvatar({ ...base, disponible: false, perfil: { aiAvatarPortraitUrl: 'https://x/a.png' } }), { tipo: 'camara-normal' });
});

test('La galería no entra en el camino del avatar: solo en la pantalla de prueba', () => {
  const prueba = leer('screens/PruebaAvatarEnVivoScreen.tsx');
  assert.match(prueba, /launchImageLibraryAsync/, 'la pantalla de prueba es el único sitio con galería');
  const grabador = leer('components/crear/GrabadorConAvatar.tsx');
  assert.doesNotMatch(grabador, /launchImageLibraryAsync|expo-image-picker/, 'GrabadorConAvatar no ofrece galería');
  /* CreateScreen sí usa la galería para adjuntar medios, pero nunca para elegir el avatar. */
  const crear = leer('screens/CreateScreen.tsx');
  assert.match(crear, /fuenteDelAvatar\(/, 'la fuente del avatar sale de fuenteDelAvatar');
  assert.doesNotMatch(crear, /imagenAvatarWee\s*=[^;]*launchImageLibraryAsync/s);
  const fuente = leer('utils/avatarEnVivoFuente.ts');
  assert.doesNotMatch(fuente, /launchImageLibraryAsync|expo-image-picker/);
  /* La imagen del avatar solo se asigna desde fuenteAvatar, nunca desde un selector. */
  const asignaciones = [...crear.matchAll(/imagenAvatarWee *=([^;]*);/g)].map((m) => m[1]);
  assert.equal(asignaciones.length, 1);
  assert.match(asignaciones[0], /fuenteAvatar/);

});

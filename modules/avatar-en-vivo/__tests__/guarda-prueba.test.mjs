// La puerta de prueba del avatar (EXPO_PUBLIC_PRUEBA_AVATAR=1) no puede colarse en una build publicada.
// node --test modules/avatar-en-vivo/__tests__/guarda-prueba.test.mjs   (desde la raíz del worktree)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const RAIZ = path.resolve(import.meta.dirname, '../../..');
const evaluar = (env) => {
  const limpio = { ...process.env };
  for (const k of ['EXPO_PUBLIC_PRUEBA_AVATAR', 'EAS_BUILD_PROFILE', 'VERCEL', 'WEE_BUILD_PUBLICADA']) delete limpio[k];
  return execFileSync(process.execPath, ['-e', "require('./app.config.js')({ config: { android: {}, ios: {} } }); console.log('ok')"],
    { cwd: RAIZ, env: { ...limpio, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
};

test('APK de prueba (puerta encendida, sin build publicada): pasa', () => {
  assert.match(evaluar({ EXPO_PUBLIC_PRUEBA_AVATAR: '1' }), /ok/);
});
test('build publicada sin la puerta: pasa', () => {
  assert.match(evaluar({ EAS_BUILD_PROFILE: 'production' }), /ok/);
});
for (const env of [{ EAS_BUILD_PROFILE: 'production' }, { EAS_BUILD_PROFILE: 'preview' }, { VERCEL: '1' }, { WEE_BUILD_PUBLICADA: '1' }]) {
  test(`puerta encendida en build publicada (${Object.keys(env)[0]}): FALLA`, () => {
    assert.throws(() => evaluar({ EXPO_PUBLIC_PRUEBA_AVATAR: '1', ...env }));
  });
}

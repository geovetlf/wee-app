// Filtros gratis de la cámara del Weël: el catálogo JS y el nativo dicen lo mismo, todo tiene su texto en todos los
// idiomas y las piezas de prueba no llegan a la app publicada.
// Ejecución: `node --test modules/avatar-en-vivo/__tests__/filtros-weel.test.mjs` desde la raíz del worktree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const leer = (r) => readFileSync(join(RAIZ, r), 'utf8');
const KT = 'modules/avatar-en-vivo/android/src/main/java/expo/modules/avatarenvivo/';

const idsKotlin = [...leer(KT + 'FiltrosDeColor.kt').matchAll(/^\s+"([a-z]+)" to AjusteDeColor\(/gm)].map((m) => m[1]);
const filtrosTs = [...leer('constants/filtrosWeel.ts').matchAll(/\{ id: '([a-z]+)', clave: '([a-zA-Z.]+)'/g)].map((m) => ({ id: m[1], clave: m[2] }));

test('los ids de color son los mismos y en el mismo orden en JS y en Kotlin', () => {
  assert.deepEqual(['original', ...idsKotlin], filtrosTs.map((f) => f.id));
  assert.equal(filtrosTs.length, 11);
});

const idiomas = readdirSync(join(RAIZ, 'i18n/textos')).filter((d) => existsSync(join(RAIZ, 'i18n/textos', d, 'index.ts')));
const clavesDe = (l) => new Set([...leer(`i18n/textos/${l}/weelCamera.ts`).matchAll(/^ {2}([a-zA-Z0-9]+): '/gm)].map((m) => m[1]));

test('weelCamera existe y está registrado en todos los idiomas, con las mismas claves que el español', () => {
  const es = clavesDe('es');
  assert.ok(idiomas.length >= 16, `idiomas: ${idiomas.length}`);
  for (const l of idiomas) {
    assert.match(leer(`i18n/textos/${l}/index.ts`), /import \{ weelCamera \} from '\.\/weelCamera';[\s\S]*\n\s+weelCamera,\n/, l);
    assert.deepEqual([...clavesDe(l)].sort(), [...es].sort(), l);
  }
});

test('cada filtro, pieza y texto que usa la cámara tiene su clave', () => {
  const es = clavesDe('es');
  const usadas = new Set([
    ...filtrosTs.map((f) => f.clave),
    ...[...leer('constants/piezasWeel.ts').matchAll(/clave: '(weelCamera\.[a-zA-Z]+)'/g)].map((m) => m[1]),
    ...[...leer('components/crear/GrabadorConAvatar.tsx').matchAll(/'(weelCamera\.[a-zA-Z]+)'/g)].map((m) => m[1]),
  ]);
  assert.ok(usadas.size > 15);
  for (const c of usadas) assert.ok(es.has(c.replace('weelCamera.', '')), c);
});

test('«Weë» no se traduce en el nombre del filtro dorado', () => {
  for (const l of idiomas) assert.match(leer(`i18n/textos/${l}/weelCamera.ts`), /filterGolden: '[^']*Weë[^']*'/, l);
});

test('las piezas de prueba solo existen con la puerta de prueba; las del dueño empiezan vacías', () => {
  const p = leer('constants/piezasWeel.ts');
  assert.match(p, /PRUEBA_AVATAR \? PIEZAS_DE_PRUEBA : \[\]/);
  assert.match(p, /PIEZAS_DISENADAS: readonly PiezaDelCatalogo\[\] = \[\];/);
  for (const f of ['cara-prueba.png', 'sticker-prueba.png', 'marco-prueba.png']) assert.ok(existsSync(join(RAIZ, 'assets/filtros-weel/prueba', f)), f);
});

test('los shaders nuevos de Shaders.kt son copia exacta de shaders/', () => {
  const kt = leer(KT + 'Shaders.kt');
  const saca = (n) => kt.match(new RegExp(`const val ${n} = """([\\s\\S]*?)"""`))[1];
  const sinComentarios = (s) => s.split('\n').filter((l) => !l.startsWith('//')).join('\n');
  assert.equal(sinComentarios(leer('modules/avatar-en-vivo/shaders/post.frag')), saca('FRAG_POST'));
  assert.equal(sinComentarios(leer('modules/avatar-en-vivo/shaders/camara_oes_piel.frag')), saca('FRAG_OES_PIEL'));
});

test('B-7: el cargador sigue redirecciones a mano y solo dentro de Weë', () => {
  const c = leer(KT + 'CargadorDeImagen.kt');
  assert.match(c, /instanceFollowRedirects = false/);
  assert.doesNotMatch(c, /instanceFollowRedirects = true/);
  assert.match(c, /HostsDeWee\.permitida\(inicial\)/);
  assert.match(c, /HostsDeWee\.siguiente\(/);
});

test('B-6: la vista escucha el estado térmico y la política vive en PoliticaTermica', () => {
  const v = leer(KT + 'AvatarEnVivoView.kt');
  assert.match(v, /addThermalStatusListener/);
  assert.match(v, /removeThermalStatusListener/);
  assert.match(v, /PoliticaTermica\.de\(/);
  assert.match(v, /deteccionSuspendida\) img\.close\(\)/);
});

test('cada uso de FRAG_MALLA fija u_tinte (si no, GLSL lo deja en 0 y la máscara del retoque y las piezas salen negras)', () => {
  const m = leer(KT + 'MotorGL.kt');
  const usos = [...m.matchAll(/glUseProgram\(mal\.id\)([\s\S]{0,400})/g)];
  assert.ok(usos.length >= 4, `usos de mal: ${usos.length}`);
  for (const u of usos) assert.match(u[1].split(/\n\s*(?:for|if \(plan == PLAN_MALLA\) \{)/)[0], /glUniform3f\(mal\.tinte,/, u[1].slice(0, 120));
});

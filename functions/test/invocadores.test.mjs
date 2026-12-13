/*
 * LA CERCA DEL INVOCADOR — riesgo H0 #24 (dueño, 2026-12-13).
 *
 * Para que una callable NUEVA quede abierta a la app, la cuenta de despliegue recibe un rol propio con solo
 * run.services.get/setIamPolicy (`weeDespliegueInvocador`, ops/iam/wif.mjs). Con él, un despliegue también
 * podría dejar pública una función que tiene que estar cerrada (spendCredits, H0 #24). Esta suite fija la
 * cerca: la lista de privadas (`ops/despliegue/invocadores.json`), el juicio de cada política tras desplegar
 * (`juzgarInvocador`), la corrección que solo QUITA el público (`politicaSinPublico`), el cliente REST que lo
 * hace (`nube.mjs`) y que el humo del workflow lo ejecuta. Sin red.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let failures = 0;
const check = (name, cond, detail = '') => {
  if (cond) console.log(`✔ ${name}`);
  else { failures++; console.log(`✘ ${name}${detail ? ` — ${detail}` : ''}`); }
};
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const importar = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);

const plan = await importar('ops/despliegue/plan.mjs');
const { crearNube } = await importar('ops/despliegue/nube.mjs');
const wif = await importar('ops/iam/wif.mjs');
const declaracion = JSON.parse(leer('ops/despliegue/invocadores.json'));
const privadas = plan.privadasDe(declaracion);

/* ── 1. La lista ─────────────────────────────────────────────────────────── */
check('1) spendCredits (H0 #24) y las demás callables de Credits solo de administración están declaradas PRIVADAS',
  ['spendCredits', 'grantCredits', 'refundCredits', 'creditsAdmin'].every((f) => privadas.has(f)), [...privadas].join(', '));
check('2) cada privada dice por qué, y ninguna se repite',
  declaracion.privadas.every((p) => p.funcion && String(p.porque || '').length > 20) && privadas.size === declaracion.privadas.length);
const indice = leer('functions/src/index.ts');
const exportadas = new Set([
  ...[...indice.matchAll(/export const (\w+)/g)].map((m) => m[1]),
  ...[...indice.matchAll(/\b\w+ as (\w+)/g)].map((m) => m[1]),
  ...[...indice.matchAll(/export \{([^}]*)\}/g)].flatMap((m) => m[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop())),
]);
check('3) toda privada es una función que existe (una errata dejaría la de verdad sin cerca)',
  [...privadas].every((f) => exportadas.has(f)), [...privadas].filter((f) => !exportadas.has(f)).join(', '));
const credits = leer('functions/src/credits/index.ts');
const soloAdmin = [...credits.matchAll(/export const (\w+) = onCall\(OPTS, async \(request\) =>\s*run\(async \(\) => \{\s*assertAdmin\(/g)].map((m) => m[1]);
check('4) toda callable de Credits que empieza por assertAdmin está en la lista (si se añade otra, se cierra también)',
  soloAdmin.length >= 4 && soloAdmin.every((f) => privadas.has(f)), soloAdmin.join(', '));

/* ── 2. El juicio ────────────────────────────────────────────────────────── */
const publica = { etag: 'e1', bindings: [{ role: 'roles/run.invoker', members: ['allUsers'] }] };
const cerrada = { etag: 'e2', bindings: [{ role: 'roles/run.invoker', members: ['serviceAccount:x@get-wee.iam.gserviceaccount.com'] }] };
const vacia = { etag: 'e3' };
const j = (funcion, tipo, politica) => plan.juzgarInvocador({ funcion, tipo, privadas, politica });
check('5) una PRIVADA con allUsers (lo que reabriría H0 #24) falla y se le quita el público',
  !j('spendCredits', 'callable', publica).ok && j('spendCredits', 'callable', publica).quitar === true);
check('6) también con allAuthenticatedUsers (cualquier cuenta de Google es «pública»)',
  j('grantCredits', 'callable', { bindings: [{ role: 'roles/run.invoker', members: ['allAuthenticatedUsers'] }] }).quitar === true);
check('7) una privada cerrada, o sin política, es conforme',
  j('spendCredits', 'callable', cerrada).ok && j('spendCredits', 'callable', vacia).ok);
check('8) programadas y de eventos son privadas aunque no estén en la lista (las llama Google con su cuenta)',
  j('agregarVistas', 'programada', publica).quitar && j('alCrearComentario', 'evento', publica).quitar
  && j('agregarVistas', 'programada', cerrada).ok && j('alCrearComentario', 'evento', vacia).ok);
check('9) una callable pública que NO es privada es conforme (crearAlterEgo, tras el rol propio)',
  j('crearAlterEgo', 'callable', publica).ok);
check('10) una callable que debería ser pública y quedó SIN invocador falla, pero NO se abre sola',
  !j('crearAlterEgo', 'callable', cerrada).ok && j('crearAlterEgo', 'callable', cerrada).quitar === false
  && /403/.test(j('crearAlterEgo', 'callable', vacia).motivo));
check('11) sin política leída (falta el permiso, error de red) no se da por buena; tipo desconocido tampoco',
  !j('crearAlterEgo', 'callable', null).ok && !j('crearAlterEgo', 'desconocido', publica).ok);

/* ── 3. La corrección solo QUITA ─────────────────────────────────────────── */
const mixta = { etag: 'e9', version: 1, bindings: [
  { role: 'roles/run.invoker', members: ['allUsers', 'serviceAccount:a@get-wee.iam.gserviceaccount.com', 'allAuthenticatedUsers'] },
  { role: 'roles/run.viewer', members: ['user:alguien@x.com'] },
] };
const corregida = plan.politicaSinPublico(mixta);
check('12) quita allUsers y allAuthenticatedUsers del invocador y deja todo lo demás (otras cuentas, otros roles, el etag)',
  !plan.esPublica(corregida) && corregida.etag === 'e9'
  && JSON.stringify(corregida.bindings) === JSON.stringify([
    { role: 'roles/run.invoker', members: ['serviceAccount:a@get-wee.iam.gserviceaccount.com'] },
    { role: 'roles/run.viewer', members: ['user:alguien@x.com'] }]));
check('13) un vínculo que se queda vacío desaparece (Cloud Run no acepta miembros vacíos) y no muta la original',
  JSON.stringify(plan.politicaSinPublico(publica).bindings) === '[]' && plan.esPublica(publica));
check('14) la corrección nunca AÑADE nadie: sus miembros son un subconjunto de los de antes',
  plan.politicaSinPublico(mixta).bindings.flatMap((b) => b.members).every((m) => mixta.bindings.flatMap((b) => b.members).includes(m)));

/* ── 4. El cliente REST ──────────────────────────────────────────────────── */
const peticiones = [];
const red = async (url, opts) => { peticiones.push({ url, opts }); return { ok: true, status: 200, text: async () => JSON.stringify(publica) }; };
const nube = crearNube({ proyecto: 'get-wee', region: 'us-central1', token: 'TOKEN', fetch: red });
await nube.politica('spendcredits');
await nube.ponerPolitica('spendcredits', plan.politicaSinPublico(publica));
check('15) lee con :getIamPolicy y escribe con POST :setIamPolicy {policy}, en el servicio de Cloud Run de ESA función',
  peticiones[0].url === 'https://run.googleapis.com/v2/projects/get-wee/locations/us-central1/services/spendcredits:getIamPolicy'
  && !peticiones[0].opts.method
  && peticiones[1].url === 'https://run.googleapis.com/v2/projects/get-wee/locations/us-central1/services/spendcredits:setIamPolicy'
  && peticiones[1].opts.method === 'POST' && JSON.parse(peticiones[1].opts.body).policy.etag === 'e1');

/* ── 5. El humo la ejecuta ───────────────────────────────────────────────── */
const cli = leer('ops/despliegue/cli.mjs');
const humo = cli.slice(cli.indexOf('const humo = async'), cli.indexOf('const observar = async'));
check('16) el humo del workflow (con credenciales) juzga el invocador de CADA función desplegada contra invocadores.json',
  /ops\/despliegue\/invocadores\.json/.test(humo) && /juzgarInvocador\(/.test(humo) && /n\.politica\(/.test(humo) && /if \(!sinCredenciales\)/.test(humo));
check('17) solo escribe para QUITAR el público (politicaSinPublico), vuelve a leer para confirmarlo, y el despliegue falla igual',
  (humo.match(/ponerPolitica\(/g) || []).length === 1 && /if \(juicio\.quitar\)[\s\S]*ponerPolitica\(servicioDe\(f\), politicaSinPublico\(politica\)\)/.test(humo)
  && /if \(!juicio\.ok\) fallos\.push/.test(humo));
check('18) y si no puede quitarlo, dice la orden exacta para hacerlo a mano',
  /gcloud run services remove-iam-policy-binding/.test(humo));
const yml = leer('.github/workflows/despliegue.yml');
check('19) el paso de humo del workflow lleva el token de la identidad de despliegue',
  /- name: Humo sin gasto[\s\S]{0,200}GCP_TOKEN: \$\{\{ steps\.auth\.outputs\.access_token \}\}[\s\S]{0,120}cli\.mjs humo/.test(yml));

/* ── 6. El rol que lo permite es el mínimo ───────────────────────────────── */
check('20) el permiso viene del rol propio (solo get/setIamPolicy de Cloud Run), nunca de run.admin ni cloudfunctions.admin',
  wif.ROLES.some(([r]) => r === wif.ROL_PROPIO.nombre)
  && !wif.ROLES.some(([r]) => /run\.admin|cloudfunctions\.admin|securityAdmin|projectIamAdmin/.test(r))
  && JSON.stringify(wif.ROL_PROPIO.permisos) === JSON.stringify(['run.services.getIamPolicy', 'run.services.setIamPolicy']));

/* ── 7. Las públicas lo dicen en el código ───────────────────────────────── */
check('22) crearAlterEgo y las callables de comunidades declaran invoker: \'public\' (firebase-tools no lo pone al ACTUALIZAR)',
  /const OPTS = \{[^}]*invoker: 'public'/.test(leer('functions/src/identity/alterEgos.ts'))
  && /const OPTS = \{[^}]*invoker: 'public'/.test(leer('functions/src/social/comunidades.ts')));
const conInvokerPublico = ['functions/src/identity/alterEgos.ts', 'functions/src/social/comunidades.ts', 'functions/src/credits/index.ts']
  .filter((f) => /invoker: 'public'/.test(leer(f)));
check('23) y ninguna privada lo declara: el archivo de Credits no lleva invoker público',
  !conInvokerPublico.includes('functions/src/credits/index.ts'));

const pkg = JSON.parse(leer('functions/package.json'));
check('21) esta suite está en la cadena de `npm test`', /invocadores\.test\.mjs/.test(pkg.scripts.test));

console.log(failures ? `\n✘ ${failures} fallo(s)` : '\n✔ todo bien');
process.exit(failures ? 1 : 0);

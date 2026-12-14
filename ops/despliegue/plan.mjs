/*
 * EL PLAN DE UN DESPLIEGUE — lógica pura del workflow de producción (FASE 6).
 *
 * Todo lo que decide el workflow `.github/workflows/despliegue.yml` vive aquí
 * sin red ni credenciales, para poder probarlo entero
 * (functions/test/despliegue-workflow.test.mjs). Los scripts de al lado solo
 * traen los datos (git, GitHub, Cloud Run) y llaman a estas funciones.
 */

/** Lo que el workflow sabe desplegar. Cualquier otra cosa es un error, no se adivina. */
export const OBJETIVOS_FIJOS = new Set(['firestore:rules', 'firestore:indexes', 'storage', 'hosting:get-wee', 'hosting:wee-app']);
const NOMBRE_DE_FUNCION = /^[A-Za-z][A-Za-z0-9]{0,62}$/;
/**
 * Nunca las 34 de golpe (orden del dueño, FASE 9): un despliegue lleva como mucho un grupo pequeño. Si algo falla,
 * se sabe qué fue y la marcha atrás es corta. Los grupos, en ops/despliegue/grupos.json.
 */
export const MAX_FUNCIONES_POR_DESPLIEGUE = 6;

/** `functions:a,functions:b,firestore:rules` → qué se despliega, o por qué no. */
export const leerObjetivo = (texto) => {
  const piezas = String(texto || '').split(',').map((s) => s.trim()).filter(Boolean);
  const funciones = [];
  const otros = [];
  const errores = [];
  if (!piezas.length) errores.push('falta qué desplegar');
  for (const p of piezas) {
    if (p === 'functions') { errores.push('«functions» a secas desplegaría TODAS: nombra cada función (functions:nombre)'); continue; }
    const f = p.match(/^functions:(.+)$/);
    if (f) {
      if (!NOMBRE_DE_FUNCION.test(f[1])) errores.push(`nombre de función inválido: ${f[1]}`);
      else if (!funciones.includes(f[1])) funciones.push(f[1]);
      continue;
    }
    if (OBJETIVOS_FIJOS.has(p)) { if (!otros.includes(p)) otros.push(p); continue; }
    errores.push(`objetivo desconocido: ${p}`);
  }
  if (funciones.length > MAX_FUNCIONES_POR_DESPLIEGUE) {
    errores.push(`${funciones.length} funciones en un despliegue: el máximo es ${MAX_FUNCIONES_POR_DESPLIEGUE} (por grupos pequeños, ops/despliegue/grupos.json)`);
  }
  return { funciones, otros, errores, solo: [...funciones.map((f) => `functions:${f}`), ...otros].join(',') };
};

/**
 * ¿Hace falta `--force`? (paquete B3, dueño 2026-12-14). firebase-tools, sin preguntar, se niega a desplegar una
 * función de eventos que pasa a reintentar («Pass the --force option to deploy functions with a failure policy»).
 * Se fuerza SOLO si el objetivo es únicamente de funciones (ni reglas, ni índices, ni Storage, ni Hosting) y alguna
 * está declarada en `ops/despliegue/grupos.json` → `reintentan` (la lista que functions/test/despliegue-workflow.test.mjs
 * compara con el `retry` real del compilado). Con `--only functions:a,b` firebase-tools solo calcula borrados entre
 * las funciones nombradas (planner: haveBackend filtrado por los mismos filtros), así que `--force` no borra ninguna ajena.
 */
export const debeForzar = (objetivo, reintentan = []) => !!objetivo && !(objetivo.errores || []).length
  && (objetivo.otros || []).length === 0 && (objetivo.funciones || []).some((f) => reintentan.includes(f));

/** Los tres niveles de la CI (los `name` de sus cuatro jobs en ci.yml: el nivel 2 son dos, suites y emuladores). */
export const NIVELES_DE_CI = ['Nivel 1 · TypeScript y build', 'Nivel 2 · suites', 'Nivel 2 · emuladores demo-*', 'Nivel 3 · seguridad y políticas'];

/**
 * ¿Se puede desplegar este commit? Tiene que ser un SHA completo, estar en main
 * y tener la CI en verde (los tres niveles, en ESE commit).
 */
export const motivosContraElCommit = ({ sha, enMain, checkRuns }) => {
  const motivos = [];
  if (!/^[0-9a-f]{40}$/.test(String(sha || ''))) motivos.push('el commit tiene que ser un SHA completo (40 caracteres hexadecimales)');
  if (enMain !== true) motivos.push('el commit no está en main: producción solo se despliega desde main');
  const porNombre = new Map((checkRuns || []).map((c) => [c.name, c]));
  for (const nivel of NIVELES_DE_CI) {
    const c = porNombre.get(nivel);
    if (!c) motivos.push(`la CI no tiene «${nivel}» para este commit`);
    else if (c.status !== 'completed' || c.conclusion !== 'success') motivos.push(`«${nivel}»: ${c.status}${c.conclusion ? ` / ${c.conclusion}` : ''}`);
  }
  return motivos;
};

/** El servicio de Cloud Run de una función gen2 es su nombre en minúsculas. */
export const servicioDe = (funcion) => String(funcion).toLowerCase();

/** Tipo de disparador de una función, a partir de su `__endpoint` compilado. */
export const tipoDeFuncion = (endpoint) => {
  if (!endpoint) return 'desconocido';
  if (endpoint.callableTrigger) return 'callable';
  if (endpoint.httpsTrigger) return 'http';
  if (endpoint.scheduleTrigger) return 'programada';
  if (endpoint.eventTrigger) return 'evento';
  return 'desconocido';
};

/**
 * HUMO SIN GASTO. A una callable o una HTTP se le hace UNA petición sin sesión y
 * con cuerpo vacío: ninguna llama a una IA sin una persona identificada, así que
 * no se gasta nada. Lo que se mide es que la revisión nueva SIRVE: cualquier
 * respuesta 2xx–4xx vale (401/403 son «viva y cerrada»); un 5xx, o no responder,
 * es fallo. Las programadas y las de eventos no se llaman: basta con que su
 * revisión esté lista.
 */
export const juzgarHumo = ({ tipo, lista, status }) => {
  if (lista !== true) return { ok: false, motivo: 'la revisión nueva no está lista' };
  if (tipo === 'programada' || tipo === 'evento') return { ok: true, motivo: 'revisión lista (no se llama)' };
  if (typeof status !== 'number') return { ok: false, motivo: 'no respondió' };
  if (status >= 500) return { ok: false, motivo: `respondió ${status}` };
  return { ok: true, motivo: `respondió ${status}` };
};

/**
 * LA MARCHA ATRÁS no es un despliegue: es devolver el tráfico a la revisión que
 * servía antes. Solo se tocan los servicios cuya revisión cambió.
 *
 * Nunca se vuelve a una revisión PROHIBIDA: la que no lleva un arreglo de
 * seguridad que exige el mapa. El caso es spendCredits: `firebase deploy` le
 * devuelve el invocador público, y su revisión de antes no tiene `assertAdmin`;
 * devolverle el tráfico reabriría H0 #24. Esa marcha atrás se queda BLOQUEADA y
 * el tráfico, en la revisión nueva, que está cerrada en el código.
 */
export const planDeMarchaAtras = (antes, despues, prohibidas = new Set()) => Object.entries(antes || {})
  .filter(([servicio, revision]) => revision && despues && despues[servicio] && despues[servicio] !== revision)
  .map(([servicio, revision]) => (prohibidas.has(revision)
    ? { servicio, revision, bloqueada: true, motivo: 'esa revisión no lleva un arreglo de seguridad que exige ops/produccion.json: el tráfico se queda en la nueva' }
    : { servicio, revision }));

/** Las revisiones del mapa a las que no se vuelve: las de funciones con arreglos `requiere` pendientes. */
export const revisionesSinArreglo = (manifiesto) => new Set(((manifiesto && manifiesto.funciones) || [])
  .filter((f) => (f.requiere || []).length && f.revision).map((f) => f.revision));

/**
 * El servicio de Cloud Run (API v1, serving.knative.dev), tal como se leyó, con el 100 % del tráfico en
 * `revision` y TODO LO DEMÁS IGUAL. Las funciones gen2 son servicios que gestiona Cloud Functions y su
 * plantilla lleva fijado el nombre de la revisión: si la plantilla cambia, Cloud Run entiende que se pide
 * crear otra vez esa revisión con otra configuración y responde 409 ALREADY_EXISTS (run 37264571641, con
 * un PATCH v2 que solo llevaba `traffic`). Es lo que hace `gcloud run services update-traffic`. Solo se
 * aceptan revisiones de ESE servicio.
 */
export const servicioConTrafico = (servicio, revision) => {
  const nombre = servicio?.metadata?.name;
  if (!nombre || !servicio?.spec?.template) throw new Error('el servicio leído no trae su nombre y su plantilla: no se mueve el tráfico');
  if (!/^[a-z0-9-]+$/.test(String(revision || '')) || !String(revision).startsWith(`${nombre}-`)) {
    throw new Error(`${revision} no es una revisión de ${nombre}: no se mueve el tráfico`);
  }
  const copia = JSON.parse(JSON.stringify(servicio));
  delete copia.status;
  copia.spec.traffic = [{ revisionName: revision, percent: 100 }];
  return copia;
};

/** El tag con el que queda registrado un despliegue (inmutable). */
export const tagDeDespliegue = (objetivo, fechaIso) => {
  const m = String(fechaIso).match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/);
  if (!m) throw new Error(`fecha inválida: ${fechaIso}`);
  const cuando = `${m[1]}T${m[2]}${m[3]}Z`;
  const { funciones, otros } = leerObjetivo(objetivo);
  const que = funciones.length === 1 && !otros.length ? `functions/${funciones[0]}`
    : funciones.length ? `functions/${funciones.length}fn${otros.length ? `+${otros.length}` : ''}`
      : otros.map((o) => o.replace(':', '-')).join('+');
  return `prod/${que}/${cuando}`;
};

/* ── Marcha atrás reproducible, desde el mapa ───────────────────────────────── */

/**
 * La vuelta al ESTADO CONOCIDO: para cada función, el comando que manda todo su
 * tráfico a la revisión que recoge `ops/produccion.json`. Sirve tras un
 * despliegue manual o cuando no hay `antes.json`. Solo genera texto: lo ejecuta
 * el dueño. Una función cuya revisión del mapa no lleva un arreglo de seguridad
 * exigido (`requiere`) NO recibe comando: volver a ella reabriría lo que el
 * arreglo cierra; se vuelve a una revisión desplegada desde ese commit o
 * posterior, que está en el registro de su despliegue.
 */
export const comandosDeVueltaAlMapa = (manifiesto, funciones, { proyecto = 'get-wee', region = 'us-central1' } = {}) => {
  const porNombre = new Map((manifiesto.funciones || []).map((f) => [f.funcion, f]));
  const comandos = [];
  const errores = [];
  for (const nombre of funciones) {
    const f = porNombre.get(nombre);
    if (!f) { errores.push(`${nombre}: no está en ops/produccion.json; no hay estado conocido al que volver`); continue; }
    if ((f.requiere || []).length) {
      errores.push(`${nombre}: su revisión del mapa (${f.revision}) no lleva ${f.requiere.map((r) => `${r.commit.slice(0, 7)} (${r.motivo})`).join(', ')}; `
        + 'volver a ella reabriría lo que cierra. Vuelve a una revisión desplegada desde ese commit o posterior (registro del despliegue).');
      continue;
    }
    if (f.aviso) comandos.push(`# AVISO ${nombre}: ${f.aviso}`);
    comandos.push(`gcloud run services update-traffic ${servicioDe(nombre)} --region ${region} --project ${proyecto} --to-revisions ${f.revision}=100   # ${f.tag || 'sin tag'}`);
  }
  return { comandos, errores };
};

/* ── Humo sin credenciales (para el dueño, tras un despliegue manual) ──────── */

/** La URL pública de una función gen2 de get-wee (la de cloudfunctions.net sigue sirviendo). */
export const urlDeFuncion = (funcion, { proyecto = 'get-wee', region = 'us-central1' } = {}) => `https://${region}-${proyecto}.cloudfunctions.net/${funcion}`;

/** Sin credenciales no se sabe si la revisión está lista: se juzga solo por la respuesta, y lo que no se puede llamar se dice. */
export const juzgarHumoSinCredenciales = ({ tipo, status }) => {
  if (tipo === 'programada' || tipo === 'evento') return { ok: true, motivo: 'no se puede comprobar sin credenciales (no se llama)', verificado: false };
  if (typeof status !== 'number') return { ok: false, motivo: 'no respondió', verificado: true };
  if (status >= 500) return { ok: false, motivo: `respondió ${status}`, verificado: true };
  return { ok: true, motivo: `respondió ${status}`, verificado: true };
};

/* ── Registro: qué imagen exacta quedó sirviendo ───────────────────────────── */

/** De `…/images/x@sha256:abc` a `sha256:abc`. Una imagen sin digest no sirve como prueba de qué corre. */
export const digestDeImagen = (imagen) => {
  const m = String(imagen || '').match(/@(sha256:[0-9a-f]{64})$/);
  return m ? m[1] : null;
};

/* ── La revisión que SIRVE ─────────────────────────────────────────────────── */

/**
 * Cuál sirve el tráfico, leído de `trafficStatuses` (Cloud Run v2). No es lo mismo
 * que la última lista: tras una marcha atrás el tráfico queda fijado a una
 * revisión vieja y la última lista es justo la mala, así que anotar esa como «la
 * de antes» haría que una segunda marcha atrás devolviera el tráfico a la mala.
 * Si el tráfico está repartido entre varias, no hay UNA a la que volver: se dice
 * y no se adivina.
 */
export const revisionQueSirve = (servicio) => {
  const ultimo = (n) => (n ? String(n).split('/').pop() : null);
  const estados = (servicio && servicio.trafficStatuses) || [];
  const llenos = estados.filter((t) => t.percent === 100);
  if (llenos.length === 1) {
    const t = llenos[0];
    if (t.revision) return { revision: ultimo(t.revision), reparto: null };
    if (t.type === 'TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST') return { revision: ultimo(servicio.latestReadyRevision), reparto: null };
  }
  return { revision: null, reparto: estados.filter((t) => t.percent).map((t) => `${ultimo(t.revision) || 'la última'}=${t.percent}%`) };
};

/* ── Hashes de la web publicada ────────────────────────────────────────────── */

/** Un patrón de `hosting.ignore` (glob: `*`, `**`, `?`) como expresión regular sobre rutas relativas. */
export const globARegex = (glob) => {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
};

/**
 * Qué archivos comparar: TODOS los que el sitio publica, es decir, los de la
 * carpeta menos los que su `ignore` de firebase.json deja fuera (un archivo
 * dentro de una carpeta ignorada también queda fuera). Un 200 no prueba nada:
 * con la reescritura de la SPA, un archivo que falta devuelve index.html con 200
 * —lo que tapó las 37 fuentes y los 11 PNG en septiembre, porque `ignore`
 * descartaba `**\/node_modules/**`—. Por eso se compara el CONTENIDO.
 */
export const archivosAComparar = (rutas, ignorar = []) => {
  const patrones = ignorar.map(globARegex);
  const ignorada = (ruta) => {
    const partes = ruta.split('/');
    return partes.some((_, i) => { const tramo = partes.slice(0, i + 1).join('/'); return patrones.some((p) => p.test(tramo)); });
  };
  return rutas.filter((r) => !ignorada(r)).sort();
};

/** Compara lo local con lo publicado. `remotos[ruta]` es el sha256 servido, o null si no se pudo leer. */
export const compararHashes = (locales, remotos) => {
  const distintos = [];
  const ausentes = [];
  for (const [ruta, hash] of Object.entries(locales)) {
    if (!(ruta in remotos) || remotos[ruta] === null) ausentes.push(ruta);
    else if (remotos[ruta] !== hash) distintos.push(ruta);
  }
  return { ok: distintos.length === 0 && ausentes.length === 0, distintos, ausentes, comparados: Object.keys(locales).length };
};

/* ── Observación después del despliegue ────────────────────────────────────── */

/**
 * El filtro de Cloud Monitoring para las respuestas 5xx de UN servicio de Cloud Run. Solo comparaciones
 * `selector = "texto"` unidas por AND, con los selectores de la referencia (monitoring/api/v3/filters). La
 * lista de valores de Cloud Logging, `campo=("a" OR "b")`, no existe en Monitoring: con ella, la API
 * respondió 400 en el run 37264571641. Para varios servicios se hace una consulta por servicio.
 */
export const filtroDe5xx = (servicio) => [
  'metric.type = "run.googleapis.com/request_count"',
  'resource.type = "cloud_run_revision"',
  'metric.labels.response_code_class = "5xx"',
  `resource.labels.service_name = "${servicio}"`,
].join(' AND ');

/** La política de observación, escrita aquí y en ningún otro sitio (docs/DEPLOYMENT.md §6). */
export const OBSERVACION = { minutos: 10, umbral: 5 };

/**
 * La regla de la ventana de observación: se cuentan los 5xx de los servicios
 * desplegados en los minutos que siguen al despliegue y en otros tantos de antes.
 * Un proveedor caído ya produce 5xx controlados (503) sin que nadie despliegue
 * nada, así que lo que cuenta es lo que SUBE: si después hay más de `umbral`
 * por encima de antes, el despliegue se da por fallido y el workflow devuelve el
 * tráfico (marcha atrás). Si no se puede medir, también: lo que no se sabe no
 * se da por bueno. La decide código, con una cifra escrita: nunca una IA.
 * `medido: false` separa «falló la medición» de «la aplicación da 5xx», y el
 * motivo lleva el error real de la API (`error`), no un «no se pudo» a secas.
 */
export const juzgarObservacion = ({ antes, despues, umbral = OBSERVACION.umbral, error = null }) => {
  if (!Number.isFinite(antes) || !Number.isFinite(despues)) {
    return { ok: false, medido: false, motivo: `no se pudo medir los 5xx: ${error || 'Cloud Monitoring no dio un número'}. Falló la medición, no la aplicación` };
  }
  const subida = despues - antes;
  const motivo = `${despues} respuestas 5xx después, ${antes} antes (subida ${subida}, umbral ${umbral})`;
  return { ok: subida <= umbral, medido: true, motivo };
};

/** Los parámetros de `projects.timeSeries.list` que suman los 5xx de una ventana de un servicio en un solo número. */
export const consultaDe5xx = (servicio, desdeIso, hastaIso) => {
  const segundos = Math.max(60, Math.round((Date.parse(hastaIso) - Date.parse(desdeIso)) / 1000));
  return new URLSearchParams({
    filter: filtroDe5xx(servicio),
    'interval.startTime': desdeIso,
    'interval.endTime': hastaIso,
    'aggregation.alignmentPeriod': `${segundos}s`,
    'aggregation.perSeriesAligner': 'ALIGN_SUM',
    'aggregation.crossSeriesReducer': 'REDUCE_SUM',
  });
};

/** Suma lo que devuelve esa consulta (sin series = cero respuestas 5xx). */
export const sumarSeries = (respuesta) => ((respuesta && respuesta.timeSeries) || [])
  .flatMap((s) => s.points || [])
  .reduce((total, p) => total + Number(p.value?.int64Value ?? p.value?.doubleValue ?? 0), 0);

/* ── El registro del despliegue ────────────────────────────────────────────── */

/**
 * El mensaje del tag `prod/…`: qué commit, qué objetivo, quién lo lanzó, y para
 * cada función la revisión que quedó sirviendo y el digest exacto de su imagen;
 * para cada sitio, la versión publicada y cuántos archivos se compararon. Es lo
 * que la auditoría H0 tuvo que reconstruir a mano.
 */
export const mensajeDelRegistro = ({ commit, objetivo, run, quien, workflow, funciones = [], sitios = [] }) => [
  `Desplegado en get-wee: ${objetivo}`,
  `Commit: ${commit}`,
  `Workflow: ${run}`,
  `Lanzado por: ${quien || '¿?'} · ${workflow || '¿?'} (la aprobación queda en el entorno get-wee de GitHub)`,
  ...funciones.map((f) => `función ${f.funcion}: revisión ${f.revision || '¿?'} · imagen ${f.digest || 'sin digest'}`),
  ...sitios.map((s) => `hosting ${s.sitio}: versión ${s.version || '¿?'} · ${s.comparados} archivos con el mismo sha256 que el commit`),
].join('\n');

/**
 * LA CERCA DEL INVOCADOR (H0 #24, dueño 2026-12-13). Con el rol propio `weeDespliegueInvocador`
 * (ops/iam/wif.mjs) firebase-tools ya puede poner el invocador público a una callable nueva, y por eso
 * mismo un despliegue podría dejar abierta una que tiene que estar cerrada. Tras desplegar, el humo lee la
 * política IAM de cada función y la juzga:
 *  · PRIVADA (en ops/despliegue/invocadores.json, o programada, o de eventos: a esas solo las llama Google
 *    con su cuenta) con allUsers/allAuthenticatedUsers → fallo, y se le QUITA el público en el acto;
 *  · callable o HTTP que NO es privada y queda sin invocador público → fallo (la app recibiría 403), sin
 *    tocar nada: abrir no es cosa de una corrección automática;
 *  · lo demás, conforme.
 */
export const PUBLICOS = Object.freeze(['allUsers', 'allAuthenticatedUsers']);
const INVOCADOR = 'roles/run.invoker';
export const esPublica = (politica) => ((politica && politica.bindings) || [])
  .some((b) => b.role === INVOCADOR && (b.members || []).some((m) => PUBLICOS.includes(m)));

export const privadasDe = (declaracion) => new Set(((declaracion && declaracion.privadas) || []).map((p) => p.funcion));

export const juzgarInvocador = ({ funcion, tipo, privadas, politica }) => {
  if (!politica || typeof politica !== 'object') return { ok: false, quitar: false, motivo: 'no se pudo leer su política IAM' };
  const publica = esPublica(politica);
  const debeSerPrivada = (privadas && privadas.has(funcion)) || tipo === 'programada' || tipo === 'evento';
  if (debeSerPrivada && publica) return { ok: false, quitar: true, motivo: 'tiene que ser PRIVADA y quedó con invocador público: se le quita' };
  if (debeSerPrivada) return { ok: true, quitar: false, motivo: 'privada, como debe' };
  if (tipo === 'callable' || tipo === 'http') {
    return publica ? { ok: true, quitar: false, motivo: 'pública, como debe' }
      : { ok: false, quitar: false, motivo: 'sin invocador público: la app recibiría 403 (no se abre sola; mira el rol weeDespliegueInvocador)' };
  }
  return { ok: false, quitar: false, motivo: `tipo ${tipo}: no se sabe qué invocador debe tener` };
};

/** La misma política sin allUsers ni allAuthenticatedUsers en run.invoker (con su etag, para no pisar otra escritura). */
export const politicaSinPublico = (politica) => {
  const copia = JSON.parse(JSON.stringify(politica || {}));
  copia.bindings = (copia.bindings || [])
    .map((b) => (b.role === INVOCADOR ? { ...b, members: (b.members || []).filter((m) => !PUBLICOS.includes(m)) } : b))
    .filter((b) => (b.members || []).length);
  return copia;
};

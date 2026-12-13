/*
 * ESTADÍSTICAS DE CREDITS FUERA DE LA TRANSACCIÓN Y EN FRAGMENTOS — PRUEBA DE CARGA FUNCIONAL (auditoría ronda 2, C-1).
 *
 *   firebase emulators:exec --only firestore --project demo-wee-estadisticas "node functions/test/credits-estadisticas.emulator.mjs"
 *
 * Antes cada movimiento de Credits escribía `creditStats/global` y el documento del día DENTRO de su transacción: todas las
 * transacciones de Weë tocaban los mismos dos documentos y se serializaban (~1 op/s en total). Esto demuestra, contra el
 * emulador de Firestore (transacciones y contención de verdad) y el Credit Engine COMPILADO:
 *
 *   E1  N reservas (`spendCredits`) a la vez, cada una de una cuenta distinta → todas pasan, NINGUNA transacción reintenta
 *       ni aborta, y ninguna escritura de esas transacciones va a `creditStats` (lo compartido ya no está dentro).
 *   E2  cada movimiento lleva su `statsDelta`, y el agregador (el cuerpo del disparador `estadisticasDeCredits`) lo suma a un
 *       fragmento al azar: aplicados N, repartidos en varios fragmentos de `creditStats/global/shards` y del día.
 *   E3  idempotente: aplicarlo otra vez (Firestore entrega los disparadores «al menos una vez») no vuelve a contar.
 *   E4  la lectura (padre + fragmentos) cuadra EXACTA: totalSpent = Σ reservado, usage = N, y el padre histórico se suma.
 *
 * Es una PRUEBA (PASA/FALLA), no una medición de rendimiento: no hay percentiles ni umbrales de tiempo.
 * N = ESTADISTICAS_N (40 por defecto).
 */
import { alta, db, decir, FieldValue, lib, medidor, nuevaCuenta, RUN, Timestamp } from '../../scripts/carga/_entorno.mjs';

const EST = lib('credits/estadisticas.js');
const { createCreditEngine, COLECCION_SALDO } = lib('credits/creditEngine.js');
/*
 * El motor en fase `contrato` y con el saldo privado (`creditAccounts/{cuenta}`) ya creado: la transacción del gasto lee y
 * escribe SOLO documentos de esa cuenta. Así lo que se mide es lo que C-1 cambia —que no quede ningún documento compartido
 * dentro de la transacción—. En las fases `sombra`/`espejo` el gasto consulta además `users where uid ==`, y el emulador
 * bloquea esa consulta por rango (no por documento, como Firestore de verdad): las transacciones de cuentas distintas se
 * abortarían entre sí por el emulador, no por Weë.
 */
const creditEngine = createCreditEngine({
  db: () => db, increment: (n) => FieldValue.increment(n), now: () => Timestamp.now(), welcomeCredits: 0, loadCosts: async () => {}, faseSaldo: 'contrato',
});
const N = Number(process.env.ESTADISTICAS_N || 40);
const resultados = [];
const check = (id, nombre, ok, evid) => { resultados.push({ id, ok }); decir(`${ok ? '✔ PASA ' : '✘ FALLA'} [${id}] ${nombre}${evid !== undefined ? '  ← ' + JSON.stringify(evid) : ''}`); };

decir(`Estadísticas de Credits en fragmentos · ejecución ${RUN} · N=${N}`);

/* Un acumulado «de antes» en el padre: la lectura tiene que sumarlo, sin migrarlo. */
await db.collection('creditStats').doc('global').set({ totalSpent: 1000, transactions: { usage: 10 } }, { merge: true });
const antes = await EST.leerContador(db, 'global');

const cuentas = [];
for (let i = 0; i < N; i++) {
  const u = await alta(nuevaCuenta(), 100);
  await db.collection(COLECCION_SALDO).doc(u).set({ uid: u, creditsBalance: 100, creditsLifetimeEarned: 100, creditsLifetimeSpent: 0 });
  cuentas.push(u);
}

/* E1 */
medidor.reiniciar();
const rs = await Promise.allSettled(cuentas.map((u, i) => creditEngine.spendCredits({ userId: u, service: 'ai_image', amount: 7, requestId: `est_${RUN}_${i}`, source: 'carga' })));
const foto = medidor.foto();
const aStats = [...medidor.escrituras.keys()].filter((r) => r.startsWith('creditStats'));
check('E1', `${N} reservas de cuentas distintas a la vez: todas pasan, ninguna reintenta ni aborta, ninguna escribe creditStats en su transacción`,
  rs.every((r) => r.status === 'fulfilled') && foto.reintentadas === 0 && foto.abortadas === 0 && aStats.length === 0,
  { ok: rs.filter((r) => r.status === 'fulfilled').length, ...foto, aStats });

/* E2 */
const movs = cuentas.map((u, i) => db.collection('creditTransactions').doc(`usage_est_${RUN}_${i}`));
const conDelta = (await Promise.all(movs.map((m) => m.get()))).filter((d) => d.data()?.statsDelta?.totalSpent === 7).length;
const herr = { increment: (n) => FieldValue.increment(n), now: () => FieldValue.serverTimestamp(), fragmentos: 20 };
const aplicados = (await Promise.all(movs.map((m) => EST.aplicarEstadisticaDelMovimiento(db, m, herr)))).filter(Boolean).length;
const fragmentos = (await db.collection('creditStats').doc('global').collection('shards').get()).docs.length;
check('E2', `cada reserva lleva su delta y el agregador las suma TODAS, repartidas en fragmentos (a la vez, sin abortar)`, conDelta === N && aplicados === N && fragmentos > 1,
  { conDelta, aplicados, fragmentos });

/* E3 */
const otraVez = (await Promise.all(movs.map((m) => EST.aplicarEstadisticaDelMovimiento(db, m, herr)))).filter(Boolean).length;
check('E3', 'repetir el disparador no vuelve a contar (idempotente por la marca del movimiento)', otraVez === 0, { otraVez });

/* E4 */
const despues = await EST.leerContador(db, 'global');
const { daily } = await EST.leerEstadisticas(db, 2);
const hoy = daily[0] || {};
check('E4', 'la lectura (padre + fragmentos) cuadra exacta, con el acumulado de antes sumado y el día con lo de hoy',
  despues.totalSpent === antes.totalSpent + 7 * N && despues.transactions?.usage === (antes.transactions?.usage || 0) + N && despues.byService?.ai_image?.count >= N
  && hoy.totalSpent >= 7 * N && hoy.transactions?.usage >= N,
  { antes: antes.totalSpent, despues: despues.totalSpent, usage: despues.transactions?.usage, hoy: { id: hoy.id, totalSpent: hoy.totalSpent } });

const fallos = resultados.filter((r) => !r.ok).length;
decir(fallos ? `✘ ${fallos} de ${resultados.length} comprobaciones fallaron` : `✔ estadísticas en fragmentos: ${resultados.length} comprobaciones`);
process.exit(fallos ? 1 : 0);

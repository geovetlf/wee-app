
const carga = Number(process.env.GUARDIAN_CARGA_MS || 0);
const ocupado = (ms) => { const a = process.cpuUsage(); while ((process.cpuUsage(a).user + process.cpuUsage(a).system) / 1000 < ms); };
export const cpuDe = (f) => {
  const antes = process.cpuUsage();
  ocupado(carga);
  const valor = f();
  const d = process.cpuUsage(antes);
  return { valor, ms: (d.user + d.system) / 1000 };
};
export const mejorDe = (veces, f) => { let mejor = null; for (let i = 0; i < veces; i++) { const r = cpuDe(f); if (!mejor || r.ms < mejor.ms) mejor = r; } return mejor; };

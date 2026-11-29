/**
 * «CUÁNTO ME QUEDA» EN CADA CUENTA DE PROVEEDOR DE IA. Un adaptador por cuenta de facturación, con una sola forma:
 * `saldoDisponible()`. Hoy NINGUNO está conectado: no hay credenciales de facturación en Weë y esta pieza no llama a la
 * red. Cada uno dice qué haría falta (claves `requiere`, que la consola traduce) para conectarlo de verdad.
 *
 *   · BytePlus (Seedance, Seedream, ModelArk): la API de facturación de BytePlus con un par AK/SK de una cuenta IAM de
 *     solo lectura de facturación, guardado en Secret Manager. Devuelve el saldo prepago/créditos.
 *   · Google (Gemini): Google no da «saldo» de Gemini por API. Se mide con un presupuesto de Cloud Billing (alertas por
 *     Pub/Sub) o con la exportación de Cloud Billing a BigQuery; el prepago de Gemini va contra la CUENTA DE FACTURACIÓN.
 *   · Anthropic (Claude Haiku, moderación): la Usage and Cost API de la organización con una clave de administración
 *     (`sk-ant-admin…`), solo lectura. Preparado; se integra cuando se active la IA de moderación.
 *
 * Lo que la consola sí sabe sin conectar nada es el GASTO medido por Weë (`aiUsage`, `ia.ts`); el saldo es otra cosa.
 */
export type CuentaDeProveedor = 'byteplus' | 'google' | 'anthropic';
export const CUENTAS_DE_PROVEEDOR: readonly CuentaDeProveedor[] = Object.freeze(['byteplus', 'google', 'anthropic'] as const);

export interface SaldoDeProveedor {
  estado: 'sin-conectar' | 'conectado' | 'error';
  disponibleUsd: number | null;
  actualizadoEn: number | null;
  /** Qué hace falta para conectarlo (claves estables; la consola las traduce). */
  requiere: string[];
  /** De dónde saldría el dato. */
  fuente: string;
}

export interface AdaptadorDeSaldo {
  cuenta: CuentaDeProveedor;
  saldoDisponible(): Promise<SaldoDeProveedor>;
}

const sinConectar = (fuente: string, requiere: string[]): SaldoDeProveedor => ({ estado: 'sin-conectar', disponibleUsd: null, actualizadoEn: null, requiere, fuente });

export const ADAPTADORES_DE_SALDO: Readonly<Record<CuentaDeProveedor, AdaptadorDeSaldo>> = Object.freeze({
  byteplus: { cuenta: 'byteplus', saldoDisponible: async () => sinConectar('byteplus-billing-api', ['byteplus.akSk', 'byteplus.billingApi', 'secretManager']) },
  google: { cuenta: 'google', saldoDisponible: async () => sinConectar('cloud-billing', ['google.billingBudget', 'google.billingExport', 'google.billingAccount']) },
  anthropic: { cuenta: 'anthropic', saldoDisponible: async () => sinConectar('anthropic-usage-cost-api', ['anthropic.adminKey', 'anthropic.cuentaEmpresa']) },
});

/** Qué cuenta de facturación paga cada proveedor del motor (los ids de `aiUsage`/`aiGenerations`). */
export const cuentaDeProveedor = (proveedor: string): CuentaDeProveedor | 'otros' => {
  const p = proveedor.toLowerCase();
  if (['seedance', 'seedream', 'ark', 'byteplus', 'modelark'].includes(p)) return 'byteplus';
  if (['gemini', 'google', 'imagen', 'nanobanana', 'vertex'].includes(p)) return 'google';
  if (['claude', 'anthropic', 'haiku'].includes(p)) return 'anthropic';
  return 'otros';
};

import { createHash, createHmac } from 'node:crypto';
import { env, fetchJson, ProviderError } from '../http';

/**
 * BYTEPLUS · BIBLIOTECA DE ACTIVOS DE MODELARK (Advanced Creation Rights) — WITE con BytePlus empresarial (2026-11-26).
 *
 * Seedance 2.x rechaza referencias con caras reales (`InputVideoSensitiveContentDetected.PrivacyInformation`). La vía
 * OFICIAL es la biblioteca de activos (docs: guide-preview, h5-create-visual-validate-session-api, create-asset-api,
 * get-asset-api; consultadas el 2026-11-26, nota en wee-trabajo/_investigaciones/research_notes/BytePlus solo para
 * WITE/assets_api.md):
 *
 *   · PERSONA REAL: la persona hace UNA prueba de vida en la página de BytePlus (`CreateVisualValidateSession` → H5Link
 *     → redirección a `CallbackURL?bytedToken=…&resultCode=10000`) y `GetVisualValidateResult` devuelve su grupo
 *     (`LivenessFace`). Cada vídeo suyo se sube a ESE grupo (`CreateAsset`), BytePlus comprueba que la cara coincide, y
 *     cuando el activo está `Active` se usa como `asset://<id>` en la tarea de Seedance.
 *   · PERSONAJE VIRTUAL: el retrato del Perfil Weë (sintético) va a un grupo `AIGC` de la cuenta, para que no lo tome
 *     por una cara real.
 *
 * OJO, DOS LLAVES DISTINTAS: generar vídeo usa `ARK_API_KEY` (Bearer); ESTA biblioteca solo acepta firma AK/SK
 * (HMAC-SHA256, servicio `ark`, región `ap-southeast-1`): `BYTEPLUS_ACCESS_KEY_ID` + `BYTEPLUS_SECRET_ACCESS_KEY`, en un
 * llavero DORMIDO como el de WaveSpeed (secrets.ts). Sin ellas, `activosConfigurados()` es falso y WITE sigue como antes.
 *
 * Nunca se manda el contenido del archivo: la API pide una URL pública (la del Storage de Weë, con su token).
 * Este archivo no decide nada de producto: solo habla con BytePlus. Quién puede, cuándo y con qué consentimiento lo
 * decide `wite/verificacion.ts`.
 */

const SERVICIO = 'ark';
const VERSION = '2024-01-01';
const region = (): string => env('BYTEPLUS_ARK_REGION') || 'ap-southeast-1';
const host = (): string => env('BYTEPLUS_ARK_CONTROL_HOST') || `ark.${region()}.byteplusapi.com`;
/** El proyecto de ModelArk: el MISMO del endpoint de inferencia (los activos solo se ven dentro de su proyecto). */
const proyecto = (): string => env('BYTEPLUS_ARK_PROJECT') || 'default';
const ak = (): string | undefined => env('BYTEPLUS_ACCESS_KEY_ID');
const sk = (): string | undefined => env('BYTEPLUS_SECRET_ACCESS_KEY');

export const activosConfigurados = (): boolean => !!ak() && !!sk();

const sha256Hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');
const hmac = (clave: Buffer | string, mensaje: string): Buffer => createHmac('sha256', clave).update(mensaje, 'utf8').digest();

/** `YYYYMMDD'T'HHMMSS'Z'` en UTC, como pide la firma. */
export const fechaDeFirma = (d: Date): string => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * LA FIRMA DE BYTEPLUS OPENAPI (docs.byteplus.com/docs/en/byteplus-platform/reference-how-to-calculate-a-signature):
 *   CanonicalRequest = POST \n / \n Action=…&Version=… \n cabeceras canónicas \n cabeceras firmadas \n sha256(cuerpo)
 *   StringToSign     = HMAC-SHA256 \n X-Date \n <día>/<región>/ark/request \n sha256(CanonicalRequest)
 *   kSigning         = HMAC(HMAC(HMAC(HMAC(SK, día), región), 'ark'), 'request');  Signature = hex(HMAC(kSigning, StringToSign))
 * Pura (sin red ni reloj propio) para poder comprobarla en las pruebas.
 */
export const firmar = (accion: string, cuerpo: string, ahora: Date, credenciales: { ak: string; sk: string }, h: string = host(), reg: string = region()) => {
  const xDate = fechaDeFirma(ahora);
  const dia = xDate.slice(0, 8);
  const huellaDelCuerpo = sha256Hex(cuerpo);
  const consulta = `Action=${encodeURIComponent(accion)}&Version=${VERSION}`;
  const cabeceras: Array<[string, string]> = [
    ['content-type', 'application/json'],
    ['host', h],
    ['x-content-sha256', huellaDelCuerpo],
    ['x-date', xDate],
  ];
  const firmadas = cabeceras.map(([n]) => n).join(';');
  const canonica = ['POST', '/', consulta, cabeceras.map(([n, v]) => `${n}:${v.trim()}\n`).join(''), firmadas, huellaDelCuerpo].join('\n');
  const ambito = `${dia}/${reg}/${SERVICIO}/request`;
  const aFirmar = ['HMAC-SHA256', xDate, ambito, sha256Hex(canonica)].join('\n');
  const kFirma = hmac(hmac(hmac(hmac(credenciales.sk, dia), reg), SERVICIO), 'request');
  const firma = createHmac('sha256', kFirma).update(aFirmar, 'utf8').digest('hex');
  return {
    url: `https://${h}/?${consulta}`,
    headers: {
      'Content-Type': 'application/json',
      'X-Date': xDate,
      'X-Content-Sha256': huellaDelCuerpo,
      Authorization: `HMAC-SHA256 Credential=${credenciales.ak}/${ambito}, SignedHeaders=${firmadas}, Signature=${firma}`,
    },
  };
};

/** Una llamada a la biblioteca: firma, POST y el `Result` (o el error de BytePlus, sin texto interno al cliente). */
const llamar = async <T = Record<string, unknown>>(accion: string, datos: Record<string, unknown>, timeoutMs = 20_000): Promise<T> => {
  const clave = ak();
  const secreto = sk();
  if (!clave || !secreto) throw new ProviderError('byteplus-activos: faltan BYTEPLUS_ACCESS_KEY_ID / BYTEPLUS_SECRET_ACCESS_KEY', 'byteplus-activos', 503, false);
  const cuerpo = { ProjectName: proyecto(), ...datos };
  /* `fetchJson` serializa con JSON.stringify: la huella se calcula sobre EXACTAMENTE esa cadena. */
  const { url, headers } = firmar(accion, JSON.stringify(cuerpo), new Date(), { ak: clave, sk: secreto });
  const respuesta = await fetchJson<{ ResponseMetadata?: { Error?: { Code?: string; Message?: string } }; Result?: T }>(url, {
    provider: 'byteplus-activos', headers, body: cuerpo, timeoutMs,
  });
  const error = respuesta.ResponseMetadata?.Error;
  if (error?.Code) throw new ProviderError(`byteplus-activos: ${accion} ${error.Code}`, 'byteplus-activos', 400, false);
  return (respuesta.Result ?? (respuesta as unknown as T));
};

/* ── Persona real: la prueba de vida ─────────────────────────────────────── */

/** Idiomas de la página de BytePlus (no hay español ni portugués): inglés salvo chino. */
export const idiomaDeLaPagina = (locale: string | undefined): 'en' | 'zh' | 'zh-Hant' =>
  /^zh-(TW|HK|Hant)/i.test(locale ?? '') ? 'zh-Hant' : /^zh/i.test(locale ?? '') ? 'zh' : 'en';

export const iniciarVerificacion = async (urlDeRetorno: string, locale?: string): Promise<{ bytedToken: string; h5Link: string }> => {
  const r = await llamar<{ BytedToken?: string; H5Link?: string }>('CreateVisualValidateSession', { CallbackURL: urlDeRetorno });
  if (!r.BytedToken || !r.H5Link) throw new ProviderError('byteplus-activos: la sesión no trajo enlace', 'byteplus-activos', 502, false);
  const separador = r.H5Link.includes('?') ? '&' : '?';
  return { bytedToken: r.BytedToken, h5Link: `${r.H5Link}${separador}lng=${idiomaDeLaPagina(locale)}` };
};

/** El grupo `LivenessFace` de la persona, o error si BytePlus no la dio por verificada. El token vale 180 s y una vez. */
export const resultadoDeVerificacion = async (bytedToken: string): Promise<string> => {
  const r = await llamar<{ GroupId?: string }>('GetVisualValidateResult', { BytedToken: bytedToken });
  if (!r.GroupId) throw new ProviderError('byteplus-activos: verificación sin grupo', 'byteplus-activos', 400, false);
  return r.GroupId;
};

/* ── Activos ─────────────────────────────────────────────────────────────── */

export type TipoDeActivo = 'Image' | 'Video';
export type EstadoDeActivo = 'Processing' | 'Active' | 'Failed';

export const crearGrupoVirtual = async (nombre: string): Promise<string> => {
  const r = await llamar<{ Id?: string }>('CreateAssetGroup', { Name: nombre.slice(0, 255), GroupType: 'AIGC', Description: 'Weë · personajes virtuales' });
  if (!r.Id) throw new ProviderError('byteplus-activos: grupo sin id', 'byteplus-activos', 502, false);
  return r.Id;
};

export const crearActivo = async (grupo: string, url: string, tipo: TipoDeActivo, nombre: string): Promise<string> => {
  const r = await llamar<{ Id?: string }>('CreateAsset', { GroupId: grupo, URL: url, AssetType: tipo, Name: nombre.slice(0, 64) });
  if (!r.Id) throw new ProviderError('byteplus-activos: activo sin id', 'byteplus-activos', 502, false);
  return r.Id;
};

export const estadoDelActivo = async (id: string): Promise<{ estado: EstadoDeActivo; error?: string }> => {
  const r = await llamar<{ Status?: string; Error?: { Code?: string } }>('GetAsset', { Id: id });
  const estado = (['Processing', 'Active', 'Failed'] as const).find((e) => e === r.Status) ?? 'Processing';
  return { estado, ...(r.Error?.Code ? { error: r.Error.Code } : {}) };
};

/** Espera a que el activo esté listo. Devuelve `asset://<id>` o lanza con el motivo (cara distinta, varias caras…). */
export const esperarActivo = async (id: string, plazoMs = 180_000, cadaMs = 3_000, dormir = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<string> => {
  const fin = Date.now() + plazoMs;
  for (;;) {
    const { estado, error } = await estadoDelActivo(id);
    if (estado === 'Active') return `asset://${id}`;
    if (estado === 'Failed') throw new ProviderError(`byteplus-activos: activo rechazado ${error ?? ''}`.trim(), 'byteplus-activos', 400, false);
    if (Date.now() + cadaMs > fin) throw new ProviderError('byteplus-activos: el activo no estuvo listo a tiempo', 'byteplus-activos', 504, false);
    await dormir(cadaMs);
  }
};

/** Borra el grupo entero (la persona retira su consentimiento o elimina su cuenta). Irreversible en BytePlus. */
export const borrarGrupo = async (grupo: string): Promise<void> => {
  await llamar('DeleteAssetGroup', { Id: grupo });
};

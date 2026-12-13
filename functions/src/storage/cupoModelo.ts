import { createHash } from 'node:crypto';

/*
 * EL CUPO DE STORAGE POR CUENTA · el modelo, sin Firebase (auditoría correctiva, ronda 1 y 2: L4).
 *
 * Las reglas del Storage solo ven UN archivo (su tamaño y su tipo): no saben cuánto lleva subido la cuenta. Sin un
 * cupo, una sesión podía llenar el bucket de Weë con vídeos de 200 MB uno detrás de otro. El servidor lleva la cuenta
 * de lo que sube cada persona en las carpetas que ella escribe y que más pesan, y lo que se pasa del cupo se borra.
 *
 * Aquí está lo que se comprueba sin red: qué rutas cuentan, de quién son, cuál es el cupo y si un archivo cabe.
 */

/** Las carpetas que la persona escribe y que cuentan para su cupo (las de vídeo y fotos de entrada, las que pesan). */
export type CarpetaConCupo = 'videos-publicaciones' | 'imagenes-publicaciones' | 'originales-wite' | 'entradas-weeai';

export interface RutaConCupo {
  carpeta: CarpetaConCupo;
  /** El id de la carpeta: una cara (videos/images de publicaciones) o la cuenta (users/{uid}/…). */
  propietario: string;
  /** ¿El id de la carpeta ES ya la cuenta? (`users/{uid}/…` lo es, porque la regla exige uid == sesión). */
  esLaCuenta: boolean;
}

const ID = '[A-Za-z0-9_-]{1,128}';
const ARCHIVO = '[^/]{1,512}';
const FORMAS: ReadonlyArray<{ re: RegExp; carpeta: CarpetaConCupo; esLaCuenta: boolean }> = [
  { re: new RegExp(`^videos/posts/(${ID})/${ARCHIVO}$`), carpeta: 'videos-publicaciones', esLaCuenta: false },
  { re: new RegExp(`^images/posts/(${ID})/${ARCHIVO}$`), carpeta: 'imagenes-publicaciones', esLaCuenta: false },
  { re: new RegExp(`^users/(${ID})/identity-sources/${ARCHIVO}$`), carpeta: 'originales-wite', esLaCuenta: true },
  { re: new RegExp(`^users/(${ID})/creator-inputs/${ARCHIVO}$`), carpeta: 'entradas-weeai', esLaCuenta: true },
];

/** ¿Cuenta esta ruta para un cupo? y ¿de quién es la carpeta? Pura. */
export const rutaConCupo = (ruta: unknown): RutaConCupo | null => {
  if (typeof ruta !== 'string' || ruta.length > 1024) return null;
  for (const f of FORMAS) {
    const m = f.re.exec(ruta);
    if (m) return { carpeta: f.carpeta, propietario: m[1], esLaCuenta: f.esLaCuenta };
  }
  return null;
};

export const MB = 1024 * 1024;
/** Por defecto: 10 GB y 5 000 archivos por cuenta en esas carpetas (≈ 50 Weëls de 200 MB, mucho más de lo normal). */
export const CUPO_POR_DEFECTO_MB = 10 * 1024;
export const ARCHIVOS_POR_DEFECTO = 5000;

export interface CupoDeStorage { bytes: number; archivos: number }

const entero = (v: unknown, min: number, max: number, defecto: number): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : defecto;
};

/** El cupo, configurable por entorno (WEE_STORAGE_CUPO_MB 100–1 048 576, WEE_STORAGE_CUPO_ARCHIVOS 10–1 000 000). */
export const cupoDeStorage = (env: Record<string, string | undefined> = process.env): CupoDeStorage => ({
  bytes: entero(env.WEE_STORAGE_CUPO_MB, 100, 1024 * 1024, CUPO_POR_DEFECTO_MB) * MB,
  archivos: entero(env.WEE_STORAGE_CUPO_ARCHIVOS, 10, 1_000_000, ARCHIVOS_POR_DEFECTO),
});

export interface UsoDeStorage { bytes: number; archivos: number }

/** ¿Cabe un archivo de `bytes` en lo que ya usa la cuenta? Pura. */
export const cabeEnElCupo = (uso: UsoDeStorage, bytes: number, cupo: CupoDeStorage): boolean =>
  Number.isFinite(bytes) && bytes >= 0 && uso.bytes + bytes <= cupo.bytes && uso.archivos + 1 <= cupo.archivos;

/** El id del apunte de un objeto: la huella de su ruta (la ruta puede tener caracteres que un id no admite). */
export const idDelApunte = (ruta: string): string => createHash('sha256').update(ruta, 'utf8').digest('hex').slice(0, 40);

export const COLECCION_DE_USO = 'storageUsage';

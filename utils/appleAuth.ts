/*
 * «Iniciar sesión con Apple»: la carga perezosa de los módulos nativos.
 *
 * Apple lo exige (pauta 4.8 de la App Store) a toda app que ofrece Google como
 * acceso. Se ofrece en iOS (botón nativo de Apple) y en la web (popup de Firebase
 * con `OAuthProvider('apple.com')`); en Android no aparece.
 *
 * `expo-apple-authentication` y `expo-crypto` se cargan con `require` dentro de un
 * try/catch y con un tipo local mínimo, como el Google nativo de AuthContext: si el
 * paquete no está en node_modules o el binario se compiló sin él, el botón
 * sencillamente no sale y nada más se rompe. Por eso el chequeo de tipos pasa
 * aunque el paquete no esté instalado.
 */
import type React from 'react';
import { Platform } from 'react-native';

/** Lo poco que se usa de `expo-apple-authentication`. */
export interface ModuloAppleAuth {
  isAvailableAsync(): Promise<boolean>;
  signInAsync(opciones: { requestedScopes?: number[]; nonce?: string; state?: string }): Promise<{
    identityToken: string | null;
    fullName?: { givenName?: string | null; familyName?: string | null } | null;
  }>;
  AppleAuthenticationScope: { FULL_NAME: number; EMAIL: number };
  AppleAuthenticationButton: React.ComponentType<{
    buttonType: number;
    buttonStyle: number;
    cornerRadius?: number;
    style?: unknown;
    onPress: () => void;
  }>;
  AppleAuthenticationButtonType: { SIGN_IN: number; CONTINUE: number; SIGN_UP: number };
  AppleAuthenticationButtonStyle: { WHITE: number; WHITE_OUTLINE: number; BLACK: number };
}

/** Lo poco que se usa de `expo-crypto`, para el nonce. */
interface ModuloCrypto {
  digestStringAsync(algoritmo: string, dato: string): Promise<string>;
  CryptoDigestAlgorithm: { SHA256: string };
  getRandomBytes(cuantos: number): Uint8Array;
}

let appleCargado = false;
let appleModulo: ModuloAppleAuth | null = null;
let cryptoModulo: ModuloCrypto | null = null;

/** El módulo nativo de Apple, o null fuera de iOS o si no viene en el binario. */
export function moduloApple(): ModuloAppleAuth | null {
  if (Platform.OS !== 'ios') return null;
  if (!appleCargado) {
    appleCargado = true;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      appleModulo = require('expo-apple-authentication') as ModuloAppleAuth;
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      cryptoModulo = require('expo-crypto') as ModuloCrypto;
    } catch (e) {
      appleModulo = null;
      cryptoModulo = null;
      console.log('Iniciar sesión con Apple no disponible en este binario:', e);
    }
  }
  return appleModulo && cryptoModulo ? appleModulo : null;
}

/**
 * true cuando el botón de Apple puede ofrecerse en esta plataforma (sin contar con
 * la versión de iOS, que se comprueba aparte con `isAvailableAsync`). Android: nunca.
 */
export const appleSignInPosible = (): boolean => Platform.OS === 'web' || moduloApple() !== null;

/**
 * El par de nonces que pide Firebase: el CRUDO va a Firebase y su SHA-256 (hex) va
 * a Apple, que lo devuelve firmado dentro del identityToken.
 */
export async function crearNonce(): Promise<{ crudo: string; sha256: string }> {
  if (!cryptoModulo) throw new Error('apple-no-disponible');
  const juego = '0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._';
  const bytes = cryptoModulo.getRandomBytes(32);
  let crudo = '';
  for (let i = 0; i < bytes.length; i += 1) crudo += juego[bytes[i] % juego.length];
  const sha256 = await cryptoModulo.digestStringAsync(cryptoModulo.CryptoDigestAlgorithm.SHA256, crudo);
  return { crudo, sha256 };
}

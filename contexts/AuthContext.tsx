import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { Platform } from 'react-native';
import {
  User,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously as firebaseSignInAnonymously,
  signInWithCredential,
  signInWithPopup,
  GoogleAuthProvider,
  OAuthProvider,
  signOut,
  onAuthStateChanged,
  updateProfile,
  sendPasswordResetEmail
} from 'firebase/auth';
import { auth } from '../config/firebase';
import * as WebBrowser from 'expo-web-browser';
import { moduloApple, crearNonce } from '../utils/appleAuth';

// Importación condicional para Google Sign-In nativo
let GoogleSignin: any = null;
/** Por qué no está disponible, para poder decirlo en vez de fallar a medias. */
let googleNoDisponible: string | null = null;

if (Platform.OS !== 'web') {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  if (!webClientId) {
    /*
     * Sin identificador no se puede configurar, y sin configurar el módulo no
     * sirve: se queda apagado a propósito. Es lo que pasa cuando Google todavía
     * no está activado como proveedor en Firebase Auth —entonces
     * google-services.json llega sin ningún oauth_client y no hay id que poner—.
     */
    googleNoDisponible = 'google-sin-configurar';
    console.log('Google Sign-In: falta EXPO_PUBLIC_GOOGLE_CLIENT_ID; el botón quedará desactivado');
  } else {
    try {
      const googleSigninModule = require('@react-native-google-signin/google-signin');
      const modulo = googleSigninModule.GoogleSignin;
      modulo.configure({ webClientId, offlineAccess: true });
      // Solo después de configurarlo de verdad se da por bueno.
      GoogleSignin = modulo;
    } catch (e) {
      googleNoDisponible = 'google-no-preparado';
      console.log('Google Sign-In nativo no disponible:', e);
    }
  }
  WebBrowser.maybeCompleteAuthSession();
}

/** true cuando el botón de Google puede funcionar de verdad. */
export const googleSignInDisponible = (): boolean => Platform.OS === 'web' || GoogleSignin !== null;

interface AuthContextType {
  user: User | null;
  loading: boolean;
  loggingOut: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName?: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  /** Apple (pauta 4.8): iOS con el botón nativo, web con el popup de Firebase. `idioma` localiza la ventana de Apple en la web. */
  signInWithApple: (idioma?: string) => Promise<void>;
  signInAnonymously: () => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string, idioma?: string) => Promise<void>;
  updateUserProfile: (displayName: string, photoURL?: string) => Promise<void>;
  registerCleanup: (cleanup: () => void) => () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth-fuera-de-AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: React.ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const cleanupFunctions = useRef<Set<() => void>>(new Set());

  // Permite que otros contexts/screens registren funciones de limpieza para logout
  const registerCleanup = useCallback((cleanup: () => void) => {
    cleanupFunctions.current.add(cleanup);
    return () => {
      cleanupFunctions.current.delete(cleanup);
    };
  }, []);

  useEffect(() => {
    // Verificar si hay una sesión guardada en localStorage
    const checkPersistedSession = () => {
      if (Platform.OS === 'web') {
        try {
          // Firebase persiste la sesión automáticamente en localStorage
          const persistedAuth = localStorage.getItem('firebase:authUser:' + auth.app.options.apiKey + ':[DEFAULT]');
          return !!persistedAuth;
        } catch (error) {
          return false;
        }
      }
      return false;
    };

    const hasPersistedSession = checkPersistedSession();

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      console.log('🔐 Auth state changed:', { hasUser: !!user, initializing });

      setUser(user);

      // Solo marcar como no loading después de la primera verificación
      if (initializing) {
        setInitializing(false);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, [initializing]);

  const signIn = async (email: string, password: string): Promise<void> => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      throw error;
    }
  };

  const signUp = async (email: string, password: string, displayName?: string): Promise<void> => {
    try {
      // Solo crear el usuario, NO actualizar el displayName aquí
      // El displayName se configurará en el onboarding
      await createUserWithEmailAndPassword(auth, email, password);
    } catch (error) {
      throw error;
    }
  };

  const logout = async (): Promise<void> => {
    console.log('🟢 AuthContext: logout function called');
    try {
      setLoggingOut(true);

      // Ejecutar todas las funciones de limpieza registradas ANTES del signOut
      // Esto desuscribe listeners de Firebase antes de perder permisos
      console.log('🟢 AuthContext: Running cleanup functions...');
      cleanupFunctions.current.forEach((cleanup) => {
        try {
          cleanup();
        } catch (e) {
          console.warn('Cleanup error (ignored):', e);
        }
      });
      cleanupFunctions.current.clear();

      console.log('🟢 AuthContext: Calling Firebase signOut...');
      await signOut(auth);
      console.log('🟢 AuthContext: Firebase signOut completed successfully');
    } catch (error) {
      console.error('🟢 AuthContext: Error during logout:', error);
      throw error;
    } finally {
      setLoggingOut(false);
    }
  };

  /**
   * `idioma` es el de la app: Firebase escribe el correo con su plantilla en ese idioma (`auth.languageCode`).
   * Sin él, el idioma por defecto del proyecto.
   */
  const resetPassword = async (email: string, idioma?: string): Promise<void> => {
    try {
      if (idioma) auth.languageCode = idioma;
      await sendPasswordResetEmail(auth, email);
    } catch (error) {
      throw error;
    }
  };

  const signInWithGoogle = async (): Promise<void> => {
    try {
      // En Web, usar signInWithPopup directamente
      if (Platform.OS === 'web') {
        console.log('🔵 Iniciando Google Sign-In en Web...');
        const provider = new GoogleAuthProvider();
        provider.addScope('profile');
        provider.addScope('email');

        // Usar popup para mejor experiencia en web
        const result = await signInWithPopup(auth, provider);
        console.log('✅ Google Sign-In exitoso');
        return;
      }

      // En Mobile (iOS/Android), usar Google Sign-In nativo
      console.log('📱 Iniciando Google Sign-In en Mobile...');

      if (!GoogleSignin) {
        throw new Error(googleNoDisponible || 'google-no-disponible');
      }

      // Verificar si hay sesión previa
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

      // Iniciar sesión con Google
      const signInResult = await GoogleSignin.signIn();
      /* El resultado lleva el idToken y el email: no se escribe en el registro. */

      // Obtener el idToken del resultado
      const idToken = signInResult?.data?.idToken;

      if (!idToken) {
        throw new Error('google-sin-token');
      }

      // Crear credencial de Firebase con el token
      const credential = GoogleAuthProvider.credential(idToken);
      await signInWithCredential(auth, credential);
      console.log('✅ Google Sign-In exitoso');
    } catch (error: any) {
      // Manejar cancelación del usuario
      if (error?.code === 'SIGN_IN_CANCELLED' || error?.code === '12501') {
        console.log('⚠️ Usuario canceló Google Sign-In');
        return;
      }
      console.error('❌ Error en Google Sign-In:', error);
      throw error;
    }
  };

  /*
   * Iniciar sesión con Apple. Termina igual que Google: una credencial de Firebase
   * y `signInWithCredential`/`signInWithPopup`. Lo que viene después —crear el
   * perfil, el onboarding, el nombre— lo hace el mismo `onAuthStateChanged` que
   * con Google; aquí no se duplica nada. Apple solo manda el nombre la primera vez
   * y el correo puede ser un relevo privado (@privaterelay.appleid.com): ninguno de
   * los dos se usa como identidad.
   */
  const signInWithApple = async (idioma?: string): Promise<void> => {
    try {
      if (Platform.OS === 'web') {
        const provider = new OAuthProvider('apple.com');
        provider.addScope('email');
        provider.addScope('name');
        if (idioma) provider.setCustomParameters({ locale: idioma });
        await signInWithPopup(auth, provider);
        return;
      }

      const apple = moduloApple();
      if (!apple) {
        throw new Error('apple-no-disponible');
      }

      const nonce = await crearNonce();
      const resultado = await apple.signInAsync({
        requestedScopes: [apple.AppleAuthenticationScope.FULL_NAME, apple.AppleAuthenticationScope.EMAIL],
        nonce: nonce.sha256,
      });
      /* El resultado lleva el token y el correo: no se escribe en el registro. */
      if (!resultado.identityToken) {
        throw new Error('apple-sin-token');
      }

      const credential = new OAuthProvider('apple.com').credential({
        idToken: resultado.identityToken,
        rawNonce: nonce.crudo,
      });
      await signInWithCredential(auth, credential);
    } catch (error: any) {
      // Cancelar no es un error: la persona cerró la hoja de Apple o el popup.
      if (
        error?.code === 'ERR_REQUEST_CANCELED' ||
        error?.code === 'ERR_CANCELED' ||
        error?.code === 'auth/popup-closed-by-user' ||
        error?.code === 'auth/cancelled-popup-request'
      ) {
        return;
      }
      console.error('Error en Iniciar sesión con Apple:', error?.code || error);
      throw error;
    }
  };

  const signInAnonymouslyHandler = async (): Promise<void> => {
    try {
      console.log('👤 Iniciando sesión anónima...');
      await firebaseSignInAnonymously(auth);
      console.log('✅ Sesión anónima iniciada');
    } catch (error) {
      console.error('❌ Error en autenticación anónima:', error);
      throw error;
    }
  };

  const updateUserProfile = async (displayName: string, photoURL?: string): Promise<void> => {
    try {
      if (user) {
        await updateProfile(user, {
          displayName,
          photoURL
        });
      }
    } catch (error) {
      throw error;
    }
  };

  const value: AuthContextType = {
    user,
    loading,
    loggingOut,
    signIn,
    signUp,
    signInWithGoogle,
    signInWithApple,
    signInAnonymously: signInAnonymouslyHandler,
    logout,
    resetPassword,
    updateUserProfile,
    registerCleanup,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

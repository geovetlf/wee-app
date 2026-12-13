/*
 * El botón «Continuar con Apple» del acceso y del alta (pauta 4.8 de la App Store).
 *
 *   · iOS: el botón OFICIAL de Apple (`AppleAuthenticationButton`, negro sobre el
 *     fondo blanco del acceso). Su texto lo pone el sistema, en el idioma del
 *     teléfono, como exige Apple: no se dibuja otro.
 *   · Web: uno equivalente según las pautas de Apple —negro, logotipo blanco,
 *     «Continuar con Apple» desde i18n— que abre el popup de Firebase.
 *   · Android: no aparece.
 *
 * Si `expo-apple-authentication` no viene en el binario, o el iOS es anterior al 13,
 * el botón no sale: un botón que no puede funcionar no se ofrece (como Google).
 * Lo que pasa después de entrar es el mismo camino que Google (AuthContext).
 */
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { useIdioma } from '../contexts/IdiomaContext';
import { notify } from '../utils/notify';
import { moduloApple } from '../utils/appleAuth';

interface Props {
  /** Para que la pantalla muestre su estado de carga mientras Apple responde. */
  ocupado?: (si: boolean) => void;
}

const BotonApple: React.FC<Props> = ({ ocupado }) => {
  const { t, locale } = useIdioma();
  const { signInWithApple } = useAuth();
  const apple = moduloApple();
  const [disponible, setDisponible] = useState(Platform.OS === 'web');

  useEffect(() => {
    if (Platform.OS !== 'ios' || !apple) return;
    let vivo = true;
    apple.isAvailableAsync()
      .then((si) => { if (vivo) setDisponible(si); })
      .catch(() => { if (vivo) setDisponible(false); });
    return () => { vivo = false; };
  }, [apple]);

  if (Platform.OS !== 'ios' && Platform.OS !== 'web') return null;
  if (!disponible) return null;

  const entrar = async () => {
    ocupado?.(true);
    try {
      /* Apple espera «es_PE», no «es-PE». */
      await signInWithApple(locale ? locale.replace('-', '_') : undefined);
    } catch (error: any) {
      console.warn('Apple Sign-In fallido:', error?.code || error);
      notify(t('auth.appleFailedTitle'), t('auth.appleFailed'));
    } finally {
      ocupado?.(false);
    }
  };

  if (Platform.OS === 'ios' && apple) {
    const Boton = apple.AppleAuthenticationButton;
    return (
      <Boton
        buttonType={apple.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={apple.AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={10}
        style={styles.nativo}
        onPress={entrar}
      />
    );
  }

  return (
    <TouchableOpacity
      style={styles.web}
      onPress={entrar}
      accessibilityRole="button"
      accessibilityLabel={t('auth.continueWithApple')}
    >
      <Ionicons name="logo-apple" size={18} color="#FFFFFF" />
      <Text style={styles.webTexto}>{t('auth.continueWithApple')}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  /* El botón nativo necesita alto y ancho explícitos; 44 pt es el mínimo de Apple. */
  nativo: {
    width: '100%',
    height: 44,
    marginBottom: 10,
  },
  web: {
    /* gap y no margen en el icono: se refleja bien en RTL. */
    gap: 8,
    backgroundColor: '#000000',
    borderRadius: 10,
    minHeight: 44,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  webTexto: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});

export default BotonApple;

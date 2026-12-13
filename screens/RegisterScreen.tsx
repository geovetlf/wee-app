import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  ActivityIndicator,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { notify } from '../utils/notify';
import { useAuth } from '../contexts/AuthContext';
import { useT } from '../contexts/IdiomaContext';
import { useNavigation } from '@react-navigation/native';
import EspacioDeEscritura from '../components/EspacioDeEscritura';
import { MARCA } from '../constants/marca';
import { RellenoDeMarca } from '../components/GradienteDeMarca';
import BotonApple from '../components/BotonApple';

const RegisterScreen: React.FC = () => {
  const t = useT();
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const { user, signUp, signInWithGoogle, signInAnonymously } = useAuth();
  const navigation = useNavigation<any>();

  // Cerrar la modal automáticamente cuando se detecte que el usuario inició sesión.
  useEffect(() => {
    if (user) {
      if (navigation.canGoBack()) {
        navigation.goBack();
      } else {
        navigation.getParent()?.goBack?.();
      }
    }
  }, [user, navigation]);

  const updateFormData = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const validateForm = (): boolean => {
    const { email, password, confirmPassword } = formData;

    if (!email.trim()) {
      notify(t('auth.emailMissingTitle'), t('auth.emailMissing'));
      return false;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      notify(t('auth.emailCheckTitle'), t('auth.emailCheck'));
      return false;
    }

    if (!password) {
      notify(t('auth.passwordMissingTitle'), t('auth.passwordMissing'));
      return false;
    }

    if (password.length < 6) {
      notify(t('auth.passwordShortTitle'), t('auth.passwordShort'));
      return false;
    }

    if (password !== confirmPassword) {
      notify(t('auth.passwordsMismatchTitle'), t('auth.passwordsMismatch'));
      return false;
    }

    return true;
  };

  const handleEmailRegister = async () => {
    if (!validateForm()) return;

    setLoading(true);
    try {
      const { email, password } = formData;
      await signUp(email, password);
      // La navegación se manejará automáticamente por el estado de autenticación
      // NO poner loading = false aquí, mantener el spinner hasta que la redirección ocurra
    } catch (error: any) {
      // Solo en caso de error, volver a mostrar el formulario
      setLoading(false);

      /*
       * El código de Firebase es un IDENTIFICADOR, no una palabra: se traduce a
       * una frase de Weë y el código se queda tal cual. Si el proveedor manda
       * un mensaje que no conocemos, se enseña lo que dijo él.
       */
      let errorMessage = t('auth.signUpFailed');

      switch (error.code) {
        case 'auth/email-already-in-use':
          errorMessage = t('auth.errEmailInUse');
          break;
        case 'auth/invalid-email':
          errorMessage = t('auth.errInvalidEmail');
          break;
        case 'auth/weak-password':
          errorMessage = t('auth.errWeakPassword');
          break;
        case 'auth/operation-not-allowed':
          errorMessage = t('auth.errSignUpNotAllowed');
          break;
        default:
          /* `error.message` es texto de máquina: al registro, no a la persona. */
          console.warn('Alta fallida:', error?.code || error);
          errorMessage = t('auth.signUpFailed');
      }

      notify(t('auth.signUpFailedTitle'), errorMessage);
    }
  };

  const handleGoogleRegister = async () => {
    setLoading(true);
    try {
      await signInWithGoogle();
      // Login exitoso
    } catch (error: any) {
      console.warn('Google Sign-In fallido:', error?.code || error);
      notify(t('auth.googleFailedTitle'), t('auth.googleFailed'));
    } finally {
      // Siempre resetear el loading
      setLoading(false);
    }
  };

  const handleAnonymousAccess = async () => {
    setLoading(true);
    try {
      await signInAnonymously();
      // Login exitoso
    } catch (error: any) {
      console.warn('Acceso como invitado fallido:', error?.code || error);
      notify(t('auth.guestFailedTitle'), t('auth.anonymousFailed'));
    } finally {
      // Siempre resetear el loading
      setLoading(false);
    }
  };

  const navigateToLogin = () => {
    navigation.navigate('Login' as never);
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={MARCA.primario} />
        <Text style={styles.loadingText}>{t('auth.creatingAccount')}</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Handle bar para cerrar el modal */}
      <TouchableOpacity
        style={styles.handleBar}
        onPress={() => {
          if (navigation.canGoBack()) {
            navigation.goBack();
          } else {
            navigation.getParent()?.goBack();
          }
        }}
        activeOpacity={0.7}
      >
        <View style={styles.handle} />
      </TouchableOpacity>
      <EspacioDeEscritura
        style={styles.content}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Logo y título */}
          <View style={styles.header}>
            <Image
              source={require('../assets/images/weelogo.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.title}>{t('auth.createAccount')}</Text>
            <Text style={styles.subtitle}>{t('auth.joinWee')}</Text>
          </View>

          {/* Formulario */}
          <View style={styles.form}>
            {/* Email Input */}
            <View style={styles.inputContainer}>
              <Text style={styles.label}>{t('auth.email')}</Text>
              <TextInput
                style={styles.input}
                placeholder={t('auth.emailPlaceholder')}
                placeholderTextColor="#9CA3AF"
                value={formData.email}
                onChangeText={(value) => updateFormData('email', value)}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            {/* Password Input */}
            <View style={styles.inputContainer}>
              <Text style={styles.label}>{t('auth.password')}</Text>
              <View style={styles.passwordContainer}>
                <TextInput
                  style={styles.passwordInput}
                  placeholder={t('auth.passwordMinPlaceholder')}
                  placeholderTextColor="#9CA3AF"
                  value={formData.password}
                  onChangeText={(value) => updateFormData('password', value)}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.eyeButton}
                  onPress={() => setShowPassword(!showPassword)}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color="#9CA3AF"
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Confirm Password Input */}
            <View style={styles.inputContainer}>
              <Text style={styles.label}>{t('auth.confirmPassword')}</Text>
              <View style={styles.passwordContainer}>
                <TextInput
                  style={styles.passwordInput}
                  placeholder={t('auth.confirmPasswordPlaceholder')}
                  placeholderTextColor="#9CA3AF"
                  value={formData.confirmPassword}
                  onChangeText={(value) => updateFormData('confirmPassword', value)}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.eyeButton}
                  onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                >
                  <Ionicons
                    name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color="#9CA3AF"
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Register Button */}
            <TouchableOpacity style={styles.primaryButton} onPress={handleEmailRegister}>
              <RellenoDeMarca radio={10} />
              <Text style={styles.primaryButtonText}>{t('auth.createAccountButton')}</Text>
            </TouchableOpacity>

            {/* Divider */}
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>{t('auth.orRegisterWith')}</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Apple (pauta 4.8): solo en iOS y web, y solo si de verdad puede funcionar */}
            <BotonApple ocupado={setLoading} />

            {/* Google Register Button */}
            <TouchableOpacity style={styles.googleButton} onPress={handleGoogleRegister}>
              <Image
                source={{ uri: 'https://developers.google.com/identity/images/g-logo.png' }}
                style={styles.googleLogo}
                resizeMode="contain"
              />
              <Text style={styles.googleButtonText}>{t('auth.continueWithGoogle')}</Text>
            </TouchableOpacity>

            {/* Anonymous Access Button */}
            <TouchableOpacity style={styles.anonymousButton} onPress={handleAnonymousAccess}>
              <Ionicons name="person-outline" size={20} color="#1F2937" style={styles.anonymousIcon} />
              <Text style={styles.anonymousButtonText}>{t('auth.enterAsGuest')}</Text>
            </TouchableOpacity>

            {/* Login Link */}
            <View style={styles.loginContainer}>
              <Text style={styles.loginText}>{t('auth.haveAccount')}</Text>
              <TouchableOpacity onPress={navigateToLogin}>
                <Text style={styles.loginLink}>{t('auth.signInHere')}</Text>
              </TouchableOpacity>
            </View>

            {/* Terms Notice */}
            <Text style={styles.termsText}>
              {t('auth.termsIntro')}
              <Text style={styles.termsLink} onPress={() => navigation.navigate('Help' as never, { section: 'legal' } as never)}>{t('auth.termsOfService')}</Text>
              {t('auth.termsAnd')}
              <Text style={styles.termsLink} onPress={() => navigation.navigate('Help' as never, { section: 'legal' } as never)}>{t('settings.privacyPolicy')}</Text>
            </Text>
          </View>
        </ScrollView>
      </EspacioDeEscritura>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  handleBar: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(0,0,0,0.15)',
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 16,
    justifyContent: 'center',
    maxWidth: 408,
    width: '100%',
    alignSelf: 'center',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  loadingText: {
    color: '#1F2937',
    marginTop: 10,
    fontSize: 14,
  },
  header: {
    alignItems: 'center',
    marginBottom: 16,
  },
  /* El logotipo horizontal, con «Weë» en gris oscuro: el vertical lleva la palabra en blanco y sobre este fondo blanco no se veía. */
  logo: {
    width: 180,
    height: 53,
    marginBottom: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 4,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'center',
  },
  form: {
    width: '100%',
  },
  inputContainer: {
    marginBottom: 10,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    color: '#1F2937',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  passwordInput: {
    flex: 1,
    padding: 10,
    fontSize: 13,
    color: '#1F2937',
  },
  eyeButton: {
    padding: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryButton: {
    backgroundColor: MARCA.primario,
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 10,
    shadowColor: MARCA.primario,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  primaryButtonText: {
    color: '#1F2937',
    fontSize: 13,
    fontWeight: '700',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E5E7EB',
  },
  dividerText: {
    color: '#6B7280',
    paddingHorizontal: 10,
    fontSize: 11,
  },
  googleButton: {
    /* gap y no marginRight en el icono: el margen no se refleja en RTL y el icono quedaba pegado al texto. */
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  googleLogo: {
    width: 15,
    height: 15,
  },
  googleButtonText: {
    color: '#1F2937',
    fontSize: 13,
    fontWeight: '600',
  },
  anonymousButton: {
    /* gap y no marginRight en el icono: el margen no se refleja en RTL y el icono quedaba pegado al texto. */
    gap: 8,
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  anonymousIcon: {
  },
  anonymousButtonText: {
    color: '#1F2937',
    fontSize: 13,
    fontWeight: '600',
  },
  loginContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 8,
  },
  loginText: {
    color: '#6B7280',
    fontSize: 11,
  },
  loginLink: {
    /* Enlaces sobre blanco: la punta honda del acento, que se lee mejor que el ámbar. */
    color: MARCA.primarioOscuro,
    fontSize: 11,
    fontWeight: '600',
  },
  termsText: {
    color: '#6B7280',
    fontSize: 10,
    textAlign: 'center',
    lineHeight: 14,
  },
  termsLink: {
    color: MARCA.primarioOscuro,
    fontWeight: '500',
  },
});

export default RegisterScreen;

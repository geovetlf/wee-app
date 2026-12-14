import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  Platform,
  ActivityIndicator,
  Dimensions,
  Keyboard,
  Modal,
  FlatList,
} from 'react-native';
import { IconoDeTrazo } from '../components/icons/IconoDeTrazo';
import IconoDireccional from '../components/IconoDireccional';

import { notify } from '../utils/notify';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { useIdioma } from '../contexts/IdiomaContext';
import { filasDeIdioma, varianteDelLocale } from '../i18n/idiomas';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useResponsive } from '../hooks/useResponsive';
import AvatarPicker from '../components/avatars/AvatarPicker';
import { uploadProfileImageFromUri } from '../services/storageService';
import { EDAD_MINIMA, veredictoDeEdad } from '../utils/edadMinima';
import { usersService } from '../services/firestoreService';
import { scale } from '../utils/scale';
import { isDiceBearUrl } from '../components/avatars/AvatarPicker';
import { COUNTRIES, Country } from '../data/countries';
import { nombreDeLaRegion, ordenDeLaFecha } from '../i18n/formato';
import EspacioDeEscritura from '../components/EspacioDeEscritura';
import { RellenoDeMarca } from '../components/GradienteDeMarca';

const { width: screenWidth } = Dimensions.get('window');

const OnboardingScreen: React.FC = () => {
  /*
   * El idioma ya viene resuelto por el proveedor: al llegar aquí `locale` es
   * el del aparato, así que el registro se ve desde el primer momento en la
   * lengua de quien lo está rellenando. Esta pantalla no detecta nada por su
   * cuenta —eso ya está hecho, y hacerlo dos veces es como se acaba teniendo
   * dos respuestas distintas—; solo deja cambiarlo.
   */
  const { t, idioma, locale, cambiarIdioma, formato } = useIdioma();
  const { theme } = useTheme();
  /* Monocromo (2026-11-16): la tinta del tema (#0A0A0A / #FAFAFA) dice el estado activo; el dorado→naranja queda para la acción principal. */
  const tinta = theme.dark ? '#FAFAFA' : '#0A0A0A';
  const { user } = useAuth();
  const { updateProfile, userProfile } = useUserProfile();
  const { isDesktop } = useResponsive();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState(1);
  const [realName, setRealName] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [showDateModal, setShowDateModal] = useState(false);
  const [dateModalType, setDateModalType] = useState<'day' | 'month' | 'year'>('day');
  const [gender, setGender] = useState<'male' | 'female' | 'other' | null>(null);
  const [bio, setBio] = useState('');
  const [selectedAvatarType, setSelectedAvatarType] = useState<'predefined' | 'custom'>('predefined');
  const [selectedAvatarId, setSelectedAvatarId] = useState('male');
  const [customAvatarUri, setCustomAvatarUri] = useState<string | null>(null);
  const [selectedCountry, setSelectedCountry] = useState<Country | null>(null);
  const [showCountryModal, setShowCountryModal] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [completed, setCompleted] = useState(false);

  const scrollViewRef = useRef<ScrollView>(null);

  // Listener para detectar cuando el teclado se cierra y volver al inicio
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const keyboardDidHideListener = Keyboard.addListener(
      'keyboardDidHide',
      () => {
        // Cuando el teclado se cierra, hacer scroll hacia arriba
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      }
    );

    return () => {
      keyboardDidHideListener.remove();
    };
  }, []);

  const maxRealNameLength = 50;
  const maxBioLength = 150;

  // Año máximo: hace EDAD_MINIMA (18) años. La lista solo orienta; quien decide es `veredictoDeEdad`.
  const currentYear = new Date().getFullYear();
  const maxYear = currentYear - EDAD_MINIMA;
  const minYear = currentYear - 120;

  /*
   * Los nombres de los meses no se escriben aquí: los dice Intl, con el locale
   * de quien rellena el registro. Con la inicial en mayúscula, como estaban,
   * porque aquí van sueltos en una lista y no dentro de una fecha. El `value`
   * ('01'…'12') no cambia: es lo que se guarda en la fecha de nacimiento.
   */
  const months = Array.from({ length: 12 }, (_, mes) => {
    const nombre = formato.fecha(new Date(2000, mes, 1), { month: 'long' });
    return {
      value: (mes + 1).toString().padStart(2, '0'),
      label: nombre.charAt(0).toLocaleUpperCase(locale) + nombre.slice(1),
    };
  });

  const days = Array.from({ length: 31 }, (_, i) => ({
    value: (i + 1).toString().padStart(2, '0'),
    label: (i + 1).toString(),
  }));

  const years = Array.from({ length: maxYear - minYear + 1 }, (_, i) => ({
    value: (maxYear - i).toString(),
    label: (maxYear - i).toString(),
  }));

  const getMonthLabel = (value: string) => {
    const month = months.find(m => m.value === value);
    return month ? month.label : '';
  };

  /* Día, mes y año en el orden en que se escriben en el locale de ahora: 年・月・日 en japonés. */
  const ordenDeFecha = useMemo(() => ordenDeLaFecha(locale), [locale]);

  const openDateModal = (type: 'day' | 'month' | 'year') => {
    setDateModalType(type);
    setShowDateModal(true);
  };

  const selectDateValue = (value: string) => {
    if (dateModalType === 'day') {
      setBirthDay(value);
    } else if (dateModalType === 'month') {
      setBirthMonth(value);
    } else {
      setBirthYear(value);
    }
    setShowDateModal(false);
  };

  const getDateModalData = () => {
    switch (dateModalType) {
      case 'day':
        return days;
      case 'month':
        return months;
      case 'year':
        return years;
    }
  };

  const getDateModalTitle = () => {
    switch (dateModalType) {
      case 'day':
        return t('onboarding.birthDay');
      case 'month':
        return t('onboarding.birthMonth');
      case 'year':
        return t('onboarding.birthYear');
    }
  };

  /*
   * LOS PAÍSES, EN EL IDIOMA DE LA INTERFAZ. El catálogo (`data/countries.ts`)
   * trae el nombre en español, y ese es el que se guarda en `countryName`: es
   * dato y lo leen otras partes. Lo que se ENSEÑA, lo que se busca y el orden
   * salen de Intl con el locale de ahora: con Weë en japonés se busca 日本, no
   * «Japón». Se sigue encontrando también por el nombre en español.
   */
  const nombreDelPais = useCallback((c: Country) => {
    const nombre = nombreDeLaRegion(c.code, locale);
    return nombre && nombre !== c.code ? nombre : c.name;
  }, [locale]);
  const paises = useMemo(() => {
    const orden = new Intl.Collator(locale);
    return [...COUNTRIES].sort((a, b) => orden.compare(nombreDelPais(a), nombreDelPais(b)));
  }, [locale, nombreDelPais]);
  const filteredCountries = countrySearch.trim()
    ? paises.filter((c) => {
        const buscado = countrySearch.trim().toLocaleLowerCase(locale);
        return nombreDelPais(c).toLocaleLowerCase(locale).includes(buscado) || c.name.toLowerCase().includes(buscado);
      })
    : paises;

  const getBirthDateISO = () => {
    if (birthDay && birthMonth && birthYear) {
      return `${birthYear}-${birthMonth}-${birthDay}`;
    }
    return null;
  };

  /*
   * Cómo se llama el idioma que está puesto, en su propio idioma.
   *
   * Se pregunta por la VARIANTE y no por el idioma: con portugués europeo
   * puesto hay que leer «Português (Portugal)», porque «Português» a secas es
   * exactamente lo que dice también Brasil y no distinguiría nada. Quien tiene
   * un idioma de una sola norma cae a la fila normal del catálogo.
   */
  const nombreDelIdiomaPuesto =
    varianteDelLocale(locale)?.nombreNativo
    ?? filasDeIdioma().find((f) => f.clave === idioma)?.nombreNativo
    ?? idioma;

  /* La fila marcada. Misma cuenta que en Configuración → Idioma: con el chino
   * o el portugués puestos, las dos filas comparten idioma y hay que comparar
   * la variante o se marcarían las dos. */
  const filaPuesta = (clave: string, idiomaDeLaFila: string) => {
    const variante = varianteDelLocale(locale);
    return variante ? idiomaDeLaFila === idioma && clave === variante.locale : clave === idioma;
  };

  const handleAvatarSelect = (avatarData: {
    type: 'predefined' | 'custom';
    uri?: string;
    avatarId?: string;
  }) => {
    setSelectedAvatarType(avatarData.type);
    if (avatarData.type === 'predefined' && avatarData.avatarId) {
      setSelectedAvatarId(avatarData.avatarId);
      setCustomAvatarUri(null);
    } else if (avatarData.type === 'custom' && avatarData.uri) {
      setCustomAvatarUri(avatarData.uri);
      setSelectedAvatarId('');
    }
  };

  const handleContinue = async () => {
    if (step === 1) {
      // Validar nombre real
      if (!realName.trim()) {
        notify(t('onboarding.nameMissingTitle'), t('onboarding.nameMissing'));
        return;
      }
      if (realName.trim().length < 2) {
        notify(t('onboarding.nameShortTitle'), t('onboarding.nameShort'));
        return;
      }
      // Validar fecha de nacimiento
      if (!birthDay || !birthMonth || !birthYear) {
        notify(t('onboarding.birthMissingTitle'), t('onboarding.birthMissing'));
        return;
      }
      /*
       * EDAD MÍNIMA: 18 (utils/edadMinima.ts). Misma cuenta que las reglas y el
       * servidor, que son quienes de verdad lo impiden; aquí solo se avisa antes.
       */
      const edad = veredictoDeEdad(getBirthDateISO(), Date.now());
      if (edad === 'INVALIDA') {
        notify(t('onboarding.birthInvalidTitle'), t('onboarding.birthInvalid'));
        return;
      }
      if (edad !== 'OK') {
        notify(t('onboarding.underAgeTitle', { edad: EDAD_MINIMA }), t('onboarding.birthDateHint', { edad: EDAD_MINIMA }));
        return;
      }
      /* El género es OPCIONAL (decisión del dueño, 2026-11-27): no se exige para seguir; si no se elige, no se guarda. */
      // Validar país
      if (!selectedCountry) {
        notify(t('onboarding.countryMissingTitle'), t('onboarding.countryMissing'));
        return;
      }
      setStep(2);
    } else if (step === 2) {
      // Guardar perfil completo
      if (!user) return;

      setUploading(true);
      try {
        /*
         * PRIMERO LA CUENTA, DESPUÉS EL PERFIL (edad mínima de Weë, 18).
         *
         * Las reglas solo aceptan la cuenta privada con una fecha de nacimiento
         * de 18+, y una vez guardada no se cambia. Se escribe ANTES que el perfil
         * público para que, si se rechaza, el registro no quede marcado como
         * terminado (`hasCompletedCommunityOnboarding`) sin una edad válida.
         * Sin perfil al que colgarla no hay registro que completar.
         */
        if (!userProfile?.id) throw new Error('onboarding: sin perfil para guardar la cuenta');
        await usersService.guardarDatosPrivados(userProfile.id, {
          realName: realName.trim(),
          birthDate: getBirthDateISO(),
          gender,
        });

        /*
         * LO PÚBLICO Y LO DE LA CUENTA VAN A SITIOS DISTINTOS. `users/{id}` lo
         * lee cualquiera: ahí van el alias, la bio y el avatar. El nombre real,
         * la fecha de nacimiento y el género son de la cuenta y van a
         * `users/{id}/private/account`, que solo lee su dueño. Las reglas ya no
         * dejan escribirlos en el perfil público.
         */
        let updateData: any = {
          displayName: realName.trim(),
          bio: bio.trim(),
          country: selectedCountry?.code || '',
          countryName: selectedCountry?.name || '',
          avatarType: selectedAvatarType,
          hasCompletedCommunityOnboarding: true,
          /*
           * El idioma con el que se termina el registro: el que detectó el
           * aparato, o el que se haya elegido arriba. Se guarda el LOCALE
           * entero —'pt-PT', no 'pt'— porque es lo único que distingue
           * Portugal de Brasil y 繁體 de 简体.
           *
           * Y se guarda aunque nadie lo haya tocado, a propósito: a partir de
           * aquí la cuenta tiene idioma propio y entrar desde otro aparato ya
           * no depende de en qué lengua esté ESE aparato.
           */
          language: locale,
        };

        // Si es avatar personalizado, subir imagen o usar DiceBear URL directo
        if (selectedAvatarType === 'custom' && customAvatarUri) {
          if (isDiceBearUrl(customAvatarUri)) {
            updateData.photoURL = customAvatarUri;
          } else {
            const { fullSize, thumbnail } = await uploadProfileImageFromUri(customAvatarUri, user.uid);
            updateData.photoURL = fullSize;
            updateData.photoURLThumbnail = thumbnail;
          }
        } else {
          // Avatar predefinido
          updateData.avatarId = selectedAvatarId;
        }

        await updateProfile(updateData);

        // Marcar como completado
        setCompleted(true);
        setUploading(false);

        // Esperar un momento para que el estado se propague
        // El MainStackNavigator detectará el cambio y mostrará la app automáticamente
      } catch (error) {
        console.error('Error saving profile:', error);
        notify(t('onboarding.saveFailedTitle'), t('onboarding.saveFailed'));
        setUploading(false);
      }
    }
  };

  const handleBack = () => {
    if (step > 1) {
      setStep(step - 1);
    }
  };

  const renderStepIndicator = () => (
    <View style={styles.stepIndicatorContainer}>
      <View style={styles.stepIndicator}>
        <View style={[
          styles.stepDot,
          { backgroundColor: step >= 1 ? theme.colors.accent : theme.colors.border }
        ]} />
        <View style={[
          styles.stepLine,
          { backgroundColor: step >= 2 ? theme.colors.accent : theme.colors.border }
        ]} />
        <View style={[
          styles.stepDot,
          { backgroundColor: step >= 2 ? theme.colors.accent : theme.colors.border }
        ]} />
      </View>
      <Text style={[styles.stepText, { color: theme.colors.textSecondary }]}>
        {t('onboarding.stepOf', { paso: step, total: 2 })}
      </Text>
    </View>
  );

  const renderStep1 = () => (
    <View style={styles.stepContent}>
      {/* Hero Section */}
      <View style={styles.heroSection}>
        <View style={[styles.iconContainer, { backgroundColor: `${theme.colors.accent}20` }]}>
          <IconoDeTrazo name="sparkles" size={40} color={tinta} />
        </View>
        <Text style={[styles.title, { color: theme.colors.text }]}>
          {t('onboarding.welcome')}
        </Text>
        <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
          {t('onboarding.welcomeSubtitle')}
        </Text>
      </View>

      {/* Nombre (se muestra públicamente) */}
      <View style={styles.inputSection}>
        <Text style={[styles.inputLabel, { color: theme.colors.text }]}>
          {t('onboarding.yourName')}
        </Text>
        <Text style={[styles.inputHint, { color: theme.colors.textSecondary }]}>
          {t('onboarding.yourNameHint')}
        </Text>
        <TextInput
          style={[styles.input, {
            backgroundColor: theme.colors.surface,
            borderColor: 'transparent',
            color: theme.colors.text,
          }]}
          placeholder={t('onboarding.yourNamePlaceholder')}
          placeholderTextColor={theme.colors.textSecondary}
          value={realName}
          onChangeText={setRealName}
          maxLength={maxRealNameLength}
          autoCapitalize="words"
        />
        <Text style={[styles.charCounter, { color: theme.colors.textSecondary }]}>
          {realName.length}/{maxRealNameLength}
        </Text>
      </View>

      {/* Fecha de Nacimiento */}
      <View style={styles.inputSection}>
        <Text style={[styles.inputLabel, { color: theme.colors.text }]}>
          {t('onboarding.birthDate')}
        </Text>
        <Text style={[styles.inputHint, { color: theme.colors.textSecondary }]}>
          {t('onboarding.birthDateHint', { edad: EDAD_MINIMA })}
        </Text>
        <View style={styles.dateSelectorsRow}>
          {ordenDeFecha.map((parte) => {
            const elegido = parte === 'day' ? birthDay : parte === 'month' ? birthMonth : birthYear;
            const texto = parte === 'day' ? birthDay || t('onboarding.birthDay')
              : parte === 'month' ? (birthMonth ? getMonthLabel(birthMonth) : t('onboarding.birthMonth'))
              : birthYear || t('onboarding.birthYear');
            return (
              <TouchableOpacity
                key={parte}
                style={[styles.dateSelector, parte === 'month' && styles.dateSelectorMonth, {
                  backgroundColor: theme.colors.surface,
                  borderColor: 'transparent',
                }]}
                onPress={() => openDateModal(parte)}
              >
                <Text style={[
                  styles.dateSelectorText,
                  { color: elegido ? theme.colors.text : theme.colors.textSecondary }
                ]}>
                  {texto}
                </Text>
                <IconoDeTrazo name="chevron-down" size={16} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Género */}
      <View style={styles.inputSection}>
        <Text style={[styles.inputLabel, { color: theme.colors.text }]}>
          {t('onboarding.genderOptional')}
        </Text>
        <View style={styles.genderContainer}>
          <TouchableOpacity
            style={[
              styles.genderOption,
              {
                backgroundColor: gender === 'male' ? theme.colors.accent : theme.colors.surface,
                borderColor: gender === 'male' ? theme.colors.accent : theme.colors.border,
              }
            ]}
            onPress={() => setGender((v) => (v === 'male' ? null : 'male'))}
          >
            <RellenoDeMarca radio={scale(12)} apagada={gender !== 'male'} />
            <IconoDeTrazo
              name="male"
              size={20}
              color={gender === 'male' ? '#1F2937' : theme.colors.text}
            />
            <Text style={[
              styles.genderText,
              { color: gender === 'male' ? '#1F2937' : theme.colors.text }
            ]}>
              {t('onboarding.genderMale')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.genderOption,
              {
                backgroundColor: gender === 'female' ? theme.colors.accent : theme.colors.surface,
                borderColor: gender === 'female' ? theme.colors.accent : theme.colors.border,
              }
            ]}
            onPress={() => setGender((v) => (v === 'female' ? null : 'female'))}
          >
            <RellenoDeMarca radio={scale(12)} apagada={gender !== 'female'} />
            <IconoDeTrazo
              name="female"
              size={20}
              color={gender === 'female' ? '#1F2937' : theme.colors.text}
            />
            <Text style={[
              styles.genderText,
              { color: gender === 'female' ? '#1F2937' : theme.colors.text }
            ]}>
              {t('onboarding.genderFemale')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.genderOption,
              {
                backgroundColor: gender === 'other' ? theme.colors.accent : theme.colors.surface,
                borderColor: gender === 'other' ? theme.colors.accent : theme.colors.border,
              }
            ]}
            onPress={() => setGender((v) => (v === 'other' ? null : 'other'))}
          >
            <RellenoDeMarca radio={scale(12)} apagada={gender !== 'other'} />
            <IconoDeTrazo
              name="person"
              size={20}
              color={gender === 'other' ? '#1F2937' : theme.colors.text}
            />
            <Text style={[
              styles.genderText,
              { color: gender === 'other' ? '#1F2937' : theme.colors.text }
            ]}>
              {t('onboarding.genderOther')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* País */}
      <View style={styles.inputSection}>
        <Text style={[styles.inputLabel, { color: theme.colors.text }]}>
          {t('onboarding.country')}
        </Text>
        <TouchableOpacity
          style={[styles.countrySelector, {
            backgroundColor: theme.colors.surface,
            borderColor: 'transparent',
          }]}
          onPress={() => {
            setCountrySearch('');
            setShowCountryModal(true);
          }}
        >
          {selectedCountry ? (
            <Text style={[styles.countrySelectorText, { color: theme.colors.text }]}>
              {selectedCountry.flag}  {nombreDelPais(selectedCountry)}
            </Text>
          ) : (
            <Text style={[styles.countrySelectorText, { color: theme.colors.textSecondary }]}>
              {t('onboarding.pickCountry')}
            </Text>
          )}
          <IconoDeTrazo name="chevron-down" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/*
        Idioma. Va debajo del país y NO se deduce de él: alguien en Suiza puede
        querer Weë en italiano y alguien en Brasil en inglés. Son dos preguntas
        distintas y se preguntan por separado.

        Llega ya relleno con lo que pidió el aparato, así que quien no tenga
        nada que corregir no tiene que tocarlo.
      */}
      <View style={styles.inputSection}>
        <Text style={[styles.inputLabel, { color: theme.colors.text }]}>
          {t('language.title')}
        </Text>
        <TouchableOpacity
          style={[styles.countrySelector, {
            backgroundColor: theme.colors.surface,
            borderColor: 'transparent',
          }]}
          onPress={() => setShowLanguageModal(true)}
          accessibilityRole="button"
        >
          <Text style={[styles.countrySelectorText, { color: theme.colors.text }]}>
            {nombreDelIdiomaPuesto}
          </Text>
          <IconoDeTrazo name="chevron-down" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Espacio extra cuando el teclado está abierto */}
      <View style={{ height: scale(100) }} />
    </View>
  );

  const renderStep2 = () => (
    <View style={styles.stepContent}>
      {/* Header */}
      <View style={styles.step2Header}>
        <Text style={[styles.title, { color: theme.colors.text }]}>
          {t('onboarding.customiseProfile')}
        </Text>
        <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
          {t('onboarding.customiseProfileHint')}
        </Text>
      </View>

      {/* Avatar Selection */}
      <View style={styles.avatarSection}>
        <Text style={[styles.sectionLabel, { color: theme.colors.text }]}>
          {t('onboarding.yourAvatar')}
        </Text>
        <View style={styles.avatarPickerContainer}>
          <AvatarPicker
            currentAvatar={customAvatarUri || undefined}
            currentAvatarType={selectedAvatarType}
            currentAvatarId={selectedAvatarId}
            onAvatarSelect={handleAvatarSelect}
            size={100}
          />
        </View>
        <Text style={[styles.avatarHint, { color: theme.colors.textSecondary }]}>
          {t('onboarding.yourAvatarHint')}
        </Text>
      </View>

      {/* Bio Section */}
      <View style={styles.bioSection}>
        <Text style={[styles.sectionLabel, { color: theme.colors.text }]}>
          {t('onboarding.bioLabel')}
        </Text>
        <TextInput
          style={[styles.bioInput, {
            backgroundColor: theme.colors.surface,
            borderColor: 'transparent',
            color: theme.colors.text,
          }]}
          placeholder={t('onboarding.bioPlaceholder')}
          placeholderTextColor={theme.colors.textSecondary}
          value={bio}
          onChangeText={setBio}
          maxLength={maxBioLength}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          scrollEnabled={false}
          onFocus={() => {
            // Scroll hacia abajo cuando el input recibe focus
            setTimeout(() => {
              scrollViewRef.current?.scrollToEnd({ animated: true });
            }, 100);
          }}
        />
        <Text style={[styles.charCounter, { color: theme.colors.textSecondary }]}>
          {bio.length}/{maxBioLength}
        </Text>
      </View>

      {/* Espacio extra cuando el teclado está abierto */}
      <View style={{ height: scale(100) }} />
    </View>
  );

  const renderCurrentStep = () => {
    switch (step) {
      case 1:
        return renderStep1();
      case 2:
        return renderStep2();
      default:
        return renderStep1();
    }
  };

  const getButtonText = () => {
    if (step === 2) return t('onboarding.complete');
    return t('onboarding.continueStep');
  };

  const getButtonIcon = () => {
    if (step === 2) return 'checkmark';
    return 'arrow-forward';
  };

  return (
    <EspacioDeEscritura
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      {isDesktop ? (
        // Desktop Layout - Floating Content
        <View style={styles.desktopWrapper}>
          <ScrollView
            contentContainerStyle={styles.desktopScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Step Indicator */}
            {renderStepIndicator()}

            {/* Content */}
            {renderCurrentStep()}

            {/* Footer Buttons - Inside scroll for desktop */}
            <View style={styles.desktopFooter}>
              {step > 1 && (
                <TouchableOpacity
                  style={[styles.backButton, { borderColor: 'transparent' }]}
                  onPress={handleBack}
                  disabled={uploading}
                >
                  <IconoDireccional name="arrow-back" size={18} color={theme.colors.text} />
                  <Text style={[styles.backButtonText, { color: theme.colors.text }]}>
                    {t('common.back')}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.continueButton, {
                  backgroundColor: completed ? theme.colors.success || '#10b981' : theme.colors.accent,
                }]}
                onPress={handleContinue}
                disabled={uploading || completed}
              >
                <RellenoDeMarca radio={scale(12)} apagada={completed} />
                {uploading ? (
                  <>
                    <ActivityIndicator size="small" color="#1F2937" />
                    <Text style={styles.continueButtonText}>{t('onboarding.saving')}</Text>
                  </>
                ) : completed ? (
                  <>
                    <IconoDeTrazo name="checkmark-circle" size={18} color="white" />
                    <Text style={styles.continueButtonText}>{t('onboarding.completed')}</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.continueButtonText}>
                      {getButtonText()}
                    </Text>
                    <IconoDireccional name={getButtonIcon()} size={18} color="#1F2937" />
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      ) : (
        // Mobile Layout - Full Screen
        <>
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={[styles.scrollContent, {
              paddingTop: insets.top + scale(16),
            }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {/* Step Indicator */}
            {renderStepIndicator()}

            {/* Content */}
            {renderCurrentStep()}
          </ScrollView>

          {/* Footer Buttons */}
          <View style={[styles.footer, {
            backgroundColor: theme.colors.background,
            borderTopColor: 'transparent',
            paddingBottom: Math.max(insets.bottom, scale(16)) + scale(8),
          }]}>
            {step > 1 && (
              <TouchableOpacity
                style={[styles.backButton, { borderColor: 'transparent' }]}
                onPress={handleBack}
                disabled={uploading}
              >
                <IconoDireccional name="arrow-back" size={scale(20)} color={theme.colors.text} />
                <Text style={[styles.backButtonText, { color: theme.colors.text }]}>
                  {t('common.back')}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.continueButton, {
                backgroundColor: completed ? theme.colors.success || '#10b981' : theme.colors.accent,
              }]}
              onPress={handleContinue}
              disabled={uploading || completed}
            >
              <RellenoDeMarca radio={scale(12)} apagada={completed} />
              {uploading ? (
                <>
                  <ActivityIndicator size="small" color="#1F2937" />
                  <Text style={styles.continueButtonText}>{t('onboarding.saving')}</Text>
                </>
              ) : completed ? (
                <>
                  <IconoDeTrazo name="checkmark-circle" size={scale(20)} color="white" />
                  <Text style={styles.continueButtonText}>{t('onboarding.completed')}</Text>
                </>
              ) : (
                <>
                  <Text style={styles.continueButtonText}>
                    {getButtonText()}
                  </Text>
                  <IconoDireccional name={getButtonIcon()} size={scale(20)} color="#1F2937" />
                </>
              )}
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* Modal para selección de fecha */}
      <Modal
        visible={showDateModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDateModal(false)}
      >
        <TouchableOpacity
          style={styles.dateModalOverlay}
          activeOpacity={1}
          onPress={() => setShowDateModal(false)}
        >
          <View style={[styles.dateModalContent, { backgroundColor: theme.colors.surface }]}>
            <View style={[styles.dateModalHeader, { borderBottomColor: 'transparent' }]}>
              <Text style={[styles.dateModalTitle, { color: theme.colors.text }]}>
                {getDateModalTitle()}
              </Text>
              <TouchableOpacity onPress={() => setShowDateModal(false)}>
                <IconoDeTrazo name="close" size={24} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={getDateModalData()}
              keyExtractor={(item) => item.value}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.dateModalItem,
                    { borderBottomColor: 'transparent' }
                  ]}
                  onPress={() => selectDateValue(item.value)}
                >
                  <Text style={[styles.dateModalItemText, { color: theme.colors.text }]}>
                    {item.label}
                  </Text>
                  {((dateModalType === 'day' && birthDay === item.value) ||
                    (dateModalType === 'month' && birthMonth === item.value) ||
                    (dateModalType === 'year' && birthYear === item.value)) && (
                    <IconoDeTrazo name="checkmark" size={20} color={tinta} />
                  )}
                </TouchableOpacity>
              )}
              style={styles.dateModalList}
            />
          </View>
        </TouchableOpacity>
      </Modal>
      {/* Modal para selección de país */}
      <Modal
        visible={showCountryModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCountryModal(false)}
      >
        <EspacioDeEscritura
          style={styles.countryModalOverlay}
        >
          <TouchableOpacity
            style={styles.countryModalDismiss}
            activeOpacity={1}
            onPress={() => setShowCountryModal(false)}
          />
          <View
            style={[styles.countryModalContent, { backgroundColor: theme.colors.surface }]}
            onStartShouldSetResponder={() => true}
          >
            <View style={[styles.dateModalHeader, { borderBottomColor: 'transparent' }]}>
              <Text style={[styles.dateModalTitle, { color: theme.colors.text }]}>
                {t('onboarding.pickCountry')}
              </Text>
              <TouchableOpacity onPress={() => setShowCountryModal(false)}>
                <IconoDeTrazo name="close" size={24} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <View style={[styles.countrySearchContainer, { borderBottomColor: 'transparent' }]}>
              <IconoDeTrazo name="search" size={18} color={theme.colors.textSecondary} />
              <TextInput
                style={[styles.countrySearchInput, { color: theme.colors.text }]}
                placeholder={t('onboarding.searchCountry')}
                placeholderTextColor={theme.colors.textSecondary}
                value={countrySearch}
                onChangeText={setCountrySearch}
                autoFocus
              />
              {countrySearch.length > 0 && (
                <TouchableOpacity onPress={() => setCountrySearch('')}>
                  <IconoDeTrazo name="close-circle" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>
            <FlatList
              data={filteredCountries}
              keyExtractor={(item) => item.code}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.dateModalItem, { borderBottomColor: 'transparent' }]}
                  onPress={() => {
                    setSelectedCountry(item);
                    setShowCountryModal(false);
                  }}
                >
                  <Text style={[styles.dateModalItemText, { color: theme.colors.text }]}>
                    {item.flag}  {nombreDelPais(item)}
                  </Text>
                  {selectedCountry?.code === item.code && (
                    <IconoDeTrazo name="checkmark" size={20} color={tinta} />
                  )}
                </TouchableOpacity>
              )}
              style={styles.dateModalList}
              keyboardShouldPersistTaps="handled"
            />
          </View>
        </EspacioDeEscritura>
      </Modal>

      {/*
        LA LISTA DE IDIOMAS DEL REGISTRO.

        Es la misma lista que Configuración → Idioma, salida de la misma
        función: `filasDeIdioma()`. No hay aquí un segundo catálogo ni una
        segunda idea de cuántos idiomas hay, y por eso el día que entre el
        japonés aparece en los dos sitios sin tocar ninguno de los dos.

        Lo que cambia es la forma, no el contenido: allí es una pantalla con su
        cabecera y aquí una hoja, como el país y la fecha de esta misma
        pantalla. Y sin buscador, porque son once filas y no doscientas.

        Al tocar se cambia EN EL ACTO. El resto del registro sigue en el idioma
        recién elegido, que es la única forma de que alguien pueda comprobar
        que eligió bien. Al terminar, ese locale se guarda en su perfil.
      */}
      <Modal
        visible={showLanguageModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLanguageModal(false)}
      >
        <EspacioDeEscritura style={styles.countryModalOverlay}>
          <TouchableOpacity
            style={styles.countryModalDismiss}
            activeOpacity={1}
            onPress={() => setShowLanguageModal(false)}
          />
          <View
            style={[styles.countryModalContent, { backgroundColor: theme.colors.surface }]}
            onStartShouldSetResponder={() => true}
          >
            <View style={[styles.dateModalHeader, { borderBottomColor: 'transparent' }]}>
              <Text style={[styles.dateModalTitle, { color: theme.colors.text }]}>
                {t('language.title')}
              </Text>
              <TouchableOpacity onPress={() => setShowLanguageModal(false)}>
                <IconoDeTrazo name="close" size={24} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={filasDeIdioma()}
              keyExtractor={(item) => item.clave}
              renderItem={({ item }) => {
                const puesta = filaPuesta(item.clave, item.idioma);
                return (
                  <TouchableOpacity
                    style={[styles.dateModalItem, { borderBottomColor: 'transparent' }]}
                    onPress={() => {
                      cambiarIdioma(item.clave);
                      setShowLanguageModal(false);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: puesta }}
                    accessibilityLabel={item.nombreNativo}
                  >
                    <Text style={[styles.dateModalItemText, { color: theme.colors.text }]}>
                      {item.nombreNativo}
                    </Text>
                    {puesta && (
                      <IconoDeTrazo name="checkmark" size={20} color={tinta} />
                    )}
                  </TouchableOpacity>
                );
              }}
              style={styles.dateModalList}
              keyboardShouldPersistTaps="handled"
            />
          </View>
        </EspacioDeEscritura>
      </Modal>
    </EspacioDeEscritura>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  // Desktop Styles
  desktopWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: scale(20),
    paddingHorizontal: scale(20),
  },
  desktopScrollContent: {
    flexGrow: 1,
    maxWidth: scale(480),
    width: '100%',
    paddingBottom: scale(20),
  },
  desktopFooter: {
    flexDirection: 'row',
    paddingHorizontal: 0,
    paddingTop: scale(24),
    gap: scale(12),
  },
  // Mobile Styles
  scrollContent: {
    flexGrow: 1,
    paddingBottom: Platform.OS === 'android' ? scale(200) : scale(120),
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  stepIndicatorContainer: {
    alignItems: 'center',
    paddingVertical: scale(16),
    paddingHorizontal: 0,
  },
  stepIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: scale(6),
  },
  stepDot: {
    width: scale(10),
    height: scale(10),
    borderRadius: scale(5),
  },
  stepLine: {
    width: scale(50),
    height: scale(2),
    marginHorizontal: scale(6),
  },
  stepText: {
    fontSize: scale(11),
    fontWeight: '500',
  },
  stepContent: {
    paddingHorizontal: scale(20),
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: scale(24),
  },
  iconContainer: {
    width: scale(72),
    height: scale(72),
    borderRadius: scale(36),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: scale(16),
  },
  title: {
    fontSize: scale(24),
    fontWeight: 'bold',
    marginBottom: scale(6),
    textAlign: 'center',
  },
  subtitle: {
    fontSize: scale(14),
    lineHeight: scale(20),
    textAlign: 'center',
    paddingHorizontal: scale(12),
  },
  featuresContainer: {
    marginBottom: scale(24),
    gap: scale(12),
  },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(10),
  },
  featureIcon: {
    width: scale(36),
    height: scale(36),
    borderRadius: scale(18),
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: {
    fontSize: scale(14),
    flex: 1,
  },
  inputSection: {
    marginBottom: scale(20),
  },
  inputLabel: {
    fontSize: scale(16),
    fontWeight: '600',
    marginBottom: scale(6),
  },
  inputHint: {
    fontSize: scale(13),
    marginBottom: scale(10),
    lineHeight: scale(18),
  },
  input: {
    borderWidth: scale(1),
    borderRadius: scale(12),
    padding: scale(14),
    fontSize: scale(15),
  },
  charCounter: {
    fontSize: scale(12),
    textAlign: 'right',
    marginTop: scale(4),
  },
  dateSelectorsRow: {
    flexDirection: 'row',
    gap: scale(10),
  },
  dateSelector: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: scale(14),
    paddingHorizontal: scale(12),
    borderRadius: scale(12),
    borderWidth: scale(1),
  },
  dateSelectorMonth: {
    flex: 1.5,
  },
  dateSelectorText: {
    fontSize: scale(14),
  },
  dateModalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  dateModalContent: {
    borderTopLeftRadius: scale(16),
    borderTopRightRadius: scale(16),
    maxHeight: '60%',
  },
  dateModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: scale(16),
    paddingVertical: scale(14),
  },
  dateModalTitle: {
    fontSize: scale(16),
    fontWeight: '600',
  },
  dateModalList: {
    paddingBottom: scale(20),
  },
  dateModalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: scale(14),
    paddingHorizontal: scale(16),
  },
  dateModalItemText: {
    fontSize: scale(15),
  },
  genderContainer: {
    flexDirection: 'row',
    gap: scale(10),
  },
  genderOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: scale(12),
    borderRadius: scale(12),
    borderWidth: scale(1),
    gap: scale(6),
  },
  genderText: {
    fontSize: scale(14),
    fontWeight: '500',
  },
  step2Header: {
    marginBottom: scale(24),
    alignItems: 'center',
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: scale(24),
  },
  sectionLabel: {
    fontSize: scale(15),
    fontWeight: '600',
    marginBottom: scale(12),
  },
  avatarPickerContainer: {
    marginBottom: scale(10),
  },
  avatarHint: {
    fontSize: scale(12),
    textAlign: 'center',
    paddingHorizontal: scale(24),
  },
  bioSection: {
    marginBottom: scale(20),
  },
  bioInput: {
    borderWidth: scale(1),
    borderRadius: scale(12),
    padding: scale(14),
    fontSize: scale(14),
    minHeight: scale(90),
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    paddingHorizontal: scale(20),
    paddingTop: scale(16),
    gap: scale(12),
    maxWidth: 500,
    alignSelf: 'center',
    width: '100%',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: scale(14),
    paddingHorizontal: scale(18),
    borderRadius: scale(12),
    borderWidth: scale(1),
    gap: scale(6),
  },
  backButtonText: {
    fontSize: scale(15),
    fontWeight: '600',
  },
  continueButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: scale(14),
    paddingHorizontal: scale(20),
    borderRadius: scale(12),
    gap: scale(6),
  },
  continueButtonText: {
    color: '#1F2937',
    fontSize: scale(15),
    fontWeight: '600',
  },
  countrySelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: scale(14),
    paddingHorizontal: scale(14),
    borderRadius: scale(12),
    borderWidth: scale(1),
  },
  countrySelectorText: {
    fontSize: scale(15),
  },
  /*
   * EN LA WEB, LA HOJA DE PAÍSES SE ABRE ARRIBA (2026-11-05). En el navegador del teléfono el teclado no avisa a la
   * página (no hay eventos de Keyboard) y tapaba la lista: se escribía el país y no se podía elegir. Arriba, la
   * búsqueda y los resultados quedan siempre por encima del teclado. En la app nativa sigue abriéndose desde abajo.
   */
  countryModalOverlay: {
    flex: 1,
    /* El velo que cierra va antes que la hoja en el JSX: en la web se invierte el orden para que la hoja quede arriba. */
    flexDirection: Platform.OS === 'web' ? 'column-reverse' : 'column',
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  countryModalDismiss: {
    flex: 1,
  },
  countryModalContent: Platform.OS === 'web'
    ? { borderBottomLeftRadius: scale(16), borderBottomRightRadius: scale(16), maxHeight: '50%' }
    : { borderTopLeftRadius: scale(16), borderTopRightRadius: scale(16), maxHeight: '70%' },
  countrySearchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: scale(16),
    paddingVertical: scale(10),
    gap: scale(8),
  },
  countrySearchInput: {
    flex: 1,
    fontSize: scale(15),
    paddingVertical: scale(4),
  },
});

export default OnboardingScreen;

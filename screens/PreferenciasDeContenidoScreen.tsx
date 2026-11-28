import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../contexts/ThemeContext';
import { useIdioma } from '../contexts/IdiomaContext';
import { useResponsive } from '../hooks/useResponsive';
import { useDireccion } from '../hooks/useDireccion';
import { usePreferenciasDeContenido } from '../hooks/usePreferenciasDeContenido';
import IconoDireccional from '../components/IconoDireccional';
import EspacioDeEscritura from '../components/EspacioDeEscritura';
import { RellenoDeMarca } from '../components/GradienteDeMarca';
import { MARCA } from '../constants/marca';
import { SECCIONES_VISIBLES, GRUPOS_DE_SECCIONES, SeccionVisible } from '../constants/motoresDeContenido';
import { NIVELES, NivelDeSeccion, nivelDe } from '../utils/preferenciasDeContenido';
import { SPACING, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../constants/design';
import { scale } from '../utils/scale';
import { COUNTRIES } from '../data/countries';
import { nombreDeLaRegion } from '../i18n/formato';

const CLAVE_DEL_NIVEL: Record<NivelDeSeccion, string> = { mas: 'weels.motorPrefMas', normal: 'weels.motorPrefNormal', ninguna: 'weels.motorPrefNinguna' };

/**
 * «TUS SECCIONES» (2026-11-27): la persona elige, sección por sección, si quiere ver MÁS, lo NORMAL o NADA de los
 * titulares de los motores de contenido. Es lo único que se decide sobre los titulares: no se moderan (decisión del
 * dueño). Se guarda en su cuenta y vale con sus dos caras.
 */
const PreferenciasDeContenidoScreen: React.FC = () => {
  const { theme } = useTheme();
  const { t, locale } = useIdioma();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useResponsive();
  const dir = useDireccion();
  const navigation = useNavigation<any>();
  const { prefs, cambiar, conSesion, pais, paisElegido, cambiarPais } = usePreferenciasDeContenido();
  const [eligiendo, setEligiendo] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  /* Los países con su nombre en el idioma de quien mira (Intl.DisplayNames, i18n/formato.ts) y su bandera. */
  const paises = useMemo(() => COUNTRIES.map((c) => ({ code: c.code, flag: c.flag, nombre: nombreDeLaRegion(c.code, locale) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, locale)), [locale]);
  const normal = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const filtrados = useMemo(() => (busqueda.trim() ? paises.filter((c) => normal(c.nombre).includes(normal(busqueda)) || c.code === busqueda.trim().toUpperCase()) : paises).slice(0, 40), [busqueda, paises]);
  const actual = pais ? paises.find((c) => c.code === pais) : undefined;
  const tinta = theme.colors.text;

  return (
    <EspacioDeEscritura style={[styles.contenedor, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.cabecera, dir.contenedor, { paddingTop: isDesktop ? SPACING.md : insets.top + SPACING.sm }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.atras} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <IconoDireccional name="arrow-back" size={scale(24)} color={tinta} />
        </TouchableOpacity>
        <Text style={[styles.titulo, { color: tinta }]} numberOfLines={1} accessibilityRole="header">{t('weels.motorPrefTitulo')}</Text>
        <View style={styles.atras} />
      </View>
      <ScrollView contentContainerStyle={styles.lista}>
        <Text style={[styles.intro, { color: theme.colors.textSecondary }, dir.texto]}>{t('weels.motorPrefIntro')}</Text>
        {!conSesion ? <Text style={[styles.intro, { color: theme.colors.textSecondary }, dir.texto]}>{t('weels.motorPrefSinSesion')}</Text> : null}

        {/* TITULARES POR ZONA (2026-11-27): de qué país son las noticias locales. Sale de la región del teléfono; se puede cambiar. */}
        <View style={[styles.zona, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
          <Text style={[styles.zonaTitulo, { color: tinta }, dir.texto]}>{t('weels.motorPaisTitulo')}</Text>
          <View style={[styles.fila, dir.contenedor, { borderBottomWidth: 0 }]}>
            <Text style={styles.emoji} accessibilityElementsHidden importantForAccessibility="no">{actual?.flag ?? '🌍'}</Text>
            <View style={styles.flexNombre}>
              <Text style={[styles.nombre, { color: tinta }, dir.texto]} numberOfLines={1}>{actual?.nombre ?? t('weels.motorPaisTodos')}</Text>
              <Text style={[styles.intro, { color: theme.colors.textSecondary, marginBottom: 0 }, dir.texto]} numberOfLines={2}>{paisElegido ? t('weels.motorPaisElegido') : t('weels.motorPaisAuto')}</Text>
            </View>
            <TouchableOpacity disabled={!conSesion} onPress={() => setEligiendo((v) => !v)} accessibilityRole="button" style={[styles.opcion, { borderColor: theme.colors.border }]}>
              <Text style={[styles.opcionTexto, { color: tinta }]} numberOfLines={1}>{t('weels.motorPaisCambiar')}</Text>
            </TouchableOpacity>
          </View>
          {eligiendo ? (
            <View style={styles.selector}>
              <TextInput value={busqueda} onChangeText={setBusqueda} placeholder={t('weels.motorPaisBuscar')} placeholderTextColor={theme.colors.textSecondary}
                style={[styles.buscador, { color: tinta, borderColor: theme.colors.border }, dir.texto]} accessibilityLabel={t('weels.motorPaisBuscar')} />
              {paisElegido ? (
                <TouchableOpacity onPress={() => { cambiarPais(null).catch(() => undefined); setEligiendo(false); }} accessibilityRole="button" style={styles.paisFila}>
                  <Text style={[styles.nombre, { color: tinta }, dir.texto]}>{t('weels.motorPaisVolverAuto')}</Text>
                </TouchableOpacity>
              ) : null}
              {filtrados.map((c) => (
                <TouchableOpacity key={c.code} onPress={() => { cambiarPais(c.code).catch(() => undefined); setEligiendo(false); setBusqueda(''); }} accessibilityRole="button" style={[styles.paisFila, dir.contenedor]}>
                  <Text style={styles.emoji} accessibilityElementsHidden importantForAccessibility="no">{c.flag}</Text>
                  <Text style={[styles.nombre, { color: tinta }, dir.texto]} numberOfLines={1}>{c.nombre}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </View>
        {/* Región común (leyes de UX §2.12, 2026-11-27): seis grupos con su cabecera en vez de 32 filas seguidas. */}
        {GRUPOS_DE_SECCIONES.map((g) => (
          <View key={g.id} style={styles.grupo}>
            <Text style={[styles.grupoTitulo, { color: theme.colors.textSecondary }, dir.texto]} accessibilityRole="header">{t(g.clave)}</Text>
            {g.secciones.map((id) => SECCIONES_VISIBLES.find((x) => x.id === id)).filter((s): s is SeccionVisible => !!s).map((s) => {
          const nivel = nivelDe(prefs, s.id);
          const nombre = t('weels.motorCuenta', { seccion: t(s.clave) });
          return (
            <View key={s.id} style={[styles.fila, dir.contenedor, { borderBottomColor: theme.colors.border }]}>
              <Text style={styles.emoji} accessibilityElementsHidden importantForAccessibility="no">{s.emoji}</Text>
              <Text style={[styles.nombre, { color: tinta }, dir.texto]} numberOfLines={2}>{nombre}</Text>
              <View style={[styles.opciones, dir.contenedor]} accessibilityRole="radiogroup" accessibilityLabel={nombre}>
                {NIVELES.map((n) => {
                  const puesta = n === nivel;
                  return (
                    <TouchableOpacity
                      key={n}
                      disabled={!conSesion}
                      onPress={() => { cambiar(s.id, n).catch(() => undefined); }}
                      accessibilityRole="radio"
                      accessibilityLabel={t(CLAVE_DEL_NIVEL[n])}
                      accessibilityState={{ checked: puesta, disabled: !conSesion }}
                      style={[styles.opcion, { borderColor: puesta ? MARCA.primario : theme.colors.border, backgroundColor: puesta ? MARCA.primario : 'transparent' }]}
                    >
                      {puesta && <RellenoDeMarca radio={BORDER_RADIUS.full} />}
                      <Text style={[styles.opcionTexto, { color: puesta ? MARCA.sobrePrimario : tinta }]} numberOfLines={1}>{t(CLAVE_DEL_NIVEL[n])}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        })}
          </View>
        ))}
      </ScrollView>
    </EspacioDeEscritura>
  );
};

const styles = StyleSheet.create({
  contenedor: { flex: 1 },
  cabecera: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingBottom: SPACING.sm },
  atras: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  titulo: { flex: 1, textAlign: 'center', fontSize: FONT_SIZE.lg, fontWeight: FONT_WEIGHT.semibold },
  lista: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: SPACING.md, paddingBottom: SPACING.xl },
  intro: { fontSize: FONT_SIZE.sm, marginBottom: SPACING.md },
  fila: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth, flexWrap: 'wrap' },
  emoji: { fontSize: 20, width: 28, textAlign: 'center' },
  zona: { borderWidth: StyleSheet.hairlineWidth, borderRadius: BORDER_RADIUS.lg, padding: SPACING.md, marginBottom: SPACING.md },
  zonaTitulo: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold, marginBottom: SPACING.xs },
  flexNombre: { flex: 1, minWidth: 0 },
  selector: { gap: SPACING.xs, marginTop: SPACING.sm },
  buscador: { borderWidth: 1, borderRadius: BORDER_RADIUS.md, paddingHorizontal: SPACING.md, minHeight: 44, fontSize: FONT_SIZE.md },
  paisFila: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 44 },
  nombre: { flex: 1, minWidth: 120, fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.medium },
  opciones: { flexDirection: 'row', gap: SPACING.xs },
  opcion: { paddingHorizontal: SPACING.sm, minHeight: 36, borderRadius: BORDER_RADIUS.full, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  opcionTexto: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
  grupo: { marginTop: SPACING.md },
  grupoTitulo: { fontSize: FONT_SIZE.xs, fontWeight: FONT_WEIGHT.semibold, letterSpacing: 0.6, marginBottom: SPACING.xs },
});

export default PreferenciasDeContenidoScreen;

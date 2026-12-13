import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useIdioma, useT } from '../../contexts/IdiomaContext';
import { enMayusculas } from '../../i18n/caja';
import { useDireccion } from '../../hooks/useDireccion';
import { FONT_WEIGHT } from '../../constants/design';
import { MARCA } from '../../constants/marca';
import { RellenoDeMarca } from '../GradienteDeMarca';
import type { Sugerencia } from '../../utils/sugerencias';

/**
 * «SUGERENCIAS PARA TI» (cabezal A, decisión del dueño del 2026-11-29).
 *
 * Un carrusel de 3-5 tarjetas que el muro intercala cada ~15 publicaciones, como mucho 2 por sesión
 * (utils/intercalarMuro.ts). Qué entra y qué no lo decide utils/sugerencias.ts con las reglas de privacidad: solo la
 * actividad de la cara puesta, nunca tus otras caras, nada cruzado Real↔Weë y motivos temáticos (nunca «porque sigues
 * a…»). La ✕ de cada tarjeta es «No me interesa»: esa sugerencia no vuelve en 90 días para esta cara.
 *
 * Tocar la tarjeta abre el perfil o la Página: ahí están Conectar, Seguir y todo lo demás de siempre.
 */
interface Props {
  sugerencias: Sugerencia[];
  nombresDeComunidades: Record<string, string>;
  onAbrir: (s: Sugerencia) => void;
  onDescartar: (s: Sugerencia) => void;
}

const CarruselDeSugerencias: React.FC<Props> = ({ sugerencias, nombresDeComunidades, onAbrir, onDescartar }) => {
  const { theme } = useTheme();
  const t = useT();
  const { locale } = useIdioma();
  const dir = useDireccion();
  if (sugerencias.length === 0) return null;

  const motivo = (s: Sugerencia): string => {
    if (s.motivo.clave === 'home.suggestionPopularIn') {
      const nombre = nombresDeComunidades[s.motivo.comunidad];
      return nombre ? t('home.suggestionPopularIn', { comunidad: nombre }) : t('home.suggestionNewOnWee');
    }
    return t(s.motivo.clave);
  };

  return (
    <View style={[styles.bloque, { backgroundColor: theme.dark ? theme.colors.card : theme.colors.surface, borderColor: theme.colors.border }]}>
      <Text style={[styles.titulo, dir.texto, { color: theme.colors.text }]} accessibilityRole="header">{t('home.suggestionsTitle')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carril} style={dir.contenedor}>
        {sugerencias.map((s) => (
          <View key={s.id} style={[styles.tarjeta, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <TouchableOpacity
              onPress={() => onDescartar(s)}
              style={styles.cerrar}
              accessibilityRole="button"
              accessibilityLabel={t('home.notInterestedIn', { nombre: s.nombre })}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={16} color={theme.colors.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => onAbrir(s)} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`${s.nombre}, ${motivo(s)}`} style={styles.cuerpo}>
              <View style={[styles.foto, s.clase === 'pagina' ? styles.fotoPagina : s.tipo === 'wee' ? styles.fotoWee : null, { backgroundColor: MARCA.velo(0.25) }]}>
                {s.foto ? (
                  <Image source={{ uri: s.foto }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
                ) : (
                  <Text style={[styles.inicial, { color: theme.colors.text }]}>{enMayusculas(s.nombre.slice(0, 1), locale)}</Text>
                )}
              </View>
              <Text style={[styles.nombre, { color: theme.colors.text }]} numberOfLines={1}>{s.nombre}</Text>
              {s.clase === 'pagina' ? (
                <View style={[styles.insignia, { backgroundColor: theme.colors.interactionSoft }]}>
                  <Text style={[styles.insigniaTexto, { color: theme.dark ? theme.colors.interaction : MARCA.primarioTexto }]}>{t('home.suggestionPage')}</Text>
                </View>
              ) : null}
              {s.clase !== 'pagina' ? <Text style={[styles.motivo, { color: theme.colors.textSecondary }]} numberOfLines={2}>{motivo(s)}</Text> : <View style={styles.motivoVacio} />}
              <View style={styles.boton}>
                <RellenoDeMarca radio={999} />
                <Text style={[styles.botonTexto, { color: MARCA.sobrePrimario }]}>{t('home.suggestionView')}</Text>
              </View>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  bloque: { paddingTop: 14, paddingBottom: 16, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, marginVertical: 8 },
  titulo: { fontSize: 15, fontWeight: FONT_WEIGHT.semibold, paddingHorizontal: 16, paddingBottom: 10 },
  carril: { paddingHorizontal: 16, gap: 10 },
  tarjeta: { width: 150, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cerrar: { position: 'absolute', top: 6, end: 6, width: 24, height: 24, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  cuerpo: { alignItems: 'center', paddingTop: 14, paddingHorizontal: 10, paddingBottom: 12, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : {}) },
  foto: { width: 60, height: 60, borderRadius: 30, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  /* La forma dice qué es: círculo = Perfil Real, cuadrado redondeado = Perfil Weë (como en el ☰), y la Página más cuadrada. */
  fotoWee: { borderRadius: 12 },
  fotoPagina: { borderRadius: 14 },
  inicial: { fontSize: 22, fontWeight: FONT_WEIGHT.bold },
  nombre: { fontSize: 14, fontWeight: FONT_WEIGHT.semibold, maxWidth: '100%' },
  insignia: { marginTop: 4, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 999 },
  insigniaTexto: { fontSize: 10, fontWeight: FONT_WEIGHT.semibold },
  motivo: { fontSize: 11, lineHeight: 14, textAlign: 'center', marginTop: 5, minHeight: 28 },
  motivoVacio: { height: 12 },
  boton: { marginTop: 10, height: 32, alignSelf: 'stretch', borderRadius: 999, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  botonTexto: { fontSize: 13, fontWeight: FONT_WEIGHT.semibold },
});

export default CarruselDeSugerencias;

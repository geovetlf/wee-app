import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useT } from '../../contexts/IdiomaContext';
import { useDireccion } from '../../hooks/useDireccion';
import { Post } from '../../services/firestoreService';
import { cloudinaryVideoThumb } from '../../services/cloudinaryService';
import { FONT_WEIGHT } from '../../constants/design';
import { MARCA } from '../../constants/marca';

/**
 * LA FILA DE WEËLS DENTRO DEL MURO (cabezal A, decisión del dueño del 2026-11-29).
 *
 * Va intercalada cada ~10 publicaciones (utils/intercalarMuro.ts) y nunca pegada a un titular. Son PORTADAS FIJAS: aquí
 * no se monta ningún vídeo, así que no gasta datos ni batería al pasar; el vídeo empieza solo al tocar, en el visor de
 * siempre. Es la misma puerta que la pestaña Weëls de la barra inferior, asomada al muro.
 */
interface Props {
  weels: Post[];
  onAbrir: (desde?: Post) => void;
}

const FilaDeWeels: React.FC<Props> = ({ weels, onAbrir }) => {
  const { theme } = useTheme();
  const t = useT();
  const dir = useDireccion();
  const [rotas, setRotas] = useState<Record<string, boolean>>({});
  if (weels.length === 0) return null;
  return (
    <View style={styles.fila}>
      <View style={[styles.cabecera, dir.contenedor]}>
        <View style={[styles.titulo, dir.contenedor]}>
          <Ionicons name="play-circle-outline" size={18} color={theme.colors.text} />
          <Text style={[styles.tituloTexto, { color: theme.colors.text }]}>{t('menu.weels')}</Text>
        </View>
        <TouchableOpacity onPress={() => onAbrir()} accessibilityRole="button" accessibilityLabel={t('weels.open')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={[styles.verTodos, { color: theme.dark ? theme.colors.interaction : MARCA.primarioTexto }]}>{t('home.seeAll')}</Text>
        </TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carril} style={dir.contenedor}>
        {weels.slice(0, 8).map((post) => {
          const guardada = post.imageUrlsThumbnails?.[0] || post.imageUrls?.[0];
          const propuesta = guardada || (post.videoUrl && post.videoUrl.includes('cloudinary.com') ? cloudinaryVideoThumb(post.videoUrl, 300) : null);
          const portada = propuesta && !rotas[post.id ?? ''] ? propuesta : null;
          return (
            <TouchableOpacity
              key={post.id}
              style={[styles.tarjeta, { backgroundColor: theme.colors.surface }]}
              onPress={() => onAbrir(post)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={t('weels.open')}
            >
              {portada ? (
                <Image source={{ uri: portada }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" onError={() => setRotas((r) => ({ ...r, [post.id ?? '']: true }))} />
              ) : (
                <LinearGradient colors={['#6B7280', '#1F2937', '#0A0A0A']} style={StyleSheet.absoluteFill} start={{ x: 0.2, y: 0 }} end={{ x: 1, y: 1 }} />
              )}
              <View style={styles.play}>
                <Ionicons name="play" size={14} color="#FFFFFF" />
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  fila: { paddingTop: 14, paddingBottom: 16 },
  cabecera: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 10 },
  titulo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tituloTexto: { fontSize: 15, fontWeight: FONT_WEIGHT.semibold },
  verTodos: { fontSize: 13, fontWeight: FONT_WEIGHT.semibold },
  carril: { paddingHorizontal: 16, gap: 8 },
  /* 9:16 aproximado, como el visor: 112 × 200. */
  tarjeta: { width: 112, height: 200, borderRadius: 12, overflow: 'hidden', ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : {}) },
  play: { position: 'absolute', top: 8, left: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
});

export default FilaDeWeels;

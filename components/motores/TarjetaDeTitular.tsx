import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Linking } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useIdioma } from '../../contexts/IdiomaContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useDireccion } from '../../hooks/useDireccion';
import { IconoWee } from '../icons/IconoWee';
import { Post, postsService } from '../../services/firestoreService';
import { cloudinaryVideoThumb } from '../../services/cloudinaryService';
import { seccionVisible, WEELS_SOBRE_ESTO } from '../../constants/motoresDeContenido';
import { navegarEnLaRaiz } from '../../navigation/refNavegacion';
import { SPACING, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../../constants/design';

/**
 * EL TITULAR DE UN MOTOR DE CONTENIDO (2026-11-26; plan en _simulacion-adopcion-2026-11-26/PLAN-MOTORES-DE-CONTENIDO.md).
 *
 * Una cuenta oficial de Weë («Weë Gaming», «Weë Mundo»…) publica SOLO el titular, el medio y el enlace. Esta tarjeta:
 *   · lo enseña con su sección y la etiqueta de cuenta oficial (nunca como si fuera una persona);
 *   · abre la fuente original al tocar el titular (solo https);
 *   · invita a la conversación DENTRO de Weë: «Haz tu Weël sobre esto» abre el compositor de Weëls con `respondeA`;
 *   · enseña debajo los Weëls de la gente sobre esa noticia («Weëls sobre esto»).
 * La simulación de adopción dice que esto último es lo que hace que los titulares sumen en vez de restar.
 * El titular es contenido del medio y no se traduce; lo que se traduce es la interfaz.
 */
export const TarjetaDeTitular: React.FC<{ post: Post; enMuro?: boolean }> = ({ post, enMuro }) => {
  const { t } = useIdioma();
  const { theme } = useTheme();
  const dir = useDireccion();
  const navigation = useNavigation<any>();
  const seccion = seccionVisible(post.motor?.seccion);
  const enlace = post.enlace;
  const [weels, setWeels] = useState<Post[]>([]);
  const [rotas, setRotas] = useState<Record<string, boolean>>({});

  /* Se recargan al volver a la pantalla: si la persona acaba de publicar su Weël, aparece. */
  useFocusEffect(useCallback(() => {
    let vivo = true;
    if (post.id) postsService.getWeelsSobre(post.id, WEELS_SOBRE_ESTO).then((r) => { if (vivo) setWeels(r.filter((p) => p.isWeel && p.videoUrl)); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [post.id]));
  useEffect(() => { setRotas({}); }, [post.id]);

  const abrirFuente = () => {
    if (enlace?.url && /^https:\/\//i.test(enlace.url)) Linking.openURL(enlace.url).catch(() => undefined);
  };
  /*
   * En la RAÍZ: dentro del feed, «Create» es también la pestaña del + (un marcador vacío) y ganaría la más cercana.
   * Si la raíz no está lista, el navegador de siempre.
   */
  const hacerWeel = () => {
    const params = { kind: 'weel', respondeA: { postId: post.id, titular: post.content } };
    if (!navegarEnLaRaiz('Create', params)) navigation.navigate('Create', params);
  };
  const abrirWeel = (inicial: Post) => navigation.navigate('Reels', { initialPost: inicial, initialVideoPosts: weels });

  const nombreSeccion = seccion ? t(seccion.clave) : '';
  return (
    <View style={[styles.tarjeta, enMuro ? styles.enMuro : { backgroundColor: theme.colors.card }, { borderColor: theme.colors.border }]}>
      <View style={[styles.cabecera, dir.contenedor]}>
        <View style={[styles.insignia, { backgroundColor: theme.colors.surface }]}>
          <Text style={styles.emoji} accessibilityElementsHidden importantForAccessibility="no">{seccion?.emoji ?? '🌍'}</Text>
        </View>
        <View style={styles.flex}>
          {/* «Weë» es marca: va tal cual; el nombre de la sección, traducido. */}
          <Text style={[styles.cuenta, { color: theme.colors.text }, dir.texto]} numberOfLines={1}>{t('weels.motorCuenta', { seccion: nombreSeccion })}</Text>
          <Text style={[styles.oficial, { color: theme.colors.textSecondary }, dir.texto]} numberOfLines={1}>{t('weels.motorOficial')}</Text>
        </View>
        {/* Tus secciones: más, normal o nada de cada una (no se moderan los titulares; se eligen). */}
        <TouchableOpacity onPress={() => { if (!navegarEnLaRaiz('PreferenciasDeContenido')) navigation.navigate('PreferenciasDeContenido'); }} accessibilityRole="button" accessibilityLabel={t('weels.motorPrefAjustar')} hitSlop={8} style={styles.ajustar}>
          <IconoWee name="engranaje" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <TouchableOpacity onPress={abrirFuente} activeOpacity={0.75} accessibilityRole="link" accessibilityHint={t('weels.motorAbrir', { medio: enlace?.fuente ?? '' })}>
        <Text style={[styles.titular, { color: theme.colors.text }, dir.texto]}>{post.content}</Text>
        <View style={[styles.fuente, dir.contenedor]}>
          <Text style={[styles.medio, { color: theme.colors.textSecondary }, dir.texto]} numberOfLines={1}>
            {enlace?.fuente}{enlace?.dominio ? ` · ${enlace.dominio}` : ''}
          </Text>
          <IconoWee name="enlace" size={16} color={theme.colors.textSecondary} />
        </View>
      </TouchableOpacity>

      <TouchableOpacity onPress={hacerWeel} activeOpacity={0.85} accessibilityRole="button" style={styles.botonEnvoltura}>
        <LinearGradient colors={['#F5B731', '#F59E0B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.boton, dir.contenedor]}>
          <IconoWee name="weels" size={20} color="#0A0A0A" />
          <Text style={styles.botonTexto} numberOfLines={1}>{t('weels.motorHazTuWeel')}</Text>
        </LinearGradient>
      </TouchableOpacity>

      {weels.length > 0 ? (
        <View style={styles.weels}>
          <Text style={[styles.weelsTitulo, { color: theme.colors.text }, dir.texto]}>{t('weels.motorWeelsSobreEsto', { cuantos: weels.length })}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fila}>
            {weels.map((w) => {
              const propuesta = w.imageUrlsThumbnails?.[0] || (w.videoUrl && w.videoUrl.includes('cloudinary.com') ? cloudinaryVideoThumb(w.videoUrl, 300) : null);
              const miniatura = propuesta && !rotas[w.id ?? ''] ? propuesta : null;
              return (
                <TouchableOpacity key={w.id} onPress={() => abrirWeel(w)} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={t('weels.open')} style={styles.miniatura}>
                  {miniatura ? (
                    <Image source={{ uri: miniatura }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" onError={() => setRotas((r) => ({ ...r, [w.id ?? '']: true }))} />
                  ) : (
                    <LinearGradient colors={['#6B7280', '#1F2937', '#0A0A0A']} style={StyleSheet.absoluteFill} />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  tarjeta: { padding: SPACING.md, gap: SPACING.sm, borderRadius: BORDER_RADIUS.lg, borderWidth: StyleSheet.hairlineWidth, marginBottom: SPACING.sm },
  enMuro: { borderRadius: 0, borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  ajustar: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  insignia: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 20 },
  flex: { flex: 1, minWidth: 0 },
  cuenta: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold },
  oficial: { fontSize: FONT_SIZE.sm },
  titular: { fontSize: FONT_SIZE.lg, fontWeight: FONT_WEIGHT.semibold, lineHeight: 24 },
  fuente: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginTop: SPACING.xs },
  medio: { fontSize: FONT_SIZE.sm, flexShrink: 1 },
  botonEnvoltura: { borderRadius: BORDER_RADIUS.full, overflow: 'hidden' },
  boton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm, minHeight: 48, paddingHorizontal: SPACING.md },
  botonTexto: { color: '#0A0A0A', fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold, flexShrink: 1 },
  weels: { gap: SPACING.xs },
  weelsTitulo: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
  fila: { gap: SPACING.sm },
  miniatura: { width: 72, height: 128, borderRadius: BORDER_RADIUS.md, overflow: 'hidden', backgroundColor: '#1F2937' },
});

export default TarjetaDeTitular;

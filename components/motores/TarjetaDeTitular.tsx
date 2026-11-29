import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Linking } from 'react-native';
import { Image } from 'expo-image';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useIdioma } from '../../contexts/IdiomaContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useDireccion } from '../../hooks/useDireccion';
import { IconoWee } from '../icons/IconoWee';
import { IconoDeTrazo } from '../icons/IconoDeTrazo';
import { Post, postsService } from '../../services/firestoreService';
import { seccionVisible, WEELS_SOBRE_ESTO, SUGERENCIA_DE_SECCION } from '../../constants/motoresDeContenido';
import { SORPRESAS_DE_WEEAI } from '../../constants/weeAiLanzamiento';
import { useAbrirSorpresa } from '../weeai/SorpresasDeWeeAi';
import { navegarEnLaRaiz } from '../../navigation/refNavegacion';
import { SPACING, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../../constants/design';
import { MARCA } from '../../constants/marca';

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
/**
 * `incrustada`: la pinta PostCard como cuerpo de la publicación, con su fila de reacciones debajo. Entonces la tarjeta
 * no lleva marco ni línea propia: el contenedor, el aire y el separador son los de PostCard.
 */
export const TarjetaDeTitular: React.FC<{ post: Post; enMuro?: boolean; incrustada?: boolean; onMasOpciones?: () => void }> = ({ post, enMuro, incrustada, onMasOpciones }) => {
  const { t } = useIdioma();
  const { theme } = useTheme();
  const dir = useDireccion();
  const navigation = useNavigation<any>();
  const seccion = seccionVisible(post.motor?.seccion);
  const enlace = post.enlace;
  const [weels, setWeels] = useState<Post[]>([]);
  /* La imagen de la noticia (la del feed del medio). Si no carga, la tarjeta sigue sin ella: nunca un hueco roto. */
  const [imagenRota, setImagenRota] = useState(false);
  const imagen = !imagenRota && enlace?.imagen && /^https:\/\//i.test(enlace.imagen) ? enlace.imagen : null;
  /*
   * LA SORPRESA EN CONTEXTO (leyes de UX §2.10 y §2.14, decisión del dueño del 2026-11-27): bajo un titular de recetas o de
   * viajes, UN enlace pequeño a la función real de WeëAI (receta desde la foto de la nevera, armar el viaje), sin precio.
   * Abre lo mismo que el chip de la portada (`useAbrirSorpresa`): la conversación guiada con su pregunta respondida.
   */
  const abrirSorpresa = useAbrirSorpresa();
  const sugerencia = post.motor?.seccion ? SUGERENCIA_DE_SECCION[post.motor.seccion] : undefined;
  const sorpresa = sugerencia ? SORPRESAS_DE_WEEAI.find((s) => s.id === sugerencia.sorpresa) : undefined;

  /* Se recargan al volver a la pantalla: si la persona acaba de publicar su Weël, aparece. */
  useFocusEffect(useCallback(() => {
    let vivo = true;
    if (post.id) postsService.getWeelsSobre(post.id, WEELS_SOBRE_ESTO).then((r) => { if (vivo) setWeels(r.filter((p) => p.isWeel && p.videoUrl)); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [post.id]));
  useEffect(() => { setImagenRota(false); setEligiendo(false); }, [post.id]);

  const abrirFuente = () => {
    if (enlace?.url && /^https:\/\//i.test(enlace.url)) Linking.openURL(enlace.url).catch(() => undefined);
  };
  /*
   * En la RAÍZ: dentro del feed, «Create» es también la pestaña del + (un marcador vacío) y ganaría la más cercana.
   * Si la raíz no está lista, el navegador de siempre.
   */
  /*
   * «PUBLICA SOBRE ESTO» (dueño, 2026-11-27): una sola invitación y, al tocarla, dos caminos —un Weël o una
   * publicación normal (texto o foto)—. Los dos abren el compositor de siempre con `respondeA`, así que la publicación
   * queda enlazada al titular igual que un Weël.
   */
  const [eligiendo, setEligiendo] = useState(false);
  const publicarSobre = (kind: 'weel' | 'post') => {
    setEligiendo(false);
    const params = { kind, respondeA: { postId: post.id, titular: post.content } };
    if (!navegarEnLaRaiz('Create', params)) navigation.navigate('Create', params);
  };
  const abrirWeel = (inicial: Post) => navigation.navigate('Reels', { initialPost: inicial, initialVideoPosts: weels });

  const nombreSeccion = seccion ? t(seccion.clave) : '';
  return (
    <View style={incrustada ? styles.incrustada : [styles.tarjeta, enMuro ? styles.enMuro : { backgroundColor: theme.colors.card }, { borderColor: theme.colors.border }]}>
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
        {/* El ⋯ de la publicación que la pinta (PostCard): ocultar, ocultar la sección, compartir y reportar (dueño, 2026-11-28). */}
        {onMasOpciones ? (
          <TouchableOpacity onPress={onMasOpciones} accessibilityRole="button" accessibilityLabel={t('wall.moreOptions')} hitSlop={8} style={styles.ajustar}>
            <IconoDeTrazo name="ellipsis-vertical" size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>

      <TouchableOpacity onPress={abrirFuente} activeOpacity={0.75} accessibilityRole="link" accessibilityHint={t('weels.motorAbrir', { medio: enlace?.fuente ?? '' })}>
        {imagen ? (
          <Image source={{ uri: imagen }} style={[styles.imagen, { backgroundColor: theme.colors.surface }]} contentFit="cover" cachePolicy="memory-disk"
            accessibilityIgnoresInvertColors onError={() => setImagenRota(true)} />
        ) : null}
        <Text style={[styles.titular, { color: theme.colors.text }, dir.texto]}>{post.content}</Text>
        <View style={[styles.fuente, dir.contenedor]}>
          <Text style={[styles.medio, { color: theme.colors.textSecondary }, dir.texto]} numberOfLines={1}>
            {enlace?.fuente}{enlace?.dominio ? ` · ${enlace.dominio}` : ''}
          </Text>
          <IconoWee name="enlace" size={16} color={theme.colors.textSecondary} />
        </View>
      </TouchableOpacity>

      {sorpresa && sugerencia ? (
        <TouchableOpacity onPress={() => abrirSorpresa(sorpresa)} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t(sorpresa.clave)} accessibilityHint={t(sugerencia.claveDetalle)} style={[styles.sorpresa, dir.contenedor]}>
          <IconoWee name="chispas" size={15} color={theme.colors.textSecondary} />
          <Text style={[styles.sorpresaTexto, { color: theme.colors.text }]} numberOfLines={1}>{t(sorpresa.clave)}</Text>
          <Text style={[styles.sorpresaDetalle, { color: theme.colors.textSecondary }]} numberOfLines={1}>{t(sugerencia.claveDetalle)}</Text>
        </TouchableOpacity>
      ) : null}

      {/*
        EL TITULAR LIMPIO EN EL MURO (dueño, 2026-11-27: «quitar los Weëls del muro, que la noticia se vea limpia»).
        Ni miniaturas ni botones grandes: UNA línea discreta, en dorado, con la invitación y, si ya hay Weëls de la
        gente, cuántos hay. Tocar la cuenta abre el visor de Weëls con ellos; tocar la invitación abre el compositor.
      */}
      {/*
        «COMENTAR» FRENTE A «PUBLICA SOBRE ESTO» (dueño, 2026-11-28: «¿cuál es la diferencia?»). Comentar (el 💬 de la
        fila de abajo) responde DEBAJO del titular y solo se ve al abrirlo. «Publica sobre esto» crea una publicación o un
        Weël PROPIO, que sale en tu perfil y en el Ẅall, enlazado a la noticia. La invitación sigue siendo una línea corta;
        la diferencia se explica justo cuando se elige (las dos píldoras llevan debajo esa frase) y en el nombre accesible.
      */}
      <View style={[styles.lineaWeel, dir.contenedor]}>
        {eligiendo ? (
          <>
            <TouchableOpacity onPress={() => publicarSobre('weel')} activeOpacity={0.7} accessibilityRole="button" accessibilityHint={t('weels.motorPublicaAyuda')}
              style={[styles.opcion, dir.contenedor, { borderColor: MARCA.primario, backgroundColor: MARCA.velo(0.1) }]}>
              <IconoWee name="weels" size={15} color={MARCA.primarioTexto} />
              <Text style={[styles.opcionTexto, { color: MARCA.primarioTexto }]} numberOfLines={1}>{t('composer.kindWeel')}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => publicarSobre('post')} activeOpacity={0.7} accessibilityRole="button" accessibilityHint={t('weels.motorPublicaAyuda')}
              style={[styles.opcion, dir.contenedor, { borderColor: theme.colors.border }]}>
              <IconoWee name="redactar" size={15} color={theme.colors.text} />
              <Text style={[styles.opcionTexto, { color: theme.colors.text }]} numberOfLines={1}>{t('weels.motorOpcionPublicacion')}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setEligiendo(false)} accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={10} style={styles.cerrarOpciones}>
              <IconoWee name="cerrar" size={14} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity onPress={() => setEligiendo(true)} activeOpacity={0.7} accessibilityRole="button" accessibilityHint={t('weels.motorPublicaAyuda')} accessibilityState={{ expanded: false }} hitSlop={{ top: 10, bottom: 10 }} style={[styles.enlaceWeel, dir.contenedor]}>
              <IconoWee name="redactar" size={16} color={MARCA.primarioTexto} />
              <Text style={[styles.enlaceWeelTexto, { color: MARCA.primarioTexto }]} numberOfLines={1}>{t('weels.motorPublicaSobreEsto')}</Text>
            </TouchableOpacity>
            {weels.length > 0 ? (
              <>
                <Text style={[styles.punto, { color: theme.colors.textSecondary }]} accessibilityElementsHidden importantForAccessibility="no">·</Text>
                <TouchableOpacity onPress={() => abrirWeel(weels[0])} activeOpacity={0.7} accessibilityRole="button" hitSlop={{ top: 10, bottom: 10 }} style={styles.flexEncogible}>
                  <Text style={[styles.cuantosTexto, { color: theme.colors.textSecondary }]} numberOfLines={1}>{t('weels.motorWeelsSobreEsto', { cuantos: weels.length })}</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </>
        )}
      </View>
      {eligiendo ? (
        <Text style={[styles.ayuda, { color: theme.colors.textSecondary }, dir.texto]}>{t('weels.motorPublicaAyuda')}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  tarjeta: { padding: SPACING.md, gap: SPACING.sm, borderRadius: BORDER_RADIUS.lg, borderWidth: StyleSheet.hairlineWidth, marginBottom: SPACING.sm },
  enMuro: { borderRadius: 0, borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  incrustada: { paddingHorizontal: SPACING.md, paddingTop: SPACING.md, gap: SPACING.sm },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  ajustar: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  insignia: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 20 },
  flex: { flex: 1, minWidth: 0 },
  cuenta: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold },
  oficial: { fontSize: FONT_SIZE.sm },
  imagen: { width: '100%', aspectRatio: 16 / 9, borderRadius: BORDER_RADIUS.md, marginBottom: SPACING.sm },
  titular: { fontSize: FONT_SIZE.lg, fontWeight: FONT_WEIGHT.semibold, lineHeight: 24 },
  fuente: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginTop: SPACING.xs },
  medio: { fontSize: FONT_SIZE.sm, flexShrink: 1 },
  lineaWeel: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 36, flexWrap: 'nowrap' },
  enlaceWeel: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, flexShrink: 0 },
  enlaceWeelTexto: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
  punto: { fontSize: FONT_SIZE.sm },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 34, paddingHorizontal: SPACING.sm, borderRadius: BORDER_RADIUS.full, borderWidth: 1, flexShrink: 1 },
  opcionTexto: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold, flexShrink: 1 },
  cerrarOpciones: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  flexEncogible: { flexShrink: 1, minWidth: 0 },
  cuantosTexto: { fontSize: FONT_SIZE.sm },
  /* La diferencia con Comentar, bajo las dos píldoras: pequeña, gris, solo mientras se elige. */
  ayuda: { fontSize: FONT_SIZE.xs, lineHeight: 16, marginTop: -SPACING.xs },
  sorpresa: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 44, alignSelf: 'flex-start', maxWidth: '100%' },
  sorpresaTexto: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold, flexShrink: 0 },
  sorpresaDetalle: { fontSize: FONT_SIZE.sm, flexShrink: 1 },
});

export default TarjetaDeTitular;

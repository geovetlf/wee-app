/*
 * PRUEBA DEL AVATAR EN VIVO — pantalla SOLO DE DESARROLLO Y DEL APK DE PRUEBA (constants/pruebaAvatar.ts).
 * Permite elegir cualquier foto de la galería como avatar: se prepara y se usa en el teléfono, no se sube a ningún sitio.
 * Sirve para probar en el teléfono el grabador con avatar sin pasar por el compositor de Weëls.
 */
import React, { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { notify } from '../utils/notify';
import { useIdioma } from '../contexts/IdiomaContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { formatearNumero } from '../i18n/formato';
import { useAvatarPreparado } from '../hooks/useAvatarPreparado';
import GrabadorConAvatar from '../components/crear/GrabadorConAvatar';
import { avatarEnVivoDisponible } from '../modules/avatar-en-vivo';

interface VideoGrabado {
  uri: string;
  segundos: number;
}

const PruebaAvatarEnVivoScreen: React.FC = () => {
  const { t, locale } = useIdioma();
  const { userProfile } = useUserProfile();
  /* Una foto elegida de la galería manda sobre la del perfil (solo en el teléfono, no se sube). */
  const [fotoElegida, setFotoElegida] = useState<string | null>(null);
  const imagenAvatar = fotoElegida ?? userProfile?.aiAvatarPortraitUrl ?? userProfile?.photoURL ?? null;
  const { avatar, estado } = useAvatarPreparado(imagenAvatar);
  const disponible = avatarEnVivoDisponible();
  const [abierto, setAbierto] = useState(false);
  /* Cámara de filtros SIN avatar (la del Perfil Real y del Perfil Weë sin foto). */
  const [sinAvatar, setSinAvatar] = useState(false);
  const [video, setVideo] = useState<VideoGrabado | null>(null);

  const puedeAbrir = disponible && !!imagenAvatar && estado !== 'preparando';

  const elegirFoto = async () => {
    const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const uri = r.assets?.[0]?.uri;
    if (!r.canceled && uri) setFotoElegida(uri);
  };

  const guardarEnGaleria = async () => {
    if (!video) return;
    try {
      /* Solo escritura en la galería: el mismo permiso mínimo que `services/assetDownload.ts`. */
      const { status } = await MediaLibrary.requestPermissionsAsync(true);
      if (status !== 'granted') {
        notify(t('avatarLive.saveFailed'));
        return;
      }
      await MediaLibrary.saveToLibraryAsync(video.uri);
      notify(t('avatarLive.saved'));
    } catch {
      notify(t('avatarLive.saveFailed'));
    }
  };

  const compartir = async () => {
    if (!video) return;
    try {
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(video.uri, { mimeType: 'video/mp4' });
    } catch {
      /* Cerrar la hoja de compartir no es un error; si falla de verdad no hay nada útil que decir. */
    }
  };

  return (
    <ScrollView style={s.pantalla} contentContainerStyle={s.contenido}>
      <Text style={s.titulo}>{t('avatarLive.testTitle')}</Text>

      <Text style={s.dato}>{`${estado} · ${avatar ? avatar.tipo : '-'} · ${String(disponible)}`}</Text>
      {estado === 'preparando' ? <Text style={s.aviso}>{t('avatarLive.testPreparing')}</Text> : null}
      {!imagenAvatar ? <Text style={s.aviso}>{t('avatarLive.testNoAvatar')}</Text> : null}
      {!disponible ? <Text style={s.aviso}>{t('avatarLive.testUnavailable')}</Text> : null}

      {imagenAvatar ? <Image source={{ uri: imagenAvatar }} style={s.miniatura} accessibilityIgnoresInvertColors /> : null}

      <TouchableOpacity style={s.botonSecundario} onPress={elegirFoto} accessibilityRole="button">
        <Text style={s.botonTexto}>{t('avatarLive.testPickPhoto')}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[s.boton, !puedeAbrir && s.botonInactivo]}
        disabled={!puedeAbrir}
        onPress={() => { setSinAvatar(false); setAbierto(true); }}
        accessibilityRole="button"
      >
        <Text style={s.botonTexto}>{t('avatarLive.testOpen')}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[s.botonSecundario, !disponible && s.botonInactivo]}
        disabled={!disponible}
        onPress={() => { setSinAvatar(true); setAbierto(true); }}
        accessibilityRole="button"
      >
        <Text style={s.botonTexto}>{t('weelCamera.testOpenNoAvatar')}</Text>
      </TouchableOpacity>

      {video ? (
        <View style={s.resultado}>
          <Text style={s.dato}>
            {t('avatarLive.testResult', {
              segundos: formatearNumero(video.segundos, locale, { maximumFractionDigits: 1 }),
            })}
          </Text>
          <Text style={s.uri} selectable>{video.uri}</Text>
          <Video
            source={{ uri: video.uri }}
            style={s.video}
            useNativeControls
            shouldPlay
            isLooping
            resizeMode={ResizeMode.CONTAIN}
          />
          <TouchableOpacity style={s.boton} onPress={guardarEnGaleria} accessibilityRole="button">
            <Text style={s.botonTexto}>{t('avatarLive.saveToGallery')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.botonSecundario} onPress={compartir} accessibilityRole="button">
            <Text style={s.botonTexto}>{t('avatarLive.share')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <GrabadorConAvatar
        visible={abierto}
        avatar={sinAvatar ? null : avatar}
        imagenAvatar={sinAvatar ? null : imagenAvatar}
        maxSegundos={30}
        onCerrar={() => setAbierto(false)}
        onListo={(uri, segundos) => {
          setVideo({ uri, segundos });
          setAbierto(false);
        }}
        onFallo={() => setAbierto(false)}
      />
    </ScrollView>
  );
};

const s = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: '#FFFFFF' },
  contenido: { padding: 20, gap: 12 },
  titulo: { fontSize: 20, fontWeight: '700', color: '#1F2937' },
  dato: { fontSize: 14, color: '#1F2937' },
  aviso: { fontSize: 14, color: '#B45309' },
  uri: { fontSize: 11, color: '#6B7280' },
  boton: { backgroundColor: '#F5B731', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  botonInactivo: { opacity: 0.4 },
  botonSecundario: { borderWidth: 1, borderColor: '#F5B731', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  miniatura: { width: 120, height: 120, borderRadius: 12, alignSelf: 'center', backgroundColor: '#F3F4F6' },
  botonTexto: { fontSize: 16, fontWeight: '600', color: '#1F2937' },
  resultado: { gap: 8 },
  video: { width: '100%', aspectRatio: 9 / 16, backgroundColor: '#000000', borderRadius: 12 },
});

export default PruebaAvatarEnVivoScreen;

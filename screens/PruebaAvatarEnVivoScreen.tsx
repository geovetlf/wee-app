/*
 * PRUEBA DEL AVATAR EN VIVO — pantalla SOLO DE DESARROLLO (registrada únicamente con __DEV__).
 * Sirve para probar en el teléfono el grabador con avatar sin pasar por el compositor de Weëls.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ResizeMode, Video } from 'expo-av';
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
  const imagenAvatar = userProfile?.aiAvatarPortraitUrl ?? userProfile?.photoURL ?? null;
  const { avatar, estado } = useAvatarPreparado(imagenAvatar);
  const disponible = avatarEnVivoDisponible();
  const [abierto, setAbierto] = useState(false);
  const [video, setVideo] = useState<VideoGrabado | null>(null);

  const puedeAbrir = disponible && !!imagenAvatar && estado !== 'preparando';

  return (
    <ScrollView style={s.pantalla} contentContainerStyle={s.contenido}>
      <Text style={s.titulo}>{t('avatarLive.testTitle')}</Text>

      <Text style={s.dato}>{`${estado} · ${avatar ? avatar.tipo : '-'} · ${String(disponible)}`}</Text>
      {estado === 'preparando' ? <Text style={s.aviso}>{t('avatarLive.testPreparing')}</Text> : null}
      {!imagenAvatar ? <Text style={s.aviso}>{t('avatarLive.testNoAvatar')}</Text> : null}
      {!disponible ? <Text style={s.aviso}>{t('avatarLive.testUnavailable')}</Text> : null}

      <TouchableOpacity
        style={[s.boton, !puedeAbrir && s.botonInactivo]}
        disabled={!puedeAbrir}
        onPress={() => setAbierto(true)}
        accessibilityRole="button"
      >
        <Text style={s.botonTexto}>{t('avatarLive.testOpen')}</Text>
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
        </View>
      ) : null}

      <GrabadorConAvatar
        visible={abierto}
        avatar={avatar}
        imagenAvatar={imagenAvatar}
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
  botonTexto: { fontSize: 16, fontWeight: '600', color: '#1F2937' },
  resultado: { gap: 8 },
  video: { width: '100%', aspectRatio: 9 / 16, backgroundColor: '#000000', borderRadius: 12 },
});

export default PruebaAvatarEnVivoScreen;

/*
 * PRUEBA DEL AVATAR EN VIVO — pantalla SOLO DE DESARROLLO Y DEL APK DE PRUEBA (constants/pruebaAvatar.ts).
 * Permite elegir cualquier foto de la galería como avatar: se prepara y se usa en el teléfono, no se sube a ningún sitio.
 * Sirve para probar en el teléfono el grabador con avatar sin pasar por el compositor de Weëls.
 */
import React, { useState } from 'react';
import { Image, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { notify } from '../utils/notify';
import { useIdioma } from '../contexts/IdiomaContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { formatearNumero } from '../i18n/formato';
import { useAvatarPreparado } from '../hooks/useAvatarPreparado';
import GrabadorConAvatar from '../components/crear/GrabadorConAvatar';
import { RellenoDeMarca } from '../components/GradienteDeMarca';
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
  const [video, setVideo] = useState<VideoGrabado | null>(null);
  /* HUD de depuración del motor (puntos de la cara y contorno de la máscara), solo en la vista previa. */
  const [depuracion, setDepuracion] = useState(false);

  const puedeAbrir = disponible && !!imagenAvatar && estado !== 'preparando';

  const elegirFoto = async () => {
    const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const uri = r.assets?.[0]?.uri;
    if (!r.canceled && uri) setFotoElegida(uri);
  };

  /*
   * Sin «Guardar en la galería» (integración en main, 2026-12-13): en Weë solo se guarda en la galería al descargar una
   * creación de Weë AI (services/assetDownload.ts; lo vigilan location.test K e i18n-permisos-ios F5). Para sacar el MP4
   * de prueba del teléfono queda Compartir, que abre la hoja del sistema (Drive, WhatsApp, Archivos…).
   */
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
        onPress={() => setAbierto(true)}
        accessibilityRole="button"
      >
        <RellenoDeMarca radio={12} />
        <Text style={s.botonTexto}>{t('avatarLive.testOpen')}</Text>
      </TouchableOpacity>

      <View style={s.filaInterruptor}>
        <Text style={s.aviso}>{t('avatarLive.testDebug')}</Text>
        <Switch value={depuracion} onValueChange={setDepuracion} accessibilityLabel={t('avatarLive.testDebug')} />
      </View>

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
          <TouchableOpacity style={s.botonSecundario} onPress={compartir} accessibilityRole="button">
            <Text style={s.botonTexto}>{t('avatarLive.share')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <GrabadorConAvatar
        visible={abierto}
        avatar={avatar}
        imagenAvatar={imagenAvatar}
        depuracion={depuracion}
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
  filaInterruptor: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  uri: { fontSize: 11, color: '#6B7280' },
  boton: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', overflow: 'hidden' },
  botonInactivo: { opacity: 0.4 },
  botonSecundario: { borderWidth: 1, borderColor: '#F5B731', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  miniatura: { width: 120, height: 120, borderRadius: 12, alignSelf: 'center', backgroundColor: '#F3F4F6' },
  botonTexto: { fontSize: 16, fontWeight: '600', color: '#1F2937' },
  resultado: { gap: 8 },
  video: { width: '100%', aspectRatio: 9 / 16, backgroundColor: '#000000', borderRadius: 12 },
});

export default PruebaAvatarEnVivoScreen;

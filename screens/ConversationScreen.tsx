import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  ActivityIndicator,
  Modal,
  StatusBar,
  Animated,
  ScrollView,
} from 'react-native';
import { Image } from 'expo-image';
import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { IconoDeTrazo } from '../components/icons/IconoDeTrazo';
import IconoDireccional from '../components/IconoDireccional';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Audio } from 'expo-av';
import { useTheme } from '../contexts/ThemeContext';
import { useIdioma } from '../contexts/IdiomaContext';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { messagesService, Message, Conversation, ParticipantData, claveDeAvisoGuardado } from '../services/messagesService';
/* Todo al Storage de Weë, a la carpeta privada de la conversación (decisión del dueño, 2026-11-26: sin Cloudinary). */
import { uploadMessageAudio, uploadMessageImageFromUri, uploadViewOncePhoto } from '../services/storageService';
import { notify } from '../utils/notify';
import { cloudinaryThumb } from '../services/cloudinaryService';
import AvatarDisplay from '../components/avatars/AvatarDisplay';
import ChatCamera from '../components/ChatCamera';
import AudioBubble from '../components/AudioBubble';
import { SPACING } from '../constants/design';
import { styles } from './ConversationScreen.styles';
import { CHAT_THEMES, CHAT_WALLPAPERS, getThemeById, ChatTheme } from '../constants/chatThemes';
import { InboxStackParamList } from '../navigation/InboxStackNavigator';
import EtiquetaPersonajeWee from '../components/personaje/EtiquetaPersonajeWee';
import MenuDeSeguridad from '../components/MenuDeSeguridad';
import { useBloqueados, useEsCaraPropia } from '../hooks/useBloqueados';

type ConvRoute = RouteProp<InboxStackParamList, 'Conversation'>;

const ConversationScreen = () => {
  const { theme } = useTheme();
  /* Monocromo (2026-11-16): la tinta del tema (#0A0A0A / #FAFAFA) dice el estado activo; el dorado→naranja queda para la acción principal. */
  const tinta = theme.dark ? '#FAFAFA' : '#0A0A0A';
  const { t, formato } = useIdioma();
  const { user } = useAuth();
  const { userProfile, activeProfileType } = useUserProfile();
  const nav = useNavigation();
  const route = useRoute<ConvRoute>();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<TextInput>(null);

  const { conversationId: initialConvId, otherUserId, otherUserData } = route.params || {};

  const [convId, setConvId] = useState<string | undefined>(initialConvId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoaded, setMessagesLoaded] = useState(false);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [ephemeral, setEphemeral] = useState(false);
  const [chatThemeId, setChatThemeId] = useState('classic');
  const [chatWallpaper, setChatWallpaper] = useState<string | null>(null);
  const [showThemePicker, setShowThemePicker] = useState(false);

  /*
   * EL TEMA DE LA CONVERSACIÓN SIGUE A LA CARA QUE LA TIENE (decisión del dueño, 2026-11-05).
   *
   * Cada conversación es de una identidad: la del perfil activo. La del Perfil Real se ve con fondo blanco,
   * como el resto de la app clara, y la del Perfil Weë en oscuro, como la app oscura del Perfil Weë. El tema
   * que la persona elige en la paleta conserva sus burbujas y su acento; en el Perfil Real solo cambian el
   * fondo, la cabecera, la barra de escribir y los grises (y en el «Clásico», además, la burbuja del otro, que
   * pasa a gris claro).
   */
  const temaElegido = getThemeById(chatThemeId);
  const chatTheme: ChatTheme = activeProfileType !== 'hidi'
    ? {
        ...temaElegido,
        backgroundColor: '#FFFFFF',
        headerBackground: '#FFFFFF',
        headerText: '#1F2937',
        headerIcon: '#6B7280',
        ...(temaElegido.id === 'classic' ? { otherBubble: '#F3F4F6', otherBubbleText: '#1F2937', otherMetaText: 'rgba(31,41,55,0.5)' } : {}),
        inputBarBackground: '#FFFFFF',
        inputBackground: '#F3F4F6',
        inputText: '#1F2937',
        inputPlaceholder: '#9CA3AF',
        datePillBackground: '#F3F4F6',
        datePillText: '#6B7280',
      }
    : temaElegido;

  const myUid = userProfile?.uid || user?.uid;
  /* El respaldo solo se PINTA en la cabecera (no se guarda en ningún sitio): por eso sí pasa por t(). */
  const other = otherUserData || { displayName: t('common.user'), avatarType: 'predefined' as const, avatarId: 'male' };

  /*
   * DENUNCIAR Y BLOQUEAR A LA OTRA PERSONA (pauta 1.2 de Apple). WeeTalk sigue gratis y privado: se denuncia a la
   * persona (`ENTITY`, por su identidad), no se copia ningún mensaje al reporte. Bloquearla oculta aquí sus mensajes y
   * en la bandeja la conversación; no se le avisa.
   */
  const [opcionesDelChat, setOpcionesDelChat] = useState(false);
  const { estaBloqueado, desbloquear } = useBloqueados();
  const esCaraPropia = useEsCaraPropia();
  const ofreceOpciones = !!user && !!otherUserId && !esCaraPropia(otherUserId);
  const otraBloqueada = !!otherUserId && estaBloqueado(otherUserId);
  /* Lo que escribió una identidad bloqueada no se pinta. */
  const mensajesVisibles = otraBloqueada ? messages.filter((m) => m.senderId !== otherUserId) : messages;

  // ─── Subscribe to conversation metadata (ephemeral state, theme) ───
  useEffect(() => {
    if (!convId) return;
    return messagesService.subscribeToConversation(convId, (conv) => {
      setEphemeral(!!conv.ephemeral);
      if (conv.chatTheme) setChatThemeId(conv.chatTheme);
      if (conv.chatWallpaper !== undefined) setChatWallpaper(conv.chatWallpaper || null);
    });
  }, [convId]);

  // ─── Join/leave chat (for ephemeral cleanup) ───
  useEffect(() => {
    if (!convId || !myUid) return;
    // Clean up old ephemeral messages immediately on enter
    messagesService.cleanupEphemeralMessages(convId);
    messagesService.setActiveInChat(convId, myUid, true);
    return () => { messagesService.setActiveInChat(convId, myUid, false); };
  }, [convId, myUid]);

  // ─── Toggle ephemeral mode ───
  const toggleEphemeral = useCallback(() => {
    if (!convId) return;
    messagesService.toggleEphemeral(convId, !ephemeral);
  }, [convId, ephemeral]);

  // ─── StatusBar management ───
  useFocusEffect(
    useCallback(() => {
      // Set light status bar when entering chat
      StatusBar.setBarStyle('light-content');

      return () => {
        // Restore based on app theme when leaving
        StatusBar.setBarStyle(theme.dark ? 'light-content' : 'dark-content');
      };
    }, [theme.dark])
  );

  // ─── Theme picker ───
  const pickTheme = useCallback((themeId: string) => {
    if (!convId) return;
    setChatThemeId(themeId);
    messagesService.setChatTheme(convId, themeId);
  }, [convId]);

  const pickWallpaper = useCallback((wallpaperUrl: string | null) => {
    if (!convId) return;
    setChatWallpaper(wallpaperUrl);
    messagesService.setChatWallpaper(convId, wallpaperUrl);
  }, [convId]);

  const pickCustomWallpaper = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      notify(t('weetalk.permissions'), t('weetalk.photoPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    pickWallpaper(result.assets[0].uri);
  }, [pickWallpaper]);

  // ─── Android keyboard tracking (Expo Go uses adjustPan, KAV doesn't work) ───
  const [androidKbHeight, setAndroidKbHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => setAndroidKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setAndroidKbHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // ─── Init conversation ───
  useEffect(() => {
    if (!user || !userProfile) return;

    // If we already have a conversation ID, skip the lookup — show UI immediately
    if (convId) {
      setLoading(false);
      messagesService.markAsRead(convId, userProfile.uid).catch(() => {});
      return;
    }

    // No conversation ID: need to find or create one. Si mientras tanto cambia la cara activa (Real ↔ Weë), la
    // conversación que vuelve es la de la cara de antes: no se abre en la nueva, que pide la suya.
    let vivo = true;
    if (otherUserId && otherUserData) {
      messagesService.getOrCreateConversation(
        userProfile.uid, otherUserId,
        { displayName: userProfile.displayName, avatarType: userProfile.avatarType, avatarId: userProfile.avatarId, photoURL: userProfile.photoURL },
        otherUserData,
      ).then(cid => {
        if (!vivo) return;
        setConvId(cid);
        setLoading(false);
      }).catch(e => {
        console.error('Error initializing conversation:', e);
        if (vivo) setLoading(false);
      });
    } else {
      setLoading(false);
    }
    return () => {
      vivo = false;
    };
  }, [user, userProfile, otherUserId]);

  // ─── Real-time messages ───
  useEffect(() => {
    if (!convId) return;
    let firstLoad = true;
    const unsub = messagesService.subscribeToMessages(convId, (msgs) => {
      setMessages([...msgs].filter(m => !(m as any).deleted).reverse());
      if (!messagesLoaded) setMessagesLoaded(true);
      // Only mark as read on first load, not on every new message
      if (firstLoad && myUid) {
        firstLoad = false;
        messagesService.markAsRead(convId, myUid).catch(() => {});
      }
    });
    return unsub;
  }, [convId, myUid]);

  // ─── Send text ───
  const send = useCallback(async () => {
    const texto = text.trim();
    if (!texto || !convId || !myUid || sending) return;
    setText('');
    setSending(true);
    try {
      await messagesService.sendMessage(convId, myUid, texto);
    } catch (e) {
      console.error('Error sending message:', e);
      /*
       * Lo escrito no se pierde: la caja se vació al enviar y, si el envío
       * falla, vuelve lo que había —salvo que ya se esté escribiendo otra
       * cosa—, y se dice que no salió. Antes se tragaba en silencio.
       */
      setText((pendiente) => (pendiente ? pendiente : texto));
      notify(t('weetalk.sendFailed'));
    }
    setSending(false);
  }, [text, convId, myUid, sending, t]);

  // ─── Photo preview state ───
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [previewViewOnce, setPreviewViewOnce] = useState(false);
  const [viewOnceImage, setViewOnceImage] = useState<string | null>(null);

  // ─── Send image ───
  const confirmSendImage = useCallback(async () => {
    if (!previewUri || !convId || !myUid || !user) return;
    const uri = previewUri;
    const viewOnce = previewViewOnce;
    setPreviewUri(null);
    setPreviewViewOnce(false);
    setSending(true);
    try {
      /*
       * La foto única va al Storage de Weë, donde se puede borrar; la normal, por
       * el camino de siempre. Desde los alter egos (F4/F6, 2026-11-23) la RUTA es la de la CARA que
       * envía (`users/<cara>/weetalk/…`, `myUid`): `storage.rules` la admite para el Real, la heredada y cada
       * alter ego de la sesión, y así la dirección no delata la cuenta que hay detrás de un alter ego.
       *
       * 'Foto única' y '📷 Imagen' NO son texto de interfaz: son MARCAS DE DATOS que se guardan como `content` del
       * mensaje y del último mensaje de la conversación, y así están en los mensajes de siempre. Nadie las ve tal
       * cual: la bandeja, la burbuja y el push las reconocen y las dicen con su clave en el idioma de quien mira
       * (`claveDeAvisoGuardado` en services/messagesService.ts; `cuerpoDelMensaje` en functions/src/social/avisos.ts).
       * Cambiarlas sería migrar datos. Lo vigila functions/test/i18n-marcas-de-mensaje.test.mjs.
       */
      const url = viewOnce ? await uploadViewOncePhoto(uri, myUid, convId) : await uploadMessageImageFromUri(uri, myUid, convId);
      await messagesService.sendMessage(convId, myUid, viewOnce ? 'Foto única' : '📷 Imagen', 'image', url, viewOnce);
    } catch (e) {
      notify(t('common.error'), t('weetalk.imageFailed'));
    }
    setSending(false);
  }, [previewUri, previewViewOnce, convId, myUid, user]);

  // ─── Pick from gallery → show preview ───
  const pickImage = useCallback(async () => {
    if (!convId || !myUid || sending) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      notify(t('weetalk.permissions'), t('weetalk.photoPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    setPreviewViewOnce(false);
    setPreviewUri(result.assets[0].uri);
  }, [convId, myUid, sending]);

  // ─── Camera modal ───
  const [cameraOpen, setCameraOpen] = useState(false);

  // ─── Audio recording ───
  const [recording, setRecording] = useState(false);
  const [recordDuration, setRecordDuration] = useState(0);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const recordStartTime = useRef(0);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  /*
   * SALIR GRABANDO NO DEJA EL MICRÓFONO ABIERTO.
   *
   * El contador y la grabación solo se soltaban en `stopRecording`, que llama el botón. Quien salía de la conversación
   * a mitad de un audio dejaba el intervalo corriendo sobre una pantalla que ya no existe y el micrófono grabando.
   * Al desmontar se para el contador y se detiene y descarga la grabación —sin enviarla: salir no es enviar—, y el
   * modo de audio vuelve a reproducir. Las dependencias van vacías a propósito: con cualquier otra, la limpieza se
   * ejecutaría al cambiar ese valor y cortaría un audio en curso. Si soltarla falla, se registra; no se calla.
   */
  useEffect(() => () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const grabacion = recordingRef.current;
    recordingRef.current = null;
    if (!grabacion) return;
    grabacion
      .stopAndUnloadAsync()
      .then(() => Audio.setAudioModeAsync({ allowsRecordingIOS: false }))
      .catch((e) => console.error('Error soltando la grabación al salir de la conversación:', e));
  }, []);

  const startPulse = useCallback(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.4, duration: 600, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    );
    loop.start();
    return loop;
  }, [pulseAnim]);

  const startRecording = useCallback(async () => {
    if (!convId || !myUid || sending || recording) return;
    try {
      if (recordingRef.current) {
        try { await recordingRef.current.stopAndUnloadAsync(); } catch {}
        recordingRef.current = null;
      }
      const { granted } = await Audio.requestPermissionsAsync();
      if (!granted) { notify(t('weetalk.permissions'), t('weetalk.audioPermission')); return; }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording: rec } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      recordingRef.current = rec;
      recordStartTime.current = Date.now();
      setRecordDuration(0);
      setRecording(true);
      // Start timer
      recordTimerRef.current = setInterval(() => {
        setRecordDuration(Math.round((Date.now() - recordStartTime.current) / 1000));
      }, 500);
      startPulse();
    } catch (e) {
      console.error('Error starting recording:', e);
      setRecording(false);
    }
  }, [convId, myUid, sending, recording, startPulse]);

  const stopRecording = useCallback(async () => {
    if (!recordingRef.current || !convId || !myUid) return;
    // Stop UI
    setRecording(false);
    setRecordDuration(0);
    pulseAnim.stopAnimation();
    pulseAnim.setValue(1);
    if (recordTimerRef.current) { clearInterval(recordTimerRef.current); recordTimerRef.current = null; }
    /*
     * La grabación pasa a ser de este envío ANTES de esperar a nada: si la persona sale mientras se detiene, la
     * limpieza del desmontaje ya no la encuentra en la ref y no la corta a medias —el audio se envía igual—.
     */
    const grabacion = recordingRef.current;
    recordingRef.current = null;

    try {
      await grabacion.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
      const uri = grabacion.getURI();
      if (!uri) return;

      const durationSec = Math.round((Date.now() - recordStartTime.current) / 1000);
      if (durationSec < 1) return;

      setSending(true);
      const audioUrl = await uploadMessageAudio(uri, myUid, convId);
      await messagesService.sendMessage(convId, myUid, '🎤 Audio', 'audio', audioUrl, false, durationSec);
      setSending(false);
    } catch (e) {
      console.error('Error sending audio:', e);
      setSending(false);
    }
  }, [convId, myUid, pulseAnim]);

  const handleCameraSend = useCallback(async (uri: string, viewOnce: boolean) => {
    setCameraOpen(false);
    if (!convId || !myUid || !user) return;
    setSending(true);
    try {
      /*
       * La foto única va al Storage de Weë, donde se puede borrar; la normal, por
       * el camino de siempre. Desde los alter egos (F4/F6, 2026-11-23) la RUTA es la de la CARA que
       * envía (`users/<cara>/weetalk/…`, `myUid`): `storage.rules` la admite para el Real, la heredada y cada
       * alter ego de la sesión, y así la dirección no delata la cuenta que hay detrás de un alter ego.
       *
       * Las marcas 'Foto única' / '📷 Imagen' son datos, no interfaz: ver `confirmSendImage`.
       */
      const url = viewOnce ? await uploadViewOncePhoto(uri, myUid, convId) : await uploadMessageImageFromUri(uri, myUid, convId);
      await messagesService.sendMessage(convId, myUid, viewOnce ? 'Foto única' : '📷 Imagen', 'image', url, viewOnce);
    } catch (e) {
      notify(t('common.error'), t('weetalk.imageFailed'));
    }
    setSending(false);
  }, [convId, myUid, user]);

  /*
   * ─── Foto única: abrirla es quemarla ───
   *
   * Se enseña, y SOLO cuando ya está cargada en pantalla se pide al servidor
   * que la queme (`burnViewOnce`: quita la dirección del mensaje y borra el
   * archivo). Pedirlo antes dejaría la foto sin cargar y borrada; si la app
   * se cierra antes de que cargue, la foto sigue sin abrir y se podrá ver
   * después, que es lo correcto: nadie la ha visto todavía (Fase 11, C3).
   */
  const [pendienteDeQuemar, setPendienteDeQuemar] = useState<string | null>(null);
  const openViewOnce = useCallback((msg: Message) => {
    if (!msg.imageUrl || !msg.id || !convId) return;
    setPendienteDeQuemar(msg.id);
    setViewOnceImage(msg.imageUrl);
  }, [convId]);
  const quemarSiToca = useCallback(() => {
    if (!pendienteDeQuemar || !convId) return;
    const id = pendienteDeQuemar;
    setPendienteDeQuemar(null);
    messagesService.markViewOnceOpened(convId, id);
  }, [pendienteDeQuemar, convId]);

  // ─── Time helpers ───
  const fmtTime = (ts: any) => {
    if (!ts) return '';
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  };

  /*
   * La píldora de fecha: «Hoy» y «Ayer» son rótulos (claves); el resto de las
   * fechas las escribe Intl con el locale de quien mira, no clavadas a es-ES.
   * El corte de los días es el de siempre.
   */
  const fmtDate = (ts: any) => {
    if (!ts) return '';
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    const now = new Date();
    const diff = Math.floor((now.getTime() - d.getTime()) / 86400000);
    if (diff === 0) return t('weetalk.today');
    if (diff === 1) return t('business.yesterday');
    return formato.fecha(d, { day: 'numeric', month: 'short' });
  };

  const showDate = (index: number) => {
    const msg = mensajesVisibles[index];
    const next = mensajesVisibles[index + 1];
    if (!next) return true;
    const d1 = msg.timestamp?.toDate ? msg.timestamp.toDate() : new Date(msg.timestamp as any);
    const d2 = next.timestamp?.toDate ? next.timestamp.toDate() : new Date(next.timestamp as any);
    return d1.toDateString() !== d2.toDateString();
  };

  // ─── Render bubble ───
  const renderItem = useCallback(({ item, index }: { item: Message; index: number }) => {
    const mine = item.senderId === myUid;
    const bubbleBg = mine ? chatTheme.myBubble : chatTheme.otherBubble;
    const bubbleText = mine ? chatTheme.myBubbleText : chatTheme.otherBubbleText;
    const metaColor = mine ? chatTheme.metaText : chatTheme.otherMetaText;

    return (
      <View>
        {showDate(index) && (
          <View style={styles.dateRow}>
            <View style={[styles.datePill, { backgroundColor: chatTheme.datePillBackground }]}>
              <Text style={[styles.dateText, { color: chatTheme.datePillText }]}>
                {fmtDate(item.timestamp)}
              </Text>
            </View>
          </View>
        )}

        <View style={[styles.row, mine ? styles.rowR : styles.rowL]}>
          {item.type === 'image' && item.imageUrl && !item.viewOnce ? (
            // ─── Normal image: no bubble background, just rounded photo ───
            <View>
              <TouchableOpacity activeOpacity={0.9} onPress={() => setViewOnceImage(item.imageUrl!)}>
                <Image
                  source={{ uri: cloudinaryThumb(item.imageUrl, 400) }}
                  style={styles.imgStandalone}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={150}
                />
              </TouchableOpacity>
              <View style={[styles.meta, { marginTop: 4 }]}>
                <Text style={[styles.time, { color: chatTheme.otherMetaText }]}>
                  {fmtTime(item.timestamp)}
                </Text>
                {mine && (
                  <IconoDeTrazo name={item.read ? 'checkmark-done' : 'checkmark'} size={13} color={chatTheme.otherMetaText} style={{ marginLeft: 2 }} />
                )}
              </View>
            </View>
          ) : (
            // ─── Text or view-once: normal bubble ───
            <View style={[
              styles.bubble,
              { backgroundColor: bubbleBg },
              mine ? { borderBottomRightRadius: 4 } : { borderBottomLeftRadius: 4 },
              item.ephemeral && styles.ephemeralBubble,
            ]}>
              {item.ephemeral && (
                <View style={styles.ephemeralIcon}>
                  <IconoDeTrazo name="eye-off" size={10} color="#fff" />
                </View>
              )}
              {item.type === 'image' && item.viewOnce ? (
                /*
                 * Una foto única quemada ya no tiene dirección: el servidor se
                 * la quitó al abrirse. Sin dirección = vista, aunque el
                 * mensaje sea antiguo y no traiga la marca (Fase 11, C3).
                 */
                mine ? (
                  <View style={styles.viewOnceSender}>
                    <IconoDeTrazo name="eye-off" size={20} color={metaColor} />
                    <Text style={[styles.viewOnceText, { color: metaColor }]}>
                      {item.viewOnceOpened || !item.imageUrl ? t('weetalk.photoOpened') : t('weetalk.photoOnce')}
                    </Text>
                  </View>
                ) : item.viewOnceOpened || !item.imageUrl ? (
                  <View style={styles.viewOnceOpened}>
                    <IconoDeTrazo name="eye-off-outline" size={20} color={metaColor} />
                    <Text style={[styles.viewOnceText, { color: metaColor }]}>{t('weetalk.photoSeen')}</Text>
                  </View>
                ) : (
                  <TouchableOpacity style={styles.viewOnceTap} onPress={() => openViewOnce(item)}>
                    <IconoDeTrazo name="eye" size={24} color={bubbleText} />
                    <Text style={[styles.viewOnceText, { color: bubbleText }]}>{t('weetalk.tapToView')}</Text>
                  </TouchableOpacity>
                )
              ) : item.type === 'audio' && item.audioUrl ? (
                <AudioBubble audioUrl={item.audioUrl} duration={item.audioDuration} mine={mine} />
              ) : (
                /*
                 * Una foto o un audio sin su dirección caen aquí con la MARCA guardada en `content` («📷 Imagen»,
                 * «🎤 Audio»…): se dice con su clave. Un mensaje de texto es de quien lo escribió y sale tal cual,
                 * aunque diga lo mismo que una marca.
                 */
                <Text style={[styles.msgText, { color: bubbleText }]}>
                  {item.type !== 'text' && claveDeAvisoGuardado(item.content)
                    ? t(claveDeAvisoGuardado(item.content)!)
                    : item.content}
                </Text>
              )}
              <View style={styles.meta}>
                {item.autonomo ? (
                  <EtiquetaPersonajeWee style={[styles.time, { color: metaColor }]} />
                ) : null}
                <Text style={[styles.time, { color: metaColor }]}>
                  {fmtTime(item.timestamp)}
                </Text>
                {mine && (
                  <IconoDeTrazo name={item.read ? 'checkmark-done' : 'checkmark'} size={13} color={metaColor} style={{ marginLeft: 2 }} />
                )}
              </View>
            </View>
          )}
        </View>
      </View>
    );
  }, [messages, myUid, chatTheme, t, formato]);

  // ─── Loading ───
  if (loading) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.colors.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={tinta} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: chatTheme.backgroundColor }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: chatTheme.headerBackground, borderColor: chatTheme.headerBackground, paddingTop: insets.top + SPACING.md }]}>
        <TouchableOpacity onPress={() => nav.goBack()} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <IconoDireccional name="chevron-back" size={26} color={chatTheme.headerText} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.headerUser} activeOpacity={0.7}>
          <AvatarDisplay size={34} avatarType={other.avatarType || 'predefined'} avatarId={other.avatarId || 'male'}
            photoURL={typeof other.photoURL === 'string' ? other.photoURL : undefined}
            backgroundColor={chatTheme.accent} showBorder={false} />
          <View>
            <Text style={[styles.headerName, { color: chatTheme.headerText }]} numberOfLines={1}>
              {other.displayName}
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity hitSlop={8} onPress={() => setShowThemePicker(true)} style={styles.ephemeralBtn} accessibilityRole="button" accessibilityLabel={t('weetalk.theme')}>
          <IconoDeTrazo name="color-palette-outline" size={20} color={chatTheme.headerIcon} />
        </TouchableOpacity>
        {/* Un interruptor, y se dice como tal: un lector de pantalla tiene que saber si está puesto. */}
        <TouchableOpacity
          hitSlop={8}
          onPress={toggleEphemeral}
          style={[styles.ephemeralBtn, ephemeral && { backgroundColor: 'rgba(34,197,94,0.15)' }]}
          accessibilityRole="switch"
          accessibilityState={{ checked: ephemeral }}
          accessibilityLabel={t('weetalk.ephemeralMode')}
        >
          <IconoDeTrazo name={ephemeral ? 'eye-off' : 'eye-off-outline'} size={20} color={ephemeral ? tinta : chatTheme.headerIcon} />
        </TouchableOpacity>
        {ofreceOpciones && (
          <TouchableOpacity hitSlop={8} onPress={() => setOpcionesDelChat(true)} style={styles.ephemeralBtn} accessibilityRole="button" accessibilityLabel={t('wall.moreOptions')}>
            <IconoDeTrazo name="ellipsis-horizontal" size={20} color={chatTheme.headerIcon} />
          </TouchableOpacity>
        )}
      </View>

      {otraBloqueada && (
        <View style={[styles.ephemeralBanner, { backgroundColor: chatTheme.datePillBackground, flexWrap: 'wrap' }]} accessibilityLiveRegion="polite">
          <IconoDeTrazo name="ban-outline" size={14} color={chatTheme.datePillText} />
          <Text style={[styles.ephemeralBannerText, { color: chatTheme.datePillText, flexShrink: 1 }]}>{t('moderation.blockedNotice')}</Text>
          <TouchableOpacity onPress={() => { desbloquear(otherUserId!).catch(() => notify(t('moderation.blockFailed'))); }} accessibilityRole="button" accessibilityLabel={t('moderation.unblock')} hitSlop={8}>
            <Text style={[styles.ephemeralBannerText, { color: chatTheme.headerText, fontWeight: '700' }]}>{t('moderation.unblock')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {ofreceOpciones && opcionesDelChat && (
        <MenuDeSeguridad
          visible={opcionesDelChat}
          onClose={() => setOpcionesDelChat(false)}
          denuncia={{ type: 'ENTITY', id: otherUserId! }}
          identidad={otherUserId}
          nombre={other.displayName}
          surface="weetalk"
        />
      )}

      {/* Ephemeral banner */}
      {ephemeral && (
        <View style={[styles.ephemeralBanner, { backgroundColor: 'rgba(34,197,94,0.1)' }]}>
          <IconoDeTrazo name="eye-off" size={14} color={tinta} />
          <Text style={styles.ephemeralBannerText}>{t('weetalk.ephemeralOn')}</Text>
        </View>
      )}

      {/* Chat background wallpaper */}
      {!!chatWallpaper && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image
            source={{ uri: chatWallpaper }}
            style={[StyleSheet.absoluteFill, { opacity: 0.25 }]}
            contentFit="cover"
          />
        </View>
      )}

      {/* Chat — iOS: KAV with padding, Android: manual keyboard height */}
      {Platform.OS === 'ios' ? (
      <KeyboardAvoidingView
        style={styles.fill}
        behavior="padding"
        keyboardVerticalOffset={-insets.bottom + 8}
      >
        <FlatList
          style={styles.fill}
          data={mensajesVisibles}
          renderItem={renderItem}
          keyExtractor={m => m.id || `${m.senderId}-${m.timestamp}`}
          inverted
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            !messagesLoaded ? (
              <View style={styles.skeletonWrap}>
                {[0.7, 0.5, 0.85, 0.4, 0.65].map((w, i) => (
                  <View key={i} style={[styles.skeletonRow, i % 2 === 0 ? styles.rowL : styles.rowR]}>
                    <View style={[styles.skeletonBubble, { width: `${w * 70}%`, backgroundColor: chatTheme.inputBackground }]} />
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.emptyState}>
                <IconoDeTrazo name="chatbubble-ellipses-outline" size={56} color={chatTheme.inputPlaceholder} style={{ opacity: 0.3 }} />
                <Text style={[styles.emptyText, { color: chatTheme.inputPlaceholder }]}>{t('weetalk.firstMessage')}</Text>
              </View>
            )
          }
        />
        {recording ? (
          <View style={[styles.inputBar, styles.recordingBar, { backgroundColor: chatTheme.inputBarBackground, borderColor: chatTheme.inputBackground, paddingBottom: Math.max(insets.bottom, 6) }]}>
            <Animated.View style={[styles.recordingDot, { transform: [{ scale: pulseAnim }] }]} />
            <Text style={styles.recordingTime}>{Math.floor(recordDuration / 60)}:{(recordDuration % 60).toString().padStart(2, '0')}</Text>
            <View style={styles.recordingWave}>
              {[...Array(12)].map((_, i) => (
                <View key={i} style={[styles.recordingWaveBar, { height: 8 + Math.random() * 16, backgroundColor: '#EF4444', opacity: 0.4 + Math.random() * 0.6 }]} />
              ))}
            </View>
            <TouchableOpacity onPress={stopRecording} style={styles.recordingStopBtn} accessibilityRole="button" accessibilityLabel={t('weetalk.send')}>
              <IconoDireccional name="send" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={[styles.inputBar, { backgroundColor: chatTheme.inputBarBackground, borderColor: chatTheme.inputBackground, paddingBottom: Math.max(insets.bottom, 6) }]}>
            <TouchableOpacity style={[styles.cameraBtn, { backgroundColor: chatTheme.accent }]} onPress={() => setCameraOpen(true)} disabled={sending} accessibilityRole="button" accessibilityLabel={t('weetalk.photo')}>
              <IconoDeTrazo name="camera" size={20} color={chatTheme.accentText} />
            </TouchableOpacity>
            <View style={[styles.inputWrap, { backgroundColor: chatTheme.inputBackground }]}>
              <TextInput
                ref={inputRef}
                style={[styles.input, { color: chatTheme.inputText }]}
                placeholder={t('weetalk.messagePlaceholderShort')}
                placeholderTextColor={chatTheme.inputPlaceholder}
                value={text}
                onChangeText={setText}
                multiline
                maxLength={500}
                editable={!sending}
              />
              {text.trim() ? (
                <TouchableOpacity onPress={send} disabled={sending} style={[styles.sendBtn, { backgroundColor: chatTheme.accent }]} accessibilityRole="button" accessibilityLabel={t('weetalk.send')}>
                  {sending ? <ActivityIndicator size="small" color={chatTheme.accentText} /> : <IconoDireccional name="send" size={16} color={chatTheme.accentText} />}
                </TouchableOpacity>
              ) : (
                <View style={styles.inputActions}>
                  <TouchableOpacity style={styles.inputActionBtn} onPressIn={startRecording} disabled={sending} accessibilityRole="button" accessibilityLabel={t('weetalk.recordAudio')}>
                    <IconoDeTrazo name="mic-outline" size={22} color={chatTheme.inputPlaceholder} />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.inputActionBtn} onPress={pickImage} disabled={sending} accessibilityRole="button" accessibilityLabel={t('weetalk.attach')}>
                    <IconoDeTrazo name="image-outline" size={22} color={chatTheme.inputPlaceholder} />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
      ) : (
      /* Android: simple View with marginBottom for keyboard */
      <View style={[styles.fill, { marginBottom: androidKbHeight > 0 ? androidKbHeight + 16 : 24 }]}>
        <FlatList
          style={styles.fill}
          data={mensajesVisibles}
          renderItem={renderItem}
          keyExtractor={m => m.id || `${m.senderId}-${m.timestamp}`}
          inverted
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            !messagesLoaded ? (
              <View style={styles.skeletonWrap}>
                {[0.7, 0.5, 0.85, 0.4, 0.65].map((w, i) => (
                  <View key={i} style={[styles.skeletonRow, i % 2 === 0 ? styles.rowL : styles.rowR]}>
                    <View style={[styles.skeletonBubble, { width: `${w * 70}%`, backgroundColor: chatTheme.inputBackground }]} />
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.emptyState}>
                <IconoDeTrazo name="chatbubble-ellipses-outline" size={56} color={chatTheme.inputPlaceholder} style={{ opacity: 0.3 }} />
                <Text style={[styles.emptyText, { color: chatTheme.inputPlaceholder }]}>{t('weetalk.firstMessage')}</Text>
              </View>
            )
          }
        />
        {recording ? (
          <View style={[styles.inputBar, styles.recordingBar, { backgroundColor: chatTheme.inputBarBackground, borderColor: chatTheme.inputBackground, paddingBottom: androidKbHeight > 0 ? 10 : Math.max(insets.bottom, 16) }]}>
            <Animated.View style={[styles.recordingDot, { transform: [{ scale: pulseAnim }] }]} />
            <Text style={styles.recordingTime}>{Math.floor(recordDuration / 60)}:{(recordDuration % 60).toString().padStart(2, '0')}</Text>
            <View style={styles.recordingWave}>
              {[...Array(12)].map((_, i) => (
                <View key={i} style={[styles.recordingWaveBar, { height: 8 + Math.random() * 16, backgroundColor: '#EF4444', opacity: 0.4 + Math.random() * 0.6 }]} />
              ))}
            </View>
            <TouchableOpacity onPress={stopRecording} style={styles.recordingStopBtn} accessibilityRole="button" accessibilityLabel={t('weetalk.send')}>
              <IconoDireccional name="send" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={[styles.inputBar, { backgroundColor: chatTheme.inputBarBackground, borderColor: chatTheme.inputBackground, paddingBottom: androidKbHeight > 0 ? 10 : Math.max(insets.bottom, 16) }]}>
            <TouchableOpacity style={[styles.cameraBtn, { backgroundColor: chatTheme.accent }]} onPress={() => setCameraOpen(true)} disabled={sending} accessibilityRole="button" accessibilityLabel={t('weetalk.photo')}>
              <IconoDeTrazo name="camera" size={20} color={chatTheme.accentText} />
            </TouchableOpacity>
            <View style={[styles.inputWrap, { backgroundColor: chatTheme.inputBackground }]}>
              <TextInput
                ref={inputRef}
                style={[styles.input, { color: chatTheme.inputText }]}
                placeholder={t('weetalk.messagePlaceholderShort')}
                placeholderTextColor={chatTheme.inputPlaceholder}
                value={text}
                onChangeText={setText}
                multiline
                maxLength={500}
                editable={!sending}
              />
              {text.trim() ? (
                <TouchableOpacity onPress={send} disabled={sending} style={[styles.sendBtn, { backgroundColor: chatTheme.accent }]} accessibilityRole="button" accessibilityLabel={t('weetalk.send')}>
                  {sending ? <ActivityIndicator size="small" color={chatTheme.accentText} /> : <IconoDireccional name="send" size={16} color={chatTheme.accentText} />}
                </TouchableOpacity>
              ) : (
                <View style={styles.inputActions}>
                  <TouchableOpacity style={styles.inputActionBtn} onPressIn={startRecording} disabled={sending} accessibilityRole="button" accessibilityLabel={t('weetalk.recordAudio')}>
                    <IconoDeTrazo name="mic-outline" size={22} color={chatTheme.inputPlaceholder} />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.inputActionBtn} onPress={pickImage} disabled={sending} accessibilityRole="button" accessibilityLabel={t('weetalk.attach')}>
                    <IconoDeTrazo name="image-outline" size={22} color={chatTheme.inputPlaceholder} />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        )}
      </View>
      )}

      {/* Photo preview before sending */}
      <Modal visible={!!previewUri} transparent animationType="slide" onRequestClose={() => setPreviewUri(null)}>
        <View style={styles.previewModal}>
          <View style={styles.previewHeader}>
            <TouchableOpacity onPress={() => setPreviewUri(null)} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <IconoDeTrazo name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>

          <Image source={{ uri: previewUri || '' }} style={styles.previewImage} contentFit="contain" />

          <View style={styles.previewFooter}>
            <TouchableOpacity
              style={[styles.previewToggle, previewViewOnce && styles.previewToggleActive]}
              onPress={() => setPreviewViewOnce(!previewViewOnce)}
              accessibilityRole="switch"
              accessibilityState={{ checked: previewViewOnce }}
              accessibilityLabel={t('weetalk.photoOnce')}
            >
              <IconoDeTrazo name={previewViewOnce ? 'eye-off' : 'eye-outline'} size={20} color="#fff" />
              <Text style={styles.previewToggleText}>
                {previewViewOnce ? t('weetalk.viewOnceOn') : t('weetalk.keepInChat')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={[styles.previewSendBtn, { backgroundColor: chatTheme.accent }]} onPress={confirmSendImage} accessibilityRole="button" accessibilityLabel={t('weetalk.send')}>
              <IconoDireccional name="send" size={22} color={chatTheme.accentText} />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Theme picker */}
      <Modal visible={showThemePicker} transparent animationType="slide" onRequestClose={() => setShowThemePicker(false)}>
        <View style={styles.colorPickerOverlay}>
          <TouchableOpacity style={styles.colorPickerDismiss} onPress={() => setShowThemePicker(false)} />
          <View style={[styles.colorPickerSheet, { backgroundColor: chatTheme.headerBackground }]}>
            <View style={styles.sheetHandle} />

            {/* Themes section */}
            <Text style={[styles.colorPickerTitle, { color: chatTheme.headerText }]}>{t('weetalk.theme')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.themeScrollView}>
              <View style={styles.themeGrid}>
                {CHAT_THEMES.map((tema) => (
                  <TouchableOpacity
                    key={tema.id}
                    style={[
                      styles.themeOption,
                      { backgroundColor: tema.backgroundColor, borderColor: tema.accent },
                      chatThemeId === tema.id && styles.themeOptionActive,
                    ]}
                    onPress={() => pickTheme(tema.id)}
                  >
                    <View style={[styles.themePreviewBubble, { backgroundColor: tema.myBubble }]} />
                    <View style={[styles.themePreviewBubbleOther, { backgroundColor: tema.otherBubble }]} />
                    <Text style={[styles.themeOptionLabel, { color: tema.headerText }]}>{t(tema.clave)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {/* Wallpapers section */}
            <Text style={[styles.colorPickerTitle, { color: chatTheme.headerText, marginTop: 20 }]}>{t('weetalk.background')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.wallpaperScrollView}>
              <View style={styles.wallpaperGrid}>
                {CHAT_WALLPAPERS.map(w => (
                  <TouchableOpacity
                    key={w.id}
                    style={[
                      styles.wallpaperOption,
                      { backgroundColor: chatTheme.inputBackground },
                      chatWallpaper === w.url && styles.wallpaperOptionActive,
                      /* El borde del fondo elegido, con el acento de marca del tema (2026-11-05). */
                      chatWallpaper === w.url && { borderColor: theme.colors.accent },
                    ]}
                    onPress={() => pickWallpaper(w.url)}
                  >
                    {w.preview ? (
                      <Image source={{ uri: w.preview }} style={styles.wallpaperPreview} contentFit="cover" />
                    ) : (
                      <IconoDeTrazo name="ban-outline" size={24} color={chatTheme.inputPlaceholder} />
                    )}
                  </TouchableOpacity>
                ))}
                {/* Custom wallpaper option */}
                <TouchableOpacity
                  style={[styles.wallpaperOption, { backgroundColor: chatTheme.inputBackground }]}
                  onPress={pickCustomWallpaper}
                >
                  <IconoDeTrazo name="add" size={28} color={chatTheme.accent} />
                </TouchableOpacity>
              </View>
            </ScrollView>

            <TouchableOpacity
              style={[styles.doneButton, { backgroundColor: chatTheme.accent }]}
              onPress={() => setShowThemePicker(false)}
            >
              <Text style={[styles.doneButtonText, { color: chatTheme.accentText }]}>{t('common.done')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Custom camera */}
      <ChatCamera visible={cameraOpen} onClose={() => setCameraOpen(false)} onSend={handleCameraSend} />

      {/* Fullscreen image viewer (normal photos + view-once) */}
      <Modal visible={!!viewOnceImage} animationType="fade" onRequestClose={() => setViewOnceImage(null)}>
        <StatusBar barStyle="light-content" backgroundColor="#000" />
        <TouchableOpacity style={styles.viewOnceModal} activeOpacity={1} onPress={() => setViewOnceImage(null)}>
          <View style={styles.viewOnceImageWrap}>
            <Image source={{ uri: viewOnceImage || '' }} style={styles.viewOnceFullImage} contentFit="cover" onLoad={quemarSiToca} />
          </View>
          <Text style={styles.viewOnceHint}>{t('weetalk.tapToClose')}</Text>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

export default ConversationScreen;

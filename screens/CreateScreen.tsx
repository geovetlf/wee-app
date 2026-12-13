import React, { useState, useEffect, useRef , useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  Platform,
  Keyboard,
  Animated,
  Easing,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { useIdioma } from '../contexts/IdiomaContext';
import { sinEspaciadoSiSeUne } from '../i18n/caja';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useResponsive } from '../hooks/useResponsive';
import { postsService } from '../services/firestoreService';
import { uploadPostImage, uploadPostImageFromUri, uploadPostVideoFromUri } from '../services/storageService';
import { hayQueRehospedar } from '../utils/medioDeLaCara';
import { MAX_WEEL_SEC } from '../utils/publicacionDeWeeAi';
import { PostPlace, etiquetaDeLugar } from '../data/places';
import { MURO_GENERAL } from '../utils/sectionFeed';
import { nombreDeComunidad } from '../utils/comunidadesDeWee';
import type { Community } from '../services/communityService';
import { TRANSFORMAR_IDENTIDAD_EN_WEELS } from '../constants/transformarIdentidad';
import { performAvatarReplacement, uploadImageForSwap, saveFaceSwapResult } from '../services/avatarGenerationService';
import * as ImagePicker from 'expo-image-picker';
import { fuenteDelAvatar } from '../utils/avatarEnVivoFuente';
import GrabadorConAvatar, { puedeGrabarConAvatar } from '../components/crear/GrabadorConAvatar';
import { useAvatarPreparado } from '../hooks/useAvatarPreparado';
import { Image } from 'expo-image';
import { Video, ResizeMode } from 'expo-av';
import { useNavigation, useRoute, CommonActions } from '@react-navigation/native';
import { useScroll } from '../contexts/ScrollContext';
import { Timestamp } from 'firebase/firestore';
import { SPACING, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../constants/design';
import { scale } from '../utils/scale';
import {
  DURACIONES,
  EncuestaBorrador,
  MAX_IMAGENES_CON_ENCUESTA,
  MAX_OPCION,
  MAX_OPCIONES,
  MAX_PREGUNTA,
  MIN_OPCIONES,
  construirPoll,
  encuestaVacia,
  nuevaOpcion,
  opcionesDuplicadas,
  puedeLlevarEncuesta,
  validarEncuesta,
} from '../utils/pollDraft';
import AvatarDisplay from '../components/avatars/AvatarDisplay';
import EspacioDeEscritura from '../components/EspacioDeEscritura';
import { IconoWee } from '../components/icons/IconoWee';
import IconoDireccional from '../components/IconoDireccional';
import type { NombreDeIcono } from '../components/icons/trazosDeWee';
import SelectorDeEContacts from '../components/SelectorDeEContacts';
import { notify, confirmAction } from '../utils/notify';
import type { UbicacionPublica } from '../utils/locationPrivacy';
import { MARCA } from '../constants/marca';
import GrabadorDeWeel, { puedeGrabarWeel } from '../components/crear/GrabadorDeWeel';
import PonerteComoPerfilWee from '../components/crear/PonerteComoPerfilWee';
import { DURACION_SIN_MODELO_LARGO } from '../services/witeService';
import { RellenoDeMarca } from '../components/GradienteDeMarca';

interface MediaItem {
  type: 'image' | 'video';
  uri: string;
  id: string;
  aspectRatio?: number; // width / height
  /**
   * El material de la cuenta del que viene, cuando ya existe (Fase 11). Con
   * id no se descarga ni se vuelve a subir: el archivo ya está en Weë y se
   * referencia. Sin id —galería, cámara— sigue el camino de siempre.
   */
  assetId?: string;
  /** Cuánto dura un vídeo, en segundos, cuando se sabe (el paso «Ponerte como…» del Weël lo necesita). */
  segundos?: number;
}

/*
 * La encuesta mientras se escribe vive en `utils/pollDraft.ts`: los límites, qué
 * cuenta como duplicado y cómo se construye el dato final. Aquí solo se dibuja.
 */

const CreateScreen: React.FC = () => {
  const { theme } = useTheme();
  const { t, locale } = useIdioma();
  const { user } = useAuth();
  const { userProfile, activeProfileType } = useUserProfile();
  const { contentMaxWidth, width: anchoDePantalla } = useResponsive();
  /* Grabar y Subir, uno al lado del otro cuando caben holgados (tableta y escritorio); apilados en el teléfono. */
  const opcionesEnFila = anchoDePantalla >= 640;
  const navigation = useNavigation();
  const route = useRoute();
  const { triggerScrollToTop, triggerRefresh } = useScroll();
  const routeParams = (route.params as any) || {};
  const presetCommunitySlug = routeParams.communitySlug || null;
  /*
   * De dónde viene quien está publicando. Lo pone el flujo que le trajo hasta
   * aquí —el muro de una sección, el resultado de Weë Creator—, no se adivina de
   * lo que escriba. Publicar desde el Wall no trae ninguna: es lo normal.
   */
  const sourceSection: string | null = routeParams.sourceSection || null;
  // Tipo elegido en la hoja Crear (post | weel | image | video | text | question | poll)
  const presetKind: string | null = routeParams.kind || null;
  /*
   * «Haz tu Weël sobre esto» (motores de contenido, 2026-11-26): el Weël comenta una publicación (p. ej. un titular de
   * una cuenta oficial de Weë). Solo se guarda su id; el titular viaja para enseñarlo arriba, no se guarda.
   */
  const respondeA: { postId: string; titular: string } | null =
    routeParams.respondeA && typeof routeParams.respondeA.postId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(routeParams.respondeA.postId)
      ? { postId: routeParams.respondeA.postId, titular: String(routeParams.respondeA.titular ?? '').slice(0, 300) }
      : null;
  /*
   * `poll` no es una sección nueva de Weë ni una publicación aparte: es una
   * forma de ENTRAR al compositor con la encuesta ya abierta. Quien toca 📊 no
   * tiene que volver a tocar "Encuesta" al llegar.
   *
   * Es distinto de `question`, que sigue siendo lo que era: una pregunta escrita
   * en texto, sin opciones ni votos (la hoja Crear y la Ayuda la usan así).
   */
  const abreEncuesta = presetKind === 'poll';
  const composerPlaceholder = t(
    abreEncuesta ? 'composer.placeholderPollExtra' :
    presetKind === 'question' ? 'composer.placeholderQuestion' :
    presetKind === 'weel' ? 'composer.placeholderWeel' :
    presetKind === 'video' ? 'composer.placeholderVideo' :
    presetKind === 'image' ? 'composer.placeholderImage' :
    presetKind === 'text' ? 'composer.placeholderText' :
    'composer.placeholderDefault'
  );

  /*
   * MONOCROMO (2026-11-16): la tinta es #0A0A0A en claro y #FAFAFA en oscuro; las superficies son el tono del tema, sin bordes ni sombras. El único
   * color de la pantalla es el degradado de marca del botón Publicar cuando está habilitado.
   */
  const tinta = theme.dark ? '#FAFAFA' : '#0A0A0A';
  const sobreTinta = theme.dark ? '#0A0A0A' : '#FAFAFA';
  const tono = theme.colors.surface;

  const [postText, setPostText] = useState<string>(routeParams.prefill?.content || '');
  /*
   * Quien llega desde un resultado de Weë Creator trae su imagen puesta: no tiene
   * que volver a buscarla ni subirla. A partir de aquí es una imagen más —se
   * descarga, se sube y se guarda igual que una de la galería—, así que publicar
   * a mano no cambia en nada: sin `prefill.media`, esto arranca vacío como siempre.
   */
  const [attachedMedia, setAttachedMedia] = useState<MediaItem[]>(() =>
    (routeParams.prefill?.media || []).map((item: { type?: string; uri: string; aspectRatio?: number; assetId?: string }, index: number) => ({
      type: item.type === 'video' ? ('video' as const) : ('image' as const),
      uri: item.uri,
      id: `wee-${index}-${item.uri.slice(-24)}`,
      aspectRatio: item.aspectRatio,
      ...(item.assetId ? { assetId: item.assetId } : {}),
    }))
  );
  const [isPublishing, setIsPublishing] = useState(false);
  /*
   * Qué se está subiendo, dicho con lo que de verdad se sabe: el archivo
   * {n} de {total}. Antes había una barra con 5 %, 90 % y 100 % inventados
   * —`fetch` no cuenta los bytes que salen— y una barra que miente no es
   * progreso (Fase 11, C11).
   */
  const [subida, setSubida] = useState<{ n: number; total: number } | null>(null);
  /*
   * La encuesta. Llega abierta si se entró por 📊 —un solo toque desde cualquier
   * muro de Weë— y vacía en cualquier otro caso, exactamente como antes.
   */
  const [poll, setPoll] = useState<EncuestaBorrador | null>(() => (abreEncuesta ? encuestaVacia() : null));

  /*
   * A NADIE SE LE PREGUNTA CÓMO LO HIZO.
   *
   * "Cómo lo hice" —herramientas de IA, prompt y proceso— ya no se pide al
   * publicar. Publicar en Weë es contar algo, y ese bloque convertía cada
   * publicación en una ficha técnica que además nadie estaba obligado a rellenar
   * pero todos veían (fase 2E-74).
   *
   * Los tres campos siguen existiendo, pero solo los rellena Weë: cuando una
   * publicación nace de una generación, el motor YA sabe qué modelo usó y con qué
   * prompt, así que lo apunta él. Son constantes, no estado: sin interfaz que las
   * cambie, nada puede moverlas después.
   */
  const aiToolsText: string = (routeParams.prefill?.aiTools || []).join(', ');
  const aiPrompt = '';
  const aiProcess: string = routeParams.prefill?.aiProcess || '';

  /*
   * El lugar del que habla la publicación. Empieza vacío SIEMPRE, y lo escribe
   * quien publica: alguien en Lima puede estar publicando una foto de París, y
   * dar por hecho que el sitio donde está su teléfono es el sitio del que habla
   * la foto sería equivocarse en voz alta y en público.
   *
   * Por eso aquí no se consulta la ubicación del aparato ni al abrir la pantalla
   * ni al escribir: publicar sin lugar es lo normal y no cuesta nada.
   */
  /*
   * El lugar del que habla la publicación. Se elige en "Agregar ubicación", que
   * es una pantalla aparte: allí está el buscador, el catálogo y los lugares de
   * tu país. Aquí solo se guarda lo que quedó elegido y se puede quitar.
   */
  const [place, setPlace] = useState<PostPlace | undefined>(undefined);

  /*
   * DESDE DÓNDE SE PUBLICA, que no es lo mismo que el lugar de arriba.
   *
   * `place` lo escribe la persona y habla del CONTENIDO —una foto de París—;
   * esto sale del aparato y dice desde qué trozo de mundo se publicó. Por eso son
   * dos cosas y se pueden poner las dos, o ninguna, o solo una.
   *
   * El permiso, la lectura y la conversión a zona ocurren en "Agregar
   * ubicación". Aquí solo llega el resultado ya convertido: zona, radio y
   * precisión. Esta pantalla no ve ninguna coordenada en ningún momento.
   */
  const [ubicacion, setUbicacion] = useState<UbicacionPublica | undefined>(undefined);

  /*
   * LA VUELTA DE "AGREGAR UBICACIÓN".
   *
   * Esa pantalla vuelve con `merge`, así que este compositor NUNCA se desmonta y
   * lo que hubiera escrito sigue escrito. Los parámetros llegan aquí:
   *
   *   · un valor  → se pone
   *   · `null`    → se quita
   *   · ausente   → no se toca
   *
   * El sello cambia en cada vuelta. Sin él, elegir Lima, quitarlo y volver a
   * elegir Lima no dispararía nada la segunda vez, porque el parámetro sería
   * idéntico al anterior.
   */
  const selloUbicacion: string | undefined = routeParams.selloUbicacion;
  useEffect(() => {
    if (!selloUbicacion) return;
    /*
     * En web estos parámetros también viajan por la barra de direcciones, y ahí
     * un objeto se convierte en la cadena "[object Object]". Al recargar la
     * página volvería eso, no un lugar. Así que se comprueba la forma antes de
     * aceptarlo: lo que no la tenga se descarta en vez de pintarse roto.
     */
    const esLugar = (v: unknown): v is PostPlace =>
      !!v && typeof v === 'object' && typeof (v as PostPlace).label === 'string';
    const esZona = (v: unknown): v is UbicacionPublica =>
      !!v && typeof v === 'object' && typeof (v as UbicacionPublica).zona === 'string';

    const lugar = routeParams.lugarElegido;
    const zona = routeParams.ubicacionElegida;
    if (lugar !== undefined) setPlace(esLugar(lugar) ? lugar : undefined);
    if (zona !== undefined) setUbicacion(esZona(zona) ? zona : undefined);
    // Solo el sello: los otros dos se leen dentro, y volver a correr por ellos
    // repetiría la misma asignación sin motivo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selloUbicacion]);

  /** Abre la pantalla de ubicación, llevándole lo que ya hay puesto. */
  const abrirUbicacion = () =>
    (navigation as any).navigate('AgregarUbicacion', { place, ubicacion });

  /*
   * MIS PROYECTOS. Es la lista de proyectos de Weë Creator que ya existe —la
   * misma del menú ☰—, abierta encima de esta pantalla: el compositor sigue
   * montado debajo con todo lo escrito, y Back vuelve aquí. No hay un segundo
   * sistema de proyectos ni un campo nuevo en la publicación.
   */
  const abrirProyectos = () => (navigation as any).navigate('Projects');

  /*
   * A QUIÉN SE MENCIONA. Solo identidades, y solo las que salieron de la agenda:
   * el selector únicamente ofrece contactos aceptados del perfil activo, así que
   * de aquí no puede salir alguien con quien no estés conectado.
   */
  const [econtacts, setEContacts] = useState<string[]>([]);
  const [showEContacts, setShowEContacts] = useState(false);

  /*
   * DÓNDE QUIERE APARECER ESTA PUBLICACIÓN.
   *
   * Arranca con el sitio desde el que se abrió el compositor: si vienes del muro
   * de WeëTravel, Travel viene marcado; si vienes del muro general, el muro
   * general. Es lo que la persona estaba mirando, así que es la apuesta correcta
   * —pero solo una apuesta: se puede quitar y se puede añadir todo lo demás.
   *
   * Sin límite de cuántos. Una publicación puede ir al muro general y a seis
   * secciones a la vez, y sigue siendo UN documento (fase 2E-75).
   */
  const [destinos, setDestinos] = useState<string[]>(() => [sourceSection || MURO_GENERAL]);
  /*
   * «Publicar en» ofrece el Wall y las COMUNIDADES reales de la persona (2026-11-16: las experiencias —WeëChef, WeëDesign…— ya no se ofrecen aquí).
   * Sin comunidades no hay nada que elegir: la sección no se pinta y se publica en el Wall. Las publicaciones antiguas conservan su campo de sección.
   */
  const [miComunidades, setMiComunidades] = useState<Community[]>([]);
  const [comunidadElegida, setComunidadElegida] = useState<Community | null>(null);
  useEffect(() => {
    const uid = userProfile?.uid;
    if (!uid) return;
    let vivo = true;
    import('../services/communityService')
      .then(({ communityService }) => communityService.getJoinedCommunities(uid))
      .then((lista) => { if (vivo) setMiComunidades(lista); })
      .catch(() => { /* sin comunidades que ofrecer: se publica en el Wall */ });
    return () => { vivo = false; };
  }, [userProfile?.uid]);
  const alternarDestino = (id: string) =>
    setDestinos((actuales) => {
      const siguiente = actuales.includes(id) ? actuales.filter((d) => d !== id) : [...actuales, id];
      /* Siempre queda un sitio: el Wall o una comunidad. */
      return siguiente.length === 0 && !comunidadElegida ? actuales : siguiente;
    });
  const alternarComunidad = (c: Community) => setComunidadElegida((actual) => (actual?.id === c.id ? null : c));
  /*
   * El catálogo mundial —casi ochenta mil lugares— ya no se pide desde aquí:
   * quien abre el compositor para escribir dos líneas no tiene por qué pagarlo.
   * Lo carga "Agregar ubicación" al abrirse, que es cuando alguien va a buscar.
   */

  const [faceSwapLoading, setFaceSwapLoading] = useState(false);

  // Animación de pulso para el overlay de publicación
  const pulseAnim = useRef(new Animated.Value(1)).current;

  /*
   * El botón de publicar se hunde un poco al tocarlo: una escala en el hilo
   * nativo, la misma respuesta que da el "+" del Home. Es lo que convierte una
   * píldora dorada en un botón: el dedo sabe que la pulsación entró.
   */
  const presion = useRef(new Animated.Value(1)).current;
  const presionar = (hasta: number) =>
    Animated.spring(presion, { toValue: hasta, useNativeDriver: true, speed: 40, bounciness: 4 }).start();

  useEffect(() => {
    if (isPublishing) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 600,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 600,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    } else {
      pulseAnim.setValue(1);
    }
  }, [isPublishing]);

  const hasAvatar = !!userProfile?.aiAvatarPortraitUrl;

  /*
   * AVATAR EN VIVO (ver modules/avatar-en-vivo/ENGANCHE.md). Con el Perfil Weë activo, grabar un Weël con la cámara
   * abre el grabador con el avatar encima; en cualquier otro caso (web, Perfil Real, sin módulo nativo, sin imagen)
   * se queda la cámara de siempre. `useAvatarPreparado` es un hook: va aquí, nunca dentro de un condicional.
   * El grabador del avatar tiene su propio estado (`grabadorAvatarAbierto`); el de siempre es `grabadorAbierto`.
   */
  const [grabadorAvatarAbierto, setGrabadorAvatarAbierto] = useState(false);
  /* La fuente es SIEMPRE la foto del propio Perfil Weë (decisión del dueño, 2026-11-29): utils/avatarEnVivoFuente.ts. */
  const fuenteAvatar = fuenteDelAvatar({
    esWeel: presetKind === 'weel',
    perfilActivo: activeProfileType === 'hidi',
    perfil: userProfile,
    disponible: puedeGrabarConAvatar(),
  });
  const imagenAvatarWee = fuenteAvatar.tipo === 'avatar' ? fuenteAvatar.imagen : null;
  const conAvatarEnVivo = fuenteAvatar.tipo === 'avatar';
  /* Dirección del vídeo que vino del grabador con avatar: de ahí sale `conAvatar` al publicar. */
  const [videoConAvatarUri, setVideoConAvatarUri] = useState<string | null>(null);
  const { avatar: avatarWee } = useAvatarPreparado(conAvatarEnVivo ? imagenAvatarWee : null);

  const takePhotoWithFaceSwap = async (fromCamera: boolean) => {
    if (!user?.uid || !userProfile?.aiAvatarPortraitUrl) return;

    let result;
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        notify(t('composer.permissionRequired'), t('composer.cameraAccess'));
        return;
      }
      result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: false,
        base64: true,
      });
    } else {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        notify(t('composer.permissionRequired'), t('composer.galleryAccess'));
        return;
      }
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: false,
        base64: true,
      });
    }

    const asset = result.assets?.[0];
    if (result.canceled || !asset?.uri) return;

    setFaceSwapLoading(true);
    try {
      const uploadedUrl = await uploadImageForSwap(user.uid, asset.uri, asset.base64);
      const avatarImageUrl = userProfile.aiAvatarPortraitUrl;
      const swappedUrl = await performAvatarReplacement(uploadedUrl, avatarImageUrl);
      const savedUrl = await saveFaceSwapResult(user.uid, swappedUrl);

      setAttachedMedia(prev => [...prev, {
        id: `faceswap_${Date.now()}`,
        type: 'image' as const,
        uri: savedUrl,
      }]);
    } catch (error: any) {
      console.error('Error face swap:', error);
      notify(t('common.error'), t('composer.faceSwapFailed'));
    } finally {
      setFaceSwapLoading(false);
    }
  };

  const maxTextLength = 500;
  /*
   * Diez fotos en UNA publicación, no diez publicaciones.
   *
   * El sistema ya guardaba varios medios (`attachedMedia` es una lista y el post
   * los lleva en `imageUrls`); lo único que había era un tope de cuatro. Subirlo
   * es todo el cambio: ni estructura nueva, ni documentos duplicados (fase 2E-76).
   */
  const maxImages = 10;
  /*
   * Quince segundos, todos los vídeos. Antes eran 15 solo para los Weëls y tres
   * minutos para el resto; ahora es el mismo límite para cualquier vídeo de una
   * publicación. Se comprueba ANTES de subir nada y se rechaza con su duración
   * real: no se recorta, no se convierte y no interviene ninguna IA.
   */
  const isWeel = presetKind === 'weel';
  /* Weëls y vídeos de hasta 30 s (decisión del dueño, 2026-11-27: los Weëls pasan de 15 a 30 s, lo que permite Seedance 2.5; antes 15). */
  /* Un solo límite para los Weëls, el mismo en la app y en el servidor (decisión del dueño, 2026-11-27: 30 s). */
  const maxVideoDurationSeconds = MAX_WEEL_SEC;
  /* El Weël grabado con el avatar en vivo tiene el MISMO tope que cualquier Weël (MAX_WEEL_SEC, decisión del dueño 2026-11-27). */
  const maxSegundosAvatarEnVivo = MAX_WEEL_SEC;
  const notifyVideoTooLong = (seconds: number) => {
    const title = t(isWeel ? 'composer.weelTooLong' : 'composer.videoTooLong');
    /* Segundos o minutos, y con la forma que le toque a cada número. */
    const lasted = seconds < 60
      ? t('composer.seconds', { contador: Math.ceil(seconds) })
      : t('composer.minutes', { contador: Math.ceil(seconds / 60) });
    const message = t(isWeel ? 'composer.weelMaxDuration' : 'composer.videoMaxDuration',
      { maximo: maxVideoDurationSeconds, duracion: lasted });
    notify(title, message);
  };
  /*
   * El vídeo de un Weël grabado con la cámara con avatar entra por el MISMO camino que cualquier vídeo del Weël
   * (`ponerVideoDelWeel`: un solo vídeo, con el tope MAX_WEEL_SEC); además se recuerda su dirección para marcar
   * `conAvatar` al publicar.
   */
  const adjuntarVideoGrabado = (uri: string, segundos: number) => {
    if (segundos > maxSegundosAvatarEnVivo + 0.5) {
      notifyVideoTooLong(segundos);
      return;
    }
    setAttachedMedia([{ id: `video_${Date.now()}`, type: 'video', uri, segundos }]);
    setVideoConAvatarUri(uri);
  };
  const maxPollOptions = MAX_OPCIONES;
  const minPollOptions = MIN_OPCIONES;
  const isTextOverLimit = postText.length > maxTextLength;

  /*
   * ¿Está la encuesta lista? Lo decide `validarEncuesta`, que vive fuera de esta
   * pantalla y se ejecuta en las pruebas: pregunta obligatoria, entre 2 y 6
   * opciones, ninguna vacía ni repetida y ninguna más larga de la cuenta.
   */
  const validacionPoll = poll ? validarEncuesta(poll) : ({ ok: true } as const);
  const isPollValid = validacionPoll.ok;
  /* Las que dicen lo mismo que otra anterior, para marcarlas mientras se escribe. */
  const duplicadas = poll ? opcionesDuplicadas(poll.options) : [];

  /*
   * Con encuesta cabe UNA imagen; sin ella, las diez de siempre. Un vídeo y una
   * encuesta no conviven.
   */
  const topeImagenes = poll ? MAX_IMAGENES_CON_ENCUESTA : maxImages;

  /*
   * Una encuesta ES contenido: su pregunta es lo que se publica. Una publicación
   * con encuesta y sin texto libre se puede publicar, y por eso `hasContent` no
   * mira `postText` cuando hay encuesta.
   */
  const hasContent = postText.trim().length > 0 || attachedMedia.length > 0 || poll !== null;
  /*
   * UN WEËL ES UN VÍDEO (decisión del dueño, 2026-11-28): «Weël tiene que ser para un vídeo: o subir un vídeo, o la
   * cámara, se filma él y lo sube. Y la publicación sí es para que escriba». Entrar a crear un Weël —el + → Weël,
   * «Publica sobre esto» → Weël en un titular, la fila de Weëls, Weëls…— abre PRIMERO la elección del vídeo
   * (`renderElegirVideo`: Grabar o Subir de la galería). Sin vídeo no hay texto que escribir ni Publicar que tocar.
   * Quien llega con el vídeo ya puesto (un resultado de Weë AI con `prefill.media`) salta a la descripción.
   */
  const videoDelWeel = isWeel ? attachedMedia.find((m) => m.type === 'video') : undefined;
  const eligiendoVideo = isWeel && !videoDelWeel;
  const [grabadorAbierto, setGrabadorAbierto] = useState(false);
  const sePuedeGrabar = puedeGrabarWeel();
  /*
   * «PONERTE COMO <TU PERFIL WEË>» = WITE como OPCIÓN (decisión del dueño, 2026-11-28, que sustituye a «WITE por
   * defecto» del mismo día). Lo que irá POR DEFECTO al filmar con el Perfil Weë es el filtro gratuito de avatar en vivo
   * (MediaPipe en el dispositivo; ver el enganche en <GrabadorDeWeel>). Tras elegir el vídeo se va a la descripción
   * como en cualquier Weël, con una opción discreta «Ponerte como <Perfil Weë> (IA · Credits)» que abre el paso de WITE
   * (precio visible, consentimiento, tope de 15 s con sus salidas, reembolso, «Publicar sin transformar»). La duración
   * del Weël sigue siendo la normal (MAX_WEEL_SEC); los 15 s solo cuentan si se elige transformar. Con el Perfil Real no
   * hay opción. Un vídeo que ya es material de Weë AI (trae `assetId`) no se ofrece para transformar.
   */
  const caraWee = isWeel && activeProfileType === 'hidi' && !!userProfile?.uid;
  const [pasoWite, setPasoWite] = useState<'cerrado' | 'abierto' | 'hecho'>('cerrado');
  const transformadoAqui = pasoWite === 'hecho';
  /* Un vídeo grabado con el avatar en vivo ya no lleva la cara de la persona: no se ofrece transformarlo con WITE. */
  const videoEsDelAvatar = !!videoDelWeel && !!videoConAvatarUri && videoDelWeel.uri === videoConAvatarUri;
  const ofrecerPonerte = caraWee && !!videoDelWeel && !videoDelWeel.assetId && !videoEsDelAvatar && pasoWite === 'cerrado';
  const mostrarPonerte = caraWee && !!videoDelWeel && !videoDelWeel.assetId && !videoEsDelAvatar && pasoWite === 'abierto';
  /* «Grabar uno de 15 s» desde el paso de WITE: la cámara para a los 15 s y, al volver, se reabre el paso. */
  const [topeDelGrabador, setTopeDelGrabador] = useState<number | undefined>(undefined);
  const reabrirWite = useRef(false);
  /* Otro vídeo (o ninguno) es otra decisión: la opción vuelve a estar cerrada. */
  useEffect(() => { if (!videoDelWeel) setPasoWite('cerrado'); }, [videoDelWeel]);
  const canPublish = hasContent && !isTextOverLimit && !isPublishing && isPollValid && (!isWeel || !!videoDelWeel);

  const handleClose = () => {
    navigation.goBack();
  };

  // Función para seleccionar imagen de la galería
  const pickImageFromGallery = async () => {
    try {
      // En web, usar input file de HTML
      if (Platform.OS === 'web') {
        return new Promise<void>((resolve) => {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = 'image/*,video/*';
          input.multiple = true;

          input.onchange = async (e: any) => {
            const files = Array.from(e.target.files) as File[];
            const remainingSlots = topeImagenes - attachedMedia.length;
            const filesToProcess = files.slice(0, remainingSlots);

            const newMedia: MediaItem[] = [];
            for (let index = 0; index < filesToProcess.length; index++) {
              const file = filesToProcess[index];
              const isVideo = file.type.startsWith('video/');
              const uri = URL.createObjectURL(file);

              // Si es video, solo permitir 1 y sin imágenes previas
              if (isVideo) {
                if (poll) {
                  notify(t('composer.notAvailable'), t('composer.pollWithVideo'));
                  continue;
                }
                if (attachedMedia.length > 0) {
                  notify(t('composer.notAvailable'), t('composer.noVideoWithMedia'));
                  continue;
                }
                // Validar duración del video en web
                const duration = await new Promise<number>((res) => {
                  const videoEl = document.createElement('video');
                  videoEl.preload = 'metadata';
                  /* El enlace local NO se libera aquí: es el mismo que pinta la vista previa y el que se sube al publicar. */
                  videoEl.onloadedmetadata = () => res(videoEl.duration);
                  videoEl.onerror = () => res(0);
                  videoEl.src = uri;
                });
                if (duration > maxVideoDurationSeconds) {
                  notifyVideoTooLong(duration);
                  URL.revokeObjectURL(uri);
                  continue;
                }
                newMedia.push({
                  id: `video_${Date.now()}_${index}`,
                  type: 'video' as const,
                  uri,
                });
                break; // Solo 1 video permitido
              } else {
                // No permitir imágenes si ya hay un video
                if (attachedMedia.some(m => m.type === 'video')) {
                  notify(t('composer.notAvailable'), t('composer.noImagesWithVideo'));
                  continue;
                }
                newMedia.push({
                  id: `image_${Date.now()}_${index}`,
                  type: 'image' as const,
                  uri,
                });
              }
            }

            setAttachedMedia(prev => [...prev, ...newMedia]);
            resolve();
          };

          input.click();
        });
      }

      // En mobile, usar ImagePicker nativo
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permissionResult.granted) {
        Alert.alert(
          t('composer.permissionsNeeded'),
          t('composer.galleryForImages'),
          [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('composer.goToSettings'), onPress: () => ImagePicker.requestMediaLibraryPermissionsAsync() }
          ]
        );
        return;
      }

      const hasVideo = attachedMedia.some(m => m.type === 'video');
      const result = await ImagePicker.launchImageLibraryAsync({
        /*
         * ['images', 'videos'], no `MediaTypeOptions.All`.
         *
         * El enum está obsoleto y en este teléfono el selector de Google acababa
         * recibiendo la petición SIN tipos MIME, y sin tipos MIME solo enseña
         * fotos: el botón decía "Foto o vídeo" y no había forma de elegir un
         * vídeo. Comprobado con el selector del sistema: pidiendo `video/*`
         * aparecen; pidiendo los dos, aparecen los dos; sin pedir nada, ninguno.
         */
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: !hasVideo,
        selectionLimit: hasVideo ? 0 : topeImagenes - attachedMedia.length,
        quality: 0.8,
        videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
      });

      if (!result.canceled && result.assets) {
        const newMedia: MediaItem[] = [];
        for (let index = 0; index < result.assets.length; index++) {
          const asset = result.assets[index];
          const isVideo = asset.type === 'video';

          if (isVideo) {
            if (poll) {
              notify(t('composer.notAvailable'), t('composer.pollWithVideo'));
              continue;
            }
            if (attachedMedia.length > 0) {
              notify(t('composer.notAvailable'), t('composer.noVideoWithMedia'));
              continue;
            }
            // Validar duración (asset.duration viene en milisegundos)
            const durationSec = (asset.duration || 0) / 1000;
            if (durationSec > maxVideoDurationSeconds) {
              notifyVideoTooLong(durationSec);
              continue;
            }
            newMedia.push({
              id: `video_${Date.now()}_${index}`,
              type: 'video' as const,
              uri: asset.uri,
            });
            break; // Solo 1 video
          } else {
            if (attachedMedia.some(m => m.type === 'video')) {
              notify(t('composer.notAvailable'), t('composer.noImagesWithVideo'));
              continue;
            }
            const ar = asset.width && asset.height ? asset.width / asset.height : undefined;
            newMedia.push({
              id: `image_${Date.now()}_${index}`,
              type: 'image' as const,
              uri: asset.uri,
              aspectRatio: ar,
            });
          }
        }

        setAttachedMedia(prev => [...prev, ...newMedia]);
      }
    } catch (error) {
      notify(t('common.error'), t('composer.pickImagesFailed'));
    }
  };

  /*
   * ─── El vídeo del Weël ──────────────────────────────────────────────────────
   *
   * Un único sitio decide si un vídeo vale: si pasa del tope (MAX_WEEL_SEC) se avisa con su duración real y no se
   * pone —el mismo aviso de siempre (`notifyVideoTooLong`)—; si cabe, es EL vídeo del Weël (va solo, sin fotos).
   * Medio segundo de margen: una grabación cortada a los 30 s por la cámara puede medir 30,2.
   */
  const ponerVideoDelWeel = (uri: string, segundos: number) => {
    if (segundos > maxVideoDurationSeconds + 0.5) {
      notifyVideoTooLong(segundos);
      if (Platform.OS === 'web' && uri.startsWith('blob:')) URL.revokeObjectURL(uri);
      return;
    }
    setAttachedMedia([{ id: `video_${Date.now()}`, type: 'video', uri, segundos }]);
  };

  /*
   * «Recortar a 15 s» del paso de WITE: donde el sistema trae recortador (iOS), el selector de vídeos con edición y
   * el tope de WITE. En Android y en la web no hay recortador: el paso ofrece grabar uno de 15 s o elegir otro.
   */
  const recortarParaWite = Platform.OS === 'ios' ? async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: false, allowsEditing: true, videoMaxDuration: DURACION_SIN_MODELO_LARGO });
      const a = !r.canceled ? r.assets?.[0] : undefined;
      if (a) ponerVideoDelWeel(a.uri, (a.duration || 0) / 1000);
    } catch {
      notify(t('common.error'), t('composer.pickImagesFailed'));
    }
  } : undefined;

  /* «Subir de la galería»: SOLO vídeos, uno. En iOS el selector deja recortarlo al tope antes de volver. */
  const elegirVideoDelWeel = async () => {
    try {
      if (Platform.OS === 'web') {
        const input = document.createElement('input');
        input.type = 'file';
        /* MP4 o MOV: lo que el Storage de Weë acepta para un vídeo (storage.rules, videos/posts). */
        input.accept = 'video/mp4,video/quicktime';
        input.onchange = async (e: any) => {
          const file: File | undefined = e.target.files?.[0];
          if (!file) return;
          if (!file.type.startsWith('video/')) { notify(t('composer.notAvailable'), t('composer.weelNeedsVideo')); return; }
          const uri = URL.createObjectURL(file);
          const duracion = await new Promise<number>((res) => {
            const el = document.createElement('video');
            el.preload = 'metadata';
            el.onloadedmetadata = () => res(el.duration);
            el.onerror = () => res(0);
            el.src = uri;
          });
          ponerVideoDelWeel(uri, duracion);
        };
        input.click();
        return;
      }
      const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permiso.granted) {
        const otraVez = await confirmAction(t('composer.permissionsNeeded'), t('composer.galleryForVideos'), t('composer.goToSettings'), false, t);
        if (otraVez) ImagePicker.requestMediaLibraryPermissionsAsync();
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        allowsMultipleSelection: false,
        allowsEditing: Platform.OS === 'ios',
        videoMaxDuration: maxVideoDurationSeconds,
        videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
      });
      const asset = !result.canceled ? result.assets?.[0] : undefined;
      if (!asset) return;
      if (asset.type && asset.type !== 'video') { notify(t('composer.notAvailable'), t('composer.weelNeedsVideo')); return; }
      ponerVideoDelWeel(asset.uri, (asset.duration || 0) / 1000);
    } catch {
      notify(t('common.error'), t('composer.pickImagesFailed'));
    }
  };

  /* «Grabar»: la cámara en modo vídeo, con su contador y el tope (`components/crear/GrabadorDeWeel`). */
  /*
   * AVATAR EN VIVO (decisión del dueño, 2026-11-28): con el Perfil Weë activo y su foto, «Grabar» abre POR DEFECTO el
   * grabador con el avatar (`GrabadorConAvatar`: escena real nítida, solo se sustituye la cara; decisión 2026-12-13).
   * `conAvatar: false` lo usa solo «Grabar uno de 15 s» del paso de WITE, que necesita la cámara de siempre.
   */
  const grabarVideoDelWeel = (opciones?: { conAvatar?: boolean }) => {
    const usarAvatar = opciones?.conAvatar !== false;
    if (usarAvatar && fuenteAvatar.tipo === 'avatar') { setGrabadorAvatarAbierto(true); return; }
    if (!sePuedeGrabar) { notify(t('composer.notAvailable'), t('composer.weelRecordUnavailable')); return; }
    /* Perfil Weë sin foto: se le invita a ponerla y, mientras, la cámara de siempre. */
    if (usarAvatar && fuenteAvatar.tipo === 'sin-foto') notify(t('avatarLive.noPhotoTitle'), t('avatarLive.noPhotoBody'));
    setGrabadorAbierto(true);
  };

  // Función para tomar foto con la cámara
  const takePhoto = async () => {
    try {
      const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
      
      if (!permissionResult.granted) {
        /*
         * `confirmAction` y no un `Alert.alert` con botones: la cámara también se abre desde la web, y ahí
         * `Alert.alert` no pinta nada ni corre ningún botón. En el teléfono el diálogo es el mismo —Cancelar y el
         * botón de ajustes, con los mismos textos— y pedir el permiso otra vez sigue siendo lo que hace ese botón.
         */
        const otraVez = await confirmAction(
          t('composer.permissionsNeeded'),
          t('composer.cameraForPhotos'),
          t('composer.goToSettings'),
          false,
          t,
        );
        if (otraVez) ImagePicker.requestCameraPermissionsAsync();
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        /* La cámara del compositor hace fotos. Mismo cambio de enum obsoleto a lista. */
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const ar = asset.width && asset.height ? asset.width / asset.height : undefined;
        const newMedia: MediaItem = {
          id: `photo_${Date.now()}`,
          type: 'image',
          uri: asset.uri,
          aspectRatio: ar,
        };

        setAttachedMedia(prev => [...prev, newMedia]);
      }
    } catch (error) {
      notify(t('common.error'), t('composer.takePhotoFailed'));
    }
  };

  const removeMedia = (mediaId: string) => {
    setAttachedMedia(prev => prev.filter(item => item.id !== mediaId));
  };

  const detectHashtags = (text: string): string[] => {
    const hashtagRegex = /#[\w\u00c0-\u024f\u1e00-\u1eff]+/gi;
    return text.match(hashtagRegex) || [];
  };

  const detectLinks = (text: string): string[] => {
    const linkRegex = /https?:\/\/[^\s]+/gi;
    return text.match(linkRegex) || [];
  };

  const handlePublish = async () => {
    if (!canPublish || !user || !userProfile) {
      notify(t('common.error'), t('composer.mustSignIn'));
      return;
    }

    // Cerrar teclado inmediatamente
    Keyboard.dismiss();

    /* Sin el texto de la publicación en el registro: es de la persona, no del diagnóstico. */
    console.log('🚀 Iniciando publicación...', attachedMedia.length, 'adjuntos');

    setIsPublishing(true);
    setSubida(null);

    try {
      // Subir media a Firebase Storage si hay
      let imageUrls: string[] = [];
      let thumbnailUrls: string[] = [];
      let videoUrl: string | undefined;
      /*
       * QUÉ MATERIAL ES CADA ARCHIVO, alineado con `imageUrls`. Es lo que une
       * la publicación con el material y, por él, con el trabajo que lo hizo:
       * antes al publicar sobrevivía solo el nombre de la herramienta. `null`
       * donde el archivo vino de la galería y no es material de nadie todavía.
       */
      const assetIds: (string | null)[] = [];
      let videoAssetId: string | undefined;

      if (attachedMedia.length > 0) {
        const isVideoPost = attachedMedia[0].type === 'video';

        if (isVideoPost) {
          // Subir el vídeo al Storage de Weë, a la carpeta de la cara que publica (sin Cloudinary, 2026-11-26)
          const media = attachedMedia[0];
          /*
           * UN VÍDEO QUE YA ES MATERIAL NO SE VUELVE A SUBIR. Viene de Weë AI
           * con su id: el archivo está en el Storage de Weë y se referencia.
           * Antes un vídeo generado ni siquiera llegaba aquí; ahora llega y no
           * se copia (Fase 11).
           */
          /*
           * PRIV-07A (2026-11-27): salvo con un Perfil Weë, si la dirección del material lleva la carpeta de la cuenta
           * (`utils/medioDeLaCara.ts`). Entonces se sube a la carpeta de esa cara, como cualquier vídeo nuevo.
           */
          if (media.assetId && !hayQueRehospedar(media.uri, userProfile?.uid, user.uid)) {
            videoUrl = media.uri;
            videoAssetId = media.assetId;
          } else {
          try {
            setSubida({ n: 1, total: 1 });
            videoUrl = await uploadPostVideoFromUri(media.uri, userProfile?.uid || user.uid);
            console.log('✅ Video subido:', videoUrl);
          } catch (error) {
            console.error('Error uploading video:', error);
            /* El detalle técnico va al registro, no a la persona: `notify` avisa también en web. */
            notify(t('composer.videoUploadFailed'), t('composer.uploadErrorBody'));
            setIsPublishing(false);
            return;
          }
          }
        } else {
          // Subir imágenes
          console.log('📤 Subiendo', attachedMedia.length, 'imágenes...');

          for (let i = 0; i < attachedMedia.length; i++) {
            const media = attachedMedia[i];
            try {
              console.log(`🖼️ Subiendo imagen ${i + 1}/${attachedMedia.length}:`, media.id);

              /*
               * UNA IMAGEN QUE YA ES MATERIAL NO SE DESCARGA NI SE VUELVE A
               * SUBIR. Antes se hacía justo eso: `fetch` del archivo que ya
               * estaba en Weë, y otra subida a Cloudinary. Tres copias del
               * mismo píxel. Con id, se referencia (Fase 11).
               */
              if (media.assetId) {
                /* PRIV-07A: con un Perfil Weë, lo que vive en la carpeta de la cuenta se sube a la de la cara. */
                const propia = hayQueRehospedar(media.uri, userProfile?.uid, user.uid)
                  ? (await uploadPostImageFromUri(media.uri, userProfile!.uid)).fullSize
                  : media.uri;
                imageUrls.push(propia);
                thumbnailUrls.push(propia);
                assetIds.push(media.assetId);
                continue;
              }

              setSubida({ n: i + 1, total: attachedMedia.length });
              const response = await fetch(media.uri);
              if (!response.ok) {
                throw new Error(t('composer.imageFetchFailed', { estado: response.status, texto: response.statusText }));
              }
              const blob = await response.blob();
              console.log('✅ Blob creado, tamaño:', blob.size, 'bytes');

              const { fullSize, thumbnail } = await uploadPostImage(blob, userProfile?.uid || user.uid);

              console.log('✅ Imagen full size subida:', fullSize);
              console.log('✅ Thumbnail subido:', thumbnail);
              imageUrls.push(fullSize);
              thumbnailUrls.push(thumbnail);
              assetIds.push(null);
            } catch (error) {
              console.error('Error uploading image:', error);
              notify(t('composer.imageUploadFailed'), t('composer.uploadErrorBody'));
              setIsPublishing(false);
              return;
            }
          }
        }
      }

      // Extraer hashtags del texto
      const hashtags = detectHashtags(postText);
      console.log('🏷️ Hashtags encontrados:', hashtags);

      // Calcular aspect ratios de las imágenes adjuntas
      const imageAspectRatios = attachedMedia
        .filter(m => m.type === 'image')
        .map(m => m.aspectRatio || 4 / 3);

      // Crear el post en Firestore (usar uid del perfil activo)
      // Herramientas de IA: "Kling, ElevenLabs" -> ["Kling", "ElevenLabs"]
      const aiToolsList = aiToolsText.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 6);

      const postData: any = {
        userId: userProfile?.uid || user.uid,
        content: postText.trim(),
        imageUrls,
        imageUrlsThumbnails: thumbnailUrls,
        ...(imageUrls.length > 0 ? { imageAspectRatios } : {}),
        ...(videoUrl ? { videoUrl } : {}),
        ...(videoUrl && isWeel ? { isWeel: true } : {}),
        /* Marca de los Weëls grabados con el avatar en vivo: solo la pone este flujo, nunca otra cosa. */
        ...(videoUrl && isWeel && videoConAvatarUri && attachedMedia[0]?.uri === videoConAvatarUri ? { conAvatar: true } : {}),
        /*
         * De qué material salió cada archivo, cuando ya es material de la
         * cuenta. Por él se llega al trabajo, al paso y a la generación: la
         * publicación deja de perder su procedencia al publicar (Fase 11).
         */
        ...(assetIds.some(Boolean) ? { assetIds } : {}),
        ...(videoAssetId ? { videoAssetId } : {}),
        ...(aiToolsList.length > 0 ? { aiTools: aiToolsList } : {}),
        // El contexto y el lugar: cada uno por su lado, y solo si existen.
        ...(sourceSection ? { sourceSection } : {}),
        // Solo el lugar estructurado: las publicaciones nuevas no escriben
        // `placeLabel`, que es el campo de las anteriores. Así los dos nunca
        // conviven y no pueden contradecirse.
        ...(place ? { place } : {}),
        /*
         * Desde dónde se publicó, si se quiso decir. Ya viene convertida: zona,
         * radio y precisión. Lo que sale del GPS no llega hasta aquí.
         */
        ...(ubicacion ? { ubicacion } : {}),
        /*
         * A quién se menciona. Identidades salidas de la agenda del perfil
         * activo, y nada más: este campo ETIQUETA. Ninguna relación de ËContact
         * se crea, se acepta ni se modifica al publicar.
         */
        ...(econtacts.length > 0 ? { econtacts } : {}),
        // Dónde quiere aparecer. UN documento, varios sitios donde se lee.
        ...(destinos.length > 0 ? { destinations: destinos } : {}),
        ...(aiPrompt.trim() ? { aiPrompt: aiPrompt.trim() } : {}),
        ...(aiProcess.trim() ? { aiProcess: aiProcess.trim() } : {}),
        ...(respondeA ? { respondeA: { postId: respondeA.postId } } : {}),
        likes: 0,
        comments: 0,
        shares: 0,
        views: 0,
        isPrivate: false,
        hashtags,
        // Voting system (initialize with 0)
        agreementCount: 0,
        disagreementCount: 0,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      };

      // Comunidad elegida en «Publicar en»: la misma forma de siempre (communityId + communitySlug).
      if (comunidadElegida?.id && !presetCommunitySlug) {
        postData.communityId = comunidadElegida.id;
        postData.communitySlug = comunidadElegida.slug;
      }

      // If posting from a community, resolve and attach communityId
      if (presetCommunitySlug) {
        try {
          const { communityService } = await import('../services/communityService');
          const comm = await communityService.getCommunityBySlug(presetCommunitySlug);
          if (comm?.id) {
            postData.communityId = comm.id;
            postData.communitySlug = presetCommunitySlug;
          }
        } catch (e) {
          console.warn('Could not resolve community:', e);
        }
      }

      /*
       * La encuesta, si la hay. Un solo documento: `poll` es un campo del post,
       * igual que `imageUrls` o `place`, y viaja con sus `destinations`.
       *
       * `construirPoll` la valida otra vez antes de escribirla —la pantalla ya
       * no deja publicar sin ella, pero un dato que va a Firestore no se fía de
       * un botón— y genera SOLO el formato nuevo: pregunta propia, ids estables,
       * `counts` a cero y `allowChange`. Ni `votedBy` ni `options[].votes`.
       */
      if (poll) {
        postData.poll = construirPoll(poll, {
          ahoraMs: Date.now(),
          sello: (ms) => Timestamp.fromMillis(ms),
        });
      }

      console.log('💾 Guardando post en Firestore...');
      const postId = await postsService.create(postData);
      console.log('✅ Post creado con ID:', postId);

      // Limpiar formulario
      setPostText('');
      setAttachedMedia([]);
      setSubida(null);
      setPoll(null);

      // Volver al Home, refresh feed y scroll to top para ver el nuevo post
      navigation.goBack();
      triggerRefresh();
      triggerScrollToTop();

    } catch (error) {
      console.error('Error publishing post:', error);
      notify(t('composer.publishFailed'), t('composer.publishErrorBody'));
    } finally {
      setIsPublishing(false);
    }
  };

  /*
   * ─── El papel: una hoja grande y limpia ───────────────────────────────────
   *
   * Es lo principal de la pantalla y se nota: un marco muy fino, esquinas
   * generosas, mucho blanco y una sola frase gris esperando —"Escribe algo…"—.
   * Sin título encima, sin línea de ayuda, sin emoji ni # ni @: quien entra,
   * escribe. Lo único que acompaña al texto es cuánto lleva de cuánto cabe, en
   * la esquina de abajo, desde el principio —"0/500"— para que nadie se lleve
   * una sorpresa al final.
   */
  const renderTextInput = () => (
    <View style={[styles.tarjetaTexto, { backgroundColor: tono }]}>
      <TextInput
        style={[styles.textInput, { color: theme.colors.text }]}
        placeholder={composerPlaceholder}
        placeholderTextColor={theme.colors.textSecondary}
        value={postText}
        onChangeText={setPostText}
        multiline
        maxLength={maxTextLength + 50} // Permitir exceso para mostrar error
        textAlignVertical="top"
        autoFocus={false}
        accessibilityLabel={t('composer.postTextLabel')}
      />
      <Text style={[styles.textoContador, { color: isTextOverLimit ? theme.colors.error : theme.colors.textSecondary }]}>
        {postText.length}/{maxTextLength}
      </Text>
      {/* «Haz tu Weël sobre esto»: de qué titular habla este Weël (el titular es del medio y no se traduce). */}
      {respondeA ? (
        <Text style={[styles.kindHint, { color: theme.colors.text }]} numberOfLines={2}>
          {t('weels.motorSobre', { titular: respondeA.titular })}
        </Text>
      ) : null}
      {/*
        WITE (2026-11-26): ponerte en el lugar de tu Perfil Weë en una FOTO o en un VIDEO de hasta 15 s, a mano al
        publicar (decisión del dueño). Las dos abren la misma pantalla con su `tipo`. Ocultas mientras el flag esté apagado.
        «Entra en la escena» NO va aquí: es creación y vive en WeëAI → Herramientas (el compositor se queda limpio).
      */}
      {TRANSFORMAR_IDENTIDAD_EN_WEELS && (
        <View style={styles.entradasWite}>
          {([
            { tipo: 'foto', icono: 'camara', clave: 'weels.witeTitlePhoto' },
            { tipo: 'video', icono: 'weels', clave: 'weels.witeEntryVideo' },
          ] as const).map((e) => (
            <TouchableOpacity
              key={e.tipo}
              onPress={() => (navigation as any).navigate('TransformarIdentidad', { tipo: e.tipo })}
              accessibilityRole="button"
              style={[styles.entradaWite, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}
            >
              <IconoWee name={e.icono} size={18} color={tinta} />
              <Text style={[styles.entradaWiteTexto, { color: tinta }]} numberOfLines={1}>{t(e.clave)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );

  /*
   * ─── Lo que puedes añadir, con su nombre y al alcance del pulgar ───────────
   *
   * Antes esto eran iconos sueltos en una barra flotante anclada al fondo de la
   * pantalla —a dos mil píxeles del texto en un móvil alto— y dos cajas grandes
   * flotando en medio. Nadie sabía que el icono de galería también acepta vídeo,
   * porque un icono no lo dice.
   *
   * Ahora es una fila de botones CON NOMBRE justo debajo de lo que escribes. Se
   * desliza si no caben. Cada uno se enciende cuando lo que ofrece ya está puesto,
   * así que la fila también sirve para ver de un vistazo qué lleva la publicación
   * (fase 2E-74).
   */
  /*
   * Tener encuesta ya no apaga la cámara. Cabe una foto —"¿cuál de estos dos
   * logos?" es el uso más natural que hay—, así que lo que cambia con encuesta
   * es el TOPE, no el permiso. El vídeo sigue yendo solo.
   */
  const sinSitioParaMedios = attachedMedia.length >= topeImagenes || attachedMedia.some((m) => m.type === 'video');
  /* Cuántas fotos llevas puestas. Un vídeo no se cuenta: va solo, sin fotos. */
  const fotosPuestas = attachedMedia.filter((m) => m.type === 'image').length;

  /*
   * ─── Las herramientas del compositor ──────────────────────────────────────
   *
   * UNA FILA, las seis a la vista, sin "Más" ni "…" ni nada que desplegar. Cada
   * una es un icono de trazo fino dentro de un cuadrado muy suave y su nombre
   * debajo: se ve de un golpe todo lo que cabe en una publicación y se toca sin
   * apuntar. La que ya está puesta se enciende —fondo dorado pálido, icono
   * dorado—, así que la fila también dice qué lleva la publicación.
   *
   * `acento` es para Mis proyectos: no es un adjunto, es una puerta al
   * ecosistema de Weë Creator, y el icono dorado lo dice sin cambiar la fila.
   */
  const Accion: React.FC<{ icono: NombreDeIcono; texto: string; onPress: () => void; apagada?: boolean; activa?: boolean; insignia?: string }> = ({ icono, texto, onPress, apagada, activa, insignia }) => (
    <TouchableOpacity
      onPress={onPress}
      disabled={apagada}
      activeOpacity={0.7}
      style={[styles.accion, apagada && styles.accionApagada]}
      accessibilityRole="button"
      accessibilityLabel={insignia ? t('composer.actionWithBadge', { accion: texto, insignia }) : texto}
      accessibilityState={{ disabled: !!apagada, selected: !!activa }}
    >
      {/* Encendida = tinta invertida (el cuadrado toma la tinta y el icono el fondo); apagada, trazo gris. */}
      <View style={[styles.accionIcono, { backgroundColor: activa ? tinta : tono }]}>
        <IconoWee name={icono} size={scale(22)} color={activa ? sobreTinta : apagada ? theme.colors.textSecondary : tinta} />
        {/* El recuento va en la esquina del icono, no dentro del nombre: así el nombre sigue siendo UNA palabra. */}
        {!!insignia && (
          <View style={[styles.accionInsignia, { backgroundColor: activa ? sobreTinta : tinta }]}>
            <Text style={[styles.accionInsigniaTexto, { color: activa ? tinta : sobreTinta }]}>{insignia}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.accionTexto, { color: activa ? tinta : theme.colors.textSecondary }]} numberOfLines={1}>
        {texto}
      </Text>
    </TouchableOpacity>
  );

  /* Cámara, Galería, ËContact, Lugar, Encuesta y Proyectos: una palabra cada una, en una fila que se desliza con suavidad si no caben. */
  const renderAcciones = () => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.accionesScroll}
      contentContainerStyle={styles.acciones}
      keyboardShouldPersistTaps="handled"
    >
      {/* En un Weël el vídeo ya está elegido (paso 1): Cámara, Galería y Encuesta no aplican y no se enseñan (2026-11-28). */}
      {!isWeel && <Accion icono="camara" texto={t('composer.camera')} onPress={takePhoto} apagada={Platform.OS === 'web' || sinSitioParaMedios} />}
      {/* Una sola puerta para foto y vídeo; ya puesta, dice cuántas caben ("3/10"). */}
      {!isWeel && <Accion
        icono="galeria"
        texto={t('composer.gallery')}
        insignia={fotosPuestas > 0 ? `${fotosPuestas}/${topeImagenes}` : undefined}
        onPress={pickImageFromGallery}
        apagada={sinSitioParaMedios}
        activa={attachedMedia.length > 0}
      />}
      {/* ËContact es el nombre universal de la función en todos los idiomas. */}
      <Accion
        icono="econtact"
        texto={t('composer.econtact')}
        onPress={() => setShowEContacts((v) => !v)}
        activa={econtacts.length > 0 || showEContacts}
        insignia={econtacts.length > 0 ? String(econtacts.length) : undefined}
      />
      <Accion icono="lugar" texto={t('composer.place')} onPress={abrirUbicacion} activa={!!place || !!ubicacion} />
      {!isWeel && <Accion icono="encuesta" texto={t('composer.poll')} onPress={handlePollPress} activa={!!poll} />}
      <Accion icono="carpeta" texto={t('composer.projects')} onPress={abrirProyectos} />
    </ScrollView>
  );

  /*
   * ─── PUBLICAR EN ──────────────────────────────────────────────────────────
   *
   * Un rótulo pequeño y, debajo, los destinos: se entiende sin explicarlo. Cada
   * uno es un chip con su cara, su nombre y un aro a la derecha; el elegido se
   * tiñe de crema, afina su borde en dorado y rellena el aro con el check. El
   * amarillo es un acento, no un fondo. Se pueden marcar uno, varios o todos:
   * es una selección, y se ve como tal —no como una lista de sitios a los que
   * ir—.
   *
   * Los chips tienen su ancho natural y se reparten el que sobra: en un
   * teléfono caben dos por fila; en pantallas anchas, tres o cuatro. Y el aro
   * está SIEMPRE puesto, elegido o no, para que la rejilla no salte bajo el
   * dedo al marcar el segundo.
   */

  /*
   * ─── Crear con IA ─────────────────────────────────────────────────────────
   *
   * UNA sola entrada discreta a la portada de WeëAI. Las cinco fichas de experiencias que había aquí se retiraron (2026-11-16): WeëAI se elige
   * en su portada y lo creado vuelve a este compositor por «Proyectos». No lleva parámetros: ningún flujo del compositor los necesita.
   */
  const renderCrearConIA = () => (
    <TouchableOpacity
      onPress={() => (navigation as any).navigate('WeeCreator')}
      activeOpacity={0.7}
      style={[styles.crearIA, { backgroundColor: tono }]}
      accessibilityRole="button"
      accessibilityLabel={t('composer.createWithAi')}
    >
      <IconoWee name="chispas" size={scale(20)} color={tinta} />
      <Text style={[styles.crearIATexto, { color: tinta }]} numberOfLines={1}>{t('composer.createWithAi')}</Text>
    </TouchableOpacity>
  );

  /* PUBLICAR EN: el Wall y las comunidades de la persona, en filas limpias (icono + nombre + marca de selección en tinta invertida). Sin comunidades no se pinta. */
  const renderDestinos = () => {
    if (miComunidades.length === 0) return null;
    const fila = (key: string, icono: 'globo' | 'comunidades', nombre: string, elegido: boolean, onPress: () => void) => (
      <TouchableOpacity
        key={key}
        onPress={onPress}
        activeOpacity={0.7}
        style={[styles.destino, { backgroundColor: elegido ? tono : 'transparent' }]}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: elegido }}
        /* En la web `accessibilityState` no llega al DOM; `aria-checked` sí, y en nativo es lo mismo. */
        aria-checked={elegido}
        accessibilityLabel={nombre}
      >
        <IconoWee name={icono} size={scale(22)} color={tinta} />
        <Text style={[styles.destinoTexto, { color: tinta }]} numberOfLines={1}>{nombre}</Text>
        {/* El hueco de la marca está SIEMPRE: la lista no salta al marcar. */}
        <View style={[styles.destinoCheck, { backgroundColor: elegido ? tinta : 'transparent' }]}>
          {elegido && <IconoWee name="marca" size={scale(14)} color={sobreTinta} />}
        </View>
      </TouchableOpacity>
    );
    return (
      <View style={styles.destinos}>
        <Text style={[styles.destinosRotulo, { color: theme.colors.textSecondary }, sinEspaciadoSiSeUne(t('composer.publishIn'))]} accessibilityRole="header">
          {t('composer.publishIn')}
        </Text>
        <View style={styles.destinosLista}>
          {fila(MURO_GENERAL, 'globo', t('composer.generalWall'), destinos.includes(MURO_GENERAL), () => alternarDestino(MURO_GENERAL))}
          {miComunidades.map((c) => fila(c.id || c.slug, 'comunidades', nombreDeComunidad(c, t, locale), comunidadElegida?.id === c.id, () => alternarComunidad(c)))}
        </View>
      </View>
    );
  };

  /*
   * ─── Publicar: el botón principal de Weë ──────────────────────────────────
   *
   * Grande, dorado, con las esquinas redondas del todo y el avión de papel. Va
   * fijo al pie, dentro del espacio que respeta el teclado, así que se alcanza
   * con el pulgar y no se queda debajo de nada. Sus estados se ven sin leer:
   * apagado es amarillo pálido con el texto gris; listo es dorado con sombra
   * corta; al tocarlo se hunde; publicando enseña la rueda y no admite un
   * segundo toque —`canPublish` ya es falso mientras se publica—. Lo que pasa
   * al terminar es lo de siempre: vuelve al muro y lo refresca.
   */
  /* El ÚNICO botón principal: degradado de marca cuando está habilitado; deshabilitado, superficie gris tenue. Sin sombra. */
  const renderPublicar = () => (
    <View style={[styles.publicarZona, { backgroundColor: theme.colors.background, maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}>
      <Animated.View style={{ transform: [{ scale: presion }] }}>
        <TouchableOpacity
          onPress={handlePublish}
          onPressIn={() => canPublish && presionar(0.97)}
          onPressOut={() => presionar(1)}
          disabled={!canPublish}
          activeOpacity={0.9}
          style={[styles.publicar, { backgroundColor: canPublish ? theme.colors.accent : tono }]}
          accessibilityRole="button"
          accessibilityLabel={t(isPublishing ? 'composer.publishing' : 'composer.publish')}
          accessibilityState={{ disabled: !canPublish, busy: isPublishing }}
        >
          {canPublish && <RellenoDeMarca radio={BORDER_RADIUS.full} />}
          {isPublishing ? (
            <ActivityIndicator size="small" color="#1F2937" />
          ) : (
            <IconoWee name="enviar" size={scale(20)} color={canPublish ? '#1F2937' : theme.colors.textSecondary} />
          )}
          <Text style={[styles.publicarTexto, { color: canPublish ? '#1F2937' : theme.colors.textSecondary }]}>
            {t(isPublishing ? 'composer.publishing' : 'composer.publish')}
          </Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );

  /*
   * La agenda solo se monta cuando alguien la abre —o cuando ya hay a quien
   * quitar—. Así abrir el compositor para escribir dos líneas no dispara ninguna
   * consulta, igual que el catálogo de lugares no se descarga hasta que hace
   * falta. La lista y su estado vacío viven en el componente.
   */
  const renderEContacts = () =>
    showEContacts || econtacts.length > 0 ? (
      <View style={[styles.panel, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
        <View style={styles.howBody}>
          <SelectorDeEContacts elegidos={econtacts} onCambiar={setEContacts} />
          {econtacts.length > 0 && (
            <TouchableOpacity
              onPress={() => setEContacts([])}
              activeOpacity={0.7}
              accessibilityLabel={t('composer.removeMentions', { contador: econtacts.length })}
            >
              <Text style={[styles.howHint, { color: theme.colors.accentDark }]}>
                {t('composer.removeMentions', { contador: econtacts.length })}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    ) : null;

  /*
   * ─── El lugar elegido: un chip, no una tarjeta ────────────────────────────
   *
   * Va justo debajo de lo que escribes y antes de las acciones, como parte de
   * la publicación y no como un ajuste. Un chip por cosa: el LUGAR del que
   * habla la publicación y, si la hay, la ZONA desde la que publicas. Son dos
   * cosas distintas y se quitan por separado, cada una con su aspa.
   *
   * No hay "Cambiar": tocar "Ubicación" abre el selector otra vez. Y si no hay
   * nada puesto, no se pinta nada: el hueco no existe.
   */
  const renderLugar = () =>
    place || ubicacion ? (
      <View style={styles.lugarFila}>
        {!!place && (
          <View
            style={[styles.chipLugar, { backgroundColor: tono, borderColor: 'transparent' }]}
            accessibilityLabel={t('composer.placeIs', { lugar: etiquetaDeLugar({ place }, locale) || '' })}
          >
            <IconoWee name="lugar" size={scale(16)} color={tinta} />
            <Text style={[styles.chipLugarTexto, { color: tinta }]} numberOfLines={1}>
              {etiquetaDeLugar({ place }, locale)}
            </Text>
            <TouchableOpacity
              onPress={() => setPlace(undefined)}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('composer.removePlace')}
            >
              <IconoWee name="cerrar" size={scale(16)} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
        )}
        {!!ubicacion && (
          <View
            style={[styles.chipLugar, { backgroundColor: tono, borderColor: 'transparent' }]}
            accessibilityLabel={t('composer.postingFromZone')}
          >
            <IconoWee name="lugar" size={scale(16)} color={tinta} />
            <Text style={[styles.chipLugarTexto, { color: tinta }]} numberOfLines={1}>
              {t('composer.approxZone')}
            </Text>
            <TouchableOpacity
              onPress={() => setUbicacion(undefined)}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('composer.removeMyLocation')}
            >
              <IconoWee name="cerrar" size={scale(16)} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
        )}
      </View>
    ) : null;

  /*
   * ─── Lo que llevas puesto, en MINIATURAS ──────────────────────────────────
   *
   * Cada foto ocupaba el ancho entero y 280 de alto. Con una se veía bien; con
   * diez —que es lo que ahora caben— eran casi tres mil píxeles de scroll antes
   * de llegar al botón de publicar: nadie las vería juntas nunca.
   *
   * En tira de miniaturas se ven las diez de un vistazo, se quita cualquiera por
   * su aspa y al final está el hueco punteado para seguir añadiendo, que es
   * donde la mano lo busca.
   */
  /*
   * ─── Paso 1 del Weël: el vídeo ──────────────────────────────────────────────
   *
   * Dos caminos y nada más, con su nombre y una línea que dice qué pasa al tocarlo: Grabar (la cámara en modo
   * vídeo, frontal, con el tope a la vista) o Subir de la galería (solo vídeos). Encima, de qué titular hablará el
   * Weël si se vino de uno, y la regla del formato —vertical, hasta 30 s— fuera de cualquier campo (leyes de UX
   * §2.3). En la web, si el navegador no graba en MP4, «Grabar» se queda apagado y dice por qué.
   */
  const OpcionDeVideo: React.FC<{ icono: NombreDeIcono; titulo: string; detalle: string; onPress: () => void; apagada?: boolean }> = ({ icono, titulo, detalle, onPress, apagada }) => (
    <TouchableOpacity
      onPress={onPress}
      disabled={apagada}
      activeOpacity={0.8}
      style={[styles.opcionVideo, { backgroundColor: tono }, apagada && styles.accionApagada]}
      accessibilityRole="button"
      accessibilityLabel={titulo}
      accessibilityHint={detalle}
      accessibilityState={{ disabled: !!apagada }}
    >
      <View style={[styles.opcionVideoIcono, { backgroundColor: apagada ? theme.colors.background : tinta }]}>
        <IconoWee name={icono} size={scale(26)} color={apagada ? theme.colors.textSecondary : sobreTinta} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.opcionVideoTitulo, { color: tinta }]} numberOfLines={2}>{titulo}</Text>
        <Text style={[styles.opcionVideoDetalle, { color: theme.colors.textSecondary }]} numberOfLines={3}>{detalle}</Text>
      </View>
      {/* Direccional: en árabe, hebreo y persa apunta a la izquierda. */}
      <IconoDireccional name="chevron-forward" size={scale(20)} color={theme.colors.textSecondary} />
    </TouchableOpacity>
  );

  const renderElegirVideo = () => (
    <View style={styles.elegirVideo}>
      {respondeA ? (
        <View style={[styles.sobreTitular, { backgroundColor: tono }]}>
          <Text style={[styles.sobreTitularTexto, { color: tinta }]} numberOfLines={3}>
            {t('weels.motorSobre', { titular: respondeA.titular })}
          </Text>
        </View>
      ) : null}
      <Text style={[styles.elegirVideoTitulo, { color: tinta }]} accessibilityRole="header">{t('composer.weelPickTitle')}</Text>
      <Text style={[styles.elegirVideoPie, { color: theme.colors.textSecondary }]}>
        {t('publicar.formatoWeelDesc', { segundos: maxVideoDurationSeconds })}
      </Text>
      <View style={[styles.opcionesVideo, opcionesEnFila && styles.opcionesVideoAncho]}>
        <OpcionDeVideo
          icono="camaraCine"
          titulo={t('composer.weelRecord')}
          detalle={t(sePuedeGrabar || conAvatarEnVivo ? 'composer.weelRecordDesc' : 'composer.weelRecordUnavailable', { segundos: maxVideoDurationSeconds })}
          onPress={() => grabarVideoDelWeel()}
          apagada={!sePuedeGrabar && !conAvatarEnVivo}
        />
        <OpcionDeVideo
          icono="galeria"
          titulo={t('composer.weelUpload')}
          detalle={t('composer.weelUploadDesc', { segundos: maxVideoDurationSeconds })}
          onPress={elegirVideoDelWeel}
        />
      </View>
    </View>
  );

  /*
   * ─── Paso 2 del Weël: el vídeo elegido, grande y en vertical ────────────────
   * Se ve y se oye antes de publicar, y «Cambiar vídeo» devuelve al paso 1 sin perder lo escrito. Un vídeo que ya es
   * material de Weë AI (trae `assetId`) no se cambia aquí: se cambia volviendo a su resultado.
   */
  const renderVideoDelWeel = () => videoDelWeel ? (
    <View style={styles.videoDelWeel}>
      <View style={[styles.videoDelWeelMarco, { backgroundColor: '#000' }]} accessible accessibilityLabel={t('composer.weelVideoLabel')}>
        <Video
          source={{ uri: videoDelWeel.uri }}
          style={StyleSheet.absoluteFill}
          /* En la web expo-av pinta el vídeo a su tamaño natural: sin esto, uno de 1080×1920 se recorta en el marco. */
          videoStyle={{ width: '100%', height: '100%' }}
          resizeMode={ResizeMode.CONTAIN}
          shouldPlay={false}
          useNativeControls
          isLooping
        />
      </View>
      {/* Transformado aquí con WITE: se dice como quién, y se puede volver a empezar con otro vídeo. */}
      {transformadoAqui && userProfile ? (
        <Text style={[styles.transformadoComo, { color: theme.colors.textSecondary }]} numberOfLines={1}>{t('weels.ponerteDone', { nombre: userProfile.displayName || t('composer.you') })}</Text>
      ) : null}
      {/* WITE como opción (2026-11-28): discreta y dice que es IA y cuesta Credits. Admite hasta 30 s: el servidor elige Seedance 2.0 o 2.5 por la duración. */}
      {ofrecerPonerte && userProfile ? (
        <TouchableOpacity
          onPress={() => setPasoWite('abierto')}
          activeOpacity={0.75}
          style={[styles.opcionWite, { borderColor: theme.colors.border }]}
          accessibilityRole="button"
          accessibilityLabel={t('weels.ponerteTitle', { nombre: userProfile.displayName || t('composer.you') })}
          accessibilityHint={t('weels.ponerteOptionHint')}
        >
          <IconoWee name="perfilWee" size={scale(18)} color={tinta} />
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <Text style={[styles.cambiarVideoTexto, { color: tinta }]} numberOfLines={1}>{t('weels.ponerteTitle', { nombre: userProfile.displayName || t('composer.you') })}</Text>
            <Text style={[styles.transformadoComo, { color: theme.colors.textSecondary }]} numberOfLines={2}>
              {t('weels.ponerteOptionHint')}
            </Text>
          </View>
        </TouchableOpacity>
      ) : null}
      {(!videoDelWeel.assetId || transformadoAqui) && (
        <TouchableOpacity
          onPress={() => setAttachedMedia([])}
          activeOpacity={0.7}
          style={[styles.cambiarVideo, { backgroundColor: tono }]}
          accessibilityRole="button"
        >
          <IconoWee name="recargar" size={scale(18)} color={tinta} />
          <Text style={[styles.cambiarVideoTexto, { color: tinta }]} numberOfLines={1}>{t('composer.weelChangeVideo')}</Text>
        </TouchableOpacity>
      )}
    </View>
  ) : null;

  const renderMediaPreview = () => {
    if (attachedMedia.length === 0) return null;

    return (
      <View style={styles.mediaPreviewSection}>
        <View style={styles.mediaGrid}>
          {attachedMedia.map((media, index) => (
            <View key={media.id} style={[
              styles.mediaPreviewItem,
              {
                backgroundColor: tono,
                borderColor: 'transparent',
              }
            ]}>
              {media.type === 'video' ? (
                <>
                  <Video
                    source={{ uri: media.uri }}
                    style={styles.mediaPreviewImage}
                    resizeMode={ResizeMode.COVER}
                    shouldPlay={false}
                    isMuted
                  />
                  <View style={styles.videoIndicator}>
                    <Ionicons name="play" size={scale(13)} color="white" />
                  </View>
                </>
              ) : (
                <Image
                  source={{ uri: media.uri }}
                  style={styles.mediaPreviewImage}
                  resizeMode="cover"
                />
              )}

              {/* Quitar esta. El aspa es pequeña, pero se toca en 44 gracias al hitSlop. */}
              <TouchableOpacity
                style={[styles.removeMediaButton, { backgroundColor: 'rgba(0,0,0,0.75)' }]}
                onPress={() => removeMedia(media.id)}
                activeOpacity={0.8}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel={media.type === 'video' ? t('composer.removeVideo') : t('composer.removePhotoNumber', { numero: index + 1 })}
              >
                <IconoWee name="cerrar" size={scale(14)} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          ))}
          {/*
            El hueco para seguir añadiendo, al final de la tira y no en otro sitio
            de la pantalla: punteado porque está vacío, y desaparece cuando ya no
            cabe nada más —diez fotos, o un vídeo, que va solo—.
          */}
          {!sinSitioParaMedios && (
            <TouchableOpacity
              style={[styles.mediaAgregar, { borderColor: 'transparent', backgroundColor: tono }]}
              onPress={pickImageFromGallery}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('composer.addMoreMediaLabel', { puestas: fotosPuestas, tope: topeImagenes })}
            >
              <View style={[styles.mediaAgregarMas, { backgroundColor: 'transparent' }]}>
                <IconoWee name="mas" size={scale(22)} color={tinta} />
              </View>
              <Text style={[styles.mediaAgregarTexto, { color: theme.colors.textSecondary }]} numberOfLines={2}>
                {t('composer.addMoreMedia')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderPoll = () => {
    if (!poll) return null;

    /* La frase de cada duración la arma el traductor: "1 día", "7 días". */
    const pollDurations = DURACIONES.map((d) => ({ label: t('composer.pollDays', { contador: d.dias }), value: d.horas }));

    return (
      <View style={[styles.pollSection, {
        backgroundColor: tono,
        borderColor: 'transparent',
      }]}>
        {/* Header de encuesta */}
        <View style={styles.pollHeader}>
          <View style={styles.pollHeaderLeft}>
            <IconoWee name="encuesta" size={scale(20)} color={tinta} />
            <Text style={[styles.pollTitle, { color: theme.colors.text }]}>{t('composer.poll')}</Text>
          </View>
          <TouchableOpacity onPress={handlePollPress} style={styles.removePollButton}>
            <IconoWee name="cerrar" size={scale(18)} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/*
          LA PREGUNTA, con su sitio propio.
          Antes vivía suelta en el texto de la publicación y no había forma de
          distinguirla de un comentario cualquiera. Ahora es un campo de la
          encuesta: se guarda en `poll.question` y el texto libre vuelve a ser
          texto libre.
        */}
        <TextInput
          style={[styles.pollQuestionInput, {
            backgroundColor: theme.colors.background,
            borderColor: 'transparent',
            color: theme.colors.text,
          }]}
          placeholder={t('composer.pollQuestionPlaceholder')}
          placeholderTextColor={theme.colors.textSecondary}
          value={poll.question}
          onChangeText={handlePollQuestionChange}
          maxLength={MAX_PREGUNTA}
          multiline
        />

        {/* Opciones de encuesta */}
        {poll.options.map((option, index) => (
          <View key={option.id} style={styles.pollOptionContainer}>
            <TextInput
              style={[styles.pollOptionInput, {
                backgroundColor: theme.colors.background,
                /* La repetida se marca mientras se escribe, no al intentar publicar. */
                borderColor: duplicadas.includes(option.id) ? theme.colors.error : 'transparent',
                color: theme.colors.text,
              }]}
              placeholder={t('composer.pollOptionPlaceholder', { numero: index + 1 })}
              placeholderTextColor={theme.colors.textSecondary}
              value={option.text}
              onChangeText={(text) => handlePollOptionChange(option.id, text)}
              maxLength={MAX_OPCION}
            />
            {poll.options.length > minPollOptions && (
              <TouchableOpacity
                onPress={() => handleRemovePollOption(option.id)}
                style={styles.removePollOptionButton}
              >
                <IconoWee name="cerrar" size={scale(18)} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        ))}

        {/* Botón para agregar opción */}
        {poll.options.length < maxPollOptions && (
          <TouchableOpacity
            style={[styles.addPollOptionButton, { borderColor: 'transparent', backgroundColor: theme.colors.background }]}
            onPress={handleAddPollOption}
          >
            <IconoWee name="mas" size={scale(18)} color={tinta} />
            <Text style={[styles.addPollOptionText, { color: tinta }]}>
              {t('composer.pollAddOption')}
            </Text>
          </TouchableOpacity>
        )}

        {/*
          Por qué todavía no se puede publicar. Sin esto, "Publicar" se queda
          apagado y no dice por qué, que es la peor forma de pedir algo.
        */}
        {!validacionPoll.ok && (
          <Text style={[styles.pollAviso, { color: theme.colors.error }]}>{t(validacionPoll.clave, validacionPoll.valores)}</Text>
        )}

        {/* Selector de duración */}
        <View style={styles.pollDurationContainer}>
          <Text style={[styles.pollDurationLabel, { color: theme.colors.textSecondary }]}>
            {t('composer.pollDurationLabel')}
          </Text>
          <View style={styles.pollDurationButtons}>
            {pollDurations.map((duration) => (
              <TouchableOpacity
                key={duration.value}
                style={[
                  styles.pollDurationButton,
                  {
                    backgroundColor: poll.duration === duration.value ? tinta : theme.colors.background,
                    borderColor: 'transparent',
                  }
                ]}
                onPress={() => handlePollDurationChange(duration.value)}
              >
                <Text style={[
                  styles.pollDurationButtonText,
                  {
                    color: poll.duration === duration.value ? sobreTinta : theme.colors.text,
                  }
                ]}>
                  {duration.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
    );
  };

  const handlePollPress = () => {
    if (poll) {
      // Si ya hay una encuesta, removerla
      setPoll(null);
      return;
    }
    /*
     * Con una foto sí; con un vídeo o con un álbum, no. Es la misma regla que
     * aplica el compositor por el otro lado, y vive en un solo sitio.
     */
    if (!puedeLlevarEncuesta(attachedMedia)) {
      notify(t('composer.notAvailable'), attachedMedia.some((m) => m.type === 'video')
          ? t('composer.pollWithVideo')
          : t('composer.pollMaxPhotos', { contador: MAX_IMAGENES_CON_ENCUESTA }));
      return;
    }
    setPoll(encuestaVacia());
  };

  const handlePollQuestionChange = (question: string) => {
    if (!poll) return;
    setPoll({ ...poll, question });
  };

  const handleAddPollOption = () => {
    if (!poll || poll.options.length >= maxPollOptions) return;
    // La opción nace con su id y se lo queda: reordenar no mueve ningún voto.
    setPoll({ ...poll, options: [...poll.options, nuevaOpcion()] });
  };

  const handleRemovePollOption = (optionId: string) => {
    if (!poll || poll.options.length <= minPollOptions) return;

    setPoll({
      ...poll,
      options: poll.options.filter(opt => opt.id !== optionId)
    });
  };

  const handlePollOptionChange = (optionId: string, text: string) => {
    if (!poll) return;

    setPoll({
      ...poll,
      options: poll.options.map(opt =>
        opt.id === optionId ? { ...opt, text } : opt
      )
    });
  };

  const handlePollDurationChange = (duration: number) => {
    if (!poll) return;

    setPoll({
      ...poll,
      duration
    });
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      edges={['top', 'bottom']}
    >
      {/*
        ─── La cabecera ─────────────────────────────────────────────────────
        Back a la izquierda —el aspa, con el mismo cierre de siempre—, el nombre
        de lo que estás haciendo en medio y un Publicar rápido a la derecha, que
        se queda pálido mientras no haya nada que publicar. Sin línea debajo: la
        pantalla es un solo flujo, no una cabecera y un formulario.
      */}
      <View style={[styles.header, { backgroundColor: theme.colors.background }]}>
        <TouchableOpacity
          onPress={handleClose}
          activeOpacity={0.7}
          style={styles.cerrar}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <IconoWee name="cerrar" size={scale(24)} color={tinta} />
        </TouchableOpacity>

        {/* Título de UNA palabra; el único botón principal vive abajo (no se duplica arriba). */}
        {/* Similitud (leyes de UX §2.6, 2026-11-27): el título dice lo que se está creando —Publicación, Weël o Encuesta—, no siempre «Publicación». */}
        <Text style={[styles.headerTitulo, { color: tinta }]} numberOfLines={1}>{t(isWeel ? 'composer.kindWeel' : abreEncuesta ? 'composer.poll' : 'composer.kindPost')}</Text>

        {/* Hueco del ancho del cierre para que el título quede centrado de verdad. */}
        <View style={styles.cerrar} />
      </View>

      <EspacioDeEscritura
        style={styles.container}
      >
        <ScrollView
          style={styles.content}
          contentContainerStyle={[
            styles.scrollContent,
            { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/*
            QUIÉN PUBLICA · QUÉ CUENTA · CON QUÉ · Y DÓNDE.

            Ese es el orden de una publicación contada como la contaría una
            persona, y por eso es el orden de la pantalla. Un solo flujo, sin
            cajas dentro de cajas: blanco y separadores finos hacen la jerarquía.
          */}
          <View style={styles.identidad}>
            <AvatarDisplay
              size={scale(44)}
              avatarType={userProfile?.avatarType || 'predefined'}
              avatarId={userProfile?.avatarId || 'male'}
              photoURL={typeof userProfile?.photoURL === 'string' ? userProfile.photoURL : undefined}
              photoURLThumbnail={typeof userProfile?.photoURLThumbnail === 'string' ? userProfile.photoURLThumbnail : undefined}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.identidadNombre, { color: theme.colors.text }]} numberOfLines={1}>
                {userProfile?.displayName || t('composer.you')}
              </Text>
              <Text style={[styles.identidadPie, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                {t('composer.shareWithCommunity')}
              </Text>
            </View>
            {/* La píldora «Public» se retiró por decisión del dueño (2026-11-05): toda publicación sigue siendo pública. */}
          </View>

          {/*
            PROXIMIDAD (leyes de UX §2.3, decisión del dueño del 2026-11-27): la regla del Weël es AYUDA, no entrada: va fuera del
            campo, bajo el título que dice el tipo. Y sin promesas que no existen (§2.4): `composer.weelHint` prometía un
            watermark que Weë no pone; se dice solo el formato y el tope (clave provisional `publicar.formatoWeelDesc`).
          */}
          {eligiendoVideo ? renderElegirVideo() : mostrarPonerte && videoDelWeel && userProfile ? (
            <PonerteComoPerfilWee
              video={{ uri: videoDelWeel.uri, segundos: videoDelWeel.segundos ?? 0 }}
              perfil={{
                uid: userProfile.uid,
                nombre: userProfile.displayName || t('composer.you'),
                retrato: (
                  <AvatarDisplay
                    size={52}
                    avatarType={userProfile.avatarType || 'predefined'}
                    avatarId={userProfile.avatarId || 'male'}
                    photoURL={typeof userProfile.photoURL === 'string' ? userProfile.photoURL : undefined}
                    photoURLThumbnail={typeof userProfile.photoURLThumbnail === 'string' ? userProfile.photoURLThumbnail : undefined}
                  />
                ),
              }}
              onUsar={(uri, assetId) => {
                setAttachedMedia([{ id: `wite_${Date.now()}`, type: 'video', uri, segundos: videoDelWeel.segundos, ...(assetId ? { assetId } : {}) }]);
                setPasoWite('hecho');
              }}
              onSinTransformar={() => setPasoWite('cerrado')}
              onCambiarVideo={() => setAttachedMedia([])}
              onGrabarCorto={() => { setAttachedMedia([]); setTopeDelGrabador(DURACION_SIN_MODELO_LARGO); reabrirWite.current = true; grabarVideoDelWeel({ conAvatar: false }); }}
              onRecortar={recortarParaWite}
            />
          ) : (
            <>
              {renderVideoDelWeel()}
              {renderTextInput()}
              {renderLugar()}
              {!isWeel && renderMediaPreview()}
              {renderPoll()}
              {renderAcciones()}
              {renderEContacts()}
              {renderCrearConIA()}
              <View style={styles.separador} />
              {renderDestinos()}
            </>
          )}
        </ScrollView>

        {!eligiendoVideo && !mostrarPonerte && renderPublicar()}
      </EspacioDeEscritura>

      {/* Publishing overlay con animación de pulso */}
      {isPublishing && (
        <View style={styles.publishingOverlay}>
          <View style={[styles.publishingBox, { backgroundColor: theme.colors.surface }]}>
            <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
              <View style={[styles.publishingIconCircle, { backgroundColor: tinta }]}>
                <IconoWee name="enviar" size={scale(30)} color={sobreTinta} />
              </View>
            </Animated.View>
            <Text style={[styles.publishingTitle, { color: theme.colors.text }]}>
              {t('composer.publishingOverlay')}
            </Text>
            {/*
              Sin barra de porcentaje: no hay porcentaje que medir. Lo que sí
              se sabe —qué archivo se está subiendo de cuántos— se dice, y el
              indicador gira mientras tanto (Fase 11, C11).
            */}
            {subida ? (
              <>
                <ActivityIndicator size="small" color={theme.colors.accent} style={styles.subidaIndicador} />
                <Text style={[styles.publishingSubtitle, { color: theme.colors.textSecondary }]}>
                  {t('composer.uploadingFiles', { n: subida.n, total: subida.total })}
                </Text>
              </>
            ) : (
              <Text style={[styles.publishingSubtitle, { color: theme.colors.textSecondary }]}>
                {t('composer.readyInAMoment')}
              </Text>
            )}
          </View>
        </View>
      )}

      {conAvatarEnVivo && (
        <GrabadorConAvatar
          visible={grabadorAvatarAbierto}
          maxSegundos={maxSegundosAvatarEnVivo}
          avatar={avatarWee}
          imagenAvatar={imagenAvatarWee}
          onCerrar={() => setGrabadorAvatarAbierto(false)}
          onListo={(uri, segundos) => {
            setGrabadorAvatarAbierto(false);
            adjuntarVideoGrabado(uri, segundos);
          }}
          onFallo={() => {
            setGrabadorAvatarAbierto(false);
            notify(t('common.error'), t('avatarLive.errRecording'));
          }}
          onCamaraNormal={() => {
            /* La persona pide la cámara de siempre: el grabador del Weël, nunca la cámara de fotos. */
            setGrabadorAvatarAbierto(false);
            grabarVideoDelWeel({ conAvatar: false });
          }}
        />
      )}

      {/* Face swap loading overlay */}
      {faceSwapLoading && (
        <View style={styles.faceSwapOverlay}>
          <View style={[styles.faceSwapLoadingBox, { backgroundColor: theme.colors.surface }]}>
            <ActivityIndicator size="large" color={theme.colors.accent} />
            <Text style={[styles.faceSwapLoadingText, { color: theme.colors.text }]}>
              {t('composer.applyingFaceSwap')}
            </Text>
          </View>
        </View>
      )}

      {/*
        La cámara del Weël (teléfono: expo-camera; web: getUserMedia + MediaRecorder). Graba hasta MAX_WEEL_SEC también
        con el Perfil Weë; solo «Grabar uno de 15 s» del paso de WITE baja el tope (topeDelGrabador).

        AVATAR EN VIVO (decisión del dueño, 2026-11-28): con el Perfil Weë y su foto, «Grabar» abre POR DEFECTO
        <GrabadorConAvatar> (módulo nativo `modules/avatar-en-vivo`, MediaPipe en el dispositivo), declarado arriba; este
        grabador queda para el Perfil Real, la web, el Perfil Weë sin foto y «Grabar uno de 15 s» de WITE. No cuesta
        Credits ni llama a ninguna IA de pago; WITE sigue siendo la opción aparte, con IA y Credits.
      */}
      {isWeel && (
        <GrabadorDeWeel
          visible={grabadorAbierto}
          maxSegundos={topeDelGrabador}
          onCerrar={() => { setGrabadorAbierto(false); setTopeDelGrabador(undefined); reabrirWite.current = false; }}
          onListo={(uri, segundos) => {
            setGrabadorAbierto(false);
            setTopeDelGrabador(undefined);
            ponerVideoDelWeel(uri, segundos);
            if (reabrirWite.current) { reabrirWite.current = false; setPasoWite('abierto'); }
          }}
          onFallo={() => { setGrabadorAbierto(false); setTopeDelGrabador(undefined); reabrirWite.current = false; notify(t('common.error'), t('composer.weelRecordFailed')); }}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  /* El paso 1 del Weël: título, la regla del formato y dos caminos grandes (Grabar · Subir). */
  elegirVideo: { paddingTop: SPACING.sm },
  sobreTitular: { borderRadius: BORDER_RADIUS.lg, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, marginBottom: SPACING.lg },
  sobreTitularTexto: { fontSize: FONT_SIZE.sm, lineHeight: 20, fontWeight: FONT_WEIGHT.medium },
  elegirVideoTitulo: { fontSize: FONT_SIZE.xl, fontWeight: FONT_WEIGHT.bold, letterSpacing: -0.3 },
  elegirVideoPie: { fontSize: FONT_SIZE.sm, marginTop: 4, marginBottom: SPACING.lg },
  opcionesVideo: { gap: SPACING.md },
  opcionesVideoAncho: { flexDirection: 'row' },
  opcionVideo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 88, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, borderRadius: BORDER_RADIUS.xl },
  opcionVideoIcono: { width: scale(52), height: scale(52), borderRadius: scale(16), alignItems: 'center', justifyContent: 'center' },
  opcionVideoTitulo: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold },
  opcionVideoDetalle: { fontSize: FONT_SIZE.sm, lineHeight: 18, marginTop: 2 },
  /* El paso 2: el vídeo en vertical (9:16), centrado, y «Cambiar vídeo» debajo. */
  videoDelWeel: { alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.md },
  videoDelWeelMarco: { width: '62%', maxWidth: 280, aspectRatio: 9 / 16, borderRadius: BORDER_RADIUS.xl, overflow: 'hidden' },
  cambiarVideo: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: SPACING.lg, borderRadius: BORDER_RADIUS.full },
  transformadoComo: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.medium },
  opcionWite: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, maxWidth: '100%', paddingHorizontal: SPACING.lg, paddingVertical: 8, borderRadius: BORDER_RADIUS.lg, borderWidth: 1 },
  cambiarVideoTexto: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
  entradasWite: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.sm },
  entradaWite: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, minHeight: 44 },
  entradaWiteTexto: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
  kindHint: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 6,
  },
  howBox: {
    marginTop: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  /* Avatar y acciones, en la misma fila y arriba del todo. */
  /*
   * El envoltorio necesita `flex: 1` y `minWidth: 0`: sin ellos la fila que se
   * desliza intenta medir todo su contenido y empuja el avatar fuera de la
   * pantalla en vez de recortarse ella.
   */
  /* Las acciones, en una fila que se desliza si no caben. */
  /* 44 de alto sin escalar: es el mínimo que hay que poder tocar sin fallar. */
  /* Quién publica. Da cara a la pantalla antes de pedirle nada a nadie. */
  identidad: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.lg,
  },
  identidadNombre: {
    fontSize: FONT_SIZE.md,
    fontWeight: FONT_WEIGHT.semibold,
  },
  identidadPie: {
    fontSize: FONT_SIZE.xs,
    marginTop: 1,
  },
  /* Quién puede verla: píldora fina, sin color fuerte, 36 de alto. */
  visibilidad: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(5),
    minHeight: 36,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.sm,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
  },
  visibilidadTexto: {
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.medium,
  },
  /* En la esquina del papel, dentro del marco: "128/500". */
  textoContador: {
    alignSelf: 'flex-end',
    fontSize: FONT_SIZE.xs,
    opacity: 0.7,
    fontVariant: ['tabular-nums'],
    marginTop: SPACING.xs,
  },
  /*
   * Las herramientas: UNA fila, las seis a la vista. Cada una mide lo que mide
   * su nombre y se reparten el ancho; si en un teléfono muy estrecho no caben,
   * la última baja de línea en vez de cortarse.
   */
  acciones: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
  },
  /* La fila llega al borde de la pantalla: se desliza por debajo del margen de la página. */
  accionesScroll: {
    marginTop: SPACING.lg,
    marginHorizontal: -SPACING.lg,
    flexGrow: 0,
  },
  accion: {
    alignItems: 'center',
    gap: scale(6),
    minWidth: scale(56),
  },
  accionApagada: {
    opacity: 0.4,
  },
  /* El cuadrado suave del icono: 48 de lado, se toca sin apuntar. */
  accionIcono: {
    width: scale(52),
    height: scale(52),
    borderRadius: BORDER_RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accionTexto: {
    fontSize: scale(11),
    fontWeight: FONT_WEIGHT.medium,
  },
  /* El recuento de fotos, en la esquina del icono y sin tocar el nombre. */
  accionInsignia: {
    position: 'absolute',
    top: -scale(4),
    right: -scale(4),
    paddingHorizontal: scale(5),
    paddingVertical: scale(1),
    borderRadius: BORDER_RADIUS.full,
  },
  accionInsigniaTexto: {
    fontSize: scale(10),
    fontWeight: FONT_WEIGHT.bold,
    color: '#1F2937',
    fontVariant: ['tabular-nums'],
  },
  /* Un separador de un pelo entre las herramientas y dónde se publica. */
  separador: {
    height: SPACING.lg,
  },
  /* PUBLICAR EN: un rótulo pequeño en mayúsculas y, debajo, los destinos. */
  destinos: {
    marginTop: SPACING.lg,
  },
  destinosRotulo: {
    fontSize: FONT_SIZE.xs,
    fontWeight: FONT_WEIGHT.semibold,
    letterSpacing: 1,
    marginBottom: SPACING.sm,
  },
  destinosLista: {
    gap: scale(2),
  },
  /*
   * Se envuelven en filas en vez de deslizarse: aquí hay que poder VER todo lo
   * que se puede elegir de un vistazo, no descubrirlo arrastrando. Y como no hay
   * tope de destinos, la rejilla crece hacia abajo sin romper nada.
   */
  /*
   * Un chip por destino: la cara, el nombre y el aro a la derecha, en una fila
   * de 52 de alto. Mide lo que mide su nombre y crece para repartirse el ancho
   * con los de su fila: dos por fila en un teléfono, más en pantallas anchas.
   */
  destino: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 52,
    paddingHorizontal: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
  },
  crearIA: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 48, paddingHorizontal: SPACING.md, borderRadius: BORDER_RADIUS.lg, marginTop: SPACING.lg },
  crearIATexto: { flex: 1, fontSize: FONT_SIZE.base, fontWeight: FONT_WEIGHT.medium },
  destinoIcono: {
    width: scale(32),
    height: scale(32),
    borderRadius: scale(16),
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* Peso constante: la negrita al elegir ensancharía el chip y movería la rejilla. */
  destinoTexto: {
    flexShrink: 1,
    fontSize: FONT_SIZE.base,
    fontWeight: FONT_WEIGHT.medium,
  },
  /*
   * El aro del check, puesto SIEMPRE y pegado al borde derecho. Es lo único que
   * impide que la rejilla salte: si apareciera solo al elegir, el chip se
   * ensancharía y empujaría a todos los de detrás.
   */
  destinoCheck: {
    width: scale(22),
    height: scale(22),
    marginStart: 'auto',
    borderRadius: BORDER_RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /*
   * El botón de publicar, al pie. Ancho entero, 56 de alto, esquinas del todo
   * redondas y una sombra corta del mismo dorado cuando está listo.
   */
  publicarZona: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  publicar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    minHeight: 56,
    borderRadius: BORDER_RADIUS.full,
  },
  publicarListo: {
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 4,
  },
  publicarTexto: {
    fontSize: FONT_SIZE.lg,
    fontWeight: FONT_WEIGHT.bold,
    letterSpacing: -0.2,
  },
  /* Lo que se despliega al encender una acción. Sin cabecera: la trae el botón. */
  /* El lugar y la zona, como chips bajo el texto: parte de la publicación. */
  lugarFila: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  chipLugar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    maxWidth: '100%',
    minHeight: 34,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.sm,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
  },
  chipLugarTexto: {
    flexShrink: 1,
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.semibold,
  },
  panel: {
    marginTop: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  howHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
  },
  howEmoji: {
    fontSize: scale(18),
  },
  howTitle: {
    fontSize: FONT_SIZE.base,
    fontWeight: FONT_WEIGHT.bold,
  },
  howHint: {
    fontSize: FONT_SIZE.xs,
  },
  howBody: {
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.md,
  },
  howInput: {
    borderWidth: 1,
    borderRadius: BORDER_RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: FONT_SIZE.sm,
  },
  howInputMultiline: {
    minHeight: scale(64),
  },
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  /* Aire al final: el último destino no debe quedar pegado al botón de publicar. */
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xl,
  },
  /* La cabecera: sin línea debajo, la pantalla es un solo flujo. */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  /* El aspa de Back: 44 de lado sin escalar, el mínimo que se toca sin fallar. */
  cerrar: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BORDER_RADIUS.full,
  },
  /* El Publicar rápido de arriba: una píldora que se queda pálida sin contenido. */
  postButton: {
    minHeight: 40,
    paddingHorizontal: SPACING.lg,
    borderRadius: BORDER_RADIUS.full,
    minWidth: scale(92),
    alignItems: 'center',
    justifyContent: 'center',
  },
  postButtonText: {
    fontSize: FONT_SIZE.base,
    fontWeight: FONT_WEIGHT.semibold,
  },
  /* El título va centrado de verdad: los dos lados de la cabecera lo empujan. */
  headerTitulo: {
    flex: 1,
    textAlign: 'center',
    fontSize: FONT_SIZE.lg,
    fontWeight: FONT_WEIGHT.bold,
    letterSpacing: -0.3,
    marginHorizontal: SPACING.sm,
  },
  // Área de composición
  compositionArea: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  avatarContainer: {
    paddingTop: scale(2),
  },
  inputArea: {
    flex: 1,
  },
  /* El papel donde se escribe: un marco de un punto, esquinas generosas, aire. */
  tarjetaTexto: {
    borderRadius: BORDER_RADIUS.xl,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  /*
   * Una hoja grande: empieza en 150 —unas seis líneas— y crece con lo que se
   * escriba. Es el elemento principal de la pantalla y se le da sitio; una
   * altura mínima deja que el contenido mande, una fija mandaría ella.
   */
  textInput: {
    minHeight: scale(150),
    fontSize: FONT_SIZE.lg,
    lineHeight: scale(26),
    paddingVertical: 0,
  },
  // Media preview inline
  mediaPreviewSection: {
    marginTop: SPACING.sm,
  },
  /*
   * Sin `overflow: 'hidden'` en la rejilla: recortaba las aspas de quitar de las
   * miniaturas del borde.
   */
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  /*
   * Miniatura cuadrada. Ocupaba el ancho entero y 280 de alto: con las diez que
   * ahora caben eran casi tres mil píxeles de scroll hasta el botón de publicar.
   */
  mediaPreviewItem: {
    position: 'relative',
    width: scale(100),
    height: scale(100),
    borderRadius: BORDER_RADIUS.md,
    overflow: 'hidden',
    borderWidth: scale(1),
  },
  mediaPreviewImage: {
    width: '100%',
    height: '100%',
  },
  videoIndicator: {
    position: 'absolute',
    bottom: scale(5),
    left: scale(5),
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: BORDER_RADIUS.full,
    padding: scale(4),
  },
  removeMediaButton: {
    position: 'absolute',
    top: scale(5),
    right: scale(5),
    borderRadius: BORDER_RADIUS.full,
    padding: scale(3),
  },
  /* El hueco punteado del final: está vacío, y se nota que lo está. */
  mediaAgregar: {
    width: scale(100),
    height: scale(100),
    borderRadius: BORDER_RADIUS.md,
    borderWidth: scale(1.5),
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: scale(6),
    paddingHorizontal: scale(6),
  },
  mediaAgregarMas: {
    width: scale(32),
    height: scale(32),
    borderRadius: BORDER_RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaAgregarTexto: {
    fontSize: scale(11),
    textAlign: 'center',
    lineHeight: scale(14),
  },
  // Toolbar container que sigue al teclado
  toolbarContainer: {
    marginHorizontal: 12,
    marginBottom: 10,
    borderRadius: 28,
    borderWidth: 0.5,
    paddingHorizontal: SPACING.lg,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    overflow: 'hidden',
  },
  // Toolbar estilo X.com
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  toolbarButton: {
    padding: SPACING.sm,
  },
  toolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  counterText: {
    fontSize: FONT_SIZE.xs,
  },
  progressCircle: {
    width: scale(20),
    height: scale(20),
    borderRadius: scale(10),
    borderWidth: scale(2),
    position: 'relative',
    overflow: 'hidden',
  },
  progressFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '50%',
    height: '100%',
    transformOrigin: 'right center',
  },
  // Poll styles
  pollSection: {
    marginTop: SPACING.sm,
    borderRadius: BORDER_RADIUS.lg,
    borderWidth: scale(1),
    padding: SPACING.lg,
  },
  pollHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  pollHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  pollTitle: {
    fontSize: FONT_SIZE.md,
    fontWeight: FONT_WEIGHT.semibold,
  },
  removePollButton: {
    padding: SPACING.xs,
  },
  pollOptionContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  /* La pregunta pesa más que sus opciones: mismo recuadro, más cuerpo. */
  pollQuestionInput: {
    borderWidth: scale(1),
    borderRadius: BORDER_RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: FONT_SIZE.md,
    fontWeight: FONT_WEIGHT.semibold,
    minHeight: 44,
    marginBottom: SPACING.sm,
  },
  pollAviso: {
    fontSize: FONT_SIZE.sm,
    marginTop: SPACING.xs,
  },
  pollOptionInput: {
    flex: 1,
    borderWidth: scale(1),
    borderRadius: BORDER_RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: FONT_SIZE.base,
  },
  removePollOptionButton: {
    padding: SPACING.xs,
  },
  addPollOptionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.sm,
    borderWidth: scale(1),
    borderRadius: BORDER_RADIUS.md,
    borderStyle: 'dashed',
    marginBottom: SPACING.md,
    gap: SPACING.xs,
  },
  addPollOptionText: {
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.medium,
  },
  pollDurationContainer: {
    marginTop: SPACING.sm,
  },
  pollDurationLabel: {
    fontSize: FONT_SIZE.sm,
    marginBottom: SPACING.sm,
  },
  pollDurationButtons: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  pollDurationButton: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: scale(1),
    alignItems: 'center',
  },
  pollDurationButtonText: {
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.medium,
  },
  faceSwapOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  publishingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
  },
  publishingBox: {
    padding: SPACING.xxl,
    paddingHorizontal: SPACING.xxl * 1.5,
    borderRadius: BORDER_RADIUS.xl,
    alignItems: 'center',
    gap: SPACING.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 10,
  },
  publishingIconCircle: {
    width: scale(72),
    height: scale(72),
    borderRadius: scale(36),
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: MARCA.primario,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 8,
  },
  publishingTitle: {
    fontSize: FONT_SIZE.lg,
    fontWeight: FONT_WEIGHT.bold,
    letterSpacing: -0.3,
  },
  publishingSubtitle: {
    fontSize: FONT_SIZE.sm,
    textAlign: 'center',
  },
  faceSwapLoadingBox: {
    padding: SPACING.xxl,
    borderRadius: BORDER_RADIUS.lg,
    alignItems: 'center',
    gap: SPACING.md,
  },
  faceSwapLoadingText: {
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.medium,
    textAlign: 'center',
  },
  subidaIndicador: {
    marginTop: SPACING.sm,
  },
});

export default CreateScreen;

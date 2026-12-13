import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import MedioNoDisponible from '../components/media/MedioNoDisponible';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Dimensions,
  ActivityIndicator,
  ViewToken,
  StatusBar,
  Platform,
  Image,
  Animated,
} from 'react-native';
import { isWeb } from '../utils/platform';
import { Video, ResizeMode, AVPlaybackStatus, Audio } from 'expo-av';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import IconoMeGusta from '../components/IconoMeGusta';
import IconoDireccional from '../components/IconoDireccional';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DocumentSnapshot } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useUserById } from '../hooks/useUserById';
import { referenciaPublicaDe } from '../utils/identidadPublica';
import { useVote } from '../hooks/useVote';
import { useContadorDePost } from '../hooks/useContadoresDePost';
import { yaSumados } from '../utils/contadoresFragmentados';
import { Post, postsService } from '../services/firestoreService';
import { MainStackParamList } from '../navigation/MainStackNavigator';
import { formatNumber, getRelativeTime } from '../utils/formatoCorto';
import AvatarDisplay from '../components/avatars/AvatarDisplay';
import { scale } from '../utils/scale';
import { compartirFueraDeWee } from '../utils/compartirFuera';
import { useT, useIdioma } from '../contexts/IdiomaContext';
import { esVisibleEnWeels } from '../utils/visibilidadDeWeels';
import { useAjusteVerticalWeb } from '../hooks/useAjusteVerticalWeb';
import { MARCA } from '../constants/marca';
import { RellenoDeMarca } from '../components/GradienteDeMarca';
import MenuDeSeguridad from '../components/MenuDeSeguridad';
import { useBloqueados, useEsCaraPropia } from '../hooks/useBloqueados';
import { useOcultas } from '../hooks/useOcultas';
import { notify } from '../utils/notify';
import { SPACING, FONT_SIZE, FONT_WEIGHT } from '../constants/design';

/* Solo para el gesto de volver (umbral y recorrido); el tamaño de cada Weël NO sale de aquí. */
const { width: SCREEN_WIDTH } = Dimensions.get('window');
/** Ancho máximo del visor en la web: el mismo que el Ẅall (ANCHO_MAXIMO de screens/WallScreen.tsx). */
const ANCHO_MAXIMO_WEB = 520;

type ReelsRouteProp = RouteProp<MainStackParamList, 'Reels'>;

/*
 * ─── CADA WEËL MIDE EXACTAMENTE EL VISOR ─────────────────────────────────────
 *
 * La lista pagina por SU alto real (`pagingEnabled` avanza una pantalla de la
 * lista cada vez). Si cada Weël mide otra cosa, las páginas y los Weëls dejan
 * de coincidir y a cada paso se cuela un trozo del siguiente. Eso pasaba con
 * `Dimensions.get('window').height`: en Android es la ventana sin la barra de
 * estado —o sin la de navegación, según versión—, y el visor, que es modal y
 * va de borde a borde con la barra de estado translúcida, es más alto que eso.
 *
 * Así que el alto y el ancho de cada Weël se MIDEN del contenedor del visor
 * (`onLayout`) y la lista no se monta hasta tener la medida: `getItemLayout`,
 * `initialScrollIndex` y cada Weël usan el mismo número, que es el del
 * viewport de verdad, en cualquier pantalla y orientación.
 */
interface Viewport {
  width: number;
  height: number;
}

// ===================== ReelItem =====================

interface ReelItemProps {
  post: Post;
  isActive: boolean;
  /** El siguiente al visible: monta su reproductor en pausa para que arranque al momento. */
  precargar?: boolean;
  /** El tamaño del visor, medido: cada Weël ocupa exactamente eso. */
  viewport: Viewport;
  onBack: () => void;
  onComment: (postId: string) => void;
  /** Crear un Weël: una acción aparte del visor, que lleva al compositor en modo Weël (o a entrar). */
  onCreate: () => void;
  initialPositionMillis?: number;
}

const ReelItem: React.FC<ReelItemProps> = React.memo(({ post, isActive, precargar, viewport, onBack, onComment, onCreate, initialPositionMillis }) => {
  const t = useT();
  const { locale, idioma } = useIdioma();
  const { user } = useAuth();
  const { userProfile: activeProfile } = useUserProfile();
  const { userProfile: postAuthor } = useUserById(post.userId);
  /*
   * EL AUTOR SE PUEDE TOCAR (QA-16, coordinación UX 2026-11-28). Abre el perfil de la CARA que publicó por su referencia
   * pública (nunca la cuenta), igual que PostCard; mientras el perfil no ha llegado, por el identificador de siempre.
   */
  const navegacionDelWeel = useNavigation<any>();
  const abrirAutor = () => {
    const referencia = referenciaPublicaDe(postAuthor) ?? post.userId;
    if (referencia) navegacionDelWeel.navigate('UserProfile', { userId: referencia });
  };
  const videoRef = useRef<Video>(null);
  const [isPaused, setIsPaused] = useState(false);
  /*
   * EL ⋯ DE UN WEËL (2026-11-28, antes eran una bandera y un círculo sueltos en la columna): abre el menú común
   * (`MenuDeSeguridad`) con «No quiero ver esto», «Denunciar» —la hoja única de toda la app— y «Bloquear» —con
   * confirmación—. Solo con sesión y nunca en lo propio (cualquier cara). Un titular de motor se denuncia como todo lo
   * demás (decisión del dueño del 2026-11-28), pero su cuenta oficial no se bloquea: no es una persona.
   */
  const [opciones, setOpciones] = useState(false);
  const esCaraPropia = useEsCaraPropia();
  const esMio = activeProfile?.uid === post.userId || user?.uid === post.userId || esCaraPropia(post.userId);
  const esTitular = !!(post.motor && post.enlace);
  /* Recién ocultado en esta sesión: en su sitio, el aviso con «Deshacer» (y el vídeo se para). */
  const { ocultaAhora, mostrar } = useOcultas();
  const oculto = ocultaAhora(post.id);
  const [isBuffering, setIsBuffering] = useState(true);
  const [hasStartedPlaying, setHasStartedPlaying] = useState(false);
  /* Sube al reintentar: remonta el reproductor para que vuelva a pedir el archivo. */
  const [videoRoto, setVideoRoto] = useState(false);
  const [intentoDeVideo, setIntentoDeVideo] = useState(0);
  const [showTapIcon, setShowTapIcon] = useState(false);
  const [tapIconType, setTapIconType] = useState<'pause' | 'play'>('pause');
  const tapIconTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [progress, setProgress] = useState(0);
  const insets = useSafeAreaInsets();

  // Double tap for like
  const lastTap = useRef<number>(0);
  const [showLikeHeart, setShowLikeHeart] = useState(false);
  const heartScale = useRef(new Animated.Value(0)).current;
  const heartOpacity = useRef(new Animated.Value(0)).current;

  /* Vota la CUENTA, no la cara activa: una persona, un voto. Ver `PostCard`. */
  const { stats: voteStats, voteAgree, voteDisagree } = useVote({
    postId: post.id!,
    userId: user?.uid,
    initialStats: {
      agreementCount: post.agreementCount || 0,
      disagreementCount: post.disagreementCount || 0,
    },
    contadoresSumados: yaSumados(post),
  });
  const totalComentarios = useContadorDePost(post, 'comments');

  const hasSeekedRef = useRef(false);

  /*
   * En el teléfono, un reproductor para el Weël que se ve y OTRO, en pausa, para el siguiente: así, al deslizar, ya
   * está cargado y arranca al momento (2026-11-02). No más de dos: Android tiene pocos decodificadores y, con varios a
   * la vez, el vídeo no llega a arrancar. El resto enseña su miniatura.
   */
  const montarVideo = isWeb || isActive || !!precargar;
  useEffect(() => {
    if (!montarVideo) setHasStartedPlaying(false);
  }, [montarVideo]);

  // Set audio mode once on mount
  useEffect(() => {
    Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
  }, []);

  // Auto-play/pause based on visibility
  useEffect(() => {
    if (!videoRef.current) return;
    if (isActive && !isPaused) {
      videoRef.current.playAsync();
    } else {
      videoRef.current.pauseAsync();
    }
  }, [isActive, isPaused]);

  // Animate like heart (simplified for web)
  const animateLikeHeart = useCallback(() => {
    setShowLikeHeart(true);
    if (isWeb) {
      // Simple timeout for web - no animation
      setTimeout(() => setShowLikeHeart(false), 600);
    } else {
      heartScale.setValue(0);
      heartOpacity.setValue(1);
      Animated.sequence([
        Animated.spring(heartScale, {
          toValue: 1,
          friction: 3,
          tension: 100,
          useNativeDriver: true,
        }),
        Animated.timing(heartOpacity, {
          toValue: 0,
          duration: 400,
          delay: 200,
          useNativeDriver: true,
        }),
      ]).start(() => setShowLikeHeart(false));
    }
  }, [heartScale, heartOpacity]);

  const handleTapVideo = useCallback(() => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 300;

    // Check for double tap
    if (now - lastTap.current < DOUBLE_TAP_DELAY) {
      // Double tap - give like + show heart
      if (voteStats.userVote !== 'agree') {
        voteAgree();
      }
      animateLikeHeart();
      lastTap.current = 0;
      return; // Don't toggle pause on double tap
    }

    lastTap.current = now;

    // Single tap - immediate pause/play
    if (!videoRef.current) return;
    const willPause = !isPaused;
    if (tapIconTimer.current) clearTimeout(tapIconTimer.current);
    setTapIconType(willPause ? 'pause' : 'play');
    setShowTapIcon(true);
    if (willPause) {
      videoRef.current.pauseAsync();
    } else {
      videoRef.current.playAsync();
      tapIconTimer.current = setTimeout(() => setShowTapIcon(false), 600);
    }
    setIsPaused(willPause);
  }, [isPaused, voteStats.userVote, voteAgree, animateLikeHeart]);

  const handlePlaybackStatus = useCallback((status: AVPlaybackStatus) => {
    if (status.isLoaded) {
      setIsBuffering(status.isBuffering);
      if (status.isPlaying && !hasStartedPlaying) {
        setHasStartedPlaying(true);
      }
      if (status.durationMillis) {
        setProgress(status.positionMillis / status.durationMillis);
      }
      if (initialPositionMillis && !hasSeekedRef.current) {
        hasSeekedRef.current = true;
        videoRef.current?.setPositionAsync(initialPositionMillis).catch(() => {});
      }
    }
  }, [initialPositionMillis, hasStartedPlaying]);

  return (
    <View style={[styles.reelContainer, { width: viewport.width, height: viewport.height }]}>
      {/* Video layer */}
      {montarVideo && (
      <Video
        ref={videoRef}
        key={intentoDeVideo}
        onError={(e) => {
          setVideoRoto(true);
        }}
        source={{ uri: post.videoUrl! }}
        style={StyleSheet.absoluteFill}
        /* En la web, expo-av deja el <video> a su tamaño natural si no se le dice otra cosa. */
        videoStyle={isWeb ? { width: '100%', height: '100%' } : undefined}
        resizeMode={ResizeMode.COVER}
        shouldPlay={isActive && !oculto}
        isMuted={false}
        isLooping
        progressUpdateIntervalMillis={100}
        onPlaybackStatusUpdate={handlePlaybackStatus}
      />
      )}

      {/* Poster image — visible until video plays */}
      {!!((post.imageUrls?.[0] || post.imageUrlsThumbnails?.[0]) && !hasStartedPlaying) && (
        <Image
          source={{ uri: post.imageUrls?.[0] || post.imageUrlsThumbnails?.[0] }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      )}

      {videoRoto && (
        <MedioNoDisponible
          /* Un recuadro, no toda la pantalla: la cabecera, el autor y las acciones siguen a mano. */
          style={{ position: 'absolute', top: '32%', left: 32, right: 76, minHeight: 130, borderRadius: 12, zIndex: 6 }}
          alReintentar={() => { setVideoRoto(false); setIntentoDeVideo((n) => n + 1); }}
        />
      )}

      {/* Tap area - always on top for touch handling */}
      <TouchableOpacity
        activeOpacity={1}
        onPress={handleTapVideo}
        style={[StyleSheet.absoluteFill, { zIndex: 5 }]}
      />

      {/* Spinner only when rebuffering mid-playback, not on initial load */}
      {isBuffering && isActive && hasStartedPlaying && (
        <View style={[styles.pauseOverlay, { zIndex: 10 }]} pointerEvents="none">
          <ActivityIndicator size="large" color="white" />
        </View>
      )}

      {/* Double tap like heart animation */}
      {showLikeHeart && (
        <View style={styles.likeHeartOverlay} pointerEvents="none">
          {isWeb ? (
            <View style={styles.likeHeartContainer}>
              <IconoMeGusta size={scale(100)} color="white" activo colorActivo="#22C55E" />
            </View>
          ) : (
            <Animated.View
              style={[
                styles.likeHeartContainer,
                {
                  transform: [{ scale: heartScale }],
                  opacity: heartOpacity,
                },
              ]}
            >
              <IconoMeGusta size={scale(100)} color="white" activo colorActivo="#22C55E" />
            </Animated.View>
          )}
        </View>
      )}

      {/* Top gradient */}
      <LinearGradient
        colors={['rgba(0,0,0,0.5)', 'transparent']}
        style={[styles.topGradient, { paddingTop: insets.top, pointerEvents: 'box-none' }]}
      >
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <IconoDireccional name="arrow-back" size={scale(26)} color="white" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>{t('weels.title')}</Text>
        <TouchableOpacity onPress={onCreate} style={styles.backButton} accessibilityRole="button" accessibilityLabel={t('weels.create')}>
          <Ionicons name="add-circle-outline" size={scale(26)} color="white" />
        </TouchableOpacity>
      </LinearGradient>

      {/* Progress bar */}
      {hasStartedPlaying && (
        <View style={styles.progressBar} pointerEvents="none">
          <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
        </View>
      )}

      {/* Bottom gradient + info */}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.7)']}
        style={[styles.bottomGradient, { paddingBottom: insets.bottom + scale(16), pointerEvents: 'box-none' }]}
      >
        <View style={styles.bottomContent}>
          {/* Left: user info + description */}
          <View style={styles.bottomLeft}>
            {/* Username row */}
            <TouchableOpacity style={styles.userRow} onPress={abrirAutor} activeOpacity={0.75} accessibilityRole="button"
              accessibilityLabel={postAuthor?.displayName || t('common.user')}>
              {postAuthor && (
                <AvatarDisplay
                  size={scale(32)}
                  avatarType={postAuthor.avatarType || 'predefined'}
                  avatarId={postAuthor.avatarId || 'male'}
                  photoURL={typeof postAuthor.photoURL === 'string' ? postAuthor.photoURL : undefined}
                  photoURLThumbnail={typeof postAuthor.photoURLThumbnail === 'string' ? postAuthor.photoURLThumbnail : undefined}
                  backgroundColor={MARCA.primario}
                  showBorder={false}
                />
              )}
              <Text style={styles.username} numberOfLines={1}>
                {postAuthor?.displayName || t('common.user')}
              </Text>
              <Text style={styles.timeAgo}>
                {getRelativeTime(post.createdAt.toDate(), locale)}
              </Text>
            </TouchableOpacity>

            {/* Description */}
            {post.content ? (
              <Text style={styles.description} numberOfLines={2}>
                {post.content}
              </Text>
            ) : null}

            {/* Tags */}
            {post.tags && post.tags.length > 0 && (
              <Text style={styles.tags} numberOfLines={1}>
                {post.tags.map(t => `#${t}`).join(' ')}
              </Text>
            )}
          </View>

          {/* Right sidebar: actions */}
          <View style={styles.rightSidebar}>
            {/* Agree */}
            <TouchableOpacity style={styles.sidebarBtn} onPress={voteAgree}>
              <IconoMeGusta size={scale(26)} color="white" activo={voteStats.userVote === 'agree'} colorActivo="#22C55E" />
              <Text style={styles.sidebarCount}>
                {formatNumber(voteStats.agreementCount, locale)}
              </Text>
            </TouchableOpacity>

            {/* 👎 ya no se muestra (decisión del dueño, 2026-11-16). */}

            {/* Comment */}
            <TouchableOpacity style={styles.sidebarBtn} onPress={() => onComment(post.id!)}>
              <Ionicons name="chatbubble-outline" size={scale(26)} color="white" />
              <Text style={styles.sidebarCount}>
                {formatNumber(totalComentarios, locale)}
              </Text>
            </TouchableOpacity>

            {/*
              Compartir fuera de Weë: el ENLACE del Weël, no el archivo.

              Antes se mandaba la dirección cruda del mp4 en Cloudinary. Lo que
              llegaba era un vídeo suelto: sin quién lo hizo, sin tarjeta y sin
              vuelta a Weë. Ahora va `https://wee.zone/post/{postId}` —un Weël es
              una publicación con `isWeel`, así que se abre en `PostDetail` como
              cualquier otra— y la tarjeta la arma la app de destino con las
              etiquetas Open Graph de la página pública. Mismo camino que el
              vídeo del Ẅall, y el mismo código: `compartirFueraDeWee`.
            */}
            <TouchableOpacity
              style={styles.sidebarBtn}
              accessibilityLabel={t('weels.shareWeel')}
              onPress={() => { void compartirFueraDeWee(post.id, t('common.share'), idioma); }}
            >
              <Ionicons name="share-social-outline" size={scale(26)} color="white" />
              <Text style={styles.sidebarCount}>
                {formatNumber(post.shares, locale)}
              </Text>
            </TouchableOpacity>

            {/* Más opciones: ocultar, denunciar y bloquear, en el mismo ⋯ que el resto de Weë. */}
            {user && !esMio && post.id ? (
              <TouchableOpacity style={styles.sidebarBtn} accessibilityRole="button" accessibilityLabel={t('wall.moreOptions')} onPress={() => setOpciones(true)}>
                <Ionicons name="ellipsis-horizontal" size={scale(26)} color="white" />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </LinearGradient>

      {oculto && post.id ? (
        /* Debajo de la barra de arriba: «atrás» y crear siguen a mano mientras se ve el aviso. */
        <View style={[StyleSheet.absoluteFill, styles.avisoDeOculto, { top: insets.top + scale(64) }]} accessibilityLiveRegion="polite">
          <Ionicons name="eye-off-outline" size={scale(32)} color="white" />
          <Text style={styles.textoDeOculto}>{t('moderation.hiddenNotice')}</Text>
          <TouchableOpacity
            style={styles.botonDeshacer}
            onPress={() => { mostrar(post.id!).catch(() => notify(t('moderation.hideFailed'))); }}
            accessibilityRole="button"
            accessibilityLabel={t('moderation.undoHide')}
          >
            <Text style={styles.textoDeshacer}>{t('moderation.undoHide')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {opciones && post.id ? (
        <MenuDeSeguridad
          visible={opciones}
          onClose={() => setOpciones(false)}
          denuncia={{ type: 'POST', id: post.id }}
          identidad={esTitular ? null : post.userId}
          nombre={postAuthor?.displayName}
          ocultar={post.id}
          surface="weels"
        />
      ) : null}
    </View>
  );
});

// ===================== ReelsScreen =====================

interface ReelsScreenProps {
  initialPost?: Post;
  initialVideoPosts?: Post[];
  communitySlug?: string | null;
  initialPositionMillis?: number;
  onBack?: () => void;
}

const ReelsScreen: React.FC<ReelsScreenProps> = (props) => {
  const navigation = useNavigation();
  const route = useRoute<ReelsRouteProp>();
  const params = route.params || {};

  const initialPost = props.initialPost || params.initialPost;
  const initialVideoPosts = props.initialVideoPosts || params.initialVideoPosts || [];
  const communitySlug = props.communitySlug || params.communitySlug;
  const initialPositionMillis = props.initialPositionMillis || params.initialPositionMillis;

  /* El viewport del visor, medido. Hasta tenerlo, la lista no se monta. */
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const medirViewport = useCallback((e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setViewport((actual) => (actual && actual.width === width && actual.height === height ? actual : { width, height }));
  }, []);

  const { user } = useAuth();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [videoPosts, setVideoPosts] = useState<Post[]>(() => initialVideoPosts.filter(esVisibleEnWeels));
  /* Los Weëls de una identidad bloqueada por la cuenta no entran en el visor. */
  const { estaBloqueado } = useBloqueados();
  /* Ni lo que la cuenta ocultó antes con «No quiero ver esto» (lo de esta sesión se queda, con su «Deshacer»). */
  const { debeQuitarse } = useOcultas();
  const weelsVisibles = useMemo(
    () => videoPosts.filter((p) => !estaBloqueado(p.userId)).filter((p) => !debeQuitarse(p.id)),
    [videoPosts, estaBloqueado, debeQuitarse],
  );
  /*
   * EL FEED CARGA LO SUYO. Antes el visor solo enseñaba la lista que le pasaba quien lo abría, y quien lo abría, si no
   * tenía Weëls cargados, mandaba al compositor en vez de al feed. Ahora, sin lista de entrada, pide la primera página
   * al servicio de siempre (`postsService.getVideoPostsPaginated`) y dice en qué estado está: cargando, error o vacío.
   */
  const [fase, setFase] = useState<'cargando' | 'lista' | 'error'>(initialVideoPosts.length > 0 ? 'lista' : 'cargando');
  const [loadingMore, setLoadingMore] = useState(false);
  const [falloAlCargarMas, setFalloAlCargarMas] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [lastDoc, setLastDoc] = useState<DocumentSnapshot | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const loadedIds = useRef(new Set<string>(initialVideoPosts.map(p => p.id!)));

  const cargarPrimeraPagina = useCallback(async () => {
    setFase('cargando');
    try {
      const result = await postsService.getVideoPostsPaginated(15, undefined, communitySlug);
      const visibles = result.documents.filter(esVisibleEnWeels);
      loadedIds.current = new Set(visibles.map(p => p.id!));
      setVideoPosts(visibles);
      setLastDoc(result.lastDoc);
      setHasMore(!!result.hasMore);
      setFase('lista');
    } catch (err) {
      console.error('Error cargando los Weëls:', err);
      setFase('error');
    }
  }, [communitySlug]);

  /* Una sola vez, al entrar en el feed: con lista de entrada no se vuelve a pedir lo que ya se tiene. */
  const [pedida, setPedida] = useState(initialVideoPosts.length > 0);
  useFocusEffect(useCallback(() => {
    if (pedida) return;
    setPedida(true);
    void cargarPrimeraPagina();
  }, [pedida, cargarPrimeraPagina]));

  /* Crear es una acción aparte: el compositor en modo Weël (vídeo de hasta 30 s), o entrar si no hay sesión. */
  const crearWeel = useCallback(() => {
    (navigation as any).navigate(user ? 'Create' : 'Login', user ? { kind: 'weel' } : undefined);
  }, [navigation, user]);

  // Swipe horizontal para volver al wall (solo desde borde izquierdo)
  const translateX = useRef(new Animated.Value(0)).current;
  const swipeStartX = useRef(0);
  const isSwipeActive = useRef(false);

  const handleTouchStart = useCallback((e: any) => {
    const startX = e.nativeEvent.pageX;
    swipeStartX.current = startX;
    // Solo activar swipe si empieza desde el borde izquierdo (primeros 40px)
    isSwipeActive.current = startX < 40;
  }, []);

  const handleTouchMove = useCallback((e: any) => {
    if (!isSwipeActive.current) return;
    const dx = e.nativeEvent.pageX - swipeStartX.current;
    if (dx > 0) {
      translateX.setValue(dx);
    }
  }, [translateX]);

  const handleTouchEnd = useCallback((e: any) => {
    if (!isSwipeActive.current) {
      isSwipeActive.current = false;
      return;
    }
    const dx = e.nativeEvent.pageX - swipeStartX.current;
    if (dx > SCREEN_WIDTH * 0.3) {
      Animated.timing(translateX, {
        toValue: SCREEN_WIDTH,
        duration: 200,
        useNativeDriver: true,
      }).start(() => { if (props.onBack) props.onBack(); else navigation.goBack(); });
    } else {
      Animated.spring(translateX, {
        toValue: 0,
        tension: 100,
        friction: 10,
        useNativeDriver: true,
      }).start();
    }
    isSwipeActive.current = false;
  }, [translateX, navigation]);

  // Calculate initial scroll index
  const initialIndex = useMemo(() => {
    /* Sin Weël de partida (se abrió el feed, no un vídeo concreto) se empieza por el primero. */
    if (!initialPost) return 0;
    const idx = videoPosts.findIndex(p => p.id === initialPost.id);
    return idx >= 0 ? idx : 0;
  }, []);

  // Set initial active index
  useEffect(() => {
    setActiveIndex(initialIndex);
  }, [initialIndex]);

  const handleBack = useCallback(() => {
    if (props.onBack) props.onBack();
    else navigation.goBack();
  }, [navigation, props.onBack]);

  const handleComment = useCallback((postId: string) => {
    const post = videoPosts.find(p => p.id === postId);
    if (post) {
      (navigation as any).navigate('PostDetail', { postId: post.id, post });
    }
  }, [videoPosts, navigation]);

  // Viewability tracking
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
  }).current;

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (viewableItems.length > 0) {
      const visibleIndex = viewableItems[0].index;
      if (visibleIndex != null) {
        setActiveIndex(visibleIndex);
      }
    }
  }).current;

  // Load more videos. `forzar` es el reintento tras un fallo: el final de la lista ya no se vuelve a alcanzar solo.
  const cargarMas = useCallback(async (forzar: boolean) => {
    if (fase !== 'lista' || loadingMore || !hasMore || (falloAlCargarMas && !forzar)) return;
    setFalloAlCargarMas(false);

    setLoadingMore(true);
    try {
      const result = await postsService.getVideoPostsPaginated(15, lastDoc || undefined, communitySlug);
      const newPosts = result.documents.filter(p => esVisibleEnWeels(p) && !loadedIds.current.has(p.id!));
      setLastDoc(result.lastDoc);
      if (newPosts.length > 0) {
        newPosts.forEach(p => loadedIds.current.add(p.id!));
        setVideoPosts(prev => [...prev, ...newPosts]);
      }
      /* Lo que dice el servicio: si quedan publicaciones por recorrer, aunque esta vuelta no trajera vídeos nuevos. */
      setHasMore(!!result.hasMore);
    } catch (err) {
      console.error('Error loading more reels:', err);
      /* Un fallo no cierra el feed: se avisa al final de la lista y se puede reintentar. */
      setFalloAlCargarMas(true);
    } finally {
      setLoadingMore(false);
    }
  }, [fase, loadingMore, hasMore, falloAlCargarMas, lastDoc, communitySlug]);

  const handleEndReached = useCallback(() => { void cargarMas(false); }, [cargarMas]);
  const reintentarCargarMas = useCallback(() => { void cargarMas(true); }, [cargarMas]);

  /* La misma medida para el alto de cada Weël y para la posición de cada uno: así las páginas coinciden. */
  const altoDelWeel = viewport?.height ?? 0;
  const getItemLayout = useCallback((_: any, index: number) => ({
    length: altoDelWeel,
    offset: altoDelWeel * index,
    index,
  }), [altoDelWeel]);

  /* Un Weël a la vez también en la web: ajuste al soltar la rueda y flechas del teclado (hooks/useAjusteVerticalWeb.ts). */
  const { lista: listaDeWeels, alDesplazar } = useAjusteVerticalWeb<Post>(altoDelWeel, videoPosts.length, initialIndex);

  const renderItem = useCallback(({ item, index }: { item: Post; index: number }) => (
    <ReelItem
      post={item}
      isActive={index === activeIndex}
      precargar={index === activeIndex + 1}
      viewport={viewport as Viewport}
      onBack={handleBack}
      onComment={handleComment}
      onCreate={crearWeel}
      initialPositionMillis={index === initialIndex ? initialPositionMillis : undefined}
    />
  ), [activeIndex, viewport, handleBack, handleComment, crearWeel, initialIndex, initialPositionMillis]);

  const keyExtractor = useCallback((item: Post) => item.id!, []);

  // Web: use simple View, Mobile: use Animated.View with swipe gestures
  const ContainerComponent = isWeb ? View : Animated.View;
  const containerProps = isWeb ? {} : {
    onTouchStart: handleTouchStart,
    onTouchMove: handleTouchMove,
    onTouchEnd: handleTouchEnd,
  };
  const containerStyle = isWeb ? [styles.container, styles.columnaWeb] : [styles.container, { transform: [{ translateX }] }];

  const visor = (
    <ContainerComponent style={containerStyle} onLayout={medirViewport} {...containerProps}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      {/*
        Mientras no hay Weëls que enseñar, el feed dice por qué —cargando, un fallo con su reintento, o que todavía no hay
        ninguno— con la misma cabecera que cada Weël: volver, el título y crear. Nunca un compositor en su lugar.
      */}
      {(fase !== 'lista' || videoPosts.length === 0) && (
        <View style={styles.estado}>
          <View style={[styles.estadoCabecera, { paddingTop: insets.top + scale(8) }]}>
            <TouchableOpacity onPress={handleBack} style={styles.backButton} accessibilityRole="button" accessibilityLabel={t('common.back')}>
              <IconoDireccional name="arrow-back" size={scale(26)} color="white" />
            </TouchableOpacity>
            <Text style={styles.topTitle}>{t('weels.title')}</Text>
            <TouchableOpacity onPress={crearWeel} style={styles.backButton} accessibilityRole="button" accessibilityLabel={t('weels.create')}>
              <Ionicons name="add-circle-outline" size={scale(26)} color="white" />
            </TouchableOpacity>
          </View>
          <View style={styles.estadoCuerpo}>
            {fase === 'cargando' ? (
              <ActivityIndicator size="large" color={MARCA.primario} />
            ) : fase === 'error' ? (
              <>
                <Ionicons name="cloud-offline-outline" size={scale(44)} color="rgba(255,255,255,0.8)" />
                <Text style={styles.estadoTitulo}>{t('weels.loadFailed')}</Text>
                <TouchableOpacity style={styles.estadoBoton} onPress={() => void cargarPrimeraPagina()} accessibilityRole="button">
                  <RellenoDeMarca radio={scale(22)} />
                  <Text style={styles.estadoBotonTexto}>{t('common.retry')}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Ionicons name="film-outline" size={scale(44)} color="rgba(255,255,255,0.8)" />
                <Text style={styles.estadoTitulo}>{t('weels.empty')}</Text>
                <Text style={styles.estadoPista}>{t('weels.emptyHint')}</Text>
                <TouchableOpacity style={styles.estadoBoton} onPress={crearWeel} accessibilityRole="button">
                  <RellenoDeMarca radio={scale(22)} />
                  <Text style={styles.estadoBotonTexto}>{t('weels.create')}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      )}
      {/* Sin medida no hay lista: el primer Weël ya nace del alto exacto del visor. */}
      {viewport && fase === 'lista' && videoPosts.length > 0 && (
        <FlatList
          ref={listaDeWeels}
          onScroll={alDesplazar}
          scrollEventThrottle={32}
          data={weelsVisibles}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          pagingEnabled={!isWeb}
          showsVerticalScrollIndicator={false}
          getItemLayout={getItemLayout}
          initialScrollIndex={initialIndex}
          windowSize={3}
          maxToRenderPerBatch={2}
          removeClippedSubviews={Platform.OS !== 'web'}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          onEndReached={handleEndReached}
          onEndReachedThreshold={1}
          ListFooterComponent={
            loadingMore ? (
              <View style={[styles.loadingFooter, { height: altoDelWeel * 0.3 }]}>
                <ActivityIndicator size="large" color={MARCA.primario} />
              </View>
            ) : falloAlCargarMas ? (
              <View style={[styles.loadingFooter, { height: altoDelWeel * 0.3 }]}>
                <Text style={styles.estadoTitulo}>{t('weels.loadFailed')}</Text>
                <TouchableOpacity style={styles.estadoBoton} onPress={reintentarCargarMas} accessibilityRole="button">
                  <RellenoDeMarca radio={scale(22)} />
                  <Text style={styles.estadoBotonTexto}>{t('common.retry')}</Text>
                </TouchableOpacity>
              </View>
            ) : null
          }
        />
      )}
    </ContainerComponent>
  );

  /*
   * En tableta y escritorio (web), el visor es una columna centrada con la proporción de un teléfono sobre fondo negro,
   * igual que el Ẅall (screens/WallScreen.tsx): un vídeo vertical no se recorta para llenar 1440 de ancho.
   * El viewport se sigue midiendo en el contenedor, así que cada Weël nace del ancho de la columna.
   */
  return isWeb ? <View style={styles.pantallaWeb}>{visor}</View> : visor;
};

const styles = StyleSheet.create({
  avisoDeOculto: {
    zIndex: 20,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.xl,
  },
  textoDeOculto: { color: 'white', fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold, textAlign: 'center' },
  botonDeshacer: { minHeight: 44, paddingHorizontal: SPACING.lg, borderRadius: 22, borderWidth: 1, borderColor: 'white', justifyContent: 'center' },
  textoDeshacer: { color: 'white', fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.bold },
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  pantallaWeb: { flex: 1, backgroundColor: '#000', alignItems: 'center' },
  columnaWeb: { width: '100%', maxWidth: ANCHO_MAXIMO_WEB },
  estado: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000' },
  estadoCabecera: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: scale(16), paddingBottom: scale(16) },
  estadoCuerpo: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: scale(12), paddingHorizontal: scale(32) },
  estadoTitulo: { color: 'white', fontSize: scale(17), fontWeight: '600', textAlign: 'center' },
  estadoPista: { color: 'rgba(255,255,255,0.75)', fontSize: scale(14), textAlign: 'center' },
  estadoBoton: { marginTop: scale(8), backgroundColor: MARCA.primario, borderRadius: scale(22), paddingHorizontal: scale(22), paddingVertical: scale(11) },
  estadoBotonTexto: { color: '#1F2937', fontSize: scale(15), fontWeight: '600' },
  /* Ancho y alto los pone el viewport medido, por props; aquí solo el fondo. */
  reelContainer: {
    backgroundColor: '#000',
  },
  pauseOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pauseIcon: {
    width: scale(70),
    height: scale(70),
    borderRadius: scale(35),
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: scale(4),
  },
  tapIconOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  tapIconCircle: {
    width: scale(64),
    height: scale(64),
    borderRadius: scale(32),
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: scale(4),
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 5,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: scale(16),
    paddingBottom: scale(16),
  },
  backButton: {
    padding: scale(4),
  },
  topTitle: {
    flex: 1,
    color: 'white',
    fontSize: scale(18),
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  progressBar: {
    position: 'absolute',
    bottom: scale(100),
    left: scale(16),
    right: scale(16),
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 1,
    zIndex: 6,
  },
  progressFill: {
    height: '100%',
    backgroundColor: 'rgba(255,255,255,0.6)',
    borderRadius: 1,
  },
  bottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 5,
    paddingTop: scale(60),
    paddingHorizontal: scale(16),
  },
  bottomContent: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  bottomLeft: {
    flex: 1,
    marginRight: scale(12),
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(8),
    marginBottom: scale(8),
  },
  username: {
    color: 'white',
    fontSize: scale(15),
    fontWeight: '600',
    flexShrink: 1,
  },
  timeAgo: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: scale(12),
  },
  description: {
    color: 'white',
    fontSize: scale(14),
    lineHeight: scale(20),
    marginBottom: scale(4),
  },
  tags: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: scale(13),
  },
  rightSidebar: {
    alignItems: 'center',
    gap: scale(20),
    paddingBottom: scale(8),
  },
  sidebarBtn: {
    alignItems: 'center',
    gap: scale(4),
  },
  sidebarCount: {
    color: 'white',
    fontSize: scale(12),
    fontWeight: '500',
  },
  loadingFooter: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  likeHeartOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 20,
  },
  likeHeartContainer: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
});

export default ReelsScreen;

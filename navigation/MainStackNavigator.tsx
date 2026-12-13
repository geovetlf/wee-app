import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { ActivityIndicator, Animated, View, StyleSheet, Platform } from 'react-native';
import { useResponsive } from '../hooks/useResponsive';
import { useTheme } from '../contexts/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NavegacionGlobal, { useBarraInferior, apartada } from './NavegacionGlobal';
import { ALTO_BARRA } from '../components/BarraInferior';
import MainTabsScreen from '../screens/MainTabsScreen';
import SettingsScreen from '../screens/SettingsScreen';
import HelpScreen from '../screens/HelpScreen';
import IdiomaScreen from '../screens/IdiomaScreen';
import EngineAdminScreen from '../screens/EngineAdminScreen';
import EliminarCuentaScreen from '../screens/EliminarCuentaScreen';
import RetirarAlterEgoScreen from '../screens/RetirarAlterEgoScreen';
import SearchScreen from '../screens/SearchScreen';
import CreateScreen from '../screens/CreateScreen';
import PostDetailScreen from '../screens/PostDetailScreen';
import UserProfileScreen from '../screens/UserProfileScreen';
import CommunityScreen from '../screens/CommunityScreen';
import CommunitiesManagementScreen from '../screens/CommunitiesManagementScreen';
import OnboardingScreen from '../screens/OnboardingScreen';
import ActivarCuentaScreen from '../screens/ActivarCuentaScreen';
import { perfilDesactivado } from '../utils/cuentaDesactivada';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import WeeProfileCreationScreen from '../screens/WeeProfileCreationScreen';
import CharacterSheetScreen from '../screens/CharacterSheetScreen';
import AiAvatarScreen from '../screens/AiAvatarScreen';
import ReelsScreen from '../screens/ReelsScreen';
import WallScreen from '../screens/WallScreen';
import BoostScreen from '../screens/BoostScreen';
import BoostCampaignsScreen from '../screens/BoostCampaignsScreen';
import BoostCampaignScreen from '../screens/BoostCampaignScreen';
import CreditStoreScreen from '../screens/CreditStoreScreen';
import WalletScreen from '../screens/WalletScreen';
import WeeCreatorScreen from '../screens/WeeCreatorScreen';
import CrearVideoScreen from '../screens/CrearVideoScreen';
import CrearPublicacionScreen from '../screens/CrearPublicacionScreen';
import TransformarIdentidadScreen from '../screens/TransformarIdentidadScreen';
import EntraEnLaEscenaScreen from '../screens/EntraEnLaEscenaScreen';
import PreferenciasDeContenidoScreen from '../screens/PreferenciasDeContenidoScreen';
import PlantillasWeeAiScreen from '../screens/PlantillasWeeAiScreen';
import HerramientasWeeAiScreen from '../screens/HerramientasWeeAiScreen';
import FilmmakerCrearScreen from '../screens/FilmmakerCrearScreen';
import { FILMMAKER_EN_LA_APP, MUNDO_3D_EN_LA_APP } from '../constants/studioExperiences';
import { WEE_DESIGN_EN_LA_APP, TRAVEL_DEMO_EN_LA_APP } from '../constants/weeAiLanzamiento';
import FilmmakerTandasScreen from '../screens/FilmmakerTandasScreen';
import SavedPostsScreen from '../screens/SavedPostsScreen';
import WeePagesScreen from '../screens/WeePagesScreen';
import WeePageScreen from '../screens/WeePageScreen';
import EContactScreen from '../screens/EContactScreen';
import CreatorFlowScreen from '../screens/CreatorFlowScreen';
import SpecialistScreen from '../screens/SpecialistScreen';
import TravelScreen from '../screens/travel/TravelScreen';
import type { ParametrosDeTravel } from '../screens/travel/rutas';
import StudioScreen from '../screens/StudioScreen';
import EspacioProfesionalNavigator from './EspacioProfesionalNavigator';
import { VERSION_PROFESIONAL_EN_LA_WEB } from '../constants/espacioProfesional';
import ProductionScreen from '../screens/ProductionScreen';
import Mundo3DScreen from '../screens/Mundo3DScreen';
import DesignScreen from '../screens/DesignScreen';
import WriterEditorScreen from '../screens/WriterEditorScreen';
import ProjectsScreen from '../screens/ProjectsScreen';
import MisCreacionesScreen from '../screens/MisCreacionesScreen';
import MyWeesScreen from '../screens/MyWeesScreen';
import HistorialScreen from '../screens/HistorialScreen';
import PruebaAvatarEnVivoScreen from '../screens/PruebaAvatarEnVivoScreen';
import { PRUEBA_AVATAR } from '../constants/pruebaAvatar';
import ProjectScreen from '../screens/ProjectScreen';
import AuthStackNavigator from './AuthStackNavigator';
import Sidebar from '../components/Sidebar';
import RightSidebar from '../components/RightSidebar';
import { Post } from '../services/firestoreService';
import { scale } from '../utils/scale';
import AgregarUbicacionScreen from '../screens/AgregarUbicacionScreen';
import type { PostPlace } from '../data/places';
import type { UbicacionPublica } from '../utils/locationPrivacy';
import type { ContextoDeExperiencia } from '../constants/weeWorkspaces';
import { MARCA } from '../constants/marca';

export type MainStackParamList = {
  Main: undefined;
  Settings: undefined;
  Idioma: undefined;
  Help: { section?: 'faq' | 'legal' } | undefined;
  EngineAdmin: undefined;
  EliminarCuenta: undefined;
  /** Borrar un alter ego (inmediato, sin vuelta). Solo se acepta uno de la cuenta; el servidor lo vuelve a comprobar. */
  RetirarAlterEgo: { perfilId: string };
  CommunitiesManagement: undefined;
  Search: { query?: string } | undefined;
  /**
   * `prefill.media` es lo que trae quien llega desde un resultado de Weë: la
   * imagen ya creada, con su dirección en el Storage de Weë. Es una lista y no
   * un campo suelto para que valga igual para una foto, un antes y un después o
   * un video, sin volver a tocar este tipo.
   */
  /*
   * `lugarElegido`, `ubicacionElegida` y `selloUbicacion` son la VUELTA de
   * "Agregar ubicación": llegan con `merge`, así que el compositor no se vuelve a
   * montar y lo que hubiera escrito sigue escrito. `null` significa "quítalo", y
   * el sello distingue dos elecciones seguidas del mismo sitio.
   */
  Create: { communitySlug?: string; sourceSection?: string; kind?: string; respondeA?: { postId?: string; titular?: string }; prefill?: { content?: string; aiTools?: string[]; aiProcess?: string; media?: { type: 'image' | 'video'; uri: string; aspectRatio?: number; assetId?: string }[] }; lugarElegido?: PostPlace | null; ubicacionElegida?: UbicacionPublica | null; selloUbicacion?: string } | undefined;
  /** El lugar y la zona que ya trae el compositor, para poder enseñarlos y quitarlos. */
  AgregarUbicacion: { place?: PostPlace; ubicacion?: UbicacionPublica } | undefined;
  WeeCreator: { category?: string } | undefined;
  /* «Crear video» con personajes (solo interfaz, datos locales y de muestra). */
  CrearVideo: undefined;
  /* WeëAI sencillo (2026-11-23): Imagen, Video corto y Editar mi foto, para publicar. */
  CrearPublicacion: { tipo: 'imagen' | 'video' | 'editar'; idea?: string; estiloDe?: { postId: string; autorId: string; nombre: string }; jobId?: string } | undefined;
  /* Weëls · Transform Your Identity (WITE): vídeo propio → personaje propio → revisar → publicar a mano. */
  TransformarIdentidad: { tipo?: 'foto' | 'video' } | undefined;
  EntraEnLaEscena: undefined;
  PreferenciasDeContenido: undefined;
  /* Las plantillas de WeëAI: la pantalla con el muro completo (portada v2). */
  Plantillas: undefined;
  /* Las herramientas de WeëAI: Weë Brain, Moda y el avatar (portada v2). */
  Herramientas: undefined;
  /* La primera capa de Weë Filmmaker: «Crear» (portada de WeëAI v2). */
  Filmmaker: undefined;
  /* Etapa «Tandas y Storyboard» de Filmmaker (ola 3), ruta mínima para abrirla sola. */
  FilmmakerTandas: undefined;
  SavedPosts: undefined;
  /* WeëPages: crear y gestionar las Páginas de la cuenta; editPageId abre una para editar. */
  WeePages: { editPageId?: string } | undefined;
  WeePage: { pageId: string };
  /** El Ẅall inmersivo: una publicación a la vez (screens/WallScreen.tsx). */
  Wall: undefined;
  /** Impulsar una publicación propia (screens/BoostScreen.tsx, docs/BOOST.md). `id: 'elegir'` abre el selector; las páginas todavía no. */
  Boost: { tipo: 'page' | 'post'; id: string };
  /** Mis promociones: el historial de Boost de la cuenta. */
  BoostCampaigns: undefined;
  /** Una promoción: estado, dinero y resultados reales. */
  BoostCampaign: { campaignId: string };
  /** ËContact: las conexiones de Weë entre personas. */
  EContact: undefined;
  /**
   * LO QUE LEE EL FLUJO GUIADO, Y NADA MÁS: `ContextoDeExperiencia` (constants/weeWorkspaces.ts), la forma que ya
   * mandan las portadas —Studio, Writer, Chef…— y que `CreatorFlowScreen` lee sin `as`. Aquí había una copia a mano
   * que se había quedado atrás (sin `editorDocId`, `creative`, `adjuntos` ni `workspace`), y la pantalla la tapaba
   * con un `as`.
   *
   * `presets` lleva VARIAS respuestas ya dadas, no una. Lo usa el puente de
   * "No sé qué hacer": cuando Weë ya miró la foto y la persona elige un camino,
   * el espacio y el estilo que ya dijo viajan con ella y no se le vuelven a
   * preguntar (fase 2E-60). `preset` sigue igual para quien solo lleva una.
   *
   * `experienceId` es opcional, como en el contexto: la dirección /weeai/<id> puede traer uno que no vale —el `parse`
   * de App.tsx lo descarta— y entonces el flujo abre la primera experiencia.
   */
  CreatorFlow: ContextoDeExperiencia;
  /* `goal`: lo que la persona ya escribió en la caja de la portada de WeëAI; solo lo usa el chat de Weë Brain para dejarlo en su caja (nunca se envía solo). */
  Specialist: { id: string; goal?: string; modo?: string };
  /* WeëTravel: las pantallas de sus seis módulos (screens/travel/TravelScreen.tsx), apiladas con push. */
  Travel: ParametrosDeTravel;
  /* WeëStudio tiene ruta propia: es un sitio, no una ficha de especialista. */
  Studio: undefined;
  /* Weë versión creator: el trabajo, sin muro, sin Weëls y solo con el Perfil Real. */
  EspacioProfesional: { screen?: string; params?: object } | undefined;
  /**
   * «Varias escenas» (Weë Filmmaker, F1-C): una producción abierta con `productionId`; sin él, tus producciones y,
   * si se llega desde la caja de WeëStudio, la producción a punto de nacer con lo escrito (`intencion`) y los
   * controles de cámara elegidos (`creativo`, por ruta del lenguaje creativo).
   */
  Production: { productionId?: string; intencion?: string; creativo?: Record<string, string> } | undefined;
  /**
   * «Crear mundo 3D» (WeëStudio → 3D World): lo escrito en la caja del Studio (`descripcion`) y la foto adjunta
   * (`imageUri`, local: la pantalla la sube a la carpeta de la cuenta). Sin su puerta abierta, la pantalla no hace nada.
   */
  Mundo3D: { descripcion?: string; imageUri?: string } | undefined;
  /* WeëDesign, igual que Studio: un sitio con pantalla propia. */
  Design: undefined;
  WriterEditor: { docId?: string; text?: string; title?: string; replaceText?: string } | undefined;
  Projects: undefined;
  Project: { id: string };
  /* Mis creaciones: la biblioteca de material de la cuenta (Fase 11). */
  MisCreaciones: undefined;
  /* MyWeës: el organizador personal de accesos directos, guardado en el dispositivo por cuenta y perfil. `personalizar` lo abre ya en modo de organizar. */
  MyWees: { personalizar?: boolean } | undefined;
  /* Historial: la cronología de los trabajos de WeëAI de la cuenta (los que la app ya lee). Sin Credits. */
  Historial: undefined;
  /* SOLO DESARROLLO Y APK DE PRUEBA (constants/pruebaAvatar.ts): prueba del avatar en vivo, sin pasar por el compositor. */
  PruebaAvatarEnVivo: undefined;
  /*
   * La dirección es /post/<postId>: el id va siempre. La publicación entera, si ya se tiene, viaja en memoria para no
   * volver a leerla, pero no sale a la URL (navigation/enlaces.ts); al recargar se lee por su id.
   */
  PostDetail: {
    postId?: string;
    post?: Post;
  };
  UserProfile: {
    userId: string;
  };
  Community: {
    communityId: string;
  };
  WeeProfileCreation: undefined;
  CharacterSheet: undefined;
  AiAvatar: undefined;
  CreditStore: undefined;
  Wallet: undefined;
  /* Sin Weël de partida es el feed entero: lo carga la propia pantalla (ReelsScreen). */
  Reels: {
    initialPost?: Post;
    initialVideoPosts?: Post[];
    communitySlug?: string | null;
    initialPositionMillis?: number;
  } | undefined;
  Auth: {
    screen?: 'Login' | 'Register';
  } | undefined;
  Login: undefined;
  Register: undefined;
};

const Stack = createStackNavigator<MainStackParamList>();

// Wrapper components para desktop layout
const DesktopLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { theme } = useTheme();
  return (
    <View style={[styles.desktopContainer, { backgroundColor: theme.colors.background }]}>
      <View style={styles.leftSidebar}>
        <Sidebar />
      </View>
      <View style={[styles.mainContent, {
        borderLeftColor: theme.colors.border,
        borderRightColor: theme.colors.border,
      }]}>
        {children}
      </View>
      <View style={styles.rightSidebar}>
        <RightSidebar />
      </View>
    </View>
  );
};

const MainScreen = () => {
  const { isDesktop } = useResponsive();
  return isDesktop ? (
    <DesktopLayout><MainTabsScreen /></DesktopLayout>
  ) : (
    <MainTabsScreen />
  );
};

const SettingsWrapper = () => {
  const { isDesktop } = useResponsive();
  return isDesktop ? (
    <DesktopLayout><SettingsScreen /></DesktopLayout>
  ) : (
    <SettingsScreen />
  );
};

const SearchWrapper = () => {
  const { isDesktop } = useResponsive();
  return isDesktop ? (
    <DesktopLayout><SearchScreen /></DesktopLayout>
  ) : (
    <SearchScreen />
  );
};

const CreateWrapper = () => {
  const { isDesktop } = useResponsive();
  return isDesktop ? (
    <DesktopLayout><CreateScreen /></DesktopLayout>
  ) : (
    <CreateScreen />
  );
};

const MainStackNavigator: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const { theme } = useTheme();
  const { userProfile, realProfile, switchIdentity, loading: profileLoading } = useUserProfile();
  const barra = useBarraInferior();
  const insets = useSafeAreaInsets();
  const [isInitialLoad, setIsInitialLoad] = React.useState(true);

  React.useEffect(() => {
    if (!authLoading && isInitialLoad) {
      setIsInitialLoad(false);
    }
  }, [authLoading, isInitialLoad]);

  /*
   * El registro se escribe en la cara ACTIVA (updateProfile). Si una cuenta sin
   * registro terminado tiene puesta su cara Weë, se vuelve al Perfil Real antes
   * de enseñarlo: la edad y el país son de la cuenta, no del alter ego.
   */
  React.useEffect(() => {
    const sinPais = !(typeof realProfile?.country === 'string' && realProfile.country !== '');
    if (user && realProfile && userProfile && userProfile.id !== realProfile.id && sinPais) {
      switchIdentity('real');
    }
  }, [user, realProfile, userProfile, switchIdentity]);

  if (authLoading || isInitialLoad) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: '#0A0A0A' }]}>
        <ActivityIndicator size="large" color={MARCA.primario} />
      </View>
    );
  }

  /*
   * Una cuenta DESACTIVADA (pidió «Eliminar cuenta» y tiene 30 días para volver)
   * no entra en la app: ve «Activar cuenta». Va antes del onboarding porque una
   * cuenta desactivada ya lo hizo. Ver utils/cuentaDesactivada.ts.
   */
  if (user && userProfile && perfilDesactivado(userProfile)) {
    return <ActivarCuentaScreen />;
  }

  /*
   * ¿TERMINÓ EL REGISTRO? Se mira el PERFIL REAL, nunca la cara activa, y no
   * basta con el nombre: quien entra con Google (o con Apple la primera vez)
   * trae el nombre del proveedor y antes se saltaba el registro sin declarar
   * edad (18+) ni país. Sin país el servidor responde ACCOUNT_REQUIRED a todo
   * lo que crea o cobra (functions/src/identity/sesion.ts), así que el país
   * —que solo se pone aquí y las reglas dejan fijo— es la señal de registro
   * terminado. La fecha de nacimiento se guarda en el mismo paso.
   */
  const perfilDelRegistro = realProfile ?? userProfile;
  const hasValidDisplayName = perfilDelRegistro?.displayName &&
    perfilDelRegistro.displayName !== user?.email?.split('@')[0] &&
    perfilDelRegistro.displayName !== 'Usuario Anónimo';
  const tienePais = typeof perfilDelRegistro?.country === 'string' && perfilDelRegistro.country !== '';

  const needsOnboarding = user && perfilDelRegistro && (!hasValidDisplayName || !tienePais);

  if (needsOnboarding) {
    return <OnboardingScreen />;
  }

  /*
   * ─── La navegación de Weë, montada UNA sola vez ───────────────────────────
   *
   * Aquí, al nivel de la pila principal, porque es el único sitio desde el que
   * se ven todas las pantallas. Dentro del navegador de pestañas solo se veían
   * las cinco pestañas, y por eso la barra desaparecía al entrar en WeëTravel,
   * en una publicación o en una comunidad —que son hermanas de `Main`, no hijas
   * suyas—.
   *
   * Va DESPUÉS de la pila y por encima: así queda quieta mientras el contenido
   * de cada pantalla se desplaza por detrás, sin que ninguna pantalla tenga que
   * enterarse de que existe.
   */
  return (
    <View style={styles.raiz}>
      {/*
        SITIO PARA LA BARRA, SOLO DONDE HACE FALTA.

        Las pantallas de las pestañas —Home, Buscar, WeeTalk, Perfil— ya dejaban
        hueco abajo desde siempre, porque la barra vivía dentro de ellas. Las
        demás —WeëTravel, una publicación, una comunidad, Mis proyectos— nunca
        tuvieron ninguna: si no se les reserva, la barra les tapa la última fila.

        Se reserva aquí, en un solo sitio, en vez de ir pantalla por pantalla
        añadiendo paddings que luego nadie sabe de dónde salen.
      */}
      <Animated.View
        style={{
          flex: 1,
          /*
            El hueco se suelta a la vez que la barra se va, con el mismo número
            que la mueve: mientras está escondida el contenido llega hasta abajo
            y no queda una franja vacía esperándola.
          */
          paddingBottom:
            barra.visible && !barra.enPestanas
              ? apartada.interpolate({
                  inputRange: [0, 1],
                  outputRange: [ALTO_BARRA + insets.bottom, 0],
                })
              : 0,
        }}
      >
      <Stack.Navigator
      screenOptions={{
        headerShown: false,
        /*
         * La tarjeta lleva SU PROPIO FONDO, el del tema.
         *
         * Antes solo llevaba `flex: 1` y heredaba el del contenedor de
         * navegación, que es oscuro fijo. Mientras el Perfil Real es una app
         * blanca, cualquier momento en que la tarjeta no cubra del todo —una
         * transición, el gesto de volver de iOS a medio camino— dejaba ver una
         * banda negra por debajo. Con fondo propio no hay nada que asome.
         */
        cardStyle: { flex: 1, backgroundColor: theme.colors.background },
        /*
         * ─── LA TRANSICIÓN, CADA UNA EN SU CASA ─────────────────────────────
         *
         * Weë usaba un fundido en todas partes, con su propio `transitionSpec`.
         * En Android y en el navegador se queda tal cual: es lo que está
         * probado y lo que se ve hoy.
         *
         * En iPhone no. Ahí el fundido sustituía el deslizamiento lateral de
         * siempre, y el gesto de volver —que está encendido— dejaba de seguir
         * al dedo: se arrastraba de canto y lo único que pasaba era que la
         * pantalla se desvanecía. Quitando el interpolador y su tiempo, React
         * Navigation pone el suyo, que en iOS es el nativo y el que la gente
         * espera. Las pantallas que piden `presentation: 'modal'` conservan su
         * comportamiento, que allí es la hoja de iOS.
         */
        ...(Platform.OS === 'ios'
          ? null
          : {
              cardStyleInterpolator: ({ current }: { current: { progress: any } }) => ({
                cardStyle: { opacity: current.progress },
              }),
              transitionSpec: {
                open: { animation: 'timing' as const, config: { duration: 350 } },
                close: { animation: 'timing' as const, config: { duration: 250 } },
              },
            }),
        detachPreviousScreen: false,
      }}
    >
      {/*
        Con otra pantalla encima sigue igual que siempre: esa pantalla decide. Esto solo
        hace falta para que Weë versión creator pueda apartar lo de debajo (más abajo).
      */}
      <Stack.Screen name="Main" component={MainScreen} options={VERSION_PROFESIONAL_EN_LA_WEB ? { detachPreviousScreen: true } : undefined} />
      <Stack.Screen
        name="Settings"
        component={SettingsWrapper}
        options={{ presentation: 'modal' }}
      />
      <Stack.Screen
        name="Search"
        component={SearchWrapper}
        options={{ gestureEnabled: true }}
      />
      <Stack.Screen
        name="Create"
        component={CreateWrapper}
        options={{ gestureEnabled: false }}
      />
      <Stack.Screen name="PostDetail" component={PostDetailScreen} />
      <Stack.Screen name="UserProfile" component={UserProfileScreen} />
      <Stack.Screen name="Community" component={CommunityScreen} />
      <Stack.Screen name="WeeProfileCreation" component={WeeProfileCreationScreen} />
      <Stack.Screen name="CharacterSheet" component={CharacterSheetScreen} />
      <Stack.Screen name="AiAvatar" component={AiAvatarScreen} />
      <Stack.Screen name="CreditStore" component={CreditStoreScreen} />
      <Stack.Screen name="Wallet" component={WalletScreen} />
      <Stack.Screen name="WeeCreator" component={WeeCreatorScreen} />
      <Stack.Screen name="CrearVideo" component={CrearVideoScreen} />
      <Stack.Screen name="CrearPublicacion" component={CrearPublicacionScreen} />
      {/* Weëls · Transform Your Identity (WITE, 2026-11-26): la entrada del compositor depende de TRANSFORMAR_IDENTIDAD_EN_WEELS; el servidor, de su propia puerta. */}
      <Stack.Screen name="TransformarIdentidad" component={TransformarIdentidadScreen} />
      <Stack.Screen name="EntraEnLaEscena" component={EntraEnLaEscenaScreen} />
      {/* Motores de contenido (2026-11-27): «Tus secciones», qué titulares ver más o no ver. */}
      <Stack.Screen name="PreferenciasDeContenido" component={PreferenciasDeContenidoScreen} />
      <Stack.Screen name="Plantillas" component={PlantillasWeeAiScreen} />
      <Stack.Screen name="Herramientas" component={HerramientasWeeAiScreen} />
      {/* Weë Filmmaker ARCHIVADO (2026-11-23, docs/ARCHIVO.md): sin la puerta, sus pantallas no tienen ruta. */}
      {FILMMAKER_EN_LA_APP && <Stack.Screen name="Filmmaker" component={FilmmakerCrearScreen} />}
      {FILMMAKER_EN_LA_APP && <Stack.Screen name="FilmmakerTandas" component={FilmmakerTandasScreen} />}
      <Stack.Screen name="AgregarUbicacion" component={AgregarUbicacionScreen} />
      <Stack.Screen name="SavedPosts" component={SavedPostsScreen} />
      <Stack.Screen name="WeePages" component={WeePagesScreen} />
      <Stack.Screen name="WeePage" component={WeePageScreen} />
      <Stack.Screen name="EContact" component={EContactScreen} />
      <Stack.Screen name="CreatorFlow" component={CreatorFlowScreen} />
      <Stack.Screen name="Specialist" component={SpecialistScreen} />
      {/* Las pantallas DEMO de WeëTravel, cerradas (decisión del dueño, 2026-11-27): Travel es una función sorpresa y lo alcanzable es su conversación real. */}
      {TRAVEL_DEMO_EN_LA_APP && <Stack.Screen name="Travel" component={TravelScreen} />}
      <Stack.Screen name="Studio" component={StudioScreen} />
      {/*
        Solo en la web: la app móvil no cambia. Lo de debajo se aparta: sin esto, lo
        social de la versión app seguiría al alcance del teclado detrás de creator.
      */}
      {VERSION_PROFESIONAL_EN_LA_WEB && <Stack.Screen name="EspacioProfesional" component={EspacioProfesionalNavigator} options={{ detachPreviousScreen: true }} />}
      {/*
        Alcance de WeëAI en el lanzamiento (decisión del dueño, 2026-11-27): Filmmaker deja de existir como producto y
        Weë Design no existe. Sin su puerta, la producción, el mundo 3D y la pantalla de Design no tienen ruta: no se
        abren ni desde el Studio antiguo ni escribiendo la dirección.
      */}
      {FILMMAKER_EN_LA_APP && <Stack.Screen name="Production" component={ProductionScreen} />}
      {MUNDO_3D_EN_LA_APP && <Stack.Screen name="Mundo3D" component={Mundo3DScreen} />}
      {WEE_DESIGN_EN_LA_APP && <Stack.Screen name="Design" component={DesignScreen} />}
      <Stack.Screen name="WriterEditor" component={WriterEditorScreen} />
      <Stack.Screen name="Projects" component={ProjectsScreen} />
      <Stack.Screen name="MisCreaciones" component={MisCreacionesScreen} />
      <Stack.Screen name="MyWees" component={MyWeesScreen} />
      <Stack.Screen name="Historial" component={HistorialScreen} />
      {PRUEBA_AVATAR && <Stack.Screen name="PruebaAvatarEnVivo" component={PruebaAvatarEnVivoScreen} />}
      <Stack.Screen name="Help" component={HelpScreen} />
      <Stack.Screen name="Idioma" component={IdiomaScreen} />
      <Stack.Screen name="EngineAdmin" component={EngineAdminScreen} />
      <Stack.Screen name="EliminarCuenta" component={EliminarCuentaScreen} options={{ gestureEnabled: false }} />
      <Stack.Screen name="RetirarAlterEgo" component={RetirarAlterEgoScreen} options={{ gestureEnabled: false }} />
      <Stack.Screen name="CommunitiesManagement" component={CommunitiesManagementScreen} />
      <Stack.Screen name="Project" component={ProjectScreen} />
      <Stack.Screen name="Boost" component={BoostScreen} />
      <Stack.Screen name="BoostCampaigns" component={BoostCampaignsScreen} />
      <Stack.Screen name="BoostCampaign" component={BoostCampaignScreen} />
      {/*
        EL WÄLL CONSERVA EL `flex: 1` DE LA TARJETA.

        El `cardStyle` de una pantalla SUSTITUYE al de `screenOptions` —React
        Navigation los junta con `Object.assign`, no los suma—, y con solo el
        fondo negro el Ẅall perdía el `flex: 1`. En la web, una pantalla no modal
        que ocupa la ventana entera se pinta en «modo página» (`minHeight: 100%`),
        así que la tarjeta crecía con la lista entera: la lista ya no se
        desplazaba, el Ẅall se abría siempre en la primera publicación y ni la
        rueda ni las flechas lo movían. Los Weëls no lo sufren porque son modal.
        Lo vigila functions/test/wall-inmersivo.test.mjs (sección F).
      */}
      <Stack.Screen name="Wall" component={WallScreen} options={{ cardStyle: { flex: 1, backgroundColor: '#000' } }} />
      <Stack.Screen
        name="Reels"
        component={ReelsScreen}
        options={{
          presentation: 'modal',
          cardStyle: { backgroundColor: '#000' },
        }}
      />
      <Stack.Screen
        name="Login"
        component={LoginScreen}
        options={{ presentation: 'modal' }}
      />
      <Stack.Screen
        name="Register"
        component={RegisterScreen}
        options={{ presentation: 'modal' }}
      />
      </Stack.Navigator>
      </Animated.View>
      <NavegacionGlobal />
    </View>
  );
};

const styles = StyleSheet.create({
  raiz: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  desktopContainer: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'center',
    alignItems: 'stretch',
  },
  leftSidebar: {
    width: scale(280),
    borderRightWidth: scale(0.5),
  },
  mainContent: {
    flex: 1,
    minWidth: 0,
    maxWidth: scale(700),
    borderLeftWidth: Platform.OS === 'web' ? scale(0.5) : 0,
    borderRightWidth: Platform.OS === 'web' ? scale(0.5) : 0,
  },
  rightSidebar: {
    width: scale(320),
    borderLeftWidth: scale(0.5),
  },
});

export default MainStackNavigator;

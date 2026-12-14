import SelectorDeVersion from './workspace/SelectorDeVersion';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Pressable, StatusBar, Text, Platform, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import IconoDireccional from './IconoDireccional';
import { useDireccion } from '../hooks/useDireccion';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../contexts/ThemeContext';
import { useT } from '../contexts/IdiomaContext';
import { precargarDemo } from '../utils/precargaDeLaDemo';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useScroll } from '../contexts/ScrollContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SPACING, ICON_SIZE, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../constants/design';
import { scale } from '../utils/scale';
import { DireccionDelGesto, maquinaDeLaPildora } from '../utils/gestoHorizontal';
import { RellenoDeMarca } from './GradienteDeMarca';
import AvatarDisplay from './avatars/AvatarDisplay';
import { MARCA } from '../constants/marca';
import { useResponsive } from '../hooks/useResponsive';
import { useAvisosDeLosPersonajes, avisoSinLeer } from '../hooks/useCampanita';
import HojaDeAlterEgos from './HojaDeAlterEgos';
import CampanaDePortada from './inicio/CampanaDePortada';

const isWeb = Platform.OS === 'web';

// Emoji fallbacks for web icons
const WEB_ICONS: Record<string, string> = {
  'arrow-back': '←',
  'menu-outline': '☰',
  'eye': '👁️',
  'eye-off': '🙈',
  'storefront': '🏪',
};

/*
 * Cuánto sitio hay que dejarle a los controles a cada lado de la marca.
 *
 * Como el logo va centrado respecto al VIEWPORT, el hueco que puede ocupar la
 * marca es el ancho menos DOS veces el lado más ancho: lo que sobra a la
 * izquierda no se puede usar sin descentrar el logo. De ahí salen estas dos
 * medidas, que son las del lado derecho:
 *
 *  · con el selector de identidad puesto —píldora Real/Weë (76) + el margen de
 *    la fila (12)—, redondeado hacia arriba para que quede aire entre el lema y
 *    la píldora. Antes sumaba también la campana y su separación: al irse la
 *    campana al pie de la aplicación, ese sitio se le devuelve a la marca en
 *    vez de quedarse como hueco;
 *  · sin él, el sitio del botón de iniciar sesión, que es lo único que puede
 *    haber a la derecha cuando no hay sesión.
 *
 * No es un punto de ruptura: es una resta con el ancho real, así que en un
 * teléfono estrecho la marca se ciñe sola —el logo mantiene su proporción y el
 * lema se ajusta— en vez de meterse debajo del selector.
 */
/* Con alter egos (2026-11-23) la mitad Weë lleva el avatar, el nombre y ▾: la píldora crece (unos 136). */
const ANCHO_CON_SELECTOR = scale(140);
const ANCHO_SIN_SELECTOR = scale(52);

/*
 * El alto del logo y el aire que lo rodea, en un solo sitio porque de ellos sale
 * DÓNDE se colocan los controles.
 *
 * La capa de controles no cubre la banda entera —si lo hiciera se centraría
 * entre el logo y el lema, un pelo por debajo del logo—: cubre exactamente la
 * línea del logo, así que el ☰, el selector y la campana quedan centrados sobre
 * ÉL. El lema sigue colgando debajo, dentro de la banda, sin tirar de nadie.
 */
/*
 * LA LÍNEA DEL LOGO ES LA MEDIDA FIJA, y el aire es lo que sobre.
 *
 * De estos 55 puntos cuelga toda la alineación del encabezado: es el alto de la
 * capa de controles, así que su mitad —27,5— es donde caen el centro del logo,
 * el del ☰, el del selector y el de la campana. Mientras la línea no cambie,
 * nada de eso se mueve.
 *
 * Por eso el logo ha podido ir creciendo —31, 33, 35 y ahora 36— sin tocar a
 * nadie: no se le suma alto al encabezado, se le quita al aire que lo rodea, y
 * ese reparto se calcula aquí en vez de escribirse a mano.
 */
const LINEA_DEL_LOGO = scale(55);
const ALTO_DEL_LOGO = scale(36);
const AIRE_DE_LA_MARCA = (LINEA_DEL_LOGO - ALTO_DEL_LOGO) / 2;

interface HeaderProps {
  onMenuPress?: () => void;
  onBackPress?: () => void;
  transparent?: boolean;
  /**
   * La marca en el centro: el logo centrado en la pantalla y el lema debajo.
   *
   * Solo lo pide el Home, que es la portada. En WeeTalk y en Notificaciones el
   * encabezado sigue exactamente igual —logo a la izquierda, junto al ☰—, así
   * que este cambio no se cuela en pantallas que no lo pidieron.
   *
   * Centrado DE VERDAD: el logo no vive en la fila de los controles, sino en su
   * propia fila a todo lo ancho. Así el ☰ y el selector Real/Weë no pueden
   * correrlo, que es lo que pasaría si compartieran línea.
   */
  conMarca?: boolean;
  /**
   * LA CABECERA DE LA PORTADA (rediseño del 2026-11-15): ☰ · logo · buscar ·
   * notificaciones · avatar.
   *
   * Solo la pide el Home. Es una VARIANTE: el resto de pantallas que montan
   * este encabezado no la piden y siguen exactamente igual. Con ella:
   *
   *  · el logo va a la izquierda, junto al ☰, y sin eslogan (el eslogan se
   *    queda en la landing y en el título de la pestaña);
   *  · a la derecha van la lupa, la campana y el avatar, que abren las mismas
   *    pantallas de siempre —Buscar, Notificaciones y el perfil—. Navegar lo
   *    hace quien monta la cabecera, que es quien conoce su pila;
   *  · el selector Real/Weë no se pinta aquí: vive en el menú ☰ y en la barra
   *    lateral, con la misma lógica de cambio de perfil y de tema;
   *  · la campana no lleva punto de no leídas (decisión del dueño);
   *  · sin sesión no hay campana ni avatar: queda la lupa y el botón de entrar.
   */
  portada?: boolean;
  onSearchPress?: () => void;
  onNotificationsPress?: () => void;
}

const Header: React.FC<HeaderProps> = ({ onMenuPress, onBackPress, transparent, conMarca, portada, onSearchPress, onNotificationsPress }) => {
  const { theme, setThemeMode } = useTheme();
  const t = useT();
  const { user } = useAuth();
  const { userProfile, hasWeeProfile, activeProfileType, switchIdentity, weeProfile } = useUserProfile();
  /*
   * LA HOJA DE ALTER EGOS (2026-11-23). La mitad Weë de la píldora dice «avatar + nombre ▾» del alter ego de turno; tocarla
   * cuando ya está puesta abre la hoja «Cambiar de cara» con todos. Un punto rojo en la píldora si algún personaje que no
   * está puesto tiene avisos. El gesto izquierda/derecha no cambia: alterna con el último alter ego usado.
   */
  const [hojaDeCaras, setHojaDeCaras] = useState(false);
  const avisosDeLosPersonajes = useAvisosDeLosPersonajes();
  const otraCaraConAvisos = Object.entries(avisosDeLosPersonajes).some(([id, aviso]) => id !== userProfile?.uid && avisoSinLeer(aviso));
  /*
   * ESCRITORIO SIN DUPLICADOS (coordinación UX, 2026-11-28; propuesta C5, captura d1440-02). A partir de 1024 la barra
   * lateral ya es el menú, lleva el logo y tu cara, y la columna derecha lleva el buscador: en la portada la cabecera
   * central deja solo la campana. En el móvil no cambia nada.
   */
  const { isDesktop } = useResponsive();
  const portadaDeEscritorio = !!portada && isDesktop;
  /* El ancho manda sobre cuánto puede ocupar la marca: se recalcula al girar. */
  const { width: anchoDePantalla } = useWindowDimensions();
  const conSelectorDeIdentidad = !!user && hasWeeProfile;
  /* Demo (docs/WEE-DEMO.md): con la sesión abierta, se precargan las imágenes de la demo una sola vez. */
  useEffect(() => {
    if (user && process.env.EXPO_PUBLIC_DEMO_MEDIOS) void precargarDemo();
  }, [user]);
  const anchoDeLaMarca = Math.max(
    scale(64),
    anchoDePantalla - (conSelectorDeIdentidad ? ANCHO_CON_SELECTOR : ANCHO_SIN_SELECTOR) * 2
  );

  /*
   * Ir a una identidad CONCRETA, no "a la otra".
   *
   * `switchIdentity` alterna, y como solo hay dos estados alternar desde el que
   * no eres siempre cae en el que pides. Lo que no puede salir de ahí es el
   * TEMA: antes se calculaba con `activeProfileType`, y en dos cambios seguidos
   * ese valor todavía era el viejo, así que la aplicación acababa en Perfil Weë
   * con el tema claro. El tema sale del destino, que es lo único que se sabe
   * seguro en ese momento.
   */
  const irAIdentidad = useCallback((destino: 'real' | 'hidi') => {
    switchIdentity();
    setThemeMode(destino === 'hidi' ? 'dark' : 'light');
  }, [switchIdentity, setThemeMode]);

  const handleSwitchIdentity = () => {
    // Real <-> Perfil Weë
    irAIdentidad(activeProfileType === 'real' ? 'hidi' : 'real');
  };

  /*
   * ─── El selector de identidad, ahora con las dos opciones a la vista ──────
   *
   * Antes era un botón que decía dónde estabas y había que adivinar que se
   * tocaba para ir al otro sitio. Ahora se ven las dos y se toca la que quieres:
   * la pregunta "¿y cómo vuelvo?" desaparece sola.
   *
   * LO QUE HACE NO CAMBIÓ NI UNA LÍNEA. Tocar el lado apagado llama al mismo
   * `handleSwitchIdentity` de siempre —el mismo `switchIdentity`, el mismo
   * `setThemeMode`—, y tocar el lado encendido no hace nada, porque ya estás
   * ahí. Solo hay dos estados, así que alternar desde el apagado siempre cae en
   * el que se ha tocado.
   *
   * El modo Biz se queda como estaba, con su pastilla morada: no existe un paso
   * de Biz a Perfil Weë y esta fase no es para inventarlo.
   */
  /*
   * Un toque, un cambio.
   *
   * Dos toques seguidos en el mismo lado durante la transición pedirían el mismo
   * destino dos veces y el segundo desharía el primero. Se recuerda lo pedido y
   * se ignora si se repite; en cuanto la identidad llega, se olvida.
   *
   * Se guarda el DESTINO, no un temporizador: así tocar "Weë" y arrepentirse
   * volviendo a "Real" al instante sigue funcionando —son destinos distintos—,
   * que es justo lo que un bloqueo por tiempo se habría comido.
   */
  const identidadPedida = useRef<'real' | 'hidi' | null>(null);

  useEffect(() => {
    if (identidadPedida.current === activeProfileType) identidadPedida.current = null;
  }, [activeProfileType]);

  /*
   * Dónde estás A EFECTOS DE ELEGIR: lo último pedido si todavía está en
   * camino, y si no, la identidad de verdad.
   *
   * Sin esto, tocar "Weë" y arrepentirse al instante no funcionaba: en el
   * segundo toque `activeProfileType` seguía siendo `real` —el cambio aún no
   * había llegado—, así que pedir `real` parecía pedir donde ya estabas y se
   * descartaba. Se quedaba en Perfil Weë habiendo tocado Real el último.
   */
  const elegirIdentidad = useCallback((destino: 'real' | 'hidi') => {
    const efectiva = identidadPedida.current ?? activeProfileType;
    if (efectiva === destino) return;
    identidadPedida.current = destino;
    irAIdentidad(destino);
  }, [activeProfileType, irAIdentidad]);

  /*
   * ─── Y TAMBIÉN SE CAMBIA DESLIZANDO ───────────────────────────────────────
   *
   * La píldora se lee como un interruptor de dos posiciones, `[ Real ][ Weë ]`,
   * y a un interruptor se le empuja HACIA el lado que se quiere. Deslizar hacia
   * la derecha pide Weë, que es la mitad derecha; hacia la izquierda pide Real,
   * que es la izquierda. El dedo va donde va la selección.
   *
   * Esto NO es el convenio de un carrusel —donde deslizar a la izquierda trae
   * lo que está a la derecha—, y la distinción costó averiguarla: con el
   * convenio de carrusel, todo gesto pedía la identidad que ya estaba puesta y
   * parecía que el deslizamiento no funcionaba.
   *
   * ─── Cómo se llegó hasta aquí ───────────────────────────────────────────────
   *
   * Seis intentos no funcionaron en el teléfono, y conviene dejarlos escritos
   * para que nadie los repita:
   *
   *  1. `PanResponder` en el contenedor.
   *  2. Toques crudos (`onTouchStart`/`onTouchMove`) en el contenedor.
   *  3. El contenedor como único responder, con la mitad tocada deducida de
   *     `locationX`. Además rompió el TOQUE: `locationX` es relativo a la vista
   *     TOCADA, no al contenedor.
   *  4. Toques crudos en la propia mitad (`Pressable` con `onTouchMove`).
   *  5. Negociación del responder en captura desde el contenedor, y
   *     `onPressMove` + `touchHistory`.
   *
   * Los cinco compartían causa: el reconocimiento vivía en JavaScript y
   * dependía de que los eventos de MOVIMIENTO llegaran hasta un manejador de
   * JS, y en este aparato no llegan. El toque sí, y por eso funcionaba.
   *
   *  6. Gesture Handler, que reconoce el arrastre en código nativo desde los
   *     `MotionEvent` de Android: esa parte sí funciona. Pero se preguntaba por
   *     el recorrido en `onStart`, y ahí vale CERO, porque
   *     `PanGestureHandler.activate()` llama a `resetProgress()` y reinicia su
   *     `translationX` desde el punto de activación.
   *
   * ─── Lo que se hace ───────────────────────────────────────────────────────
   *
   * El reconocimiento lo hace Gesture Handler en nativo, y el origen del gesto
   * se apunta AQUÍ, en coordenadas absolutas de pantalla, midiendo el recorrido
   * siempre contra él. Así el umbral es el recorrido real del dedo y no depende
   * de dónde ponga el reconocedor su cero.
   *
   *  · al posar el dedo se guarda el origen;
   *  · en cada aviso con movimiento —`onStart`, `onUpdate` y los avisos crudos
   *    `onTouchesMove`— se mide contra ese origen y se aplica la regla. Son tres
   *    puertas a la MISMA máquina, que decide como mucho una vez por gesto: si
   *    una no llega, sirve la siguiente, y no hay forma de decidir dos veces;
   *  · un arrastre vertical no activa el gesto —`activeOffsetX` es la única vía
   *    de activación, porque al fijarlo Gesture Handler pone `minDist` a
   *    infinito— y, aunque lo activara, la regla pide más ancho que alto;
   *  · y el toque de cada mitad sigue siendo el de siempre: si hubo
   *    deslizamiento se consume, y si no, manda la mitad tocada.
   */
  const RECORRIDO_DEL_GESTO = 18;
  /*
   * Hacia la derecha, Weë; hacia la izquierda, Real. El identificador guardado
   * del Perfil Weë es el heredado —lleva uid, reglas y publicaciones detrás— y
   * no se renombra: lo que se lee en pantalla es "Weë".
   */
  const identidadDelGesto = (direccion: DireccionDelGesto) => (direccion === 'izquierda' ? 'real' : 'hidi');

  /*
   * Una máquina para las dos mitades, creada una sola vez: un gesto que
   * empieza en Real y acaba sobre Weë es el mismo gesto. Avisa por una
   * referencia porque `elegirIdentidad` cambia con la identidad puesta.
   */
  const alDeslizar = useRef<(direccion: DireccionDelGesto) => void>(() => {});
  alDeslizar.current = (direccion) => elegirIdentidad(identidadDelGesto(direccion));
  const maquinaRef = useRef<ReturnType<typeof maquinaDeLaPildora> | null>(null);
  if (!maquinaRef.current) {
    maquinaRef.current = maquinaDeLaPildora(RECORRIDO_DEL_GESTO, (direccion) => alDeslizar.current(direccion));
  }
  const maquina = maquinaRef.current;
  const dedoDelGesto = (evento: any) => evento?.allTouches?.[0] ?? evento?.changedTouches?.[0];

  /*
   * El gesto, montado una sola vez.
   *
   *  · `activeOffsetX`: no se activa hasta que el dedo ha recorrido 18 puntos
   *    a lo ancho. Un toque no recorre nada, así que nunca lo despierta.
   *  · sin `activeOffsetY` ni `minDist` propios: al fijar `activeOffsetX`,
   *    Gesture Handler pone `minDist` a infinito, y con eso lo ancho es la
   *    ÚNICA vía de activación. Un arrastre vertical no lo activa.
   *  · `shouldCancelWhenOutside(false)`: la píldora mide unos 90 puntos, así
   *    que el dedo se sale de ella a media pasada; el gesto no se cancela.
   *  · `runOnJS(true)`: aquí no hay Reanimated, y los avisos tienen que llegar
   *    al hilo de JavaScript para poder cambiar de identidad.
   */
  const gestoDeLaPildora = useMemo(() => Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-RECORRIDO_DEL_GESTO, RECORRIDO_DEL_GESTO])
    .shouldCancelWhenOutside(false)
    .onTouchesDown((evento) => { const d = dedoDelGesto(evento); if (d) maquina.alEmpezarElGesto(d.absoluteX, d.absoluteY); })
    .onTouchesMove((evento) => { const d = dedoDelGesto(evento); if (d) maquina.alSeguirElDedo(d.absoluteX, d.absoluteY); })
    .onBegin((evento) => maquina.alEmpezarElGesto(evento.absoluteX, evento.absoluteY))
    .onStart((evento) => maquina.alSeguirElDedo(evento.absoluteX, evento.absoluteY))
    .onUpdate((evento) => maquina.alSeguirElDedo(evento.absoluteX, evento.absoluteY)),
  [maquina, RECORRIDO_DEL_GESTO]);

  /*
   * El toque de cada mitad, el de siempre. La única pregunta delante: si este
   * mismo gesto ya fue un deslizamiento, el toque se consume. En el teléfono
   * ni siquiera llega —al activarse, Gesture Handler cancela los toques de
   * React Native—, pero la máquina lo cubre igual, que es lo que hace que la
   * regla no dependa de la plataforma.
   */
  const tocarMitad = (destino: 'real' | 'hidi') => {
    if (!maquina.alTocar()) return;
    /* La mitad Weë ya puesta abre la lista de alter egos; la otra mitad cambia, como siempre. */
    if (destino === 'hidi' && (identidadPedida.current ?? activeProfileType) === 'hidi') {
      setHojaDeCaras(true);
      return;
    }
    elegirIdentidad(destino);
  };
  const { triggerScrollToTop } = useScroll();
  const insets = useSafeAreaInsets();
  const dir = useDireccion();
  const navigation = useNavigation<any>();

  /*
   * Aquí vivía el contador de notificaciones sin leer, que solo servía para
   * pintar el aviso de la campana. La campana se fue a la barra inferior y el
   * contador con ella: el servicio que lo publica no se ha tocado, sigue en su
   * sitio y con los mismos suscriptores.
   */

  const handleLogoPress = () => {
    triggerScrollToTop();
    // Navigate to Home tab → Landing screen (root)
    try {
      // Try to go to the tab first
      const tabNav = navigation.getParent();
      if (tabNav) {
        (tabNav as any).navigate('Home', { screen: 'Landing' });
      } else {
        navigation.navigate('Home' as never);
      }
    } catch {
      navigation.navigate('Home' as never);
    }
  };

  const handleLoginPress = () => {
    // Navigate to login screen
    const parent = navigation.getParent()?.getParent();
    if (parent) {
      parent.navigate('Login');
    }
  };

  const textColor = transparent ? 'white' : theme.colors.text;

  return (
    <>
      <StatusBar
        backgroundColor={transparent ? 'transparent' : theme.colors.background}
        barStyle={transparent ? 'light-content' : (theme.dark ? 'light-content' : 'dark-content')}
        translucent={transparent}
      />
      <View style={[styles.container, {
        backgroundColor: transparent ? 'transparent' : theme.colors.background,
        paddingTop: insets.top,
        borderBottomColor: transparent ? 'transparent' : theme.colors.border,
        borderBottomWidth: transparent ? 0 : scale(0.5),
      }]}>
      {/*
        LA BANDA, YA DENTRO DEL ÁREA SEGURA.

        Este envoltorio existe por una razón concreta: el hueco de la barra de
        estado es `paddingTop` DEL CONTENEDOR, y a una capa absoluta con
        `top: 0` no se le puede confiar que lo respete —Yoga y CSS no colocan
        igual a los hijos absolutos frente al relleno del padre, y en el
        teléfono los controles acababan pegados a la hora y a la batería
        mientras el logo sí bajaba—.

        Con la banda, `top: 0` es el borde de la banda, y la banda empieza donde
        acaba el hueco del sistema. Deja de haber nada que interpretar: ni
        desplazamientos negativos, ni offsets a mano, ni un número que funcione
        en un teléfono y no en otro.
      */}
      <View style={conMarca ? styles.banda : undefined}>
        <View style={[styles.content, conMarca && styles.contentConMarca, portada && styles.filaDePortada]} pointerEvents="box-none">
          {/*
            CABEZAL A (decisión del dueño, 2026-11-29): en la portada el logo va CENTRADO de verdad, en su propia capa a
            todo lo ancho, para que la cara de la izquierda y la lupa y la campana de la derecha no puedan correrlo. Sin
            eslogan (el eslogan se queda en la landing y en el título de la pestaña). Tocarlo sube al principio.
          */}
          {portada && !portadaDeEscritorio ? (
            <View style={styles.capaDelLogo} pointerEvents="box-none">
              <TouchableOpacity onPress={handleLogoPress} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('home.logoHome')}>
                <Image
                  source={(transparent || activeProfileType === 'hidi') ? require('../assets/images/weelogo-dark.png') : require('../assets/images/weelogo.png')}
                  style={styles.logoDePortadaCentrado}
                  contentFit="contain"
                  priority="high"
                  cachePolicy="memory-disk"
                />
              </TouchableOpacity>
            </View>
          ) : null}
          <View style={[styles.leftSection, portada && styles.izquierdaDePortada]}>
            {/* Back or hamburger menu */}
            {portada && user && onMenuPress && !portadaDeEscritorio ? (
              /*
                TU CARA ABRE EL ☰ (cabezal A, 2026-11-29). Es el único menú, y empieza por tu cara y «Cambiar a…»: la foto
                dice quién eres ahora mismo (círculo = Perfil Real, cuadrado = Perfil Weë) y la insignia ☰ dice que se
                toca para abrir el menú. Sin sesión no hay cara: queda el ☰ de siempre.
              */
              <TouchableOpacity onPress={onMenuPress} activeOpacity={0.7} style={styles.caraDelMenu} accessibilityRole="button" accessibilityLabel={t('home.openMenu')}>
                <View style={[styles.aroDelAvatar, activeProfileType === 'hidi' && styles.aroCuadrado, { borderColor: MARCA.primario }]}>
                  <AvatarDisplay
                    size={scale(30)}
                    avatarType={userProfile?.avatarType || 'predefined'}
                    avatarId={userProfile?.avatarId || 'male'}
                    photoURL={typeof userProfile?.photoURL === 'string' ? userProfile.photoURL : undefined}
                    photoURLThumbnail={typeof userProfile?.photoURLThumbnail === 'string' ? userProfile.photoURLThumbnail : undefined}
                    backgroundColor={theme.colors.accent}
                  />
                </View>
                <View style={[styles.insigniaDelMenu, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
                  <Ionicons name="menu" size={scale(11)} color={textColor} />
                </View>
              </TouchableOpacity>
            ) : onBackPress ? (
              <TouchableOpacity onPress={onBackPress} activeOpacity={0.7} style={styles.menuButton} accessibilityRole="button" accessibilityLabel={t('common.back')}>
                {isWeb ? (
                  <Text style={[{ fontSize: 20, color: textColor }, dir.espejo]}>←</Text>
                ) : (
                  <IconoDireccional name="arrow-back" size={scale(23)} color={textColor} />
                )}
              </TouchableOpacity>
            ) : onMenuPress && !portadaDeEscritorio ? (
              <TouchableOpacity onPress={onMenuPress} activeOpacity={0.7} style={styles.menuButton} accessibilityRole="button" accessibilityLabel={t('home.openMenu')}>
                {isWeb ? (
                  <Text style={{ fontSize: 20, color: textColor }}>☰</Text>
                ) : (
                  <Ionicons name="menu-outline" size={scale(23)} color={textColor} />
                )}
              </TouchableOpacity>
            ) : null}

            {/* App | Creator: solo en la web. */}
            {isWeb && <SelectorDeVersion puesta="app" corta />}

            {/* Logo, cuando comparte línea con los controles (todo menos el Home) */}
            {!conMarca && !portada && (
              <TouchableOpacity onPress={handleLogoPress} activeOpacity={0.7} style={styles.logoContainer} accessibilityRole="button" accessibilityLabel={t('home.logoHome')}>
                <Image
                  source={(transparent || activeProfileType === 'hidi') ? require('../assets/images/weelogo-dark.png') : require('../assets/images/weelogo.png')}
                  style={styles.weeLogo}
                  contentFit="contain"
                  priority="high"
                  cachePolicy="memory-disk"
                />
              </TouchableOpacity>
            )}
          </View>

          {/* Actions */}
          <View style={[styles.actions, portada && styles.derechaDePortada]}>
            {/*
              Los Credits ya no viven aquí: se mudaron al menú ☰, debajo de los
              dos perfiles, que es donde está el resto de lo que es "tu cuenta".
              El saldo sale del mismo sitio de siempre (useWallet) y se toca en
              el mismo sitio de siempre (CreditStore); lo único que cambió es
              dónde se ve. El encabezado queda con ☰, la marca, el perfil y la
              campana.
            */}
            {/* Cambiar de identidad: visible si tiene Perfil Weë. */}
            {/*
              LA PORTADA: buscar, notificaciones y tú. Tres botones del mismo
              tamaño, con sitio para el dedo, y ninguno relleno: el único color
              de la cabecera es el del logo.
            */}
            {portada && (
              <>
                {!portadaDeEscritorio && (
                <TouchableOpacity onPress={onSearchPress} activeOpacity={0.7} style={styles.botonDePortada} accessibilityRole="button" accessibilityLabel={t('home.search')}>
                  <Ionicons name="search-outline" size={scale(22)} color={textColor} />
                </TouchableOpacity>
                )}
                {/* La campana, la misma pieza que la banda de pestañas pinta en escritorio. Tu cara ya no va aquí: abre el ☰ a la izquierda. */}
                {user && <CampanaDePortada onPress={onNotificationsPress} />}
              </>
            )}
            {user && hasWeeProfile && !portada && (
              (
                /* El deslizamiento se reconoce aquí, en código nativo; el toque sigue siendo de cada mitad. */
                <GestureDetector gesture={gestoDeLaPildora}>
                <View
                  style={[styles.selector, {
                    backgroundColor: transparent ? 'rgba(255,255,255,0.15)' : theme.colors.surface,
                    borderColor: transparent ? 'rgba(255,255,255,0.3)' : theme.colors.border,
                  }]}
                >
                  {([
                    /* La etiqueta corta es marca; el nombre largo, que solo lo
                       oye el lector de pantalla, viene del diccionario. */
                    { id: 'real' as const, etiqueta: 'Real', clave: 'menu.realProfile' },
                    { id: 'hidi' as const, etiqueta: 'Weë', clave: 'menu.weeProfile' },
                  ]).map((opcion) => {
                    const puesta = activeProfileType === opcion.id;
                    return (
                      /*
                        Cada mitad es el mismo botón de siempre. No escucha
                        movimientos ni negocia nada: si el gesto se activa, sus
                        toques los cancela Gesture Handler por debajo.
                      */
                      <Pressable
                        key={opcion.id}
                        onPress={() => tocarMitad(opcion.id)}
                        /* La pastilla es baja a propósito; el dedo la alcanza por fuera. */
                        hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: puesta }}
                        aria-selected={puesta}
                        accessibilityLabel={opcion.id === 'hidi' && weeProfile?.displayName
                          ? (puesta ? t('menu.profileActive', { perfil: weeProfile.displayName }) : t('alterEgo.switchTo', { nombre: weeProfile.displayName }))
                          : t(puesta ? 'menu.profileActive' : 'menu.switchToProfile', { perfil: t(opcion.clave) })}
                        accessibilityHint={opcion.id === 'hidi' && puesta ? t('alterEgo.switchFace') : undefined}
                        /* El atenuado del dedo encima, como lo daba la pastilla; la puesta no se atenúa. */
                        style={({ pressed }) => [
                          styles.selectorSegmento,
                          puesta && { backgroundColor: theme.colors.accent },
                          pressed && !puesta && styles.selectorSegmentoPulsado,
                        ]}
                      >
                        {/* El perfil puesto lleva el degradado de marca (2026-11-05); el otro sigue neutro. */}
                        {puesta && <RellenoDeMarca radio={BORDER_RADIUS.full} />}
                        {opcion.id === 'hidi' && weeProfile ? (
                          /* La mitad Weë: el avatar CUADRADO del alter ego de turno, su nombre (contenido, no se traduce) y ▾. */
                          <View style={styles.selectorAlterEgo}>
                            <AvatarDisplay
                              size={scale(16)}
                              cuadrado
                              avatarType={weeProfile.avatarType || 'predefined'}
                              avatarId={weeProfile.avatarId || 'ghost'}
                              photoURL={typeof weeProfile.photoURL === 'string' ? weeProfile.photoURL : undefined}
                              photoURLThumbnail={typeof weeProfile.photoURLThumbnail === 'string' ? weeProfile.photoURLThumbnail : undefined}
                              backgroundColor={theme.colors.accent}
                            />
                            <Text
                              style={[styles.selectorTexto, styles.selectorNombre, {
                                color: puesta ? '#1F2937' : (transparent ? 'rgba(255,255,255,0.75)' : theme.colors.textSecondary),
                                fontWeight: puesta ? FONT_WEIGHT.semibold : FONT_WEIGHT.medium,
                              }]}
                              numberOfLines={1}
                            >
                              {weeProfile.displayName || opcion.etiqueta}
                            </Text>
                            <Ionicons name="chevron-down" size={scale(11)} color={puesta ? '#1F2937' : theme.colors.textSecondary} />
                          </View>
                        ) : (
                        <Text
                          style={[styles.selectorTexto, {
                            color: puesta ? '#1F2937' : (transparent ? 'rgba(255,255,255,0.75)' : theme.colors.textSecondary),
                            /* 600 el puesto, 500 el otro: es un control, no un título. */
                            fontWeight: puesta ? FONT_WEIGHT.semibold : FONT_WEIGHT.medium,
                          }]}
                          numberOfLines={1}
                        >
                          {opcion.etiqueta}
                        </Text>
                        )}
                        {opcion.id === 'hidi' && otraCaraConAvisos ? <View style={[styles.puntoDeLaPildora, { borderColor: theme.colors.background }]} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
                </GestureDetector>
              )
            )}
            {user && hasWeeProfile && <HojaDeAlterEgos visible={hojaDeCaras} onClose={() => setHojaDeCaras(false)} />}

            {/*
              La campana se fue al pie de la aplicación (fase 2E-77).
              Notificaciones es ahora el quinto destino de la barra inferior,
              junto a Inicio, Buscar, Crear y WeeTalk, y se llega a la MISMA
              pantalla de siempre. Aquí no queda ni el icono ni su hueco: con
              sesión, a la derecha solo está el selector de identidad.
            */}
            {!user && (
              // Sin sesión: el botón de entrar, como siempre
              <TouchableOpacity
                style={[styles.loginButton, { backgroundColor: theme.colors.accent }]}
                onPress={handleLoginPress}
                activeOpacity={0.7}
              >
                <RellenoDeMarca radio={BORDER_RADIUS.md} />
                <Text style={styles.loginButtonText}>{t('menu.signIn')}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/*
          LA MARCA, EN EL CENTRO DE LA PANTALLA.

          A todo lo ancho y centrada. Es la única forma de que el centro del logo
          coincida de verdad con el centro de la pantalla: si compartiera línea
          con el ☰ y el selector, quedaría centrado en el hueco que le dejan, y
          ese hueco se mueve cada vez que el selector cambia de ancho o aparece
          la campana con aviso.

          Y es lo que MIDE la banda del encabezado: los controles se colocan
          encima —`contentConMarca`, pegados a los bordes y centrados en esa
          misma banda—, así que el ☰ y el selector quedan a la altura del bloque
          de la marca en vez de en una fila aparte por encima. Nada de esto
          depende del ancho de la pantalla: no hay medidas fijas ni huecos
          reservados, solo dos capas del mismo alto.

          `box-none` es lo que deja pasar el dedo: la fila ocupa todo el ancho
          pero solo el logo y su firma reciben el toque; a los lados, el ☰ y el
          selector siguen respondiendo como si nada estuviera encima.

          El logo hace lo de siempre al tocarlo —subir al principio del Home—:
          es el mismo `handleLogoPress`, no una copia.
        */}
        {conMarca && (
          <View style={[styles.marca, { maxWidth: anchoDeLaMarca }]} pointerEvents="box-none">
            <TouchableOpacity onPress={handleLogoPress} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('home.logoHome')}>
              <Image
                source={(transparent || activeProfileType === 'hidi') ? require('../assets/images/weelogo-dark.png') : require('../assets/images/weelogo.png')}
                style={styles.weeLogo}
                contentFit="contain"
                priority="high"
                cachePolicy="memory-disk"
              />
            </TouchableOpacity>
            <Text
              style={[styles.lema, { color: transparent ? 'rgba(255,255,255,0.65)' : theme.colors.textSecondary }]}
              numberOfLines={1}
              adjustsFontSizeToFit={!isWeb}
            >
              {/* La firma de marca: el eslogan de Weë en la lengua de la interfaz (decisión del dueño, 2026-11-04). */}
              {t('nav.brandSlogan')}
            </Text>
          </View>
        )}
      </View>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: scale(0.5),
  },
  /*
   * La banda: todo el encabezado del Home vive aquí dentro, ya por debajo del
   * hueco de la barra de estado. Es quien da el marco de referencia a la capa
   * de controles, y su alto es el del bloque de la marca —el único hijo en
   * flujo—, así que la altura del encabezado sale de lo que hay, no de un
   * número escrito a mano.
   */
  banda: {
    position: 'relative',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  /*
   * En el Home esta fila solo lleva controles, y se pone SOBRE la marca en vez
   * de en una fila aparte por encima: se pega al alto del contenedor —dentro del
   * hueco de la barra de estado, que es padding suyo— y centra lo suyo ahí. Así
   * el ☰ queda a la izquierda, el selector a la derecha y los dos a la altura
   * del logo, sin que ninguno de los tres empuje a los otros: el logo sigue
   * centrado respecto a la pantalla y no respecto al hueco que le dejen.
   *
   * El alto es el de la LÍNEA DEL LOGO, no el de la banda entera: cubriendo la
   * banda, los controles se centrarían entre el logo y el lema y quedarían un
   * pelo por debajo del logo. Al ceñirse a su línea, los centros coinciden.
   *
   * `zIndex` porque la marca se dibuja después: sin él quedaría por encima de
   * los controles.
   */
  contentConMarca: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: LINEA_DEL_LOGO,
    paddingVertical: 0,
    zIndex: 1,
  },
  /*
   * El logo y su firma. `gap` pequeño a propósito: el lema tiene que leerse como
   * parte del logo, no como una frase que va debajo.
   *
   * Su alto es el del encabezado entero, así que el aire de arriba y el de abajo
   * son el mismo: es lo que deja la banda centrada respecto a los controles.
   */
  marca: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: scale(3),
    paddingHorizontal: SPACING.md,
    paddingVertical: AIRE_DE_LA_MARCA,
  },
  lema: {
    fontSize: scale(10),
    fontWeight: FONT_WEIGHT.regular,
    letterSpacing: scale(0.2),
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(0),
  },
  /* Solo en la portada: deja encoger el logo antes que empujar los controles de la derecha fuera de la pantalla. */
  izquierdaDePortada: {
    flexShrink: 1,
    minWidth: 0,
  },
  derechaDePortada: {
    flexShrink: 0,
    gap: scale(2),
  },
  menuButton: {
    padding: SPACING.xs,
    marginRight: scale(2),
  },
  logoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  /* Lupa, campana y avatar: 40 de lado, que con la separación de la fila da sitio de sobra al dedo. */
  botonDePortada: {
    width: scale(40),
    height: scale(40),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: scale(20),
  },
  aroDelAvatar: {
    borderWidth: 2,
    borderRadius: scale(19),
    padding: 1,
    overflow: 'hidden',
  },
  /* El Perfil Weë se reconoce por la forma: su cara va en cuadrado redondeado, como en el ☰. */
  aroCuadrado: {
    borderRadius: scale(11),
  },
  /* CABEZAL A: la fila de la portada mide 52 (40 de botón + 6 arriba y abajo); con las pestañas, 96 → 44 al recogerse. */
  filaDePortada: {
    paddingVertical: scale(6),
  },
  capaDelLogo: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoDePortadaCentrado: {
    height: scale(28),
    width: scale(96),
  },
  /* Tu cara (abre el ☰): 40 de toque, con la insignia ☰ abajo a la derecha. */
  caraDelMenu: {
    width: scale(40),
    height: scale(40),
    alignItems: 'center',
    justifyContent: 'center',
  },
  insigniaDelMenu: {
    position: 'absolute',
    end: -1,
    bottom: 1,
    width: scale(17),
    height: scale(17),
    borderRadius: scale(9),
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    height: scale(32),
    width: scale(32),
  },
  /*
   * El logo. Un punto más pequeño que antes —101×36 pasó a 88×31— para que la
   * marca y el selector de identidad quepan en la misma banda en un teléfono de
   * 375 sin rozarse. `maxWidth` deja que se ciña todavía más en pantallas muy
   * estrechas: `contentFit="contain"` conserva la proporción.
   */
  /*
   * El ancho acompaña al alto para que la caja no apriete al dibujo: manda el
   * alto —la proporción del logo es más estrecha que la caja— y `contain` hace
   * el resto. La marca sigue midiendo lo que mide el lema, que es más ancho,
   * así que por los lados no cambia nada.
   */
  weeLogo: {
    height: ALTO_DEL_LOGO,
    width: scale(102),
    maxWidth: '100%',
  },
  logoText: {
    fontSize: FONT_SIZE.xl,
    fontWeight: FONT_WEIGHT.bold,
    letterSpacing: -1,
  },
  /*
   * El lado derecho del encabezado. Desde que la campana se fue a la barra
   * inferior aquí hay UN control —el selector de identidad, o el botón de
   * entrar cuando no hay sesión—, así que la separación ya no separa nada; se
   * queda por si algún día vuelve a haber dos.
   */
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  switchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(4),
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
  },
  /*
   * ─── La pastilla de dos mitades ───────────────────────────────────────────
   *
   * Una sola cápsula que contiene las dos: el fondo claro es el carril y el
   * amarillo se mueve dentro. Los dos puntos delicados son el `padding: 2` —sin
   * él el segmento encendido pisa el borde y se ve sucio— y el radio interior,
   * que tiene que ser algo menor que el exterior para que las curvas encajen.
   */
  selector: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: scale(2),
    borderRadius: BORDER_RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  /* Cada mitad de la píldora. 36 en vez de 44: sigue leyéndose "Real" y "Weë" entero. */
  selectorSegmento: {
    minWidth: scale(36),
    paddingHorizontal: SPACING.xs,
    paddingVertical: scale(5),
    borderRadius: BORDER_RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* El atenuado del dedo encima: lo mismo que daba `activeOpacity` en la pastilla. */
  selectorSegmentoPulsado: {
    opacity: 0.7,
  },
  selectorTexto: {
    fontSize: FONT_SIZE.xs,
  },
  /* La mitad Weë con alter ego: avatar, nombre y ▾ en fila; el nombre se corta con puntos antes de empujar nada. */
  selectorAlterEgo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(4),
    maxWidth: scale(96),
  },
  selectorNombre: {
    flexShrink: 1,
  },
  puntoDeLaPildora: {
    position: 'absolute',
    top: -1,
    end: -1,
    width: scale(9),
    height: scale(9),
    borderRadius: scale(5),
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
  },
  switchButtonText: {
    fontSize: FONT_SIZE.xs,
    fontWeight: FONT_WEIGHT.semibold,
  },
  loginButton: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: BORDER_RADIUS.md,
  },
  loginButtonText: {
    color: '#1F2937',
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.medium,
  },
});

export default Header;

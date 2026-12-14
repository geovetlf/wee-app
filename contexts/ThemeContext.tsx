import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { Appearance, ColorSchemeName, Animated, Easing, StyleSheet, Platform, StatusBar } from 'react-native';
import * as NavigationBar from 'expo-navigation-bar';
import { MARCA, ACENTO } from '../constants/marca';
import { FamiliaDeTextoContext } from './FamiliaDeTextoContext';

/*
 * Dos temas y el del sistema. Hubo un tercero —morado— que se encendía con el
 * Perfil Biz; esa identidad se eliminó y el tema se fue con ella.
 */
export type ThemeMode = 'system' | 'light' | 'dark';

export interface Theme {
  dark: boolean;
  colors: {
    primary: string;
    background: string;
    surface: string;
    card: string;
    text: string;
    textSecondary: string;
    border: string;
    accent: string;
    accentLight: string;
    accentDark: string;
    /** Punta clara del acento (amarillo dorado). */
    primaryLight: string;
    /** Punta honda del acento (naranja profundo). */
    primaryDark: string;
    /** Iconos y etiquetas de la navegación activa. */
    activeColor: string;
    /** Texto encima del acento o del degradado de marca. */
    onPrimary: string;
    /** Extremos del degradado de marca (el degradado completo lo pinta components/GradienteDeMarca.tsx). */
    primaryGradientStart: string;
    primaryGradientEnd: string;
    /** Acento de interacción (violeta): estados activos, foco, enlaces. Nunca una acción primaria: esa es `accent`. Sale de constants/marca.ts (ACENTO). */
    interaction: string;
    /** Velo del acento de interacción para fondos suaves. */
    interactionSoft: string;
    /** Velo fuerte: el lado puesto del selector de identidad. */
    interactionStrong: string;
    /** Contorno de una tarjeta destacada con el acento de interacción. */
    interactionBorder: string;
    /** Texto encima de un relleno del acento de interacción. */
    onInteraction: string;
    like: string;
    error: string;
    glow: string;
    backdrop: string;
    success: string;
    warning: string;
  };
}

const lightTheme: Theme = {
  dark: false,
  colors: {
    /* El color de marca sale de constants/marca.ts (degradado amarillo dorado → naranja, 2026-11-05). */
    primary: MARCA.primario,
    background: '#FFFFFF',
    surface: '#F8F9FA',
    card: '#FFFFFF',
    text: '#1F2937',
    textSecondary: '#6B7280',
    border: '#E5E7EB',
    accent: MARCA.primario,
    accentLight: MARCA.primarioClaro,
    accentDark: MARCA.primarioOscuro,
    primaryLight: MARCA.primarioClaro,
    primaryDark: MARCA.primarioOscuro,
    activeColor: MARCA.activo,
    onPrimary: MARCA.sobrePrimario,
    primaryGradientStart: MARCA.degradado.colores[0],
    primaryGradientEnd: MARCA.degradado.colores[2],
    interaction: ACENTO.claro.interaccion,
    interactionSoft: ACENTO.claro.velo,
    interactionStrong: ACENTO.claro.veloFuerte,
    interactionBorder: ACENTO.claro.borde,
    onInteraction: ACENTO.claro.sobre,
    like: '#EF4444',
    error: '#EF4444',
    glow: MARCA.velo(0.15),
    backdrop: 'rgba(0, 0, 0, 0.4)',
    success: '#22C55E',
    warning: '#F59E0B',
  },
};

const darkTheme: Theme = {
  dark: true,
  colors: {
    /* El color de marca sale de constants/marca.ts (degradado amarillo dorado → naranja, 2026-11-05). */
    primary: MARCA.primario,
    background: '#0A0A0A',
    surface: '#1C1C1E',
    card: '#111111',
    text: '#FFFFFF',
    textSecondary: '#98989D',
    border: '#38383A',
    accent: MARCA.primario,
    accentLight: MARCA.primarioClaro,
    accentDark: MARCA.primarioOscuro,
    primaryLight: MARCA.primarioClaro,
    primaryDark: MARCA.primarioOscuro,
    activeColor: MARCA.activo,
    onPrimary: MARCA.sobrePrimario,
    primaryGradientStart: MARCA.degradado.colores[0],
    primaryGradientEnd: MARCA.degradado.colores[2],
    interaction: ACENTO.oscuro.interaccion,
    interactionSoft: ACENTO.oscuro.velo,
    interactionStrong: ACENTO.oscuro.veloFuerte,
    interactionBorder: ACENTO.oscuro.borde,
    onInteraction: ACENTO.oscuro.sobre,
    like: '#FF6B6B',
    error: '#FF6B6B',
    glow: MARCA.velo(0.25),
    backdrop: 'rgba(0, 0, 0, 0.7)',
    success: '#22C55E',
    warning: '#F59E0B',
  },
};

interface ThemeContextType {
  theme: Theme;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: ReactNode;
  /** El tema del primer fotograma: el de la cara con la que se cerró la app (App.tsx, utils/caraActiva.ts). */
  modoInicial?: 'light' | 'dark';
}

/*
 * ─── El cambio de tema, sin apagar la pantalla ────────────────────────────────
 *
 * Antes esto se hacía tapando la aplicación entera con una lámina OPACA —blanca
 * al ir a oscuro, `#0A0A0A` al volver a claro— puesta de golpe a opacidad 1 y
 * desvanecida durante 800 ms. De ahí venía el apagón: cambiar del Perfil Weë al
 * Real ponía literalmente una pantalla negra encima de todo durante casi un
 * segundo, y el nuevo estado "aparecía" al levantarse la lámina. No era una
 * transición; era un telón.
 *
 * Ahora no se tapa nada. La interfaz baja un punto su presencia —del 100 % al
 * 90 %—, se pinta con los colores nuevos y vuelve al 100 % en un cuarto de
 * segundo. La aplicación está visible en todo momento y en ningún fotograma hay
 * una superficie negra ni blanca por encima.
 *
 * El 90 % es a propósito poco: bajar más disimularía mejor el salto de color,
 * pero justo eso —esconder el contenido— es lo que se está corrigiendo.
 */
const DURACION_CAMBIO_DE_TEMA = 240;
const PRESENCIA_MINIMA = 0.9;

/*
 * El hilo nativo solo en iOS y Android, que es donde existe.
 *
 * En el navegador no hay módulo nativo de animación: React Native Web lo avisa
 * por consola en cada cambio de tema y cae a JavaScript de todos modos. Pedir el
 * hilo de JavaScript desde el principio hace exactamente lo mismo sin el aviso.
 */
const HILO_NATIVO = Platform.OS !== 'web';

export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children, modoInicial = 'light' }) => {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(modoInicial);
  const [systemColorScheme, setSystemColorScheme] = useState<ColorSchemeName>(Appearance.getColorScheme());

  /** Cuánto se ve la aplicación. Nunca baja de `PRESENCIA_MINIMA`, nunca llega a 0. */
  const presencia = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const subscription = Appearance.addChangeListener(({ colorScheme }) => {
      setSystemColorScheme(colorScheme);
    });
    return () => subscription.remove();
  }, []);

  const getEffectiveTheme = (): Theme => {
    if (themeMode === 'system') {
      return systemColorScheme === 'dark' ? darkTheme : lightTheme;
    }
    return themeMode === 'dark' ? darkTheme : lightTheme;
  };

  const theme = getEffectiveTheme();

  // Sincronizar navigation bar y status bar con el tema (Android only)
  useEffect(() => {
    if (Platform.OS === 'android') {
      NavigationBar.setBackgroundColorAsync(theme.colors.background);
      NavigationBar.setButtonStyleAsync(theme.dark ? 'light' : 'dark');
      StatusBar.setBackgroundColor(theme.colors.background);
      StatusBar.setBarStyle(theme.dark ? 'light-content' : 'dark-content');
    }
    /*
     * En la web se le dice al navegador qué esquema pinta la página. Sin declararlo, algunos navegadores móviles oscurecen
     * por su cuenta una página clara (modo oscuro forzado): con el Perfil Real la app es clara y así se queda.
     */
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.style.colorScheme = theme.dark ? 'dark' : 'only light';
    }
  }, [theme]);

  /*
   * Ya está pintado el tema nuevo: se vuelve a la presencia completa.
   *
   * Va en un efecto, y no dentro de `setThemeMode`, porque el orden importa: el
   * hundimiento tiene que estar aplicado ANTES de que React pinte los colores
   * nuevos, y la recuperación DESPUÉS. Así el primer fotograma del tema nuevo ya
   * se ve —al 90 %— y sube desde ahí, que es lo que se lee como "aparece
   * progresivamente" en vez de "salta".
   */
  useEffect(() => {
    Animated.timing(presencia, {
      toValue: 1,
      duration: DURACION_CAMBIO_DE_TEMA,
      easing: Easing.out(Easing.quad),
      useNativeDriver: HILO_NATIVO,
    }).start();
  }, [themeMode, presencia]);

  const setThemeMode = (mode: ThemeMode) => {
    /*
     * Solo se hunde si de verdad hay cambio. Pedir el tema que ya tienes no
     * debe parpadear, y un toque repetido tampoco: `timing` sobre el mismo
     * valor interrumpe al anterior, así que dos cambios seguidos encadenan sin
     * acumularse.
     */
    if (mode !== themeMode) presencia.setValue(PRESENCIA_MINIMA);
    setThemeModeState(mode);
  };

  /*
   * Un solo envoltorio para móvil y web. La bifurcación anterior existía porque
   * el telón opaco quedaba fatal en el navegador; sin telón no hace falta, y el
   * cambio de identidad se siente igual en los tres sitios.
   */
  return (
    <ThemeContext.Provider value={{ theme, themeMode, setThemeMode }}>
      <Animated.View style={[styles.wrapper, { opacity: presencia }]}>{children}</Animated.View>
    </ThemeContext.Provider>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
  },
});

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme-fuera-de-ThemeProvider');
  }
  return context;
};

/**
 * UN TROZO DE LA APLICACIÓN QUE SE VE CLARO SIEMPRE.
 *
 * El tema oscuro quiere decir una cosa concreta: "estás participando como tu
 * Perfil Weë". Es verdad en el muro, en tu perfil y en el cajón, y por eso
 * ahí se queda. Dentro del taller de Weë AI no lo es: lo que se crea ahí es de
 * la CUENTA —los proyectos y las creaciones son los mismos lleves puesta la
 * cara que lleves— y con qué identidad se publica se decide DESPUÉS, al
 * publicar. Vestir el taller de oscuro contaba que el Perfil Weë era su dueño,
 * y no lo es.
 *
 * Cambia EL COLOR y nada más. `themeMode` y `setThemeMode` siguen siendo los
 * de arriba, así que cambiar de identidad desde dentro del taller sigue
 * funcionando igual y todo lo que queda fuera —el cajón el primero— sigue
 * exactamente como estaba.
 */
/** Cuántas pantallas de WeëAI hay montadas: mientras haya alguna, la barra de estado y el esquema de color van en oscuro. */
let pantallasOscuras = 0;

/**
 * EL TEMA OSCURO FIJO DE WEËAI (decisión del dueño, 2026-11-16): WeëAI, su wallet y Mis proyectos son de la CUENTA y se ven siempre
 * oscuros, con el Perfil Real y con el Perfil Weë. Mismo mecanismo que `TemaClaro`: reemplaza el tema por el oscuro dentro de su árbol.
 * Además alinea la barra de estado, la barra de navegación y el `color-scheme` de la web mientras haya una pantalla de WeëAI a la vista.
 */
export const TemaOscuro: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { theme: externo, themeMode, setThemeMode } = useTheme();
  const externoOscuro = useRef(externo.dark);
  externoOscuro.current = externo.dark;
  useEffect(() => {
    pantallasOscuras += 1;
    const aplicar = (oscuro: boolean) => {
      try {
        if (Platform.OS === 'android') NavigationBar.setButtonStyleAsync(oscuro ? 'light' : 'dark');
        if (Platform.OS !== 'web') StatusBar.setBarStyle(oscuro ? 'light-content' : 'dark-content');
        else if (typeof document !== 'undefined') document.documentElement.style.colorScheme = oscuro ? 'dark' : 'only light';
      } catch {
        /* Sin estas barras se sigue: el tema ya es oscuro dentro de la pantalla. */
      }
    };
    aplicar(true);
    return () => {
      pantallasOscuras -= 1;
      if (pantallasOscuras <= 0) aplicar(externoOscuro.current);
    };
  }, []);
  return (
    <ThemeContext.Provider value={{ theme: darkTheme, themeMode, setThemeMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const TemaClaro: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { themeMode, setThemeMode } = useTheme();
  return (
    <ThemeContext.Provider value={{ theme: lightTheme, themeMode, setThemeMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

/**
 * La misma idea, para envolver una pantalla entera desde su exportación.
 *
 * Se envuelve ahí y no dentro del marco del taller porque cada pantalla lee el
 * tema por su cuenta ANTES de montar el marco: si el proveedor viviera dentro,
 * el marco saldría claro y el contenido que la pantalla ya ha pintado, oscuro.
 */
export const enTemaOscuro = <P extends object>(Pantalla: React.ComponentType<P>): React.FC<P> => {
  const Envuelta: React.FC<P> = (props) => (
    <TemaOscuro>
      <FamiliaDeTextoContext.Provider value="manrope">
        <Pantalla {...props} />
      </FamiliaDeTextoContext.Provider>
    </TemaOscuro>
  );
  Envuelta.displayName = `enTemaOscuro(${Pantalla.displayName || Pantalla.name || 'Pantalla'})`;
  return Envuelta;
};

export const enTemaClaro = <P extends object>(Pantalla: React.ComponentType<P>): React.FC<P> => {
  const Envuelta: React.FC<P> = (props) => (
    <TemaClaro>
      <Pantalla {...props} />
    </TemaClaro>
  );
  Envuelta.displayName = `enTemaClaro(${Pantalla.displayName || Pantalla.name || 'Pantalla'})`;
  return Envuelta;
};

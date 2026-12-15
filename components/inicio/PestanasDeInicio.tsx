import React from 'react';
import { Platform, Text, StyleSheet, TouchableOpacity, View } from 'react-native';
import { IconoWee } from '../icons/IconoWee';
import { NombreDeIcono } from '../icons/trazosDeWee';
import { useTheme } from '../../contexts/ThemeContext';
import { useT } from '../../contexts/IdiomaContext';
import { useDireccion } from '../../hooks/useDireccion';
import { useResponsive } from '../../hooks/useResponsive';
import { SPACING, FONT_WEIGHT, BORDER_RADIUS } from '../../constants/design';
import { RellenoDeMarca } from '../GradienteDeMarca';
import { MARCA } from '../../constants/marca';
import { scale } from '../../utils/scale';

/**
 * LA NAVEGACIÓN SECUNDARIA DEL HOME: Ẅall · Weëls · Explorar · Comunidades.
 *
 * Cuatro ATAJOS a pantallas que ya existen, no cuatro páginas dentro del Home.
 * «Ẅall» es donde estás —la portada—; las otras tres abren la pantalla de
 * siempre: el feed de Weëls, la búsqueda (que aquí se llama Explorar) y el
 * explorador de comunidades. Por eso para un lector de pantalla no son pestañas
 * (no cambian un panel): son botones de navegación, y el puesto se anuncia como
 * la sección actual.
 *
 * No es la antigua píldora Ẅall ↔ Weëls: aquella partía el Home en dos páginas
 * con gesto de lado. Esto no cambia de página ni mueve el muro: navega.
 *
 * Ẅall y Weëls son marca y se escriben igual en todos los idiomas; aun así
 * salen de su clave, como todo lo que se pinta.
 */
export type AtajoDeInicio = 'wall' | 'weels' | 'explore' | 'communities';

/** El catálogo guarda claves, no frases. */
export const ATAJOS_DE_INICIO: { id: AtajoDeInicio; clave: string; icono: NombreDeIcono }[] = [
  /* Ẅall = casita (dueño, 2026-11-27): `capas` es de MyWeës; un icono por concepto (ley de similitud). */
  { id: 'wall', clave: 'home.tabWall', icono: 'casa' },
  { id: 'weels', clave: 'menu.weels', icono: 'weels' },
  { id: 'explore', clave: 'menu.explore', icono: 'brujula' },
  { id: 'communities', clave: 'menu.communities', icono: 'comunidades' },
];

interface Props {
  /** El que está puesto. En el Home, siempre `wall`. */
  puesto?: AtajoDeInicio;
  onSelect: (id: AtajoDeInicio) => void;
}

const PestanasDeInicio: React.FC<Props> = ({ puesto = 'wall', onSelect }) => {
  const { theme } = useTheme();
  const t = useT();
  const dir = useDireccion();
  /*
   * EN ESCRITORIO NO SE PINTA (coordinación UX, 2026-11-28). A partir de 1024 la barra lateral fija ya tiene Inicio ·
   * Weëls · Explorar · Comunidades · Mensajes, una debajo de otra: estas cuatro serían la misma puerta dos veces en la
   * misma pantalla (carga cognitiva). En el móvil, donde no hay barra lateral, son la navegación del Home.
   */
  const { isDesktop } = useResponsive();
  if (isDesktop) return null;
  return (
    <View
      style={[styles.banda, dir.contenedor, { backgroundColor: theme.colors.background }]}
      /* `navigation` es un rol de la web; Android no lo conoce y falla al crear la vista. Mismo patrón que BarraInferior. */
      accessibilityRole={Platform.OS === 'web' ? ('navigation' as never) : undefined}
      accessibilityLabel={t('home.sectionsNav')}
    >
      {/*
        CONTROL SEGMENTADO (coordinación UX, decisión del dueño 2026-11-28, sobre su referencia de cabecera).
        Antes el puesto se decía solo con tinta y «apenas se distinguía». Ahora las cuatro columnas idénticas (fija y
        simétrica, como decidió el dueño el 2026-11-15/16) viven en UNA cápsula de superficie con sombra muy ligera, y
        la puesta es una píldora con el degradado de marca y el texto OSCURO de siempre (#1F2937): blanco sobre naranja
        no llega a AA. Mismo tamaño de letra en las cuatro y «…» si un idioma no cabe; 44 de alto por segmento (toque).
      */}
      <View
        style={[
          styles.capsula,
          { backgroundColor: theme.dark ? theme.colors.surface : theme.colors.card, borderColor: theme.colors.border },
          !theme.dark && styles.sombra,
        ]}
      >
        {ATAJOS_DE_INICIO.map((p) => {
          const activo = p.id === puesto;
          const color = activo ? MARCA.sobrePrimario : theme.colors.textSecondary;
          return (
            <TouchableOpacity
              key={p.id}
              onPress={() => onSelect(p.id)}
              style={styles.atajo}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ selected: activo }}
              aria-current={activo ? 'page' : undefined}
              accessibilityLabel={activo ? `${t(p.clave)}, ${t('nav.current')}` : t(p.clave)}
            >
              {activo ? <RellenoDeMarca radio={BORDER_RADIUS.full} /> : null}
              <IconoWee name={p.icono} size={scale(17)} color={color} />
              <Text style={[styles.texto, dir.texto, { color, fontWeight: activo ? FONT_WEIGHT.semibold : FONT_WEIGHT.medium }]} numberOfLines={1} ellipsizeMode="tail">
                {t(p.clave)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  /* La banda que sostiene la cápsula: 8 a los lados (medido: «Comunidades» pide 73 px y a 320 cada columna da 75) y poco arriba/abajo. */
  banda: {
    paddingHorizontal: SPACING.sm,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.sm,
  },
  capsula: {
    flexDirection: 'row',
    padding: 2,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  /* Sombra MUY ligera (CLAUDE.md: sombras ligeras, mucho blanco). Solo en claro: en oscuro la separa la superficie. */
  sombra: {
    shadowColor: '#1F2937',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  /* Cuatro columnas idénticas (flex 1): icono arriba, palabra debajo, centrado. La píldora puesta llena su columna. */
  atajo: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: scale(2),
    minHeight: 44,
    borderRadius: BORDER_RADIUS.full,
    overflow: 'hidden',
  },
  /* El MISMO tamaño en las cuatro; 11 deja entrar «Comunidades» en 320 sin reducir ninguna. */
  texto: {
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
    alignSelf: 'stretch',
  },
});

export default PestanasDeInicio;

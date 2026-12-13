import React from 'react';
import { Platform, Text, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useT } from '../../contexts/IdiomaContext';
import { useDireccion } from '../../hooks/useDireccion';
import { FONT_WEIGHT } from '../../constants/design';
import { RellenoDeMarca } from '../GradienteDeMarca';

/**
 * LAS PESTAÑAS DEL HOME: Para ti · ËContacts/ẄContacts · Comunidades (cabezal A, decisión del dueño del 2026-11-29).
 *
 * Son PESTAÑAS DE VERDAD: cambian lo que enseña el muro y no sacan de la pantalla. Antes eran cuatro atajos con dibujo
 * de control segmentado (Ẅall · Weëls · Explorar · Comunidades) que navegaban a otras pantallas donde la cápsula ya no
 * existía, y la puesta estaba fija en `wall`: al tocar una, «desaparecían». Como ahora nunca se sale del Home, la puesta
 * se ve SIEMPRE, también en escritorio (queda revocada la decisión de las cuatro columnas del 2026-11-15/16).
 *
 *  · «Para ti»: el muro general, como siempre.
 *  · La pestaña del medio es la agenda de la CARA PUESTA: con el Perfil Real se llama ËContacts y enseña lo de tus
 *    ËContacts; con el Perfil Weë, ẄContacts y lo de tus ẄContacts. Es marca y no se traduce: el nombre llega de quien
 *    conoce la cara (`useIdentidadActiva().nombrePlural`), igual que en el perfil y en el ☰.
 *  · «Comunidades»: lo de las comunidades de la cara puesta.
 *
 * Weëls y Explorar salieron de aquí porque ya tenían su puerta (la barra inferior y la lupa): cada puerta, una vez.
 * Tocar la pestaña puesta sube al principio del muro (`onSelect` con la misma).
 */
export type FiltroDeInicio = 'paraTi' | 'contactos' | 'comunidades';

/** El catálogo guarda claves, no frases. La pestaña de contactos no tiene clave: su nombre es marca y depende de la cara. */
export const FILTROS_DE_INICIO: { id: FiltroDeInicio; clave: string | null }[] = [
  { id: 'paraTi', clave: 'home.feedForYou' },
  { id: 'contactos', clave: null },
  { id: 'comunidades', clave: 'menu.communities' },
];

/** El alto de la banda de pestañas: lo que queda arriba cuando el cabezal se recoge al bajar. */
export const ALTO_DE_LAS_PESTANAS = 44;

interface Props {
  puesto: FiltroDeInicio;
  onSelect: (id: FiltroDeInicio) => void;
  /** «ËContacts» o «ẄContacts», según la cara puesta. */
  nombreDeContactos: string;
  /** Lo que va al final de la banda (en escritorio, la campana: allí no hay cabezal encima). */
  alFinal?: React.ReactNode;
}

const PestanasDeInicio: React.FC<Props> = ({ puesto, onSelect, nombreDeContactos, alFinal }) => {
  const { theme } = useTheme();
  const t = useT();
  const dir = useDireccion();
  const esWeb = Platform.OS === 'web';
  return (
    <View
      style={[styles.banda, dir.contenedor, { backgroundColor: theme.colors.background, borderBottomColor: theme.colors.border }]}
      /* `tablist` en la web; en nativo el rol de cada pestaña basta (Android no conoce el de la lista y falla al crearla). */
      {...(esWeb ? ({ role: 'tablist' } as object) : {})}
      accessibilityLabel={t('home.sectionsNav')}
    >
      {FILTROS_DE_INICIO.map((f) => {
        const activo = f.id === puesto;
        const etiqueta = f.clave ? t(f.clave) : nombreDeContactos;
        return (
          <TouchableOpacity
            key={f.id}
            onPress={() => onSelect(f.id)}
            style={styles.pestana}
            activeOpacity={0.7}
            accessibilityRole="tab"
            accessibilityState={{ selected: activo }}
            aria-selected={activo}
            accessibilityLabel={etiqueta}
          >
            <Text
              style={[styles.texto, dir.texto, { color: activo ? theme.colors.text : theme.colors.textSecondary, fontWeight: activo ? FONT_WEIGHT.semibold : FONT_WEIGHT.medium }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {etiqueta}
            </Text>
            {/* La puesta: una raya de 3 con el degradado de marca. No depende del color del texto para leerse. */}
            {activo ? (
              <View style={styles.raya}>
                <RellenoDeMarca radio={2} />
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
      {alFinal ? <View style={styles.alFinal}>{alFinal}</View> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  banda: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: ALTO_DE_LAS_PESTANAS,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  /* Tres columnas iguales; 44 de alto, que es el tamaño de toque. */
  pestana: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  /* 15 en las tres: legibles las apagadas también (antes, 11 en gris parecían deshabilitadas). */
  texto: {
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
  },
  raya: {
    position: 'absolute',
    bottom: 0,
    width: 44,
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  alFinal: {
    justifyContent: 'center',
    paddingStart: 4,
  },
});

export default PestanasDeInicio;

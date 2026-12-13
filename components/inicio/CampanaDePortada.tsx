import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { useT } from '../../contexts/IdiomaContext';
import { useCampanita } from '../../hooks/useCampanita';
import { scale } from '../../utils/scale';

/**
 * LA CAMPANA DE LA PORTADA, UNA SOLA PIEZA (cabezal A, 2026-11-29). La pinta el cabezal del móvil y, en escritorio
 * —donde no hay cabezal encima del muro—, la banda de pestañas. Mismo dibujo, mismo punto de no leídas en el violeta de
 * interacción (dueño, 2026-11-28) y misma pantalla de Notificaciones.
 */
const CampanaDePortada: React.FC<{ onPress?: () => void }> = ({ onPress }) => {
  const { theme } = useTheme();
  const t = useT();
  const encendida = useCampanita();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={styles.boton}
      accessibilityRole="button"
      accessibilityLabel={encendida ? t('nav.notificationsUnread') : t('nav.notifications')}
    >
      <Ionicons name="notifications-outline" size={scale(22)} color={theme.colors.text} />
      {encendida ? <View style={[styles.punto, { borderColor: theme.colors.background, backgroundColor: theme.colors.interaction }]} /> : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  boton: {
    width: scale(40),
    height: scale(40),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: scale(20),
  },
  punto: {
    position: 'absolute',
    top: scale(8),
    right: scale(9),
    width: scale(10),
    height: scale(10),
    borderRadius: scale(5),
    borderWidth: 2,
  },
});

export default CampanaDePortada;

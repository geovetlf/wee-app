import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useT } from '../../contexts/IdiomaContext';
import { FONT_SIZE, FONT_WEIGHT, SPACING, BORDER_RADIUS } from '../../constants/design';
import { RellenoDeMarca } from '../GradienteDeMarca';
import { scale } from '../../utils/scale';
import type { FiltroDeInicio } from './PestanasDeInicio';

/**
 * CUANDO LA PESTAÑA «ËCONTACTS/ẄCONTACTS» O «COMUNIDADES» NO TIENE NADA (cabezal A, 2026-11-29).
 *
 * Un muro vacío no puede ser un callejón: con la agenda vacía se ofrecen las sugerencias de la MISMA cara (quien lo
 * monta las pone debajo); sin comunidades, la puerta al explorador de comunidades, que antes era un atajo de arriba.
 */
interface Props {
  filtro: Exclude<FiltroDeInicio, 'paraTi'>;
  /** «ËContacts» o «ẄContacts»: marca, según la cara puesta. */
  nombreDeContactos: string;
  onExplorarComunidades: () => void;
}

const MuroVacioDeFiltro: React.FC<Props> = ({ filtro, nombreDeContactos, onExplorarComunidades }) => {
  const { theme } = useTheme();
  const t = useT();
  const contactos = filtro === 'contactos';
  return (
    <View style={[styles.caja, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
      <Text style={[styles.titulo, { color: theme.colors.text }]}>
        {contactos ? t('home.contactsEmptyTitle', { lista: nombreDeContactos }) : t('home.communitiesEmptyTitle')}
      </Text>
      <Text style={[styles.texto, { color: theme.colors.textSecondary }]}>
        {contactos ? t('home.contactsEmptyHint', { lista: nombreDeContactos }) : t('home.communitiesEmptyHint')}
      </Text>
      {!contactos ? (
        <TouchableOpacity onPress={onExplorarComunidades} style={styles.boton} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={t('home.exploreCommunities')}>
          <RellenoDeMarca radio={BORDER_RADIUS.full} />
          <Text style={styles.botonTexto}>{t('home.exploreCommunities')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  caja: { alignItems: 'center', padding: SPACING.xl, borderRadius: BORDER_RADIUS.lg, borderWidth: 1, gap: scale(6), marginTop: SPACING.md },
  titulo: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.bold, textAlign: 'center' },
  texto: { fontSize: FONT_SIZE.sm, textAlign: 'center', lineHeight: scale(20) },
  boton: { marginTop: SPACING.sm, height: scale(40), paddingHorizontal: SPACING.lg, borderRadius: BORDER_RADIUS.full, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  botonTexto: { color: '#1F2937', fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.medium },
});

export default MuroVacioDeFiltro;

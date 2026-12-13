import React from 'react';
import { ScrollView, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { IconoWee } from '../icons/IconoWee';
import { useT } from '../../contexts/IdiomaContext';
import { useAuth } from '../../contexts/AuthContext';
import { useUserProfile } from '../../contexts/UserProfileContext';
import { useDireccion } from '../../hooks/useDireccion';
import { SORPRESAS_DE_WEEAI, SorpresaDeWeeAi } from '../../constants/weeAiLanzamiento';
import { PORTADA_WEEAI as P, textoPortada, ESPACIO_WEEAI as SPACING } from '../../constants/estiloWeeAi';

/** Alto de la fila (chip de 44 de toque + aire): la portada lo reserva para seguir cabiendo en una pantalla. */
export const ALTO_DE_SORPRESAS = 56;

/**
 * «TAMBIÉN PUEDES…» — LAS FUNCIONES SORPRESA DE WEËAI (aclaración del dueño, 2026-11-27).
 *
 * Una fila de chips pequeños y discretos bajo las tres puertas de la portada: contorno fino, icono de trazo y texto, sin
 * precio ni dorado (propuesta de la auditoría UX, DESIGN-SYSTEM §6.2, «chip de sugerencia»). No compiten con la acción
 * principal —Imagen, Video corto, Editar mi foto—, pero se ven y se tocan sin buscar. Cada chip abre la función REAL por
 * su camino de siempre (`SORPRESAS_DE_WEEAI`): Chef y Travel, su conversación guiada con la pregunta ya respondida; Moda,
 * su sección; el avatar, el del Perfil Weë. El último, «Ver todos», abre Herramientas. No rota sola: se desliza a mano.
 */
/** Abre una función sorpresa por su camino de siempre. La usan los chips de la portada y las filas de Herramientas. */
export const useAbrirSorpresa = () => {
  const t = useT();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { hasWeeProfile } = useUserProfile();
  return (s: SorpresaDeWeeAi) => {
    const d = s.destino;
    if (d.tipo === 'seccion') {
      navigation.navigate('Specialist', { id: d.id });
      return;
    }
    if (!user) {
      navigation.navigate('Login');
      return;
    }
    if (d.tipo === 'avatar') navigation.navigate(hasWeeProfile ? 'AiAvatar' : 'WeeProfileCreation');
    else navigation.navigate('CreatorFlow', { experienceId: d.experienceId, preset: d.preset, goal: t(d.claveObjetivo) });
  };
};

export const SorpresasDeWeeAi: React.FC = () => {
  const t = useT();
  const dir = useDireccion();
  const navigation = useNavigation<any>();
  const abrir = useAbrirSorpresa();

  const chip = (clave: string, texto: string, onPress: () => void, icono?: SorpresaDeWeeAi['icono']) => (
    <TouchableOpacity key={clave} onPress={onPress} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={texto} style={[styles.chip, dir.contenedor]}>
      {icono ? <IconoWee name={icono} size={15} color={P.tintaSecundaria} /> : null}
      <Text style={[textoPortada(13, '500'), { color: P.tinta }]} numberOfLines={1}>{texto}</Text>
    </TouchableOpacity>
  );

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.fila, dir.contenedor]} style={styles.raiz}>
      {/* «También puedes…»: la etiqueta discreta que presenta los chips (segundo nivel, ley de divulgación progresiva). */}
      <Text style={[textoPortada(13, '500'), { color: P.tintaSecundaria }]} numberOfLines={1}>{t('weeai.tambienPuedes')}</Text>
      {SORPRESAS_DE_WEEAI.map((s) => chip(s.id, t(s.clave), () => abrir(s), s.icono))}
      {chip('verTodos', t('weeai.verTodo'), () => navigation.navigate('Herramientas'))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  raiz: { flexGrow: 0 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingTop: 6, paddingBottom: 6 },
  chip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: P.borde, backgroundColor: 'transparent' },
});

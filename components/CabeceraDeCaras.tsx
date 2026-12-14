import React from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../contexts/ThemeContext';
import { useT } from '../contexts/IdiomaContext';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useDireccion } from '../hooks/useDireccion';
import { useAvisosDeLosPersonajes, avisoSinLeer } from '../hooks/useCampanita';
import { useCambioDeCara } from './HojaDeAlterEgos';
import AvatarDisplay from './avatars/AvatarDisplay';
import IconoDireccional from './IconoDireccional';
import { FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS, SPACING } from '../constants/design';
import { scale } from '../utils/scale';

const isWeb = Platform.OS === 'web';

/**
 * LA CABECERA DE CARAS DEL ☰ Y DE LA BARRA LATERAL (coordinación UX, decisión del dueño 2026-11-28).
 *
 * Antes el ☰ enseñaba a la persona DOS veces: la fila «Geovet @geovet ›» y, justo debajo, «Tus caras» con otra vez
 * «Geovet · Perfil Real», la misma foto, y una nota «Ya tienes el máximo de alter egos (1)» que no decía nada útil
 * (una cuenta tiene un Perfil Real y UN Perfil Weë). Ahora cada cara aparece UNA vez:
 *
 *   ┌ [foto] Geovet                       › ┐  ← la cara puesta; tocar = ir a su perfil
 *   │        Perfil Real · @geovet           │
 *   └ [·] Cambiar a Jay Reeds            ⇄ ┘  ← la otra cara, compacta; tocar = cambiar
 *
 * Sin Perfil Weë, la segunda línea invita a crearlo. Cambiar sigue siendo `useCambioDeCara().elegir` (el tema sale del
 * destino, como siempre); aquí no se decide ninguna identidad. Borrar el alter ego vive en Configuración → Zona de
 * peligro; la hoja «Cambiar de cara» (pulsación larga en la barra inferior) sigue igual.
 */
interface Props {
  /** Ir al perfil de la cara puesta (o a entrar, sin sesión). */
  onPerfil: () => void;
  /** Después de cambiar de cara (el cajón se cierra). */
  onCambiada?: () => void;
  /** Envuelve las navegaciones (el cajón se cierra antes de navegar). */
  antesDeIr?: (ir: () => void) => void;
  /** Encender la fila de la cara puesta si ya estás en su perfil (barra lateral). */
  enSuPerfil?: boolean;
}

const CabeceraDeCaras: React.FC<Props> = ({ onPerfil, onCambiada, antesDeIr, enSuPerfil }) => {
  const t = useT();
  const { theme } = useTheme();
  const dir = useDireccion();
  const { user } = useAuth();
  const { userProfile, realProfile, alterEgos = [], activeProfileType, loading } = useUserProfile();
  const avisos = useAvisosDeLosPersonajes();
  const { elegir, crear } = useCambioDeCara();
  const ir = (fn: () => void) => (antesDeIr ? antesDeIr(fn) : fn());

  const esWee = activeProfileType === 'hidi';
  /* El nombre de la persona NO se traduce; el respaldo, sí. */
  const nombre = userProfile?.displayName || user?.displayName || t('common.guest');
  const usuario = user && typeof userProfile?.username === 'string' && userProfile.username.trim()
    ? `@${userProfile.username.trim().replace(/^@/, '')}` : '';
  const cara = t(esWee ? 'menu.weeProfile' : 'menu.realProfile');
  const linea = !user ? t('menu.tapToSignIn') : usuario ? `${cara} · ${usuario}` : cara;

  /* La OTRA cara: con el Real puesto, el alter ego; con el alter ego puesto, el Real. */
  const alterEgo = alterEgos[0];
  const otra = esWee ? realProfile : alterEgo;
  const otraId = esWee ? 'real' : alterEgo?.uid;
  const otraNombre = esWee ? t('menu.realProfile') : (alterEgo?.displayName || t('menu.weeProfile'));
  /*
   * «Cambiar a …»: con el NOMBRE del alter ego va `alterEgo.switchTo` (sin artículo); `menu.switchToProfile` es para el
   * nombre del TIPO de perfil y lleva artículo en varios idiomas («Switch to the Nox Ana», «Passer au Nox Ana»; QA 2026-12-14).
   */
  const cambiarALaOtra = !esWee && alterEgo?.displayName
    ? t('alterEgo.switchTo', { nombre: alterEgo.displayName })
    : t('menu.switchToProfile', { perfil: otraNombre });
  const otraConAviso = !esWee && !!alterEgo?.uid && avisoSinLeer(avisos[alterEgo.uid]);

  return (
    <View style={styles.bloque}>
      <Pressable
        onPress={onPerfil}
        accessibilityRole="button"
        accessibilityLabel={user ? `${nombre}. ${linea}. ${t('nav.myProfile')}` : t('menu.tapToSignIn')}
        style={(e: any) => [styles.puesta, dir.contenedor, (enSuPerfil || e.hovered) && { backgroundColor: theme.colors.surface }, isWeb && ({ cursor: 'pointer' } as object)] as any}
      >
        {user ? (
          <AvatarDisplay
            size={scale(48)}
            cuadrado={esWee}
            avatarType={userProfile?.avatarType || 'predefined'}
            avatarId={userProfile?.avatarId || 'male'}
            photoURL={typeof userProfile?.photoURL === 'string' ? userProfile.photoURL : undefined}
            photoURLThumbnail={typeof userProfile?.photoURLThumbnail === 'string' ? userProfile.photoURLThumbnail : undefined}
            backgroundColor={theme.colors.accent}
          />
        ) : (
          <View style={[styles.avatarVacio, { backgroundColor: theme.colors.surface }]}>
            <Ionicons name="person-circle-outline" size={scale(36)} color={theme.colors.textSecondary} />
          </View>
        )}
        <View style={styles.textos}>
          <Text style={[styles.nombre, dir.texto, { color: theme.colors.text }]} numberOfLines={1}>{nombre}</Text>
          <Text style={[styles.linea, dir.texto, { color: theme.colors.textSecondary }]} numberOfLines={1}>{linea}</Text>
        </View>
        <IconoDireccional name="chevron-forward" size={scale(18)} color={theme.colors.textSecondary} />
      </Pressable>

      {user && otra && otraId ? (
        <Pressable
          onPress={() => { elegir(otraId); onCambiada?.(); }}
          accessibilityRole="button"
          accessibilityLabel={cambiarALaOtra}
          accessibilityHint={otraConAviso ? t('alterEgo.hasNotices') : undefined}
          style={(e: any) => [styles.otra, dir.contenedor, { borderColor: theme.colors.border }, e.hovered && { backgroundColor: theme.colors.surface }, isWeb && ({ cursor: 'pointer' } as object)] as any}
        >
          <View>
            <AvatarDisplay
              size={scale(26)}
              cuadrado={!esWee}
              avatarType={otra.avatarType || 'predefined'}
              avatarId={otra.avatarId || (esWee ? 'male' : 'ghost')}
              photoURL={typeof otra.photoURL === 'string' ? otra.photoURL : undefined}
              photoURLThumbnail={typeof otra.photoURLThumbnail === 'string' ? otra.photoURLThumbnail : undefined}
              backgroundColor={theme.colors.accent}
            />
            {otraConAviso ? <View style={[styles.punto, { borderColor: theme.colors.background }]} /> : null}
          </View>
          <Text style={[styles.otraTexto, dir.texto, { color: theme.colors.text }]} numberOfLines={1}>{cambiarALaOtra}</Text>
          <Ionicons name="swap-horizontal" size={scale(18)} color={theme.colors.textSecondary} accessible={false} />
        </Pressable>
      ) : user && !esWee && !alterEgo && !loading ? (
        <Pressable
          onPress={() => ir(crear)}
          accessibilityRole="button"
          style={(e: any) => [styles.otra, dir.contenedor, { borderColor: theme.colors.border, borderStyle: 'dashed' }, e.hovered && { backgroundColor: theme.colors.surface }, isWeb && ({ cursor: 'pointer' } as object)] as any}
        >
          <Ionicons name="add" size={scale(20)} color={theme.colors.text} />
          <Text style={[styles.otraTexto, dir.texto, { color: theme.colors.text }]} numberOfLines={1}>{t('menu.createWeeProfile')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  bloque: { gap: SPACING.xs },
  puesta: { flexDirection: 'row', alignItems: 'center', gap: scale(12), minHeight: scale(60), paddingHorizontal: scale(8), borderRadius: BORDER_RADIUS.md },
  avatarVacio: { width: scale(48), height: scale(48), borderRadius: scale(24), alignItems: 'center', justifyContent: 'center' },
  textos: { flex: 1, minWidth: 0, gap: scale(2) },
  nombre: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold },
  linea: { fontSize: FONT_SIZE.xs },
  otra: {
    flexDirection: 'row', alignItems: 'center', gap: scale(10), minHeight: 44, paddingHorizontal: scale(10),
    borderRadius: BORDER_RADIUS.full, borderWidth: StyleSheet.hairlineWidth, marginHorizontal: scale(4),
  },
  otraTexto: { flex: 1, minWidth: 0, fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.medium },
  punto: { position: 'absolute', top: -2, end: -2, width: scale(10), height: scale(10), borderRadius: scale(5), backgroundColor: '#EF4444', borderWidth: 2 },
});

export default CabeceraDeCaras;

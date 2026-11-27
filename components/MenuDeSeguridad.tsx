import React, { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { useT } from '../contexts/IdiomaContext';
import { useAuth } from '../contexts/AuthContext';
import { useResponsive } from '../hooks/useResponsive';
import { useDireccion } from '../hooks/useDireccion';
import { useBloqueados, useEsCaraPropia } from '../hooks/useBloqueados';
import { confirmAction, notify } from '../utils/notify';
import { SPACING, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../constants/design';
import { scale } from '../utils/scale';
import { IconoDeTrazo } from './icons/IconoDeTrazo';
import ReportSheet, { ObjetivoDeLaDenuncia } from './ReportSheet';

/**
 * DENUNCIAR Y BLOQUEAR, en un solo sitio (pauta 1.2 de Apple · docs/MODERATION.md § 12).
 *
 * El menú corto que se abre desde el ⋯ de un comentario, de un perfil, de una conversación de WeeTalk o de una Página:
 * «Denunciar» y «Bloquear» (o «Desbloquear»). No es otra hoja de denunciar: «Denunciar» abre la de siempre,
 * `ReportSheet`, con el objetivo que le pasen. Y bloquear es `useBloqueados`, la lista privada de la cuenta.
 *
 * Solo con sesión y nunca sobre lo propio: sin sesión no pinta nada, y una cara propia no ofrece ni denunciar ni
 * bloquear (quien lo abre ya lo comprueba; aquí se vuelve a mirar). Los titulares de los motores de contenido no pasan
 * por aquí: no se denuncian ni se moderan (decisión del dueño).
 */
interface MenuDeSeguridadProps {
  visible: boolean;
  onClose: () => void;
  /** Lo que se denuncia. Sin él, no se ofrece denunciar. */
  denuncia?: ObjetivoDeLaDenuncia | null;
  /** La identidad (uid del perfil) que se bloquearía. Sin ella, no se ofrece bloquear. */
  identidad?: string | null;
  /** Su nombre, para la confirmación. Lo escribió esa persona: entra por hueco, tal cual. */
  nombre?: string;
  /** Desde qué pantalla, para el servidor (minúsculas y guion bajo). */
  surface: string;
}

const ALTO_DE_OPCION = Math.max(48, scale(48));

const MenuDeSeguridad: React.FC<MenuDeSeguridadProps> = ({ visible, onClose, denuncia, identidad, nombre, surface }) => {
  const { theme } = useTheme();
  const t = useT();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useResponsive();
  const { contenedor: sentido, texto: sentidoDelTexto } = useDireccion();
  const { estaBloqueado, bloquear, desbloquear } = useBloqueados();
  const esPropia = useEsCaraPropia();
  const [denunciando, setDenunciando] = useState(false);

  useEffect(() => { if (!visible) setDenunciando(false); }, [visible]);

  if (!user) return null;

  const puedeBloquear = !!identidad && !esPropia(identidad);
  const puedeDenunciar = !!denuncia && !esPropia(denuncia.id) && !esPropia(identidad);
  const bloqueada = puedeBloquear && estaBloqueado(identidad);

  const alternarBloqueo = async () => {
    if (!identidad) return;
    if (bloqueada) {
      onClose();
      try { await desbloquear(identidad); } catch { notify(t('moderation.blockFailed')); }
      return;
    }
    const titulo = t('moderation.blockTitle', { nombre: nombre || t('common.user') });
    if (!(await confirmAction(titulo, t('moderation.blockBody'), t('moderation.block'), true, t))) return;
    onClose();
    try { await bloquear(identidad); } catch { notify(t('moderation.blockFailed')); }
  };

  if (denunciando && denuncia) {
    return (
      <ReportSheet
        visible
        onClose={() => { setDenunciando(false); onClose(); }}
        objetivo={denuncia}
        surface={surface}
      />
    );
  }

  return (
    <Modal visible={visible} transparent animationType={Platform.OS === 'web' ? 'none' : 'fade'} onRequestClose={onClose} accessibilityViewIsModal>
      <View style={[styles.contenedor, isDesktop && styles.contenedorDeEscritorio]}>
        <TouchableOpacity style={styles.fondo} activeOpacity={1} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} />
        <View
          style={[
            styles.hoja,
            isDesktop ? styles.hojaDeEscritorio : { paddingBottom: Math.max(insets.bottom, SPACING.lg) },
            sentido,
            { backgroundColor: theme.colors.background, borderColor: theme.colors.border },
          ]}
          accessibilityRole="menu"
          accessibilityLabel={t('wall.moreOptions')}
        >
          {puedeDenunciar && (
            <TouchableOpacity
              style={[styles.opcion, { borderBottomColor: theme.colors.border }]}
              onPress={() => setDenunciando(true)}
              accessibilityRole="menuitem"
              accessibilityLabel={t('moderation.report')}
            >
              <IconoDeTrazo name="flag-outline" size={20} color={theme.colors.text} />
              <Text style={[styles.texto, sentidoDelTexto, { color: theme.colors.text }]}>{t('moderation.report')}</Text>
            </TouchableOpacity>
          )}
          {puedeBloquear && (
            <TouchableOpacity
              style={[styles.opcion, { borderBottomColor: theme.colors.border }]}
              onPress={() => { void alternarBloqueo(); }}
              accessibilityRole="menuitem"
              accessibilityLabel={bloqueada ? t('moderation.unblock') : t('moderation.block')}
            >
              <IconoDeTrazo name="ban-outline" size={20} color={bloqueada ? theme.colors.text : theme.colors.error} />
              <Text style={[styles.texto, sentidoDelTexto, { color: bloqueada ? theme.colors.text : theme.colors.error }]}>
                {bloqueada ? t('moderation.unblock') : t('moderation.block')}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.cancelar} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
            <Text style={[styles.textoDeCancelar, { color: theme.colors.textSecondary }]}>{t('common.cancel')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  contenedor: { flex: 1, justifyContent: 'flex-end' },
  contenedorDeEscritorio: { justifyContent: 'center', alignItems: 'center', padding: SPACING.lg },
  fondo: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(31,41,55,0.45)' },
  hoja: {
    borderTopLeftRadius: BORDER_RADIUS.xl,
    borderTopRightRadius: BORDER_RADIUS.xl,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  hojaDeEscritorio: { borderRadius: BORDER_RADIUS.xl, borderWidth: 1, paddingBottom: SPACING.sm, maxWidth: 360 },
  opcion: {
    minHeight: ALTO_DE_OPCION,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  texto: { flex: 1, fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold },
  cancelar: { minHeight: ALTO_DE_OPCION, alignItems: 'center', justifyContent: 'center' },
  textoDeCancelar: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
});

export default MenuDeSeguridad;

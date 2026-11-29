import React, { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { useT } from '../contexts/IdiomaContext';
import { useAuth } from '../contexts/AuthContext';
import { useResponsive } from '../hooks/useResponsive';
import { useDireccion } from '../hooks/useDireccion';
import { useBloqueados, useEsCaraPropia } from '../hooks/useBloqueados';
import { useOcultas } from '../hooks/useOcultas';
import { confirmAction, notify } from '../utils/notify';
import { SPACING, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../constants/design';
import { scale } from '../utils/scale';
import { IconoWee } from './icons/IconoWee';
import ReportSheet, { ObjetivoDeLaDenuncia } from './ReportSheet';

/**
 * DENUNCIAR Y BLOQUEAR, en un solo sitio (pauta 1.2 de Apple · docs/MODERATION.md § 12).
 *
 * El menú corto que se abre desde el ⋯ de un comentario, de un perfil, de una conversación de WeeTalk, de una Página o
 * de una publicación a pantalla completa: «No quiero ver esto» (solo publicaciones), «Denunciar» y «Bloquear» (o
 * «Desbloquear»). Ocultar no es denunciar: no llega a moderación y nadie lo sabe (`useOcultas`). No es otra hoja de denunciar: «Denunciar» abre la de siempre,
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
  /** La publicación que se ocultaría con «No quiero ver esto». Sin ella, no se ofrece. Vale también en un titular de motor. */
  ocultar?: string | null;
  /** Desde qué pantalla, para el servidor (minúsculas y guion bajo). */
  surface: string;
}

const ALTO_DE_OPCION = Math.max(48, scale(48));
/* Diseño monocromo del dueño (2026-11-28): icono de línea fina pequeño, letra pequeña, todo en la tinta del tema. */
const ICONO = 18;

const MenuDeSeguridad: React.FC<MenuDeSeguridadProps> = ({ visible, onClose, denuncia, identidad, nombre, ocultar, surface }) => {
  const { theme } = useTheme();
  const t = useT();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useResponsive();
  const { contenedor: sentido, texto: sentidoDelTexto } = useDireccion();
  const { estaBloqueado, bloquear, desbloquear } = useBloqueados();
  const esPropia = useEsCaraPropia();
  const { ocultar: ocultarPublicacion } = useOcultas();
  const [denunciando, setDenunciando] = useState(false);

  useEffect(() => { if (!visible) setDenunciando(false); }, [visible]);

  if (!user) return null;

  const puedeBloquear = !!identidad && !esPropia(identidad);
  const puedeDenunciar = !!denuncia && !esPropia(denuncia.id) && !esPropia(identidad);
  const bloqueada = puedeBloquear && estaBloqueado(identidad);
  const puedeOcultar = !!ocultar && !esPropia(identidad);

  const noQuieroVerlo = async () => {
    if (!ocultar) return;
    onClose();
    try { await ocultarPublicacion(ocultar); } catch { notify(t('moderation.hideFailed')); }
  };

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
          {puedeOcultar && (
            <TouchableOpacity
              style={[styles.opcion, { borderBottomColor: theme.colors.border }]}
              onPress={() => { void noQuieroVerlo(); }}
              accessibilityRole="menuitem"
              accessibilityLabel={t('moderation.hide')}
              accessibilityHint={t('moderation.hideHint')}
            >
              <IconoWee name="ojoCerrado" size={ICONO} color={theme.colors.text} />
              <View style={styles.textos}>
                <Text style={[styles.texto, sentidoDelTexto, { color: theme.colors.text }]}>{t('moderation.hide')}</Text>
                <Text style={[styles.pista, sentidoDelTexto, { color: theme.colors.textSecondary }]}>{t('moderation.hideHint')}</Text>
              </View>
            </TouchableOpacity>
          )}
          {puedeDenunciar && (
            <TouchableOpacity
              style={[styles.opcion, { borderBottomColor: theme.colors.border }]}
              onPress={() => setDenunciando(true)}
              accessibilityRole="menuitem"
              accessibilityLabel={t('moderation.report')}
            >
              <IconoWee name="bandera" size={ICONO} color={theme.colors.text} />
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
              <IconoWee name="prohibido" size={ICONO} color={theme.colors.text} />
              <Text style={[styles.texto, sentidoDelTexto, { color: theme.colors.text }]}>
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
  fondo: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(17,17,17,0.40)' },
  hoja: {
    borderTopLeftRadius: BORDER_RADIUS.xl,
    borderTopRightRadius: BORDER_RADIUS.xl,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  hojaDeEscritorio: { borderRadius: BORDER_RADIUS.lg, borderWidth: StyleSheet.hairlineWidth, paddingBottom: SPACING.sm, maxWidth: 340 },
  opcion: {
    minHeight: ALTO_DE_OPCION,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  texto: { flex: 1, fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.medium },
  textos: { flex: 1, paddingVertical: SPACING.sm, gap: 2 },
  pista: { fontSize: FONT_SIZE.xs },
  cancelar: { minHeight: ALTO_DE_OPCION, alignItems: 'center', justifyContent: 'center' },
  textoDeCancelar: { fontSize: FONT_SIZE.xs },
});

export default MenuDeSeguridad;

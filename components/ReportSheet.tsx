import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { IconoWee } from './icons/IconoWee';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { useT } from '../contexts/IdiomaContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useResponsive } from '../hooks/useResponsive';
import { useDireccion } from '../hooks/useDireccion';
import { SPACING, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../constants/design';
import { scale } from '../utils/scale';
import { referenciaPublicaDe } from '../utils/identidadPublica';
import {
  FalloDeDenuncia,
  MOTIVOS_DE_REPORTE,
  MotivoDeReporte,
  ObjetivoDenunciable,
  moderationService,
} from '../services/moderationService';

/**
 * LA HOJA DE DENUNCIAR (Fase 12-A/B · docs/MODERATION.md).
 *
 * Una sola, para todo lo que se pueda denunciar en Weë: una publicación hoy, un
 * comentario o un perfil cuando su menú la abra. Lo único que cambia de un sitio
 * a otro es `objetivo`. No hay una hoja por pantalla, porque moderar no es de
 * ninguna pantalla.
 *
 * ── Lo que dice, y lo que se cuida de no decir ──────────────────────────────
 *
 * Al enviar dice «Reporte recibido», que es exactamente lo que ha pasado. No
 * dice que se haya revisado nada ni que se vaya a quitar nada: eso todavía no
 * ocurre, y el botón anterior lo prometía. Si el envío falla, NO da las gracias:
 * dice que no se pudo y deja reintentar. Nunca enseña un identificador, un
 * estado interno ni un error del servidor.
 *
 * ── Forma ───────────────────────────────────────────────────────────────────
 *
 * En el teléfono, la misma hoja inferior que el botón + (`CreateSheet`). En
 * escritorio, el mismo contenido centrado como diálogo. El motivo elegido se
 * marca con un visto además del peso de la letra, y con movimiento reducido no se desliza.
 *
 * Desde el 2026-11-28 es MONOCROMA (petición del dueño): blanco y negro, letra pequeña, filas finas con un icono de
 * línea por motivo (`IconoWee`) y el botón de enviar como un contorno, nunca un relleno de color.
 */
export interface ObjetivoDeLaDenuncia {
  type: ObjetivoDenunciable;
  id: string;
}

interface ReportSheetProps {
  visible: boolean;
  onClose: () => void;
  objetivo: ObjetivoDeLaDenuncia | null;
  /** Desde qué pantalla se abrió. Contexto para el servidor, en minúsculas. */
  surface?: string;
}

type Paso = 'elegir' | 'enviando' | 'recibido' | 'duplicado' | 'fallo';

/* `scale()` encoge en pantallas estrechas —48 se quedaba en 43—, y un objetivo táctil no puede bajar de 44. */
const ALTO_DE_OPCION = Math.max(44, scale(48));
const ALTO_DE_BOTON = Math.max(48, scale(48));
const ALTO_DE_ENLACE = Math.max(44, scale(44));

const CLAVE_DEL_FALLO: Record<FalloDeDenuncia, string> = {
  offline: 'moderation.errorOffline',
  rate_limited: 'moderation.errorRateLimited',
  unavailable: 'moderation.errorUnavailable',
  unknown: 'moderation.errorBody',
};

const ReportSheet: React.FC<ReportSheetProps> = ({ visible, onClose, objetivo, surface }) => {
  const { theme } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { isDesktop, height } = useResponsive();
  const { userProfile } = useUserProfile();
  /* El sentido de lectura sale del idioma activo, no de esta hoja: con árabe se da la vuelta sola. */
  const { contenedor: sentido, texto: sentidoDelTexto } = useDireccion();

  const [paso, setPaso] = useState<Paso>('elegir');
  const [motivo, setMotivo] = useState<MotivoDeReporte | null>(null);
  const [fallo, setFallo] = useState<FalloDeDenuncia>('unknown');
  const [sinMovimiento, setSinMovimiento] = useState(false);
  /* El doble toque se corta aquí y no solo en `disabled`: dos toques en el mismo fotograma llegan los dos. */
  const enviando = useRef(false);
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (vivo.current) setSinMovimiento(!!v); }).catch(() => {});
    return () => { vivo.current = false; };
  }, []);

  /* Cada vez que se abre, empieza de cero: no se hereda el motivo ni el resultado de la denuncia anterior. */
  useEffect(() => {
    if (visible) {
      setPaso('elegir');
      setMotivo(null);
      setFallo('unknown');
      enviando.current = false;
    }
  }, [visible, objetivo?.id]);

  const enviar = useCallback(async () => {
    if (!objetivo || !motivo || enviando.current) return;
    enviando.current = true;
    setPaso('enviando');
    const resultado = await moderationService.denunciar({
      targetType: objetivo.type,
      targetId: objetivo.id,
      reason: motivo,
      actingEntityId: referenciaPublicaDe(userProfile),
      surface,
    });
    enviando.current = false;
    if (!vivo.current) return;
    if (resultado.ok) {
      setPaso(resultado.duplicate ? 'duplicado' : 'recibido');
      AccessibilityInfo.announceForAccessibility(t(resultado.duplicate ? 'moderation.duplicateTitle' : 'moderation.successTitle'));
    } else {
      setFallo(resultado.error);
      setPaso('fallo');
      AccessibilityInfo.announceForAccessibility(t('moderation.errorTitle'));
    }
  }, [objetivo, motivo, userProfile, surface, t]);

  /* Mientras se envía no se cierra: el resultado tiene que llegar a alguien. */
  const cerrar = useCallback(() => { if (paso !== 'enviando') onClose(); }, [paso, onClose]);

  const pista = MOTIVOS_DE_REPORTE.find((m) => m.motivo === motivo)?.pista;
  const terminado = paso === 'recibido' || paso === 'duplicado';
  const ocupado = paso === 'enviando';

  /*
   * DISEÑO MONOCROMO (dueño, 2026-11-28: «blanco y negro, letra elegante, chiquita, con iconos SVG, sin botones
   * amarillos»). Tinta y fondo salen del tema —blanco con texto #1F2937, o la versión oscura con el Perfil Weë—; los
   * grises, del secundario y del borde. Ningún botón relleno de color: enviar es un contorno fino.
   */
  const tinta = theme.colors.text;
  const gris = theme.colors.textSecondary;
  const linea = theme.colors.border;
  const puedeEnviar = !!motivo && !ocupado;

  return (
    <Modal
      visible={visible}
      transparent
      animationType={Platform.OS === 'web' || sinMovimiento ? 'none' : 'slide'}
      onRequestClose={cerrar}
      accessibilityViewIsModal
    >
      <View style={[styles.contenedor, isDesktop && styles.contenedorDeEscritorio]}>
        <TouchableOpacity style={styles.fondo} activeOpacity={1} onPress={cerrar} accessibilityLabel={t('common.close')} accessibilityRole="button" />
        <View
          style={[
            styles.hoja,
            isDesktop ? styles.hojaDeEscritorio : { paddingBottom: Math.max(insets.bottom, SPACING.lg) },
            sentido,
            { backgroundColor: theme.colors.background, borderColor: linea },
          ]}
        >
          {!isDesktop && <View style={[styles.asa, { backgroundColor: linea }]} />}

          {terminado ? (
            <View style={styles.resultado} accessibilityLiveRegion="polite">
              <View style={[styles.sello, { borderColor: tinta }]}>
                <IconoWee name="visto" size={scale(22)} color={tinta} />
              </View>
              <Text style={[styles.titulo, sentidoDelTexto, styles.centrado, { color: tinta }]} accessibilityRole="header">
                {t(paso === 'duplicado' ? 'moderation.duplicateTitle' : 'moderation.successTitle')}
              </Text>
              <Text style={[styles.subtitulo, sentidoDelTexto, styles.centrado, { color: gris }]}>
                {t(paso === 'duplicado' ? 'moderation.duplicateBody' : 'moderation.successBody')}
              </Text>
              <TouchableOpacity
                style={[styles.boton, styles.ancho, { borderColor: tinta }]}
                onPress={onClose}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel={t('common.done')}
              >
                <Text style={[styles.textoDelBoton, { color: tinta }]}>{t('common.done')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={styles.titulos}>
                <Text style={[styles.titulo, sentidoDelTexto, { color: tinta }]} accessibilityRole="header">{t('moderation.report')}</Text>
                <Text style={[styles.subtitulo, sentidoDelTexto, { color: gris }]}>{t('moderation.subtitle')}</Text>
              </View>

              <Text style={[styles.etiqueta, sentidoDelTexto, { color: gris }]}>{t('moderation.chooseReason')}</Text>
              <ScrollView
                style={[styles.lista, { maxHeight: Math.max(scale(200), Math.round(height * 0.46)), borderTopColor: linea }]}
                accessibilityRole="radiogroup"
                accessibilityLabel={t('moderation.chooseReason')}
                keyboardShouldPersistTaps="handled"
              >
                {MOTIVOS_DE_REPORTE.map(({ motivo: m, clave, icono }) => {
                  const elegido = motivo === m;
                  return (
                    <TouchableOpacity
                      key={m}
                      style={[styles.motivo, sentido, { borderBottomColor: linea }]}
                      onPress={() => { if (!ocupado) setMotivo(m); }}
                      disabled={ocupado}
                      activeOpacity={0.6}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: elegido, checked: elegido, disabled: ocupado }}
                      aria-checked={elegido}
                      accessibilityLabel={t(clave)}
                    >
                      <IconoWee name={icono} size={scale(18)} color={elegido ? tinta : gris} />
                      <Text style={[styles.textoDelMotivo, sentidoDelTexto, { color: tinta }, elegido && styles.textoElegido]}>{t(clave)}</Text>
                      {/* La elección no depende solo del peso de la letra: lleva su marca de visto. */}
                      <View style={styles.marca}>
                        {elegido ? <IconoWee name="visto" size={scale(18)} color={tinta} /> : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Qué pasa después, solo en los motivos que lo necesitan (un menor o alguien en peligro, una obra ajena). */}
              {!!pista && (
                <View style={[styles.pista, sentido]} accessibilityLiveRegion="polite">
                  <IconoWee name="info" size={scale(16)} color={gris} />
                  <Text style={[styles.textoDeLaPista, sentidoDelTexto, { color: gris }]}>{t(pista)}</Text>
                </View>
              )}

              {paso === 'fallo' && (
                <View style={[styles.aviso, sentido, { borderColor: tinta }]} accessibilityRole="alert" accessibilityLiveRegion="assertive">
                  <IconoWee name="alerta" size={scale(16)} color={tinta} />
                  <View style={styles.textosDelAviso}>
                    <Text style={[styles.tituloDelAviso, sentidoDelTexto, { color: tinta }]}>{t('moderation.errorTitle')}</Text>
                    <Text style={[styles.textoDeLaPista, sentidoDelTexto, { color: gris }]}>{t(CLAVE_DEL_FALLO[fallo])}</Text>
                  </View>
                </View>
              )}

              <TouchableOpacity
                style={[styles.boton, { borderColor: puedeEnviar ? tinta : linea }]}
                onPress={enviar}
                disabled={!motivo || ocupado}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityState={{ disabled: !motivo || ocupado, busy: ocupado }}
                aria-busy={ocupado}
                accessibilityLabel={ocupado ? t('moderation.sending') : t('moderation.send')}
              >
                {ocupado
                  ? <ActivityIndicator color={tinta} />
                  : <Text style={[styles.textoDelBoton, { color: puedeEnviar ? tinta : gris }]}>{t('moderation.send')}</Text>}
              </TouchableOpacity>

              <TouchableOpacity style={styles.cancelar} onPress={cerrar} disabled={ocupado} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
                <Text style={[styles.textoDeCancelar, { color: gris }]}>{t('common.cancel')}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  contenedorDeEscritorio: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  fondo: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(17,17,17,0.40)',
  },
  hoja: {
    borderTopLeftRadius: BORDER_RADIUS.xl,
    borderTopRightRadius: BORDER_RADIUS.xl,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    gap: SPACING.sm,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  hojaDeEscritorio: {
    borderRadius: BORDER_RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.lg,
    maxWidth: 420,
  },
  asa: {
    width: scale(36),
    height: 3,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: SPACING.xs,
  },
  titulos: {
    gap: 2,
  },
  titulo: {
    fontSize: FONT_SIZE.md,
    fontWeight: FONT_WEIGHT.semibold,
  },
  subtitulo: {
    fontSize: FONT_SIZE.xs,
    lineHeight: Math.round(FONT_SIZE.xs * 1.45),
  },
  centrado: {
    textAlign: 'center',
  },
  etiqueta: {
    fontSize: FONT_SIZE.xs,
    marginTop: SPACING.xs,
  },
  lista: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  motivo: {
    minHeight: ALTO_DE_OPCION,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.xs,
    /* Aire al final para que la marca de visto no choque con la barra de desplazamiento (lado lógico: vale en RTL). */
    paddingEnd: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  textoDelMotivo: {
    flex: 1,
    fontSize: FONT_SIZE.sm,
  },
  textoElegido: {
    fontWeight: FONT_WEIGHT.semibold,
  },
  marca: {
    width: scale(18),
    alignItems: 'center',
  },
  pista: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  textoDeLaPista: {
    flex: 1,
    fontSize: FONT_SIZE.xs,
    lineHeight: Math.round(FONT_SIZE.xs * 1.45),
  },
  aviso: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  textosDelAviso: {
    flex: 1,
    gap: 2,
  },
  tituloDelAviso: {
    fontSize: FONT_SIZE.xs,
    fontWeight: FONT_WEIGHT.semibold,
  },
  boton: {
    minHeight: ALTO_DE_BOTON,
    borderRadius: BORDER_RADIUS.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.xs,
  },
  ancho: {
    alignSelf: 'stretch',
  },
  textoDelBoton: {
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.semibold,
  },
  cancelar: {
    minHeight: ALTO_DE_ENLACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoDeCancelar: {
    fontSize: FONT_SIZE.xs,
  },
  resultado: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingTop: SPACING.md,
  },
  sello: {
    width: scale(44),
    height: scale(44),
    borderRadius: scale(22),
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default ReportSheet;

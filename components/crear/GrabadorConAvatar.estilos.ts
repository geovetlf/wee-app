/* Estilos del grabador con avatar: la misma cámara a pantalla completa y el mismo contador que el grabador de Weëls. */
import { StyleSheet } from 'react-native';
import { FONT_SIZE, FONT_WEIGHT, SPACING } from '../../constants/design';

/** Dorado de Weë (#F5B731) y el texto oscuro que se lee encima. */
export const DORADO = '#F5B731';
const TEXTO_SOBRE_DORADO = '#1F2937';

export const estilosGrabadorConAvatar = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: '#000' },
  camara: { flex: 1 },
  arriba: { position: 'absolute', top: 48, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.lg },
  botonRedondo: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  glifo: { color: '#FFFFFF', fontSize: 22, fontWeight: FONT_WEIGHT.semibold },
  contador: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.55)' },
  punto: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#EF4444' },
  contadorTexto: { color: '#FFFFFF', fontSize: FONT_SIZE.base, fontWeight: FONT_WEIGHT.semibold, fontVariant: ['tabular-nums'] },
  avisos: { position: 'absolute', top: 108, left: 0, right: 0, alignItems: 'center', gap: 8, paddingHorizontal: SPACING.xl },
  aviso: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.55)', maxWidth: '100%' },
  avisoTexto: { color: '#FFFFFF', fontSize: FONT_SIZE.sm, textAlign: 'center' },
  avisoError: { backgroundColor: 'rgba(239,68,68,0.9)' },
  abajo: { position: 'absolute', bottom: 28, left: 0, right: 0, alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.xl },
  privacidad: { color: 'rgba(255,255,255,0.75)', fontSize: FONT_SIZE.xs, textAlign: 'center' },
  modos: { flexDirection: 'row', gap: 8, padding: 4, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.45)' },
  modo: { minHeight: 44, minWidth: 44, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  modoActivo: { backgroundColor: DORADO },
  modoTexto: { color: '#FFFFFF', fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
  modoTextoActivo: { color: TEXTO_SOBRE_DORADO },
  // Filtros gratis: pestañas (Filtros · Retoque · Efectos) y su panel
  pestanas: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.45)' },
  pestana: { minHeight: 40, minWidth: 44, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  pestanaActiva: { backgroundColor: 'rgba(255,255,255,0.92)' },
  pestanaTexto: { color: '#FFFFFF', fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
  pestanaTextoActiva: { color: TEXTO_SOBRE_DORADO },
  panel: { alignSelf: 'stretch', flexGrow: 0 },
  panelFila: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
  panelColumna: { alignSelf: 'stretch', alignItems: 'center', gap: 8 },
  panelNota: { color: 'rgba(255,255,255,0.8)', fontSize: FONT_SIZE.xs, textAlign: 'center' },
  opcion: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  opcionActiva: { backgroundColor: DORADO, borderColor: DORADO },
  opcionTexto: { color: '#FFFFFF', fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.medium, maxWidth: 140 },
  opcionTextoActivo: { color: TEXTO_SOBRE_DORADO, fontWeight: FONT_WEIGHT.semibold },
  muestra: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)' },
  miniatura: { width: 26, height: 26 },
  barra: { alignSelf: 'stretch', height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' },
  barraLlena: { height: 4, backgroundColor: DORADO },
  disparador: { width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  disparadorGrabar: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#EF4444' },
  disparadorParar: { width: 30, height: 30, borderRadius: 6, backgroundColor: '#EF4444' },
  permiso: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 20, paddingHorizontal: SPACING.xl },
  permisoTexto: { color: '#FFFFFF', fontSize: FONT_SIZE.md, textAlign: 'center' },
  permisoBoton: { paddingHorizontal: 28, paddingVertical: 12, borderRadius: 24, minHeight: 44, justifyContent: 'center', backgroundColor: DORADO },
  permisoBotonTexto: { color: TEXTO_SOBRE_DORADO, fontSize: FONT_SIZE.base, fontWeight: FONT_WEIGHT.semibold },
  permisoCancelar: { color: 'rgba(255,255,255,0.6)', fontSize: FONT_SIZE.sm, marginTop: 8 },
});

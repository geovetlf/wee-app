/* Estilos compartidos por las dos piezas que graban un Weël (teléfono y web): cámara a pantalla completa, mismo contador. */
import { StyleSheet } from 'react-native';
import { MARCA } from '../../constants/marca';
import { FONT_SIZE, FONT_WEIGHT, SPACING } from '../../constants/design';

export const estilosDelGrabador = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: '#000' },
  camara: { flex: 1 },
  arriba: { position: 'absolute', top: 48, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.lg },
  botonRedondo: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  contador: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.55)' },
  punto: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#EF4444' },
  contadorTexto: { color: '#FFFFFF', fontSize: FONT_SIZE.base, fontWeight: FONT_WEIGHT.semibold, fontVariant: ['tabular-nums'] },
  abajo: { position: 'absolute', bottom: 40, left: 0, right: 0, alignItems: 'center', gap: SPACING.lg, paddingHorizontal: SPACING.xl },
  barra: { alignSelf: 'stretch', height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' },
  barraLlena: { height: 4, backgroundColor: MARCA.primario },
  disparador: { width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  disparadorGrabar: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#EF4444' },
  disparadorParar: { width: 30, height: 30, borderRadius: 6, backgroundColor: '#EF4444' },
  permiso: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 20, paddingHorizontal: SPACING.xl },
  permisoTexto: { color: '#FFFFFF', fontSize: FONT_SIZE.md, textAlign: 'center' },
  permisoBoton: { paddingHorizontal: 28, paddingVertical: 12, borderRadius: 24, minHeight: 44, justifyContent: 'center', overflow: 'hidden' },
  permisoBotonTexto: { color: MARCA.sobrePrimario, fontSize: FONT_SIZE.base, fontWeight: FONT_WEIGHT.semibold },
  permisoCancelar: { color: 'rgba(255,255,255,0.6)', fontSize: FONT_SIZE.sm, marginTop: 8 },
});

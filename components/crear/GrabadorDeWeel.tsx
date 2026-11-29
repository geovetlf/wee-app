/*
 * GRABAR UN WEËL CON LA CÁMARA (decisión del dueño, 2026-11-28: «Weël tiene que ser para un vídeo: o subir un vídeo,
 * o la cámara, se filma él y lo sube»). QA-15 de la auditoría UX (2026-11-27): la cámara del compositor solo hacía
 * fotos; esta es la que graba.
 *
 * Teléfono: `expo-camera` en modo vídeo, con la cámara frontal por defecto —quien graba un Weël casi siempre se
 * filma a sí mismo—, tope de MAX_WEEL_SEC que corta solo (`maxDuration`) y contador visible «12 s / 30 s» con su
 * barra. La web tiene su propia pieza (`GrabadorDeWeel.web.tsx`), con la misma interfaz.
 *
 * Aquí no se sube ni se publica nada: se devuelve la dirección local del vídeo y el compositor sigue.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Modal, StatusBar, Text, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useIdioma } from '../../contexts/IdiomaContext';
import { formatearNumero } from '../../i18n/formato';
import { IconoWee } from '../icons/IconoWee';
import { RellenoDeMarca } from '../GradienteDeMarca';
import { MAX_WEEL_SEC } from '../../utils/publicacionDeWeeAi';
import { estilosDelGrabador } from './GrabadorDeWeel.estilos';
import type { GrabadorDeWeelProps } from './GrabadorDeWeel.tipos';

export type { GrabadorDeWeelProps } from './GrabadorDeWeel.tipos';

/** En el teléfono la cámara del sistema siempre puede grabar vídeo. */
export const puedeGrabarWeel = (): boolean => true;

const GrabadorDeWeel: React.FC<GrabadorDeWeelProps> = ({ visible, onCerrar, onListo, onFallo, maxSegundos = MAX_WEEL_SEC }) => {
  /* El tope de esta toma: MAX_WEEL_SEC, o 15 s si el Weël se va a transformar con WITE (Perfil Weë, dueño 2026-11-28). */
  const tope = maxSegundos;
  const { t, locale } = useIdioma();
  const camara = useRef<CameraView>(null);
  const [permisoCamara, pedirCamara] = useCameraPermissions();
  const [permisoMicro, pedirMicro] = useMicrophonePermissions();
  const [frente, setFrente] = useState<'front' | 'back'>('front');
  const [grabando, setGrabando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const inicio = useRef(0);
  /* Cerrar mientras graba descarta la toma: parar la cámara resuelve recordAsync y no debe ponerse como el vídeo del Weël. */
  const descartada = useRef(false);

  /* El contador corre mientras se graba; el corte al tope lo hace la cámara (`maxDuration`). */
  useEffect(() => {
    if (!grabando) return;
    const id = setInterval(() => setSegundos(Math.min(tope, (Date.now() - inicio.current) / 1000)), 200);
    return () => clearInterval(id);
  }, [grabando]);

  useEffect(() => { if (!visible) { setGrabando(false); setSegundos(0); } }, [visible]);

  if (!visible) return null;

  const segs = (v: number) => formatearNumero(v, locale, { style: 'unit', unit: 'second', unitDisplay: 'narrow', maximumFractionDigits: 0 });

  const empezar = async () => {
    if (!camara.current || grabando) return;
    inicio.current = Date.now();
    descartada.current = false;
    setSegundos(0);
    setGrabando(true);
    try {
      const video = await camara.current.recordAsync({ maxDuration: tope });
      const dura = Math.min(tope, (Date.now() - inicio.current) / 1000);
      setGrabando(false);
      if (video?.uri && !descartada.current) onListo(video.uri, dura);
    } catch {
      setGrabando(false);
      if (!descartada.current) onFallo();
    }
  };

  const parar = () => { camara.current?.stopRecording(); };

  const cerrar = () => {
    if (grabando) { descartada.current = true; camara.current?.stopRecording(); }
    onCerrar();
  };

  const sinPermiso = !permisoCamara?.granted || !permisoMicro?.granted;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={cerrar} supportedOrientations={['portrait']}>
      <StatusBar barStyle="light-content" backgroundColor="#000" />
      {sinPermiso ? (
        <View style={s.permiso}>
          <IconoWee name="camara" size={56} color="#A3A3A3" />
          <Text style={s.permisoTexto}>{t('composer.weelCameraNeeded')}</Text>
          <TouchableOpacity
            style={s.permisoBoton}
            onPress={async () => { if (!permisoCamara?.granted) await pedirCamara(); if (!permisoMicro?.granted) await pedirMicro(); }}
            accessibilityRole="button"
          >
            <RellenoDeMarca radio={24} />
            <Text style={s.permisoBotonTexto}>{t('composer.weelAllow')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={cerrar} accessibilityRole="button" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Text style={s.permisoCancelar}>{t('common.cancel')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={s.fondo}>
          <CameraView ref={camara} style={s.camara} facing={frente} mode="video" mute={false} />

          <View style={s.arriba}>
            <TouchableOpacity onPress={cerrar} style={s.botonRedondo} accessibilityRole="button" accessibilityLabel={t('common.back')}>
              <IconoWee name="cerrar" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            {/* El contador SIEMPRE a la vista: cuánto llevas de cuánto cabe. */}
            <View style={s.contador} accessible accessibilityRole="timer" accessibilityLiveRegion="polite"
              accessibilityLabel={t('composer.weelRecordCounter', { transcurrido: segs(segundos), maximo: segs(tope) })}>
              {grabando ? <View style={s.punto} /> : null}
              <Text style={s.contadorTexto}>{t('composer.weelRecordCounter', { transcurrido: segs(segundos), maximo: segs(tope) })}</Text>
            </View>
            <TouchableOpacity
              onPress={() => setFrente((f) => (f === 'front' ? 'back' : 'front'))}
              disabled={grabando}
              style={[s.botonRedondo, grabando && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityLabel={t('composer.weelFlipCamera')}
              accessibilityState={{ disabled: grabando }}
            >
              <IconoWee name="recargar" size={24} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={s.abajo}>
            <View style={s.barra}><View style={[s.barraLlena, { width: `${(segundos / tope) * 100}%` }]} /></View>
            <TouchableOpacity
              onPress={grabando ? parar : empezar}
              style={s.disparador}
              accessibilityRole="button"
              accessibilityLabel={t(grabando ? 'composer.weelRecordStop' : 'composer.weelRecordStart')}
            >
              <View style={grabando ? s.disparadorParar : s.disparadorGrabar} />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </Modal>
  );
};

const s = estilosDelGrabador;

export default GrabadorDeWeel;

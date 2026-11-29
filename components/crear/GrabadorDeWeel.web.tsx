/*
 * GRABAR UN WEËL EN LA WEB (decisión del dueño, 2026-11-28; QA-15). La misma interfaz que la pieza del teléfono
 * (`GrabadorDeWeel.tsx`): cámara del navegador (`getUserMedia`) + `MediaRecorder`, frontal por defecto, contador
 * visible «12 s / 30 s» con barra, y corte automático a los MAX_WEEL_SEC.
 *
 * SOLO SE OFRECE SI EL NAVEGADOR GRABA EN MP4. El Storage de Weë acepta vídeo MP4 o QuickTime
 * (`storage.rules`, `videos/posts`), y un WebM etiquetado como MP4 sería mentirle al reproductor. Donde no hay
 * MP4 (p. ej. Firefox) `puedeGrabarWeel()` dice que no y el compositor ofrece solo «Subir de la galería», con
 * su aviso. Nada de esto sube ni publica: devuelve la dirección local del vídeo.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useIdioma } from '../../contexts/IdiomaContext';
import { formatearNumero } from '../../i18n/formato';
import { IconoWee } from '../icons/IconoWee';
import { RellenoDeMarca } from '../GradienteDeMarca';
import { MAX_WEEL_SEC } from '../../utils/publicacionDeWeeAi';
import { estilosDelGrabador as s } from './GrabadorDeWeel.estilos';
import type { GrabadorDeWeelProps } from './GrabadorDeWeel.tipos';

export type { GrabadorDeWeelProps } from './GrabadorDeWeel.tipos';

const TIPOS_MP4 = ['video/mp4;codecs=avc1,mp4a', 'video/mp4;codecs=avc1', 'video/mp4'];

const tipoMp4 = (): string | null => {
  if (typeof window === 'undefined' || typeof (window as any).MediaRecorder === 'undefined') return null;
  const MR = (window as any).MediaRecorder;
  if (typeof MR.isTypeSupported !== 'function') return null;
  return TIPOS_MP4.find((t) => MR.isTypeSupported(t)) ?? null;
};

/** ¿Puede este navegador grabar un Weël que el Storage de Weë acepte? */
export const puedeGrabarWeel = (): boolean =>
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && tipoMp4() !== null;

const GrabadorDeWeel: React.FC<GrabadorDeWeelProps> = ({ visible, onCerrar, onListo, onFallo, maxSegundos = MAX_WEEL_SEC }) => {
  /* El tope de esta toma: MAX_WEEL_SEC, o 15 s si el Weël se va a transformar con WITE (Perfil Weë, dueño 2026-11-28). */
  const tope = maxSegundos;
  const { t, locale } = useIdioma();
  const video = useRef<HTMLVideoElement | null>(null);
  const flujo = useRef<MediaStream | null>(null);
  const grabador = useRef<MediaRecorder | null>(null);
  const trozos = useRef<Blob[]>([]);
  const inicio = useRef(0);
  const corte = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [frente, setFrente] = useState<'user' | 'environment'>('user');
  const [estado, setEstado] = useState<'pidiendo' | 'lista' | 'grabando' | 'sinPermiso'>('pidiendo');
  const [segundos, setSegundos] = useState(0);
  /* «Permitir» vuelve a pedir la cámara: el navegador solo pregunta otra vez si se vuelve a llamar a getUserMedia. */
  const [intento, setIntento] = useState(0);

  const soltar = useCallback(() => {
    if (corte.current) clearTimeout(corte.current);
    corte.current = null;
    flujo.current?.getTracks().forEach((p) => p.stop());
    flujo.current = null;
  }, []);

  /* Abrir la cámara (y el micrófono) al mostrarse; soltarlos siempre al cerrarse. */
  useEffect(() => {
    if (!visible) return;
    let vivo = true;
    setEstado('pidiendo');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: frente, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: true })
      .then((m) => {
        if (!vivo) { m.getTracks().forEach((p) => p.stop()); return; }
        flujo.current = m;
        if (video.current) { video.current.srcObject = m; video.current.play().catch(() => undefined); }
        setEstado('lista');
      })
      .catch(() => { if (vivo) setEstado('sinPermiso'); });
    return () => { vivo = false; soltar(); };
  }, [visible, frente, intento, soltar]);

  useEffect(() => {
    if (estado !== 'grabando') return;
    const id = setInterval(() => setSegundos(Math.min(tope, (Date.now() - inicio.current) / 1000)), 200);
    return () => clearInterval(id);
  }, [estado]);

  useEffect(() => { if (!visible) setSegundos(0); }, [visible]);

  if (!visible) return null;

  const segs = (v: number) => formatearNumero(v, locale, { style: 'unit', unit: 'second', unitDisplay: 'narrow', maximumFractionDigits: 0 });
  const contador = t('composer.weelRecordCounter', { transcurrido: segs(segundos), maximo: segs(tope) });

  const empezar = () => {
    const tipo = tipoMp4();
    if (!flujo.current || !tipo) { onFallo(); return; }
    try {
      const r = new MediaRecorder(flujo.current, { mimeType: tipo });
      trozos.current = [];
      r.ondataavailable = (e) => { if (e.data && e.data.size > 0) trozos.current.push(e.data); };
      r.onstop = () => {
        const dura = Math.min(tope, (Date.now() - inicio.current) / 1000);
        const blob = new Blob(trozos.current, { type: 'video/mp4' });
        trozos.current = [];
        soltar();
        if (blob.size > 0) onListo(URL.createObjectURL(blob), dura); else onFallo();
      };
      grabador.current = r;
      inicio.current = Date.now();
      setSegundos(0);
      r.start(250);
      setEstado('grabando');
      /* El tope corta solo, como `maxDuration` en el teléfono. */
      corte.current = setTimeout(() => { if (r.state !== 'inactive') r.stop(); }, tope * 1000);
    } catch {
      onFallo();
    }
  };

  const parar = () => { const r = grabador.current; if (r && r.state !== 'inactive') r.stop(); };

  const cerrar = () => {
    const r = grabador.current;
    if (r && r.state !== 'inactive') { r.onstop = null; r.stop(); }
    grabador.current = null;
    soltar();
    onCerrar();
  };

  const grabando = estado === 'grabando';

  return (
    <View style={[StyleSheet.absoluteFill, w.capa]} accessibilityViewIsModal>
      {estado === 'sinPermiso' ? (
        <View style={s.permiso}>
          <IconoWee name="camara" size={56} color="#A3A3A3" />
          <Text style={s.permisoTexto}>{t('composer.weelCameraNeeded')}</Text>
          <TouchableOpacity style={s.permisoBoton} onPress={() => setIntento((i) => i + 1)} accessibilityRole="button">
            <RellenoDeMarca radio={24} />
            <Text style={s.permisoBotonTexto}>{t('composer.weelAllow')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={cerrar} accessibilityRole="button">
            <Text style={s.permisoCancelar}>{t('common.cancel')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={s.fondo}>
          {/* Espejo con la frontal, como cualquier cámara de selfi; el archivo grabado no va espejado. */}
          {React.createElement('video', {
            ref: video, muted: true, playsInline: true, autoPlay: true,
            style: { width: '100%', height: '100%', objectFit: 'cover', backgroundColor: '#000', transform: frente === 'user' ? 'scaleX(-1)' : undefined },
          })}

          <View style={s.arriba}>
            <TouchableOpacity onPress={cerrar} style={s.botonRedondo} accessibilityRole="button" accessibilityLabel={t('common.back')}>
              <IconoWee name="cerrar" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={s.contador} accessible accessibilityRole="timer" accessibilityLiveRegion="polite" accessibilityLabel={contador}>
              {grabando ? <View style={s.punto} /> : null}
              <Text style={s.contadorTexto}>{contador}</Text>
            </View>
            <TouchableOpacity
              onPress={() => setFrente((f) => (f === 'user' ? 'environment' : 'user'))}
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
              disabled={estado === 'pidiendo'}
              style={[s.disparador, estado === 'pidiendo' && { opacity: 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel={t(grabando ? 'composer.weelRecordStop' : 'composer.weelRecordStart')}
              accessibilityState={{ disabled: estado === 'pidiendo' }}
            >
              <View style={grabando ? s.disparadorParar : s.disparadorGrabar} />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
};

const w = StyleSheet.create({
  capa: { position: 'fixed' as any, zIndex: 1000, backgroundColor: '#000' },
});

export default GrabadorDeWeel;

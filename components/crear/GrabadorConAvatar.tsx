/*
 * GRABAR UN WEËL CON EL AVATAR DEL PERFIL WEË ENCIMA DE LA CÁMARA (decisión del dueño, 2026-11-28: es lo POR DEFECTO
 * al grabar con el Perfil Weë, hasta 30 s).
 *
 * Misma interfaz que `GrabadorDeWeel` (props `GrabadorDeWeelProps` + `avatar` e `imagenAvatar`) para poder cambiar uno
 * por otro en el compositor. La cámara, el avatar y la grabación son la vista nativa `AvatarEnVivoView`
 * (modules/avatar-en-vivo): todo ocurre en el teléfono, gratis, y la cara no sale de él. Aquí solo hay interfaz:
 * permisos, selector de modo, contador, avisos y errores traducidos.
 *
 * DECISIÓN DEL DUEÑO (2026-11-29): el avatar es SOLO la foto del propio Perfil Weë de quien graba. Este grabador no
 * ofrece galería ni otra imagen: recibe `imagenAvatar` ya decidida por `fuenteDelAvatar` (utils/avatarEnVivoFuente.ts).
 * «Elegir foto de la galería» existe únicamente en PruebaAvatarEnVivoScreen (solo con PRUEBA_AVATAR).
 *
 * Cómo se engancha en el grabador del compositor: modules/avatar-en-vivo/ENGANCHE.md.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Modal, StatusBar, Text, TouchableOpacity, View } from 'react-native';
import { useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useIdioma } from '../../contexts/IdiomaContext';
import { formatearNumero } from '../../i18n/formato';
import { IconoWee } from '../icons/IconoWee';
import { RellenoDeMarca } from '../GradienteDeMarca';
import { AvatarEnVivoView, avatarEnVivoDisponible } from '../../modules/avatar-en-vivo';
import type {
  AvatarEnVivoViewRef,
  AvatarPreparado,
  CamaraAvatar,
  CodigoDeError,
  EstadoAvatarEnVivo,
  ModoAvatar,
} from '../../modules/avatar-en-vivo';
import { estilosGrabadorConAvatar as s } from './GrabadorConAvatar.estilos';
import LimiteDelGrabador from './LimiteDelGrabador';

/** Misma forma que `GrabadorDeWeelProps` (PR #50), más el avatar. */
export interface GrabadorConAvatarProps {
  visible: boolean;
  onCerrar: () => void;
  /** El vídeo grabado: su dirección local y cuánto dura, en segundos. */
  onListo: (uri: string, segundos: number) => void;
  /** Si la grabación falla (cámara ocupada, codificador…). */
  onFallo: () => void;
  /** Tope de la toma en segundos. Por defecto y como máximo, 30. */
  maxSegundos?: number;
  /** El avatar ya preparado (`useAvatarPreparado`), o null si no está listo: entonces se ve la cámara sin filtro. */
  avatar: AvatarPreparado | null;
  /** La imagen del avatar del Perfil Weë (https://, file://…). */
  imagenAvatar: string | null;
  /** Salida discreta hacia la cámara normal del teléfono. Solo se pinta si viene (quien llama cierra este grabador). */
  onCamaraNormal?: () => void;
  /** HUD de depuración del avatar en la vista previa (solo la pantalla de prueba). */
  depuracion?: boolean;
}

/** El avatar en vivo graba hasta 30 s (límite del módulo y decisión del dueño). */
const TOPE_AVATAR_SEG = 30;

/** true si este teléfono puede grabar con el avatar encima (módulo nativo + OpenGL ES 3 + cámara + H.264). */
export const puedeGrabarConAvatar = (): boolean => avatarEnVivoDisponible();

const MODOS: ReadonlyArray<{ id: ModoAvatar; clave: string }> = [
  { id: 'avatar', clave: 'avatarLive.modeAvatar' },
  { id: 'off', clave: 'avatarLive.modeOff' },
];

/** La clave de texto de cada error del módulo. */
function claveDeError(codigo: CodigoDeError): string {
  switch (codigo) {
    case 'sin-permiso-camara': return 'avatarLive.errPermCamera';
    case 'sin-permiso-microfono': return 'avatarLive.errPermMic';
    case 'camara-ocupada': return 'avatarLive.errCameraBusy';
    case 'detector-no-disponible': return 'avatarLive.errDetector';
    case 'avatar-invalido': return 'avatarLive.errAvatar';
    case 'grabacion-fallida': return 'avatarLive.errRecording';
    case 'ya-grabando': return 'avatarLive.errBusy';
    case 'no-soportado': return 'avatarLive.errUnsupported';
    case 'no-grabando': return 'avatarLive.errGeneric';
  }
}

const GrabadorConAvatar: React.FC<GrabadorConAvatarProps> = ({
  visible, onCerrar, onListo, onFallo, maxSegundos, avatar, imagenAvatar, onCamaraNormal, depuracion,
}) => {
  const tope = Math.max(1, Math.min(maxSegundos ?? TOPE_AVATAR_SEG, TOPE_AVATAR_SEG));
  const { t, locale } = useIdioma();
  const vista = useRef<AvatarEnVivoViewRef>(null);
  const [permisoCamara, pedirCamara] = useCameraPermissions();
  const [permisoMicro, pedirMicro] = useMicrophonePermissions();
  const [camara, setCamara] = useState<CamaraAvatar>('frontal');
  const [modo, setModo] = useState<ModoAvatar>('avatar');
  const [grabando, setGrabando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [estado, setEstado] = useState<EstadoAvatarEnVivo | null>(null);
  const [mensajeError, setMensajeError] = useState<string | null>(null);
  const inicio = useRef(0);
  /* Cerrar mientras graba descarta la toma: parar resuelve `grabar` y no debe ponerse como el vídeo del Weël. */
  const descartada = useRef(false);
  /* Un fallo de grabación puede llegar por onError y por el rechazo de `grabar`: se avisa una sola vez. */
  const fallo = useRef(false);

  useEffect(() => {
    if (!grabando) return;
    const id = setInterval(() => setSegundos(Math.min(tope, (Date.now() - inicio.current) / 1000)), 200);
    return () => clearInterval(id);
  }, [grabando, tope]);

  useEffect(() => {
    if (visible) return;
    setGrabando(false);
    setSegundos(0);
    setEstado(null);
    setMensajeError(null);
    setModo('avatar');
    setCamara('frontal');
  }, [visible]);

  if (!visible) return null;

  const segs = (v: number) =>
    formatearNumero(v, locale, { style: 'unit', unit: 'second', unitDisplay: 'narrow', maximumFractionDigits: 0 });
  const textoContador = t('avatarLive.counter', { transcurrido: segs(segundos), maximo: segs(tope) });

  const fallar = (codigo: CodigoDeError) => {
    if (fallo.current) return;
    fallo.current = true;
    setGrabando(false);
    setMensajeError(t(claveDeError(codigo)));
    if (!descartada.current) onFallo();
  };

  const alError = (e: { nativeEvent: { codigo: CodigoDeError } }) => {
    const codigo = e.nativeEvent.codigo;
    if (codigo === 'grabacion-fallida') {
      fallar(codigo);
      return;
    }
    setMensajeError(t(claveDeError(codigo)));
    /* Sin detector o con un avatar que no vale, la cámara sigue pero sin filtro. */
    if (codigo === 'detector-no-disponible' || codigo === 'avatar-invalido') setModo('off');
  };

  const empezar = () => {
    const v = vista.current;
    if (!v || grabando) return;
    inicio.current = Date.now();
    descartada.current = false;
    fallo.current = false;
    setMensajeError(null);
    setSegundos(0);
    setGrabando(true);
    v.grabar({ maxSegundos: tope })
      .then((r) => {
        setGrabando(false);
        if (!descartada.current) onListo(r.uri, r.duracionMs / 1000);
      })
      .catch(() => fallar('grabacion-fallida'));
  };

  const parar = () => {
    vista.current?.pararGrabacion().catch(() => undefined);
  };

  const cerrar = () => {
    if (grabando) {
      descartada.current = true;
      vista.current?.pararGrabacion().catch(() => undefined);
    }
    onCerrar();
  };

  const sinPermiso = !permisoCamara?.granted || !permisoMicro?.granted;
  /* Con avatar, la grabación va en negro hasta verificar la orientación de la cámara: se avisa y no se deja grabar. */
  const verificando = modo !== 'off' && !grabando && estado?.orientacion !== 'verificada';
  const aviso = modo === 'off' || !estado
    ? null
    : verificando
      ? 'avatarLive.calibrating'
      : estado.cara === 'calibrando'
      ? 'avatarLive.hintCalibrating'
      : estado.cara === 'sin-cara'
        ? 'avatarLive.hintNoFace'
        : null;
  const avatarSimple = modo !== 'off' && avatar?.tipo === 'simple';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={cerrar} supportedOrientations={['portrait']}>
      <StatusBar barStyle="light-content" backgroundColor="#000" />
      {sinPermiso ? (
        <View style={s.permiso}>
          <IconoWee name="camara" size={56} color="#A3A3A3" />
          <Text style={s.permisoTexto}>{t('avatarLive.permissionNeeded')}</Text>
          <TouchableOpacity
            style={s.permisoBoton}
            onPress={async () => {
              if (!permisoCamara?.granted) await pedirCamara();
              if (!permisoMicro?.granted) await pedirMicro();
            }}
            accessibilityRole="button"
            accessibilityLabel={t('avatarLive.allow')}
          >
            <RellenoDeMarca radio={24} />
            <Text style={s.permisoBotonTexto}>{t('avatarLive.allow')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={cerrar}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={s.permisoCancelar}>{t('common.cancel')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={s.fondo}>
          <AvatarEnVivoView
            ref={vista}
            style={s.camara}
            activa={visible}
            camara={camara}
            modo={modo}
            avatar={imagenAvatar ? avatar : null}
            imagenAvatar={imagenAvatar}
            depuracion={depuracion}
            onEstado={(e) => setEstado(e.nativeEvent)}
            onError={alError}
          />

          <View style={s.arriba}>
            <TouchableOpacity
              onPress={cerrar}
              style={s.botonRedondo}
              accessibilityRole="button"
              accessibilityLabel={t('avatarLive.close')}
            >
              <Text style={s.glifo}>✕</Text>
            </TouchableOpacity>
            <View
              style={s.contador}
              accessible
              accessibilityRole="timer"
              accessibilityLiveRegion="polite"
              accessibilityLabel={textoContador}
            >
              {grabando ? <View style={s.punto} /> : null}
              <Text style={s.contadorTexto}>{textoContador}</Text>
            </View>
            <TouchableOpacity
              onPress={() => setCamara((c) => (c === 'frontal' ? 'trasera' : 'frontal'))}
              disabled={grabando}
              style={[s.botonRedondo, grabando && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityLabel={t('avatarLive.flipCamera')}
              accessibilityState={{ disabled: grabando }}
            >
              <Text style={s.glifo}>⟲</Text>
            </TouchableOpacity>
          </View>

          <View style={s.avisos} pointerEvents="none">
            {mensajeError ? (
              <View style={[s.aviso, s.avisoError]} accessibilityLiveRegion="polite">
                <Text style={s.avisoTexto}>{mensajeError}</Text>
              </View>
            ) : null}
            {aviso ? (
              <View style={s.aviso} accessibilityLiveRegion="polite">
                <Text style={s.avisoTexto}>{t(aviso)}</Text>
              </View>
            ) : null}
            {avatarSimple ? (
              <View style={s.aviso}>
                <Text style={s.avisoTexto}>{t('avatarLive.photoWithoutFace')}</Text>
              </View>
            ) : null}
          </View>

          <View style={s.abajo}>
            {/* «Tu cara no sale del teléfono» solo es verdad con filtro: en «Sin filtro» se graba la cámara tal cual. */}
            {modo !== 'off' ? <Text style={s.privacidad}>{t('avatarLive.privacy')}</Text> : null}
            <View style={s.modos} accessibilityRole="radiogroup" accessibilityLabel={t('avatarLive.modesLabel')}>
              {MODOS.map((m) => {
                const activo = modo === m.id;
                return (
                  <TouchableOpacity
                    key={m.id}
                    onPress={() => setModo(m.id)}
                    disabled={grabando}
                    style={[s.modo, activo && s.modoActivo, grabando && !activo && { opacity: 0.5 }]}
                    accessibilityRole="radio"
                    accessibilityLabel={t(m.clave)}
                    accessibilityState={{ selected: activo, disabled: grabando }}
                  >
                    <Text style={[s.modoTexto, activo && s.modoTextoActivo]}>{t(m.clave)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={s.barra}>
              <View style={[s.barraLlena, { width: `${(segundos / tope) * 100}%` }]} />
            </View>
            <TouchableOpacity
              onPress={grabando ? parar : empezar}
              style={[s.disparador, verificando && { opacity: 0.4 }]}
              disabled={verificando}
              accessibilityRole="button"
              accessibilityState={{ disabled: verificando }}
              accessibilityLabel={t(grabando ? 'avatarLive.recordStop' : 'avatarLive.recordStart')}
            >
              <View style={grabando ? s.disparadorParar : s.disparadorGrabar} />
            </TouchableOpacity>
            {onCamaraNormal && !grabando ? (
              <TouchableOpacity
                onPress={onCamaraNormal}
                style={{ alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 12 }}
                accessibilityRole="button"
                accessibilityLabel={t('avatarLive.normalCamera')}
              >
                <Text style={{ color: '#D4D4D4', fontSize: 13, textDecorationLine: 'underline' }}>
                  {t('avatarLive.normalCamera')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      )}
    </Modal>
  );
};

/* Cualquier fallo del avatar en vivo se queda dentro del grabador (aviso + cámara normal), nunca tumba la app. */
const GrabadorConAvatarProtegido: React.FC<GrabadorConAvatarProps> = (props) => (
  <LimiteDelGrabador visible={props.visible} onCerrar={props.onCerrar} onCamaraNormal={props.onCamaraNormal}>
    <GrabadorConAvatar {...props} />
  </LimiteDelGrabador>
);

export default GrabadorConAvatarProtegido;

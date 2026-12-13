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
 *
 * FILTROS GRATIS (decisión del dueño, 2026-11-29): la misma cámara ofrece filtros de color, retoque de piel y efectos
 * (piezas del dueño: constants/piezasWeel.ts). Todo lo pinta la GPU del teléfono y se graba en el MP4. Funciona CON
 * avatar (Perfil Weë con foto) y SIN avatar (`imagenAvatar` null: Perfil Real o Perfil Weë sin foto), y entonces no
 * hay selector de modo: la cámara va siempre «sin filtro» de avatar.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, ScrollView, StatusBar, Text, TouchableOpacity, View } from 'react-native';
import { useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useIdioma } from '../../contexts/IdiomaContext';
import { formatearNumero } from '../../i18n/formato';
import { IconoWee } from '../icons/IconoWee';
import { AvatarEnVivoView, avatarEnVivoDisponible } from '../../modules/avatar-en-vivo';
import type {
  AvatarEnVivoViewRef,
  AvatarPreparado,
  CamaraAvatar,
  CodigoDeError,
  EstadoAvatarEnVivo,
  ModoAvatar,
  PiezaColocada,
} from '../../modules/avatar-en-vivo';
import { FILTRO_ORIGINAL, FILTROS_DE_COLOR, PASOS_DE_RETOQUE } from '../../constants/filtrosWeel';
import { PIEZAS_WEEL } from '../../constants/piezasWeel';
import type { PiezaDelCatalogo } from '../../constants/piezasWeel';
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
  /** La imagen del avatar del Perfil Weë (https://, file://…). null = cámara SIN avatar (solo filtros). */
  imagenAvatar: string | null;
  /** Salida discreta hacia la cámara normal del teléfono. Solo se pinta si viene (quien llama cierra este grabador). */
  onCamaraNormal?: () => void;
}

/** El avatar en vivo graba hasta 30 s (límite del módulo y decisión del dueño). */
const TOPE_AVATAR_SEG = 30;

/** true si este teléfono puede grabar con el avatar encima (módulo nativo + OpenGL ES 3 + cámara + H.264). */
export const puedeGrabarConAvatar = (): boolean => avatarEnVivoDisponible();

const MODOS: ReadonlyArray<{ id: ModoAvatar; clave: string }> = [
  { id: 'avatar', clave: 'avatarLive.modeAvatar' },
  { id: 'cara', clave: 'avatarLive.modeFace' },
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
    case 'pieza-invalida': return 'weelCamera.errPiece';
  }
}

type Panel = 'filtros' | 'retoque' | 'efectos';

/** La pieza del catálogo tal como la pide el módulo nativo (el PNG empaquetado, resuelto a su dirección local). */
function piezaColocada(p: PiezaDelCatalogo): PiezaColocada | null {
  const uri = Image.resolveAssetSource(p.recurso)?.uri;
  if (!uri) return null;
  return {
    id: p.id, tipo: p.tipo, imagen: uri,
    ...(p.ancla ? { ancla: p.ancla } : {}),
    ...(p.centro ? { centro: p.centro } : {}),
    ...(p.ancho !== undefined ? { ancho: p.ancho } : {}),
    ...(p.posicion ? { posicion: p.posicion } : {}),
  };
}

const GrabadorConAvatar: React.FC<GrabadorConAvatarProps> = ({
  visible, onCerrar, onListo, onFallo, maxSegundos, avatar, imagenAvatar, onCamaraNormal,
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
  const [panel, setPanel] = useState<Panel | null>(null);
  const [filtro, setFiltro] = useState<string>(FILTRO_ORIGINAL);
  const [retoque, setRetoque] = useState(0);
  const [piezasActivas, setPiezasActivas] = useState<readonly string[]>([]);
  /* Sin imagen no hay avatar: la cámara va sin él y no se ofrece el selector de modo. */
  const sinAvatar = !imagenAvatar;
  const modoEfectivo: ModoAvatar = sinAvatar ? 'off' : modo;
  const piezas = useMemo(
    () => PIEZAS_WEEL.filter((p) => piezasActivas.includes(p.id)).map(piezaColocada).filter((p): p is PiezaColocada => !!p),
    [piezasActivas],
  );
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
    setPanel(null);
    setFiltro(FILTRO_ORIGINAL);
    setRetoque(0);
    setPiezasActivas([]);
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
    if (codigo === 'pieza-invalida') return;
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
  const aviso = modoEfectivo === 'off' || !estado
    ? null
    : estado.cara === 'calibrando'
      ? 'avatarLive.hintCalibrating'
      : estado.cara === 'sin-cara'
        ? 'avatarLive.hintNoFace'
        : null;
  const avatarSimple = modoEfectivo !== 'off' && avatar?.tipo === 'simple';
  const porcentaje = (v: number) => formatearNumero(v / 100, locale, { style: 'percent', maximumFractionDigits: 0 });
  const alternarPieza = (p: PiezaDelCatalogo) =>
    setPiezasActivas((a) => {
      if (a.includes(p.id)) return a.filter((id) => id !== p.id);
      /* Un solo marco a la vez: elegir otro sustituye al anterior. */
      const sinOtroMarco = p.tipo === 'marco' ? a.filter((id) => PIEZAS_WEEL.find((x) => x.id === id)?.tipo !== 'marco') : a;
      return [...sinOtroMarco, p.id];
    });
  const paneles: ReadonlyArray<{ id: Panel; clave: string }> = [
    { id: 'filtros', clave: 'weelCamera.tabFilters' },
    { id: 'retoque', clave: 'weelCamera.tabRetouch' },
    ...(PIEZAS_WEEL.length > 0 ? [{ id: 'efectos' as const, clave: 'weelCamera.tabEffects' }] : []),
  ];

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
            modo={modoEfectivo}
            avatar={imagenAvatar ? avatar : null}
            imagenAvatar={imagenAvatar}
            filtro={filtro}
            retoque={retoque / 100}
            piezas={piezas}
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
            {estado?.calor ? (
              <View style={s.aviso} accessibilityLiveRegion="polite">
                <Text style={s.avisoTexto}>{t('weelCamera.hot')}</Text>
              </View>
            ) : null}
            {avatarSimple ? (
              <View style={s.aviso}>
                <Text style={s.avisoTexto}>{t('avatarLive.simpleAvatarNote')}</Text>
              </View>
            ) : null}
          </View>

          <View style={s.abajo}>
            {/* «Tu cara no sale del teléfono» solo es verdad con filtro: en «Sin filtro» (o sin avatar) se graba la cámara tal cual. */}
            {modoEfectivo !== 'off' ? <Text style={s.privacidad}>{t('avatarLive.privacy')}</Text> : null}
            {panel === 'filtros' ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={s.panel}
                contentContainerStyle={s.panelFila}
                accessibilityRole="radiogroup"
                accessibilityLabel={t('weelCamera.filtersLabel')}
              >
                {FILTROS_DE_COLOR.map((f) => {
                  const activo = filtro === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      onPress={() => setFiltro(f.id)}
                      style={[s.opcion, activo && s.opcionActiva]}
                      accessibilityRole="radio"
                      accessibilityLabel={t(f.clave)}
                      accessibilityState={{ selected: activo }}
                    >
                      <View style={[s.muestra, { backgroundColor: f.muestra }]} />
                      <Text style={[s.opcionTexto, activo && s.opcionTextoActivo]} numberOfLines={1}>{t(f.clave)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}
            {panel === 'retoque' ? (
              <View style={s.panelColumna}>
                <View style={s.panelFila} accessibilityRole="radiogroup" accessibilityLabel={t('weelCamera.retouchLabel')}>
                  {PASOS_DE_RETOQUE.map((v) => {
                    const activo = retoque === v;
                    const texto = v === 0 ? t('weelCamera.retouchOff') : porcentaje(v);
                    return (
                      <TouchableOpacity
                        key={v}
                        onPress={() => setRetoque(v)}
                        style={[s.opcion, activo && s.opcionActiva]}
                        accessibilityRole="radio"
                        accessibilityLabel={t('weelCamera.retouchA11y', { valor: texto })}
                        accessibilityState={{ selected: activo }}
                      >
                        <Text style={[s.opcionTexto, activo && s.opcionTextoActivo]}>{texto}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={s.panelNota}>{t('weelCamera.retouchHint')}</Text>
              </View>
            ) : null}
            {panel === 'efectos' ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={s.panel}
                contentContainerStyle={s.panelFila}
                accessibilityLabel={t('weelCamera.effectsLabel')}
              >
                <TouchableOpacity
                  onPress={() => setPiezasActivas([])}
                  style={[s.opcion, piezasActivas.length === 0 && s.opcionActiva]}
                  accessibilityRole="button"
                  accessibilityLabel={t('weelCamera.effectsNone')}
                  accessibilityState={{ selected: piezasActivas.length === 0 }}
                >
                  <Text style={[s.opcionTexto, piezasActivas.length === 0 && s.opcionTextoActivo]}>{t('weelCamera.effectsNone')}</Text>
                </TouchableOpacity>
                {PIEZAS_WEEL.map((p) => {
                  const activo = piezasActivas.includes(p.id);
                  return (
                    <TouchableOpacity
                      key={p.id}
                      onPress={() => alternarPieza(p)}
                      style={[s.opcion, activo && s.opcionActiva]}
                      accessibilityRole="checkbox"
                      accessibilityLabel={t(p.clave)}
                      accessibilityState={{ checked: activo }}
                    >
                      <Image source={p.recurso} style={s.miniatura} resizeMode="contain" />
                      <Text style={[s.opcionTexto, activo && s.opcionTextoActivo]} numberOfLines={1}>{t(p.clave)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}
            <View style={s.pestanas} accessibilityRole="tablist" accessibilityLabel={t('weelCamera.tools')}>
              {paneles.map((p) => {
                const activo = panel === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    onPress={() => setPanel(activo ? null : p.id)}
                    style={[s.pestana, activo && s.pestanaActiva]}
                    accessibilityRole="tab"
                    accessibilityLabel={t(p.clave)}
                    accessibilityState={{ selected: activo }}
                  >
                    <Text style={[s.pestanaTexto, activo && s.pestanaTextoActiva]}>{t(p.clave)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {sinAvatar ? null : (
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
            )}
            <View style={s.barra}>
              <View style={[s.barraLlena, { width: `${(segundos / tope) * 100}%` }]} />
            </View>
            <TouchableOpacity
              onPress={grabando ? parar : empezar}
              style={s.disparador}
              accessibilityRole="button"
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

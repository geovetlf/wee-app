import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { ResizeMode, Video } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../contexts/ThemeContext';
import { useIdioma } from '../../contexts/IdiomaContext';
import { useAuth } from '../../contexts/AuthContext';
import { useWallet } from '../../hooks/useWallet';
import { useDireccion } from '../../hooks/useDireccion';
import { IconoWee } from '../icons/IconoWee';
import { RellenoDeMarca } from '../GradienteDeMarca';
import { VerificarCaraBytePlus, PROVEEDOR_DE_VERIFICACION } from './VerificarCaraBytePlus';
import { SPACING, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../../constants/design';
import {
  witeService, ModoDeWite, PersonajeDeWite, PeticionDeWite, TrabajoDeWite, DURACION_MAXIMA_DE_WITE, DURACION_MINIMA_DE_WITE, DURACION_SIN_MODELO_LARGO,
} from '../../services/witeService';
import { ETAPAS_DE_WITE, ORDEN_DE_WITE, claveDelMotivoDeWite } from '../../utils/witeTextos';

/**
 * «PONERTE COMO <TU PERFIL WEË>» — el paso de WITE dentro del compositor de Weëls (decisión del dueño, 2026-11-28).
 *
 * Es una OPCIÓN, no el paso por defecto (decisión del dueño, 2026-11-28, que sustituye a «WITE por defecto»): por
 * defecto, con el Perfil Weë, irá el filtro gratuito de avatar en vivo de la cámara. Quien publica un Weël desde su
 * Perfil Weë ve bajo el vídeo «Ponerte como <Perfil Weë> (IA · Credits)»; al tocarlo se abre este paso, que le pone la
 * cara (o el cuerpo entero) de su Perfil Weë conservando escena, movimiento y voz, y enseña el resultado ANTES de
 * publicar. Con el Perfil Real no se ofrece.
 *
 * No es otro motor: es WITE tal cual (`witeService` → `generateVideo` con `transformarIdentidad`). El servidor resuelve
 * el personaje, pide el consentimiento, cotiza con la tarifa oficial, reserva los Credits por el Credit Engine y los
 * devuelve solo si falla. Aquí solo se enseña:
 *
 *   · cargando        ¿está WITE abierto para esta cuenta? (`personajes`)
 *   · no disponible   puerta cerrada, sin claves o sin servidor → se dice, y se publica tal cual
 *   · sin retrato     el Perfil Weë aún no tiene la referencia visual que WITE necesita
 *   · duración        más de 15 s (o menos de 4): recortar / grabar uno de 15 s, o publicar tal cual
 *   · listo           modo (cara / cuerpo), consentimiento, precio ANTES de gastar, saldo, Transformar
 *   · transformando   las etapas reales que escribe el servidor
 *   · resultado       transformado / original; «Usar este video» lo pone en el Weël
 *
 * Siempre hay una salida visible y de un toque: «Publicar sin transformar».
 */

export interface PonerteComoPerfilWeeProps {
  /** El vídeo elegido en el paso 1: su dirección local y cuánto dura (0 si no se supo). */
  video: { uri: string; segundos: number };
  /** El Perfil Weë activo: su identificador (= el personaje de WITE), su nombre y su retrato ya pintado. */
  perfil: { uid: string; nombre: string; retrato: React.ReactNode };
  /** El vídeo transformado, aceptado: pasa a ser el vídeo del Weël (con su ficha de material). */
  onUsar: (uri: string, assetId: string | null) => void;
  /** «Publicar sin transformar»: el vídeo tal cual. */
  onSinTransformar: () => void;
  /** Volver al paso 1 a elegir otro vídeo. */
  onCambiarVideo: () => void;
  /** Abrir la cámara con el tope de WITE (15 s). */
  onGrabarCorto: () => void;
  /** Recortar a 15 s con el recortador del sistema (solo donde existe: iOS). */
  onRecortar?: () => void;
}

type Fase = 'cargando' | 'noDisponible' | 'sinRetrato' | 'duracion' | 'listo' | 'transformando' | 'resultado';
type AlTocar = () => void;
type NombreDeIcono = React.ComponentProps<typeof IconoWee>['name'];

const PonerteComoPerfilWee: React.FC<PonerteComoPerfilWeeProps> = ({ video, perfil, onUsar, onSinTransformar, onCambiarVideo, onGrabarCorto, onRecortar }) => {
  const { theme } = useTheme();
  const { t, formato } = useIdioma();
  const dir = useDireccion();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { balance } = useWallet();
  const cuenta = user?.uid ?? null;

  /* Monocromo del compositor: blanco con el Perfil Real, oscuro con el Perfil Weë (que es cuando este paso existe). */
  const tinta = theme.dark ? '#FAFAFA' : '#0A0A0A';
  const sobreTinta = theme.dark ? '#0A0A0A' : '#FAFAFA';
  const tono = theme.colors.surface;
  const secundaria = theme.colors.textSecondary;

  const pasaDelMaximo = DURACION_MAXIMA_DE_WITE + 0.5 < video.segundos;
  const noLlegaAlMinimo = DURACION_MINIMA_DE_WITE > video.segundos;
  const fueraDeTope = video.segundos > 0 && (pasaDelMaximo || noLlegaAlMinimo);
  const [fase, setFase] = useState<Fase>('cargando');
  /*
   * Hasta 30 s (dueño, 2026-11-28): de más de 15 s el servidor cotiza con Seedance 2.5. Solo si contesta `price_pending`
   * (2.5 aún sin tarifa) vuelve el tope de 15 s con sus salidas: recortar, grabar uno de 15 s o publicar tal cual.
   */
  const [tope15, setTope15] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  /* «cara» por defecto: es lo más barato (la misma decisión que la pantalla de WITE, 2026-11-26). */
  const [modo, setModo] = useState<ModoDeWite>('cara');
  const [soyYo, setSoyYo] = useState(false);
  const [losDemas, setLosDemas] = useState(false);
  const [requestId, setRequestId] = useState(() => witeService.nuevoRequestId());
  const [precio, setPrecio] = useState<number | null>(null);
  const [cotizando, setCotizando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [reembolsado, setReembolsado] = useState(false);
  const [verificar, setVerificar] = useState(false);
  const [verificacionHecha, setVerificacionHecha] = useState(0);
  const [trabajo, setTrabajo] = useState<TrabajoDeWite | null>(null);
  const [vista, setVista] = useState<'despues' | 'antes'>('despues');
  const [ocupado, setOcupado] = useState(false);
  const parar = useRef<null | (() => void)>(null);

  /* 1 · ¿Está WITE abierto para esta cuenta, y es el Perfil Weë activo un personaje que se puede usar? */
  useEffect(() => {
    let vivo = true;
    witeService.personajes()
      .then((r) => {
        if (!vivo) return;
        if (r.status !== 'OK') { setFase('noDisponible'); return; }
        const propio = ((r.personajes as PersonajeDeWite[]) || []).find((p) => p.characterId === perfil.uid);
        if (!propio || propio.permisos.visual !== 'permitido') { setFase('sinRetrato'); return; }
        setFase(fueraDeTope ? 'duracion' : 'listo');
      })
      /* Sin servidor (o sin Functions en este entorno) no hay transformación: se dice y se publica tal cual. */
      .catch(() => { if (vivo) setFase('noDisponible'); });
    return () => { vivo = false; parar.current?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil.uid]);

  /* 2 · El original sube sin tocarlo a la carpeta de WITE de la cuenta (no llama a ninguna IA ni cuesta nada). */
  useEffect(() => {
    if (fase !== 'listo' || url || subiendo || !cuenta) return;
    let vivo = true;
    setSubiendo(true);
    witeService.subirOriginal(cuenta, video.uri, 'video')
      .then((u) => { if (vivo) setUrl(u); })
      .catch(() => { if (vivo) setAviso('weels.witeErrUpload'); })
      .finally(() => { if (vivo) setSubiendo(false); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fase, cuenta, video.uri]);

  const peticion = useMemo<PeticionDeWite | null>(() => (url ? {
    tipo: 'video', requestId, sourceUrl: url, sourceDurationSec: video.segundos, characterId: perfil.uid,
    /* Un Weël grabado por uno mismo: quien sale más cerca es quien publica. */
    sujeto: 'primer_plano', modo, cambiarRopa: false, audio: 'original',
    consentimiento: { soyLaPersonaTransformada: soyYo, losDemasNoSeModifican: losDemas },
  } : null), [url, requestId, video.segundos, perfil.uid, modo, soyYo, losDemas]);

  /* 3 · El precio lo da el servidor, con el consentimiento dado, ANTES de gastar nada. */
  useEffect(() => {
    if (fase !== 'listo' || !peticion || !soyYo || !losDemas) { setPrecio(null); return; }
    let vivo = true;
    setCotizando(true);
    const temporizador = setTimeout(() => {
      witeService.cotizar(peticion)
        .then((r) => {
          if (!vivo) return;
          if (r.status === 'QUOTED' && typeof r.credits === 'number') { setPrecio(r.credits); setAviso(null); setVerificar(false); }
          else if (r.reason === 'face_not_verified') { setPrecio(null); setVerificar(true); }
          else if (r.reason === 'too_long' || r.reason === 'too_short') { setPrecio(null); setFase('duracion'); }
          else if (r.reason === 'price_pending') { setPrecio(null); setTope15(true); setFase('duracion'); }
          else if (r.reason === 'not_available' || r.reason === 'video_disabled') { setPrecio(null); setFase('noDisponible'); }
          else { setPrecio(null); setAviso(claveDelMotivoDeWite(r.reason, r.code)); }
        })
        .catch(() => { if (vivo) { setPrecio(null); setAviso('weels.witeErrGeneric'); } })
        .finally(() => { if (vivo) setCotizando(false); });
    }, 350);
    return () => { vivo = false; clearTimeout(temporizador); };
  }, [fase, peticion, soyYo, losDemas, verificacionHecha]);

  const alVerificarse = useCallback(() => { setVerificar(false); setVerificacionHecha((n) => n + 1); }, []);

  /* 4 · Transformar y seguir el trabajo (lo escribe solo el servidor). */
  const seguir = useCallback((jobId: string) => {
    parar.current?.();
    parar.current = witeService.seguir(jobId, (tr) => {
      setTrabajo(tr);
      if (!tr) return;
      if (tr.status === 'COMPLETED') setFase('resultado');
      if (tr.status === 'FAILED' || tr.status === 'CANCELLED') {
        setFase('listo');
        setAviso(tr.status === 'CANCELLED' ? 'weels.witeStatusCancelled' : claveDelMotivoDeWite(tr.error?.reason, tr.error?.code));
        /* El motor devuelve lo reservado si falla: se dice solo si llegó a reservarse algo. */
        setReembolsado(tr.status === 'FAILED' && (tr.reservedCredits ?? 0) > 0);
        setRequestId(witeService.nuevoRequestId());
      }
    });
  }, []);

  const transformar = useCallback(async () => {
    if (!peticion || precio === null) return;
    setAviso(null);
    setReembolsado(false);
    setTrabajo(null);
    setFase('transformando');
    seguir(witeService.idDelTrabajo(peticion.requestId));
    try {
      const r = await witeService.ejecutar(peticion, precio);
      if (r.status !== 'REJECTED' && typeof r.jobId === 'string') seguir(r.jobId);
      if (r.status === 'REJECTED') {
        setFase('listo');
        setAviso(claveDelMotivoDeWite(r.reason, r.code));
        if (r.reason === 'price_changed' && typeof r.credits === 'number') setPrecio(r.credits);
        setRequestId(witeService.nuevoRequestId());
      }
    } catch {
      /* La llamada puede cortarse mientras el servidor sigue: manda el trabajo, no la llamada. */
    }
  }, [peticion, precio, seguir]);

  const cancelar = useCallback(async () => {
    if (!trabajo) return;
    const r = await witeService.cancelar(trabajo.jobId).catch(() => null);
    if (r?.status === 'NOT_CANCELLED') setAviso('weels.witeCannotCancel');
  }, [trabajo]);

  const usar = useCallback(async () => {
    if (!trabajo?.outputUrl) return;
    setOcupado(true);
    const r = await witeService.decidir(trabajo.jobId, 'aceptado').catch(() => null);
    setOcupado(false);
    if (r?.status !== 'DECIDED') { setAviso(claveDelMotivoDeWite(r?.reason as string | undefined)); return; }
    onUsar(trabajo.outputUrl, trabajo.outputAssetId);
  }, [trabajo, onUsar]);

  /* Un resultado sin decidir se descarta antes de salir: no queda material colgando. */
  const sinTransformar = useCallback(async () => {
    if (trabajo && trabajo.status === 'COMPLETED' && trabajo.decision === 'pendiente') await witeService.decidir(trabajo.jobId, 'descartado').catch(() => null);
    parar.current?.();
    onSinTransformar();
  }, [trabajo, onSinTransformar]);

  const otraVez = useCallback(async () => {
    if (trabajo && trabajo.decision === 'pendiente') await witeService.decidir(trabajo.jobId, 'descartado').catch(() => null);
    parar.current?.();
    setTrabajo(null);
    setVista('despues');
    setRequestId(witeService.nuevoRequestId());
    setAviso(null);
    setFase('listo');
  }, [trabajo]);

  /* Sin saldo: lo ve la app con el saldo que conoce, o lo dice el servidor al transformar (INSUFFICIENT_CREDITS). */
  const sinSaldo = (precio !== null && typeof balance === 'number' && balance < precio) || aviso === 'weels.witeNoBalance';
  /* Con saldo nuevo (vuelve de comprar), el aviso del servidor deja de valer. */
  useEffect(() => { setAviso((a) => (a === 'weels.witeNoBalance' ? null : a)); }, [balance]);
  const puedeTransformar = !!peticion && soyYo && losDemas && precio !== null && !cotizando && !sinSaldo && !subiendo;
  const topeVigente = tope15 ? DURACION_SIN_MODELO_LARGO : DURACION_MAXIMA_DE_WITE;
  const maximo = formato.numero(topeVigente);

  /* ── Piezas ── */
  const reproductor = (uri: string, ancho: number | `${number}%`, maxAncho: number) => (
    <View style={[styles.marco, { width: ancho, maxWidth: maxAncho }]}>
      <Video source={{ uri }} style={StyleSheet.absoluteFill} videoStyle={{ width: '100%', height: '100%' }} resizeMode={ResizeMode.CONTAIN} useNativeControls isLooping shouldPlay={false} />
    </View>
  );
  const casilla = (texto: string, puesta: boolean, onPress: () => void) => (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="checkbox" accessibilityState={{ checked: puesta }} accessibilityLabel={texto} style={[styles.casilla, dir.contenedor]}>
      <Ionicons name={puesta ? 'checkbox' : 'square-outline'} size={22} color={puesta ? tinta : secundaria} />
      <Text style={[styles.casillaTexto, dir.texto, { color: tinta }]}>{texto}</Text>
    </TouchableOpacity>
  );
  const opcionDeModo = (m: ModoDeWite, titulo: string, nota: string) => {
    const puesta = modo === m;
    return (
      <TouchableOpacity
        key={m}
        onPress={() => setModo(m)}
        activeOpacity={0.85}
        accessibilityRole="radio"
        accessibilityState={{ checked: puesta }}
        accessibilityLabel={titulo}
        accessibilityHint={nota}
        style={[styles.modo, { backgroundColor: tono, borderColor: puesta ? tinta : 'transparent' }]}
      >
        <View style={[styles.filaModo, dir.contenedor]}>
          <Ionicons name={puesta ? 'radio-button-on' : 'radio-button-off'} size={20} color={puesta ? tinta : secundaria} />
          <Text style={[styles.modoTitulo, dir.texto, { color: tinta }]} numberOfLines={2}>{titulo}</Text>
        </View>
        <Text style={[styles.nota, dir.texto, { color: secundaria }]} numberOfLines={4}>{nota}</Text>
      </TouchableOpacity>
    );
  };
  const avisoCaja = (texto: string, tonoOk = false) => (
    <View style={[styles.aviso, dir.contenedor, { backgroundColor: tono }]} accessibilityLiveRegion="polite">
      <Ionicons name={tonoOk ? 'checkmark-circle-outline' : 'information-circle-outline'} size={20} color={tinta} />
      <Text style={[styles.avisoTexto, dir.texto, { color: tinta }]}>{texto}</Text>
    </View>
  );
  /* La acción principal: el degradado de marca, del mismo alto que el resto de botones del compositor (sin gigantismo). */
  const principal = (texto: string, onPress: () => void, deshabilitado = false, cargando = false) => (
    <TouchableOpacity
      onPress={onPress}
      disabled={deshabilitado || cargando}
      activeOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel={texto}
      accessibilityState={{ disabled: deshabilitado, busy: cargando }}
      style={[styles.principal, { backgroundColor: deshabilitado ? tono : theme.colors.accent }]}
    >
      {!deshabilitado && <RellenoDeMarca radio={BORDER_RADIUS.full} />}
      {cargando ? <ActivityIndicator size="small" color="#1F2937" /> : null}
      <Text style={[styles.principalTexto, { color: deshabilitado ? secundaria : '#1F2937' }]} numberOfLines={1}>{texto}</Text>
    </TouchableOpacity>
  );
  const secundario = (texto: string, onPress: AlTocar, icono?: NombreDeIcono, pista?: string) => (
    <TouchableOpacity onPress={onPress} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={texto} accessibilityHint={pista} style={[styles.secundario, dir.contenedor, { backgroundColor: tono }]}>
      {icono ? <IconoWee name={icono} size={18} color={tinta} /> : null}
      <Text style={[styles.secundarioTexto, { color: tinta }]} numberOfLines={1}>{texto}</Text>
    </TouchableOpacity>
  );
  /* «Publicar sin transformar»: un toque, siempre a la vista, y dice lo que implica (se verá la cara real). */
  const salida = (
    <View style={styles.salida}>
      <TouchableOpacity onPress={sinTransformar} activeOpacity={0.7} accessibilityRole="button" accessibilityHint={t('weels.ponerteWithoutNote')} style={styles.enlace}>
        <Text style={[styles.enlaceTexto, { color: tinta }]}>{t('weels.ponerteWithout')}</Text>
      </TouchableOpacity>
      <Text style={[styles.nota, styles.centrado, { color: secundaria }]}>{t('weels.ponerteWithoutNote')}</Text>
    </View>
  );

  const cabecera = (
    <View style={[styles.cabecera, dir.contenedor]}>
      <View style={styles.retrato}>{perfil.retrato}</View>
      <View style={styles.encoge}>
        <Text style={[styles.titulo, dir.texto, { color: tinta }]} accessibilityRole="header" numberOfLines={2}>{t('weels.ponerteTitle', { nombre: perfil.nombre })}</Text>
        <Text style={[styles.intro, dir.texto, { color: secundaria }]}>{t('weels.ponerteIntro', { nombre: perfil.nombre })}</Text>
      </View>
    </View>
  );

  let cuerpo: React.ReactNode;
  if (fase === 'cargando') {
    cuerpo = <ActivityIndicator color={tinta} style={styles.cargando} />;
  } else if (fase === 'noDisponible' || fase === 'sinRetrato') {
    cuerpo = (
      <>
        {reproductor(video.uri, '56%', 240)}
        {avisoCaja(t(fase === 'noDisponible' ? 'weels.ponerteUnavailable' : 'weels.witeErrCharacter'))}
        {fase === 'sinRetrato' ? secundario(t('weels.witeCreateCharacter'), () => navigation.navigate('AiAvatar'), 'perfilWee') : null}
        {principal(t('weels.ponerteWithout'), sinTransformar)}
      </>
    );
  } else if (fase === 'duracion') {
    const largo = video.segundos > topeVigente;
    cuerpo = (
      <>
        {reproductor(video.uri, '56%', 240)}
        {avisoCaja(largo ? t('weels.ponerteTooLong', { maximo, segundos: formato.numero(Math.round(video.segundos)) }) : t('weels.witeVideoLength'))}
        <View style={[styles.filaBotones, dir.contenedor]}>
          {largo && onRecortar ? secundario(t('weels.ponerteTrim', { maximo }), onRecortar, 'recargar') : null}
          {secundario(t('weels.ponerteRecordShort', { maximo }), onGrabarCorto, 'camaraCine')}
          {secundario(t('composer.weelChangeVideo'), onCambiarVideo, 'galeria')}
        </View>
        {salida}
      </>
    );
  } else if (fase === 'transformando') {
    const ahora = trabajo ? ORDEN_DE_WITE[trabajo.status] ?? 0 : 0;
    cuerpo = (
      <View style={styles.centro}>
        <Text style={[styles.modoTitulo, styles.centrado, { color: tinta }]}>{t('weels.witeAs', { nombre: perfil.nombre })}</Text>
        <View style={[styles.etapas, { backgroundColor: tono }]} accessibilityLiveRegion="polite">
          {ETAPAS_DE_WITE.map((e, i) => {
            const hecha = i < ahora;
            const activa = i === ahora;
            return (
              <View key={e.estado} style={[styles.etapa, dir.contenedor]}>
                {hecha ? <Ionicons name="checkmark-circle" size={20} color={tinta} /> : activa ? <ActivityIndicator size="small" color={tinta} /> : <Ionicons name="ellipse-outline" size={20} color={secundaria} />}
                <Text style={[activa ? styles.modoTitulo : styles.nota, dir.texto, { color: hecha || activa ? tinta : secundaria }]}>{t(e.clave)}</Text>
              </View>
            );
          })}
        </View>
        <Text style={[styles.nota, styles.centrado, { color: secundaria }]}>{t('weels.witeWait')}</Text>
        {trabajo && (trabajo.status === 'QUEUED' || trabajo.status === 'ANALYZING') ? secundario(t('common.cancel'), cancelar) : null}
      </View>
    );
  } else if (fase === 'resultado' && trabajo) {
    cuerpo = (
      <>
        {trabajo.demo ? avisoCaja(t('weels.witeDemoNotice')) : null}
        <View style={[styles.segmentos, dir.contenedor, { backgroundColor: tono }]} accessibilityRole="tablist" accessibilityLabel={t('weels.witeCompare')}>
          {(['despues', 'antes'] as const).map((v) => (
            <TouchableOpacity key={v} onPress={() => setVista(v)} accessibilityRole="tab" accessibilityState={{ selected: vista === v }} style={[styles.segmento, vista === v && { backgroundColor: tinta }]}>
              <Text style={[styles.segmentoTexto, { color: vista === v ? sobreTinta : tinta }]} numberOfLines={1}>{t(v === 'despues' ? 'weels.witeResult' : 'weels.witeOriginal')}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {reproductor(vista === 'despues' ? (trabajo.outputUrl as string) : video.uri, '62%', 280)}
        {typeof trabajo.actualCredits === 'number' ? <Text style={[styles.nota, styles.centrado, { color: secundaria }]}>{t('weels.witeCharged', { credits: formato.numero(trabajo.actualCredits) })}</Text> : null}
        {principal(t('weels.witeUse'), usar, trabajo.demo || !trabajo.outputUrl, ocupado)}
        <View style={[styles.filaBotones, dir.contenedor]}>{secundario(t('weels.witeRetry'), otraVez, 'recargar')}</View>
        {salida}
      </>
    );
  } else {
    /* listo */
    cuerpo = (
      <>
        {reproductor(video.uri, '56%', 240)}
        <Text style={[styles.rotulo, dir.texto, { color: secundaria }]}>{t('weels.witeStepLook')}</Text>
        <View style={[styles.modos, dir.contenedor]} accessibilityRole="radiogroup" accessibilityLabel={t('weels.witeStepLook')}>
          {opcionDeModo('cara', t('weels.witeModeFace'), t('weels.witeModeFaceHint'))}
          {opcionDeModo('completo', t('weels.witePrimaryMode'), t('weels.witeLookFixed'))}
        </View>
        <View style={styles.casillas}>
          {casilla(t('weels.witeConsentMe'), soyYo, () => setSoyYo((v) => !v))}
          {casilla(t('weels.witeConsentOthers'), losDemas, () => setLosDemas((v) => !v))}
        </View>
        {verificar && cuenta ? <VerificarCaraBytePlus cuentaUid={cuenta} onVerificada={alVerificarse} /> : null}
        {/* El precio, SIEMPRE antes de gastar: lo da el servidor; aquí no se calcula nada. */}
        <View style={[styles.precio, dir.contenedor, { backgroundColor: tono }]}>
          <View style={styles.encoge}>
            <Text style={[styles.modoTitulo, dir.texto, { color: tinta }]}>{t('weels.witePrice')}</Text>
            <Text style={[styles.nota, dir.texto, { color: secundaria }]}>{t('weels.witePriceNote')}</Text>
          </View>
          {subiendo || cotizando ? <ActivityIndicator size="small" color={tinta} accessibilityLabel={t(subiendo ? 'weels.witeUploading' : 'weels.witePrice')} />
            : precio !== null ? <Text style={[styles.cifra, { color: tinta }]}>{t('weels.witeUpTo', { credits: formato.numero(precio) })}</Text>
            : <Text style={[styles.nota, { color: secundaria }]}>—</Text>}
        </View>
        {reembolsado ? avisoCaja(t('weels.ponerteRefunded'), true) : null}
        {aviso && aviso !== 'weels.witeNoBalance' ? avisoCaja(t(aviso, { proveedor: PROVEEDOR_DE_VERIFICACION })) : null}
        {sinSaldo ? avisoCaja(t('weels.witeNoBalance')) : null}
        {sinSaldo ? <View style={[styles.filaBotones, dir.contenedor]}>{secundario(t('weels.witeBuyCredits'), () => navigation.navigate('CreditStore'), 'credits')}</View> : null}
        {principal(t(aviso || reembolsado ? 'weels.witeRetry' : 'weels.witeTransform'), transformar, !puedeTransformar)}
        {salida}
      </>
    );
  }

  return (
    <View style={[styles.paso, dir.contenedor]}>
      {cabecera}
      {cuerpo}
    </View>
  );
};

const styles = StyleSheet.create({
  paso: { flexDirection: 'column', gap: SPACING.md, paddingTop: SPACING.sm, paddingBottom: SPACING.xl },
  cabecera: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md },
  retrato: { width: 52, height: 52, borderRadius: 26, overflow: 'hidden' },
  encoge: { flex: 1, minWidth: 0, gap: 4 },
  titulo: { fontSize: FONT_SIZE.xl, fontWeight: FONT_WEIGHT.bold },
  intro: { fontSize: FONT_SIZE.sm, lineHeight: 20 },
  cargando: { marginVertical: SPACING.xl },
  marco: { alignSelf: 'center', aspectRatio: 9 / 16, borderRadius: BORDER_RADIUS.xl, overflow: 'hidden', backgroundColor: '#000' },
  rotulo: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
  modos: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  modo: { flexGrow: 1, flexBasis: 220, minWidth: 0, gap: 4, padding: SPACING.md, borderRadius: BORDER_RADIUS.lg, borderWidth: 1.5 },
  filaModo: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  modoTitulo: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold, flexShrink: 1 },
  nota: { fontSize: FONT_SIZE.sm, lineHeight: 18 },
  centrado: { textAlign: 'center' },
  casillas: { gap: 2 },
  casilla: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, minHeight: 44, paddingVertical: SPACING.xs },
  casillaTexto: { flex: 1, minWidth: 0, fontSize: FONT_SIZE.sm, lineHeight: 20 },
  precio: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md, borderRadius: BORDER_RADIUS.lg },
  cifra: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.bold },
  aviso: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, padding: SPACING.md, borderRadius: BORDER_RADIUS.lg },
  avisoTexto: { flex: 1, minWidth: 0, fontSize: FONT_SIZE.sm, lineHeight: 20 },
  principal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm, minHeight: 50, paddingHorizontal: SPACING.lg, borderRadius: BORDER_RADIUS.full, overflow: 'hidden' },
  principalTexto: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.bold },
  filaBotones: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, justifyContent: 'center' },
  secundario: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: SPACING.lg, borderRadius: BORDER_RADIUS.full, maxWidth: '100%' },
  secundarioTexto: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold, flexShrink: 1 },
  salida: { alignItems: 'center', gap: 2 },
  enlace: { minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACING.md },
  enlaceTexto: { fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold, textDecorationLine: 'underline' },
  centro: { alignItems: 'stretch', gap: SPACING.md, paddingVertical: SPACING.md },
  etapas: { gap: 12, padding: SPACING.md, borderRadius: BORDER_RADIUS.lg },
  etapa: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  segmentos: { flexDirection: 'row', padding: 4, borderRadius: BORDER_RADIUS.full },
  segmento: { flex: 1, minHeight: 40, borderRadius: BORDER_RADIUS.full, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.sm },
  segmentoTexto: { fontSize: FONT_SIZE.sm, fontWeight: FONT_WEIGHT.semibold },
});

export default PonerteComoPerfilWee;

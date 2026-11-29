import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Platform } from 'react-native';
import { Image } from 'expo-image';
import { ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT, useIdioma } from '../contexts/IdiomaContext';
import { useAuth } from '../contexts/AuthContext';
import { useWallet } from '../hooks/useWallet';
import { useDireccion } from '../hooks/useDireccion';
import IconoDireccional from '../components/IconoDireccional';
import { IconoWee } from '../components/icons/IconoWee';
import { Rotulo, BotonPrincipal, BotonSecundario, TarjetaDePrecio, Aviso } from '../components/crear/PiezasDeCrear';
import { PORTADA_WEEAI as P, textoPortada, ESPACIO_WEEAI as SP } from '../constants/estiloWeeAi';
import { ESCENAS_VISIBLES, FIGURAS_VISIBLES, SEGUNDOS_DE_ANIMACION } from '../constants/entraEnLaEscena';
import { witeService, PeticionDeEscena, TrabajoDeWite, BYTES_MAXIMOS_DE_FOTO_WITE } from '../services/witeService';

/**
 * «ENTRA EN LA ESCENA» (decisión del dueño, 2026-11-26; docs/WITE.md §2.3).
 *
 *   1 Tu foto     un selfie tuyo (cámara o galería): tu cara, con tu consentimiento
 *   2 Escena      una escena genérica de Weë (Día de la Independencia del Perú, un rodaje, Machu Picchu inca…)
 *   3 ¿Con quién? solo tú, o una figura histórica fallecida hace más de 100 años (recreación artística)
 *   4 Confirmar   resumen, aviso de recreación con IA, consentimiento y precio máximo
 *   · Creando     la foto la hace el WEË AI ENGINE (segundos)
 *   · Tu foto     úsala para publicar, o ANÍMALA: 5 s de video (WaveSpeed), con su propio precio
 *   · Tu video    úsalo para publicar como Weël
 *
 * Mismo servidor, mismo trabajo y mismo cobro que WITE (`witeService`); la app no decide qué escenas o figuras están
 * permitidas ni calcula precios: los pide.
 */

type Paso = 'foto' | 'escena' | 'figura' | 'confirmar';
type Fase = Paso | 'creando' | 'foto_lista' | 'animando' | 'video_listo' | 'cerrado';
const PASOS: readonly Paso[] = ['foto', 'escena', 'figura', 'confirmar'];
const TITULO_DEL_PASO: Record<Paso, string> = {
  foto: 'weels.witeStepPhoto',
  escena: 'weels.escStepScene',
  figura: 'weels.escStepFigure',
  confirmar: 'weels.witeStepConfirm',
};

const claveDelMotivo = (motivo?: string, code?: string): string => {
  if (motivo === 'not_available' || motivo === 'video_disabled') return 'weels.witeErrNotAvailable';
  if (motivo === 'price_changed') return 'weels.witeErrPriceChanged';
  if (motivo === 'needs_consent') return 'weels.witeErrConsent';
  if (motivo === 'needs_photo' || motivo === 'too_big' || motivo === 'bad_format') return 'weels.witePhotoFormat';
  if (motivo === 'demo_not_publishable') return 'weels.witeDemoNotice';
  if (code === 'RATE_LIMITED') return 'weels.witeErrLimit';
  if (code === 'INSUFFICIENT_CREDITS' || motivo === 'insufficient_credits') return 'weels.witeNoBalance';
  return 'weels.witeErrGeneric';
};

const EntraEnLaEscenaScreen: React.FC = () => {
  const t = useT();
  const { formato } = useIdioma();
  const dir = useDireccion();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { balance } = useWallet() as { balance?: number };
  const cuenta = user?.uid ?? null;

  const [fase, setFase] = useState<Fase>('foto');
  const [foto, setFoto] = useState<{ uri: string; url: string | null; aspecto: number } | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [escenaId, setEscenaId] = useState<string | null>(null);
  const [figuraId, setFiguraId] = useState<string | null>(null);
  const [soyYo, setSoyYo] = useState(false);
  const [requestId, setRequestId] = useState(() => witeService.nuevoRequestId());
  const [precio, setPrecio] = useState<number | null>(null);
  const [cotizando, setCotizando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [trabajo, setTrabajo] = useState<TrabajoDeWite | null>(null);
  const [animacion, setAnimacion] = useState<TrabajoDeWite | null>(null);
  const [precioAnimacion, setPrecioAnimacion] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const parar = useRef<null | (() => void)>(null);
  const desplazable = useRef<ScrollView>(null);

  useEffect(() => { desplazable.current?.scrollTo({ y: 0, animated: false }); }, [fase]);
  useEffect(() => () => { parar.current?.(); }, []);

  /* Con la puerta del servidor cerrada, «Muy pronto»: se pregunta una vez, al entrar. */
  useEffect(() => {
    let vivo = true;
    witeService.personajes().then((r) => { if (vivo && r.status !== 'OK' && (r.reason === 'not_available' || r.reason === 'video_disabled')) setFase('cerrado'); }).catch(() => undefined);
    return () => { vivo = false; };
  }, []);

  const peticion = useMemo<PeticionDeEscena | null>(() => (foto?.url && escenaId ? {
    tipo: 'escena', requestId, sourceUrl: foto.url, escenaId, figuraId, consentimiento: { soyLaPersonaTransformada: soyYo },
  } : null), [foto, escenaId, figuraId, soyYo, requestId]);

  /* El precio de la foto, del servidor, en el paso de confirmar y con el consentimiento dado. */
  useEffect(() => {
    if (fase !== 'confirmar' || !peticion || !soyYo) { setPrecio(null); return; }
    let vivo = true;
    setCotizando(true);
    const temporizador = setTimeout(() => {
      witeService.cotizarEscena(peticion)
        .then((r) => { if (!vivo) return; if (r.status === 'QUOTED' && typeof r.credits === 'number') { setPrecio(r.credits); setAviso(null); } else { setPrecio(null); setAviso(claveDelMotivo(r.reason, r.code)); } })
        .catch(() => { if (vivo) { setPrecio(null); setAviso('weels.witeErrGeneric'); } })
        .finally(() => { if (vivo) setCotizando(false); });
    }, 300);
    return () => { vivo = false; clearTimeout(temporizador); };
  }, [fase, peticion, soyYo]);

  /* El precio de animar, en cuanto hay una foto real lista. */
  useEffect(() => {
    if (fase !== 'foto_lista' || !trabajo || trabajo.demo || !trabajo.outputUrl) { setPrecioAnimacion(null); return; }
    let vivo = true;
    witeService.cotizarAnimacion(trabajo.jobId, `${requestId}_anim`)
      .then((r) => { if (vivo) setPrecioAnimacion(r.status === 'QUOTED' && typeof r.credits === 'number' ? r.credits : null); })
      .catch(() => { if (vivo) setPrecioAnimacion(null); });
    return () => { vivo = false; };
  }, [fase, trabajo, requestId]);

  const tomarFoto = useCallback(async (origen: 'galeria' | 'camara') => {
    if (!cuenta) return;
    setAviso(null);
    if (origen === 'camara') {
      const permiso = await ImagePicker.requestCameraPermissionsAsync().catch(() => null);
      if (permiso && !permiso.granted) return;
    }
    const opciones: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 1 };
    const r = origen === 'camara' ? await ImagePicker.launchCameraAsync(opciones) : await ImagePicker.launchImageLibraryAsync(opciones);
    const asset = r.assets?.[0];
    if (r.canceled || !asset) return;
    if (typeof asset.fileSize === 'number' && asset.fileSize > BYTES_MAXIMOS_DE_FOTO_WITE) { setAviso('weels.witePhotoFormat'); return; }
    const aspecto = asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 3 / 4;
    setFoto({ uri: asset.uri, url: null, aspecto });
    setSubiendo(true);
    try {
      const url = await witeService.subirOriginal(cuenta, asset.uri, 'foto');
      setFoto({ uri: asset.uri, url, aspecto });
      setRequestId(witeService.nuevoRequestId());
    } catch {
      setFoto(null);
      setAviso('weels.witeErrUpload');
    } finally {
      setSubiendo(false);
    }
  }, [cuenta]);

  /* Sigue un trabajo (la foto o la animación) hasta su final. */
  const seguir = useCallback((jobId: string, alTerminar: (tr: TrabajoDeWite) => void, alCambiar: (tr: TrabajoDeWite) => void) => {
    parar.current?.();
    parar.current = witeService.seguir(jobId, (tr) => {
      if (!tr) return;
      alCambiar(tr);
      if (tr.status === 'COMPLETED') alTerminar(tr);
      if (tr.status === 'FAILED' || tr.status === 'CANCELLED') { setAviso(claveDelMotivo(tr.error?.reason, tr.error?.code)); }
    });
  }, []);

  const crear = useCallback(async () => {
    if (!peticion || precio === null) return;
    setAviso(null); setTrabajo(null); setAnimacion(null); setFase('creando');
    const jobId = witeService.idDelTrabajo(peticion.requestId);
    const alCambiar = (tr: TrabajoDeWite) => { setTrabajo(tr); if (tr.status === 'FAILED' || tr.status === 'CANCELLED') { setFase('confirmar'); setRequestId(witeService.nuevoRequestId()); } };
    seguir(jobId, () => setFase('foto_lista'), alCambiar);
    try {
      const r = await witeService.ejecutarEscena(peticion, precio);
      if (r.status === 'REJECTED') { setFase('confirmar'); setAviso(claveDelMotivo(r.reason, r.code)); if (r.reason === 'price_changed' && typeof r.credits === 'number') setPrecio(r.credits); return; }
      if (typeof r.jobId === 'string') seguir(r.jobId, () => setFase('foto_lista'), alCambiar);
    } catch { /* manda el trabajo, no la llamada */ }
  }, [peticion, precio, seguir]);

  const animar = useCallback(async () => {
    if (!trabajo || precioAnimacion === null) return;
    setAviso(null); setAnimacion(null); setFase('animando');
    const req = `${requestId}_anim`;
    const jobId = witeService.idDelTrabajo(req);
    const alCambiar = (tr: TrabajoDeWite) => { setAnimacion(tr); if (tr.status === 'FAILED' || tr.status === 'CANCELLED') setFase('foto_lista'); };
    seguir(jobId, () => setFase('video_listo'), alCambiar);
    try {
      const r = await witeService.animar(trabajo.jobId, req, precioAnimacion);
      if (r.status === 'REJECTED') { setFase('foto_lista'); setAviso(claveDelMotivo(r.reason, r.code)); return; }
      if (typeof r.jobId === 'string') seguir(r.jobId, () => setFase('video_listo'), alCambiar);
    } catch { /* manda el trabajo, no la llamada */ }
  }, [trabajo, precioAnimacion, requestId, seguir]);

  /* Publicar sigue siendo decisión de la persona: se acepta y se abre el compositor con el resultado puesto. */
  const usar = useCallback(async (tr: TrabajoDeWite | null, esVideo: boolean) => {
    if (!tr?.outputUrl) return;
    setOcupado(true);
    const r = await witeService.decidir(tr.jobId, 'aceptado').catch(() => null);
    setOcupado(false);
    if (r?.status !== 'DECIDED') { setAviso(claveDelMotivo(r?.reason as string | undefined)); return; }
    navigation.navigate('Create', {
      kind: esVideo ? 'weel' : 'post',
      prefill: { media: [{ type: esVideo ? 'video' : 'image', uri: tr.outputUrl, ...(tr.outputAssetId ? { assetId: tr.outputAssetId } : {}) }], aiTools: ['WeëAI'] },
    });
  }, [navigation]);

  const empezarDeNuevo = useCallback(() => {
    parar.current?.();
    setTrabajo(null); setAnimacion(null); setPrecio(null); setAviso(null); setSoyYo(false);
    setRequestId(witeService.nuevoRequestId());
    setFase('escena');
  }, []);

  const indice = PASOS.indexOf(fase as Paso);
  const escena = ESCENAS_VISIBLES.find((e) => e.id === escenaId) ?? null;
  const figura = FIGURAS_VISIBLES.find((f) => f.id === figuraId) ?? null;
  const sinSaldo = precio !== null && typeof balance === 'number' && balance < precio;
  const puedeSeguir: Record<Paso, boolean> = { foto: !!foto?.url && !subiendo, escena: !!escenaId, figura: true, confirmar: !!peticion && soyYo && precio !== null && !cotizando && !sinSaldo };
  const atras = () => { if (indice > 0) { setAviso(null); setFase(PASOS[indice - 1]); } else navigation.goBack(); };
  const siguiente = () => { if (indice >= 0 && indice < PASOS.length - 1) { setAviso(null); setFase(PASOS[indice + 1]); } };

  /* ── Piezas ── */
  const marco = (uri: string, aspecto: number, video = false) => (
    <View style={[styles.marco, { aspectRatio: aspecto, maxWidth: 440 * aspecto }]}>
      {video
        ? <Video source={{ uri }} style={StyleSheet.absoluteFill} videoStyle={styles.lleno} resizeMode={ResizeMode.CONTAIN} useNativeControls isLooping shouldPlay={false} />
        : <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityIgnoresInvertColors />}
    </View>
  );
  const tarjetaElegible = (clave: string, puesta: boolean, onPress: () => void, emoji?: string) => (
    <TouchableOpacity key={clave} onPress={onPress} activeOpacity={0.85} accessibilityRole="radio" accessibilityState={{ checked: puesta }} accessibilityLabel={t(clave)} style={[styles.elegible, puesta && styles.elegiblePuesta]}>
      {emoji ? <Text style={styles.emoji} accessibilityElementsHidden importantForAccessibility="no">{emoji}</Text> : <IconoWee name="perfilWee" size={22} color={P.tintaSecundaria} />}
      <Text style={[styles.elegibleTexto, dir.texto]} numberOfLines={3}>{t(clave)}</Text>
      {puesta ? <View style={styles.marca}><Ionicons name="checkmark" size={14} color={P.sobreAccion} /></View> : null}
    </TouchableOpacity>
  );

  const cabecera = (
    <View style={[styles.cabecera, { paddingTop: insets.top + SP.sm }]}>
      <View style={[styles.filaCabecera, dir.contenedor]}>
        <TouchableOpacity onPress={fase === 'creando' || fase === 'animando' ? undefined : atras} disabled={fase === 'creando' || fase === 'animando'} accessibilityRole="button" accessibilityLabel={t('common.back')} style={styles.atras}>
          <IconoDireccional name="arrow-back" size={22} color={P.tinta} />
        </TouchableOpacity>
        <View style={styles.encoge}>
          <Text style={[styles.titulo, dir.texto]} numberOfLines={1}>{t('weels.escTitle')}</Text>
          {indice >= 0 ? <Text style={[styles.nota, dir.texto]}>{t('weels.witeStepOf', { paso: formato.numero(indice + 1), total: formato.numero(PASOS.length) })} · {t(TITULO_DEL_PASO[fase as Paso])}</Text> : null}
        </View>
      </View>
      {indice >= 0 ? (
        <View style={[styles.progreso, dir.contenedor]} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: PASOS.length, now: indice + 1 }}>
          {PASOS.map((p, i) => <View key={p} style={[styles.tramo, i <= indice && styles.tramoHecho]} />)}
        </View>
      ) : null}
    </View>
  );

  const pasoFoto = (
    <>
      <Text style={[styles.intro, dir.texto]}>{t('weels.escIntro')}</Text>
      {foto ? (
        <View style={styles.tarjeta}>
          {marco(foto.uri, foto.aspecto)}
          <View style={[styles.filaEntre, dir.contenedor]}>
            <Text style={[styles.nota, dir.texto]}>{subiendo ? t('weels.witeUploading') : ''}</Text>
            {subiendo ? <ActivityIndicator color={P.tinta} /> : <BotonSecundario texto={t('weels.witeChangePhoto')} plano onPress={() => setFoto(null)} />}
          </View>
        </View>
      ) : (
        <View style={[styles.dosTarjetas, dir.contenedor]}>
          {(['camara', 'galeria'] as const).map((o) => (
            <TouchableOpacity key={o} onPress={() => tomarFoto(o)} activeOpacity={0.85} accessibilityRole="button" style={styles.tarjetaGrande}>
              <IconoWee name={o} size={30} color={P.tinta} />
              <Text style={styles.elegibleTexto}>{t(o === 'camara' ? 'weels.witeTakePhoto' : 'weels.witeFromGallery')}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <Text style={[styles.nota, dir.texto]}>{t('weels.witePhotoLimits')}</Text>
    </>
  );

  const pasoEscena = (
    <View style={[styles.rejilla, dir.contenedor]} accessibilityRole="radiogroup" accessibilityLabel={t('weels.escStepScene')}>
      {ESCENAS_VISIBLES.map((e) => tarjetaElegible(e.clave, escenaId === e.id, () => setEscenaId(e.id), e.emoji))}
    </View>
  );

  const pasoFigura = (
    <>
      <Text style={[styles.nota, dir.texto]}>{t('weels.escFigureHint')}</Text>
      <View style={[styles.rejilla, dir.contenedor]} accessibilityRole="radiogroup" accessibilityLabel={t('weels.escStepFigure')}>
        {tarjetaElegible('weels.escFigureNone', figuraId === null, () => setFiguraId(null), '🙋')}
        {FIGURAS_VISIBLES.map((f) => tarjetaElegible(f.clave, figuraId === f.id, () => setFiguraId(f.id)))}
      </View>
    </>
  );

  const fila = (etiqueta: string, valor: string, a: Paso, imagen?: string | null) => (
    <TouchableOpacity onPress={() => setFase(a)} accessibilityRole="button" accessibilityLabel={t('common.labelValue', { etiqueta, valor })} style={[styles.filaResumen, dir.contenedor]}>
      {imagen ? <Image source={{ uri: imagen }} style={styles.miniatura} contentFit="cover" /> : null}
      <View style={styles.encoge}>
        <Text style={[styles.notaPeque, dir.texto]}>{etiqueta}</Text>
        <Text style={[styles.elegibleTexto, dir.texto]} numberOfLines={1}>{valor}</Text>
      </View>
      <IconoDireccional name="chevron-forward" size={18} color={P.tintaSecundaria} />
    </TouchableOpacity>
  );
  const pasoConfirmar = (
    <>
      <View style={styles.resumen}>
        {foto ? fila(t('weels.witeStepPhoto'), t('weels.witeChangePhoto'), 'foto', foto.uri) : null}
        {escena ? fila(t('weels.escSummaryScene'), `${escena.emoji} ${t(escena.clave)}`, 'escena') : null}
        {fila(t('weels.escSummaryFigure'), figura ? t(figura.clave) : t('weels.escFigureNone'), 'figura')}
      </View>
      <Aviso texto={t('weels.escNotice')} />
      <TouchableOpacity onPress={() => setSoyYo((v) => !v)} activeOpacity={0.85} accessibilityRole="checkbox" accessibilityState={{ checked: soyYo }} style={[styles.opcion, dir.contenedor, soyYo && styles.elegiblePuesta]}>
        <Text style={[styles.elegibleTexto, styles.encoge, dir.texto]}>{t('weels.escConsent')}</Text>
        <Ionicons name={soyYo ? 'checkbox' : 'square-outline'} size={22} color={soyYo ? P.tinta : P.tintaDeshabilitada} />
      </TouchableOpacity>
      <TarjetaDePrecio titulo={t('weels.witePrice')} nota={t('weels.witePriceNote')} cifra={precio !== null ? t('weels.witeUpTo', { credits: formato.numero(precio) }) : null} calculando={cotizando} />
      {sinSaldo ? <Aviso texto={t('weels.witeNoBalance')} /> : null}
      {sinSaldo ? <BotonSecundario texto={t('weels.witeBuyCredits')} plano onPress={() => navigation.navigate('CreditStore')} /> : null}
    </>
  );

  const esperando = (texto: string) => (
    <View style={styles.centro}>
      <ActivityIndicator size="large" color={P.tinta} />
      <Text style={[styles.titulo, styles.centrado]}>{texto}</Text>
      <Text style={[styles.nota, styles.centrado]}>{t('weels.witeWaitPhoto')}</Text>
    </View>
  );

  const resultado = (tr: TrabajoDeWite | null, esVideo: boolean) => tr?.outputUrl ? (
    <>
      {tr.demo ? <Aviso texto={t('weels.witeDemoNotice')} /> : <Aviso texto={t('weels.witeReviewNotice')} tono="ok" />}
      <View style={styles.tarjeta}>{marco(tr.outputUrl, esVideo ? 9 / 16 : foto?.aspecto ?? 3 / 4, esVideo)}</View>
      {typeof tr.actualCredits === 'number' ? <Text style={[styles.nota, styles.centrado]}>{t('weels.witeCharged', { credits: formato.numero(tr.actualCredits) })}</Text> : null}
    </>
  ) : null;

  const cerrado = (
    <View style={styles.vacio}>
      <IconoWee name="chispas" size={44} color={P.tinta} />
      <Text style={[styles.titulo, styles.centrado]}>{t('weels.witeComingSoon')}</Text>
      <Text style={[styles.intro, styles.centrado]}>{t('weels.escIntro')}</Text>
    </View>
  );

  const acciones = fase === 'cerrado' ? (
    <BotonSecundario texto={t('common.back')} onPress={() => navigation.goBack()} />
  ) : fase === 'foto_lista' && trabajo ? (
    <>
      <BotonPrincipal texto={t('weels.witeUsePhoto')} onPress={() => usar(trabajo, false)} deshabilitado={trabajo.demo || !trabajo.outputUrl} ocupado={ocupado} />
      <Rotulo texto={t('weels.escAnimate', { segundos: formato.numero(SEGUNDOS_DE_ANIMACION) })} extra={precioAnimacion !== null ? t('weels.witeUpTo', { credits: formato.numero(precioAnimacion) }) : undefined} />
      <Text style={[styles.nota, dir.texto]}>{t('weels.escAnimateHint', { segundos: formato.numero(SEGUNDOS_DE_ANIMACION) })}</Text>
      <BotonSecundario texto={t('weels.escAnimate', { segundos: formato.numero(SEGUNDOS_DE_ANIMACION) })} icono="weels" onPress={animar} deshabilitado={trabajo.demo || precioAnimacion === null} />
      <View style={[styles.filaBotones, dir.contenedor]}>
        <BotonSecundario texto={t('weels.witeRetry')} onPress={empezarDeNuevo} />
        <BotonSecundario texto={t('weels.witeDiscard')} plano onPress={() => navigation.goBack()} />
      </View>
    </>
  ) : fase === 'video_listo' && animacion ? (
    <>
      <BotonPrincipal texto={t('weels.witeUse')} onPress={() => usar(animacion, true)} deshabilitado={animacion.demo || !animacion.outputUrl} ocupado={ocupado} />
      <View style={[styles.filaBotones, dir.contenedor]}>
        <BotonSecundario texto={t('weels.witeUsePhoto')} onPress={() => usar(trabajo, false)} deshabilitado={!trabajo || trabajo.demo} />
        <BotonSecundario texto={t('weels.witeDiscard')} plano onPress={() => navigation.goBack()} />
      </View>
    </>
  ) : fase === 'confirmar' ? (
    <BotonPrincipal texto={t('weels.escCreate')} onPress={crear} deshabilitado={!puedeSeguir.confirmar} />
  ) : indice >= 0 ? (
    <BotonPrincipal texto={t('weels.witeNext')} onPress={siguiente} deshabilitado={!puedeSeguir[fase as Paso]} />
  ) : null;

  const cuerpo = fase === 'foto' ? pasoFoto : fase === 'escena' ? pasoEscena : fase === 'figura' ? pasoFigura : fase === 'confirmar' ? pasoConfirmar
    : fase === 'creando' ? esperando(t('weels.escCreating')) : fase === 'animando' ? esperando(t('weels.escAnimating'))
      : fase === 'foto_lista' ? resultado(trabajo, false) : fase === 'video_listo' ? resultado(animacion, true) : cerrado;

  return (
    <View style={[styles.pantalla, Platform.OS === 'web' && ({ height: '100vh', maxHeight: '100vh' } as any)]}>
      {cabecera}
      <ScrollView ref={desplazable} contentContainerStyle={[styles.contenido, { paddingBottom: insets.bottom + 112 }]} keyboardShouldPersistTaps="handled">
        <View style={styles.columna}>
          {cuerpo}
          {aviso ? <Aviso texto={t(aviso)} /> : null}
          <View style={styles.acciones}>{acciones}</View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: P.fondo },
  cabecera: { paddingHorizontal: SP.md, paddingBottom: SP.sm, width: '100%', maxWidth: 600 + SP.md * 2, alignSelf: 'center', gap: SP.sm },
  filaCabecera: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  atras: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  titulo: { ...textoPortada(17, '600'), color: P.tinta },
  progreso: { flexDirection: 'row', gap: 6 },
  tramo: { flex: 1, height: 3, borderRadius: 2, backgroundColor: P.borde },
  tramoHecho: { backgroundColor: P.tinta },
  contenido: { paddingHorizontal: SP.md, paddingTop: SP.sm },
  columna: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: SP.md },
  intro: { ...textoPortada(15), color: P.tintaSecundaria },
  nota: { ...textoPortada(13), color: P.tintaSecundaria },
  notaPeque: { ...textoPortada(12), color: P.tintaSecundaria, flexShrink: 1 },
  centrado: { textAlign: 'center' },
  encoge: { flex: 1, minWidth: 0, gap: 2 },
  tarjeta: { backgroundColor: P.superficie, borderRadius: 16, overflow: 'hidden', gap: SP.sm, paddingBottom: SP.sm },
  marco: { width: '100%', alignSelf: 'center', backgroundColor: '#000', overflow: 'hidden' },
  lleno: { width: '100%', height: '100%' },
  filaEntre: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SP.md, gap: SP.sm, flexWrap: 'wrap' },
  dosTarjetas: { flexDirection: 'row', gap: SP.sm },
  tarjetaGrande: { flex: 1, minWidth: 0, minHeight: 148, borderRadius: 18, backgroundColor: P.modulo, borderWidth: 1, borderColor: P.borde, alignItems: 'center', justifyContent: 'center', gap: SP.sm, padding: SP.md },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', gap: SP.sm },
  /* Dos por fila en el móvil, todas del mismo ancho. */
  elegible: { width: '48%', minHeight: 92, borderRadius: 16, backgroundColor: P.superficie, borderWidth: 1.5, borderColor: P.borde, padding: SP.md, gap: 6, justifyContent: 'center' },
  elegiblePuesta: { borderColor: P.tinta },
  elegibleTexto: { ...textoPortada(15, '600'), color: P.tinta },
  emoji: { fontSize: 26 },
  marca: { position: 'absolute', top: 8, end: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: P.accion, alignItems: 'center', justifyContent: 'center' },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: SP.md, padding: SP.md, borderRadius: 14, backgroundColor: P.superficie, borderWidth: 1, borderColor: P.borde },
  resumen: { borderRadius: 16, backgroundColor: P.superficie, borderWidth: 1, borderColor: P.borde, overflow: 'hidden' },
  filaResumen: { flexDirection: 'row', alignItems: 'center', gap: SP.md, paddingHorizontal: SP.md, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: P.borde },
  miniatura: { width: 36, height: 48, borderRadius: 8, backgroundColor: P.superficieAlta },
  centro: { alignItems: 'center', gap: SP.md, paddingVertical: SP.xl },
  vacio: { alignItems: 'center', gap: SP.md, paddingVertical: SP.xl },
  acciones: { gap: SP.sm, marginTop: SP.sm },
  filaBotones: { flexDirection: 'row', gap: SP.sm, flexWrap: 'wrap' },
});

export default EntraEnLaEscenaScreen;

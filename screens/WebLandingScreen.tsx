/**
 * WebLandingScreen — Home de Weë en web (escritorio y móvil web).
 *
 * Estructura (rediseño del 2026-11-15): cabecera (☰ · logo · buscar ·
 * notificaciones · avatar) → atajos Ẅall · Weëls · Explorar · Comunidades →
 * tarjeta de WeëAI con la puerta a Weë Brain → pastillas del muro → Ẅall con
 * sus publicaciones. El muro es el centro; lo de arriba ocupa poco.
 *
 * Lo que salió de aquí sigue existiendo y se alcanza por otro sitio: publicar,
 * desde el + de la barra (los mismos seis tipos); los Weëls, desde su atajo y
 * desde el menú; buscar, desde la lupa y desde Explorar. Una publicación que es
 * un Weël sigue saliendo en el muro: el muro no filtra por tipo.
 */
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../contexts/ThemeContext';
import { useT } from '../contexts/IdiomaContext';
import { useAuth } from '../contexts/AuthContext';
import { useComentariosDeLaPublicacion } from '../contexts/ComentariosContext';
import { postsService, Post } from '../services/firestoreService';
import PostCard from '../components/PostCard';
import Header from '../components/Header';
import DrawerMenu from '../components/DrawerMenu';
import PromotedSlot from '../components/boost/PromotedSlot';
import PestanasDeInicio, { FiltroDeInicio } from '../components/inicio/PestanasDeInicio';
import CampanaDePortada from '../components/inicio/CampanaDePortada';
import FilaDeWeels from '../components/inicio/FilaDeWeels';
import CarruselDeSugerencias from '../components/inicio/CarruselDeSugerencias';
import MuroVacioDeFiltro from '../components/inicio/MuroVacioDeFiltro';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useScroll } from '../contexts/ScrollContext';
import { useIdentidadActiva } from '../hooks/useEContact';
import { useMuroDeFiltro } from '../hooks/useMuroDeFiltro';
import { useSugerencias } from '../hooks/useSugerencias';
import { useResponsive } from '../hooks/useResponsive';
import { useDireccion } from '../hooks/useDireccion';
import { intercalarMuro } from '../utils/intercalarMuro';
import type { Sugerencia } from '../utils/sugerencias';
import { HomeFeedId, filterBySections, seccionesDelFeed } from '../utils/feedFilters';
import { aplicarPreferencias } from '../utils/preferenciasDeContenido';
import { usePreferenciasDeContenido } from '../hooks/usePreferenciasDeContenido';
import { SPACING, FONT_SIZE, FONT_WEIGHT, BORDER_RADIUS } from '../constants/design';
import { scale } from '../utils/scale';
import { useScrollDeBarra } from '../hooks/useScrollDeBarra';
import { sembrarMuro } from '../utils/semillaDelMuro';
import { RellenoDeMarca } from '../components/GradienteDeMarca';

const WebLandingScreen: React.FC = () => {
  const t = useT();
  const dir = useDireccion();
  const { theme } = useTheme();
  const { user } = useAuth();
  const { abrirComentarios } = useComentariosDeLaPublicacion();
  const navigation = useNavigation<any>();
  const { onScroll: reportarScroll } = useScrollDeBarra();
  const route = useRoute<any>();

  const [posts, setPosts] = useState<Post[]>([]);
  const [weels, setWeels] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawerVisible, setDrawerVisible] = useState(false);
  /*
   * El filtro del Ẅall: «Para ti» (el muro entero, que es como se entra) o
   * «Creatividad» (lo que viene de las secciones creativas). Solo acota el muro:
   * no navega ni abre Weëls. La lógica vive en `feedFilters`, compartida con el
   * móvil.
   */
  const [feedFilter, setFeedFilter] = useState<HomeFeedId>('paraTi');
  /*
   * CABEZAL A (decisión del dueño, 2026-11-29): la pestaña puesta. Filtra ESTE muro; no se navega a ninguna parte, así
   * que la puesta se ve siempre. La del medio es la agenda de la cara puesta (ËContacts con el Real, ẄContacts con el Weë).
   */
  const [filtro, setFiltro] = useState<FiltroDeInicio>('paraTi');
  const { userProfile } = useUserProfile();
  const { identidad, nombrePlural } = useIdentidadActiva();
  const comunidadesDeLaCara: string[] = Array.isArray(userProfile?.joinedCommunities) ? userProfile!.joinedCommunities : [];
  const muroDeFiltro = useMuroDeFiltro(filtro, identidad, comunidadesDeLaCara);
  const { sugerencias, nombresDeComunidades, descartar } = useSugerencias(!!user);
  const { isDesktop } = useResponsive();
  /* Al bajar, el cabezal se recoge y quedan las pestañas (96 → 44); al subir, vuelve. El mismo gesto que aparta la barra de abajo. */
  const { isScrollingDown, refreshTrigger } = useScroll();
  const [altoDelCabezal, setAltoDelCabezal] = useState(0);
  const recogido = !isDesktop && isScrollingDown;
  const muroRef = useRef<HTMLDivElement | null>(null);
  /*
   * La portada web no paginaba: enseñaba la primera tanda y ahí se acababa. Con
   * el filtro de secciones eso puede dejar fuera publicaciones perfectamente
   * válidas que solo estaban un poco más abajo en la colección, así que ahora
   * lleva cursor y un "Cargar más" (fase 2E-75).
   */
  const [lastDoc, setLastDoc] = useState<any>(null);
  const [hayMas, setHayMas] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  /*
   * EL HOME ES UN SOLO MURO.
   *
   * Arriba, los atajos y la tarjeta de WeëAI; después las pastillas, y debajo
   * el Ẅall con sus publicaciones y sus WeeTags. No hay páginas, ni gesto de
   * lado: los atajos de arriba NAVEGAN a pantallas que ya existían, no cambian
   * de página dentro del Home.
   */
  const VISIBLES_POR_TANDA = 20;

  // Publicaciones
  useEffect(() => {
    /* Una carga vieja no pisa a la nueva: con dos publicaciones seguidas, la respuesta que llega tarde ya no escribe. */
    let vivo = true;
    const loadPosts = async () => {
      try {
        const pagina = await postsService.getMuroGeneralPaginado(VISIBLES_POR_TANDA);
        if (!vivo) return;
        setPosts(pagina.visibles);
        setLastDoc(pagina.lastDoc || null);
        setHayMas(pagina.hayMas);
      } catch (error) {
        console.error('Error loading posts:', error);
      } finally {
        if (vivo) setLoading(false);
      }
    };
    loadPosts();
    /*
     * También al publicar: el compositor llama a `triggerRefresh` al volver, como en la portada nativa. Sin esto, la
     * publicación recién hecha no salía en el muro hasta recargar la página (QA funcional, 2026-12-14).
     */
    return () => {
      vivo = false;
    };
  }, [refreshTrigger]);

  /*
   * Una tanda más. El cursor se guarda pase lo que pase —aunque no deje ni una
   * publicación visible—, porque si no, volver a pulsar repetiría la misma
   * página para siempre. Y quien decide si el botón sigue ahí es `hayMas`, que
   * mira los documentos leídos y no los que pasaron el filtro.
   */
  const cargarMas = useCallback(async () => {
    if (loadingMore || !hayMas || !lastDoc) return;
    setLoadingMore(true);
    try {
      const pagina = await postsService.getMuroGeneralPaginado(VISIBLES_POR_TANDA, lastDoc);
      if (pagina.visibles.length > 0) setPosts((previas) => [...previas, ...pagina.visibles]);
      setLastDoc(pagina.lastDoc || null);
      setHayMas(pagina.hayMas);
    } catch (error) {
      console.error('Error loading more posts:', error);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hayMas, lastDoc]);

  /*
   * Si la primera tanda no dejó nada pero queda colección detrás, se sigue solo:
   * un muro vacío con un botón de "cargar más" haría trabajar a la persona para
   * ver lo que ya debería estar ahí.
   */
  useEffect(() => {
    if (!loading && !loadingMore && hayMas && lastDoc && posts.length === 0) cargarMas();
  }, [loading, loadingMore, hayMas, lastDoc, posts.length, cargarMas]);

  /* Los Weëls con los que se abre el feed desde el atajo y desde el menú: la primera tanda, con la consulta de siempre. */
  useEffect(() => {
    postsService
      .getVideoPostsPaginated(10)
      .then((result) => setWeels(result?.documents || []))
      .catch((error) => console.error('Error loading Weëls:', error));
  }, []);

  /* El muro, acotado por la pastilla puesta. Con «Para ti», entero. */
  /* Tus secciones (motores de contenido, 2026-11-27): más, normal o nada de cada sección de titulares. */
  const { prefs: prefsDeSecciones, pais: paisDeTitulares, idioma: idiomaDeTitulares } = usePreferenciasDeContenido();
  const filteredPosts = useMemo(() => aplicarPreferencias(filterBySections(posts, seccionesDelFeed(feedFilter)), prefsDeSecciones, paisDeTitulares, idiomaDeTitulares), [posts, feedFilter, prefsDeSecciones, paisDeTitulares, idiomaDeTitulares]);

  /*
   * ABRIR EL COMPOSITOR, SUBIENDO DOS NIVELES.
   *
   * Hay DOS rutas llamadas `Create`: la del MainStack, que es el compositor de
   * verdad, y la de la barra de pestañas, que no tiene pantalla —solo dibuja el
   * `+`— y devuelve null. Un `navigate('Create')` lanzado desde aquí busca en su
   * propio navegador, sube a la barra de pestañas, encuentra allí un `Create` y
   * se para: la persona acaba en una pantalla vacía.
   *
   * Así que hay que pedirlo al navegador de arriba del todo. Es el mismo patrón
   * que ya usa `LandingScreen` en nativo, que por eso funciona.
   */
  const irAlCompositor = (params?: object) => {
    const tabNavigation = navigation.getParent();
    const mainNavigation = tabNavigation?.getParent();
    if (mainNavigation) (mainNavigation as any).navigate('Create', params);
    else (navigation as any).navigate('Create', params);
  };

  // ── Weëls ──
  /* Ver Weëls abre siempre el feed; sin Weëls cargados, el feed pide los suyos y dice si no hay. Crear un Weël se hace desde el + de la barra. */
  const handleOpenWeels = () => {
    navigation.navigate('Reels', weels.length > 0 ? { initialPost: weels[0], initialVideoPosts: weels } : undefined);
  };
  useEffect(() => {
    if (!route.params?.openWeels) return;
    navigation.setParams({ openWeels: undefined });
    handleOpenWeels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.openWeels]);

  /*
   * LAS PESTAÑAS DE ARRIBA (cabezal A, 2026-11-29). Filtran el muro: Para ti ·
   * ËContacts/ẄContacts · Comunidades. Tocar la puesta sube al principio.
   * Weëls tiene su pestaña abajo y su fila en el muro; Explorar es la lupa.
   */
  const elegirFiltro = (f: FiltroDeInicio) => {
    if (f !== filtro) setFiltro(f);
    muroRef.current?.scrollTo?.({ top: 0, behavior: f === filtro ? 'smooth' : 'auto' });
  };
  /* El visor de siempre, empezando por el Weël tocado en la fila del muro. */
  const abrirWeel = (desde?: Post) => {
    if (!desde) return handleOpenWeels();
    navigation.navigate('Reels', { initialPost: desde, initialVideoPosts: weels });
  };
  const abrirSugerencia = (s: Sugerencia) => (s.clase === 'pagina' ? navigation.navigate('WeePage', { pageId: s.id }) : navigation.navigate('UserProfile', { userId: s.id }));

  /* Weë Brain no tiene ruta propia: se entra por `Specialist { id: 'brain' }`, como desde el centro creativo. Sin texto ni adjuntos. */

  // ── Feed ──
  /* Tocar una publicación abre el Ẅall inmersivo en ella, con lo que el muro ya tiene cargado (utils/semillaDelMuro.ts). */
  const handlePostPress = (post: Post) => {
    sembrarMuro({ posts: filteredPosts, indice: Math.max(0, filteredPosts.findIndex((p) => p.id === post.id)), cursor: lastDoc, hayMas });
    navigation.navigate('Wall');
  };
  /* Comentar abre la conversación en una hoja, no la pantalla de la publicación. */
  const handleComment = (postId: string) => {
    const post = posts.find((p) => p.id === postId);
    if (post) abrirComentarios(post);
  };
  const handlePrivateMessage = (userId: string, userData?: any) => {
    if (!user) return navigation.navigate('Register');
    navigation.navigate('Inbox', { screen: 'Conversation', params: { otherUserId: userId, otherUserData: userData } });
  };

  /*
   * LA PORTADA NO ESPERA AL MURO. Antes, mientras llegaba la primera tanda, la
   * pantalla entera era una rueda: ni cabecera, ni atajos, ni tarjeta de WeëAI.
   * Ahora la cáscara se pinta al instante y la rueda gira solo donde va a
   * aparecer el muro, que es lo único que de verdad está viajando.
   */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', backgroundColor: theme.colors.background, overflow: 'hidden' }}>
      {/*
        CABEZAL A: tu cara (abre el ☰) · logo centrado · lupa · campana, y debajo las pestañas. Al bajar el cabezal se
        recoge y las pestañas quedan arriba. En escritorio no hay cabezal: la barra lateral ya es el menú y lleva el logo y
        tu cara; la campana va al final de la banda de pestañas.
      */}
      <div style={{ flexShrink: 0, zIndex: 100, overflow: 'hidden' }}>
        {!isDesktop && (
          <div style={{ marginTop: recogido ? -altoDelCabezal : 0, transition: 'margin-top 200ms ease' }}>
            <View onLayout={(e) => setAltoDelCabezal(e.nativeEvent.layout.height)}>
              <Header
                onMenuPress={() => setDrawerVisible(true)}
                portada
                onSearchPress={() => navigation.navigate('Search')}
                onNotificationsPress={() => navigation.navigate('Notifications')}
              />
            </View>
          </div>
        )}
        <PestanasDeInicio
          puesto={filtro}
          onSelect={elegirFiltro}
          nombreDeContactos={nombrePlural}
          alFinal={isDesktop && user ? <CampanaDePortada onPress={() => navigation.navigate('Notifications')} /> : null}
        />
      </div>

      {/* Al bajar, la barra de navegación se aparta; al subir, vuelve. */}
      <div ref={muroRef} onScroll={reportarScroll} style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch' }}>
        {/* WeëAI ya no ocupa la portada (propuesta de Home 0+, 2026-11-23): vive en el +, en el ☰ y en «Recrear este estilo». */}
        {/* Creado por la comunidad: el Ẅall, el centro del Home. */}
        <div style={{ padding: '4px 16px 100px' }}>
          {/* Boost: UNA publicación promocionada de otra cuenta, si el servidor tiene alguna para ti (docs/BOOST.md). */}
          <PromotedSlot pintar={(p, abrir) => <PostCard post={p} onPress={abrir} onComment={handleComment} onPrivateMessage={handlePrivateMessage} isVisible={true} variante="muro" />} />

          {/*
            Mientras el paginador diga que queda muro detrás no se enseña el
            cartel de vacío: con secciones, una tanda puede no dejar nada y aun
            así haber publicaciones un poco más abajo. Decir "todavía no hay
            publicaciones" ahí sería mentir.
          */}
          {filtro !== 'paraTi' ? (
            /* «ËContacts/ẄContacts» y «Comunidades»: el mismo muro, acotado a la cara puesta. */
            <>
              {filtro === 'comunidades' && comunidadesDeLaCara.length > 0 && (
                <TouchableOpacity onPress={() => navigation.navigate('ExploreCommunities')} style={styles.puertaComunidades} accessibilityRole="button" accessibilityLabel={t('home.exploreCommunities')}>
                  <Text style={[styles.puertaComunidadesTexto, { color: theme.dark ? theme.colors.interaction : theme.colors.text }]}>{t('home.exploreCommunities')} {dir.flecha.adelante}</Text>
                </TouchableOpacity>
              )}
              {muroDeFiltro.cargando ? (
                <View style={styles.loadingContainer} accessibilityRole="progressbar" accessibilityLabel={t('common.loading')}>
                  <ActivityIndicator size="large" color={theme.colors.accent} />
                </View>
              ) : muroDeFiltro.posts.length === 0 ? (
                <>
                  <MuroVacioDeFiltro filtro={filtro} nombreDeContactos={nombrePlural} onExplorarComunidades={() => navigation.navigate('ExploreCommunities')} />
                  {filtro === 'contactos' && (
                    <div style={{ margin: '12px -16px 0' }}>
                      <CarruselDeSugerencias sugerencias={sugerencias} nombresDeComunidades={nombresDeComunidades} onAbrir={abrirSugerencia} onDescartar={(s) => descartar(s.id)} />
                    </div>
                  )}
                </>
              ) : (
                aplicarPreferencias(muroDeFiltro.posts, prefsDeSecciones, paisDeTitulares, idiomaDeTitulares).map((post) => (
                  <div key={post.id} style={{ marginBottom: 16 }}>
                    <PostCard post={post} onPress={() => handlePostPress(post)} onComment={handleComment} onPrivateMessage={handlePrivateMessage} isVisible={true} variante="muro" />
                  </div>
                ))
              )}
              {muroDeFiltro.hayMas && muroDeFiltro.posts.length > 0 && (
                <TouchableOpacity
                  onPress={muroDeFiltro.cargarMas}
                  disabled={muroDeFiltro.cargandoMas}
                  style={[styles.cargarMas, { borderColor: theme.colors.border, backgroundColor: theme.colors.card, opacity: muroDeFiltro.cargandoMas ? 0.6 : 1 }]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.loadMore')}
                >
                  {muroDeFiltro.cargandoMas ? <ActivityIndicator size="small" color={theme.colors.accent} /> : <Text style={[styles.cargarMasTexto, { color: theme.colors.text }]}>{t('common.loadMore')}</Text>}
                </TouchableOpacity>
              )}
            </>
          ) : loading ? (
            <View style={styles.loadingContainer} accessibilityRole="progressbar" accessibilityLabel={t('common.loading')}>
              <ActivityIndicator size="large" color={theme.colors.accent} />
            </View>
          ) : filteredPosts.length === 0 && posts.length === 0 && hayMas ? null : filteredPosts.length === 0 ? (
            <View style={[styles.emptyState, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
              <Text style={styles.emptyEmoji}>✨</Text>
              <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>{posts.length === 0 ? t('home.wallEmptyTitle') : t('home.wallFilteredTitle')}</Text>
              <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>
                {posts.length === 0 ? t('home.wallEmptyHint') : t('home.wallFilteredHint')}
              </Text>
              <TouchableOpacity onPress={() => (user ? irAlCompositor() : navigation.navigate('Register'))} style={[styles.emptyButton, { backgroundColor: theme.colors.accent }]} activeOpacity={0.85} accessibilityLabel={t('composer.createPost')}>
                <RellenoDeMarca radio={BORDER_RADIUS.full} />
                <Text style={styles.emptyButtonText}>{t('nav.create')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            /*
              «Para ti»: el Ẅall con la fila de Weëls cada ~10 publicaciones y «Sugerencias para ti» cada ~15 (máx. 2),
              nunca pegados a un titular (utils/intercalarMuro.ts).
            */
            intercalarMuro(filteredPosts, {
              esTitular: (p) => !!p.motor,
              idDe: (p) => p.id || '',
              conWeels: weels.length > 0,
              conSugerencias: sugerencias.length > 0,
            }).map((pieza) => (
              pieza.tipo === 'weels' ? (
                <div key={pieza.clave} style={{ margin: '0 -16px 8px' }}>
                  <FilaDeWeels weels={weels} onAbrir={abrirWeel} />
                </div>
              ) : pieza.tipo === 'sugerencias' ? (
                <div key={pieza.clave} style={{ margin: '0 -16px 8px' }}>
                  <CarruselDeSugerencias sugerencias={sugerencias} nombresDeComunidades={nombresDeComunidades} onAbrir={abrirSugerencia} onDescartar={(s) => descartar(s.id)} />
                </div>
              ) : (
                <div key={pieza.clave} style={{ marginBottom: 16 }}>
                  {/* El Ẅall es un muro: sin tarjeta alrededor de cada publicación, y cada una con su WeeTag. */}
                  <PostCard post={pieza.post} onPress={() => handlePostPress(pieza.post)} onComment={handleComment} onPrivateMessage={handlePrivateMessage} isVisible={true} variante="muro" />
                </div>
              )
            ))
          )}

          {/*
            Cargar más. Aparece solo mientras queda muro por leer y desaparece
            cuando se acaba de verdad: no hay scroll infinito en la web, así que
            sin este botón la portada se quedaba en la primera tanda.
          */}
          {filtro === 'paraTi' && hayMas && posts.length > 0 && (
            <TouchableOpacity
              onPress={cargarMas}
              disabled={loadingMore}
              style={[styles.cargarMas, { borderColor: theme.colors.border, backgroundColor: theme.colors.card, opacity: loadingMore ? 0.6 : 1 }]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={t('common.loadMore')}
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={theme.colors.accent} />
              ) : (
                <Text style={[styles.cargarMasTexto, { color: theme.colors.text }]}>{t('common.loadMore')}</Text>
              )}
            </TouchableOpacity>
          )}
        </div>
      </div>

      <DrawerMenu visible={drawerVisible} onClose={() => setDrawerVisible(false)} />
    </div>
  );
};

const styles = StyleSheet.create({
  /* La rueda del muro mientras llega la primera tanda: ocupa el sitio del muro, no la pantalla. */
  loadingContainer: {
    minHeight: scale(220),
    justifyContent: 'center',
    alignItems: 'center',
  },
  /* La puerta al explorador de comunidades, arriba de la pestaña «Comunidades» (antes era un atajo del cabezal). */
  puertaComunidades: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  puertaComunidadesTexto: {
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.semibold,
  },
  /* El botón de seguir leyendo: ancho entero, discreto, y con sitio para tocar. */
  cargarMas: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: BORDER_RADIUS.full,
    paddingVertical: SPACING.md,
    marginTop: SPACING.sm,
    marginBottom: SPACING.xl,
  },
  cargarMasTexto: {
    fontSize: FONT_SIZE.base,
    fontWeight: FONT_WEIGHT.medium,
  },
  sectionTitle: {
    fontSize: scale(18),
    fontWeight: FONT_WEIGHT.bold,
    marginBottom: SPACING.sm,
  },
  emptyState: {
    alignItems: 'center',
    padding: SPACING.xl,
    borderRadius: BORDER_RADIUS.lg,
    borderWidth: 1,
    gap: scale(6),
  },
  emptyEmoji: {
    fontSize: scale(32),
  },
  emptyTitle: {
    fontSize: FONT_SIZE.md,
    fontWeight: FONT_WEIGHT.bold,
  },
  emptyText: {
    fontSize: FONT_SIZE.sm,
    textAlign: 'center',
    lineHeight: scale(20),
  },
  emptyButton: {
    marginTop: SPACING.sm,
    height: scale(40),
    paddingHorizontal: SPACING.lg,
    borderRadius: BORDER_RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonText: {
    color: '#1F2937',
    fontSize: FONT_SIZE.sm,
    fontWeight: FONT_WEIGHT.medium,
  },
});

export default WebLandingScreen;

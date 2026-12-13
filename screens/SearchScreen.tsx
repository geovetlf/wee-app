import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Platform,
  BackHandler,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconoDeTrazo } from '../components/icons/IconoDeTrazo';
import IconoDireccional from '../components/IconoDireccional';
import IconoMeGusta from '../components/IconoMeGusta';

import { useNavigation, useRoute } from '@react-navigation/native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../contexts/ThemeContext';
import { useIdioma } from '../contexts/IdiomaContext';
import { paraBuscar } from '../i18n/caja';
import { useAuth } from '../contexts/AuthContext';
import { useUserProfile } from '../contexts/UserProfileContext';
import { useResponsive } from '../hooks/useResponsive';
import { useCommunities } from '../hooks/useCommunities';
import { communityService, Community } from '../services/communityService';
import { searchUsers, searchPosts, getTrendingPosts, getPopularHashtags, getPostsByHashtag, Post, UserProfile, PopularHashtag } from '../services/firestoreService';
import AvatarDisplay from '../components/avatars/AvatarDisplay';
import { referenciaPublicaDe } from '../utils/identidadPublica';
import { formatNumber } from '../utils/formatoCorto';
import { StackNavigationProp } from '@react-navigation/stack';
import { MainStackParamList } from '../navigation/MainStackNavigator';
import { descripcionDeComunidad, nombreDeComunidad } from '../utils/comunidadesDeWee';
import { RellenoDeMarca } from '../components/GradienteDeMarca';

type SearchCategory = 'comunidades' | 'usuarios' | 'posts';

const SearchScreen: React.FC = () => {
  const { t, locale } = useIdioma();
  const { theme } = useTheme();
  /* Monocromo (2026-11-16): la tinta del tema (#0A0A0A / #FAFAFA) dice el estado activo; el dorado→naranja queda para la acción principal. */
  const tinta = theme.dark ? '#FAFAFA' : '#0A0A0A';
  const sobreTinta = theme.dark ? '#0A0A0A' : '#FAFAFA';
  const { user } = useAuth();
  const { userProfile } = useUserProfile();
  const { joinCommunity, leaveCommunity, isMember } = useCommunities(userProfile?.uid);
  const { isDesktop } = useResponsive();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<StackNavigationProp<MainStackParamList>>();
  const route = useRoute<any>();
  const [searchQuery, setSearchQuery] = useState<string>(route.params?.query ?? '');

  // Lo que se escribió en el buscador de la columna derecha llega aquí
  useEffect(() => {
    if (typeof route.params?.query === 'string' && route.params.query) setSearchQuery(route.params.query);
  }, [route.params?.query]);
  const [activeCategory, setActiveCategory] = useState<SearchCategory>('comunidades');
  const [communities, setCommunities] = useState<Community[]>([]);
  const [filteredCommunities, setFilteredCommunities] = useState<Community[]>([]);
  const [searchedUsers, setSearchedUsers] = useState<UserProfile[]>([]);
  const [searchedPosts, setSearchedPosts] = useState<Post[]>([]);
  const [trendingPosts, setTrendingPosts] = useState<Post[]>([]);
  const [popularHashtags, setPopularHashtags] = useState<PopularHashtag[]>([]);
  const [hashtagPosts, setHashtagPosts] = useState<Post[]>([]);
  const [selectedHashtag, setSelectedHashtag] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [loadingHashtagPosts, setLoadingHashtagPosts] = useState(false);

  // Manejar el botón de retroceso de Android
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;

      const onBackPress = () => {
        navigation.goBack();
        return true;
      };

      const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
      return () => subscription.remove();
    }, [navigation])
  );

  const handleClose = () => {
    navigation.goBack();
  };

  // Cargar comunidades, trending y hashtags al inicio
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        setLoading(true);
        const [allCommunities, trending, hashtags] = await Promise.all([
          communityService.getCommunities(),
          getTrendingPosts(10),
          getPopularHashtags(12),
        ]);
        setCommunities(allCommunities);
        setFilteredCommunities(allCommunities);
        setTrendingPosts(trending);
        setPopularHashtags(hashtags);
      } catch (error) {
        console.error('Error loading initial data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadInitialData();
  }, []);

  // Buscar cuando cambia la query. El `clearTimeout` solo para la búsqueda que no ha EMPEZADO; la que ya está en
  // camino podía volver después de la nueva («ca» después de «casa») y dejar en pantalla los resultados de antes.
  useEffect(() => {
    let vigente = true;
    const searchTimeout = setTimeout(async () => {
      if (searchQuery.trim().length >= 2) {
        setSearching(true);
        try {
          // Filtrar comunidades localmente («ibrahim» encuentra «İbrahim»: i18n/caja.ts). Por lo guardado y por lo que
          // se LEE: una comunidad de Weë se encuentra también por su nombre en el idioma de quien busca («Film og animation»).
          const buscado = paraBuscar(searchQuery);
          const filtered = communities.filter(c =>
            paraBuscar(c.name).includes(buscado) ||
            paraBuscar(c.description).includes(buscado) ||
            paraBuscar(nombreDeComunidad(c, t, locale)).includes(buscado) ||
            paraBuscar(descripcionDeComunidad(c, t, locale)).includes(buscado)
          );
          setFilteredCommunities(filtered);

          // Buscar usuarios en Firebase
          const users = await searchUsers(searchQuery, 10, locale);
          if (!vigente) return;
          setSearchedUsers(users);

          // Buscar posts en Firebase
          const posts = await searchPosts(searchQuery, 10);
          if (!vigente) return;
          setSearchedPosts(posts);
        } catch (error) {
          console.error('Error searching:', error);
        } finally {
          if (vigente) setSearching(false);
        }
      } else {
        /* Si una búsqueda larga seguía en camino, ya no es vigente y no apagará el indicador: lo apaga esta. */
        setSearching(false);
        setFilteredCommunities(communities);
        setSearchedUsers([]);
        setSearchedPosts([]);
      }
    }, 300); // Debounce de 300ms

    return () => {
      vigente = false;
      clearTimeout(searchTimeout);
    };
  }, [searchQuery, communities, t, locale]);

  const handleClearSearch = () => {
    setSearchQuery('');
    setFilteredCommunities(communities);
    setSearchedUsers([]);
    setSearchedPosts([]);
    setSelectedHashtag(null);
    setHashtagPosts([]);
  };

  const handleCommunityPress = (community: Community) => {
    if (community.id) {
      navigation.navigate('Community', { communityId: community.id });
    }
  };

  const handleUserPress = (userId: string) => {
    navigation.navigate('UserProfile', { userId });
  };

  const handlePostPress = (post: Post) => {
    navigation.navigate('PostDetail', { postId: post.id, post });
  };

  const handleHashtagPress = async (hashtag: string) => {
    if (selectedHashtag === hashtag) {
      // Deseleccionar
      setSelectedHashtag(null);
      setHashtagPosts([]);
      return;
    }

    setSelectedHashtag(hashtag);
    setLoadingHashtagPosts(true);
    try {
      const posts = await getPostsByHashtag(hashtag, 20);
      setHashtagPosts(posts);
    } catch (error) {
      console.error('Error loading hashtag posts:', error);
    } finally {
      setLoadingHashtagPosts(false);
    }
  };

  const handleToggleJoin = async (communityId: string) => {
    if (!user || !communityId || joiningId) return;
    setJoiningId(communityId);
    try {
      if (isMember(communityId)) {
        await leaveCommunity(communityId);
      } else {
        await joinCommunity(communityId);
      }
    } catch (error) {
      console.log('Error toggling community membership:', error);
    } finally {
      setJoiningId(null);
    }
  };

  const clearHashtagSelection = () => {
    setSelectedHashtag(null);
    setHashtagPosts([]);
  };

  const renderContent = () => (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Header con botón de cerrar y búsqueda */}
      <View style={[styles.header, {
        backgroundColor: theme.colors.background,
        borderBottomColor: 'transparent',
        paddingTop: insets.top + 8,
      }]}>
        {/*
          ATRÁS A LA IZQUIERDA Y EL MISMO NOMBRE QUE LA PUERTA (coordinación UX, 2026-11-28). Se llega desde la pestaña
          «Explorar» del Home, desde la lupa y desde la barra lateral: es una pantalla de segundo nivel como Configuración,
          así que lleva la flecha atrás donde la llevan todas (antes, un ✕ a la derecha) y se llama «Explorar», como la
          pestaña que la abre (antes «Buscar»: dos nombres para un sitio, ley de similitud). La caja sigue diciendo «Buscar…».
        */}
        <View style={[styles.headerTop, { justifyContent: 'flex-start', gap: 8 }]}>
          <TouchableOpacity
            onPress={handleClose}
            style={styles.closeButton}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            hitSlop={8}
          >
            <IconoDireccional name="arrow-back" size={24} color={theme.colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: theme.colors.text }]} accessibilityRole="header">{t('menu.explore')}</Text>
        </View>

        {/* Campo de búsqueda */}
        <View style={[styles.searchInput, {
          backgroundColor: theme.colors.surface,
          borderColor: 'transparent',
        }]}>
          <IconoDeTrazo name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={[styles.textInput, { color: theme.colors.text }]}
            placeholder={t('search.placeholder')}
            placeholderTextColor={theme.colors.textSecondary}
            value={searchQuery}
            onChangeText={(text) => {
              setSearchQuery(text);
              if (text.trim() && selectedHashtag) {
                setSelectedHashtag(null);
                setHashtagPosts([]);
              }
            }}
            autoCorrect={false}
            autoCapitalize="none"
            autoFocus={false}
          />
          {searching && (
            <ActivityIndicator size="small" color={tinta} style={{ marginRight: 8 }} />
          )}
          {searchQuery.length > 0 && !searching && (
            <TouchableOpacity onPress={handleClearSearch}>
              <IconoDeTrazo name="close-circle" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        {/* Categorías - solo mostrar cuando hay búsqueda */}
        {!!(searchQuery.trim() || selectedHashtag) && (
        <View style={styles.categories}>
          <TouchableOpacity
            style={[styles.categoryButton, {
              backgroundColor: activeCategory === 'comunidades' ? tinta : 'transparent',
              borderColor: 'transparent',
            }]}
            onPress={() => setActiveCategory('comunidades')}
          >
            <RellenoDeMarca radio={20} apagada={activeCategory !== 'comunidades'} />
            <IconoDeTrazo
              name="people"
              size={14}
              color={activeCategory === 'comunidades' ? sobreTinta : theme.colors.textSecondary}
              style={{ marginRight: 4 }}
            />
            <Text style={[styles.categoryText, {
              color: activeCategory === 'comunidades' ? sobreTinta : theme.colors.textSecondary,
              fontWeight: activeCategory === 'comunidades' ? '600' : '400',
            }]}>
              {t('search.communities')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.categoryButton, {
              backgroundColor: activeCategory === 'usuarios' ? tinta : 'transparent',
              borderColor: 'transparent',
            }]}
            onPress={() => setActiveCategory('usuarios')}
          >
            <RellenoDeMarca radio={20} apagada={activeCategory !== 'usuarios'} />
            <IconoDeTrazo
              name="person"
              size={14}
              color={activeCategory === 'usuarios' ? sobreTinta : theme.colors.textSecondary}
              style={{ marginRight: 4 }}
            />
            <Text style={[styles.categoryText, {
              color: activeCategory === 'usuarios' ? sobreTinta : theme.colors.textSecondary,
              fontWeight: activeCategory === 'usuarios' ? '600' : '400',
            }]}>
              {t('search.people')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.categoryButton, {
              backgroundColor: activeCategory === 'posts' ? tinta : 'transparent',
              borderColor: 'transparent',
            }]}
            onPress={() => setActiveCategory('posts')}
          >
            <RellenoDeMarca radio={20} apagada={activeCategory !== 'posts'} />
            <IconoDeTrazo
              name="document-text"
              size={14}
              color={activeCategory === 'posts' ? sobreTinta : theme.colors.textSecondary}
              style={{ marginRight: 4 }}
            />
            <Text style={[styles.categoryText, {
              color: activeCategory === 'posts' ? sobreTinta : theme.colors.textSecondary,
              fontWeight: activeCategory === 'posts' ? '600' : '400',
            }]}>
              {t('search.posts')}
            </Text>
          </TouchableOpacity>
        </View>
        )}
      </View>

      {/* Contenido scrolleable */}
      <ScrollView
        style={styles.content}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={true}
        keyboardShouldPersistTaps="handled"
        bounces={true}
        nestedScrollEnabled={true}
      >
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={tinta} />
            <Text style={[styles.loadingText, { color: theme.colors.textSecondary }]}>
              {t('search.loading')}
            </Text>
          </View>
        ) : (
          <View style={styles.categoryContent}>
            {/* Mostrar Discover cuando no hay búsqueda */}
            {!searchQuery.trim() && !selectedHashtag && (
              <>
                {/* Hashtags Populares */}
                {popularHashtags.length > 0 && (
                  <View style={styles.discoverSection}>
                    <View style={styles.sectionHeader}>
                      <IconoDeTrazo name="trending-up" size={20} color={tinta} />
                      <Text style={[styles.sectionTitle, { color: theme.colors.text, marginBottom: 0, marginLeft: 8 }]}>
                        {t('search.popularTopics')}
                      </Text>
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.hashtagsScroll}
                    >
                      {popularHashtags.map((item) => (
                        <TouchableOpacity
                          key={item.tag}
                          style={[styles.hashtagChip, {
                            backgroundColor: theme.colors.surface,
                            borderColor: 'transparent',
                          }]}
                          onPress={() => handleHashtagPress(item.tag)}
                          activeOpacity={0.7}
                        >
                          <Text style={[styles.hashtagText, { color: tinta }]}>
                            #{item.tag}
                          </Text>
                          <View style={[styles.hashtagCount, { backgroundColor: tinta }]}>
                            <Text style={[styles.hashtagCountText, { color: sobreTinta }]}>{item.count}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}

                {/* Posts Trending */}
                {trendingPosts.length > 0 && (
                  <View style={styles.discoverSection}>
                    <View style={styles.sectionHeader}>
                      <IconoDeTrazo name="flame" size={20} color={tinta} />
                      <Text style={[styles.sectionTitle, { color: theme.colors.text, marginBottom: 0, marginLeft: 8 }]}>
                        {t('search.trending')}
                      </Text>
                    </View>
                    {trendingPosts.slice(0, 5).map((post, index) => (
                      <TouchableOpacity
                        key={post.id}
                        style={[styles.trendingItem, {
                          backgroundColor: theme.colors.surface,
                          borderColor: 'transparent',
                        }]}
                        onPress={() => handlePostPress(post)}
                        activeOpacity={0.8}
                      >
                        <View style={[styles.trendingRank, { backgroundColor: index < 3 ? tinta : theme.colors.surface }]}>
                          <Text style={[styles.trendingRankText, { color: index < 3 ? sobreTinta : theme.colors.textSecondary }]}>{index + 1}</Text>
                        </View>
                        <View style={styles.trendingContent}>
                          <Text style={[styles.trendingText, { color: theme.colors.text }]} numberOfLines={2}>
                            {post.content}
                          </Text>
                          <View style={styles.trendingStats}>
                            <IconoMeGusta size={12} color={theme.colors.textSecondary} />
                            <Text style={[styles.trendingStatText, { color: theme.colors.textSecondary }]}>
                              {formatNumber(post.likes || 0, locale)}
                            </Text>
                            <IconoDeTrazo name="chatbubble" size={12} color={theme.colors.textSecondary} style={{ marginLeft: 12 }} />
                            <Text style={[styles.trendingStatText, { color: theme.colors.textSecondary }]}>
                              {post.comments || 0}
                            </Text>
                          </View>
                        </View>
                        {post.imageUrls && post.imageUrls.length > 0 && (
                          <Image
                            source={{ uri: post.imageUrlsThumbnails?.[0] || post.imageUrls[0] }}
                            style={styles.trendingImage}
                          />
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </>
            )}

            {/* Posts de hashtag seleccionado */}
            {!!selectedHashtag && (
              <View>
                <View style={styles.hashtagHeader}>
                  <TouchableOpacity onPress={clearHashtagSelection} style={styles.backButton}>
                    <IconoDireccional name="arrow-back" size={24} color={theme.colors.text} />
                  </TouchableOpacity>
                  <Text style={[styles.sectionTitle, { color: tinta, marginBottom: 0, flex: 1 }]}>
                    #{selectedHashtag}
                  </Text>
                </View>
                {loadingHashtagPosts ? (
                  <View style={styles.loadingContainer}>
                    <ActivityIndicator size="small" color={tinta} />
                  </View>
                ) : hashtagPosts.length === 0 ? (
                  <View style={styles.noResults}>
                    <IconoDeTrazo name="document-text-outline" size={48} color={theme.colors.textSecondary} />
                    <Text style={[styles.noResultsText, { color: theme.colors.textSecondary }]}>
                      {t('search.noPostsForTopic')}
                    </Text>
                  </View>
                ) : (
                  hashtagPosts.map((post) => (
                    <TouchableOpacity
                      key={post.id}
                      style={[styles.postItem, {
                        backgroundColor: theme.colors.card,
                        borderColor: 'transparent',
                      }]}
                      onPress={() => handlePostPress(post)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.postContent, { color: theme.colors.text }]} numberOfLines={3}>
                        {post.content}
                      </Text>
                      {post.imageUrls && post.imageUrls.length > 0 && (
                        <Image
                          source={{ uri: post.imageUrlsThumbnails?.[0] || post.imageUrls[0] }}
                          style={[styles.postImage, { backgroundColor: theme.colors.surface }]}
                          resizeMode="cover"
                        />
                      )}
                      <View style={styles.postStats}>
                        <View style={styles.postStat}>
                          <IconoMeGusta size={14} color={theme.colors.textSecondary} />
                          <Text style={[styles.postStatText, { color: theme.colors.textSecondary }]}>
                            {formatNumber(post.likes || 0, locale)}
                          </Text>
                        </View>
                        <View style={styles.postStat}>
                          <IconoDeTrazo name="chatbubble" size={14} color={theme.colors.textSecondary} />
                          <Text style={[styles.postStatText, { color: theme.colors.textSecondary }]}>
                            {formatNumber(post.comments || 0, locale)}
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </View>
            )}

            {/* Comunidades - solo mostrar si hay búsqueda o no hay hashtag seleccionado */}
            {!!(activeCategory === 'comunidades' && searchQuery.trim()) && (
              <View>
                <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                  {t('search.results')}
                </Text>
                {filteredCommunities.length === 0 ? (
                  <View style={styles.noResults}>
                    <IconoDeTrazo name="people-outline" size={48} color={theme.colors.textSecondary} />
                    <Text style={[styles.noResultsText, { color: theme.colors.textSecondary }]}>
                      {t('search.noCommunities')}
                    </Text>
                  </View>
                ) : (
                  filteredCommunities.map((community) => (
                    <TouchableOpacity
                      key={community.id}
                      style={[styles.communityItem, { backgroundColor: theme.colors.surface }]}
                      onPress={() => handleCommunityPress(community)}
                      activeOpacity={0.8}
                    >
                      <View style={[styles.communityIcon, { backgroundColor: theme.colors.surface }]}>
                        <IconoDeTrazo
                          name={community.icon as any}
                          size={24}
                          color={tinta}
                        />
                      </View>
                      <View style={styles.communityInfo}>
                        <Text style={[styles.communityName, { color: theme.colors.text }]}>
                          {nombreDeComunidad(community, t, locale)}
                        </Text>
                        <Text style={[styles.communityDescription, { color: theme.colors.textSecondary }]} numberOfLines={2}>
                          {descripcionDeComunidad(community, t, locale)}
                        </Text>
                        {/* El plural lo elige el número; la cifra se escribe como siempre, con formatNumber. */}
                        <View style={styles.communityStats}>
                          <IconoDeTrazo name="people" size={12} color={theme.colors.textSecondary} />
                          <Text style={[styles.communityStat, { color: theme.colors.textSecondary }]}>
                            {t('communities.memberCount', { contador: community.memberCount || 0, cantidad: formatNumber(community.memberCount, locale) })}
                          </Text>
                          <IconoDeTrazo name="document-text" size={12} color={theme.colors.textSecondary} style={{ marginLeft: 12 }} />
                          <Text style={[styles.communityStat, { color: theme.colors.textSecondary }]}>
                            {t('common.postsCount', { contador: community.postCount || 0, cantidad: formatNumber(community.postCount, locale) })}
                          </Text>
                        </View>
                      </View>
                      {!!(user && community.id) && (
                        joiningId === community.id ? (
                          <ActivityIndicator size="small" color={tinta} style={{ marginLeft: 8 }} />
                        ) : isMember(community.id) ? (
                          <TouchableOpacity
                            style={[styles.joinButton, {
                              backgroundColor: theme.colors.surface,
                              borderColor: 'transparent',
                            }]}
                            onPress={(e) => { e.stopPropagation?.(); handleToggleJoin(community.id!); }}
                            activeOpacity={0.7}
                          >
                            <IconoDeTrazo name="checkmark" size={14} color={theme.colors.textSecondary} />
                            <Text style={[styles.joinButtonText, { color: theme.colors.textSecondary }]}>{t('search.member')}</Text>
                          </TouchableOpacity>
                        ) : (
                          <TouchableOpacity
                            style={[styles.joinButton, { backgroundColor: tinta }]}
                            onPress={(e) => { e.stopPropagation?.(); handleToggleJoin(community.id!); }}
                            activeOpacity={0.7}
                          >
                            <RellenoDeMarca radio={16} />
                            <IconoDeTrazo name="add" size={14} color={sobreTinta} />
                            <Text style={[styles.joinButtonText, { color: sobreTinta }]}>{t('communities.join')}</Text>
                          </TouchableOpacity>
                        )
                      )}
                      {!user && (
                        <IconoDireccional name="chevron-forward" size={20} color={theme.colors.textSecondary} />
                      )}
                    </TouchableOpacity>
                  ))
                )}
              </View>
            )}

            {/* Usuarios - solo mostrar si hay búsqueda */}
            {!!(activeCategory === 'usuarios' && searchQuery.trim() && !selectedHashtag) && (
              <View>
                <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                  {searchQuery.trim().length >= 2 ? t('search.peopleFound') : t('search.searchPeople')}
                </Text>
                {searchQuery.trim().length < 2 ? (
                  <View style={styles.noResults}>
                    <IconoDeTrazo name="search-outline" size={48} color={theme.colors.textSecondary} />
                    <Text style={[styles.noResultsText, { color: theme.colors.textSecondary }]}>
                      {t('search.typeTwoForPeople')}
                    </Text>
                  </View>
                ) : searchedUsers.length === 0 ? (
                  <View style={styles.noResults}>
                    <IconoDeTrazo name="person-outline" size={48} color={theme.colors.textSecondary} />
                    {/* Lo que la persona escribió entra por hueco, tal cual: no se traduce. */}
                    <Text style={[styles.noResultsText, { color: theme.colors.textSecondary }]}>
                      {t('search.noPeopleFor', { busqueda: searchQuery })}
                    </Text>
                  </View>
                ) : (
                  searchedUsers.map((user) => (
                    <TouchableOpacity
                      key={user.uid}
                      style={[styles.userItem, { borderBottomColor: 'transparent' }]}
                      onPress={() => handleUserPress(referenciaPublicaDe(user) ?? user.uid)}
                      activeOpacity={0.8}
                    >
                      <AvatarDisplay
                        size={48}
                        avatarType={user.avatarType || 'predefined'}
                        avatarId={user.avatarId || 'male'}
                        photoURL={typeof user.photoURL === 'string' ? user.photoURL : undefined}
                        photoURLThumbnail={typeof user.photoURLThumbnail === 'string' ? user.photoURLThumbnail : undefined}
                        backgroundColor={theme.colors.surface}
                        showBorder={false}
                      />
                      <View style={styles.userInfo}>
                        <Text style={[styles.userName, { color: theme.colors.text }]}>
                          {user.displayName || t('common.anonymousUser')}
                        </Text>
                        {!!user.bio && (
                          <Text style={[styles.userBio, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                            {user.bio}
                          </Text>
                        )}
                        {/*
                          Solo publicaciones.
                          "N seguidores" salía de `followers`, el contador del
                          sistema antiguo, que ya no alimenta la experiencia
                          social de personas. Y no se sustituye por un número de
                          ËContacts: eso exigiría una consulta por cada persona
                          de la lista, y el contador histórico no se convierte en
                          ËContacts —son cosas distintas—. Quien quiera saberlo,
                          entra al perfil.
                        */}
                        <View style={styles.userStats}>
                          <Text style={[styles.userStat, { color: theme.colors.textSecondary }]}>
                            {t('common.postsCount', { contador: user.posts || 0, cantidad: formatNumber(user.posts || 0, locale) })}
                          </Text>
                        </View>
                      </View>
                      <IconoDireccional name="chevron-forward" size={16} color={theme.colors.textSecondary} />
                    </TouchableOpacity>
                  ))
                )}
              </View>
            )}

            {/* Posts - solo mostrar si hay búsqueda */}
            {!!(activeCategory === 'posts' && searchQuery.trim() && !selectedHashtag) && (
              <View>
                <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                  {searchQuery.trim().length >= 2 ? t('search.postsFound') : t('search.searchPosts')}
                </Text>
                {searchQuery.trim().length < 2 ? (
                  <View style={styles.noResults}>
                    <IconoDeTrazo name="search-outline" size={48} color={theme.colors.textSecondary} />
                    <Text style={[styles.noResultsText, { color: theme.colors.textSecondary }]}>
                      {t('search.typeTwoForPosts')}
                    </Text>
                  </View>
                ) : searchedPosts.length === 0 ? (
                  <View style={styles.noResults}>
                    <IconoDeTrazo name="document-text-outline" size={48} color={theme.colors.textSecondary} />
                    <Text style={[styles.noResultsText, { color: theme.colors.textSecondary }]}>
                      {t('search.noPostsFor', { busqueda: searchQuery })}
                    </Text>
                  </View>
                ) : (
                  searchedPosts.map((post) => (
                    <TouchableOpacity
                      key={post.id}
                      style={[styles.postItem, {
                        backgroundColor: theme.colors.card,
                        borderColor: 'transparent',
                      }]}
                      onPress={() => handlePostPress(post)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.postContent, { color: theme.colors.text }]} numberOfLines={3}>
                        {post.content}
                      </Text>

                      {post.imageUrls && post.imageUrls.length > 0 && (
                        <Image
                          source={{ uri: post.imageUrlsThumbnails?.[0] || post.imageUrls[0] }}
                          style={[styles.postImage, { backgroundColor: theme.colors.surface }]}
                          resizeMode="cover"
                        />
                      )}

                      <View style={styles.postStats}>
                        <View style={styles.postStat}>
                          <IconoMeGusta size={14} color={theme.colors.textSecondary} />
                          <Text style={[styles.postStatText, { color: theme.colors.textSecondary }]}>
                            {formatNumber(post.likes || 0, locale)}
                          </Text>
                        </View>
                        <View style={styles.postStat}>
                          <IconoDeTrazo name="chatbubble" size={14} color={theme.colors.textSecondary} />
                          <Text style={[styles.postStatText, { color: theme.colors.textSecondary }]}>
                            {formatNumber(post.comments || 0, locale)}
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );

  return renderContent();
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchInput: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    marginLeft: 8,
  },
  categories: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  categoryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  categoryText: {
    fontSize: 13,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
  },
  categoryContent: {
    paddingVertical: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
    paddingHorizontal: 16,
  },
  // Community styles
  communityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    marginHorizontal: 16,
  },
  communityIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  communityInfo: {
    flex: 1,
  },
  communityName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  communityDescription: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 6,
  },
  communityStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  communityStat: {
    fontSize: 12,
    marginLeft: 4,
  },
  // User styles
  userItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  userInfo: {
    flex: 1,
    marginLeft: 12,
  },
  userName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  userBio: {
    fontSize: 14,
    marginBottom: 4,
  },
  userStats: {
    flexDirection: 'row',
    gap: 12,
  },
  userStat: {
    fontSize: 12,
  },
  // Post styles
  postItem: {
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 12,
  },
  postContent: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  postImage: {
    width: '100%',
    height: 120,
    borderRadius: 8,
    marginBottom: 8,
  },
  postStats: {
    flexDirection: 'row',
    gap: 16,
  },
  postStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  postStatText: {
    fontSize: 12,
  },
  // Join button
  joinButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 4,
    marginLeft: 8,
  },
  joinButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  // No results
  noResults: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 32,
  },
  noResultsText: {
    fontSize: 14,
    marginTop: 16,
    textAlign: 'center',
  },
  // Discover section styles
  discoverSection: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  hashtagsScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  hashtagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 8,
  },
  hashtagText: {
    fontSize: 14,
    fontWeight: '600',
  },
  hashtagCount: {
    marginLeft: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    minWidth: 24,
    alignItems: 'center',
  },
  hashtagCountText: {
    color: 'white',
    fontSize: 11,
    fontWeight: '700',
  },
  // Trending styles
  trendingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
  },
  trendingRank: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  trendingRankText: {
    color: 'white',
    fontSize: 13,
    fontWeight: '700',
  },
  trendingContent: {
    flex: 1,
  },
  trendingText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 4,
  },
  trendingStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  trendingStatText: {
    fontSize: 12,
    marginLeft: 4,
  },
  trendingImage: {
    width: 56,
    height: 56,
    borderRadius: 8,
    marginLeft: 12,
  },
  // Hashtag header
  hashtagHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  backButton: {
    marginRight: 12,
    padding: 4,
  },
});

export default SearchScreen;

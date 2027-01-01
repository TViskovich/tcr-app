import { type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FollowListRow } from '@/components/profile-v2/follow-list-row';
import { ProfileV2ItemRow } from '@/components/profile-v2/profile-v2-item-row';
import { CELL_HEIGHT, CELL_WIDTH, GRID_GAP, GRID_HORIZONTAL_MARGIN } from '@/components/profile-v2/profile-v2-items-grid';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import type { FollowListUser } from '@/hooks/use-follow-list';
import { FOLDER_HEADER_COVER_TIER, useSignedFolderCovers } from '@/hooks/use-signed-folder-covers';
import { useSignedItemImages } from '@/hooks/use-signed-item-images';
import { useAuth } from '@/lib/auth';
import {
  appendUniqueById,
  type ExploreCursor,
  sanitizeSearchTerm,
  SEARCH_FILTERS,
  SEARCH_MAX_LENGTH,
  type SearchFilter,
  startExploreCursor,
} from '@/lib/discover-query';
import {
  type DiscoverCollection,
  type DiscoverItem,
  type FeaturedCollection,
  fetchExplorePage,
  fetchFeaturedCollection,
  recentCollection,
  recentItem,
  revalidateRecentSearches,
  searchCollections,
  searchCollectors,
  searchItems,
} from '@/lib/discover-search';
import { COMPACT_IMAGE_TIER } from '@/lib/image-tiers';
import { itemImageCacheKey } from '@/lib/private-image-cache-key';
import { navigateToProfile } from '@/lib/profile-navigation';
import {
  type RecentSearch,
  recentSearches,
  recentSearchKey,
  recentSearchQueries,
  recordSearchQuery,
} from '@/lib/recent-searches';
import { AT_TOP_THRESHOLD, type ScrollToTopHandle } from '@/lib/scroll-to-top';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';

// Home → Search. The landing page: the account's recent search queries as
// bubbles (lib/recent-search-queries.ts — tapping one runs that search),
// a featured collection, and an Explore grid of other collectors' public
// items in a stable, server-side shuffled order (lib/discover-query.ts).
//
// Tapping the field enters search mode, inside this page (no popup): a
// Cancel button, the account's recent searches while the field is empty
// (lib/recent-searches.ts), and live results under All | Collectors | Items
// | Collections as the viewer types. Collectors come from the app's one
// collector search (lib/collector-search.ts). Cancel
// returns to the landing page, which stays mounted underneath (scroll
// position and loaded pages kept). All data comes through
// lib/discover-search.ts, i.e. the viewer's own RLS (privacy, moderation,
// hidden accounts, blocks).

const SEARCH_DEBOUNCE_MS = 300;
const EXPLORE_PAGE_SIZE = 30;
// Per-category limits: the "All" overview, and a single category.
const ALL_LIMITS = { collectors: 3, collections: 3, items: 9 } as const;
const FILTER_LIMITS = { collectors: 30, collections: 30, items: 40 } as const;

// Full-width landscape featured card, edge to edge.
const FEATURED_HEIGHT = Math.round(Dimensions.get('window').width / 1.75);

type FeaturedState = { status: 'loading' | 'ready' | 'error'; folder: FeaturedCollection | null };

// The Recent list once its entries have been re-checked for access (never
// shown before that), or the re-check failed.
type RecentsState = { viewer: string; list: RecentSearch[] } | { viewer: string; failed: true };

type SearchResults = {
  collectors: FollowListUser[];
  collections: DiscoverCollection[];
  items: DiscoverItem[];
};

// Results are kept with the search they answer, so a result for an older
// term or filter is never shown under a newer one: until the key matches,
// the list shows its loading state.
type SearchState = { key: string; results: SearchResults | null; error: string | null };

type ResultRow =
  | { kind: 'header'; key: string; title: string; seeAll?: SearchFilter }
  | { kind: 'collector'; key: string; user: FollowListUser }
  | { kind: 'collection'; key: string; folder: DiscoverCollection }
  | { kind: 'item'; key: string; item: DiscoverItem };

type ExploreState = {
  items: DiscoverItem[];
  cursor: ExploreCursor | null;
  error: string | null;
  loaded: boolean;
};

const EMPTY_EXPLORE: ExploreState = { items: [], cursor: null, error: null, loaded: false };

export function DiscoverSearch({
  active,
  currentUserId,
  onScroll,
  scrollEventThrottle,
  ref,
}: {
  // The settled, focused Discover section: Explore's first page waits for it.
  active: boolean;
  currentUserId: string | undefined;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrollEventThrottle?: number;
  ref?: Ref<ScrollToTopHandle>;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const identity = session?.user?.id ?? 'anon';
  const listPadding = { paddingBottom: TAB_BAR_HEIGHT + insets.bottom + 24 };

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');
  // Search mode: entered by focusing the field, left only by Cancel (the
  // keyboard can be dismissed without leaving it).
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInput>(null);
  // Collectors get the trimmed text as typed (their search escapes it);
  // items and collections get it sanitized for their filter strings.
  const rawTerm = query.trim().slice(0, SEARCH_MAX_LENGTH);
  const term = sanitizeSearchTerm(rawTerm);
  const searchKey = `${filter}|${rawTerm}`;
  const searching = focused && rawTerm.length > 0;

  // ── Search ──────────────────────────────────────────────────────────────
  const [search, setSearch] = useState<SearchState>({ key: '', results: null, error: null });
  const [retryNonce, setRetryNonce] = useState(0);
  useEffect(() => {
    if (!focused || !rawTerm || !currentUserId) return;
    const controller = new AbortController();
    const key = `${filter}|${rawTerm}`;
    const timer = setTimeout(async () => {
      const limits = filter === 'all' ? ALL_LIMITS : FILTER_LIMITS;
      const want = (f: Exclude<SearchFilter, 'all'>) => filter === 'all' || filter === f;
      try {
        const [collectors, collections, items] = await Promise.all([
          want('collectors') ? searchCollectors(rawTerm, currentUserId, limits.collectors, controller.signal) : [],
          want('collections') && term ? searchCollections(term, currentUserId, limits.collections, controller.signal) : [],
          want('items') && term ? searchItems(term, currentUserId, limits.items, controller.signal) : [],
        ]);
        if (controller.signal.aborted) return;
        setSearch({ key, results: { collectors, collections, items }, error: null });
      } catch (e) {
        if (controller.signal.aborted) return;
        console.error('[DiscoverSearch] search failed:', e);
        setSearch({ key, results: null, error: e instanceof Error ? e.message : 'Something went wrong.' });
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [focused, rawTerm, term, filter, currentUserId, retryNonce]);

  const current = search.key === searchKey ? search : null;
  const results = current?.results ?? null;

  const resultRows = useMemo((): ResultRow[] => {
    if (!results) return [];
    const rows: ResultRow[] = [];
    const showHeaders = filter === 'all';
    const section = (
      title: string,
      seeAll: SearchFilter,
      entries: ResultRow[],
      max: number,
    ) => {
      if (!entries.length) return;
      if (showHeaders) rows.push({ kind: 'header', key: `h-${seeAll}`, title, seeAll: entries.length >= max ? seeAll : undefined });
      rows.push(...entries);
    };
    section(
      'Collectors',
      'collectors',
      results.collectors.map((user) => ({ kind: 'collector', key: `u-${user.id}`, user })),
      ALL_LIMITS.collectors,
    );
    section(
      'Collections',
      'collections',
      results.collections.map((folder) => ({ kind: 'collection', key: `c-${folder.id}`, folder })),
      ALL_LIMITS.collections,
    );
    section(
      'Items',
      'items',
      results.items.map((item) => ({ kind: 'item', key: `i-${item.id}`, item })),
      ALL_LIMITS.items,
    );
    return rows;
  }, [results, filter]);

  // ── Explore ─────────────────────────────────────────────────────────────
  const [explore, setExplore] = useState<ExploreState>(EMPTY_EXPLORE);
  const [exploreBusy, setExploreBusy] = useState<'more' | 'refresh' | null>(null);
  const exploreRef = useRef(explore);
  useEffect(() => {
    exploreRef.current = explore;
  }, [explore]);
  // Bumped by a refresh (or a new account): any page still in flight for an
  // older order is dropped when it lands.
  const exploreGeneration = useRef(0);
  const exploreInFlight = useRef(false);

  const loadExplore = useCallback(
    async (mode: 'first' | 'more' | 'refresh') => {
      if (!currentUserId) return;
      const prev = exploreRef.current;
      if (mode === 'more' && (exploreInFlight.current || !prev.cursor || prev.cursor.done)) return;
      if (mode === 'first' && (exploreInFlight.current || prev.loaded)) return;
      const generation = mode === 'more' ? exploreGeneration.current : ++exploreGeneration.current;
      exploreInFlight.current = true;
      let cursor = mode === 'more' && prev.cursor ? prev.cursor : startExploreCursor(Crypto.randomUUID());
      let items = mode === 'more' ? prev.items : [];
      try {
        // A short page ends a pass of the shuffle; carry on into the next
        // one so a page is never left nearly empty.
        let added = 0;
        while (!cursor.done && added < EXPLORE_PAGE_SIZE) {
          const page = await fetchExplorePage(cursor, currentUserId, EXPLORE_PAGE_SIZE);
          if (generation !== exploreGeneration.current) return;
          const before = items.length;
          items = appendUniqueById(items, page.items);
          added += items.length - before;
          cursor = page.cursor;
        }
        setExplore({ items, cursor, error: null, loaded: true });
      } catch (e) {
        if (generation !== exploreGeneration.current) return;
        console.error('[DiscoverSearch] explore failed:', e);
        setExplore((s) => ({ ...s, error: e instanceof Error ? e.message : 'Something went wrong.', loaded: true }));
      } finally {
        if (generation === exploreGeneration.current) {
          exploreInFlight.current = false;
          setExploreBusy(null);
        }
      }
    },
    [currentUserId],
  );

  // ── Featured collection ─────────────────────────────────────────────────
  const [featured, setFeatured] = useState<FeaturedState>({ status: 'loading', folder: null });
  const featuredGeneration = useRef(0);
  const featuredRequested = useRef(false);
  const loadFeatured = useCallback(async () => {
    if (!currentUserId) return;
    const generation = ++featuredGeneration.current;
    try {
      const folder = await fetchFeaturedCollection(currentUserId);
      if (generation === featuredGeneration.current) setFeatured({ status: 'ready', folder });
    } catch (e) {
      if (generation !== featuredGeneration.current) return;
      console.error('[DiscoverSearch] featured collection failed:', e);
      // A failed refresh keeps the collection already shown.
      setFeatured((s) => (s.folder ? s : { status: 'error', folder: null }));
    }
  }, [currentUserId]);

  useEffect(() => {
    if (!active || focused) return;
    loadExplore('first');
    if (!featuredRequested.current) {
      featuredRequested.current = true;
      loadFeatured();
    }
  }, [active, focused, loadExplore, loadFeatured]);

  // ── Recent searches ─────────────────────────────────────────────────────
  // Loaded on entering search mode, re-checked through RLS first (one query
  // per kind present), and kept current while search mode is open.
  const [recents, setRecents] = useState<RecentsState | null>(null);
  const [recentsNonce, setRecentsNonce] = useState(0);
  const [openingKey, setOpeningKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!focused || !currentUserId) return;
    const viewer = currentUserId;
    const controller = new AbortController();
    let checked = false;
    const show = () =>
      recentSearches.load(viewer).then((list) => {
        if (!controller.signal.aborted) setRecents({ viewer, list });
      });
    (async () => {
      const stored = await recentSearches.load(viewer);
      try {
        const fresh = await revalidateRecentSearches(stored, viewer, controller.signal);
        if (controller.signal.aborted) return;
        await recentSearches.reconcile(viewer, new Set(stored.map(recentSearchKey)), fresh);
        checked = true;
        await show();
      } catch (e) {
        if (controller.signal.aborted) return;
        console.error('[DiscoverSearch] recent searches check failed:', e);
        setRecents({ viewer, failed: true });
      }
    })();
    const unsubscribe = recentSearches.subscribe(() => {
      if (checked) void show();
    });
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [focused, currentUserId, recentsNonce]);
  const recentState = recents && recents.viewer === currentUserId ? recents : null;
  const recentList = recentState && 'list' in recentState ? recentState.list : null;

  // Typed queries for the landing page's bubbles, most recent first. Kept
  // current (a new search, Clear all, an account change) for this viewer only.
  const [queryHistory, setQueryHistory] = useState<{ viewer: string; list: string[] } | null>(null);
  useEffect(() => {
    if (!currentUserId) return;
    const viewer = currentUserId;
    let live = true;
    const show = () =>
      recentSearchQueries.load(viewer).then((list) => {
        if (live) setQueryHistory({ viewer, list });
      });
    void show();
    const unsubscribe = recentSearchQueries.subscribe(() => void show());
    return () => {
      live = false;
      unsubscribe();
    };
  }, [currentUserId]);
  const recentQueries = queryHistory && queryHistory.viewer === currentUserId ? queryHistory.list : [];

  const onExploreEnd = () => {
    if (exploreInFlight.current || !explore.cursor || explore.cursor.done) return;
    setExploreBusy('more');
    loadExplore('more');
  };
  const onExploreRefresh = () => {
    setExploreBusy('refresh');
    exploreInFlight.current = false;
    loadExplore('refresh');
    loadFeatured();
  };

  // ── Images (batched, compact tier) ──────────────────────────────────────
  // Explore keeps its own set while search mode is open over it.
  const exploreImages = useSignedItemImages(
    explore.items.map((i) => i.primary_image_id),
    COMPACT_IMAGE_TIER,
  );
  const focusedImages = useSignedItemImages(
    focused
      ? [
          ...(searching ? (results?.items ?? []).map((i) => i.primary_image_id) : []),
          ...(!searching && recentList ? recentList.map((e) => (e.kind === 'item' ? e.imageId : null)) : []),
        ]
      : [],
    COMPACT_IMAGE_TIER,
  );
  const { coverSource } = useSignedFolderCovers(
    focused
      ? searching
        ? (results?.collections ?? []).map((c) => c.id)
        : (recentList ?? []).filter((e) => e.kind === 'collection').map((e) => e.id)
      : [],
    COMPACT_IMAGE_TIER,
  );
  // The featured card is full width: the collection header's larger tier.
  const { coverSource: featuredCoverSource } = useSignedFolderCovers(
    featured.folder ? [featured.folder.id] : [],
    FOLDER_HEADER_COVER_TIER,
  );
  const imageSource = (signed: typeof exploreImages, imageId: string | null) => {
    const uri = imageId ? signed.urls.get(imageId) : undefined;
    return uri && imageId
      ? { uri, cacheKey: itemImageCacheKey(identity, imageId, COMPACT_IMAGE_TIER, signed.servedTiers) }
      : null;
  };
  const itemImage = (item: DiscoverItem) => imageSource(exploreImages, item.primary_image_id);
  const resultImage = (item: DiscoverItem) => imageSource(focusedImages, item.primary_image_id);

  // ── Navigation ──────────────────────────────────────────────────────────
  const openItem = (id: string) => router.push({ pathname: '/item/[id]', params: { id } });
  const openCollection = (folder: { id: string; name: string }) =>
    router.push({ pathname: '/collection/[folderId]', params: { folderId: folder.id, title: folder.name } });

  // Opening something from search mode puts it at the top of Recent.
  // Opening a search result also keeps the query that found it.
  const openFromSearch = (entry: RecentSearch) => {
    if (!currentUserId) return;
    if (searching) void recordSearchQuery(currentUserId, rawTerm);
    void recentSearches.record(currentUserId, entry);
    if (entry.kind === 'collector') navigateToProfile(router, currentUserId, entry.id, entry.username);
    else if (entry.kind === 'item') openItem(entry.id);
    else openCollection(entry);
  };

  // A recent entry is re-checked before it opens (the list itself was
  // checked when search mode opened); one no longer visible is dropped.
  const openRecent = async (entry: RecentSearch) => {
    if (!currentUserId || openingKey) return;
    const key = recentSearchKey(entry);
    setOpeningKey(key);
    setNotice(null);
    try {
      const fresh = await revalidateRecentSearches([entry], currentUserId);
      await recentSearches.reconcile(currentUserId, new Set([key]), fresh);
      const current = fresh.get(key);
      if (current) openFromSearch(current);
      else setNotice(entry.kind === 'collector' ? 'That collector is no longer available.' : entry.kind === 'item' ? 'That item is no longer available.' : 'That collection is no longer available.');
    } catch (e) {
      console.error('[DiscoverSearch] recent open failed:', e);
      setNotice('Couldn’t open that. Check your connection and try again.');
    } finally {
      setOpeningKey(null);
    }
  };

  const clearRecents = () => {
    if (!currentUserId) return;
    const viewer = currentUserId;
    Alert.alert('Clear recent searches?', 'This only clears them on this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear all',
        style: 'destructive',
        onPress: () => {
          void recentSearches.clear(viewer);
          void recentSearchQueries.clear(viewer);
        },
      },
    ]);
  };

  const cancelSearch = () => {
    inputRef.current?.blur();
    Keyboard.dismiss();
    focusedOffsetRef.current = 0;
    setQuery('');
    setFilter('all');
    setNotice(null);
    setRecents(null);
    setFocused(false);
  };

  // ── Scroll to top (Discover reselect / logo tap) ────────────────────────
  const exploreListRef = useRef<FlatList<DiscoverItem>>(null);
  const focusedListRef = useRef<FlatList<ResultRow> | FlatList<RecentSearch>>(null);
  const exploreOffsetRef = useRef(0);
  const focusedOffsetRef = useRef(0);
  const handleExploreScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    exploreOffsetRef.current = event.nativeEvent.contentOffset.y;
    onScroll?.(event);
  };
  const handleFocusedScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    focusedOffsetRef.current = event.nativeEvent.contentOffset.y;
    onScroll?.(event);
  };
  const focusedRef = useRef(focused);
  useEffect(() => {
    focusedRef.current = focused;
  }, [focused]);
  useImperativeHandle(
    ref,
    () => ({
      scrollToTop: () => {
        if (focusedRef.current) {
          if (focusedOffsetRef.current <= AT_TOP_THRESHOLD) return false;
          focusedListRef.current?.scrollToOffset({ offset: 0, animated: true });
          return true;
        }
        if (exploreOffsetRef.current <= AT_TOP_THRESHOLD) return false;
        exploreListRef.current?.scrollToOffset({ offset: 0, animated: true });
        return true;
      },
    }),
    [],
  );

  const changeQuery = (value: string) => {
    focusedOffsetRef.current = 0;
    setNotice(null);
    setQuery(value);
  };

  // A recent-query bubble: fills the field and enters search mode, where the
  // same live search as typing runs it (keyboard left down so the results
  // show in full); the query moves to the front of the bubbles.
  const runRecentQuery = (value: string) => {
    changeQuery(value);
    setFocused(true);
    if (currentUserId) void recordSearchQuery(currentUserId, value);
  };

  // ── Render ──────────────────────────────────────────────────────────────
  // The recent-query bubbles: on the landing page, and under Recent in
  // search mode. Nothing at all without search history.
  const queryBubbles =
    recentQueries.length > 0 ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.categoryRow}
        testID="discover-recent-queries">
        {recentQueries.map((text) => (
          <TouchableOpacity
            key={text}
            style={styles.categoryPill}
            onPress={() => runRecentQuery(text)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Search for ${text}`}
            testID="discover-recent-query">
            <Text style={styles.categoryText} numberOfLines={1}>
              {text}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    ) : null;
  const controls = (
    <View style={styles.controls}>
      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <IconSymbol name="magnifyingglass" size={20} color={PV2.textSecondary} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={changeQuery}
            onFocus={() => setFocused(true)}
            // The submitted text itself: the field's state can trail the
            // last keystroke by a render.
            onSubmitEditing={(e) =>
              currentUserId && void recordSearchQuery(currentUserId, e.nativeEvent.text.slice(0, SEARCH_MAX_LENGTH))
            }
            placeholder="Search collectibles"
            placeholderTextColor={PV2.textTertiary}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="never"
            maxLength={SEARCH_MAX_LENGTH}
            accessibilityLabel="Search collectibles, collections and collectors"
            testID="discover-search-input"
          />
          {query.length > 0 && (
            <TouchableOpacity
              onPress={() => changeQuery('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <IconSymbol name="xmark.circle.fill" size={18} color={PV2.textTertiary} />
            </TouchableOpacity>
          )}
        </View>
        {focused ? (
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={cancelSearch}
            hitSlop={8}
            activeOpacity={0.7}
            accessibilityRole="button"
            testID="discover-search-cancel">
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.savedButton}
            onPress={() => router.push('/saved')}
            hitSlop={6}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Saved"
            testID="discover-saved">
            <IconSymbol name="bookmark" size={26} color={PV2.textPrimary} />
          </TouchableOpacity>
        )}
      </View>
      {focused ? (
        searching ? (
        <View style={styles.filterRow} accessibilityRole="tablist">
          {SEARCH_FILTERS.map(({ key, label }) => {
            const selected = key === filter;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => setFilter(key)}
                style={[styles.filterPill, selected && styles.filterPillSelected]}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                testID={`discover-filter-${key}`}>
                <Text style={[styles.filterText, selected && styles.filterTextSelected]} numberOfLines={1}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        ) : null
      ) : (
        queryBubbles
      )}
    </View>
  );

  const featuredFolder = featured.folder;
  const featuredCover = featuredFolder ? featuredCoverSource(featuredFolder) : null;
  const featuredOwner = featuredFolder
    ? (featuredFolder.owner_display_name ?? (featuredFolder.owner_username ? `@${featuredFolder.owner_username}` : null))
    : null;
  const featuredCard = featuredFolder ? (
    <TouchableOpacity
      style={styles.featured}
      activeOpacity={0.9}
      onPress={() => openCollection(featuredFolder)}
      accessibilityRole="button"
      accessibilityLabel={`Featured collection: ${featuredFolder.name}${featuredOwner ? `, by ${featuredOwner}` : ''}`}
      testID="discover-featured">
      {featuredCover && (
        <Image source={featuredCover} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      )}
      <LinearGradient
        colors={['rgba(10,10,15,0)', 'rgba(10,10,15,0.55)', 'rgba(10,10,15,0.92)']}
        locations={[0.3, 0.62, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.featuredText}>
        <Text style={styles.featuredTitle} numberOfLines={2}>
          {featuredFolder.name}
        </Text>
        {featuredOwner && (
          <Text style={styles.featuredOwner} numberOfLines={1}>
            {featuredOwner}
          </Text>
        )}
        <View style={styles.featuredMeta}>
          <IconSymbol name="square.grid.2x2" size={15} color={PV2.textPrimary} />
          <Text style={styles.featuredMetaText}>
            {featuredFolder.total_items} {featuredFolder.total_items === 1 ? 'item' : 'items'}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  ) : (
    <View style={[styles.featured, styles.featuredEmpty]} testID="discover-featured-empty">
      {featured.status !== 'loading' && (
        <>
          <IconSymbol name="square.grid.2x2" size={26} color={PV2.textTertiary} />
          <Text style={styles.featuredEmptyText}>
            {featured.status === 'error' ? 'Couldn’t load a featured collection' : 'Featured collections will appear here'}
          </Text>
        </>
      )}
    </View>
  );

  const centered = (content: React.ReactNode) => <View style={styles.center}>{content}</View>;
  // Search mode's states sit near the top, clear of the keyboard.
  const topState = (content: React.ReactNode) => <View style={styles.topState}>{content}</View>;

  const recentSubtitle = (entry: RecentSearch) => {
    if (entry.kind === 'collector') return `@${entry.username}`;
    const owner = entry.ownerUsername ? `@${entry.ownerUsername}` : null;
    return [entry.kind === 'item' ? 'Item' : 'Collection', owner].filter(Boolean).join(' · ');
  };

  // ── Search mode content ─────────────────────────────────────────────────
  let focusedBody: React.ReactNode = null;
  if (!focused) {
    focusedBody = null;
  } else if (!currentUserId) {
    focusedBody = topState(<ActivityIndicator color={PV2.textSecondary} />);
  } else if (!searching) {
    if (!recentState) {
      focusedBody = topState(<ActivityIndicator color={PV2.textSecondary} />);
    } else if (!recentList) {
      focusedBody = topState(
        <>
          <Text style={styles.emptyTitle}>Couldn’t load recent searches</Text>
          <Text style={styles.emptyBody}>Check your connection and try again.</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => setRecentsNonce((n) => n + 1)}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </>,
      );
    } else {
      focusedBody = (
        <FlatList
          key="recents"
          ref={focusedListRef as Ref<FlatList<RecentSearch>>}
          data={recentList}
          keyExtractor={recentSearchKey}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScroll={handleFocusedScroll}
          scrollEventThrottle={scrollEventThrottle}
          contentContainerStyle={listPadding}
          ListHeaderComponent={
            <>
              {notice ? <Text style={styles.notice}>{notice}</Text> : null}
              {(recentList.length > 0 || recentQueries.length > 0) && (
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Recent</Text>
                  <TouchableOpacity onPress={clearRecents} hitSlop={8} accessibilityRole="button" testID="discover-recent-clear">
                    <Text style={styles.seeAll}>Clear all</Text>
                  </TouchableOpacity>
                </View>
              )}
              {queryBubbles ? <View style={styles.recentQueries}>{queryBubbles}</View> : null}
            </>
          }
          ListEmptyComponent={
            recentQueries.length > 0 ? null : (
              <View style={styles.recentEmpty}>
                <Text style={styles.emptyBody}>No recent searches</Text>
              </View>
            )
          }
          renderItem={({ item: entry }) => {
            const key = recentSearchKey(entry);
            const title = entry.kind === 'collector' ? entry.displayName || entry.username : entry.kind === 'item' ? entry.title : entry.name;
            const image =
              entry.kind === 'collector'
                ? entry.avatarUrl
                  ? { uri: entry.avatarUrl }
                  : null
                : entry.kind === 'item'
                  ? imageSource(focusedImages, entry.imageId)
                  : coverSource(entry);
            return (
              <TouchableOpacity
                style={styles.recentRow}
                onPress={() => openRecent(entry)}
                activeOpacity={0.65}
                disabled={openingKey !== null}
                accessibilityRole="button"
                accessibilityLabel={`${title}, ${recentSubtitle(entry)}`}
                testID={`discover-recent-${key}`}>
                <View style={[styles.recentThumb, entry.kind === 'collector' && styles.recentAvatar]}>
                  {image ? (
                    <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                  ) : entry.kind === 'collector' ? (
                    <Text style={styles.recentInitial}>{title.charAt(0).toUpperCase()}</Text>
                  ) : null}
                </View>
                <View style={styles.collectionText}>
                  <Text style={styles.collectionName} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={styles.collectionOwner} numberOfLines={1}>
                    {recentSubtitle(entry)}
                  </Text>
                </View>
                {openingKey === key ? (
                  <ActivityIndicator size="small" color={PV2.textSecondary} />
                ) : (
                  <TouchableOpacity
                    onPress={() => currentUserId && void recentSearches.remove(currentUserId, key)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${title} from recent searches`}
                    testID={`discover-recent-remove-${key}`}>
                    <IconSymbol name="xmark" size={14} color={PV2.textSecondary} />
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            );
          }}
        />
      );
    }
  } else {
    if (!current) {
      focusedBody = topState(<ActivityIndicator color={PV2.textSecondary} />);
    } else if (current.error) {
      focusedBody = topState(
        <>
          <Text style={styles.emptyTitle}>Couldn’t search right now</Text>
          <Text style={styles.emptyBody}>Check your connection and try again.</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => setRetryNonce((n) => n + 1)}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </>,
      );
    } else if (resultRows.length === 0) {
      focusedBody = topState(
        <>
          <Text style={styles.emptyTitle}>No results for “{term}”</Text>
          <Text style={styles.emptyBody}>Try another name, player, set or collection.</Text>
        </>,
      );
    } else {
      focusedBody = (
        <FlatList
          // Distinct keys: the results list and the 3-column Explore grid
          // occupy the same spot, and FlatList can't change numColumns in
          // place (clearing the field would reuse this one as the grid).
          key="results"
          ref={focusedListRef as Ref<FlatList<ResultRow>>}
          data={resultRows}
          keyExtractor={(row) => row.key}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScroll={handleFocusedScroll}
          scrollEventThrottle={scrollEventThrottle}
          contentContainerStyle={listPadding}
          renderItem={({ item: row }) => {
            switch (row.kind) {
              case 'header':
                return (
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>{row.title}</Text>
                    {row.seeAll && (
                      <TouchableOpacity onPress={() => setFilter(row.seeAll!)} hitSlop={8} accessibilityRole="button">
                        <Text style={styles.seeAll}>See all</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              case 'collector':
                return (
                  <FollowListRow
                    user={row.user}
                    currentUserId={currentUserId}
                    onPress={() =>
                      openFromSearch({
                        kind: 'collector',
                        id: row.user.id,
                        username: row.user.username,
                        displayName: row.user.displayName,
                        avatarUrl: row.user.avatarUrl,
                      })
                    }
                  />
                );
              case 'collection': {
                const cover = coverSource(row.folder);
                return (
                  <TouchableOpacity
                    style={styles.collectionRow}
                    onPress={() => openFromSearch(recentCollection(row.folder))}
                    activeOpacity={0.65}
                    accessibilityRole="button"
                    accessibilityLabel={`${row.folder.name}, collection by ${row.folder.owner_username ?? 'a collector'}`}>
                    <View style={styles.collectionThumb}>
                      {cover && (
                        <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                      )}
                    </View>
                    <View style={styles.collectionText}>
                      <Text style={styles.collectionName} numberOfLines={1}>
                        {row.folder.name}
                      </Text>
                      {row.folder.owner_username && (
                        <Text style={styles.collectionOwner} numberOfLines={1}>
                          @{row.folder.owner_username}
                        </Text>
                      )}
                    </View>
                    <IconSymbol name="chevron.right" size={14} color="rgba(255,255,255,0.28)" />
                  </TouchableOpacity>
                );
              }
              case 'item': {
                const image = resultImage(row.item);
                const context = [
                  row.item.owner_username ? `@${row.item.owner_username}` : null,
                  row.item.home_collection,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <ProfileV2ItemRow
                    item={row.item}
                    imageUri={image?.uri}
                    imageCacheKey={image?.cacheKey}
                    context={context || null}
                    onPress={() => openFromSearch(recentItem(row.item))}
                  />
                );
              }
            }
          }}
        />
      );
    }
  }

  // ── Landing page (featured collection + Explore) ────────────────────────
  let body: React.ReactNode;
  if (!currentUserId || !explore.loaded) {
    body = centered(<ActivityIndicator color={PV2.textSecondary} />);
  } else if (explore.error && explore.items.length === 0) {
    body = centered(
      <>
        <Text style={styles.emptyTitle}>Couldn’t load Explore</Text>
        <Text style={styles.emptyBody}>Check your connection and try again.</Text>
        <TouchableOpacity style={styles.retryButton} onPress={onExploreRefresh}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </>,
    );
  } else {
    body = (
      <FlatList
        key="explore"
        ref={exploreListRef}
        data={explore.items}
        keyExtractor={(item) => item.id}
        numColumns={3}
        columnWrapperStyle={styles.gridRow}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={handleExploreScroll}
        scrollEventThrottle={scrollEventThrottle}
        contentContainerStyle={[styles.grid, listPadding]}
        ListHeaderComponent={featuredCard}
        onEndReached={onExploreEnd}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={exploreBusy === 'refresh'} onRefresh={onExploreRefresh} />}
        ListEmptyComponent={
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>Nothing to explore yet</Text>
            <Text style={styles.emptyBody}>Public items from other collectors will show up here.</Text>
          </View>
        }
        ListFooterComponent={
          exploreBusy === 'more' ? (
            <View style={styles.footer}>
              <ActivityIndicator size="small" color={PV2.textSecondary} />
            </View>
          ) : explore.error ? (
            <TouchableOpacity style={styles.footer} onPress={onExploreEnd} accessibilityRole="button">
              <Text style={styles.seeAll}>Couldn’t load more — tap to retry</Text>
            </TouchableOpacity>
          ) : null
        }
        renderItem={({ item }) => {
          const image = itemImage(item);
          const name = item.player?.trim() || item.title?.trim() || 'Untitled';
          return (
            <TouchableOpacity
              style={styles.cell}
              activeOpacity={0.85}
              onPress={() => openItem(item.id)}
              accessibilityRole="button"
              accessibilityLabel={item.owner_username ? `${name}, from @${item.owner_username}` : name}>
              {image ? (
                <Image
                  source={image}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={150}
                  cachePolicy="memory-disk"
                />
              ) : !item.primary_image_id ? (
                <View style={styles.cellNoImage}>
                  <Text style={styles.cellNoImageText} numberOfLines={3}>
                    {name}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        }}
      />
    );
  }

  return (
    <View style={styles.container}>
      {controls}
      <View style={styles.body}>
        {/* The landing page stays mounted under search mode, so Cancel
            returns to it exactly as it was. */}
        <View
          style={styles.body}
          accessibilityElementsHidden={focused}
          importantForAccessibility={focused ? 'no-hide-descendants' : 'auto'}>
          {body}
        </View>
        {focused && <View style={styles.focusedLayer}>{focusedBody}</View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PV2.bg },
  controls: { paddingTop: 12, paddingBottom: 12, gap: 12 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12, paddingRight: 8 },
  searchField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 46,
    paddingHorizontal: 16,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  searchInput: { flex: 1, color: PV2.textPrimary, fontSize: 17, paddingVertical: 0 },
  savedButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { height: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: PV2.textPrimary, fontSize: 16, fontWeight: '600' },
  focusedLayer: { ...StyleSheet.absoluteFill, backgroundColor: PV2.bg },
  notice: { color: PV2.textSecondary, fontSize: 13, paddingHorizontal: 16, paddingTop: 10 },
  recentEmpty: { paddingVertical: 32, alignItems: 'center' },
  recentQueries: { paddingTop: 4, paddingBottom: 8 },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  recentThumb: {
    width: 48,
    height: 48,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: PV2.emptyCardBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentAvatar: { borderRadius: 24 },
  recentInitial: { color: PV2.textPrimary, fontSize: 18, fontWeight: '700' },
  categoryRow: { gap: 10, paddingHorizontal: 12 },
  categoryPill: {
    height: 40,
    maxWidth: 240,
    paddingHorizontal: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: PV2.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryText: { color: PV2.textPrimary, fontSize: 16, fontWeight: '600' },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12 },
  filterPill: {
    flexShrink: 1,
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PV2.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillSelected: { backgroundColor: PV2.textPrimary, borderColor: PV2.textPrimary },
  filterText: { color: PV2.textSecondary, fontSize: 13, fontWeight: '600' },
  filterTextSelected: { color: PV2.bg },
  body: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 48 },
  topState: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 40 },
  emptyTitle: { color: PV2.textPrimary, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyBody: { color: PV2.textSecondary, fontSize: 14, textAlign: 'center', marginTop: 6 },
  retryButton: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: PV2.actionPrimaryFill,
  },
  retryText: { color: PV2.textPrimary, fontSize: 14, fontWeight: '700' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  sectionTitle: { color: PV2.textSecondary, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  seeAll: { color: PV2.link, fontSize: 13, fontWeight: '600' },
  collectionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  collectionThumb: { width: 54, height: 54, borderRadius: 6, overflow: 'hidden', backgroundColor: PV2.emptyCardBg },
  collectionText: { flex: 1 },
  collectionName: { color: PV2.textPrimary, fontSize: 15, fontWeight: '600' },
  collectionOwner: { color: PV2.textSecondary, fontSize: 13, marginTop: 2 },
  grid: { paddingHorizontal: GRID_HORIZONTAL_MARGIN },
  featured: {
    height: FEATURED_HEIGHT,
    marginHorizontal: -GRID_HORIZONTAL_MARGIN,
    marginBottom: GRID_GAP,
    overflow: 'hidden',
    backgroundColor: PV2.emptyCardBg,
    justifyContent: 'flex-end',
  },
  featuredText: { paddingHorizontal: 16, paddingBottom: 14, gap: 3 },
  featuredTitle: { color: PV2.textPrimary, fontSize: 21, fontWeight: '700' },
  featuredOwner: { color: PV2.textPrimary, fontSize: 16, fontWeight: '600' },
  featuredMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  featuredMetaText: { color: PV2.textPrimary, fontSize: 15, fontWeight: '600' },
  featuredEmpty: { alignItems: 'center', justifyContent: 'center', gap: 10 },
  featuredEmptyText: { color: PV2.textSecondary, fontSize: 14 },
  gridRow: { gap: GRID_GAP, marginBottom: GRID_GAP },
  cell: { width: CELL_WIDTH, height: CELL_HEIGHT, overflow: 'hidden', backgroundColor: PV2.emptyCardBg },
  cellNoImage: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8 },
  cellNoImageText: { color: PV2.textSecondary, fontSize: 12, textAlign: 'center' },
  footer: { paddingVertical: 18, alignItems: 'center' },
});

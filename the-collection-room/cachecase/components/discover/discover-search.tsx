import { type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FollowListRow } from '@/components/profile-v2/follow-list-row';
import { ProfileV2ItemRow } from '@/components/profile-v2/profile-v2-item-row';
import { CELL_HEIGHT, CELL_WIDTH, GRID_GAP, GRID_HORIZONTAL_MARGIN } from '@/components/profile-v2/profile-v2-items-grid';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import type { FollowListUser } from '@/hooks/use-follow-list';
import { useSignedFolderCovers } from '@/hooks/use-signed-folder-covers';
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
  fetchExplorePage,
  searchCollections,
  searchCollectors,
  searchItems,
} from '@/lib/discover-search';
import { COMPACT_IMAGE_TIER } from '@/lib/image-tiers';
import { itemImageCacheKey } from '@/lib/private-image-cache-key';
import { navigateToProfile } from '@/lib/profile-navigation';
import { AT_TOP_THRESHOLD, type ScrollToTopHandle } from '@/lib/scroll-to-top';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';

// Discover → Search: a search field with All | Items | Collectors |
// Collections filters, and, while the field is empty, an Explore grid of
// other collectors' public items in a stable, server-side shuffled order
// (lib/discover-query.ts). All data comes through lib/discover-search.ts,
// i.e. the viewer's own RLS (privacy, moderation, hidden accounts, blocks).

const SEARCH_DEBOUNCE_MS = 300;
const EXPLORE_PAGE_SIZE = 30;
// Per-category limits: the "All" overview, and a single category.
const ALL_LIMITS = { collectors: 3, collections: 3, items: 9 } as const;
const FILTER_LIMITS = { collectors: 30, collections: 30, items: 40 } as const;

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
  const term = sanitizeSearchTerm(query);
  const searchKey = `${filter}|${term}`;
  const searching = term.length > 0;

  // ── Search ──────────────────────────────────────────────────────────────
  const [search, setSearch] = useState<SearchState>({ key: '', results: null, error: null });
  const [retryNonce, setRetryNonce] = useState(0);
  useEffect(() => {
    if (!term || !currentUserId) return;
    const controller = new AbortController();
    const key = `${filter}|${term}`;
    const timer = setTimeout(async () => {
      const limits = filter === 'all' ? ALL_LIMITS : FILTER_LIMITS;
      const want = (f: Exclude<SearchFilter, 'all'>) => filter === 'all' || filter === f;
      try {
        const [collectors, collections, items] = await Promise.all([
          want('collectors') ? searchCollectors(term, currentUserId, limits.collectors, controller.signal) : [],
          want('collections') ? searchCollections(term, currentUserId, limits.collections, controller.signal) : [],
          want('items') ? searchItems(term, currentUserId, limits.items, controller.signal) : [],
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
  }, [term, filter, currentUserId, retryNonce]);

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

  useEffect(() => {
    if (active && !searching) loadExplore('first');
  }, [active, searching, loadExplore]);

  const onExploreEnd = () => {
    if (exploreInFlight.current || !explore.cursor || explore.cursor.done) return;
    setExploreBusy('more');
    loadExplore('more');
  };
  const onExploreRefresh = () => {
    setExploreBusy('refresh');
    exploreInFlight.current = false;
    loadExplore('refresh');
  };

  // ── Images (batched, compact tier) ──────────────────────────────────────
  const shownItems = searching ? (results?.items ?? []) : explore.items;
  const { urls: itemUrls, servedTiers } = useSignedItemImages(
    shownItems.map((i) => i.primary_image_id),
    COMPACT_IMAGE_TIER,
  );
  const { coverSource } = useSignedFolderCovers(
    searching ? (results?.collections ?? []).map((c) => c.id) : [],
    COMPACT_IMAGE_TIER,
  );
  const itemImage = (item: DiscoverItem) => {
    const imageId = item.primary_image_id;
    const uri = imageId ? itemUrls.get(imageId) : undefined;
    return uri && imageId ? { uri, cacheKey: itemImageCacheKey(identity, imageId, COMPACT_IMAGE_TIER, servedTiers) } : null;
  };

  // ── Navigation ──────────────────────────────────────────────────────────
  const openItem = (id: string) => router.push({ pathname: '/item/[id]', params: { id } });
  const openCollection = (folder: DiscoverCollection) =>
    router.push({ pathname: '/collection/[folderId]', params: { folderId: folder.id, title: folder.name } });

  // ── Scroll to top (Discover reselect / logo tap) ────────────────────────
  const exploreListRef = useRef<FlatList<DiscoverItem>>(null);
  const resultsListRef = useRef<FlatList<ResultRow>>(null);
  const offsetRef = useRef(0);
  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offsetRef.current = event.nativeEvent.contentOffset.y;
    onScroll?.(event);
  };
  const searchingRef = useRef(searching);
  useEffect(() => {
    searchingRef.current = searching;
  }, [searching]);
  useImperativeHandle(
    ref,
    () => ({
      scrollToTop: () => {
        if (offsetRef.current <= AT_TOP_THRESHOLD) return false;
        if (searchingRef.current) resultsListRef.current?.scrollToOffset({ offset: 0, animated: true });
        else exploreListRef.current?.scrollToOffset({ offset: 0, animated: true });
        return true;
      },
    }),
    [],
  );

  const changeQuery = (value: string) => {
    offsetRef.current = 0;
    setQuery(value);
  };

  // ── Render ──────────────────────────────────────────────────────────────
  const controls = (
    <View style={styles.controls}>
      <View style={styles.searchField}>
        <IconSymbol name="magnifyingglass" size={18} color={PV2.textSecondary} />
        <TextInput
          value={query}
          onChangeText={changeQuery}
          placeholder="Search items, collections, collectors..."
          placeholderTextColor={PV2.textTertiary}
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="never"
          maxLength={SEARCH_MAX_LENGTH}
          accessibilityLabel="Search items, collections and collectors"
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
    </View>
  );

  const centered = (content: React.ReactNode) => <View style={styles.center}>{content}</View>;

  let body: React.ReactNode;
  if (!currentUserId) {
    body = centered(<ActivityIndicator color={PV2.textSecondary} />);
  } else if (searching) {
    if (!current) {
      body = centered(<ActivityIndicator color={PV2.textSecondary} />);
    } else if (current.error) {
      body = centered(
        <>
          <Text style={styles.emptyTitle}>Couldn’t search right now</Text>
          <Text style={styles.emptyBody}>Check your connection and try again.</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => setRetryNonce((n) => n + 1)}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </>,
      );
    } else if (resultRows.length === 0) {
      body = centered(
        <>
          <Text style={styles.emptyTitle}>No results for “{term}”</Text>
          <Text style={styles.emptyBody}>Try another name, player, set or collection.</Text>
        </>,
      );
    } else {
      body = (
        <FlatList
          // Distinct keys: the results list and the 3-column Explore grid
          // occupy the same spot, and FlatList can't change numColumns in
          // place (clearing the field would reuse this one as the grid).
          key="results"
          ref={resultsListRef}
          data={resultRows}
          keyExtractor={(row) => row.key}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScroll={handleScroll}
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
                    onPress={() => navigateToProfile(router, currentUserId, row.user.id, row.user.username)}
                  />
                );
              case 'collection': {
                const cover = coverSource(row.folder);
                return (
                  <TouchableOpacity
                    style={styles.collectionRow}
                    onPress={() => openCollection(row.folder)}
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
                const image = itemImage(row.item);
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
                    onPress={() => openItem(row.item.id)}
                  />
                );
              }
            }
          }}
        />
      );
    }
  } else if (!explore.loaded) {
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
        onScroll={handleScroll}
        scrollEventThrottle={scrollEventThrottle}
        contentContainerStyle={[styles.grid, listPadding]}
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
      <View style={styles.body}>{body}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PV2.bg },
  controls: { paddingTop: 10, paddingBottom: 8, gap: 10 },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  searchInput: { flex: 1, color: PV2.textPrimary, fontSize: 15, paddingVertical: 0 },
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
  gridRow: { gap: GRID_GAP, marginBottom: GRID_GAP },
  cell: { width: CELL_WIDTH, height: CELL_HEIGHT, overflow: 'hidden', backgroundColor: PV2.emptyCardBg },
  cellNoImage: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8 },
  cellNoImageText: { color: PV2.textSecondary, fontSize: 12, textAlign: 'center' },
  footer: { paddingVertical: 18, alignItems: 'center' },
});

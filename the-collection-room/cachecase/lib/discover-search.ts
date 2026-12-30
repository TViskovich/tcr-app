import type { FollowListUser } from '@/hooks/use-follow-list';
import {
  COLLECTOR_PROFILE_COLUMNS,
  type CollectorProfileRow,
  fetchBlockedIds,
  searchCollectorProfiles,
  toRecentProfile,
} from '@/lib/collector-search';
import {
  advanceExploreCursor,
  type ExploreCursor,
  exploreBounds,
  ilikeAnyFilter,
  yearFromTerm,
} from '@/lib/discover-query';
import { attachPrimaryImageIds } from '@/lib/item-images';
import { type RecentSearch, recentSearchKey } from '@/lib/recent-searches';
import { supabase } from '@/lib/supabase';

// Discover's Search & Explore queries. Every one is a plain read through the
// signed-in collector's own RLS, the same policies as every other screen:
// private collections and items, moderated content, hidden accounts and
// blocks (both directions) never come back, so nothing here re-implements
// access rules. On top of that, results are limited to OTHER collectors'
// public, active items and public collections.
//
// Items are read from collection_items itself (one row per item), never via
// collection_item_memberships, so an item linked into several collections
// appears once. Its home collection is embedded through the explicit
// collection_items_folder_id_fkey relationship: a bare `folders` embed is
// ambiguous since folders.cover_item_id also references collection_items
// (PGRST201 — what broke the old Search screen's card search).
//
// `term` must already be sanitized (lib/discover-query.ts).

export type DiscoverItem = {
  id: string;
  title: string | null;
  player: string | null;
  team: string | null;
  year: number | null;
  brand: string | null;
  grade: string | null;
  primary_image_id: string | null;
  owner_username: string | null;
  home_collection: string | null;
};

export type DiscoverCollection = {
  id: string;
  name: string;
  cover_source: string;
  cover_storage_path: string | null;
  cover_item_id: string | null;
  owner_username: string | null;
};

const ITEM_SEARCH_COLUMNS = ['title', 'player', 'team', 'brand', 'grade', 'grading_company'] as const;

const ITEM_SELECT =
  'id, title, player, team, year, brand, grade, ' +
  'owner:profiles!collection_items_user_id_fkey(username), ' +
  'home:folders!collection_items_folder_id_fkey(name)';

type ItemRow = {
  id: string;
  title: string | null;
  player: string | null;
  team: string | null;
  year: number | null;
  brand: string | null;
  grade: string | null;
  owner: { username: string | null } | null;
  home: { name: string | null } | null;
};

async function toDiscoverItems(rows: ItemRow[]): Promise<DiscoverItem[]> {
  // One batched lookup for the whole page's primary images.
  const withImages = await attachPrimaryImageIds(rows);
  return withImages.map((row) => ({
    id: row.id,
    title: row.title,
    player: row.player,
    team: row.team,
    year: row.year,
    brand: row.brand,
    grade: row.grade,
    primary_image_id: row.primary_image_id,
    owner_username: row.owner?.username ?? null,
    home_collection: row.home?.name ?? null,
  }));
}

function publicItemsQuery(viewerId: string) {
  return supabase
    .from('collection_items')
    .select(ITEM_SELECT)
    .eq('is_public', true)
    .eq('collection_status', 'active')
    .neq('user_id', viewerId);
}

export async function searchItems(term: string, viewerId: string, limit: number, signal?: AbortSignal) {
  const year = yearFromTerm(term);
  const filter = ilikeAnyFilter(ITEM_SEARCH_COLUMNS, term) + (year ? `,year.eq.${year}` : '');
  let query = publicItemsQuery(viewerId)
    .or(filter)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return toDiscoverItems((data ?? []) as unknown as ItemRow[]);
}

const COLLECTION_SELECT =
  'id, name, cover_source, cover_storage_path, cover_item_id, owner:profiles!folders_user_id_fkey(username)';

function toDiscoverCollections(data: unknown): DiscoverCollection[] {
  return ((data ?? []) as (Omit<DiscoverCollection, 'owner_username'> & { owner: { username: string | null } | null })[]).map(
    ({ owner, ...folder }) => ({ ...folder, owner_username: owner?.username ?? null }),
  );
}

export async function searchCollections(term: string, viewerId: string, limit: number, signal?: AbortSignal) {
  let query = supabase
    .from('folders')
    .select(COLLECTION_SELECT)
    .eq('is_public', true)
    .neq('user_id', viewerId)
    .ilike('name', `%${term}%`)
    .order('name')
    .order('id')
    .limit(limit);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return toDiscoverCollections(data);
}

// Collectors through the app's one collector search (lib/collector-search.ts,
// shared with Find User), plus whether the viewer already follows each (one
// batched query, so a row's Follow button is right on its first render).
// `term` here is the raw trimmed text: that search escapes it itself, so
// usernames with "_" match.
export async function searchCollectors(term: string, viewerId: string, limit: number, signal?: AbortSignal) {
  const profiles = await searchCollectorProfiles(term, viewerId, limit, signal);
  if (!profiles.length) return [];
  let follows = supabase
    .from('follows')
    .select('following_id')
    .eq('follower_id', viewerId)
    .in(
      'following_id',
      profiles.map((p) => p.id),
    );
  if (signal) follows = follows.abortSignal(signal);
  const { data, error } = await follows;
  if (error) throw new Error(error.message);
  const following = new Set((data ?? []).map((f: { following_id: string }) => f.following_id));
  return profiles.map((p): FollowListUser => ({ ...p, isFollowedByViewer: following.has(p.id) }));
}

// Search's recent entries, re-checked through the viewer's own RLS with the
// same rules as the searches above (other collectors' public, active items;
// public collections; collectors not blocked either way). Returns the
// entries still visible, refreshed with current names and images, keyed by
// recentSearchKey; anything missing is no longer accessible. At most one
// query per kind present (plus the viewer's block list for collectors).
export async function revalidateRecentSearches(
  entries: RecentSearch[],
  viewerId: string,
  signal?: AbortSignal,
): Promise<Map<string, RecentSearch>> {
  const idsOf = (kind: RecentSearch['kind']) => entries.filter((e) => e.kind === kind).map((e) => e.id);
  const collectorIds = idsOf('collector');
  const itemIds = idsOf('item');
  const collectionIds = idsOf('collection');
  const withSignal = <Q extends { abortSignal: (s: AbortSignal) => Q }>(q: Q) => (signal ? q.abortSignal(signal) : q);

  const [collectors, items, collections] = await Promise.all([
    collectorIds.length
      ? Promise.all([
          withSignal(supabase.from('profiles').select(COLLECTOR_PROFILE_COLUMNS).in('id', collectorIds)),
          fetchBlockedIds(signal),
        ]).then(([{ data, error }, blocked]) => {
          if (error) throw new Error(error.message);
          return ((data ?? []) as CollectorProfileRow[])
            .filter((row) => row.id !== viewerId && !blocked.has(row.id))
            .map((row): RecentSearch => ({ kind: 'collector', ...toRecentProfile(row) }));
        })
      : [],
    itemIds.length
      ? withSignal(publicItemsQuery(viewerId).in('id', itemIds)).then(async ({ data, error }) => {
          if (error) throw new Error(error.message);
          return (await toDiscoverItems((data ?? []) as unknown as ItemRow[])).map((item) => recentItem(item));
        })
      : [],
    collectionIds.length
      ? withSignal(
          supabase
            .from('folders')
            .select(COLLECTION_SELECT)
            .eq('is_public', true)
            .neq('user_id', viewerId)
            .in('id', collectionIds),
        ).then(({ data, error }) => {
          if (error) throw new Error(error.message);
          return toDiscoverCollections(data).map((folder) => recentCollection(folder));
        })
      : [],
  ]);
  return new Map([...collectors, ...items, ...collections].map((entry) => [recentSearchKey(entry), entry]));
}

// The Recent entry for a result the viewer opened.
export function recentItem(item: DiscoverItem): RecentSearch {
  return {
    kind: 'item',
    id: item.id,
    title: item.player?.trim() || item.title?.trim() || 'Untitled',
    ownerUsername: item.owner_username,
    imageId: item.primary_image_id,
  };
}

export function recentCollection(folder: DiscoverCollection): RecentSearch {
  return {
    kind: 'collection',
    id: folder.id,
    name: folder.name,
    ownerUsername: folder.owner_username,
    cover_source: folder.cover_source,
    cover_storage_path: folder.cover_storage_path,
    cover_item_id: folder.cover_item_id,
  };
}

export type FeaturedCollection = DiscoverCollection & {
  owner_display_name: string | null;
  total_items: number;
};

// How many of the newest candidates are checked for being non-empty.
const FEATURED_CANDIDATES = 8;

// The Search landing page's featured collection: another collector's newest
// public top-level collection that has at least one item the viewer can see.
// Counts come from folder_tally, the same RLS-scoped aggregate the
// collection header uses, checked one candidate at a time (usually one
// call). null when no collection qualifies.
export async function fetchFeaturedCollection(viewerId: string, signal?: AbortSignal): Promise<FeaturedCollection | null> {
  let query = supabase
    .from('folders')
    .select(
      'id, name, cover_source, cover_storage_path, cover_item_id, owner:profiles!folders_user_id_fkey(username, display_name)',
    )
    .eq('is_public', true)
    .neq('user_id', viewerId)
    .is('parent_folder_id', null)
    .order('created_at', { ascending: false })
    .order('id')
    .limit(FEATURED_CANDIDATES);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  type Row = Omit<DiscoverCollection, 'owner_username'> & {
    owner: { username: string | null; display_name: string | null } | null;
  };
  for (const { owner, ...folder } of (data ?? []) as unknown as Row[]) {
    let tally = supabase.rpc('folder_tally', { p_folder_id: folder.id });
    if (signal) tally = tally.abortSignal(signal);
    const { data: rows, error: tallyError } = await tally;
    if (tallyError) throw new Error(tallyError.message);
    const total = Number((rows as { total_items: number | string }[] | null)?.[0]?.total_items);
    if (Number.isFinite(total) && total > 0) {
      return {
        ...folder,
        owner_username: owner?.username ?? null,
        owner_display_name: owner?.display_name?.trim() || null,
        total_items: total,
      };
    }
  }
  return null;
}

// One page of the Explore grid: other collectors' public items in the
// cursor's seeded order (lib/discover-query.ts).
export async function fetchExplorePage(cursor: ExploreCursor, viewerId: string, pageSize: number, signal?: AbortSignal) {
  const { gt, lte } = exploreBounds(cursor);
  let query = publicItemsQuery(viewerId).order('id', { ascending: true }).limit(pageSize);
  if (gt) query = query.gt('id', gt);
  if (lte) query = query.lte('id', lte);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as ItemRow[];
  return {
    items: await toDiscoverItems(rows),
    cursor: advanceExploreCursor(
      cursor,
      rows.map((r) => r.id),
      pageSize,
    ),
  };
}

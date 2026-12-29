import type { FollowListUser } from '@/hooks/use-follow-list';
import {
  advanceExploreCursor,
  type ExploreCursor,
  exploreBounds,
  ilikeAnyFilter,
  yearFromTerm,
} from '@/lib/discover-query';
import { attachPrimaryImageIds } from '@/lib/item-images';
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

export async function searchCollections(term: string, viewerId: string, limit: number, signal?: AbortSignal) {
  let query = supabase
    .from('folders')
    .select('id, name, cover_source, cover_storage_path, cover_item_id, owner:profiles!folders_user_id_fkey(username)')
    .eq('is_public', true)
    .neq('user_id', viewerId)
    .ilike('name', `%${term}%`)
    .order('name')
    .order('id')
    .limit(limit);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as (Omit<DiscoverCollection, 'owner_username'> & { owner: { username: string | null } | null })[]).map(
    ({ owner, ...folder }) => ({ ...folder, owner_username: owner?.username ?? null }),
  );
}

// Collectors by username or display name, with whether the viewer already
// follows each (one batched query, so a row's Follow button is right on its
// first render). Profiles the viewer blocked are left out here; RLS already
// hides anyone who blocked the viewer, and hidden accounts.
export async function searchCollectors(term: string, viewerId: string, limit: number, signal?: AbortSignal) {
  let query = supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url')
    .or(ilikeAnyFilter(['username', 'display_name'], term))
    .neq('id', viewerId)
    .order('username')
    .limit(limit + 10);
  if (signal) query = query.abortSignal(signal);
  const [{ data, error }, blocked] = await Promise.all([query, supabase.from('user_blocks').select('blocked_id')]);
  if (error) throw new Error(error.message);
  if (blocked.error) throw new Error(blocked.error.message);
  const blockedIds = new Set((blocked.data ?? []).map((b: { blocked_id: string }) => b.blocked_id));
  const profiles = ((data ?? []) as { id: string; username: string; display_name: string | null; avatar_url: string | null }[])
    .filter((p) => !blockedIds.has(p.id))
    .slice(0, limit);
  if (!profiles.length) return [];
  const { data: follows, error: followsError } = await supabase
    .from('follows')
    .select('following_id')
    .eq('follower_id', viewerId)
    .in(
      'following_id',
      profiles.map((p) => p.id),
    );
  if (followsError) throw new Error(followsError.message);
  const following = new Set((follows ?? []).map((f: { following_id: string }) => f.following_id));
  return profiles.map(
    (p): FollowListUser => ({
      id: p.id,
      username: p.username,
      displayName: p.display_name,
      avatarUrl: p.avatar_url,
      isFollowedByViewer: following.has(p.id),
    }),
  );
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

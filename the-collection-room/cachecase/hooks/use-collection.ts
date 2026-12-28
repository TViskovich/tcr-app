import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchActiveItemCounts, PLACED_ITEM_SELECT, type PlacementRow, placedItem } from '@/lib/collection-memberships';
import { attachPrimaryImageIds } from '@/lib/item-images';
import { supabase } from '@/lib/supabase';
import type { CollectionItem, Folder } from '@/types';

// For folders with cover_source = 'first_card', fetches the oldest item's image_url
// and splices it into cover_image_url so FolderCard renders the right image.
export async function resolveCovers(folders: Folder[]): Promise<Folder[]> {
  const firstCardIds = folders.filter(f => f.cover_source === 'first_card').map(f => f.id);
  if (!firstCardIds.length) return folders;

  // Every active item placed in the collection (linked items included),
  // newest item first.
  const { data: placements } = await supabase
    .from('collection_item_memberships')
    .select('folder_id, item:collection_items!inner(image_url, created_at, collection_status)')
    .eq('item.collection_status', 'active')
    .in('folder_id', firstCardIds);

  type CoverRow = { folder_id: string; item: { image_url: string | null; created_at: string } };
  const newestFirst = ((placements ?? []) as unknown as CoverRow[]).sort((a, b) =>
    b.item.created_at.localeCompare(a.item.created_at),
  );
  const firstByFolder = new Map<string, string | null>();
  for (const row of newestFirst) {
    if (!firstByFolder.has(row.folder_id)) {
      firstByFolder.set(row.folder_id, row.item.image_url);
    }
  }

  return folders.map(f =>
    f.cover_source === 'first_card'
      ? { ...f, cover_image_url: firstByFolder.get(f.id) ?? null }
      : f,
  );
}

// Preview rows only ever show the latest few items per folder — capping
// each folder's own query (rather than one unlimited query across all
// folder ids) means a folder with hundreds of items never pulls more than
// this many rows just to populate its horizontal preview row.
// Exported so the Profile Collection preview's own overflow ("+N more")
// tile can size itself off this exact same limit, rather than a second,
// independently hardcoded 10 that could drift out of sync with this one.
export const PREVIEW_ITEM_LIMIT = 10;
// useAllItems' page size — the API's own row cap (supabase/config.toml
// max_rows), so each request returns a full page until the last.
const ALL_ITEMS_PAGE_SIZE = 1000;

async function fetchPreviewItems(folderIds: string[]): Promise<Record<string, CollectionItem[]>> {
  if (!folderIds.length) return {};
  const results = await Promise.all(
    folderIds.map(id =>
      supabase
        .from('collection_item_memberships')
        .select(PLACED_ITEM_SELECT)
        .eq('folder_id', id)
        .eq('item.collection_status', 'active')
        // Manual folder ordering (supabase/migrations/
        // 20260912120000_add_collection_item_manual_ordering.sql) — this
        // order clause is what determines WHICH items are even fetched,
        // since .limit below caps the query itself, not just the client's
        // later re-sort. Ordering by created_at here would keep returning
        // the most-recently-created rows regardless of any reorder,
        // silently excluding an older item the owner just dragged to the
        // front from this candidate set entirely.
        .order('sort_order', { ascending: true })
        .limit(PREVIEW_ITEM_LIMIT),
    ),
  );
  // One flat batched primary_image_id lookup across every folder's preview
  // items combined — not one per folder — then re-split back by folder.
  // Each collection's own placement position becomes the item's sort_order
  // here (lib/collection-memberships.ts placedItem).
  const placedByFolder = results.map((r) =>
    ((r.data ?? []) as unknown as PlacementRow<CollectionItem>[]).map(placedItem),
  );
  const allItems = placedByFolder.flat();
  const withPrimaryIds = await attachPrimaryImageIds(allItems);
  const byItemId = new Map(withPrimaryIds.map((i) => [i.id, i]));

  const byFolder: Record<string, CollectionItem[]> = {};
  folderIds.forEach((id, i) => {
    byFolder[id] = placedByFolder[i].map((item) => {
      const enriched = byItemId.get(item.id);
      return enriched ? { ...enriched, sort_order: item.sort_order } : item;
    });
  });
  return byFolder;
}

// One entry in a mixed folder/item grid or preview row — a child folder is
// a first-class entry alongside collection_items, never faked as one.
// Shared (exported) so app/collection/[folderId].tsx's full grid and every
// preview row below build/sort this exact same shape with the exact same
// comparator, rather than two independently-written "mostly the same"
// implementations that could drift apart.
export type CollectionGridEntry =
  | { kind: 'item'; item: CollectionItem }
  | { kind: 'folder'; folder: Folder };

// The ordering rule for a mixed grid/preview. Two items now compare by
// their persisted manual position (collection_items.sort_order, ascending
// — see supabase/migrations/20260912120000_add_collection_item_manual_
// ordering.sql), the one source of truth for "this folder's items in
// order," so a reorder is reflected here immediately. Everything else is
// unchanged from before manual ordering existed: two folders (child
// "category" folders, not reorderable — out of this feature's scope) still
// compare by created_at DESC, and an item-vs-folder comparison still falls
// back to created_at too. sort_order (small 0-based integers) and
// created_at (epoch milliseconds) have no shared scale to interleave a
// folder against an item by position alone, so a mixed folder+item preview
// row keeps its existing recency-based interleave between the two KINDS —
// only items' order RELATIVE TO EACH OTHER changes.
export function compareGridEntriesByRecency(a: CollectionGridEntry, b: CollectionGridEntry): number {
  if (a.kind === 'item' && b.kind === 'item') {
    return a.item.sort_order - b.item.sort_order;
  }
  // Two child collections: the owner's saved sibling order
  // (folders.sort_order), newest first among never-rearranged ties.
  if (a.kind === 'folder' && b.kind === 'folder') {
    const byOrder = (a.folder.sort_order ?? 0) - (b.folder.sort_order ?? 0);
    if (byOrder !== 0) return byOrder;
  }
  const aTime = new Date(a.kind === 'folder' ? a.folder.created_at : a.item.created_at).getTime();
  const bTime = new Date(b.kind === 'folder' ? b.folder.created_at : b.item.created_at).getTime();
  return bTime - aTime;
}

// Child folders shown INSIDE a parent collection render their tile from
// their own first card, not their banner (see Folder.first_item_image_id).
// That first card is embedded into the SAME child-folder query (PostgREST
// resource embedding: one LIMIT 1 lateral lookup per returned folder,
// server-side) — never a follow-up request per folder. The embedded item
// uses exactly useItems' rule (active only, sort_order ascending), and RLS
// applies to the embedded collection_items/collection_item_images rows just
// as it does to useItems' own query, so a viewer only ever gets the first
// card they could see by opening that folder. The !fkey hint is required:
// folders.cover_item_id is a second relationship between the two tables.
// Reads the folder's first PLACEMENT (linked items included), so a child
// collection whose first item is linked from elsewhere previews it too.
const CHILD_FOLDER_SELECT =
  '*, collection_item_memberships(sort_order, item:collection_items!inner(id, collection_status, collection_item_images(id)))';

type ChildFolderRow = Folder & {
  collection_item_memberships?:
    | { item: { id: string; collection_item_images?: { id: string }[] | null } | null }[]
    | null;
};

// Strips the embed back off so callers get a plain Folder, plus the derived
// first_item_image_id (null when the folder has no visible active item, or
// its first item has no primary image — the tile then uses the cover).
function toFolderWithFirstItem({ collection_item_memberships: firstPlacements, ...folder }: ChildFolderRow): Folder {
  const firstItem = firstPlacements?.[0]?.item;
  return { ...folder, first_item_image_id: firstItem?.collection_item_images?.[0]?.id ?? null };
}

// Direct child folders of one parent, with each one's first-item preview
// embedded. If the embedded query itself is ever rejected, retries once as
// the exact plain query used before (no first_item_image_id — tiles fall
// back to their covers, as they always did) rather than letting a preview
// enhancement make nested folders disappear.
async function queryChildFolders(
  parentFolderId: string,
  { orderBy, ascending, limit }: { orderBy: 'name' | 'created_at' | 'sort_order'; ascending: boolean; limit?: number },
): Promise<{ data: Folder[] | null; error: { message: string } | null }> {
  let embedded = supabase
    .from('folders')
    .select(CHILD_FOLDER_SELECT)
    .eq('parent_folder_id', parentFolderId)
    .eq('collection_item_memberships.item.collection_status', 'active')
    .eq('collection_item_memberships.item.collection_item_images.is_primary', true)
    .order('sort_order', { referencedTable: 'collection_item_memberships', ascending: true })
    .limit(1, { referencedTable: 'collection_item_memberships' })
    .order(orderBy, { ascending });
  // The owner's sibling order (folders.sort_order) ties only for rows that
  // were never rearranged; newest first, as before, breaks those.
  if (orderBy === 'sort_order') embedded = embedded.order('created_at', { ascending: false });
  if (limit != null) embedded = embedded.limit(limit);
  const embeddedRes = await embedded;
  if (!embeddedRes.error) {
    return { data: ((embeddedRes.data ?? []) as ChildFolderRow[]).map(toFolderWithFirstItem), error: null };
  }

  if (__DEV__) console.warn('[queryChildFolders] first-item embed failed, using plain query:', embeddedRes.error.message);
  let plain = supabase.from('folders').select('*').eq('parent_folder_id', parentFolderId).order(orderBy, { ascending });
  if (orderBy === 'sort_order') plain = plain.order('created_at', { ascending: false });
  if (limit != null) plain = plain.limit(limit);
  const plainRes = await plain;
  return { data: plainRes.data as Folder[] | null, error: plainRes.error };
}

// Direct child folders of each requested (top-level) folder, capped and
// ordered exactly like fetchPreviewItems above — same PREVIEW_ITEM_LIMIT,
// same newest-first order, same one-batched-query-per-caller-id shape (never
// one request per folder id beyond that). Capping each side to
// PREVIEW_ITEM_LIMIT independently is sufficient for a correct combined
// top-PREVIEW_ITEM_LIMIT-by-recency merge below: the final row can never
// contain more than PREVIEW_ITEM_LIMIT entries of either kind, so neither
// side ever needs to look further back than its own top PREVIEW_ITEM_LIMIT.
async function fetchChildFolderPreviews(folderIds: string[]): Promise<Record<string, Folder[]>> {
  if (!folderIds.length) return {};
  const results = await Promise.all(
    folderIds.map((id) =>
      // The owner's saved sibling order (20261026120000_add_profile_ordering
      // — backfilled from newest-first, so unchanged until rearranged).
      queryChildFolders(id, { orderBy: 'sort_order', ascending: true, limit: PREVIEW_ITEM_LIMIT }),
    ),
  );
  const byFolder: Record<string, Folder[]> = {};
  folderIds.forEach((id, i) => {
    byFolder[id] = results[i].data ?? [];
  });
  return byFolder;
}

// Merges each folder's own preview items with its own direct child-folder
// previews into one recency-sorted, PREVIEW_ITEM_LIMIT-capped list per
// folder id — the combined cap (not one cap per kind) is what guarantees no
// slot is ever reserved for either kind; whichever entries are genuinely
// most recent fill the row, in whatever kind mix that produces.
function buildPreviewEntries(
  folderIds: string[],
  itemsByFolder: Record<string, CollectionItem[]>,
  childFoldersByFolder: Record<string, Folder[]>,
): Record<string, CollectionGridEntry[]> {
  const byFolder: Record<string, CollectionGridEntry[]> = {};
  for (const id of folderIds) {
    const combined: CollectionGridEntry[] = [
      ...(childFoldersByFolder[id] ?? []).map((folder) => ({ kind: 'folder' as const, folder })),
      ...(itemsByFolder[id] ?? []).map((item) => ({ kind: 'item' as const, item })),
    ];
    combined.sort(compareGridEntriesByRecency);
    byFolder[id] = combined.slice(0, PREVIEW_ITEM_LIMIT);
  }
  return byFolder;
}

// publicOnly restricts the folder list (and everything derived from it —
// item counts, preview items) to folders.is_public = true, for viewing
// someone else's profile — the account owner still sees every folder,
// public or private, so the default (false) preserves existing behavior
// for every current call site.
// `seed`, when given (Profile V2's own local cache — own-profile only, see
// lib/own-profile-cache.ts), hydrates every field below synchronously at
// mount so the first render already shows the caller's last-known folders
// instead of an empty/loading grid; load() below still runs and still
// overwrites this state once the real query resolves. Read once, at mount
// only.
// `order` picks how the list is arranged. 'name' (the default) is A–Z, as
// every caller showed before Profile ordering existed. 'saved' is the
// owner's saved order (folders.sort_order, set by Profile Edit Mode's
// reorder_folders), as the query returns it. Profile V2 passes 'saved' so a
// rearranged Collection tab keeps its order after a refresh. Applied to
// `seed` too, so a seed taken from another view's cache can't flash in the
// wrong order.
export type FolderListOrder = 'name' | 'saved';

function arrangeFolders(list: Folder[], order: FolderListOrder): Folder[] {
  if (order === 'saved') return list;
  return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export function useFolders(
  userId: string | undefined,
  options?: {
    publicOnly?: boolean;
    seed?: {
      folders: Folder[];
      itemCounts: Record<string, number>;
      previewItems: Record<string, CollectionItem[]>;
      previewEntries: Record<string, CollectionGridEntry[]>;
    } | null;
    skipInitialLoad?: boolean;
    order?: FolderListOrder;
  },
) {
  const publicOnly = options?.publicOnly ?? false;
  const order = options?.order ?? 'name';
  const seed = options?.seed;
  const skipInitialLoadRef = useRef(options?.skipInitialLoad ?? false);
  const [folders, setFolders] = useState<Folder[]>(() => (seed ? arrangeFolders(seed.folders, order) : []));
  const [itemCounts, setItemCounts] = useState<Record<string, number>>(() => seed?.itemCounts ?? {});
  const [previewItems, setPreviewItems] = useState<Record<string, CollectionItem[]>>(() => seed?.previewItems ?? {});
  // Mixed item/child-folder rows for rendering (see buildPreviewEntries) —
  // kept separate from previewItems above, which stays items-only and
  // drives filteredFolders' search matching in app/(tabs)/collection.tsx
  // unchanged. Combining the two into one field would shrink the pool of
  // items available to search whenever a folder's recent activity pushes an
  // item out of the shared cap — previewItems intentionally never competes
  // with folders for its own slots.
  const [previewEntries, setPreviewEntries] = useState<Record<string, CollectionGridEntry[]>>(() => seed?.previewEntries ?? {});
  const [loading, setLoading] = useState(() => !seed);
  // Captures and surfaces `error` (unlike a plain `{ data }` destructure) so
  // a failed query is never indistinguishable from "you have zero
  // collections" — same convention as useAllItems below. Only the primary
  // folders query can set this; on failure, `folders` is deliberately left
  // untouched (never reset to []) so a refresh() that fails doesn't wipe an
  // already-loaded list off screen. Callers should pair `error` with
  // `folders.length > 0` to tell "still showing last known-good data" apart
  // from "nothing to show yet."
  const [error, setError] = useState<string | null>(null);

  // Request-generation guard — load() is invoked both by this hook's own
  // mount effect below and by external refresh() calls (e.g. a screen's
  // own focus effect), so two overlapping calls are already possible; without
  // this, whichever call's async chain happens to settle LAST wins every
  // set*() below regardless of which one actually started last, so a
  // slower, older load() could silently overwrite a newer refresh's
  // already-correct state with stale data. Each load() call captures its
  // own generation number at the start; isCurrent() (checked before every
  // meaningful set* call below) is only true for whichever call is the
  // MOST RECENT to have started — an older, still-in-flight call's own
  // writes are simply skipped once it's no longer current, never
  // undoing a newer call's results.
  const loadGenerationRef = useRef(0);

  const load = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    const isCurrent = () => generation === loadGenerationRef.current;

    if (!userId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      // Top-level only — nested child folders (parent_folder_id set) are
      // fetched separately by useChildFolders below, scoped to whichever
      // folder is currently open. Without this filter every child folder
      // would also show up flat here, alongside its own parent.
      let query = supabase
        .from('folders')
        .select('*')
        .eq('user_id', userId)
        .is('parent_folder_id', null);
      if (publicOnly) query = query.eq('is_public', true);
      // The owner's saved top-level order (folders.sort_order — backfilled
      // from newest-first), newest first among never-rearranged ties.
      const { data, error: queryError } = await query
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });
      if (!isCurrent()) return;

      if (queryError) {
        console.error('[useFolders] query failed:', queryError.message, queryError);
        setError(queryError.message);
        return;
      }

      const resolved = await resolveCovers((data ?? []) as Folder[]);
      if (!isCurrent()) return;
      setFolders(arrangeFolders(resolved, order));
      setError(null);

      // Item counts + preview thumbnails are best-effort enrichment on top
      // of an already-successful folder load, isolated in their own
      // try/catch: a failure here must never flip the hook's main `error`
      // (that would make a genuinely successful folder load look failed)
      // and must never wipe previously-good counts/previews back to bogus
      // zeros/empties — setItemCounts/setPreviewItems below are simply
      // skipped on failure, so whatever was already there survives. Only a
      // legitimately-empty folder list (folderIds.length === 0, the `else`
      // below) clears them, which is correct — there's genuinely nothing
      // left to enrich.
      const folderIds = resolved.map(f => f.id);
      if (folderIds.length) {
        try {
          // Items placed in each collection, linked items included.
          let counts: Record<string, number> | null = null;
          try {
            counts = await fetchActiveItemCounts(folderIds);
          } catch (countsError) {
            const message = countsError instanceof Error ? countsError.message : (countsError as { message?: string })?.message;
            console.error('[useFolders] item-count query failed (best-effort):', message, countsError);
          }
          if (!isCurrent()) return;
          if (counts) setItemCounts(counts);

          // Item previews and child-folder previews are both resolved
          // BEFORE previewEntries is published — see buildPreviewEntries'
          // own comment for the merge/sort/cap logic itself (unchanged).
          // Previously this called setPreviewEntries once with items-only
          // content immediately after fetchPreviewItems, then a SECOND
          // time once fetchChildFolderPreviews (a separate, slower query)
          // resolved — two different, real published values per load
          // cycle. For a folder with a child folder more recent than some
          // of its items, buildPreviewEntries' own recency sort means
          // those two calls can select a genuinely different top-N, so the
          // Collection tab's preview row would render one pair, then
          // visibly replace it with a different pair moments later —
          // wasted signed-url/image work on the transient pair, and a real
          // visual flicker. Publishing exactly once here (after both
          // queries have settled) removes that intermediate state
          // entirely; child-folder fetch failure still can't suppress the
          // item previews — see the try/catch below — it just means this
          // single publish falls back to items-only content instead of a
          // first, separate items-only publish.
          const itemsByFolder = await fetchPreviewItems(folderIds);
          if (!isCurrent()) return;
          setPreviewItems(itemsByFolder);

          let childFoldersByFolder: Record<string, Folder[]> = {};
          try {
            childFoldersByFolder = await fetchChildFolderPreviews(folderIds);
          } catch (childFolderError) {
            console.error(
              '[useFolders] child-folder preview enrichment failed (best-effort):',
              childFolderError,
            );
          }
          if (!isCurrent()) return;
          setPreviewEntries(buildPreviewEntries(folderIds, itemsByFolder, childFoldersByFolder));
        } catch (enrichError) {
          console.error('[useFolders] item-count/preview enrichment failed (best-effort):', enrichError);
        }
      } else {
        if (!isCurrent()) return;
        setItemCounts({});
        setPreviewItems({});
        setPreviewEntries({});
      }
    } catch (e) {
      // A thrown exception from the primary folders query (as opposed to a
      // {data, error}-shaped result) — same defensive shape as
      // messages.tsx/use-profile.ts's load(). Never touches `folders`, so
      // previously-loaded data survives a failed refresh here too.
      console.error('[useFolders] load failed:', e);
      if (isCurrent()) setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [userId, publicOnly, order]);

  // skipInitialLoad, when true, suppresses exactly this ONE automatic call
  // (captured once, at mount — a later change to the prop is ignored, same
  // as a seed); every subsequent invocation of `load` (a real userId
  // change, or the caller's own explicit refresh()) runs normally. Used by
  // Profile V2's own-profile freshness gate (see
  // components/profile-v2/profile-v2-screen.tsx) so a fresh local cache can
  // skip the redundant network round trip its own seed already made
  // unnecessary.
  useEffect(() => {
    if (skipInitialLoadRef.current) {
      skipInitialLoadRef.current = false;
      return;
    }
    load();
  }, [load]);

  return { folders, loading, error, refresh: load, itemCounts, previewItems, previewEntries };
}

// Direct children (one level only — never grandchildren) of one folder, for
// the folder-detail screen's own child-folder section
// (app/collection/[folderId].tsx). No privacy filtering here: RLS's
// folder_is_effectively_visible already enforces recursive ancestor privacy
// server-side for every role (owner/public/anon), so this hook simply
// renders whatever rows come back — duplicating that check client-side
// would be redundant at best and a second place for it to drift out of
// sync at worst.
export function useChildFolders(parentFolderId: string | undefined) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loading, setLoading] = useState(true);
  // Same convention as useFolders/useItems above: captures and surfaces
  // `error` so a failed query is never indistinguishable from "this folder
  // has no child folders." On failure, `folders` is deliberately left
  // untouched so a refresh() that fails doesn't wipe an already-loaded list.
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!parentFolderId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error: queryError } = await queryChildFolders(parentFolderId, {
        orderBy: 'name',
        ascending: true,
      });

      if (queryError) {
        console.error('[useChildFolders] query failed:', queryError.message, queryError);
        setError(queryError.message);
        return;
      }

      setFolders((data ?? []) as Folder[]);
      setError(null);
    } catch (e) {
      console.error('[useChildFolders] load failed:', e);
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [parentFolderId]);

  useEffect(() => {
    load();
  }, [load]);

  return { folders, loading, error, refresh: load };
}

// Collection-header tally from one aggregate RPC (folder_tally, SECURITY
// INVOKER so the viewer's own RLS decides which galleries/items count):
// totalItems = active items in the folder AND every nested gallery at any
// depth; childCollections = direct child folders. Only two numbers come
// back — no item rows, no images, no per-gallery queries.
//
// Does NOT load on its own: the caller triggers every load via refresh(),
// normally from its useFocusEffect (which also fires on the initial focus),
// so opening a screen makes exactly one request instead of a mount load
// plus a focus load.
//
// `status`:
//   'loading' — no answer yet for this folder (show nothing, never a 0).
//   'ready'   — `tally` is complete. A refresh in flight keeps showing it
//               (no flicker) until the new answer replaces it.
//   'failed'  — the latest request failed; `tally` is null. A previous
//               success is deliberately dropped so stale numbers are never
//               shown as current, and nothing is substituted for it.
export type FolderTally = { totalItems: number; childCollections: number };
export type FolderTallyStatus = 'loading' | 'ready' | 'failed';

export function useFolderTally(folderId: string | undefined) {
  // Keyed by folder, so navigating to another folder never shows the
  // previous folder's numbers (or failure) while its own are loading.
  const [result, setResult] = useState<
    { folderId: string; tally: FolderTally; failed: false } | { folderId: string; tally: null; failed: true } | null
  >(null);
  const generationRef = useRef(0);

  // Plain promise callbacks (not async/await) so every setState here is
  // visibly asynchronous to the react-hooks set-state-in-effect rule.
  const load = useCallback((): Promise<void> => {
    const generation = ++generationRef.current;
    if (!folderId) return Promise.resolve();
    const markFailed = () => setResult({ folderId, tally: null, failed: true });
    return Promise.resolve(supabase.rpc('folder_tally', { p_folder_id: folderId })).then(
      ({ data, error }) => {
        if (generation !== generationRef.current) return;
        const row = (data as { total_items: number | string; child_collections: number | string }[] | null)?.[0];
        const totalItems = Number(row?.total_items);
        const childCollections = Number(row?.child_collections);
        if (error || !row || !Number.isFinite(totalItems) || !Number.isFinite(childCollections)) {
          console.error('[useFolderTally] rpc failed:', error?.message ?? 'no usable row', error);
          markFailed();
          return;
        }
        setResult({ folderId, tally: { totalItems, childCollections }, failed: false });
      },
      (e) => {
        if (generation !== generationRef.current) return;
        console.error('[useFolderTally] load failed:', e);
        markFailed();
      },
    );
  }, [folderId]);

  const current = result?.folderId === folderId ? result : null;
  const status: FolderTallyStatus = !current ? 'loading' : current.failed ? 'failed' : 'ready';
  return { tally: current?.tally ?? null, status, refresh: load };
}

// Route-param sentinel for "no player set" — never shown to the user (mapped
// to the "Other" label everywhere it's displayed).
export const NO_PLAYER_KEY = '__none__';

export type PlayerGroup = {
  key: string;
  label: string;
  items: CollectionItem[];
};

// Auto-grouped by collection_items.player (no schema change, no new table —
// reads the existing field rather than a managed grouping entity). Items
// with no player collect into one trailing "Other" group, shown only if any
// exist. Order: groups first seen in `items`' own order (typically
// newest-first from useItems), "Other" always last. Shared by the folder
// detail screen (app/collection/[folderId].tsx) and the Collection page's
// horizontal preview row so both group identically.
export function groupItemsByPlayer(items: CollectionItem[]): PlayerGroup[] {
  const order: string[] = [];
  const byKey = new Map<string, PlayerGroup>();

  for (const item of items) {
    const trimmed = item.player?.trim();
    const key = trimmed || NO_PLAYER_KEY;
    let group = byKey.get(key);
    if (!group) {
      group = { key, label: trimmed || 'Other', items: [] };
      byKey.set(key, group);
      order.push(key);
    }
    group.items.push(item);
  }

  order.sort((a, b) => (a === NO_PLAYER_KEY ? 1 : b === NO_PLAYER_KEY ? -1 : 0));
  return order.map((key) => byKey.get(key)!);
}

// Client-side match against already-loaded item data (title/player/team/
// brand) — no new query, matches this app's existing "filter what's already
// fetched" search convention (e.g. app/(tabs)/search.tsx's own card search
// runs against Supabase directly, but this is for filtering data already in
// memory on the Collection page and the folder detail screen). Empty query
// matches everything.
export function itemMatchesSearch(item: CollectionItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [item.title, item.player, item.team, item.brand]
    .filter((field): field is string => !!field)
    .some((field) => field.toLowerCase().includes(q));
}

export function useItems(folderId: string | undefined) {
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  // Same convention as useFolders/useAllItems above: captures and surfaces
  // `error` so a failed query is never indistinguishable from "this folder
  // has zero cards." On failure, `items` is deliberately left untouched
  // (never reset to []) so a refresh() that fails doesn't wipe an
  // already-loaded grid off screen.
  const [error, setError] = useState<string | null>(null);

  // Mirrors `items` after every commit, read (never written) inside load()
  // below to build attachPrimaryImageIds' previousIds fallback — a ref, not
  // a `load` dependency, specifically so redefining `load` on every items
  // change can't re-fire the mount effect further down (load in its deps)
  // and loop.
  const itemsRef = useRef<CollectionItem[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Request-generation guard — same pattern as useFolders' own
  // folderRequestIdRef above. load() is invoked both by this hook's mount/
  // folderId-change effect and by external refresh() calls (e.g. this
  // screen's own useFocusEffect firing on every refocus), so two
  // overlapping calls are already possible; without this, whichever call's
  // async chain happens to settle LAST wins every setState below regardless
  // of which one actually started last, letting a stale, superseded
  // response overwrite a newer one's already-correct result.
  const loadGenerationRef = useRef(0);

  const load = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    const isCurrent = () => generation === loadGenerationRef.current;

    if (!folderId) {
      if (isCurrent()) setLoading(false);
      return;
    }
    setLoading(true);
    try {
      // Every item placed in this collection (its home items and items
      // linked from elsewhere), in this collection's own saved order — see
      // fetchPreviewItems' own comment above for why this has to be a real
      // ORDER BY, not just a client-side re-sort after the fact.
      const { data: placements, error: queryError } = await supabase
        .from('collection_item_memberships')
        .select(PLACED_ITEM_SELECT)
        .eq('folder_id', folderId)
        .eq('item.collection_status', 'active')
        .order('sort_order', { ascending: true });
      const data = ((placements ?? []) as unknown as PlacementRow<CollectionItem>[]).map(placedItem);

      if (!isCurrent()) return;

      if (queryError) {
        console.error('[useItems] query failed:', queryError.message, queryError);
        setError(queryError.message);
        return;
      }

      // previousIds fallback (see attachPrimaryImageIds' own comment) is
      // what keeps an already-displayed folder grid from blanking out when
      // this one, otherwise-unrelated enrichment query transiently fails on
      // a refocus-triggered refresh — the freshly-queried rows above are
      // still authoritative for every OTHER field; only primary_image_id
      // gets this failure-only fallback.
      const previousIds = new Map(itemsRef.current.map((i) => [i.id, i.primary_image_id]));
      const withPrimaryIds = await attachPrimaryImageIds(data, previousIds);
      if (!isCurrent()) return;
      setItems(withPrimaryIds);
      setError(null);
    } catch (e) {
      // A thrown exception (as opposed to a {data, error}-shaped result) —
      // same defensive shape as useFolders' load(). Never touches `items`,
      // so previously-loaded data survives a failed refresh here too.
      if (!isCurrent()) return;
      console.error('[useItems] load failed:', e);
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [folderId]);

  useEffect(() => {
    load();
  }, [load]);

  return { items, loading, error, refresh: load };
}

// Flat, all-folders view of a user's own collection_items — unlike
// useItems above, not scoped to one folder. Powers the Share Card picker
// (app/share-card/new.tsx), which needs to offer every card the user owns
// regardless of which folder it's filed under. Captures and surfaces
// `error` (unlike a plain `{ data }` destructure) so a failed query is
// never indistinguishable from "you have zero cards."
export type CollectionItemWithFolderVisibility = CollectionItem & {
  // Parent folder's own is_public — needed alongside the item's own
  // is_public wherever a caller has to compute effective (most-restrictive-
  // wins) visibility, e.g. app/share-card/new.tsx deciding what's eligible
  // to post to the public feed. Not part of the shared CollectionItem type
  // itself (that's a straight collection_items row shape) — this is a
  // join result specific to this hook.
  folder_is_public: boolean;
};

// publicOnly mirrors useFolders' own option above — explicit client-side
// filter as defense-in-depth alongside items_select_public's own recursive
// folder-chain + item.is_public RLS check (supabase/migrations/
// 20260902120000_recursive_folder_hierarchy_privacy.sql), which already
// authoritatively restricts a non-owner's read to public items in public
// folder trees. Defaults to false so the existing Share Card picker call
// site (always the signed-in user's own id) is unaffected; a caller viewing
// someone else's profile (Profile V2/V3's own isOwnProfile) should pass true.
// `seed`, when given (own-profile local cache, see
// lib/own-profile-cache.ts), hydrates `items` synchronously at mount; load()
// below still runs and still overwrites it once the real query resolves.
// Read once, at mount only.
// `folderId`, when given, narrows the same query to that one folder's
// DIRECT items (collection_items.folder_id — never descendants), exactly as
// the Collection screens treat folder membership. Used by Share Card's
// folder-first picker to load one folder's cards on demand. Omitted
// (undefined) = every folder, unchanged for every existing caller.
export function useAllItems(
  userId: string | undefined,
  options?: {
    publicOnly?: boolean;
    seed?: CollectionItemWithFolderVisibility[] | null;
    skipInitialLoad?: boolean;
    folderId?: string;
  },
) {
  const publicOnly = options?.publicOnly ?? false;
  const folderId = options?.folderId;
  const [items, setItems] = useState<CollectionItemWithFolderVisibility[]>(() => options?.seed ?? []);
  const [loading, setLoading] = useState(() => !options?.seed);
  const [error, setError] = useState<string | null>(null);
  const skipInitialLoadRef = useRef(options?.skipInitialLoad ?? false);

  // Mirrors useItems' own itemsRef/loadGenerationRef pair above — same
  // primary_image_id-blanking regression is structurally possible here too
  // (this hook calls attachPrimaryImageIds on every load()/refresh() the
  // same way), and load() here has the exact same "multiple async steps,
  // multiple overlapping callers" shape that makes a stale response
  // clobbering a newer one possible. itemsRef mirrors the LAST COMMITTED
  // (i.e. isCurrent()-gated) `items`, updated only when a result is
  // actually written below — never from a superseded generation.
  const itemsRef = useRef<CollectionItemWithFolderVisibility[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const loadGenerationRef = useRef(0);

  const load = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    const isCurrent = () => generation === loadGenerationRef.current;

    if (!userId) {
      if (isCurrent()) setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    // Extends the existing select with one embedded field (folders(is_public))
    // rather than a second, separate query — every caller of this hook needs
    // the item's own privacy either way, and this is the smallest addition
    // that also gives callers the parent folder's, for computing effective
    // (most-restrictive-wins) visibility without a duplicate lookup.
    //
    // Explicit !collection_items_folder_id_fkey — folders.cover_item_id
    // (20260901120000_add_folder_cover_item_id.sql) gave PostgREST a SECOND
    // foreign-key path between collection_items and folders (alongside this
    // one, the item's actual containing folder), so a bare `folders(...)`
    // embed here is now ambiguous and fails with PGRST201. This must always
    // resolve via the item's folder_id, never via folders.cover_item_id —
    // that FK answers "which item is this folder's cover", not "which
    // folder is this item in".
    // One collection's items: every item PLACED in it (linked items
    // included), newest first, paged by placement (item_id last keeps the
    // key total). Same row shape as the all-items query below.
    const folderPageQuery = async (scopedFolderId: string, from: number) => {
      let query = supabase
        .from('collection_item_memberships')
        .select('item_id, item:collection_items!inner(*, folders!collection_items_folder_id_fkey(is_public))')
        .eq('folder_id', scopedFolderId)
        .eq('item.user_id', userId)
        .eq('item.collection_status', 'active');
      if (publicOnly) query = query.eq('item.is_public', true);
      const res = await query.order('item_id', { ascending: true }).range(from, from + ALL_ITEMS_PAGE_SIZE - 1);
      return { data: res.data ? (res.data as unknown as { item: CollectionItem }[]).map((r) => r.item) : null, error: res.error };
    };
    const pageQuery = (from: number) => {
      if (folderId) return folderPageQuery(folderId, from);
      let query = supabase
        .from('collection_items')
        .select('*, folders!collection_items_folder_id_fkey(is_public)')
        .eq('user_id', userId)
        .eq('collection_status', 'active');
      if (publicOnly) query = query.eq('is_public', true);
      // All items (Profile's Items tab): the owner's profile-wide order
      // (collection_items.profile_sort_order — backfilled from newest-first),
      // ties broken by id exactly as move_profile_item does. The key is
      // total (id last), so pages never overlap or skip a row.
      query = query.order('profile_sort_order', { ascending: true }).order('id', { ascending: true });
      return query.range(from, from + ALL_ITEMS_PAGE_SIZE - 1);
    };
    // Every row, a page at a time — a single request stops at the API's row
    // cap (1,000), which would silently truncate a large profile. Rows are
    // metadata only; images are signed later, just for the tiles shown.
    const data: CollectionItem[] = [];
    let queryError: { message: string } | null = null;
    for (let from = 0; ; from += ALL_ITEMS_PAGE_SIZE) {
      const page = await pageQuery(from);
      if (!isCurrent()) return;
      if (page.error) {
        queryError = page.error;
        break;
      }
      data.push(...((page.data ?? []) as CollectionItem[]));
      if ((page.data?.length ?? 0) < ALL_ITEMS_PAGE_SIZE) break;
    }
    if (queryError) {
      console.error('[useAllItems] query failed:', queryError.message, queryError);
      setError(queryError.message);
      setLoading(false);
      return;
    }
    let rows = (data ?? []) as (CollectionItem & { folders: { is_public: boolean } | null })[];
    // One collection's items keep their existing newest-first order.
    if (folderId) rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));

    // Grail-slot visibility exception (supabase/migrations/20260910120000_
    // grail_slot_visibility_exception.sql, "Grail placement = implicit
    // publish") adds a narrow OR branch to items_select_public that lets a
    // Grail-showcased item's row come back from THIS query even when its
    // folder chain isn't actually public — deliberately, so
    // profile_grail_slots' own embedded item:collection_items(*) join can
    // resolve it for the Grails showcase. That exception is scoped to
    // rendering Grails only; it must never leak into this general,
    // all-folders Items tab (collection_items.is_public defaults to true,
    // so a Grail-referenced item in an otherwise-private folder would
    // otherwise pass this query's own `.eq('is_public', true)` filter and
    // appear here regardless of its folder's real privacy). Re-derive the
    // ORIGINAL folder-chain visibility per distinct folder via the
    // ancestor-aware folder_is_effectively_visible RPC (granted to anon/
    // authenticated; takes no explicit caller argument, so it can't be
    // spoofed — see that migration's own revision note) and drop any row
    // whose folder isn't actually visible under that rule — i.e. any row
    // that only came back because of the Grail exception. A no-op, and
    // skipped entirely, when publicOnly is false (the owner's own view,
    // and the Share Card picker's call site, are unaffected). One RPC call
    // per distinct folder actually present in this result (typically a
    // handful), run in parallel — never one per item.
    if (publicOnly && rows.length) {
      const distinctFolderIds = [...new Set(rows.map((r) => r.folder_id))];
      const visibilityEntries = await Promise.all(
        distinctFolderIds.map(async (folderId) => {
          const { data: visible, error: visibilityError } = await supabase.rpc(
            'folder_is_effectively_visible',
            { target_folder_id: folderId },
          );
          if (visibilityError) {
            console.error('[useAllItems] folder_is_effectively_visible failed:', visibilityError.message, visibilityError);
          }
          // Fail closed: an RPC error drops the row rather than risking a
          // Grail-only-visible item slipping through unverified.
          return [folderId, visible === true] as const;
        }),
      );
      const folderVisibleById = new Map(visibilityEntries);
      rows = rows.filter((r) => folderVisibleById.get(r.folder_id) === true);
    }
    if (!isCurrent()) return;

    const withFolderVisibility = rows.map(({ folders, ...item }) => ({
      ...item,
      folder_is_public: folders?.is_public ?? false,
    }));
    // previousIds fallback (see attachPrimaryImageIds' own comment in
    // lib/item-images.ts, and useItems above) — a transient failure of that
    // one enrichment query must never blank an image that was already
    // showing; only a query that actually SUCCEEDS with no matching row may
    // legitimately clear primary_image_id.
    const previousIds = new Map(itemsRef.current.map((i) => [i.id, i.primary_image_id]));
    const withPrimaryIds = await attachPrimaryImageIds(withFolderVisibility, previousIds);
    if (!isCurrent()) return;
    setItems(withPrimaryIds);
    setLoading(false);
  }, [userId, publicOnly, folderId]);

  // skipInitialLoad, when true, suppresses exactly this ONE automatic call
  // (captured once, at mount — a later change to the prop is ignored, same
  // as a seed); every subsequent invocation of `load` (a real userId
  // change, or the caller's own explicit refresh()) runs normally. Used by
  // Profile V2's own-profile freshness gate (see
  // components/profile-v2/profile-v2-screen.tsx) so a fresh local cache can
  // skip the redundant network round trip its own seed already made
  // unnecessary.
  useEffect(() => {
    if (skipInitialLoadRef.current) {
      skipInitialLoadRef.current = false;
      return;
    }
    load();
  }, [load]);

  return { items, loading, error, refresh: load };
}

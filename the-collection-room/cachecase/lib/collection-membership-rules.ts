// Pure rules for multiple collections per item (see lib/collection-memberships.ts).
// No imports, so they can be unit-tested with node --test.

// One placement with its item embedded. !inner drops placements whose item
// the caller can't read (RLS), so a listing never shows a hole.
export const PLACED_ITEM_SELECT = 'sort_order, created_at, item:collection_items!inner(*)';

// created_at: when the item was placed in this collection (Newest filter).
export type PlacementRow<T> = { sort_order: number; created_at?: string; item: T };

// An item as it appears in ONE collection: its sort_order is that
// collection's position for it (the home position only in its home), so
// every existing sort-by-sort_order grid, preview and reorder works per
// collection unchanged. folder_id stays the item's home.
// added_to_collection_at carries the placement's own date, when the row has it.
export function placedItem<T extends { sort_order: number }>(row: PlacementRow<T>): T {
  return row.created_at
    ? { ...row.item, sort_order: row.sort_order, added_to_collection_at: row.created_at }
    : { ...row.item, sort_order: row.sort_order };
}

// Active items placed in each collection, counted from placement rows.
export function countPlacementsByFolder(rows: readonly { folder_id: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[row.folder_id] = (counts[row.folder_id] ?? 0) + 1;
  return counts;
}

// User-facing text for a refused membership change. The server's messages
// are written for logs; these are what the collector reads.
export function membershipErrorMessage(error: { message?: string | null; code?: string | null } | null | undefined): string {
  const message = error?.message ?? '';
  if (message.includes('last_collection')) {
    return 'An item has to stay in at least one collection. Move it to another collection or delete it instead.';
  }
  if (message.includes('content_unavailable')) {
    return 'This content isn’t available, so it can’t be added to or removed from collections.';
  }
  if (message.includes('not yours') || message.includes('not owned') || message.includes('invalid')) {
    return 'Something changed since this screen loaded. Refresh and try again.';
  }
  return 'Something went wrong. Please try again.';
}


// ── Home-collection privacy ────────────────────────────────────────────────
// Others can see an item only if the item is public AND its home collection
// and every collection above it are public (the server rule; see
// folder_is_effectively_visible). Adding an item to another collection never
// changes that, so the pickers explain it instead of surprising anyone.
export type FolderPrivacy = { id: string; is_public: boolean; parent_folder_id: string | null };
export type ItemPrivacy = { id: string; is_public: boolean; folder_id: string };

export function folderVisibleToOthers(folderId: string, foldersById: ReadonlyMap<string, FolderPrivacy>): boolean {
  let current = foldersById.get(folderId);
  for (let depth = 0; current && depth < 100; depth++) {
    if (!current.is_public) return false;
    if (!current.parent_folder_id) return true;
    current = foldersById.get(current.parent_folder_id);
  }
  return false; // unknown folder or unreachable root: treat as not public
}

export function itemVisibleToOthers(item: ItemPrivacy, foldersById: ReadonlyMap<string, FolderPrivacy>): boolean {
  return item.is_public && folderVisibleToOthers(item.folder_id, foldersById);
}

// Shown when items that only their owner can see are added to a collection
// others can see. null when there is nothing to explain.
export function privacyNoteForAdd(
  items: readonly ItemPrivacy[],
  targetFolderIds: readonly string[],
  foldersById: ReadonlyMap<string, FolderPrivacy>,
): string | null {
  if (!targetFolderIds.some((id) => folderVisibleToOthers(id, foldersById))) return null;
  const hidden = items.filter((item) => !itemVisibleToOthers(item, foldersById));
  if (!hidden.length) return null;
  const rule = 'Others only see an item if the item and its home collection are public.';
  if (items.length === 1) return `This item will stay private in public collections. ${rule}`;
  const count = hidden.length === items.length ? 'These items' : `${hidden.length} of these items`;
  return `${count} will stay private in public collections. ${rule}`;
}

// Items that can't be removed from a collection because it is their only
// one (placementCounts: how many collections each item is in).
export function itemsOnlyInOneCollection(
  itemIds: readonly string[],
  placementCounts: ReadonlyMap<string, number>,
): string[] {
  return itemIds.filter((id) => (placementCounts.get(id) ?? 0) < 2);
}

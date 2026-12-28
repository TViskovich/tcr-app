// Multiple collections per item (supabase/migrations/
// 20261228120000_add_collection_item_memberships.sql).
//
// An item lives in one HOME collection (collection_items.folder_id, which
// also decides who can see it) and may additionally be placed in any of its
// owner's other collections. Each placement is a collection_item_memberships
// row with that collection's own position for the item. Everything that
// lists "the items in a collection" reads placements, never folder_id.

import { countPlacementsByFolder, membershipErrorMessage } from '@/lib/collection-membership-rules';
import { supabase } from '@/lib/supabase';

export { PLACED_ITEM_SELECT, type PlacementRow, placedItem } from '@/lib/collection-membership-rules';

// Item counts for many collections in one query (linked items included).
// Throws the query error, as the folder_id count it replaces did.
export async function fetchActiveItemCounts(folderIds: string[]): Promise<Record<string, number>> {
  if (!folderIds.length) return {};
  const { data, error } = await supabase
    .from('collection_item_memberships')
    .select('folder_id, item:collection_items!inner(collection_status)')
    .eq('item.collection_status', 'active')
    .in('folder_id', folderIds);
  if (error) throw error;
  return countPlacementsByFolder((data ?? []) as { folder_id: string }[]);
}

// The collections an item is in (as the caller can see them).
export async function fetchItemCollectionIds(itemId: string): Promise<string[]> {
  const { data, error } = await supabase.from('collection_item_memberships').select('folder_id').eq('item_id', itemId);
  if (error) throw error;
  return ((data ?? []) as { folder_id: string }[]).map((r) => r.folder_id);
}

// How many collections each item is in (the caller's own items).
export async function fetchPlacementCounts(itemIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!itemIds.length) return counts;
  const { data, error } = await supabase.from('collection_item_memberships').select('item_id').in('item_id', itemIds);
  if (error) throw error;
  for (const row of (data ?? []) as { item_id: string }[]) counts.set(row.item_id, (counts.get(row.item_id) ?? 0) + 1);
  return counts;
}

export type MembershipResult = { ok: true; count: number } | { ok: false; message: string };

// Adds every item to every collection (appended), leaving existing
// placements alone. count = placements created (0 if all already there).
export async function addItemsToCollections(itemIds: string[], folderIds: string[]): Promise<MembershipResult> {
  const { data, error } = await supabase.rpc('add_items_to_collections', { p_item_ids: itemIds, p_folder_ids: folderIds });
  if (error) {
    console.warn('[memberships] add failed:', error.message);
    return { ok: false, message: membershipErrorMessage(error) };
  }
  return { ok: true, count: typeof data === 'number' ? data : 0 };
}

// Takes items out of one collection without deleting them. Refused as a
// whole if any item would be left in no collection.
export async function removeItemsFromCollection(folderId: string, itemIds: string[]): Promise<MembershipResult> {
  const { data, error } = await supabase.rpc('remove_items_from_collection', { p_folder_id: folderId, p_item_ids: itemIds });
  if (error) {
    console.warn('[memberships] remove failed:', error.message);
    return { ok: false, message: membershipErrorMessage(error) };
  }
  return { ok: true, count: typeof data === 'number' ? data : 0 };
}

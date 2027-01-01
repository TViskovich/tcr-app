import { supabase } from '@/lib/supabase';

// Data for the Collection detail page's Most Viewed sort. Read only,
// through the normal client and RLS: the view totals are readable exactly
// when the item itself is (its home collection visible to the caller,
// moderation and blocks respected), so an item linked in from another
// collection gets its views like any other. (The All / Newest / Favorites
// filters need no request: they read the item rows already loaded.)

// Keeps each `in (...)` list well under URL-length limits.
const ID_CHUNK = 150;

function chunks<T>(values: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < values.length; i += ID_CHUNK) out.push(values.slice(i, i + ID_CHUNK));
  return out;
}

async function selectByItemIds<Row extends { item_id: string }>(
  table: string,
  columns: string,
  itemIds: readonly string[],
): Promise<Map<string, Row>> {
  const rows = new Map<string, Row>();
  const results = await Promise.all(
    chunks(itemIds).map((ids) => supabase.from(table).select(columns).in('item_id', ids)),
  );
  for (const { data, error } of results) {
    if (error) throw error;
    for (const row of (data ?? []) as unknown as Row[]) rows.set(row.item_id, row);
  }
  return rows;
}

// Recorded view totals (supabase/migrations/20261101120000_add_item_view_
// tracking.sql: other collectors' views, deduped per viewer per 30 minutes)
// for these items. Read-only — loading or sorting never records a view. An
// item with no row has 0 views. Throws on a request error.
export async function fetchItemViewCounts(itemIds: readonly string[]): Promise<Map<string, number>> {
  const rows = await selectByItemIds<{ item_id: string; view_count: number }>(
    'collection_item_view_counts',
    'item_id, view_count',
    itemIds,
  );
  return new Map([...rows].map(([id, row]) => [id, Number(row.view_count)]));
}

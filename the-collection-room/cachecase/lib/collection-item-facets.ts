import { facetsForItem, type FacetSource, type ItemFacet } from '@/lib/collection-display';
import { supabase } from '@/lib/supabase';

// Data for the Collection detail page's filters and Most Viewed sort. Reads
// only, through the normal client and RLS: the detail tables and the view
// totals are readable exactly when the item itself is (its home collection
// visible to the caller, moderation and blocks respected), so an item linked
// in from another collection gets its filters and views like any other.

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

type FacetItem = { id: string; item_type: string; grading_company: string | null };

// Filters for each item. Sports cards need nothing beyond the item row; the
// other types read only the columns the filters use, from their own detail
// table, and only for items of that type. Throws on a request error.
export async function fetchItemFacets(items: readonly FacetItem[]): Promise<Map<string, Set<ItemFacet>>> {
  const idsOf = (type: string) => items.filter((i) => i.item_type === type).map((i) => i.id);
  const [pokemon, tradingCard, comic, other] = await Promise.all([
    selectByItemIds<{ item_id: string } & NonNullable<FacetSource['pokemon']>>(
      'pokemon_card_details',
      'item_id, edition, grading_company',
      idsOf('pokemon'),
    ),
    selectByItemIds<{ item_id: string } & NonNullable<FacetSource['tradingCard']>>(
      'trading_card_details',
      'item_id, edition, grading_company',
      idsOf('trading_card'),
    ),
    selectByItemIds<{ item_id: string } & NonNullable<FacetSource['comic']>>(
      'comic_book_details',
      'item_id, condition_type, variant_name, is_signed',
      idsOf('comic_book'),
    ),
    selectByItemIds<{ item_id: string } & NonNullable<FacetSource['other']>>(
      'other_item_details',
      'item_id, category, edition:details->>edition, signature:details->>signature, graded:details->graded, variants:details->variants',
      idsOf('other'),
    ),
  ]);

  const result = new Map<string, Set<ItemFacet>>();
  for (const item of items) {
    result.set(
      item.id,
      facetsForItem({
        item,
        pokemon: pokemon.get(item.id) ?? null,
        tradingCard: tradingCard.get(item.id) ?? null,
        comic: comic.get(item.id) ?? null,
        other: other.get(item.id) ?? null,
      }),
    );
  }
  return result;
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

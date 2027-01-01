// Collection detail page — display modes and item filters. Pure (no app
// imports) so node --test can run it directly; view totals for Most Viewed
// are fetched in lib/collection-item-view-counts.ts.

// ── Display dropdown ────────────────────────────────────────────────────

export type CollectionDisplayMode = 'feature' | 'collections' | 'az' | 'most_viewed';

export const COLLECTION_DISPLAY_OPTIONS: readonly { value: CollectionDisplayMode; label: string }[] = [
  { value: 'feature', label: 'Feature' },
  { value: 'collections', label: 'Collections' },
  { value: 'az', label: 'A-Z' },
  { value: 'most_viewed', label: 'Most Viewed' },
];

export function displayModeLabel(mode: CollectionDisplayMode): string {
  return COLLECTION_DISPLAY_OPTIONS.find((o) => o.value === mode)?.label ?? 'Feature';
}

type SortableItem = { id: string; title: string | null; sort_order: number };

// The owner's saved arrangement for THIS collection (an item's sort_order is
// its placement position in the collection it was loaded from), id last so
// the order is total.
function compareFeature(a: SortableItem, b: SortableItem): number {
  return a.sort_order - b.sort_order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const titleCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

function titleKey(item: SortableItem): string {
  return item.title?.trim() ?? '';
}

// Returns a NEW array; the input (the saved Feature order) is never mutated.
//   feature      — the saved manual order.
//   az           — title A→Z (case/accent-insensitive, numbers in numeric
//                  order); untitled items last; ties in Feature order.
//   most_viewed  — recorded view count, highest first (an item absent from
//                  `viewCounts` has 0 views); ties in Feature order.
//   collections  — items aren't shown in this mode; Feature order.
export function sortItemsForDisplay<T extends SortableItem>(
  items: readonly T[],
  mode: CollectionDisplayMode,
  viewCounts?: ReadonlyMap<string, number>,
): T[] {
  const sorted = [...items];
  if (mode === 'az') {
    return sorted.sort((a, b) => {
      const ta = titleKey(a);
      const tb = titleKey(b);
      if (!ta !== !tb) return ta ? -1 : 1;
      return titleCollator.compare(ta, tb) || compareFeature(a, b);
    });
  }
  if (mode === 'most_viewed') {
    return sorted.sort((a, b) => (viewCounts?.get(b.id) ?? 0) - (viewCounts?.get(a.id) ?? 0) || compareFeature(a, b));
  }
  return sorted.sort(compareFeature);
}

// ── Item filters ────────────────────────────────────────────────────────
// Three universal filters, the same for every item type. They never change
// the saved order (sort_order) — each returns a re-sorted or filtered copy.

export type CollectionItemFilter = 'all' | 'newest' | 'favorites';

export const COLLECTION_ITEM_FILTERS: readonly { value: CollectionItemFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'newest', label: 'Newest' },
  { value: 'favorites', label: 'Favorites' },
];

type FilterableItem = SortableItem & {
  // The owner's Favorite flag (the item's own, so the same in every
  // collection it is placed in). Missing = not a Favorite.
  is_favorite?: boolean | null;
  // When the item was placed in THIS collection (its membership row's
  // created_at), not when the item was created.
  added_to_collection_at?: string | null;
};

// Newest placement first; an item without a placement date sorts last;
// ties in Feature order.
function compareNewest(a: FilterableItem, b: FilterableItem): number {
  const ta = a.added_to_collection_at ? Date.parse(a.added_to_collection_at) : NaN;
  const tb = b.added_to_collection_at ? Date.parse(b.added_to_collection_at) : NaN;
  const ha = !Number.isNaN(ta);
  const hb = !Number.isNaN(tb);
  if (ha !== hb) return ha ? -1 : 1;
  return (ha && hb ? tb - ta : 0) || compareFeature(a, b);
}

// The items the grid shows for a filter and display mode (a NEW array):
//   all        — every item, in the display mode's order.
//   newest     — every item, most recently placed in this collection first
//                (whatever the display mode).
//   favorites  — only the owner's Favorites, in the display mode's order.
export function itemsForDisplay<T extends FilterableItem>(
  items: readonly T[],
  filter: CollectionItemFilter,
  mode: CollectionDisplayMode,
  viewCounts?: ReadonlyMap<string, number>,
): T[] {
  if (filter === 'newest') return [...items].sort(compareNewest);
  const shown = filter === 'favorites' ? items.filter((item) => item.is_favorite === true) : items;
  return sortItemsForDisplay(shown, mode, viewCounts);
}

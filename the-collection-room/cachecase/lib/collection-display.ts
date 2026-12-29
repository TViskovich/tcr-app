// Collection detail page — display modes and metadata filters. Pure (no app
// imports) so node --test can run it directly; the data fetching lives in
// lib/collection-item-facets.ts.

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

// ── Metadata filters ────────────────────────────────────────────────────
// Every filter reads a structured field the item forms save — never the
// title or free-form description. There is no rookie field for any item
// type, so there is no Rookies filter.

export type ItemFacet = 'graded' | 'first_edition' | 'variant' | 'autographed';

export const ITEM_FACET_ORDER: readonly ItemFacet[] = ['graded', 'first_edition', 'variant', 'autographed'];

export const ITEM_FACET_LABELS: Record<ItemFacet, string> = {
  graded: 'Graded',
  first_edition: 'First Editions',
  variant: 'Variants',
  autographed: 'Autographed',
};

// The structured fields each filter reads, per item type. Rows are only
// present for the item's own type (and only if the viewer can read them).
export type FacetSource = {
  item: { item_type: string; grading_company: string | null };
  pokemon?: { edition: string | null; grading_company: string | null } | null;
  tradingCard?: { edition: string | null; grading_company: string | null } | null;
  comic?: { condition_type: string | null; variant_name: string | null; is_signed: boolean | null } | null;
  other?: {
    category: string | null;
    edition: string | null;
    signature: string | null;
    graded: boolean | null;
    variants: unknown;
  } | null;
};

const present = (value: string | null | undefined): boolean => !!value && value.trim().length > 0;
const normalized = (value: string | null | undefined): string => (value ?? '').trim().toLowerCase();

export function facetsForItem(source: FacetSource): Set<ItemFacet> {
  const facets = new Set<ItemFacet>();
  const { item, pokemon, tradingCard, comic, other } = source;
  switch (item.item_type) {
    case 'sports_card':
      // Grading Company picker ('-' = none saves NULL).
      if (present(item.grading_company)) facets.add('graded');
      break;
    case 'pokemon':
      if (present(pokemon?.grading_company)) facets.add('graded');
      // Edition picker: '1st Edition' | 'Shadowless' | 'Unlimited' | ...
      if (normalized(pokemon?.edition) === '1st edition') facets.add('first_edition');
      break;
    case 'trading_card':
      if (present(tradingCard?.grading_company)) facets.add('graded');
      // Free-text "Edition / Variation" — only an exact first-edition value.
      if (['1st edition', 'first edition'].includes(normalized(tradingCard?.edition))) facets.add('first_edition');
      break;
    case 'comic_book':
      // Condition Type toggle: 'graded' | 'raw'.
      if (normalized(comic?.condition_type) === 'graded') facets.add('graded');
      if (present(comic?.variant_name)) facets.add('variant');
      if (comic?.is_signed === true) facets.add('autographed');
      break;
    case 'other':
      if (other?.category === 'books') {
        // Edition picker: 'First Edition' | 'Later Edition' | 'Special / Limited Edition'.
        if (normalized(other.edition) === 'first edition') facets.add('first_edition');
        // Signature picker: 'Unsigned' | 'Signed' | 'Flat-Signed ...' | 'Inscribed' | ...
        if (present(other.signature) && normalized(other.signature) !== 'unsigned') facets.add('autographed');
      } else if (other?.category === 'toys') {
        if (other.graded === true) facets.add('graded');
        if (Array.isArray(other.variants) && other.variants.length > 0) facets.add('variant');
      }
      break;
  }
  return facets;
}

// Filters with at least one matching item among `itemIds`, in display order.
export function availableFacets(
  itemIds: readonly string[],
  facetsByItem: ReadonlyMap<string, ReadonlySet<ItemFacet>>,
): ItemFacet[] {
  const found = new Set<ItemFacet>();
  for (const id of itemIds) {
    for (const facet of facetsByItem.get(id) ?? []) found.add(facet);
    if (found.size === ITEM_FACET_ORDER.length) break;
  }
  return ITEM_FACET_ORDER.filter((facet) => found.has(facet));
}

export function filterItemsByFacet<T extends { id: string }>(
  items: readonly T[],
  facet: ItemFacet | null,
  facetsByItem: ReadonlyMap<string, ReadonlySet<ItemFacet>>,
): T[] {
  if (!facet) return [...items];
  return items.filter((item) => facetsByItem.get(item.id)?.has(facet) ?? false);
}

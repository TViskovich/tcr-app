import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  availableFacets,
  COLLECTION_DISPLAY_OPTIONS,
  facetsForItem,
  filterItemsByFacet,
  type FacetSource,
  type ItemFacet,
  sortItemsForDisplay,
} from './collection-display.ts';

const item = (id: string, title: string | null, sort_order: number) => ({ id, title, sort_order });

test('display options are exactly Feature, Collections, A-Z, Most Viewed', () => {
  assert.deepEqual(
    COLLECTION_DISPLAY_OPTIONS.map((o) => o.label),
    ['Feature', 'Collections', 'A-Z', 'Most Viewed'],
  );
});

test('feature keeps the saved order and never mutates the input', () => {
  const items = [item('c', 'Zed', 2), item('a', 'Alpha', 0), item('b', 'Mid', 1)];
  const before = items.map((i) => i.id);
  assert.deepEqual(sortItemsForDisplay(items, 'feature').map((i) => i.id), ['a', 'b', 'c']);
  sortItemsForDisplay(items, 'az');
  sortItemsForDisplay(items, 'most_viewed', new Map([['c', 9]]));
  assert.deepEqual(items.map((i) => i.id), before);
});

test('A-Z: case-insensitive, numeric, untitled last, ties in saved order', () => {
  const items = [
    item('u', null, 0),
    item('b2', 'card 10', 1),
    item('a', 'Card 2', 2),
    item('b1', 'CARD 10', 3),
    item('blank', '   ', 4),
    item('z', 'zebra', 5),
  ];
  assert.deepEqual(sortItemsForDisplay(items, 'az').map((i) => i.id), ['a', 'b2', 'b1', 'z', 'u', 'blank']);
});

test('Most Viewed: highest first, unviewed = 0, ties in saved order', () => {
  const items = [item('a', 'A', 0), item('b', 'B', 1), item('c', 'C', 2), item('d', 'D', 3)];
  const views = new Map([
    ['c', 5],
    ['a', 5],
    ['d', 12],
  ]);
  assert.deepEqual(sortItemsForDisplay(items, 'most_viewed', views).map((i) => i.id), ['d', 'a', 'c', 'b']);
  assert.deepEqual(sortItemsForDisplay(items, 'most_viewed').map((i) => i.id), ['a', 'b', 'c', 'd']);
});

const src = (s: Partial<FacetSource> & { item: FacetSource['item'] }): FacetSource => s;
const facets = (s: FacetSource) => [...facetsForItem(s)].sort();

test('sports cards: graded only from the grading company field', () => {
  assert.deepEqual(facets(src({ item: { item_type: 'sports_card', grading_company: 'PSA' } })), ['graded']);
  assert.deepEqual(facets(src({ item: { item_type: 'sports_card', grading_company: ' ' } })), []);
  assert.deepEqual(facets(src({ item: { item_type: 'sports_card', grading_company: null } })), []);
});

test('pokemon and trading cards: graded and exact first-edition values', () => {
  assert.deepEqual(
    facets(src({ item: { item_type: 'pokemon', grading_company: null }, pokemon: { edition: '1st Edition', grading_company: 'PSA' } })),
    ['first_edition', 'graded'],
  );
  assert.deepEqual(
    facets(src({ item: { item_type: 'pokemon', grading_company: null }, pokemon: { edition: 'Shadowless', grading_company: null } })),
    [],
  );
  assert.deepEqual(
    facets(src({ item: { item_type: 'trading_card', grading_company: null }, tradingCard: { edition: 'First Edition', grading_company: null } })),
    ['first_edition'],
  );
  assert.deepEqual(
    facets(src({ item: { item_type: 'trading_card', grading_company: null }, tradingCard: { edition: '1st Edition Holo variant', grading_company: null } })),
    [],
  );
});

test('comics: graded condition type, variant name, signed flag', () => {
  assert.deepEqual(
    facets(src({ item: { item_type: 'comic_book', grading_company: null }, comic: { condition_type: 'graded', variant_name: 'Virgin B', is_signed: true } })),
    ['autographed', 'graded', 'variant'],
  );
  assert.deepEqual(
    facets(src({ item: { item_type: 'comic_book', grading_company: null }, comic: { condition_type: 'raw', variant_name: null, is_signed: false } })),
    [],
  );
});

test('other: books edition/signature, toys graded/variants, other categories nothing', () => {
  const other = (o: Partial<NonNullable<FacetSource['other']>>) =>
    src({ item: { item_type: 'other', grading_company: null }, other: { category: null, edition: null, signature: null, graded: null, variants: null, ...o } });
  assert.deepEqual(facets(other({ category: 'books', edition: 'First Edition', signature: 'Inscribed' })), ['autographed', 'first_edition']);
  assert.deepEqual(facets(other({ category: 'books', edition: 'Later Edition', signature: 'Unsigned' })), []);
  assert.deepEqual(facets(other({ category: 'toys', graded: true, variants: ['Chase'] })), ['graded', 'variant']);
  assert.deepEqual(facets(other({ category: 'toys', graded: false, variants: [] })), []);
  assert.deepEqual(facets(other({ category: 'watches', edition: 'First Edition', graded: true })), []);
});

test('missing detail rows (not readable) produce no filters', () => {
  assert.deepEqual(facets(src({ item: { item_type: 'pokemon', grading_company: 'PSA' } })), []);
  assert.deepEqual(facets(src({ item: { item_type: 'figurine', grading_company: 'PSA' } })), []);
});

test('availableFacets lists only matching filters, in display order', () => {
  const map = new Map<string, Set<ItemFacet>>([
    ['a', new Set<ItemFacet>(['autographed'])],
    ['b', new Set<ItemFacet>(['graded'])],
    ['c', new Set<ItemFacet>()],
  ]);
  assert.deepEqual(availableFacets(['a', 'b', 'c'], map), ['graded', 'autographed']);
  assert.deepEqual(availableFacets(['c'], map), []);
  assert.deepEqual(availableFacets(['x'], map), []);
});

test('filterItemsByFacet keeps the incoming order; null clears the filter', () => {
  const map = new Map<string, Set<ItemFacet>>([
    ['a', new Set<ItemFacet>(['graded'])],
    ['c', new Set<ItemFacet>(['graded'])],
  ]);
  const items = [{ id: 'c' }, { id: 'b' }, { id: 'a' }];
  assert.deepEqual(filterItemsByFacet(items, 'graded', map).map((i) => i.id), ['c', 'a']);
  assert.deepEqual(filterItemsByFacet(items, null, map).map((i) => i.id), ['c', 'b', 'a']);
  assert.deepEqual(filterItemsByFacet(items, 'variant', map), []);
});

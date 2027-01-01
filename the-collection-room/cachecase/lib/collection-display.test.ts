import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  COLLECTION_DISPLAY_OPTIONS,
  COLLECTION_ITEM_FILTERS,
  itemsForDisplay,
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

type Item = {
  id: string;
  title: string | null;
  sort_order: number;
  is_favorite?: boolean;
  added_to_collection_at?: string | null;
};
const ids = (items: { id: string }[]) => items.map((i) => i.id);

test('item filters are exactly All, Newest, Favorites', () => {
  assert.deepEqual(
    COLLECTION_ITEM_FILTERS.map((f) => f.label),
    ['All', 'Newest', 'Favorites'],
  );
});

test('All keeps the display mode order and never mutates the input', () => {
  const items: Item[] = [
    { id: 'b', title: 'Zed', sort_order: 1 },
    { id: 'a', title: 'Alpha', sort_order: 2 },
  ];
  const snapshot = JSON.stringify(items);
  assert.deepEqual(ids(itemsForDisplay(items, 'all', 'feature')), ['b', 'a']);
  assert.deepEqual(ids(itemsForDisplay(items, 'all', 'az')), ['a', 'b']);
  assert.equal(JSON.stringify(items), snapshot);
});

test('Newest: latest placement first, whatever the mode; undated last; ties in saved order', () => {
  const items: Item[] = [
    { id: 'old', title: 'A', sort_order: 0, added_to_collection_at: '2026-01-01T00:00:00Z' },
    { id: 'new', title: 'B', sort_order: 3, added_to_collection_at: '2026-12-30T10:00:00Z' },
    { id: 'undated', title: 'C', sort_order: 1, added_to_collection_at: null },
    { id: 'tie2', title: 'D', sort_order: 5, added_to_collection_at: '2026-06-01T00:00:00Z' },
    { id: 'tie1', title: 'E', sort_order: 4, added_to_collection_at: '2026-06-01T00:00:00Z' },
  ];
  for (const mode of ['feature', 'az', 'most_viewed'] as const) {
    assert.deepEqual(ids(itemsForDisplay(items, 'newest', mode)), ['new', 'tie1', 'tie2', 'old', 'undated']);
  }
});

test('Favorites: only Favorites, in the display mode order; none gives an empty list', () => {
  const items: Item[] = [
    { id: 'c', title: 'Charlie', sort_order: 0, is_favorite: true },
    { id: 'b', title: 'Bravo', sort_order: 1 },
    { id: 'a', title: 'Alpha', sort_order: 2, is_favorite: true },
  ];
  assert.deepEqual(ids(itemsForDisplay(items, 'favorites', 'feature')), ['c', 'a']);
  assert.deepEqual(ids(itemsForDisplay(items, 'favorites', 'az')), ['a', 'c']);
  const views = new Map([['a', 9], ['c', 1]]);
  assert.deepEqual(ids(itemsForDisplay(items, 'favorites', 'most_viewed', views)), ['a', 'c']);
  assert.deepEqual(itemsForDisplay([{ id: 'x', title: null, sort_order: 0 }], 'favorites', 'feature'), []);
});

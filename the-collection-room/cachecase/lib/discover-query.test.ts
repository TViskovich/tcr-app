// Run: node --test lib/discover-query.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  advanceExploreCursor,
  appendUniqueById,
  exploreBounds,
  ilikeAnyFilter,
  sanitizeSearchTerm,
  SEARCH_FILTERS,
  startExploreCursor,
  yearFromTerm,
} from './discover-query.ts';

test('search filters are All | Items | Collectors | Collections', () => {
  assert.deepEqual(
    SEARCH_FILTERS.map((f) => f.label),
    ['All', 'Items', 'Collectors', 'Collections'],
  );
});

test('a search term can never add a filter or a wildcard', () => {
  assert.equal(sanitizeSearchTerm('  Michael   Jordan '), 'Michael Jordan');
  assert.equal(sanitizeSearchTerm('a,user_id.eq.x'), 'a user id.eq.x');
  assert.equal(sanitizeSearchTerm('100%'), '100');
  assert.equal(sanitizeSearchTerm('(PSA) "10"'), 'PSA 10');
  assert.equal(sanitizeSearchTerm('a\\b*c:d'), 'a b c d');
  assert.equal(sanitizeSearchTerm(' %_* '), '');
  assert.equal(sanitizeSearchTerm('x'.repeat(200)).length, 80);
});

test('ilike filter covers each column', () => {
  assert.equal(ilikeAnyFilter(['title', 'player'], 'Jordan'), 'title.ilike.%Jordan%,player.ilike.%Jordan%');
});

test('a four-digit year term also matches the year column', () => {
  assert.equal(yearFromTerm('1986'), 1986);
  assert.equal(yearFromTerm('86'), null);
  assert.equal(yearFromTerm('9999'), null);
  assert.equal(yearFromTerm('1986 Fleer'), null);
});

// A simulated table of visible ids, paged the way lib/discover-search.ts
// queries it (order by id ascending, keyset bounds).
function page(all: string[], bounds: { gt: string | null; lte: string | null }, size: number) {
  return all
    .filter((id) => (bounds.gt === null || id > bounds.gt) && (bounds.lte === null || id <= bounds.lte))
    .sort()
    .slice(0, size);
}

function drain(all: string[], seed: string, size: number) {
  let cursor = startExploreCursor(seed);
  const shown: string[] = [];
  let pages = 0;
  while (!cursor.done && pages < 100) {
    const ids = page(all, exploreBounds(cursor), size);
    shown.push(...ids);
    cursor = advanceExploreCursor(cursor, ids, size);
    pages++;
  }
  return shown;
}

const ids = Array.from({ length: 23 }, (_, i) => `${(i * 7919 % 97).toString(16).padStart(2, '0')}-${i}`);

test('explore covers every item exactly once, starting after the seed and wrapping', () => {
  const shown = drain(ids, '40', 5);
  assert.equal(shown.length, ids.length);
  assert.equal(new Set(shown).size, ids.length);
  const sorted = [...ids].sort();
  const after = sorted.filter((id) => id > '40');
  assert.deepEqual(shown.slice(0, after.length), after);
});

test('the same seed gives the same order (stable while scrolling); another seed starts elsewhere', () => {
  assert.deepEqual(drain(ids, '40', 5), drain(ids, '40', 7));
  assert.notDeepEqual(drain(ids, '40', 5)[0], drain(ids, 'a0', 5)[0]);
});

test('edge seeds and an exact page multiple still finish without duplicates', () => {
  for (const seed of ['00', 'ff', ids[3]]) {
    for (const size of [1, ids.length, 50]) {
      const shown = drain(ids, seed, size);
      assert.equal(new Set(shown).size, ids.length, `seed ${seed} size ${size}`);
    }
  }
  assert.deepEqual(drain([], '40', 5), []);
});

test('appending a page never duplicates an item', () => {
  const merged = appendUniqueById([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }, { id: 'c' }]);
  assert.deepEqual(
    merged.map((r) => r.id),
    ['a', 'b', 'c'],
  );
});

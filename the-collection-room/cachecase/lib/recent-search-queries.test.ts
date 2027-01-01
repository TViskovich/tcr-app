import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RecentsStorage } from './account-recents.ts';
import {
  createRecentSearchQueries,
  MAX_RECENT_QUERIES,
  normalizeSearchQuery,
  recentQueryKey,
} from './recent-search-queries.ts';

function fakeStorage() {
  const data = new Map<string, string>();
  const storage: RecentsStorage = {
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => {
      data.set(k, v);
    },
    removeItem: async (k) => {
      data.delete(k);
    },
  };
  return { data, storage };
}

test('queries are trimmed and their spacing collapsed', () => {
  assert.equal(normalizeSearchQuery('  michael   jordan \n'), 'michael jordan');
  assert.equal(normalizeSearchQuery('   '), '');
});

test('equivalent phrases share a key', () => {
  assert.equal(recentQueryKey('Michael  Jordan'), recentQueryKey(' michael jordan'));
  assert.notEqual(recentQueryKey('jordan'), recentQueryKey('jordan 23'));
});

test('most recent first; a repeat moves to the top with its latest spelling', async () => {
  const store = createRecentSearchQueries(fakeStorage().storage);
  await store.record('a', 'pikachu');
  await store.record('a', 'Jordan');
  await store.record('a', 'charizard');
  await store.record('a', 'jordan');
  assert.deepEqual(await store.load('a'), ['jordan', 'charizard', 'pikachu']);
});

test('capped at the Recent list size', async () => {
  const store = createRecentSearchQueries(fakeStorage().storage);
  for (let i = 0; i < MAX_RECENT_QUERIES + 5; i += 1) await store.record('a', `q${i}`);
  const list = await store.load('a');
  assert.equal(list.length, MAX_RECENT_QUERIES);
  assert.equal(list[0], `q${MAX_RECENT_QUERIES + 4}`);
});

test('each account has its own history', async () => {
  const { storage } = fakeStorage();
  const store = createRecentSearchQueries(storage);
  await store.record('a', 'pikachu');
  await store.record('b', 'jordan');
  store.clearMemory();
  assert.deepEqual(await store.load('a'), ['pikachu']);
  assert.deepEqual(await store.load('b'), ['jordan']);
});

test('clear empties only that account', async () => {
  const store = createRecentSearchQueries(fakeStorage().storage);
  await store.record('a', 'pikachu');
  await store.record('b', 'jordan');
  await store.clear('a');
  assert.deepEqual(await store.load('a'), []);
  assert.deepEqual(await store.load('b'), ['jordan']);
});

test('stored junk (non-strings, blanks) is ignored', async () => {
  const { data, storage } = fakeStorage();
  data.set('cachecase:recent-search-queries:v1:a', JSON.stringify(['jordan', 7, '  ', { q: 'x' }, 'pikachu']));
  const store = createRecentSearchQueries(storage);
  assert.deepEqual(await store.load('a'), ['jordan', 'pikachu']);
});

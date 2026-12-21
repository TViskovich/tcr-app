/// <reference types="node" />
// The own-profile cache (lib/own-profile-cache.ts) on a cold launch: what was
// saved on the device by an earlier app session is shown immediately but is
// never trusted as fresh, so Profile always revalidates it against the
// server. Only what THIS session wrote, after a real load, can skip a refresh.
// AsyncStorage is backed by an in-memory map here.
// Run: node --test lib/own-profile-cache.test.ts
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  invalidateOwnProfileCache,
  OWN_PROFILE_CACHE_FRESHNESS_MS,
  peekOwnProfileCacheSync,
  purgeOwnProfileCache,
  readOwnProfileCache,
  writeOwnProfileCache,
  type OwnProfileCachePayload,
} from './own-profile-cache.ts';
import { focusRefreshPlan } from './own-profile-refresh.ts';

const device = new Map<string, string>();
const storage = AsyncStorage as unknown as Record<'getItem' | 'setItem' | 'removeItem', (...a: string[]) => Promise<unknown>>;
storage.getItem = async (key) => device.get(key) ?? null;
storage.setItem = async (key, value) => void device.set(key, value);
storage.removeItem = async (key) => void device.delete(key);
beforeEach(() => device.clear());

const key = (userId: string) => `profile-v2-cache:v1:${userId}`;
// A Profile snapshot whose card share still holds a card from an account
// that has since been deleted (the server no longer has it).
const payload = (cardTitle: string): OwnProfileCachePayload =>
  ({
    profile: { id: 'p' },
    stats: {},
    grailSlots: [],
    folders: [],
    folderItemCounts: {},
    folderPreviewEntries: {},
    items: [],
    posts: [{ id: 'share-1', post_type: 'card_share', cards: [{ title: cardTitle }] }],
  }) as unknown as OwnProfileCachePayload;
// What an earlier app session left on the device, `ageMs` ago.
const savedByEarlierSession = (userId: string, ageMs: number, cardTitle = 'Gone Card') =>
  device.set(key(userId), JSON.stringify({ v: 1, cachedAt: Date.now() - ageMs, payload: payload(cardTitle) }));
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('cold launch: a copy saved 5 s ago by an earlier session is shown, but not fresh', async () => {
  savedByEarlierSession('cold-1', 5_000);
  const restored = await readOwnProfileCache('cold-1');
  assert.ok(restored, 'the saved copy is still available to paint immediately (offline too)');
  assert.equal(JSON.stringify(restored.payload.posts).includes('Gone Card'), true);
  assert.equal(restored.fresh, false);
  assert.equal(peekOwnProfileCacheSync('cold-1')?.fresh, false);
  // So Profile's first focus reloads everything from the server.
  assert.equal(focusRefreshPlan({ isOwnProfile: true, cacheFresh: peekOwnProfileCacheSync('cold-1')!.fresh, postsDirty: false }), 'full');
});

test('after this session writes what the server returned, the old card is gone and the cache is fresh', async () => {
  savedByEarlierSession('cold-2', 5_000);
  await readOwnProfileCache('cold-2');
  await writeOwnProfileCache('cold-2', payload('Stay Card'));
  const now = peekOwnProfileCacheSync('cold-2');
  assert.equal(now?.fresh, true);
  assert.equal(JSON.stringify(now?.payload.posts).includes('Gone Card'), false);
  // Persisted too, so the NEXT cold launch paints the corrected copy.
  assert.equal(device.get(key('cold-2'))?.includes('Gone Card'), false);
});

test('a copy this session wrote stops being fresh after the window', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  await writeOwnProfileCache('window-1', payload('Stay Card'));
  assert.equal(peekOwnProfileCacheSync('window-1')?.fresh, true);
  t.mock.timers.tick(OWN_PROFILE_CACHE_FRESHNESS_MS);
  assert.equal(peekOwnProfileCacheSync('window-1')?.fresh, false);
});

test('invalidation still makes a session-written copy stale', async () => {
  await writeOwnProfileCache('inval-1', payload('Stay Card'));
  invalidateOwnProfileCache('inval-1');
  assert.equal(peekOwnProfileCacheSync('inval-1')?.fresh, false);
  await flush();
});

test('after sign-out (purge) a restored copy is unverified again', async () => {
  await writeOwnProfileCache('purge-1', payload('Stay Card'));
  await purgeOwnProfileCache('purge-1');
  assert.equal(peekOwnProfileCacheSync('purge-1'), null);
  savedByEarlierSession('purge-1', 1_000);
  assert.equal((await readOwnProfileCache('purge-1'))?.fresh, false);
});

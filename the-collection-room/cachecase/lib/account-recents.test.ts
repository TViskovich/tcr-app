import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createAccountRecents, type RecentsStorage } from './account-recents.ts';

type Entry = { kind: string; id: string; label: string };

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

function makeStore(storage: RecentsStorage, max = 3) {
  return createAccountRecents<Entry>({
    prefix: 'test:recents:v1',
    max,
    isEntry: (v): v is Entry =>
      !!v && typeof v === 'object' && typeof (v as Entry).id === 'string' && typeof (v as Entry).kind === 'string',
    keyOf: (e) => `${e.kind}:${e.id}`,
    storage,
  });
}

const e = (kind: string, id: string, label = id): Entry => ({ kind, id, label });
const flush = () => new Promise((r) => setTimeout(r, 0));

test('most recent first, no duplicates, capped', async () => {
  const store = makeStore(fakeStorage().storage);
  await store.record('a', e('item', '1'));
  await store.record('a', e('collector', '1'));
  await store.record('a', e('item', '2'));
  await store.record('a', e('item', '1', 'renamed'));
  assert.deepEqual(
    (await store.load('a')).map((x) => `${x.kind}:${x.id}:${x.label}`),
    ['item:1:renamed', 'item:2:2', 'collector:1:1'],
  );
  await store.record('a', e('collection', '9'));
  assert.deepEqual(
    (await store.load('a')).map((x) => `${x.kind}:${x.id}`),
    ['collection:9', 'item:1', 'item:2'],
  );
});

test('each account has its own list, also after the memory is cleared', async () => {
  const { data, storage } = fakeStorage();
  const store = makeStore(storage);
  await store.record('a', e('item', '1'));
  await store.record('b', e('item', '2'));
  await flush();
  assert.deepEqual([...data.keys()].sort(), ['test:recents:v1:a', 'test:recents:v1:b']);
  store.clearMemory();
  assert.deepEqual((await store.load('a')).map((x) => x.id), ['1']);
  assert.deepEqual((await store.load('b')).map((x) => x.id), ['2']);
  assert.deepEqual(await store.load('c'), []);
});

test('remove one, clear all', async () => {
  const { data, storage } = fakeStorage();
  const store = makeStore(storage);
  await store.record('a', e('item', '1'));
  await store.record('a', e('item', '2'));
  await store.remove('a', 'item:1');
  assert.deepEqual((await store.load('a')).map((x) => x.id), ['2']);
  await store.clear('a');
  assert.deepEqual(await store.load('a'), []);
  assert.equal(data.has('test:recents:v1:a'), false);
  store.clearMemory();
  assert.deepEqual(await store.load('a'), []);
});

test('reconcile drops checked entries the server no longer returns and refreshes the rest', async () => {
  const store = makeStore(fakeStorage().storage, 5);
  await store.record('a', e('item', '1'));
  await store.record('a', e('item', '2'));
  await store.record('a', e('collector', '3'));
  // Recorded after the check started: never checked, so kept.
  await store.record('a', e('item', '4'));
  await store.reconcile(
    'a',
    new Set(['item:1', 'item:2', 'collector:3']),
    new Map([['item:2', e('item', '2', 'fresh')]]),
  );
  assert.deepEqual(
    (await store.load('a')).map((x) => `${x.kind}:${x.id}:${x.label}`),
    ['item:4:4', 'item:2:fresh'],
  );
});

test('bad stored data is ignored; listeners hear changes', async () => {
  const { data, storage } = fakeStorage();
  data.set('test:recents:v1:a', JSON.stringify([{ nope: 1 }, e('item', '1')]));
  data.set('test:recents:v1:b', '{not json');
  const store = makeStore(storage);
  assert.deepEqual((await store.load('a')).map((x) => x.id), ['1']);
  assert.deepEqual(await store.load('b'), []);
  let calls = 0;
  const unsubscribe = store.subscribe(() => calls++);
  await store.record('a', e('item', '2'));
  await store.record('a', e('item', '2')); // unchanged: no notification
  unsubscribe();
  await store.record('a', e('item', '3'));
  assert.equal(calls, 1);
});

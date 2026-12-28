/// <reference types="node" />
// Unit tests for lib/folder-order.ts. Run: node --test lib/folder-order.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withSavedFolderOrder } from './folder-order.ts';

const a = { id: 'a' };
const b = { id: 'b' };
const c = { id: 'c' };

test('shows the saved order for the list it was based on', () => {
  const loaded = [a, b, c];
  assert.deepEqual(withSavedFolderOrder(loaded, { ids: ['c', 'a', 'b'], from: loaded }), [c, a, b]);
});

test('first to last and last to first', () => {
  const loaded = [a, b, c];
  assert.deepEqual(withSavedFolderOrder(loaded, { ids: ['b', 'c', 'a'], from: loaded }), [b, c, a]);
  assert.deepEqual(withSavedFolderOrder(loaded, { ids: ['c', 'a', 'b'], from: loaded }), [c, a, b]);
});

test('a newer load replaces it (server wins)', () => {
  const before = [a, b, c];
  const reloaded = [b, a, c];
  assert.equal(withSavedFolderOrder(reloaded, { ids: ['c', 'a', 'b'], from: before }), reloaded);
});

test('no saved order: the loaded list as is', () => {
  const loaded = [a, b];
  assert.equal(withSavedFolderOrder(loaded, null), loaded);
});

test('ids the save did not list keep their place after the ranked ones', () => {
  const loaded = [a, b, c];
  assert.deepEqual(withSavedFolderOrder(loaded, { ids: ['b', 'a'], from: loaded }), [b, a, c]);
});

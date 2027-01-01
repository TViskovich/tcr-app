/// <reference types="node" />
// Unit tests for lib/collection-membership-rules.ts.
// Run: node --test lib/collection-membership-rules.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  countPlacementsByFolder,
  folderVisibleToOthers,
  itemsOnlyInOneCollection,
  itemVisibleToOthers,
  membershipErrorMessage,
  placedItem,
  privacyNoteForAdd,
  type FolderPrivacy,
} from './collection-membership-rules.ts';

const folders = new Map<string, FolderPrivacy>([
  ['pub', { id: 'pub', is_public: true, parent_folder_id: null }],
  ['priv', { id: 'priv', is_public: false, parent_folder_id: null }],
  ['pubUnderPriv', { id: 'pubUnderPriv', is_public: true, parent_folder_id: 'priv' }],
  ['pubUnderPub', { id: 'pubUnderPub', is_public: true, parent_folder_id: 'pub' }],
]);

test('placedItem uses the collection position as sort_order and keeps everything else', () => {
  const item = { id: 'i', folder_id: 'home', sort_order: 7, title: 't' };
  assert.deepEqual(placedItem({ sort_order: 2, item }), { id: 'i', folder_id: 'home', sort_order: 2, title: 't' });
  assert.deepEqual(placedItem({ sort_order: 2, created_at: '2026-12-31T10:00:00Z', item }), {
    id: 'i',
    folder_id: 'home',
    sort_order: 2,
    title: 't',
    added_to_collection_at: '2026-12-31T10:00:00Z',
  });
  assert.equal(item.sort_order, 7, 'the source row is not mutated');
});

test('countPlacementsByFolder counts each placement row', () => {
  assert.deepEqual(countPlacementsByFolder([{ folder_id: 'a' }, { folder_id: 'b' }, { folder_id: 'a' }]), { a: 2, b: 1 });
  assert.deepEqual(countPlacementsByFolder([]), {});
});

test('a collection is visible to others only if it and every parent are public', () => {
  assert.equal(folderVisibleToOthers('pub', folders), true);
  assert.equal(folderVisibleToOthers('pubUnderPub', folders), true);
  assert.equal(folderVisibleToOthers('priv', folders), false);
  assert.equal(folderVisibleToOthers('pubUnderPriv', folders), false);
  assert.equal(folderVisibleToOthers('missing', folders), false);
});

test('a parent cycle is treated as not public instead of looping', () => {
  const cyclic = new Map<string, FolderPrivacy>([
    ['a', { id: 'a', is_public: true, parent_folder_id: 'b' }],
    ['b', { id: 'b', is_public: true, parent_folder_id: 'a' }],
  ]);
  assert.equal(folderVisibleToOthers('a', cyclic), false);
});

test('an item is visible to others only if it and its home are public', () => {
  assert.equal(itemVisibleToOthers({ id: 'i', is_public: true, folder_id: 'pub' }, folders), true);
  assert.equal(itemVisibleToOthers({ id: 'i', is_public: false, folder_id: 'pub' }, folders), false);
  assert.equal(itemVisibleToOthers({ id: 'i', is_public: true, folder_id: 'pubUnderPriv' }, folders), false);
});

test('privacy note only when private items go into a public collection', () => {
  const visible = { id: 'v', is_public: true, folder_id: 'pub' };
  const hiddenByHome = { id: 'h', is_public: true, folder_id: 'priv' };
  const hiddenItem = { id: 'p', is_public: false, folder_id: 'pub' };
  assert.equal(privacyNoteForAdd([visible], ['pubUnderPub'], folders), null, 'nothing to explain');
  assert.equal(privacyNoteForAdd([hiddenByHome], ['priv'], folders), null, 'private target: nothing to explain');
  assert.match(privacyNoteForAdd([hiddenByHome], ['priv', 'pub'], folders) ?? '', /^This item will stay private/);
  assert.match(privacyNoteForAdd([visible, hiddenItem], ['pub'], folders) ?? '', /^1 of these items will stay private/);
  assert.match(privacyNoteForAdd([hiddenItem, hiddenByHome], ['pub'], folders) ?? '', /^These items will stay private/);
});

test('items in only one collection cannot be removed from it', () => {
  const counts = new Map([['a', 1], ['b', 2], ['c', 3]]);
  assert.deepEqual(itemsOnlyInOneCollection(['a', 'b', 'c', 'unknown'], counts), ['a', 'unknown']);
});

test('refusals map to collector-facing text', () => {
  assert.match(membershipErrorMessage({ message: 'last_collection' }), /at least one collection/);
  assert.match(membershipErrorMessage({ message: 'content_unavailable', code: '42501' }), /isn’t available/);
  assert.match(membershipErrorMessage({ message: 'One or more items are invalid or not yours' }), /Refresh and try again/);
  assert.match(membershipErrorMessage({ message: 'boom' }), /Something went wrong/);
  assert.match(membershipErrorMessage(null), /Something went wrong/);
});

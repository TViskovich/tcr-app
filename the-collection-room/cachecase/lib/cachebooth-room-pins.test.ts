/// <reference types="node" />
// Unit tests for the Chat Rooms hub's pinning helpers.
// Run: node --test lib/cachebooth-room-pins.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pinnedRooms, setRoomPinned, togglePinnedRoom } from './cachebooth-room-pins.ts';

const rooms = [{ id: 'cachecase' }, { id: 'b' }, { id: 'c' }];

test('togglePinnedRoom pins, then unpins, without mutating the input', () => {
  const none = new Set<string>();
  const pinned = togglePinnedRoom(none, 'cachecase');
  assert.deepEqual([...pinned], ['cachecase']);
  assert.equal(none.size, 0);
  const unpinned = togglePinnedRoom(pinned, 'cachecase');
  assert.equal(unpinned.size, 0);
  assert.deepEqual([...pinned], ['cachecase']);
});

test('pinnedRooms keeps the rooms list order and ignores unknown ids', () => {
  const pinned = new Set(['c', 'cachecase', 'gone']);
  assert.deepEqual(
    pinnedRooms(rooms, pinned).map((r) => r.id),
    ['cachecase', 'c'],
  );
});

test('pinnedRooms is empty when nothing is pinned', () => {
  assert.deepEqual(pinnedRooms(rooms, new Set()), []);
});

test('setRoomPinned sets the given state without mutating the input', () => {
  const none = new Set<string>();
  const pinned = setRoomPinned(none, 'b', true);
  assert.deepEqual([...pinned], ['b']);
  assert.equal(none.size, 0);
  // Already in that state: the same set comes back.
  assert.equal(setRoomPinned(pinned, 'b', true), pinned);
  assert.equal(setRoomPinned(pinned, 'b', false).size, 0);
  assert.deepEqual([...pinned], ['b']);
});

/// <reference types="node" />
// Unit tests for the CacheBooth chat room's local message helpers.
// Run: node --test lib/cachebooth-room-messages.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createLocalMessage,
  formatMessageTimestamp,
  MESSAGE_GROUP_WINDOW_MS,
  prepareMessageBody,
  ROOM_MESSAGE_MAX_LENGTH,
  sampleRoomMessages,
  startsGroup,
  type RoomMessage,
} from './cachebooth-room-messages.ts';

const NOW = new Date(2026, 11, 13, 16, 30, 0);
const author = { id: 'user-1', name: 'Ana Archer', avatarUrl: 'https://example.test/a.png' };

function message(overrides: Partial<RoomMessage>): RoomMessage {
  return {
    id: 'm',
    roomId: 'cachecase',
    authorId: 'a',
    authorName: 'A',
    avatarUrl: null,
    isAdmin: false,
    createdAt: NOW.toISOString(),
    body: 'hi',
    ...overrides,
  };
}

test('prepareMessageBody rejects empty and whitespace-only text', () => {
  assert.equal(prepareMessageBody(''), null);
  assert.equal(prepareMessageBody('   '), null);
  assert.equal(prepareMessageBody('\n\n \t\n'), null);
});

test('prepareMessageBody trims the ends but keeps inner line breaks', () => {
  assert.equal(prepareMessageBody('  hello\n\nthere \n'), 'hello\n\nthere');
});

test('prepareMessageBody caps the length', () => {
  assert.equal(prepareMessageBody('x'.repeat(ROOM_MESSAGE_MAX_LENGTH + 50))?.length, ROOM_MESSAGE_MAX_LENGTH);
});

test('createLocalMessage builds a non-admin, non-sample message from the author', () => {
  const msg = createLocalMessage({ roomId: 'cachecase', author, text: ' Hello room ', now: NOW, sequence: 3 });
  assert.ok(msg);
  assert.equal(msg.body, 'Hello room');
  assert.equal(msg.authorId, 'user-1');
  assert.equal(msg.authorName, 'Ana Archer');
  assert.equal(msg.avatarUrl, author.avatarUrl);
  assert.equal(msg.roomId, 'cachecase');
  assert.equal(msg.isAdmin, false);
  assert.equal(msg.sample, undefined);
  assert.equal(msg.createdAt, NOW.toISOString());
});

test('createLocalMessage returns null for an empty draft', () => {
  assert.equal(createLocalMessage({ roomId: 'cachecase', author, text: '  \n ', now: NOW, sequence: 1 }), null);
});

test('createLocalMessage gives successive sends distinct ids', () => {
  const a = createLocalMessage({ roomId: 'cachecase', author, text: 'a', now: NOW, sequence: 1 });
  const b = createLocalMessage({ roomId: 'cachecase', author, text: 'b', now: NOW, sequence: 2 });
  assert.notEqual(a?.id, b?.id);
});

test('startsGroup: first message, new author, or a long gap starts a group', () => {
  const first = message({ authorId: 'a', createdAt: new Date(NOW.getTime()).toISOString() });
  const sameSoon = message({ authorId: 'a', createdAt: new Date(NOW.getTime() + 60_000).toISOString() });
  const other = message({ authorId: 'b', createdAt: new Date(NOW.getTime() + 60_000).toISOString() });
  const sameLate = message({
    authorId: 'a',
    createdAt: new Date(NOW.getTime() + MESSAGE_GROUP_WINDOW_MS + 1).toISOString(),
  });
  assert.equal(startsGroup(undefined, first), true);
  assert.equal(startsGroup(first, sameSoon), false);
  assert.equal(startsGroup(first, other), true);
  assert.equal(startsGroup(first, sameLate), true);
});

test('formatMessageTimestamp labels today, yesterday and older dates', () => {
  const time = () => '4:31 PM';
  assert.equal(formatMessageTimestamp(new Date(2026, 11, 13, 9, 0).toISOString(), NOW, time), 'Today at 4:31 PM');
  assert.equal(formatMessageTimestamp(new Date(2026, 11, 12, 23, 0).toISOString(), NOW, time), 'Yesterday at 4:31 PM');
  assert.equal(formatMessageTimestamp(new Date(2026, 10, 2, 8, 0).toISOString(), NOW, time), '11/2/2026 4:31 PM');
});

test('sampleRoomMessages: CacheCase fixtures are marked, chronological and in the past', () => {
  const samples = sampleRoomMessages('cachecase', NOW);
  assert.ok(samples.length > 0);
  for (const s of samples) {
    assert.equal(s.sample, true);
    assert.equal(s.roomId, 'cachecase');
    assert.ok(s.id.startsWith('sample-'));
    assert.ok(Date.parse(s.createdAt) < NOW.getTime());
  }
  const times = samples.map((s) => Date.parse(s.createdAt));
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  assert.ok(samples.some((s) => s.isAdmin));
  assert.ok(samples.some((s) => s.body.includes('\n')));
});

test('sampleRoomMessages: other rooms have no fixtures', () => {
  assert.deepEqual(sampleRoomMessages('unknown-room', NOW), []);
});

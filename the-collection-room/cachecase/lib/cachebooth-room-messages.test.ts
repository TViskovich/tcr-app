/// <reference types="node" />
// Unit tests for the CacheBooth chat room message model and state helpers.
// Run: node --test lib/cachebooth-room-messages.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  compareMessages,
  formatMessageTimestamp,
  MESSAGE_GROUP_WINDOW_MS,
  mergeMessages,
  mergeNewestPage,
  mergeWindow,
  olderPageCursor,
  pendingInPage,
  prepareMessageBody,
  removeMessage,
  ROOM_MESSAGE_MAX_LENGTH,
  roomMessageFromRow,
  roomMessagesFromRows,
  startsGroup,
  timeKey,
  type RoomMessage,
  type RoomMessageRow,
} from './cachebooth-room-messages.ts';

const NOW = new Date(2026, 11, 13, 16, 30, 0);

function message(overrides: Partial<RoomMessage>): RoomMessage {
  return {
    id: 'm',
    roomId: 'room-1',
    authorId: 'a',
    authorName: 'A',
    authorUsername: 'a',
    avatarUrl: null,
    badge: null,
    createdAt: NOW.toISOString(),
    body: 'hi',
    clientNonce: null,
    moderation: null,
    ...overrides,
  };
}

// Message n, n seconds after a base time (ids sort with n).
function at(n: number, overrides: Partial<RoomMessage> = {}): RoomMessage {
  const id = `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
  return message({ id, createdAt: new Date(Date.UTC(2026, 11, 13, 12, 0, n)).toISOString(), body: `m${n}`, ...overrides });
}

function row(overrides: Partial<RoomMessageRow>): RoomMessageRow {
  return {
    id: 'r1',
    room_id: 'room-1',
    sender_id: 'user-1',
    body: 'Hello',
    created_at: '2026-12-13T20:00:00.123456+00:00',
    sender_username: 'ana',
    sender_display_name: 'Ana Archer',
    sender_avatar_url: 'https://example.test/a.png',
    sender_badge: null,
    ...overrides,
  };
}

const ids = (list: readonly RoomMessage[]) => list.map((m) => m.body);

test('prepareMessageBody rejects empty and whitespace-only text', () => {
  assert.equal(prepareMessageBody(''), null);
  assert.equal(prepareMessageBody('   '), null);
  assert.equal(prepareMessageBody('\n\n \t\n'), null);
});

test('prepareMessageBody trims the ends but keeps inner line breaks', () => {
  assert.equal(prepareMessageBody('  hello\n\nthere \n'), 'hello\n\nthere');
});

test('prepareMessageBody refuses over-long text instead of cutting it', () => {
  assert.equal(prepareMessageBody('x'.repeat(ROOM_MESSAGE_MAX_LENGTH))?.length, ROOM_MESSAGE_MAX_LENGTH);
  assert.equal(prepareMessageBody('x'.repeat(ROOM_MESSAGE_MAX_LENGTH + 1)), null);
});

test('roomMessageFromRow maps the RPC row; display name, then @username, then Collector', () => {
  const m = roomMessageFromRow(row({}));
  assert.ok(m);
  assert.equal(m.id, 'r1');
  assert.equal(m.authorId, 'user-1');
  assert.equal(m.authorName, 'Ana Archer');
  assert.equal(m.authorUsername, 'ana');
  assert.equal(m.avatarUrl, 'https://example.test/a.png');
  assert.equal(m.badge, null);
  assert.equal(m.createdAt, '2026-12-13T20:00:00.123456+00:00');
  // Send rows carry no my_* columns.
  assert.equal(m.clientNonce, null);
  assert.equal(m.moderation, null);
  assert.equal(roomMessageFromRow(row({ sender_display_name: '  ' }))?.authorName, '@ana');
  assert.equal(roomMessageFromRow(row({ sender_display_name: null, sender_username: null }))?.authorName, 'Collector');
});

test('roomMessageFromRow keeps only room-role badges and refuses deleted rows', () => {
  assert.equal(roomMessageFromRow(row({ sender_badge: 'admin' }))?.badge, 'admin');
  assert.equal(roomMessageFromRow(row({ sender_badge: 'moderator' }))?.badge, 'moderator');
  assert.equal(roomMessageFromRow(row({ sender_badge: 'global_admin' }))?.badge, null);
  assert.equal(roomMessageFromRow(row({ body: null })), null);
  assert.deepEqual(roomMessagesFromRows([row({ id: 'x', body: null }), row({ id: 'y' })]).map((m) => m.id), ['y']);
  assert.deepEqual(roomMessagesFromRows(null), []);
});

test('roomMessageFromRow keeps the caller-only nonce and moderation state', () => {
  const m = roomMessageFromRow(row({ my_client_nonce: 'nonce-1', my_moderation_state: 'hidden' }));
  assert.equal(m?.clientNonce, 'nonce-1');
  assert.equal(m?.moderation, 'hidden');
  assert.equal(roomMessageFromRow(row({ my_moderation_state: 'removed' }))?.moderation, 'removed');
  assert.equal(roomMessageFromRow(row({ my_moderation_state: 'something_else' }))?.moderation, null);
});

test('timeKey keeps microseconds that Date.parse drops', () => {
  const a = '2026-12-13T20:00:00.123456+00:00';
  const b = '2026-12-13T20:00:00.123789+00:00';
  assert.equal(Date.parse(a), Date.parse(b));
  assert.ok(timeKey(a) < timeKey(b));
  assert.equal(timeKey('2026-12-13T20:00:00Z'), Date.parse('2026-12-13T20:00:00Z') * 1000);
});

test('compareMessages orders by (created_at, id) like the server', () => {
  const t = '2026-12-13T20:00:00.000001+00:00';
  assert.ok(compareMessages({ id: 'b', createdAt: t }, { id: 'a', createdAt: t }) > 0);
  assert.ok(compareMessages(at(1), at(2)) < 0);
  assert.equal(compareMessages(at(3), at(3)), 0);
});

test('mergeMessages deduplicates by id and sorts oldest first', () => {
  const merged = mergeMessages([at(3), at(1)], [at(2), at(3, { body: 'm3 again' })]);
  assert.deepEqual(ids(merged), ['m1', 'm2', 'm3 again']);
});

test('mergeWindow: authoritative for its range; drops what is gone there', () => {
  const existing = [at(1), at(2), at(3), at(4), at(5)];
  const r = mergeWindow(existing, [at(5), at(2), at(3)], true, true);
  assert.deepEqual(ids(r.messages), ['m1', 'm2', 'm3', 'm5'], 'm4 (hidden or deleted) is dropped; m1, older than the window, stays');
});

test('mergeWindow: older rows loaded meanwhile are kept when the window was complete', () => {
  const existing = [at(1), at(2), at(3), at(4)];
  const r = mergeWindow(existing, [at(3), at(4)], true, true);
  assert.deepEqual(ids(r.messages), ['m1', 'm2', 'm3', 'm4']);
  assert.equal(r.keptOlder, true);
  assert.equal(mergeWindow(existing, [at(3), at(4)], false, true).keptOlder, false, 'no more history: nothing older to keep');
});

test('mergeWindow: past the page budget, unchecked older rows are dropped, never shown stale', () => {
  // m2 was hidden by a moderator, but it lies beyond what the window could
  // re-read: it must not stay on screen.
  const existing = [at(1), at(2), at(3), at(4)];
  const r = mergeWindow(existing, [at(3), at(4)], true, false);
  assert.deepEqual(ids(r.messages), ['m3', 'm4']);
  assert.equal(r.keptOlder, false, 'the window\'s own hasOlder stands, so older pages load again on scroll');
});

test('mergeNewestPage: a short page is the whole history and drops what is gone', () => {
  const existing = [at(1), at(2), at(3)];
  // m2 was deleted (or hidden) since the last load.
  assert.deepEqual(ids(mergeNewestPage(existing, [at(3), at(1)], false)), ['m1', 'm3']);
});

test('mergeNewestPage: a full page replaces its range and keeps older pages', () => {
  const existing = [at(1), at(2), at(3), at(4), at(5)];
  // m6 and m7 are new.
  const page = [at(7), at(6), at(5)];
  // Page size 3 covers m5..m7; everything older than m5 is kept as loaded.
  assert.deepEqual(ids(mergeNewestPage(existing, page, true)), ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);
});

test('mergeNewestPage: messages inside the refreshed range but missing from it are dropped', () => {
  const existing = [at(1), at(2), at(3), at(4)];
  const page = [at(4), at(2)]; // full at size 2; m3 is gone
  assert.deepEqual(ids(mergeNewestPage(existing, page, true)), ['m1', 'm2', 'm4']);
});

test('mergeNewestPage: a full page that does not reach the loaded history starts over (no gap)', () => {
  const existing = [at(1), at(2)];
  // m3..m5 arrived since; the page of 2 holds only m4, m5, so m3 is unseen.
  assert.deepEqual(ids(mergeNewestPage(existing, [at(5), at(4)], true)), ['m4', 'm5']);
});

test('mergeNewestPage trusts the server\'s full flag, not the length (a row may be held back)', () => {
  const existing = [at(1), at(2), at(3)];
  // A full page of 3 with one in-flight row left out arrives as 2 rows.
  assert.deepEqual(ids(mergeNewestPage(existing, [at(4), at(3)], true)), ['m1', 'm2', 'm3', 'm4']);
  assert.deepEqual(ids(mergeNewestPage(existing, [], true)), []);
});

test('pendingInPage matches by the caller\'s nonce only', () => {
  const page = [at(1, { clientNonce: 'n-1' }), at(2, { clientNonce: null, body: 'same text' })];
  // Same text and time from someone else, or no nonce: not a match.
  assert.deepEqual(pendingInPage({ nonce: 'n-9', state: 'sending' }, page), { outcome: 'absent', messageId: null });
  assert.deepEqual(pendingInPage(null, page), { outcome: 'absent', messageId: null });
  assert.deepEqual(pendingInPage({ nonce: 'n-1', state: 'sending' }, page), { outcome: 'in_flight', messageId: at(1).id });
  assert.deepEqual(pendingInPage({ nonce: 'n-1', state: 'failed' }, page), { outcome: 'stored', messageId: at(1).id });
});

test('olderPageCursor is the oldest message shown', () => {
  assert.equal(olderPageCursor([]), null);
  assert.deepEqual(olderPageCursor([at(2), at(5)]), { createdAt: at(2).createdAt, id: at(2).id });
});

test('removeMessage removes by id only', () => {
  assert.deepEqual(ids(removeMessage([at(1), at(2)], at(1).id)), ['m2']);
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

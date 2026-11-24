/// <reference types="node" />
// Unit tests for the pure group-messaging client contract (lib/group-chat-core.ts).
// Run: node --test lib/group-chat-core.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ACCESS_LOST_GROUP,
  ACCESS_LOST_NEUTRAL,
  accessLostCopy,
  createKnownConversationKinds,
  directUnread,
  GROUP_ERROR_COPY,
  GROUP_ERROR_FALLBACK,
  groupErrorCopy,
  groupTitle,
  groupUnread,
  GROUPS_UNAVAILABLE,
  isMissingFunction,
  parseActivityRows,
  parseRosterRows,
  summarizeUnread,
  unreadLabel,
} from './group-chat-core.ts';

test('every server group token has copy (no generic fallback for a known refusal)', () => {
  for (const token of [
    'not_authenticated', 'group_messaging_disabled', 'group_invalid_name', 'group_invalid_member_count',
    'group_duplicate_member', 'group_member_not_found', 'group_member_unavailable', 'group_rate_limited',
    'group_full', 'not_group_member', 'not_group_admin', 'cannot_remove_self', 'last_group_admin', 'group_invalid_role',
  ]) {
    assert.ok(GROUP_ERROR_COPY[token], token);
    assert.equal(groupErrorCopy({ message: token }), GROUP_ERROR_COPY[token]);
  }
});

test('the server switch being off reads as "not available yet", like a database without groups', () => {
  assert.equal(groupErrorCopy({ code: '42501', message: 'group_messaging_disabled' }), GROUPS_UNAVAILABLE);
  assert.equal(groupErrorCopy({ code: 'PGRST202', message: 'Could not find the function' }), GROUPS_UNAVAILABLE);
});

test('group_member_unavailable never says why (block, hidden account, departure)', () => {
  const copy = groupErrorCopy({ message: 'group_member_unavailable' });
  assert.doesNotMatch(copy, /block|suspend|delet|left|leave/i);
});

test('account-state tokens are worded by the shared account copy, everything unknown falls back', () => {
  const account = (e: { message?: string } | null | undefined) => (e?.message === 'account_suspended' ? 'SUSPENDED COPY' : null);
  assert.equal(groupErrorCopy({ message: 'account_suspended' }, account), 'SUSPENDED COPY');
  assert.equal(groupErrorCopy({ message: 'something_new' }, account), GROUP_ERROR_FALLBACK);
  assert.equal(groupErrorCopy(null), GROUP_ERROR_FALLBACK);
});

test('missing RPC detection', () => {
  assert.ok(isMissingFunction({ code: 'PGRST202' }));
  assert.ok(isMissingFunction({ code: '42883' }));
  assert.ok(!isMissingFunction({ code: '42501', message: 'not_group_member' }));
});

test('activity rows parse defensively', () => {
  const m = parseActivityRows([
    { conversation_id: 'g', kind: 'group', last_message_at: '2026-01-01T00:00:00Z', unread_count: 3, last_read_at: null, hidden_at: null },
    { conversation_id: 'd', kind: 'direct', last_message_at: null, unread_count: 0, last_read_at: '2026-01-01T00:00:00Z', hidden_at: 'x' },
    { nope: true },
  ]);
  assert.equal(m.size, 2);
  assert.deepEqual(m.get('g'), { conversationId: 'g', kind: 'group', lastMessageAt: '2026-01-01T00:00:00Z', unreadCount: 3, lastReadAt: null, hiddenAt: null });
  assert.equal(m.get('d')?.hiddenAt, 'x');
  assert.equal(parseActivityRows(null).size, 0);
});

test('DM unread rule is unchanged', () => {
  assert.equal(directUnread(null, null), false);
  assert.equal(directUnread('2026-01-02T00:00:00Z', null), true);
  assert.equal(directUnread('2026-01-02T00:00:00Z', '2026-01-02T00:00:00Z'), false, 'an equal cursor clears it');
  assert.equal(directUnread('2026-01-02T00:00:01Z', '2026-01-02T00:00:00Z'), true);
});

test('group unread comes only from the visible unread count', () => {
  assert.equal(groupUnread(undefined), false);
  assert.equal(groupUnread({ conversationId: 'g', kind: 'group', lastMessageAt: null, unreadCount: 0, lastReadAt: null, hiddenAt: null }), false);
  assert.equal(groupUnread({ conversationId: 'g', kind: 'group', lastMessageAt: 'x', unreadCount: 1, lastReadAt: null, hiddenAt: null }), true);
});

test('badge: DMs by their rule, groups by activity, hidden groups and direct activity rows ignored', () => {
  const g = (id: string, unread: number, at: string | null, hidden: string | null = null) =>
    ({ conversationId: id, kind: 'group' as const, lastMessageAt: at, unreadCount: unread, lastReadAt: null, hiddenAt: hidden });
  const { count, latest } = summarizeUnread(
    [
      { lastMessageAt: '2026-01-01T00:00:00Z', lastReadAt: null },
      { lastMessageAt: '2026-01-05T00:00:00Z', lastReadAt: '2026-01-06T00:00:00Z' },
    ],
    [
      g('g1', 2, '2026-01-03T00:00:00Z'),
      g('g2', 0, '2026-01-09T00:00:00Z'),
      g('g3', 5, '2026-01-10T00:00:00Z', 'hidden'),
      { conversationId: 'd', kind: 'direct', lastMessageAt: '2026-01-11T00:00:00Z', unreadCount: 4, lastReadAt: null, hiddenAt: null },
    ],
  );
  assert.equal(count, 2);
  assert.equal(latest, '2026-01-03T00:00:00Z');
});

test('roster rows and titles', () => {
  const rows = parseRosterRows([
    { user_id: 'a', role: 'admin', joined_at: 't1', read_through: null },
    { user_id: 'b', role: 'weird', joined_at: 't2', read_through: 't3' },
  ]);
  assert.deepEqual(rows.map((r) => r.role), ['admin', 'member']);
  assert.equal(rows[1].readThrough, 't3');
  assert.equal(groupTitle(null, [{ id: 'me', displayName: 'Me', username: 'me' }, { id: 'a', displayName: 'Ana', username: 'ana' }], 'me'), 'Ana');
  assert.equal(groupTitle('  Club ', [], 'me'), 'Club');
  assert.equal(unreadLabel(100), '99+');
  assert.equal(unreadLabel(7), '7');
});

test('access lost: group wording only for a group this user was already shown', () => {
  const known = createKnownConversationKinds();
  // Nothing known (cold start, notification, pasted link) → neutral.
  assert.equal(known.lookup('u1', 'g1'), null);
  assert.deepEqual(accessLostCopy(known.lookup('u1', 'g1')), ACCESS_LOST_NEUTRAL);
  assert.equal(ACCESS_LOST_NEUTRAL.backToMessages, false);

  known.remember('u1', 'g1', 'group');
  known.remember('u1', 'd1', 'direct');
  assert.deepEqual(accessLostCopy(known.lookup('u1', 'g1')), ACCESS_LOST_GROUP);
  assert.equal(ACCESS_LOST_GROUP.backToMessages, true);
  // A direct conversation keeps the pre-group (neutral) wording.
  assert.deepEqual(accessLostCopy(known.lookup('u1', 'd1')), ACCESS_LOST_NEUTRAL);
  // Missing ids never match.
  assert.equal(known.lookup(null, 'g1'), null);
  assert.equal(known.lookup('u1', undefined), null);
});

test('access lost: knowledge is scoped to one signed-in user', () => {
  const known = createKnownConversationKinds();
  known.remember('u1', 'g1', 'group');
  // Another account on the same device learns nothing about u1's groups.
  assert.equal(known.lookup('u2', 'g1'), null);
  known.remember('u2', 'g2', 'group');
  // Switching owner wipes the previous user's entries entirely.
  assert.equal(known.lookup('u1', 'g1'), null);
  assert.equal(known.lookup('u2', 'g2'), 'group');
  known.clear();
  assert.equal(known.lookup('u2', 'g2'), null);
});

test('access lost: the remembered set is bounded, newest kept', () => {
  const known = createKnownConversationKinds(3);
  for (const id of ['a', 'b', 'c']) known.remember('u1', id, 'group');
  known.remember('u1', 'a', 'group'); // refresh a
  known.remember('u1', 'd', 'group'); // evicts b (oldest)
  assert.equal(known.lookup('u1', 'b'), null);
  for (const id of ['a', 'c', 'd']) assert.equal(known.lookup('u1', id), 'group');
  // A kind seen later replaces the earlier one.
  known.remember('u1', 'a', 'direct');
  assert.equal(known.lookup('u1', 'a'), 'direct');
});

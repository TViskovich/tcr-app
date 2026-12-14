/// <reference types="node" />
// Unit tests for the CacheBooth chat room error classification and copy.
// Run: node --test lib/cachebooth-room-errors.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  accountErrorTokenOf,
  classifyChatRoomError,
  restrictionUntilPhrase,
  retryAfterSecondsOf,
  sendErrorMessage,
  sendOutcomeOf,
} from './cachebooth-room-errors.ts';

test('retryAfterSecondsOf reads the RPC detail', () => {
  assert.equal(retryAfterSecondsOf('retry_after_seconds=12'), 12);
  assert.equal(retryAfterSecondsOf('retry_after_seconds=0'), null);
  assert.equal(retryAfterSecondsOf('something else'), null);
  assert.equal(retryAfterSecondsOf(null), null);
});

test('classifyChatRoomError maps the server tokens', () => {
  const kind = (message: string, extra: object = {}) => classifyChatRoomError({ message, ...extra }).kind;
  assert.equal(kind('chat_room_unavailable'), 'unavailable');
  assert.equal(kind('chat_room_read_only'), 'read_only');
  assert.equal(kind('chat_muted'), 'muted');
  assert.equal(kind('chat_message_empty'), 'empty');
  assert.equal(kind('chat_message_too_long'), 'too_long');
  assert.equal(kind('chat_nonce_conflict'), 'nonce_conflict');
  assert.equal(kind('chat_message_unavailable'), 'message_unavailable');
  assert.equal(kind('chat_message_not_found'), 'message_not_found');
  assert.equal(kind('account_inactive'), 'account_inactive');
  assert.equal(kind('account_suspended'), 'account_suspended');
  assert.equal(kind('policy_acknowledgment_required'), 'policy');
  assert.equal(kind('not_authenticated'), 'session_expired');
  assert.equal(kind('JWT expired'), 'session_expired');
  assert.equal(kind('TypeError: Network request failed'), 'network');
  assert.equal(kind('something unexpected'), 'unknown');
  assert.equal(classifyChatRoomError(null).kind, 'unknown');
});

test('rate limit and slow mode carry the server retry time', () => {
  assert.deepEqual(classifyChatRoomError({ message: 'rate_limited', code: '54000', details: 'retry_after_seconds=17' }), {
    kind: 'rate_limited',
    retryAfterSeconds: 17,
  });
  assert.deepEqual(classifyChatRoomError({ message: 'slow_mode', details: 'retry_after_seconds=90' }), {
    kind: 'slow_mode',
    retryAfterSeconds: 90,
  });
});

test('sendOutcomeOf: only network and unknown failures stay retryable', () => {
  assert.equal(sendOutcomeOf('network'), 'uncertain');
  assert.equal(sendOutcomeOf('unknown'), 'uncertain');
  assert.equal(sendOutcomeOf('message_unavailable'), 'stored');
  for (const kind of ['rate_limited', 'slow_mode', 'muted', 'read_only', 'unavailable', 'empty', 'nonce_conflict', 'account_suspended', 'session_expired'] as const) {
    assert.equal(sendOutcomeOf(kind), 'refused', kind);
  }
});

test('sendErrorMessage uses the retry time', () => {
  assert.match(sendErrorMessage({ kind: 'rate_limited', retryAfterSeconds: 1 }), /in 1 second\./);
  assert.match(sendErrorMessage({ kind: 'rate_limited', retryAfterSeconds: 25 }), /in 25 seconds\./);
  assert.match(sendErrorMessage({ kind: 'slow_mode', retryAfterSeconds: 125 }), /Slow mode.*in 3 minutes\./);
  assert.match(sendErrorMessage({ kind: 'rate_limited', retryAfterSeconds: null }), /in a moment\./);
  assert.match(sendErrorMessage({ kind: 'muted', retryAfterSeconds: null }), /muted/);
});

test('restrictionUntilPhrase: empty for indefinite, formatted otherwise', () => {
  const format = () => 'Dec 14, 4:30 PM';
  assert.equal(restrictionUntilPhrase(null, format), '');
  assert.equal(restrictionUntilPhrase('2026-12-14T16:30:00Z', format), ' until Dec 14, 4:30 PM');
  assert.equal(restrictionUntilPhrase('not a date', format), '');
});

test('accountErrorTokenOf returns the server token for account states only', () => {
  assert.equal(accountErrorTokenOf('account_inactive'), 'account_inactive');
  assert.equal(accountErrorTokenOf('account_suspended'), 'account_suspended');
  assert.equal(accountErrorTokenOf('policy'), 'policy_acknowledgment_required');
  assert.equal(accountErrorTokenOf('muted'), '');
});

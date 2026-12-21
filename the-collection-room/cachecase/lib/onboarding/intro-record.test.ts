// node --test lib/onboarding/intro-record.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import * as introRecord from './intro-record.ts';
import {
  decideIntro,
  introAllowed,
  introComplete,
  introDeviceKey,
  INTRO_VERSION,
  makeIntroRecord,
  parseIntroRecord,
} from './intro-record.ts';

const finished = makeIntroRecord('finished', new Date('2026-12-20T10:05:00Z'));
const skipped = makeIntroRecord('skipped', new Date('2026-12-20T10:05:00Z'));
const decide = (o: Partial<Parameters<typeof decideIntro>[0]>) =>
  decideIntro({ available: true, server: undefined, device: null, ...o });

test('first sign-in of a new account: shown', () => {
  assert.deepEqual(decide({}), { show: true, reason: 'first_run', syncDeviceRecord: false });
});

test('returning account (completed on the server): not shown', () => {
  assert.equal(decide({ server: finished }).show, false);
  assert.equal(decide({ server: finished }).reason, 'completed');
});

test('skipping counts as completing', () => {
  assert.equal(skipped.outcome, 'skipped');
  assert.equal(decide({ server: skipped }).show, false);
});

test('another device: completed elsewhere, nothing on this device — not shown', () => {
  assert.equal(decide({ server: finished, device: null }).show, false);
});

test('completed on this device while offline: not shown, and queued for the server', () => {
  const d = decide({ server: undefined, device: JSON.stringify(finished) });
  assert.deepEqual(d, { show: false, reason: 'completed_on_device', syncDeviceRecord: true });
});

test('existing account without a record (signed up long before onboarding existed): shown once', () => {
  // Eligibility is the record alone; account age is not an input any more.
  assert.deepEqual(decide({ server: undefined, device: null }), { show: true, reason: 'first_run', syncDeviceRecord: false });
  assert.deepEqual(decide({ server: null, device: undefined }), { show: true, reason: 'first_run', syncDeviceRecord: false });
});

test('existing account that already finished or skipped: never shown again', () => {
  const earlier = (outcome: 'finished' | 'skipped') => makeIntroRecord(outcome, new Date('2026-12-18T09:00:00Z'));
  for (const outcome of ['finished', 'skipped'] as const) {
    assert.equal(decide({ server: earlier(outcome) }).reason, 'completed', outcome);
    assert.equal(decide({ server: JSON.stringify(earlier(outcome)) }).show, false, `${outcome} (stored as a string)`);
    assert.equal(decide({ device: JSON.stringify(earlier(outcome)) }).reason, 'completed_on_device', outcome);
  }
});

test('sign-out, cold launch, second device: the server record alone keeps it closed', () => {
  // A fresh device (or one whose local copy was cleared on sign-out) has no device copy.
  for (const record of [finished, skipped]) {
    assert.deepEqual(decide({ server: record, device: null }), { show: false, reason: 'completed', syncDeviceRecord: false });
  }
});

test('release build with unapproved artwork: never shown', () => {
  assert.equal(decide({ available: false }).reason, 'unavailable');
});

test('versioned: a newer introduction is offered to accounts that completed an older one', () => {
  const v1 = makeIntroRecord('finished', new Date(), 1);
  assert.equal(introComplete(v1, 1), true);
  assert.equal(introComplete(v1, 2), false);
  assert.equal(decide({ server: v1, version: 2 }).show, true);
  assert.equal(decide({ server: makeIntroRecord('finished', new Date(), 2), version: 2 }).show, false);
  assert.equal(INTRO_VERSION, 1);
});

test('malformed records are ignored, never trusted as complete', () => {
  for (const bad of [true, 1, 'yes', '{', {}, { version: '1' }, { version: 0, completedAt: 'x', outcome: 'finished' },
    { version: 1, completedAt: 'not a date', outcome: 'finished' }, { version: 1, completedAt: '2026-12-20T00:00:00Z', outcome: 'maybe' }]) {
    assert.equal(parseIntroRecord(bad), null, JSON.stringify(bad));
    assert.equal(decide({ server: bad }).show, true);
  }
  assert.deepEqual(parseIntroRecord(JSON.stringify(finished)), finished);
});

test('account restrictions always come first', () => {
  assert.equal(introAllowed({ signedIn: true, recoveryHold: false, lifecycle: 'active' }), true);
  assert.equal(introAllowed({ signedIn: false, recoveryHold: false, lifecycle: 'active' }), false);
  assert.equal(introAllowed({ signedIn: true, recoveryHold: true, lifecycle: 'active' }), false);
  for (const lifecycle of ['checking', 'unknown', 'pending_deletion', 'deleting', 'suspended', 'policy_required']) {
    assert.equal(introAllowed({ signedIn: true, recoveryHold: false, lifecycle }), false, lifecycle);
  }
});

test('device copies are kept per account', () => {
  assert.notEqual(introDeviceKey('a'), introDeviceKey('b'));
});

test('no account-creation cutoff: the rule and the gate ignore when an account was created', () => {
  assert.equal('INTRO_OFFERED_FROM' in introRecord, false, 'the cutoff constant is gone');
  const gate = readFileSync(new URL('./intro-gate.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(gate, /created_at|accountCreatedAt|offeredFrom/, 'the gate passes no creation time');
  assert.match(gate, /decideIntro\(\{ available: ONBOARDING_AVAILABLE, server, device \}\)/);
});

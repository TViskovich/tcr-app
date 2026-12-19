// node --test lib/onboarding/intro-record.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decideIntro,
  introAllowed,
  introComplete,
  introDeviceKey,
  INTRO_OFFERED_FROM,
  INTRO_VERSION,
  makeIntroRecord,
  parseIntroRecord,
} from './intro-record.ts';

const NEW = '2026-12-20T10:00:00Z'; // created after the cutoff
const OLD = '2026-11-01T10:00:00Z'; // an existing collector
const FROM = '2026-12-18T00:00:00Z';
const finished = makeIntroRecord('finished', new Date('2026-12-20T10:05:00Z'));
const skipped = makeIntroRecord('skipped', new Date('2026-12-20T10:05:00Z'));
const decide = (o: Partial<Parameters<typeof decideIntro>[0]>) =>
  decideIntro({ available: true, accountCreatedAt: NEW, server: undefined, device: null, offeredFrom: FROM, ...o });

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

test('existing accounts (created before the cutoff) are not interrupted', () => {
  assert.equal(decide({ accountCreatedAt: OLD }).reason, 'existing_account');
  assert.equal(decide({ accountCreatedAt: undefined }).show, false);
  assert.equal(decide({ accountCreatedAt: OLD, offeredFrom: null }).show, true);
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

test('the rollout cutoff is a fixed instant, applied at the boundary', () => {
  assert.equal(INTRO_OFFERED_FROM, '2026-12-18T00:00:00Z');
  const real = (createdAt: string) => decideIntro({ available: true, accountCreatedAt: createdAt, server: undefined, device: null });
  assert.equal(real('2026-12-18T00:00:00Z').show, true, 'created at the cutoff: new');
  assert.equal(real('2026-12-17T23:59:59.999Z').show, false, 'a millisecond before: existing');
  assert.equal(real('2026-12-17T23:59:59.999Z').reason, 'existing_account');
  assert.equal(real('2027-03-01T12:00:00Z').show, true, 'any later account: new');
});

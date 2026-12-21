/// <reference types="node" />
// The UI suites' test-account setup (scripts/integration/ui/intro-fixture.mjs):
// fresh accounts in suites that are NOT about onboarding start with the
// introduction already completed — recorded exactly as the app records it —
// while the first-run suites keep starting without a record.
// Run: node --test lib/onboarding/intro-fixture.test.ts
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { decideIntro, INTRO_METADATA_KEY, INTRO_VERSION, makeIntroRecord, parseIntroRecord } from './intro-record.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const UI = join(ROOT, 'scripts/integration/ui');
const FIXTURE = join(UI, 'intro-fixture.mjs');
const FIRST_RUN_SUITES = ['scripts/integration/ui/onboarding-ui.mjs', 'scripts/integration/ios/onboarding-first-run.mjs'];

// Loaded at run time (a plain .mjs script, outside the app's type graph).
const load = async (): Promise<{ completedIntroMetadata: (now?: Date) => Record<string, unknown> }> =>
  import(pathToFileURL(FIXTURE).href);

test('the fixture record is the one the app writes when a collector finishes the introduction', async () => {
  const { completedIntroMetadata } = await load();
  const now = new Date('2026-12-21T12:00:00.000Z');
  const meta = completedIntroMetadata(now);
  assert.deepEqual(Object.keys(meta), [INTRO_METADATA_KEY]);
  assert.deepEqual(meta[INTRO_METADATA_KEY], makeIntroRecord('finished', now));
  // Supabase Auth stores user_metadata as JSON: it still parses after the round trip.
  const stored = JSON.parse(JSON.stringify(meta))[INTRO_METADATA_KEY];
  assert.deepEqual(parseIntroRecord(stored), { version: INTRO_VERSION, completedAt: now.toISOString(), outcome: 'finished' });
  assert.match(readFileSync(FIXTURE, 'utf8'), /import \{ INTRO_METADATA_KEY, makeIntroRecord \} from '\.\.\/\.\.\/\.\.\/lib\/onboarding\/intro-record\.ts';/);
});

test('the intro gate treats a fixture account as completed — and the same fresh account without it as first run', async () => {
  const { completedIntroMetadata } = await load();
  const createdAt = new Date().toISOString(); // brand new, well after INTRO_OFFERED_FROM
  const server = completedIntroMetadata()[INTRO_METADATA_KEY];
  assert.deepEqual(decideIntro({ available: true, accountCreatedAt: createdAt, server, device: null }), {
    show: false, reason: 'completed', syncDeviceRecord: false,
  });
  assert.deepEqual(decideIntro({ available: true, accountCreatedAt: createdAt, server: undefined, device: null }), {
    show: true, reason: 'first_run', syncDeviceRecord: false,
  });
});

test('every UI suite that is not about onboarding creates its accounts with the completed record', () => {
  const suites = readdirSync(UI).filter((f) => f.endsWith('-ui.mjs') && f !== 'onboarding-ui.mjs').sort();
  assert.ok(suites.length >= 18, `found only ${suites.length} suites`);
  for (const f of suites) {
    const s = readFileSync(join(UI, f), 'utf8');
    assert.match(s, /^import \{ completedIntroMetadata \} from '\.\/intro-fixture\.mjs';$/m, `${f}: imports the helper`);
    const creates = [...s.matchAll(/admin\.auth\.admin\.createUser\(\{[\s\S]*?\}\);/g)].map((m) => m[0]);
    assert.equal(creates.length, 1, `${f}: one account-creation call`);
    assert.match(creates[0], /user_metadata: \{[^\n]*\.\.\.completedIntroMetadata\(\) \}/, `${f}: the record is in user_metadata`);
  }
});

test('the first-run suites still create their accounts without a record', () => {
  for (const p of FIRST_RUN_SUITES) {
    const s = readFileSync(join(ROOT, p), 'utf8');
    assert.doesNotMatch(s, /completedIntroMetadata|intro-fixture/, `${p}: no fixture record`);
  }
});

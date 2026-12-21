/// <reference types="node" />
// The onboarding artwork manifest, the image registry and the release gate
// stay in step.
// Run: node --test lib/onboarding/artwork-manifest.test.ts
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { isReleasable, onboardingAvailable, pendingEntries, type ArtworkManifest } from './artwork-status.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const manifest: ArtworkManifest = JSON.parse(readFileSync(join(ROOT, 'assets/onboarding/artwork-manifest.json'), 'utf8'));
const gate = createRequire(import.meta.url)('../../scripts/deploy/onboarding-artwork-gate.cjs');
const registry = readFileSync(join(ROOT, 'components/onboarding/onboarding-artwork.ts'), 'utf8');
const steps = readFileSync(join(ROOT, 'components/onboarding/onboarding-steps.tsx'), 'utf8');

test('every manifest image exists and the registry requires exactly the manifest entries', () => {
  const required = [...registry.matchAll(/^\s+(\w+): require\('@\/assets\/onboarding\/([^']+)'\),$/gm)].map((m) => [m[1], m[2]]);
  assert.deepEqual(
    required,
    manifest.artwork.map((a) => [a.id, a.file]),
  );
  for (const a of manifest.artwork) assert.ok(existsSync(join(ROOT, 'assets/onboarding', a.file)), a.file);
  assert.equal(new Set(manifest.artwork.map((a) => a.id)).size, manifest.artwork.length, 'duplicate ids');
});

test('statuses are known, every non-clear entry says why, and every approval is recorded', () => {
  for (const e of [...manifest.artwork, ...manifest.copy]) {
    assert.ok(['clear', 'approved', 'review', 'placeholder'].includes(e.status), `${e.id}: ${e.status}`);
    if (e.status !== 'clear') assert.ok(e.concern, `${e.id} needs a concern`);
    if (e.status === 'approved') assert.ok(isReleasable(e), `${e.id} needs a complete approval record`);
  }
});

test('the reviewed wording entries still match the screen text', () => {
  for (const c of manifest.copy) assert.ok(steps.includes(`'${c.text}'`) || steps.includes(`>${c.text}<`) || steps.includes(`"${c.text}"`), c.text);
});

// The 2026-12-18 review flagged these 20; on 2026-12-20 the product owner
// approved shipping every one of them exactly as designed. Pinned so any
// later status change is a deliberate, reviewed edit of this list.
const APPROVED_2026_12_20 = [
  'cardBatter', 'cardHoops', 'carousel', 'comicBatman', 'comicTurtle', 'cowgirlCloseup', 'cowgirlLasso',
  'galleryLego', 'legoBrand', 'legoCharacter', 'legoGalleryTitle', 'legoSeries', 'minifig', 'minifigHero',
  'showcaseHoops', 'sportsDodgers', 'statueHero', 'tradingDragon', 'tradingFighter', 'tradingPortrait',
];

test('the flagged artwork is approved as designed (2026-12-20), with its concern kept on record', () => {
  const all = [...manifest.artwork, ...manifest.copy];
  assert.deepEqual(all.filter((e) => e.status === 'approved').map((e) => e.id).sort(), APPROVED_2026_12_20);
  for (const e of all.filter((x) => x.status === 'approved')) {
    assert.ok(e.concern, `${e.id}: concern kept`);
    assert.equal(e.approval?.by, 'product owner', e.id);
    assert.equal(e.approval?.on, '2026-12-20', e.id);
  }
  assert.deepEqual(pendingEntries(manifest).map((e) => e.id), [], 'nothing pending');
  assert.equal(all.length, 27);
});

test('the app and the release gate agree on what is pending', () => {
  assert.deepEqual(
    gate.pendingEntries(manifest).map((e: { id: string }) => e.id),
    pendingEntries(manifest).map((e) => e.id),
  );
});

const RELEASE_ENVS = [{ APP_VARIANT: 'production' }, { APP_VARIANT: 'preview' }, { EAS_BUILD_PROFILE: 'production' }, { EAS_BUILD_PROFILE: 'preview' }];
// The current manifest with one entry changed — what a later edit could do.
function withEntry(id: string, change: Record<string, unknown>): ArtworkManifest {
  const edit = <T extends { id: string }>(e: T) => (e.id === id ? { ...e, ...change } : e);
  return { artwork: manifest.artwork.map(edit), copy: manifest.copy.map(edit) } as ArtworkManifest;
}
const UNAPPROVED: [string, string, Record<string, unknown>][] = [
  ['placeholder', 'carousel', { status: 'placeholder' }],
  ['review', 'legoBrand', { status: 'review' }],
  ['unknown status', 'cardDunk', { status: 'pending' }],
  ['approved without a record', 'tradingDragon', { approval: undefined }],
  ['approved with an empty approver', 'minifig', { approval: { by: ' ', on: '2026-12-20', decision: 'x' } }],
  ['approved with an invalid date', 'cardHoops', { approval: { by: 'product owner', on: 'soon', decision: 'x' } }],
];

test('release gate: the approved manifest passes production and preview; development always passes', () => {
  for (const env of RELEASE_ENVS) assert.doesNotThrow(() => gate.assertOnboardingArtworkReleasable(env, manifest), JSON.stringify(env));
  for (const env of [{}, { APP_VARIANT: 'development' }, { EAS_BUILD_PROFILE: 'development', APP_VARIANT: 'development' }]) {
    assert.doesNotThrow(() => gate.assertOnboardingArtworkReleasable(env, manifest), JSON.stringify(env));
  }
});

test('release gate still refuses production and preview builds once any entry is pending or unapproved', () => {
  for (const [what, id, change] of UNAPPROVED) {
    const m = withEntry(id, change);
    assert.deepEqual(gate.pendingEntries(m).map((e: { id: string }) => e.id), [id], what);
    assert.deepEqual(pendingEntries(m).map((e) => e.id), [id], `${what} (app)`);
    for (const env of RELEASE_ENVS) {
      assert.throws(() => gate.assertOnboardingArtworkReleasable(env, m), new RegExp(`unapproved placeholder[\\s\\S]*${id}`), `${what} ${JSON.stringify(env)}`);
    }
    // Development builds are never blocked.
    assert.doesNotThrow(() => gate.assertOnboardingArtworkReleasable({ APP_VARIANT: 'development' }, m), what);
  }
});

test('release binaries show the walkthrough only while every entry is releasable; development always does', () => {
  assert.equal(onboardingAvailable({ dev: true, manifest }), true);
  assert.equal(onboardingAvailable({ dev: false, manifest }), true);
  for (const [what, id, change] of UNAPPROVED) {
    const m = withEntry(id, change);
    assert.equal(onboardingAvailable({ dev: false, manifest: m }), false, what);
    assert.equal(onboardingAvailable({ dev: true, manifest: m }), true, what);
  }
});

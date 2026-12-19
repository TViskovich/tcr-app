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

import { onboardingAvailable, pendingEntries, type ArtworkManifest } from './artwork-status.ts';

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

test('statuses are known, and every non-clear entry says why', () => {
  for (const e of [...manifest.artwork, ...manifest.copy]) {
    assert.ok(['clear', 'review', 'placeholder'].includes(e.status), `${e.id}: ${e.status}`);
    if (e.status !== 'clear') assert.ok(e.concern, `${e.id} needs a concern`);
  }
});

test('the reviewed wording entries still match the screen text', () => {
  for (const c of manifest.copy) assert.ok(steps.includes(`'${c.text}'`) || steps.includes(`>${c.text}<`) || steps.includes(`"${c.text}"`), c.text);
});

test('the flagged artwork stays flagged (2026-12-18 review) until someone approves it', () => {
  const pending = pendingEntries(manifest).map((e) => e.id).sort();
  assert.deepEqual(pending, [
    'cardBatter', 'cardHoops', 'carousel', 'comicBatman', 'comicTurtle', 'cowgirlCloseup', 'cowgirlLasso',
    'galleryLego', 'legoBrand', 'legoCharacter', 'legoGalleryTitle', 'legoSeries', 'minifig', 'minifigHero',
    'showcaseHoops', 'sportsDodgers', 'statueHero', 'tradingDragon', 'tradingFighter', 'tradingPortrait',
  ]);
});

test('the app and the release gate agree on what is pending', () => {
  assert.deepEqual(
    gate.pendingEntries(manifest).map((e: { id: string }) => e.id),
    pendingEntries(manifest).map((e) => e.id),
  );
});

test('release gate: production and preview builds refuse placeholders; development does not', () => {
  for (const env of [{ APP_VARIANT: 'production' }, { APP_VARIANT: 'preview' }, { EAS_BUILD_PROFILE: 'production' }, { EAS_BUILD_PROFILE: 'preview' }]) {
    assert.throws(() => gate.assertOnboardingArtworkReleasable(env, manifest), /unapproved placeholder/, JSON.stringify(env));
  }
  for (const env of [{}, { APP_VARIANT: 'development' }, { EAS_BUILD_PROFILE: 'development', APP_VARIANT: 'development' }]) {
    assert.doesNotThrow(() => gate.assertOnboardingArtworkReleasable(env, manifest), JSON.stringify(env));
  }
  const cleared = {
    artwork: manifest.artwork.map((a) => ({ ...a, status: 'clear' })),
    copy: manifest.copy.map((c) => ({ ...c, status: 'clear' })),
  };
  assert.doesNotThrow(() => gate.assertOnboardingArtworkReleasable({ APP_VARIANT: 'production' }, cleared));
});

test('release binaries only show the walkthrough once everything is clear; development always does', () => {
  assert.equal(onboardingAvailable({ dev: true, manifest }), true);
  assert.equal(onboardingAvailable({ dev: false, manifest }), false);
  const cleared: ArtworkManifest = {
    artwork: manifest.artwork.map((a) => ({ ...a, status: 'clear' })),
    copy: manifest.copy.map((c) => ({ ...c, status: 'clear' })),
  };
  assert.equal(onboardingAvailable({ dev: false, manifest: cleared }), true);
});

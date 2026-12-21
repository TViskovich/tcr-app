// Release gate for the onboarding walkthrough's artwork and wording.
//
// The walkthrough was built with the design export's original images, some of
// which show third-party characters, brands or a real athlete, as placeholders
// (assets/onboarding/artwork-manifest.json). A release build must not carry
// them: app.config.ts calls assertOnboardingArtworkReleasable(process.env), so
// a production or preview EAS build stops at config time with the list of
// entries still to replace or approve. Local development, the dev client and
// simulator runs (APP_VARIANT unset or 'development') are not affected.
//
// Plain CommonJS on purpose: app.config.ts and scripts/deploy/check-onboarding-
// artwork.mjs both load it with no build step.
const path = require('node:path');

const MANIFEST_PATH = path.join(__dirname, '..', '..', 'assets', 'onboarding', 'artwork-manifest.json');
const RELEASE_PROFILES = ['production', 'preview'];

function loadManifest() {
  // Read fresh each time (not require()): the check must see the file on disk.
  return JSON.parse(require('node:fs').readFileSync(MANIFEST_PATH, 'utf8'));
}

/**
 * Releasable: 'clear', or 'approved' with its approval record (by, a valid
 * date, the decision). Must match lib/onboarding/artwork-status.ts.
 */
function isReleasable(entry) {
  if (entry.status === 'clear') return true;
  if (entry.status !== 'approved') return false;
  const a = entry.approval;
  return !!a && !!(a.by && String(a.by).trim()) && !Number.isNaN(Date.parse(a.on)) && !!(a.decision && String(a.decision).trim());
}

/** Entries (artwork and wording) not approved for release. */
function pendingEntries(manifest) {
  return [...manifest.artwork, ...manifest.copy].filter((entry) => !isReleasable(entry));
}

/** True when this config evaluation is for a build that would be distributed. */
function isReleaseBuild(env) {
  if (RELEASE_PROFILES.includes(env.APP_VARIANT)) return true;
  if (env.EAS_BUILD_PROFILE && env.EAS_BUILD_PROFILE !== 'development') return true;
  return false;
}

function describe(entry) {
  const what = entry.file ?? `"${entry.text}"`;
  const status = entry.status === 'approved' ? 'approved, but without a complete approval record' : entry.status;
  return `  - ${entry.id} (${what}): ${status}${entry.concern ? ` — ${entry.concern}` : ''}`;
}

function assertOnboardingArtworkReleasable(env, manifest = loadManifest()) {
  if (!isReleaseBuild(env)) return;
  const pending = pendingEntries(manifest);
  if (pending.length === 0) return;
  throw new Error(
    `Onboarding still uses ${pending.length} unapproved placeholder entries ` +
      `(assets/onboarding/artwork-manifest.json). Replace or approve them before a release build:\n` +
      pending.map(describe).join('\n'),
  );
}

module.exports = { MANIFEST_PATH, assertOnboardingArtworkReleasable, describe, isReleasable, isReleaseBuild, loadManifest, pendingEntries };

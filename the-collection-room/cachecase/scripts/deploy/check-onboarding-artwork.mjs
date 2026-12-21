// Is the onboarding walkthrough's artwork ready to ship?
//
//   node scripts/deploy/check-onboarding-artwork.mjs
//
// Checks, with no network access:
//   * every artwork entry's file exists under assets/onboarding/;
//   * every entry is releasable: 'clear', or 'approved' with its approval
//     record (no unapproved placeholders or wording left).
// Exit status 0 = ready; 1 = not ready (each problem printed).
// Release builds enforce the same rule automatically (app.config.ts).
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { MANIFEST_PATH, describe, loadManifest, pendingEntries } = require('./onboarding-artwork-gate.cjs');

const manifest = loadManifest();
const problems = [];
for (const entry of manifest.artwork) {
  if (!existsSync(join(dirname(MANIFEST_PATH), entry.file))) problems.push(`  - ${entry.id}: file ${entry.file} is missing`);
}
const pending = pendingEntries(manifest);
problems.push(...pending.map(describe));

if (problems.length) {
  console.error(`Onboarding artwork is NOT ready to ship (${pending.length} unapproved entries):\n${problems.join('\n')}`);
  process.exit(1);
}
const approved = [...manifest.artwork, ...manifest.copy].filter((e) => e.status === 'approved').length;
console.log(`Onboarding artwork ready: ${manifest.artwork.length} images and ${manifest.copy.length} wording entries are releasable (${approved} approved by the product owner, the rest clear).`);

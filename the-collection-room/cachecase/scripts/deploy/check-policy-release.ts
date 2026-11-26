/// <reference types="node" />
// Pre-deploy guard for redeem-waitlist-invite (and TestFlight builds that
// carry the sign-up agreement). Deploying that Edge Function while either
// agreed policy is still a 'draft' turns sign-up OFF on the hosted project
// (409 policies_unpublished) — this check makes that impossible to miss.
//
//   node scripts/deploy/check-policy-release.ts
//
// Checks, without any network or database access:
//   * all three bundled documents are 'published', with a dated version equal
//     to their Effective Date line, and no drafting placeholders;
//   * the app's consent versions equal the bundled documents' versions;
//   * the Edge Function's consent versions and minimum age equal the app's.
// The live website is checked separately (scripts/legal/check-published-policies.ts).
// Exit status 0 = ready; 1 = not ready (each problem printed).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  COMMUNITY_GUIDELINES,
  documentPlaceholders,
  LEGAL_DOCUMENTS,
  PRIVACY_POLICY,
  TERMS_OF_SERVICE,
} from '../../lib/legal-documents/index.ts';
import { MINIMUM_AGE, POLICY_VERSIONS } from '../../lib/legal-policies.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const problems: string[] = [];

for (const doc of Object.values(LEGAL_DOCUMENTS)) {
  if (doc.status !== 'published') problems.push(`${doc.id}: status is '${doc.status}', not 'published'`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(doc.version)) problems.push(`${doc.id}: version is '${doc.version}', not an approved date`);
  const placeholders = documentPlaceholders(doc);
  if (placeholders.length) problems.push(`${doc.id}: still has placeholders ${JSON.stringify(placeholders)}`);
  const m = /^Effective Date: (\w+) (\d{1,2}), (\d{4})$/.exec(doc.dateLines[0] ?? '');
  const iso = m ? `${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
  if (iso !== doc.version) problems.push(`${doc.id}: Effective Date line "${doc.dateLines[0] ?? ''}" does not match version '${doc.version}'`);
}

if (POLICY_VERSIONS.termsOfService !== TERMS_OF_SERVICE.version) {
  problems.push(`app consent Terms version '${POLICY_VERSIONS.termsOfService}' ≠ bundled '${TERMS_OF_SERVICE.version}'`);
}
if (POLICY_VERSIONS.privacyPolicy !== PRIVACY_POLICY.version) {
  problems.push(`app consent Privacy version '${POLICY_VERSIONS.privacyPolicy}' ≠ bundled '${PRIVACY_POLICY.version}'`);
}
if (POLICY_VERSIONS.communityGuidelines !== COMMUNITY_GUIDELINES.version) {
  problems.push(`app consent Guidelines version '${POLICY_VERSIONS.communityGuidelines}' ≠ bundled '${COMMUNITY_GUIDELINES.version}'`);
}

// The server module imports Deno-only code, so its constants are read as text.
const server = readFileSync(join(ROOT, 'supabase/functions/_shared/legal-policies.ts'), 'utf8');
const serverValue = (key: string) => new RegExp(`${key}: '([^']*)'`).exec(server)?.[1];
if (serverValue('termsOfService') !== POLICY_VERSIONS.termsOfService) {
  problems.push(`server Terms version '${serverValue('termsOfService')}' ≠ app '${POLICY_VERSIONS.termsOfService}'`);
}
if (serverValue('privacyPolicy') !== POLICY_VERSIONS.privacyPolicy) {
  problems.push(`server Privacy version '${serverValue('privacyPolicy')}' ≠ app '${POLICY_VERSIONS.privacyPolicy}'`);
}
if (serverValue('communityGuidelines') !== POLICY_VERSIONS.communityGuidelines) {
  problems.push(`server Guidelines version '${serverValue('communityGuidelines')}' ≠ app '${POLICY_VERSIONS.communityGuidelines}'`);
}
if (!new RegExp(`export const MINIMUM_AGE = ${MINIMUM_AGE};`).test(server)) problems.push(`server minimum age ≠ app ${MINIMUM_AGE}`);

if (problems.length) {
  console.log(`NOT READY — deploying redeem-waitlist-invite now would refuse every sign-up. ${problems.length} problem(s):`);
  for (const p of problems) console.log(`  ✗ ${p}`);
  process.exitCode = 1;
} else {
  console.log(`READY: all three documents published; consent versions Terms ${POLICY_VERSIONS.termsOfService}, Privacy ${POLICY_VERSIONS.privacyPolicy}, Guidelines ${POLICY_VERSIONS.communityGuidelines}; minimum age ${MINIMUM_AGE}; app and server agree.`);
  console.log('Next: node scripts/legal/check-published-policies.ts (the live website must match too).');
  console.log('Activation SQL for the existing-account requirement (run only after publication):');
  console.log(`  INSERT INTO private.policy_requirements (terms_version, privacy_version, guidelines_version, minimum_age, effective_at)`);
  console.log(`  VALUES ('${POLICY_VERSIONS.termsOfService}', '${POLICY_VERSIONS.privacyPolicy}', '${POLICY_VERSIONS.communityGuidelines}', ${MINIMUM_AGE}, now());`);
}

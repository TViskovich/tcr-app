/// <reference types="node" />
// Unit tests for the existing-account policy acknowledgment flow (app side).
// The server enforces it (supabase/tests/database/policy_acknowledgment.test.sql);
// these check the app resolves it correctly and never locks anyone out.
// Run: node --test lib/policy-acknowledgment.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const layout = src('app/_layout.tsx');
const lifecycle = src('lib/account-lifecycle.tsx');
const client = src('lib/policy-acknowledgment.ts');
const screen = src('components/account/policy-acknowledgment-screen.tsx');
const errors = src('lib/account-errors.ts');

// ── Routing: only the acknowledgment screen, its readers and Delete Account ─
test('a held account is sent to the acknowledgment screen; readers and Delete Account stay reachable', () => {
  assert.match(layout, /const policyRequired = !!session && lifecycleStatus === 'policy_required';/);
  assert.match(layout, /if \(policyRequired\) \{\s*if \(!onAcknowledgeScreen && !onPolicyReader && !onDeleteScreen\) \{\s*if \(router\.canDismiss\(\)\) router\.dismissAll\(\);\s*router\.replace\('\/account\/acknowledge'\);/);
  assert.match(layout, /<Stack\.Screen name="account\/acknowledge" options=\{\{ headerShown: false, gestureEnabled: false \}\} \/>/);
  // Back to the app once acknowledged.
  assert.match(layout, /if \(inAuthGroup \|\| onPendingScreen \|\| onSuspendedScreen \|\| onAcknowledgeScreen\) router\.replace\(DEFAULT_LANDING\);/);
});

test('password recovery, pending deletion and suspension keep precedence over the policy gate', () => {
  const effect = layout.slice(layout.indexOf('if (loading) return;'), layout.indexOf("router.replace('/account/acknowledge')"));
  for (const earlier of ["router.replace('/(auth)/reset-password')", "router.replace('/account/pending')", "router.replace('/account/suspended')"]) {
    assert.ok(effect.includes(earlier), `${earlier} is handled before the policy gate`);
  }
});

test('while held, no tab bar and no message polling (the server returns nothing anyway)', () => {
  assert.match(layout, /!accountSuspended && !policyRequired && !lifecycleChecking/);
  assert.match(layout, /useUnreadMessages\(accountHidden \|\| accountSuspended \|\| policyRequired \|\|/);
});

// ── Status: checked after deletion/suspension; never blocks when unknown ──
test('the policy status is checked only for accounts that are otherwise active', () => {
  const refresh = lifecycle.slice(lifecycle.indexOf('const refresh = useCallback'), lifecycle.indexOf('// New signed-in user'));
  assert.ok(refresh.indexOf("rpc('my_account_suspension')") < refresh.indexOf('fetchPolicyStatus()'));
  assert.match(refresh, /policy\.pending \? \{ \.\.\.ACTIVE, status: 'policy_required', policy \} : \{ \.\.\.ACTIVE, policy \}/);
  assert.match(lifecycle, /const KNOWN_STATUSES: LifecycleStatus\[\] = \[[^\]]*'policy_required'\]/);
});

test('a database without the acknowledgment migration requires nothing (old servers keep working)', () => {
  assert.match(client, /if \(error\.code === 'PGRST202' \|\| error\.code === '42883'\) return NOT_REQUIRED;/);
  assert.match(client, /const NOT_REQUIRED: PolicyStatus = \{\s*configured: false, active: false, pending: false/);
});

test('sessions already open re-check when a scheduled requirement takes effect, and while held', () => {
  assert.match(lifecycle, /snapshot\.policy\.effectiveAt/);
  assert.match(lifecycle, /start = setTimeout\(\(\) => void refresh\(\), Math\.max\(0, ms\) \+ 2_000\)/);
  assert.match(lifecycle, /if \(policyRequired\) poll = setInterval\(\(\) => void refresh\(\), POLICY_RECHECK_MS\)/);
});

test('a write refused with policy_acknowledgment_required triggers the re-check', () => {
  assert.match(errors, /if \(message === 'policy_acknowledgment_required'\) return 'policy';/);
  assert.match(errors, /if \(kind === 'policy'\) \{\s*\/\/[^\n]*\n\s*notifyAccountInactive\(\);/);
});

// ── The screen ─────────────────────────────────────────────────────────────
test('both confirmations start unchecked and are required; nothing is assumed', () => {
  assert.match(screen, /const \[ageConfirmed, setAgeConfirmed\] = useState\(false\);/);
  assert.match(screen, /const \[agreed, setAgreed\] = useState\(false\);/);
  assert.match(screen, /const canSubmit = canAgree && ageConfirmed && agreed && !saving;/);
  assert.match(screen, /disabled=\{!canSubmit\}/);
  assert.match(screen, /I confirm I am at least \$\{MINIMUM_AGE\} years old\./);
  assert.match(screen, /I agree to the Terms of Service and Community Guidelines and acknowledge the Privacy Policy\./);
  assert.match(screen, /accessibilityRole="checkbox"\s*accessibilityState=\{\{ checked \}\}/);
});

test('the bundled documents can be read before agreeing', () => {
  for (const id of ['terms-of-service', 'privacy-policy', 'community-guidelines']) assert.match(screen, new RegExp(`id: '${id}'`));
  assert.match(screen, /pathname: '\/account\/policy\/\[document\]', params: \{ document: doc\.id \}/);
});

test('an app build without the required documents asks for an update instead of recording agreement', () => {
  assert.match(screen, /const canAgree = !!policy && appHasRequiredVersions\(policy\);/);
  assert.match(screen, /Update CacheCase to review and accept them\./);
  assert.match(client, /status\.termsVersion === app\.terms_version\s*&& status\.privacyVersion === app\.privacy_version\s*&& status\.guidelinesVersion === app\.guidelines_version/);
});

test('the screen renders exactly one of two states: confirmations + Accept, or the update-required notice', () => {
  const branch = screen.slice(screen.indexOf('{canAgree ? ('), screen.indexOf('<SupportEmailLine'));
  const [agreeState, updateState] = branch.split(/\)\s*:\s*\(/);
  assert.ok(agreeState && updateState, 'a two-way branch on canAgree');
  assert.equal((agreeState.match(/<Checkbox\b/g) ?? []).length, 2, 'two confirmations when the build can agree');
  assert.match(agreeState, /testID="policy-acknowledgment-accept"/);
  assert.doesNotMatch(updateState, /<Checkbox\b|Accept and Continue/, 'no way to agree from a build without the documents');
  assert.match(updateState, /This version of CacheCase doesn’t include the current policies\./);
});

test('the update-required notice is padded (the document card has none, for its full-width rows)', () => {
  assert.match(screen, /<View style=\{\[styles\.card, styles\.notice\]\} accessibilityRole="alert">/);
  assert.match(screen, /notice: \{ padding: 16 \}/);
  assert.match(screen, /overflow: 'hidden', padding: 0,/);
});

test('sign-out, support, Download My Data and Delete Account stay available', () => {
  assert.match(screen, /onPress=\{handleSignOut\}/);
  assert.match(screen, /<SupportEmailLine /);
  assert.match(screen, /<DataExportPanel compact \/>/);
  assert.match(screen, /router\.push\('\/account\/delete'\)/);
});

test('the acknowledgment sends the bundled versions and the 18+ confirmation; the server decides', () => {
  assert.match(client, /supabase\.rpc\('acknowledge_policies', \{\s*p_terms_version: consent\.terms_version,\s*p_privacy_version: consent\.privacy_version,\s*p_guidelines_version: consent\.guidelines_version,\s*p_age_confirmed_minimum: ageConfirmation\(\)\.minimum_age,/);
  assert.match(screen, /const result = await acknowledgePolicies\(\);[\s\S]*await refresh\(\);/);
});

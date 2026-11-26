/// <reference types="node" />
// Unit tests for Legal & Policies (Dashboard → app/account/legal.tsx) and the
// Terms / Privacy agreement on Create Account (app/(auth)/sign-up.tsx).
// Run: node --test lib/legal-policies.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CACHECASE_COMMUNITY_GUIDELINES_URL,
  CACHECASE_CONTACT_URL,
  CACHECASE_PRIVACY_POLICY_URL,
  CACHECASE_TERMS_OF_SERVICE_URL,
} from './cachecase-website.ts';
import { ageConfirmation, currentPolicyConsent, MINIMUM_AGE, POLICY_VERSIONS } from './legal-policies.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const legal = src('app/account/legal.tsx');
const signUp = src('app/(auth)/sign-up.tsx');
const dashboard = src('app/(tabs)/dashboard.tsx');
const layout = src('app/_layout.tsx');
const inviteClient = src('lib/waitlist-invite.ts');
const serverVersions = src('supabase/functions/_shared/legal-policies.ts');

// ── URLs ───────────────────────────────────────────────────────────────────
test('the four policy pages are the published cachecase.com URLs, over https', () => {
  assert.equal(CACHECASE_PRIVACY_POLICY_URL, 'https://cachecase.com/privacy-policy');
  assert.equal(CACHECASE_TERMS_OF_SERVICE_URL, 'https://cachecase.com/terms-of-service');
  assert.equal(CACHECASE_COMMUNITY_GUIDELINES_URL, 'https://cachecase.com/community-guidelines');
  assert.equal(CACHECASE_CONTACT_URL, 'https://cachecase.com/contact');
});

test('no screen hard-codes a policy URL (one place: lib/cachecase-website.ts)', () => {
  for (const file of [legal, signUp, dashboard]) {
    assert.doesNotMatch(file, /cachecase\.com\/(privacy-policy|terms-of-service|community-guidelines|contact)/);
  }
});

// ── Legal & Policies page ──────────────────────────────────────────────────
test('Legal & Policies opens the three documents in the in-app reader, and Contact on the website', () => {
  for (const [title, id] of [['Privacy Policy', 'privacy-policy'], ['Terms of Service', 'terms-of-service'], ['Community Guidelines', 'community-guidelines']]) {
    assert.match(legal, new RegExp(`title: '${title}'.*document: '${id}'`, 's'));
  }
  assert.match(legal, /title: 'Contact & Support'.*url: CACHECASE_CONTACT_URL/s);
  assert.match(legal, /router\.push\(\{ pathname: '\/account\/policy\/\[document\]', params: \{ document: row\.document \} \}/);
  assert.match(legal, /void openWebPage\(row\.url\);/);
  assert.match(src('lib/open-web-page.ts'), /await WebBrowser\.openBrowserAsync\(url\);\s*\} catch \{\s*Alert\.alert\('Couldn’t open link'/);
});

test('Legal & Policies is reachable from the Dashboard and registered in the navigator', () => {
  assert.match(dashboard, /router\.push\('\/account\/legal'\)/);
  assert.match(dashboard, /<Text style=\{styles\.navRowTitle\}>Legal & Policies<\/Text>/);
  assert.match(layout, /<Stack\.Screen name="account\/legal" options=\{\{ headerShown: false \}\} \/>/);
  assert.match(legal, /<BackButton fallbackHref="\/\(tabs\)\/dashboard" \/>/);
});

// ── Sign-up agreement ──────────────────────────────────────────────────────
test('the agreement starts unchecked and is an accessible checkbox', () => {
  assert.match(signUp, /const \[agreed, setAgreed\] = useState\(false\);/);
  assert.match(signUp, /accessibilityRole="checkbox"\s*accessibilityState=\{\{ checked: agreed \}\}/);
  assert.match(signUp, /I agree to the Terms of Service and Community Guidelines and acknowledge the Privacy Policy\./);
});

test('the 18+ confirmation is its own unchecked, accessible checkbox', () => {
  assert.equal(MINIMUM_AGE, 18);
  assert.match(signUp, /const \[ageConfirmed, setAgeConfirmed\] = useState\(false\);/);
  assert.match(signUp, /accessibilityRole="checkbox"\s*accessibilityState=\{\{ checked: ageConfirmed \}\}/);
  assert.match(signUp, /I confirm I am at least \{MINIMUM_AGE\} years old\./);
  // Separate from the Terms agreement — neither implies the other.
  assert.match(signUp, /const canSubmit = agreed && ageConfirmed;/);
  // No date of birth is collected.
  assert.doesNotMatch(signUp, /birth|DateTimePicker|dob/i);
});

test('Create Account cannot run without both confirmations (button disabled, and guarded)', () => {
  assert.match(signUp, /disabled=\{loading \|\| !canSubmit\}/);
  assert.match(signUp, /if \(!ageConfirmed\) \{\s*setError\(REDEEM_ERROR_COPY\.age_confirmation_required\);\s*return;\s*\}/);
  assert.match(signUp, /if \(!agreed\) \{\s*setError\(REDEEM_ERROR_COPY\.consent_required\);\s*return;\s*\}/);
  // The guards run before the request is sent.
  const send = signUp.indexOf('await redeemInvite(');
  assert.ok(signUp.indexOf('if (!agreed)') < send && signUp.indexOf('if (!ageConfirmed)') < send);
});

test('both documents open from the sign-up screen in the bundled reader, on top of it', () => {
  assert.match(signUp, /onPress=\{\(\) => readPolicy\('terms-of-service'\)\}/);
  assert.match(signUp, /onPress=\{\(\) => readPolicy\('privacy-policy'\)\}/);
  // push (not replace): Create Account stays mounted underneath, so Back
  // returns to it with the form and agreement box unchanged.
  assert.match(signUp, /router\.push\(\{ pathname: '\/\(auth\)\/policy\/\[document\]', params: \{ document \} \}\)/);
  assert.doesNotMatch(signUp, /openWebPage|WebBrowser/);
});

test('the sign-up request carries the agreed versions and the age confirmation, and the server refusals have copy', () => {
  assert.match(signUp, /policyConsent: currentPolicyConsent\(\),/);
  assert.match(signUp, /ageConfirmation: ageConfirmation\(\),/);
  assert.match(inviteClient, /policy_consent: policyConsent,/);
  assert.match(inviteClient, /age_confirmation: ageConfirmation,/);
  assert.deepEqual(ageConfirmation(), { confirmed: true, minimum_age: 18 });
  for (const reason of ['consent_required', 'consent_outdated', 'age_confirmation_required', 'policies_unpublished']) {
    assert.match(signUp, new RegExp(`${reason}: [\`']`), `copy for ${reason}`);
    assert.match(inviteClient, new RegExp(`'${reason}'`), `client knows ${reason}`);
  }
  assert.deepEqual(currentPolicyConsent(), {
    terms_version: POLICY_VERSIONS.termsOfService,
    privacy_version: POLICY_VERSIONS.privacyPolicy,
    guidelines_version: POLICY_VERSIONS.communityGuidelines,
  });
});

test('all three documents can be read from the sign-up screen', () => {
  for (const id of ['terms-of-service', 'privacy-policy', 'community-guidelines']) {
    assert.match(signUp, new RegExp(`onPress=\\{\\(\\) => readPolicy\\('${id}'\\)\\}`), id);
  }
});

// ── Versions ───────────────────────────────────────────────────────────────
test('the app and redeem-waitlist-invite require the same versions and minimum age', () => {
  assert.match(serverVersions, new RegExp(`termsOfService: '${POLICY_VERSIONS.termsOfService}'`));
  assert.match(serverVersions, new RegExp(`privacyPolicy: '${POLICY_VERSIONS.privacyPolicy}'`));
  assert.match(serverVersions, new RegExp(`communityGuidelines: '${POLICY_VERSIONS.communityGuidelines}'`));
  assert.match(serverVersions, new RegExp(`export const MINIMUM_AGE = ${MINIMUM_AGE};`));
});

test('a version is either an approved date or exactly "draft"', () => {
  for (const v of Object.values(POLICY_VERSIONS)) assert.match(v, /^(\d{4}-\d{2}-\d{2}|draft)$/);
});

// Release gate, reported as TODO until it is done: neither revised document
// has an approved Effective Date yet (see also
// lib/legal-documents/legal-documents.test.ts).
test('the agreed documents have approved Effective Dates (YYYY-MM-DD), not "draft"',
  { todo: 'set both once the revised Terms and Privacy Policy are approved and published' }, () => {
    assert.match(POLICY_VERSIONS.termsOfService, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(POLICY_VERSIONS.privacyPolicy, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(POLICY_VERSIONS.communityGuidelines, /^\d{4}-\d{2}-\d{2}$/);
  });

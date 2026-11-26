// Unit tests for the sign-up Terms / Privacy consent, the 18+ confirmation
// and the draft-policy gate (redeem-waitlist-invite). Run:
//   deno test --no-lock supabase/functions/_shared/legal-policies.test.ts
import { assertEquals } from 'jsr:@std/assert@1';

import {
  ageConfirmation,
  currentPolicyConsent,
  MINIMUM_AGE as APP_MINIMUM_AGE,
  POLICY_VERSIONS as APP_VERSIONS,
} from '../../../lib/legal-policies.ts';
import {
  draftPoliciesAllowed,
  MINIMUM_AGE,
  parseAgeConfirmation,
  parsePolicyConsent,
  policiesPublished,
  POLICY_VERSIONS,
} from './legal-policies.ts';

const current = {
  terms_version: POLICY_VERSIONS.termsOfService,
  privacy_version: POLICY_VERSIONS.privacyPolicy,
  guidelines_version: POLICY_VERSIONS.communityGuidelines,
};
const parsed = {
  termsVersion: POLICY_VERSIONS.termsOfService,
  privacyVersion: POLICY_VERSIONS.privacyPolicy,
  guidelinesVersion: POLICY_VERSIONS.communityGuidelines,
};
const env = (vars: Record<string, string>) => ({ get: (k: string) => vars[k] });

Deno.test('the server and the app require the same versions and minimum age', () => {
  assertEquals(POLICY_VERSIONS, APP_VERSIONS);
  assertEquals(MINIMUM_AGE, 18);
  assertEquals(APP_MINIMUM_AGE, MINIMUM_AGE);
});

Deno.test('exactly what the app sends is accepted', () => {
  assertEquals(parsePolicyConsent(currentPolicyConsent()), parsed);
  assertEquals(parseAgeConfirmation(ageConfirmation()), 18);
});

Deno.test('missing or malformed consent is required, not accepted', () => {
  for (const raw of [undefined, null, true, 'yes', 1, [], {}, [current],
    { terms_version: POLICY_VERSIONS.termsOfService },
    { privacy_version: POLICY_VERSIONS.privacyPolicy },
    { ...current, terms_version: '' },
    { ...current, privacy_version: '   ' },
    { ...current, terms_version: 1 },
    // The Community Guidelines version is required too.
    { terms_version: POLICY_VERSIONS.termsOfService, privacy_version: POLICY_VERSIONS.privacyPolicy },
    { ...current, guidelines_version: '' },
    { ...current, guidelines_version: null },
    { accepted: true }]) {
    assertEquals(parsePolicyConsent(raw), 'required', JSON.stringify(raw));
  }
});

Deno.test('other versions (an older or newer app) are outdated', () => {
  assertEquals(parsePolicyConsent({ ...current, terms_version: '2020-01-01' }), 'outdated');
  assertEquals(parsePolicyConsent({ ...current, privacy_version: '2026-11-11' }), 'outdated');
  assertEquals(parsePolicyConsent({ ...current, terms_version: ` ${current.terms_version}` }), 'outdated');
  assertEquals(parsePolicyConsent({ ...current, guidelines_version: '2020-01-01' }), 'outdated');
});

Deno.test('extra fields are ignored; only the two versions are recorded', () => {
  assertEquals(parsePolicyConsent({ ...current, accepted_at: '1999-01-01', user_id: 'x' }), parsed);
});

Deno.test('the age confirmation must be explicit: confirmed === true and minimum_age === 18', () => {
  for (const raw of [undefined, null, true, 'yes', 18, [], {}, { confirmed: true }, { minimum_age: 18 },
    { confirmed: 'true', minimum_age: 18 }, { confirmed: 1, minimum_age: 18 }, { confirmed: false, minimum_age: 18 },
    { confirmed: true, minimum_age: 13 }, { confirmed: true, minimum_age: 17 }, { confirmed: true, minimum_age: '18' },
    { confirmed: true, minimum_age: 21 }, { confirmed: true, minimum_age: 18.5 }]) {
    assertEquals(parseAgeConfirmation(raw), 'required', JSON.stringify(raw));
  }
  assertEquals(parseAgeConfirmation({ confirmed: true, minimum_age: 18, date_of_birth: 'ignored' }), 18);
});

Deno.test('policies count as published only when all three versions are dates', () => {
  const d = '2026-12-01';
  assertEquals(policiesPublished({ termsOfService: d, privacyPolicy: d, communityGuidelines: d }), true);
  assertEquals(policiesPublished({ termsOfService: 'draft', privacyPolicy: d, communityGuidelines: d }), false);
  assertEquals(policiesPublished({ termsOfService: d, privacyPolicy: 'draft', communityGuidelines: d }), false);
  assertEquals(policiesPublished({ termsOfService: d, privacyPolicy: d, communityGuidelines: 'draft' }), false);
  assertEquals(policiesPublished({ termsOfService: '', privacyPolicy: d, communityGuidelines: d }), false);
  // The current (revised review draft) versions are not published.
  assertEquals(policiesPublished(), false);
});

Deno.test('draft agreements are allowed only on a local stack that opted in', () => {
  const on = { CACHECASE_LOCAL_ALLOW_DRAFT_POLICIES: '1' };
  assertEquals(draftPoliciesAllowed(env({ ...on, SUPABASE_URL: 'http://kong:8000' })), true);
  assertEquals(draftPoliciesAllowed(env({ ...on, SUPABASE_URL: 'http://127.0.0.1:54321' })), true);
  assertEquals(draftPoliciesAllowed(env({ ...on, SUPABASE_URL: 'http://supabase_kong_cachecase:8000' })), true);
  // Hosted projects: never, whatever the flag says.
  assertEquals(draftPoliciesAllowed(env({ ...on, SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co' })), false);
  assertEquals(draftPoliciesAllowed(env({ ...on })), false);
  // Local without the opt-in: refused.
  assertEquals(draftPoliciesAllowed(env({ SUPABASE_URL: 'http://kong:8000' })), false);
  assertEquals(draftPoliciesAllowed(env({ SUPABASE_URL: 'http://kong:8000', CACHECASE_LOCAL_ALLOW_DRAFT_POLICIES: 'true' })), false);
});

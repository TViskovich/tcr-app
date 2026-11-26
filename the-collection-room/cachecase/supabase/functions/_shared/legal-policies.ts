// What a new account must agree to and confirm (redeem-waitlist-invite):
//   * the Terms of Service, Privacy Policy and Community Guidelines versions
//     the app showed (the Terms incorporate the Guidelines) —
//     MUST match the app's lib/legal-policies.ts exactly (legal-policies.test.ts
//     checks both files agree; an app build sending other versions is refused
//     with 'consent_outdated' and creates nothing);
//   * that the person is at least MINIMUM_AGE years old (no date of birth is
//     collected — an explicit confirmation, recorded with the agreement).
//
// A version is the document's approved Effective Date (YYYY-MM-DD), or
// 'draft' while the document isn't final. While any agreed document is a
// draft, sign-up is refused ('policies_unpublished'): a draft is never
// recorded as an agreement on a hosted project. Local stacks can opt in for
// testing with CACHECASE_LOCAL_ALLOW_DRAFT_POLICIES=1 (ignored unless
// SUPABASE_URL is local).

import { isLocal } from './service-key.ts';

export const POLICY_VERSIONS = {
  // Revised review draft — Effective Date "To be assigned upon publication".
  termsOfService: 'draft',
  // Revised review draft — materially changed since the November 11, 2026
  // publication; its new effective date hasn't been approved.
  privacyPolicy: 'draft',
  // Revised review draft — Effective Date "To be assigned upon publication".
  communityGuidelines: 'draft',
} as const;

export const MINIMUM_AGE = 18;

const PUBLISHED_VERSION = /^\d{4}-\d{2}-\d{2}$/;

export function policiesPublished(
  versions: { termsOfService: string; privacyPolicy: string; communityGuidelines: string } = POLICY_VERSIONS,
): boolean {
  return PUBLISHED_VERSION.test(versions.termsOfService) && PUBLISHED_VERSION.test(versions.privacyPolicy)
    && PUBLISHED_VERSION.test(versions.communityGuidelines);
}

type Env = { get(name: string): string | undefined };

// Draft agreements may be recorded only on a local stack that opted in.
export function draftPoliciesAllowed(env: Env): boolean {
  return isLocal(env.get('SUPABASE_URL')) && env.get('CACHECASE_LOCAL_ALLOW_DRAFT_POLICIES') === '1';
}

export type PolicyConsent = { termsVersion: string; privacyVersion: string; guidelinesVersion: string };

// The request's `policy_consent` field:
//   { terms_version: string, privacy_version: string, guidelines_version: string }
// missing / malformed → 'required'; well-formed but not the current
// versions → 'outdated'; otherwise the versions that will be recorded.
export function parsePolicyConsent(raw: unknown): PolicyConsent | 'required' | 'outdated' {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'required';
  const { terms_version: terms, privacy_version: privacy, guidelines_version: guidelines } = raw as Record<string, unknown>;
  if (typeof terms !== 'string' || typeof privacy !== 'string' || typeof guidelines !== 'string'
    || !terms.trim() || !privacy.trim() || !guidelines.trim()) return 'required';
  if (terms !== POLICY_VERSIONS.termsOfService || privacy !== POLICY_VERSIONS.privacyPolicy
    || guidelines !== POLICY_VERSIONS.communityGuidelines) return 'outdated';
  return { termsVersion: terms, privacyVersion: privacy, guidelinesVersion: guidelines };
}

// The request's `age_confirmation` field: { confirmed: true, minimum_age: 18 }.
// Anything else — missing, not literally true, or a different age than the
// server requires — is 'required'. Returns the confirmed minimum age.
export function parseAgeConfirmation(raw: unknown): number | 'required' {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'required';
  const { confirmed, minimum_age: minimumAge } = raw as Record<string, unknown>;
  return confirmed === true && minimumAge === MINIMUM_AGE ? MINIMUM_AGE : 'required';
}

// What a collector agrees to and confirms — on Create Account
// (app/(auth)/sign-up.tsx), and for an existing account when updated
// policies take effect (app/account/acknowledge.tsx): the Terms of Service,
// Privacy Policy and Community Guidelines versions shown in the app, and that
// they are at least MINIMUM_AGE years old.
//
// Both are sent with the sign-up request. redeem-waitlist-invite refuses a
// request without them, or with versions other than its own
// (supabase/functions/_shared/legal-policies.ts — must stay identical;
// lib/legal-policies.test.ts and the Deno test check that), before any
// account exists. They are then recorded in public.policy_acceptances in
// the same transaction that consumes the invite.
//
// A version is the document's approved Effective Date (YYYY-MM-DD) and must
// equal the bundled document's own version (lib/legal-documents — the text
// the collector reads in the app); 'draft' while the document isn't final.
// The server refuses sign-up on a hosted project while either is 'draft'.
// When a document changes, replace the bundled copy and set the version here
// AND on the server, in one release.
//
// Pure (no React Native imports) so it is unit tested:
//   node --test lib/legal-policies.test.ts

export const POLICY_VERSIONS = {
  // Revised review draft — Effective Date "To be assigned upon publication".
  termsOfService: 'draft',
  // Revised review draft — materially changed since the November 11, 2026
  // publication; its new effective date hasn't been approved.
  privacyPolicy: 'draft',
  // Revised review draft — Effective Date "To be assigned upon publication".
  communityGuidelines: 'draft',
} as const;

// CacheCase is for people 18 and older (Terms section 2, Privacy Policy
// section 9). Confirmed explicitly at sign-up; no date of birth is collected.
export const MINIMUM_AGE = 18;

// Exactly what the sign-up request carries as `policy_consent`.
export type PolicyConsent = { terms_version: string; privacy_version: string; guidelines_version: string };

export function currentPolicyConsent(): PolicyConsent {
  return {
    terms_version: POLICY_VERSIONS.termsOfService,
    privacy_version: POLICY_VERSIONS.privacyPolicy,
    guidelines_version: POLICY_VERSIONS.communityGuidelines,
  };
}

// Exactly what the sign-up request carries as `age_confirmation`.
export type AgeConfirmation = { confirmed: true; minimum_age: number };

export function ageConfirmation(): AgeConfirmation {
  return { confirmed: true, minimum_age: MINIMUM_AGE };
}

import { ageConfirmation, currentPolicyConsent } from '@/lib/legal-policies';
import { supabase } from '@/lib/supabase';

// Existing accounts and updated policies (server:
// supabase/migrations/20261205113000_policy_acknowledgment.sql). Once the
// owners activate a set of required versions, a signed-in collector who
// hasn't agreed to exactly those versions is held by the server — every read
// comes back empty and every write fails — until they acknowledge. The app
// shows app/account/acknowledge.tsx instead of itself while that's so (via
// lib/account-lifecycle.tsx, status 'policy_required').

// The server's view of this collector, as returned by my_policy_status().
export type PolicyStatus = {
  configured: boolean;
  active: boolean;
  pending: boolean;
  effectiveAt: string | null;
  termsVersion: string | null;
  privacyVersion: string | null;
  guidelinesVersion: string | null;
  minimumAge: number | null;
};

const NOT_REQUIRED: PolicyStatus = {
  configured: false, active: false, pending: false, effectiveAt: null,
  termsVersion: null, privacyVersion: null, guidelinesVersion: null, minimumAge: null,
};

type RemoteStatus = {
  configured?: boolean; active?: boolean; pending?: boolean; effective_at?: string | null;
  terms_version?: string | null; privacy_version?: string | null; guidelines_version?: string | null; minimum_age?: number | null;
} | null;

// 'error' when it couldn't be determined (the caller keeps what it knew).
// A database without the acknowledgment migration has nothing to require.
export async function fetchPolicyStatus(): Promise<PolicyStatus | 'error'> {
  const { data, error } = await supabase.rpc('my_policy_status');
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return NOT_REQUIRED;
    if (__DEV__) console.warn('[PolicyAcknowledgment] status check failed:', error.message);
    return 'error';
  }
  const s = data as RemoteStatus;
  if (!s) return NOT_REQUIRED;
  return {
    configured: s.configured === true,
    active: s.active === true,
    pending: s.pending === true,
    effectiveAt: s.effective_at ?? null,
    termsVersion: s.terms_version ?? null,
    privacyVersion: s.privacy_version ?? null,
    guidelinesVersion: s.guidelines_version ?? null,
    minimumAge: typeof s.minimum_age === 'number' ? s.minimum_age : null,
  };
}

// Does this app build carry the documents the server requires? If not, it
// can't record an agreement to them (the server would refuse: 'outdated') —
// the collector needs to update the app first.
export function appHasRequiredVersions(status: PolicyStatus): boolean {
  const app = currentPolicyConsent();
  return status.termsVersion === app.terms_version
    && status.privacyVersion === app.privacy_version
    && status.guidelinesVersion === app.guidelines_version;
}

export type AcknowledgeResult =
  | { ok: true }
  | { ok: false; reason: 'outdated' | 'age_confirmation_required' | 'account_unavailable' | 'not_authenticated' | 'network' };

// Records the agreement to the versions bundled in this app, with the 18+
// confirmation. The server records only the required versions.
export async function acknowledgePolicies(): Promise<AcknowledgeResult> {
  const consent = currentPolicyConsent();
  const { data, error } = await supabase.rpc('acknowledge_policies', {
    p_terms_version: consent.terms_version,
    p_privacy_version: consent.privacy_version,
    p_guidelines_version: consent.guidelines_version,
    p_age_confirmed_minimum: ageConfirmation().minimum_age,
  });
  if (error) return { ok: false, reason: 'network' };
  switch (data as string) {
    case 'acknowledged':
    case 'already_acknowledged':
    case 'not_required':
      return { ok: true };
    case 'outdated':
    case 'age_confirmation_required':
    case 'account_unavailable':
    case 'not_authenticated':
      return { ok: false, reason: data as 'outdated' | 'age_confirmation_required' | 'account_unavailable' | 'not_authenticated' };
    default:
      return { ok: false, reason: 'network' };
  }
}

// Test-account setup for UI suites that are NOT about the onboarding
// introduction. Every fixture account these suites create is brand new — after
// the INTRO_OFFERED_FROM cutoff — and a development build always offers the
// introduction (ONBOARDING_AVAILABLE is true under __DEV__), so without a
// record each signed-in collector would stop on the Welcome screen.
//
// The record is the app's own: built by lib/onboarding/intro-record.ts's
// makeIntroRecord under INTRO_METADATA_KEY, exactly as markIntroComplete
// stores it in Supabase Auth user_metadata when a collector finishes the
// introduction. Nothing in the app is bypassed: the intro gate reads this
// record and decides 'completed', as it would for a collector who finished it.
//
// The suites that test first-run behaviour (onboarding-ui.mjs and
// ../ios/onboarding-first-run.mjs) create their accounts WITHOUT it.
//
// Use:  user_metadata: { username, display_name, ...completedIntroMetadata() }
import { INTRO_METADATA_KEY, makeIntroRecord } from '../../../lib/onboarding/intro-record.ts';

/** user_metadata entries for an account that has already finished the introduction. */
export function completedIntroMetadata(now = new Date()) {
  return { [INTRO_METADATA_KEY]: makeIntroRecord('finished', now) };
}

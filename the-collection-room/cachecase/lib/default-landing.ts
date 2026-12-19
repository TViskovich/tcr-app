// Where a signed-in collector lands: after signing in, on a cold launch,
// and when an account gate (pending deletion, suspension, policy
// acknowledgment) lets them back into the app.
//
// TEMPORARY: while the community is small the Feed is mostly empty, so
// collectors land on their own Profile instead. The Feed stays the Home tab
// and reachable as before. To go back to landing on the Feed, set this to
// '/(tabs)' — nothing else needs to change.
//
// WHEN THE ONBOARDING WALKTHROUGH MERGES (feature/onboarding-walkthrough):
// its redirect after the collector finishes or skips the introduction —
// `if (onIntroScreen) router.replace('/(tabs)')` in app/_layout.tsx — must
// use DEFAULT_LANDING instead of the Feed route, or finishing or skipping
// onboarding lands on the Feed. The /onboarding screen is not the Feed's
// path, so the one-time launch move below will not catch it. The same merge
// conflicts with the DEFAULT_LANDING assertion in
// lib/policy-acknowledgment.test.ts; keep DEFAULT_LANDING there.
export const DEFAULT_LANDING = '/(tabs)/profile' as const;

// The Home tab's own path (app/(tabs)/index.tsx). A launch with no deep link
// opens here, which is what the one-time landing redirect replaces.
export const FEED_PATH = '/';

// The one-time launch landing, per signed-in account per launch. `redirect`
// is true only while the move from the Feed to DEFAULT_LANDING is still due.
export type Landing = { userId: string; redirect: boolean } | null;

// Next landing state. Decided the first time the app is shown for an account
// (appShown: signed in, no recovery hold, no account gate on screen): the
// move is due only if the app opened on the Feed's path — a deep link or
// notification into any other screen is left alone. Once the collector has
// left the Feed's path the move is done, and every later visit to the Feed
// (tab taps, back, session refreshes, foregrounding) stays on the Feed.
// Returns `prev` itself when nothing changes.
export function nextLanding(
  prev: Landing,
  input: { userId: string | null; appShown: boolean; pathname: string },
): Landing {
  if (!input.appShown || !input.userId) return prev;
  if (prev?.userId !== input.userId) return { userId: input.userId, redirect: input.pathname === FEED_PATH };
  if (prev.redirect && input.pathname !== FEED_PATH) return { userId: input.userId, redirect: false };
  return prev;
}

// Whether the move to DEFAULT_LANDING should happen now.
export function landingDue(landing: Landing, userId: string | null, pathname: string): boolean {
  return !!landing && !!userId && landing.userId === userId && landing.redirect && pathname === FEED_PATH;
}

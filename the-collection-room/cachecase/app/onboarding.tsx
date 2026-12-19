// The introduction shown automatically after a new account's first sign-in
// (app/_layout.tsx routes here while lib/onboarding/intro-gate.ts says
// 'show', and away from here otherwise — so it can't be opened by a link
// once completed, and every account restriction still takes precedence).
import { OnboardingScreen } from '@/components/onboarding/onboarding-screen';

export default function OnboardingRoute() {
  return <OnboardingScreen mode="first-run" />;
}

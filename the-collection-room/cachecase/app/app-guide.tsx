// Dashboard → App Guide: the same onboarding screens, replayable any time.
// Leaving returns to the Dashboard; the account's completion record is not
// read or changed.
import { OnboardingScreen } from '@/components/onboarding/onboarding-screen';

export default function AppGuideRoute() {
  return <OnboardingScreen mode="replay" />;
}

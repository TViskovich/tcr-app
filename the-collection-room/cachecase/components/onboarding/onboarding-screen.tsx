// The onboarding screens as a route, in either of two modes:
//   'first-run' (app/onboarding.tsx) — shown automatically after a new
//     account's first sign-in. Finishing or Skip records completion for the
//     account; the root layout then opens the app.
//   'replay' (app/app-guide.tsx) — the Dashboard's App Guide. Finishing or
//     Close returns to the Dashboard; the completion record is not touched.
import { useFonts } from 'expo-font';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { markIntroComplete } from '@/lib/onboarding/intro-gate';

import { OnboardingFlow } from './onboarding-flow';
import { FONT_FILES, OB } from './onboarding-theme';

function parseDevScroll(value: string | undefined): number | 'max' | undefined {
  if (!__DEV__ || value === undefined) return undefined;
  if (value === 'max') return 'max';
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function OnboardingScreen({ mode }: { mode: 'first-run' | 'replay' }) {
  const router = useRouter();
  const { session } = useAuth();
  // Development only: ?step=0–3&scrollY=<points|max> opens a step directly,
  // for side-by-side captures against the design export. Ignored in release.
  const params = useLocalSearchParams<{ step?: string; scrollY?: string }>();
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);

  // A failed font load falls back to the system font rather than blocking.
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: OB.ink }} />;

  const userId = session?.user.id;
  const complete = (outcome: 'finished' | 'skipped') => {
    if (userId) markIntroComplete(userId, outcome);
  };
  const leaveReplay = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/dashboard');
  };

  return (
    <OnboardingFlow
      // A new dev capture link (different params) restarts the walkthrough.
      key={__DEV__ ? `${params.step ?? ''}:${params.scrollY ?? ''}` : 'flow'}
      exit={
        mode === 'first-run'
          ? { label: 'Skip', hint: 'Skips the introduction and opens CacheCase', onPress: () => complete('skipped') }
          : { label: 'Close', hint: 'Returns to the Dashboard', onPress: leaveReplay }
      }
      onFinish={mode === 'first-run' ? () => complete('finished') : leaveReplay}
      initialStep={__DEV__ && params.step ? Number(params.step) || 0 : 0}
      devScrollY={parseDevScroll(params.scrollY)}
    />
  );
}

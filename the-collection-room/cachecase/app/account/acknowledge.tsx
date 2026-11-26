import { Stack } from 'expo-router';

import { PolicyAcknowledgmentScreen } from '@/components/account/policy-acknowledgment-screen';

// Shown instead of the app while updated policies are in effect and this
// account hasn't acknowledged them — app/_layout.tsx redirects here and back
// out again once the server records the acknowledgment.
export default function PolicyAcknowledgmentRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <PolicyAcknowledgmentScreen />
    </>
  );
}

import { useLocalSearchParams } from 'expo-router';

import { PolicyReader } from '@/components/legal/policy-reader';
import { legalDocument } from '@/lib/legal-documents';

// Signed-out policy reader — opened from Create Account's Terms of Service /
// Privacy Policy links. It's pushed on top of Create Account, so Back
// returns there with everything typed (and the agreement box) unchanged.
export default function AuthPolicyScreen() {
  const { document } = useLocalSearchParams<{ document: string }>();
  return <PolicyReader document={legalDocument(document)} fallbackHref="/(auth)/login" />;
}

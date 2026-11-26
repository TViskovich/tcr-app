import { useLocalSearchParams } from 'expo-router';

import { PolicyReader } from '@/components/legal/policy-reader';
import { legalDocument } from '@/lib/legal-documents';

// Signed-in policy reader — opened from Dashboard → Legal & Policies.
export default function AccountPolicyScreen() {
  const { document } = useLocalSearchParams<{ document: string }>();
  return <PolicyReader document={legalDocument(document)} fallbackHref="/account/legal" reserveTabBar />;
}

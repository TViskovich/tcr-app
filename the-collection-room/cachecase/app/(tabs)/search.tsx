import { useEffect } from 'react';
import { View } from 'react-native';

import { useRouter } from 'expo-router';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { requestDiscoverSection } from '@/lib/discover-section';

// Search now lives in Discover (app/(tabs)/index.tsx → Search section,
// components/discover/discover-search.tsx). This route stays so old links
// and deep links to /search still work: it opens Discover on Search.
export default function SearchRedirect() {
  const router = useRouter();
  useEffect(() => {
    requestDiscoverSection('search');
    router.navigate('/');
  }, [router]);
  return <View style={{ flex: 1, backgroundColor: PV2.bg }} />;
}

// Individual CacheBooth booth page, opened from a booth directory's Visit
// Booth button (Booths list). The route param is the Booths list fixture id;
// the page content is static fixture data (components/cachebooth/booth-page).
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BoothPage } from '@/components/cachebooth/booth-page/booth-page';
import { getBoothPage } from '@/components/cachebooth/booth-page/booth-page-content';
import { BoothPageHeader } from '@/components/cachebooth/booth-page/booth-page-header';
import { CB } from '@/components/cachebooth/cachebooth-theme';

export default function BoothScreen() {
  const { boothId } = useLocalSearchParams<{ boothId: string }>();
  const booth = typeof boothId === 'string' ? getBoothPage(boothId) : null;

  if (!booth) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <BoothPageHeader />
        <View style={styles.missing}>
          <Text style={styles.missingText}>This booth isn’t available.</Text>
        </View>
      </SafeAreaView>
    );
  }
  return <BoothPage booth={booth} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: CB.bg,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missingText: {
    color: CB.textTertiary,
    fontSize: 15,
  },
});

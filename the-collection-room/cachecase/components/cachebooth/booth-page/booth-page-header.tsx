import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { CacheCaseLogo } from '@/components/brand/cachecase-logo';

import { CB, CB_GUTTER } from '../cachebooth-theme';

const HEADER_HEIGHT = 52;
const LOGO_HEIGHT = 28;
const ARROW_SIZE = 26;

// Booth page header: back arrow on the left, the CacheCase wordmark centered.
// Back pops to the previous screen (the Booths list keeps its state), or
// opens CacheBooth when there is nothing to pop.
export function BoothPageHeader() {
  const router = useRouter();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/cachebooth');
  };

  return (
    <View style={styles.row}>
      <View style={styles.logo} pointerEvents="none" accessible accessibilityRole="header" accessibilityLabel="CacheCase">
        <CacheCaseLogo variant="light" size={LOGO_HEIGHT} />
      </View>
      <Pressable
        onPress={goBack}
        hitSlop={10}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Back">
        <BackArrow />
      </Pressable>
    </View>
  );
}

function BackArrow() {
  return (
    <Svg width={ARROW_SIZE} height={ARROW_SIZE} viewBox="0 0 24 24">
      <Path
        d="M20 12 H4.5 M11 5 L4 12 L11 19"
        stroke={CB.textPrimary}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  row: {
    height: HEADER_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: CB_GUTTER - 6,
  },
  logo: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});

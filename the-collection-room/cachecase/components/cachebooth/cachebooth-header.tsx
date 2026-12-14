import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';

// Approved CacheBooth logo: a transparent PNG cropped to the artwork with a
// little padding for its glow (1190x705).
const LOGO = require('@/assets/brand/cachebooth-logo.png');
const LOGO_ASPECT = 1190 / 705;
// Share of the screen width the logo image spans.
const LOGO_WIDTH_RATIO = 0.7;
// Space between the logo and the Live / Booths / Directory selector.
const LOGO_BOTTOM_SPACING = 8;

// Shared CacheBooth header, shown above the section selector for Live,
// Booths and Directory alike.
export function CacheBoothHeader() {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.round(windowWidth * LOGO_WIDTH_RATIO);
  const height = Math.round(width / LOGO_ASPECT);

  return (
    <View style={styles.container} accessible accessibilityRole="header" accessibilityLabel="CacheBooth">
      <Image source={LOGO} style={{ width, height }} resizeMode="contain" accessibilityIgnoresInvertColors />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingBottom: LOGO_BOTTOM_SPACING,
  },
});

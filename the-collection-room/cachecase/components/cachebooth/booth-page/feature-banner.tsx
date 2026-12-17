import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { CB, CB_GUTTER } from '../cachebooth-theme';
import { BoothArt } from './booth-art';
import type { FeatureBanner } from './booth-page-content';

// Width / height of the wide Selling / Chat Room / Bulletin banners.
const BANNER_ASPECT = 2.36;
const BANNER_RADIUS = 14;

// One wide rounded banner image. Display only: not pressable.
export function FeatureBannerImage({ banner }: { banner: FeatureBanner }) {
  const { width: windowWidth } = useWindowDimensions();
  const width = windowWidth - CB_GUTTER * 2;
  return (
    <View
      style={[styles.banner, { height: Math.round(width / BANNER_ASPECT) }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${banner.title} banner`}>
      <BoothArt source={banner.image} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: CB_GUTTER,
    borderRadius: BANNER_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: CB.cardBorder,
    overflow: 'hidden',
  },
});

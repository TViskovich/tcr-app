import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type ImageSourcePropType } from 'react-native';

import type { BoothAvatar } from './booth-page-content';

type Props = {
  source?: ImageSourcePropType;
};

// Neutral stand-in, darker toward the bottom-right, used wherever a booth has
// no artwork yet. Same box as the image, so adding art changes no layout.
const PLACEHOLDER = ['#2A2A31', '#18181D'] as const;

// Fills its parent: a local image when given, otherwise the neutral
// placeholder. Decorative only.
export function BoothArt({ source }: Props) {
  if (source) {
    return (
      <Image
        source={source}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <LinearGradient
      colors={PLACEHOLDER}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    />
  );
}

// Round avatar of the given diameter: the avatar image (a logo contained on
// its backdrop color, or a full-bleed image), or the neutral placeholder.
export function BoothAvatarImage({ avatar, size }: { avatar?: BoothAvatar; size: number }) {
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (!avatar) {
    return (
      <View style={[styles.circle, circle]}>
        <BoothArt />
      </View>
    );
  }
  if (avatar.backdrop) {
    const inset = Math.round(size * 0.17);
    return (
      <View style={[styles.circle, circle, { backgroundColor: avatar.backdrop, padding: inset }]}>
        <Image source={avatar.source} style={styles.fill} contentFit="contain" accessibilityIgnoresInvertColors />
      </View>
    );
  }
  return (
    <View style={[styles.circle, circle]}>
      <BoothArt source={avatar.source} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    overflow: 'hidden',
  },
  fill: {
    flex: 1,
  },
});

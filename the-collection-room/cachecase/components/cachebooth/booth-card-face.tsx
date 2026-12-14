import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { BoothCardContent } from './cachebooth-content';
import { CB, CB_CARD_RADIUS } from './cachebooth-theme';

type Props = {
  content: BoothCardContent;
  style?: StyleProp<ViewStyle>;
  titleSize?: number;
  // When set, the whole card is one button.
  onPress?: () => void;
  accessibilityHint?: string;
};

// The shared card surface every CacheBooth card uses: a static, neutral
// panel with the title/subtitle anchored bottom-left (where artwork and
// overlay text will sit once real content exists). No shimmer or pulsing —
// it is a placeholder, not a loading state. A card can carry a local
// background image (with a dark fade under the text so it stays legible)
// and can be made pressable as a whole.
export function BoothCardFace({ content, style, titleSize = 16, onPress, accessibilityHint }: Props) {
  const label = [content.title, content.subtitle].filter(Boolean).join(', ');
  const body = (
    <>
      {content.background ? (
        <>
          <Image source={content.background} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient colors={SCRIM} style={StyleSheet.absoluteFill} pointerEvents="none" />
        </>
      ) : null}
      <View style={styles.text}>
        <Text style={[styles.title, { fontSize: titleSize }]} numberOfLines={1}>
          {content.title}
        </Text>
        {content.subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {content.subtitle}
          </Text>
        ) : null}
      </View>
    </>
  );

  if (onPress) {
    return (
      <Pressable
        style={({ pressed }) => [styles.card, style, pressed && styles.pressed]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}>
        {body}
      </Pressable>
    );
  }
  return (
    <View style={[styles.card, style]} accessible accessibilityLabel={label}>
      {body}
    </View>
  );
}

// Transparent at the top, darkening toward the title and subtitle.
const SCRIM = ['rgba(0,0,0,0)', 'rgba(0,0,0,0.65)'] as const;

const styles = StyleSheet.create({
  card: {
    backgroundColor: CB.card,
    borderColor: CB.cardBorder,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: CB_CARD_RADIUS,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  pressed: {
    opacity: 0.85,
  },
  text: {
    padding: 12,
    gap: 2,
  },
  title: {
    color: CB.textSecondary,
    fontWeight: '700',
  },
  subtitle: {
    color: CB.textTertiary,
    fontSize: 13,
    fontWeight: '500',
  },
});

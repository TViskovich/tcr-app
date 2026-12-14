import { Image } from 'expo-image';
import type { ImageSourcePropType } from 'react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { ConversationHeader } from '@/components/conversation/conversation-header';
import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';

const LOGO_SIZE = 44;

type Props = {
  title: string;
  subtitle: string;
  logo?: ImageSourcePropType;
  topInset: number;
  // The ⋯ menu (Refresh now; room settings later). Without it the ⋯ is a
  // visual placeholder, not a button, so it can't look like a broken action.
  onOptions?: () => void;
};

// Chat room header: the DM thread's glass header (back, logo, name,
// subtitle) with Back returning to the Chat Rooms hub, plus the ⋯ menu.
export function RoomHeader({ title, subtitle, logo, topInset, onOptions }: Props) {
  return (
    <ConversationHeader
      title={title}
      subtitle={subtitle}
      avatarUrl={null}
      topInset={topInset}
      backFallbackHref="/cachebooth-room"
      avatar={logo ? <Image source={logo} style={styles.logo} contentFit="cover" accessibilityIgnoresInvertColors /> : undefined}
      trailing={
        onOptions ? (
          <Pressable
            onPress={onOptions}
            hitSlop={6}
            style={({ pressed }) => [styles.options, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Room options">
            <IconSymbol name="ellipsis" size={20} color={PV2.textSecondary} />
          </Pressable>
        ) : (
          <View style={styles.options} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <IconSymbol name="ellipsis" size={20} color={PV2.textSecondary} />
          </View>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: CHAT.glassBorder,
  },
  options: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CHAT.controlBg,
    borderWidth: 1,
    borderColor: CHAT.controlBorder,
  },
  pressed: {
    opacity: 0.6,
  },
});

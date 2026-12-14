import { Image } from 'expo-image';
import type { ImageSourcePropType } from 'react-native';
import { StyleSheet, View } from 'react-native';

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
};

// Chat room header: the DM thread's glass header (back, logo, name,
// subtitle) with Back returning to the Chat Rooms hub, plus a ⋯ reserved for room
// settings. The ⋯ is a visual placeholder (not a button) until those exist,
// so it can't look like a broken action.
export function RoomHeader({ title, subtitle, logo, topInset }: Props) {
  return (
    <ConversationHeader
      title={title}
      subtitle={subtitle}
      avatarUrl={null}
      topInset={topInset}
      backFallbackHref="/cachebooth-room"
      avatar={logo ? <Image source={logo} style={styles.logo} contentFit="cover" accessibilityIgnoresInvertColors /> : undefined}
      trailing={
        <View style={styles.options} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <IconSymbol name="ellipsis" size={20} color={PV2.textSecondary} />
        </View>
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
});

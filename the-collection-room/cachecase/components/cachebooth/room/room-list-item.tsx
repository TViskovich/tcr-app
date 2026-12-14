import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ChatRoom } from '@/components/cachebooth/chat-rooms';
import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';

const LOGO_SIZE = 44;
const PIN_SIZE = 36;

type Props = {
  room: ChatRoom;
  pinned: boolean;
  onPress: () => void;
  onTogglePin: () => void;
};

// One room in the Chat Rooms hub, laid out like the room's own header:
// logo, name and description, then a pin toggle and a chevron. The row
// opens the room; the pin is its own button.
export function RoomListItem({ room, pinned, onPress, onTogglePin }: Props) {
  return (
    <View style={styles.card}>
      <Pressable
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${room.name}, ${room.description}`}
        accessibilityHint="Opens the chat room">
        <Image source={room.logo} style={styles.logo} contentFit="cover" accessibilityIgnoresInvertColors />
        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={1}>
            {room.name}
          </Text>
          <Text style={styles.description} numberOfLines={1}>
            {room.description}
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={onTogglePin}
        hitSlop={6}
        style={({ pressed }) => [styles.pin, pinned && styles.pinActive, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${pinned ? 'Unpin' : 'Pin'} ${room.name}`}
        accessibilityState={{ selected: pinned }}>
        <IconSymbol name={pinned ? 'pin.fill' : 'pin'} size={17} color={pinned ? CHAT.accent : PV2.textSecondary} />
      </Pressable>
      <Pressable
        onPress={onPress}
        hitSlop={6}
        style={styles.chevron}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <IconSymbol name="chevron.right" size={16} color={PV2.textTertiary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 8,
    borderRadius: 22,
    backgroundColor: CHAT.glassBg,
    borderWidth: 1,
    borderColor: CHAT.glassBorder,
    borderTopColor: 'rgba(255,255,255,0.13)',
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pressed: {
    opacity: 0.6,
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: CHAT.glassBorder,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
    color: PV2.textPrimary,
    letterSpacing: 0.1,
  },
  description: {
    fontSize: 13,
    color: PV2.textTertiary,
  },
  pin: {
    width: PIN_SIZE,
    height: PIN_SIZE,
    borderRadius: PIN_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CHAT.controlBg,
    borderWidth: 1,
    borderColor: CHAT.controlBorder,
  },
  pinActive: {
    backgroundColor: CHAT.accentSoft,
    borderColor: CHAT.accentBorder,
  },
  chevron: {
    width: 24,
    height: PIN_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

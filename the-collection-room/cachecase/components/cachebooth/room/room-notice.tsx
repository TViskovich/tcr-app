import { StyleSheet, Text, View } from 'react-native';

import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';

// Compact panel under a room's header: the welcome text now, room
// announcements later.
export function RoomNotice({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.panel} accessible accessibilityLabel={`${title}. ${body}`}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginHorizontal: 12,
    marginBottom: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: CHAT.controlBg,
    borderWidth: 1,
    borderColor: CHAT.controlBorder,
    gap: 2,
  },
  title: {
    color: PV2.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  body: {
    color: PV2.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
});

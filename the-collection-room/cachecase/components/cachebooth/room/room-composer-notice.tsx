import { StyleSheet, Text, View } from 'react-native';

import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';

// A line above the room composer (a send cooldown, a refused send), or, with
// `replacesComposer`, the panel shown instead of it (muted, read-only room),
// in the room notice's style.
export function RoomComposerNotice({
  message,
  replacesComposer,
  bottomPadding = 0,
}: {
  message: string;
  replacesComposer?: boolean;
  bottomPadding?: number;
}) {
  if (!replacesComposer) {
    return (
      <Text style={styles.line} accessibilityLiveRegion="polite">
        {message}
      </Text>
    );
  }
  return (
    <View style={[styles.outer, { paddingBottom: bottomPadding }]}>
      <View style={styles.panel} accessible accessibilityLiveRegion="polite" accessibilityLabel={message}>
        <Text style={styles.panelText}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    marginHorizontal: 24,
    marginTop: 6,
    color: PV2.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  outer: {
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  panel: {
    minHeight: 58,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 29,
    backgroundColor: CHAT.glassBg,
    borderWidth: 1,
    borderColor: CHAT.glassBorder,
  },
  panelText: {
    color: PV2.textSecondary,
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
  },
});

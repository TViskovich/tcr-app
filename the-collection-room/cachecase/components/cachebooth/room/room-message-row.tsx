import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ChatAvatar } from '@/components/conversation/chat-avatar';
import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { formatMessageTimestamp, type RoomMessage } from '@/lib/cachebooth-room-messages';

const AVATAR_SIZE = 40;
const AVATAR_GAP = 12;
const SIDE_PADDING = 16;

type Props = {
  message: RoomMessage;
  // First message of a run by one author: shows avatar, name and time.
  // Otherwise only the text, aligned under the previous message's text.
  startsGroup: boolean;
  now: Date;
};

// One message in the chronological room layout (avatar left, name + time
// line, text underneath; no left/right bubbles). The body is a single slot
// (MessageBody) so images, shared items, reactions or reply context can be
// added there later without changing the row.
export const RoomMessageRow = memo(function RoomMessageRow({ message, startsGroup, now }: Props) {
  const time = formatMessageTimestamp(message.createdAt, now);
  const label = `${message.authorName}${message.isAdmin ? ', administrator' : ''}, ${time}. ${message.body}`;

  if (!startsGroup) {
    return (
      <View style={[styles.row, styles.continuation]} accessible accessibilityLabel={label}>
        <View style={styles.avatarColumn} />
        <MessageBody message={message} />
      </View>
    );
  }

  return (
    <View style={[styles.row, styles.groupStart]} accessible accessibilityLabel={label}>
      <ChatAvatar uri={message.avatarUrl} name={message.authorName} size={AVATAR_SIZE} />
      <View style={styles.content}>
        <View style={styles.meta}>
          <Text style={styles.name} numberOfLines={1}>
            {message.authorName}
          </Text>
          {message.isAdmin ? <AdminBadge /> : null}
          <Text style={styles.time} numberOfLines={1}>
            {time}
          </Text>
        </View>
        <MessageBody message={message} />
      </View>
    </View>
  );
});

function MessageBody({ message }: { message: RoomMessage }) {
  return (
    <View style={styles.body}>
      <Text style={styles.text}>{message.body}</Text>
    </View>
  );
}

function AdminBadge() {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>ADMIN</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    paddingHorizontal: SIDE_PADDING,
    gap: AVATAR_GAP,
  },
  groupStart: {
    paddingTop: 14,
  },
  continuation: {
    paddingTop: 3,
  },
  avatarColumn: {
    width: AVATAR_SIZE,
  },
  content: {
    flex: 1,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  name: {
    flexShrink: 1,
    color: PV2.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  time: {
    flexShrink: 0,
    color: CHAT.timestamp,
    fontSize: 12,
  },
  body: {
    flex: 1,
  },
  text: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 15,
    lineHeight: 21,
  },
  badge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: CHAT.accent,
  },
  badgeText: {
    color: CHAT.onAccent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});

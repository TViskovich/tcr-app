import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ChatAvatar } from '@/components/conversation/chat-avatar';
import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { formatMessageTimestamp, type RoomMessage, type RoomModeration } from '@/lib/cachebooth-room-messages';

const AVATAR_SIZE = 40;
const AVATAR_GAP = 12;
const SIDE_PADDING = 16;

// What a row shows: a stored message, or this device's own send that the
// server has not confirmed yet (status 'sending' or 'failed').
export type RoomRowMessage = Pick<RoomMessage, 'id' | 'authorId' | 'authorName' | 'avatarUrl' | 'badge' | 'createdAt' | 'body'>;

// 'sent' means the server stored it, nothing more: it is not a delivery or
// read receipt, and other members may not see it (blocks, moderation).
export type RoomRowStatus = 'sending' | 'failed' | 'sent';

type Props = {
  message: RoomRowMessage;
  // First message of a run by one author: shows avatar, name and time.
  // Otherwise only the text, aligned under the previous message's text.
  startsGroup: boolean;
  now: Date;
  status?: RoomRowStatus;
  // The viewer's OWN message is hidden or removed by moderation: only they
  // can still see it. (Never set on anyone else's message.)
  moderation?: RoomModeration | null;
  // Failed send: tap for Try Again / Edit.
  onPress?: () => void;
  // Own message: delete. Someone else's: report.
  onLongPress?: () => void;
};

const BADGE_LABEL = { admin: 'ADMIN', moderator: 'MOD' } as const;
const BADGE_SPOKEN = { admin: ', room admin', moderator: ', room moderator' } as const;
const MODERATION_LABEL: Record<RoomModeration, string> = {
  hidden: 'Hidden by a moderator · Other members can’t see this message',
  removed: 'Removed by a moderator · Other members can’t see this message',
};
const STATUS_LABEL: Record<RoomRowStatus, string> = {
  sending: 'Sending…',
  failed: 'Not sent · Tap to try again',
  sent: 'Sent',
};

// One message in the chronological room layout (avatar left, name + time
// line, text underneath; no left/right bubbles). The body is a single slot
// (MessageBody) so images, shared items, reactions or reply context can be
// added there later without changing the row. Badges come only from the
// sender's room role (never global admin status).
export const RoomMessageRow = memo(function RoomMessageRow({
  message,
  startsGroup,
  now,
  status,
  moderation,
  onPress,
  onLongPress,
}: Props) {
  const time = status === 'sending' || status === 'failed' ? 'Now' : formatMessageTimestamp(message.createdAt, now);
  const badge = message.badge ? BADGE_SPOKEN[message.badge] : '';
  const note = moderation ? MODERATION_LABEL[moderation] : status ? STATUS_LABEL[status] : null;
  const label = `${message.authorName}${badge}, ${time}. ${message.body}${note ? `. ${note}` : ''}`;
  const interactive = !!onPress || !!onLongPress;
  const hint =
    status === 'failed' ? 'Shows options to try again or edit' : onLongPress ? 'Long press for message options' : undefined;

  const content = startsGroup ? (
    <>
      <ChatAvatar uri={message.avatarUrl} name={message.authorName} size={AVATAR_SIZE} />
      <View style={styles.content}>
        <View style={styles.meta}>
          <Text style={styles.name} numberOfLines={1}>
            {message.authorName}
          </Text>
          {message.badge ? <RoleBadge label={BADGE_LABEL[message.badge]} /> : null}
          <Text style={styles.time} numberOfLines={1}>
            {time}
          </Text>
        </View>
        <MessageBody message={message} status={status} moderation={moderation} />
      </View>
    </>
  ) : (
    <>
      <View style={styles.avatarColumn} />
      <MessageBody message={message} status={status} moderation={moderation} />
    </>
  );

  const rowStyle = [styles.row, startsGroup ? styles.groupStart : styles.continuation];
  if (!interactive) {
    return (
      <View style={rowStyle} accessible accessibilityLabel={label}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      style={({ pressed }) => [...rowStyle, pressed && styles.pressed]}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityActions={onLongPress ? [{ name: 'longpress', label: 'Message options' }] : undefined}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'longpress') onLongPress?.();
      }}>
      {content}
    </Pressable>
  );
});

function MessageBody({
  message,
  status,
  moderation,
}: {
  message: RoomRowMessage;
  status?: RoomRowStatus;
  moderation?: RoomModeration | null;
}) {
  return (
    <View style={styles.body}>
      <Text style={[styles.text, (status === 'sending' || moderation) && styles.textMuted]}>{message.body}</Text>
      {moderation ? (
        <Text style={[styles.status, styles.statusModerated]}>{MODERATION_LABEL[moderation]}</Text>
      ) : status ? (
        <Text style={[styles.status, status === 'failed' && styles.statusFailed]}>{STATUS_LABEL[status]}</Text>
      ) : null}
    </View>
  );
}

function RoleBadge({ label }: { label: string }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{label}</Text>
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
  textMuted: {
    opacity: 0.6,
  },
  status: {
    marginTop: 2,
    color: CHAT.timestamp,
    fontSize: 12,
  },
  statusFailed: {
    color: PV2.statusNegative,
    fontWeight: '600',
  },
  statusModerated: {
    color: PV2.statusNegative,
  },
  pressed: {
    backgroundColor: 'rgba(255,255,255,0.04)',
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

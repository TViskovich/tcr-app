// CacheBooth chat room (Community Expansion): database-backed.
//
// The route parameter is the room's database id (from the Chat Rooms hub).
// Everything comes from the server through hooks/use-chat-room-messages.ts:
// the room (only if this collector may read it), their own mute or ban, the
// newest 50 messages and older pages on scroll, sends with a client nonce,
// author deletion, and reporting through the shared report sheet. History is
// refreshed on entry, whenever the room comes back into view or the app
// returns to the foreground, and from the ⋯ menu.
//
// Live updates (CR4): hooks/use-chat-room-realtime.ts listens on the
// collector's private signal topic and asks for re-reads; content still comes
// only from the secured RPCs. New messages scroll into view when the reader is
// at (or near) the newest message; someone reading older messages keeps their
// place and sees a "New messages" button instead.
//
// A sent message is one the server stored; that is all "Sent" means. Blocks
// can still hide it from other members. When moderation hides or removes an
// author's own message, the server tells that author alone (state only), and
// the row says other members can't see it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoomComposer } from '@/components/cachebooth/room/room-composer';
import { RoomComposerNotice } from '@/components/cachebooth/room/room-composer-notice';
import { RoomHeader } from '@/components/cachebooth/room/room-header';
import { RoomMessageRow, type RoomRowMessage, type RoomRowStatus } from '@/components/cachebooth/room/room-message-row';
import { RoomNotice } from '@/components/cachebooth/room/room-notice';
import { CHAT } from '@/components/conversation/conversation-theme';
import { useReportFlow } from '@/components/moderation/report-sheet';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { useChatRoomMessages } from '@/hooks/use-chat-room-messages';
import { useChatRoomRealtime } from '@/hooks/use-chat-room-realtime';
import { useForegroundGeneration } from '@/lib/app-foreground';
import { useAuth } from '@/lib/auth';
import { restrictionUntilPhrase } from '@/lib/cachebooth-room-errors';
import { startsGroup, type RoomMessage, type RoomModeration } from '@/lib/cachebooth-room-messages';
import { newestFromOthers } from '@/lib/cachebooth-room-sync';
import { supabase } from '@/lib/supabase';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';

// The global floating tab bar stays on screen here (as in a DM thread), so
// with the keyboard closed the composer sits above it. Same clearance as
// app/conversation/[id].tsx.
const TAB_BAR_CLEARANCE = TAB_BAR_HEIGHT + 16;
const PENDING_ROW_ID = 'pending-send';
// Within this distance of the newest message (points), the reader counts as
// at the bottom: new messages scroll into view.
const NEAR_BOTTOM = 80;

const formatUntil = (date: Date) =>
  date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

type Row = {
  message: RoomRowMessage;
  startsGroup: boolean;
  status?: RoomRowStatus;
  // Own message hidden or removed by moderation (the server tells only the author).
  moderation?: RoomModeration | null;
  own: boolean;
  stored: boolean;
};

export default function CacheBoothRoomScreen() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const { session } = useAuth();
  const userId = session?.user?.id;
  // Keyed by account and room: either changing starts from an empty room, so
  // no messages, drafts or sends carry across.
  return <RoomScreen key={`${userId ?? 'signed-out'}:${roomId ?? ''}`} roomId={roomId} userId={userId} />;
}

function RoomScreen({ roomId, userId }: { roomId: string | undefined; userId: string | undefined }) {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const author = useOwnRoomAuthor(userId);
  const chat = useChatRoomMessages(roomId, userId);
  const { initialLoad, refresh } = chat;
  const live = useChatRoomRealtime({
    roomId,
    userId,
    ready: chat.access.status === 'ready',
    requestSync: chat.requestSync,
  });
  const report = useReportFlow(userId);
  const listRef = useRef<FlatList<Row>>(null);
  const [draft, setDraft] = useState('');
  // New-message indicator: shown when someone else's message arrived while
  // the reader was away from the bottom.
  const [nearBottom, setNearBottom] = useState(true);
  const newestOther = newestFromOthers(chat.messages, userId);
  const [seenNewest, setSeenNewest] = useState<string | null>(newestOther);
  if (nearBottom && seenNewest !== newestOther) setSeenNewest(newestOther);
  const showNewMessages = !nearBottom && newestOther !== null && newestOther !== seenNewest;
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const near = event.nativeEvent.contentOffset.y <= NEAR_BOTTOM;
    if (near !== nearBottom) setNearBottom(near);
  };
  const scrollToNewest = () => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    setNearBottom(true);
  };

  // First load for this account and room; later visits refresh.
  useEffect(() => {
    void initialLoad();
  }, [initialLoad]);
  const focusCount = useRef(0);
  useFocusEffect(
    useCallback(() => {
      if (focusCount.current++ > 0) void refresh();
    }, [refresh]),
  );
  const foreground = useForegroundGeneration();
  const lastForeground = useRef(foreground);
  useEffect(() => {
    if (foreground === lastForeground.current) return;
    lastForeground.current = foreground;
    void refresh();
  }, [foreground, refresh]);

  // Newest first for the inverted list, which keeps the latest message at
  // the bottom and the view pinned there as messages are added. An
  // unconfirmed send is the newest row.
  const rows = useMemo<Row[]>(() => {
    const chronological: Row[] = chat.messages.map((message) => ({
      message,
      startsGroup: false,
      own: message.authorId === userId,
      stored: true,
      moderation: message.authorId === userId ? message.moderation : null,
      status: message.id === chat.lastSentId && !chat.pending && !message.moderation ? 'sent' : undefined,
    }));
    if (chat.pending && userId) {
      chronological.push({
        message: {
          id: PENDING_ROW_ID,
          authorId: userId,
          authorName: author.name,
          avatarUrl: author.avatarUrl,
          badge: null,
          createdAt: chat.pending.createdAt,
          body: chat.pending.body,
        },
        startsGroup: false,
        own: true,
        stored: false,
        status: chat.pending.state,
      });
    }
    return chronological
      .map((row, i) => ({ ...row, startsGroup: startsGroup(chronological[i - 1]?.message, row.message) }))
      .reverse();
  }, [chat.messages, chat.pending, chat.lastSentId, userId, author]);

  const send = async () => {
    const text = draft;
    setDraft('');
    // Bring the new message into view even if the list was scrolled up.
    requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
    const result = await chat.send(text);
    // Refused outright: the text goes back so nothing typed is lost.
    if (!result.sent && result.restoreText !== null) {
      const restore = result.restoreText;
      setDraft((current) => (current ? current : restore));
    }
  };

  function openFailedSendOptions() {
    Alert.alert('Message not sent', undefined, [
      { text: 'Try Again', onPress: () => void chat.retryPending() },
      {
        text: 'Edit Message',
        onPress: async () => {
          const outcome = await chat.editPending();
          if (outcome.kind === 'edit') setDraft(outcome.text);
          else if (outcome.kind === 'unknown') {
            Alert.alert('Couldn’t check this message', 'Check your connection, then try again.');
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function openOwnMessageOptions(message: RoomMessage) {
    Alert.alert('Message', undefined, [
      {
        text: 'Delete Message',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Delete this message?', 'It will be removed from the room.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                const result = await chat.deleteMessage(message.id);
                if (!result.ok) Alert.alert('Couldn’t delete', result.message);
              },
            },
          ]),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function openOtherMessageOptions(message: RoomMessage) {
    const username = message.authorUsername;
    Alert.alert('Message', undefined, [
      {
        text: 'Report Message',
        onPress: () =>
          report.open({
            type: 'room_message',
            id: message.id,
            label: username ? `Message from @${username}` : 'Message in this room',
            ownerId: message.authorId,
            ownerUsername: username,
          }),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function openRoomOptions() {
    Alert.alert('Room', undefined, [
      {
        text: 'Refresh',
        onPress: () => {
          live.resume();
          void refresh();
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  const composerPadding = keyboardVisible ? 8 : Math.max(insets.bottom, 8) + TAB_BAR_CLEARANCE;

  if (chat.access.status !== 'ready') {
    const access = chat.access;
    return (
      <View style={styles.container}>
        <RoomHeader title="Chat Room" subtitle="CacheBooth" topInset={insets.top} />
        <View style={styles.centered}>
          {access.status === 'loading' ? (
            <ActivityIndicator color={PV2.textSecondary} accessibilityLabel="Loading chat room" />
          ) : (
            <>
              <Text style={styles.centeredText}>
                {access.status === 'unavailable' && access.ban
                  ? `You can’t access this room${restrictionUntilPhrase(access.ban.expiresAt, formatUntil)}.`
                  : access.message}
              </Text>
              {access.status === 'error' ? (
                <Pressable
                  onPress={() => void initialLoad()}
                  style={({ pressed }) => [styles.retry, pressed && styles.retryPressed]}
                  accessibilityRole="button">
                  <Text style={styles.retryText}>Try Again</Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      </View>
    );
  }

  const room = chat.access.room;
  const readOnly = room.status !== 'active';
  const liveLine =
    live.state === 'reconnecting'
      ? 'Reconnecting…'
      : live.state === 'paused'
        ? 'Live updates paused. Refresh from the ⋯ menu.'
        : null;
  const composerLine = chat.notice?.message ?? chat.historyError ?? liveLine;

  return (
    <View style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <RoomHeader
          title={room.name}
          subtitle={room.subtitle}
          logo={room.logo}
          topInset={insets.top}
          onOptions={openRoomOptions}
        />
        {room.notice ? <RoomNotice title={room.notice.title} body={room.notice.body} /> : null}
        {rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No messages yet. Start the conversation.</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            style={styles.flex}
            data={rows}
            inverted
            keyExtractor={(row) => row.message.id}
            renderItem={({ item }) => (
              <RoomMessageRow
                message={item.message}
                startsGroup={item.startsGroup}
                now={chat.now}
                status={item.status}
                moderation={item.moderation}
                onPress={item.status === 'failed' ? openFailedSendOptions : undefined}
                onLongPress={
                  item.status === 'failed'
                    ? openFailedSendOptions
                    : !item.stored
                      ? undefined
                      : item.own
                        ? () => openOwnMessageOptions(item.message as RoomMessage)
                        : () => openOtherMessageOptions(item.message as RoomMessage)
                }
              />
            )}
            contentContainerStyle={styles.listContent}
            onScroll={onScroll}
            scrollEventThrottle={64}
            // Inverted: index 0 is the newest message. A new one keeps the
            // rows being read in place, and scrolls into view only when the
            // reader is already within NEAR_BOTTOM of it.
            maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: NEAR_BOTTOM }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            // Inverted: the end is the top, so this loads older messages; the
            // rows already on screen keep their position.
            onEndReached={() => void chat.loadOlder()}
            onEndReachedThreshold={0.4}
            // Inverted: the footer renders above the oldest message.
            ListFooterComponent={
              chat.loadingOlder ? (
                <ActivityIndicator style={styles.olderSpinner} color={PV2.textSecondary} />
              ) : null
            }
          />
        )}
        {showNewMessages ? (
          <View style={styles.newMessagesWrap} pointerEvents="box-none">
            <Pressable
              onPress={scrollToNewest}
              style={({ pressed }) => [styles.newMessages, pressed && styles.retryPressed]}
              accessibilityRole="button"
              accessibilityLabel="New messages. Scroll to the newest message.">
              <Text style={styles.newMessagesText}>New messages ↓</Text>
            </Pressable>
          </View>
        ) : null}
        {composerLine ? <RoomComposerNotice message={composerLine} /> : null}
        {chat.mute ? (
          <RoomComposerNotice
            replacesComposer
            bottomPadding={composerPadding}
            message={`You’re muted in this room${restrictionUntilPhrase(chat.mute.expiresAt, formatUntil)}. You can still read messages.`}
          />
        ) : readOnly ? (
          <RoomComposerNotice
            replacesComposer
            bottomPadding={composerPadding}
            message="This room is read-only right now."
          />
        ) : (
          <RoomComposer
            value={draft}
            onChangeText={setDraft}
            onSend={() => void send()}
            placeholder={`Message ${room.name}...`}
            bottomPadding={composerPadding}
            locked={!!chat.pending}
            sendBlocked={!!chat.notice?.until}
          />
        )}
      </KeyboardAvoidingView>
      {report.sheet}
    </View>
  );
}

function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

// The signed-in collector's name and avatar, for their own unconfirmed send:
// display name, else @username, else "You" until (or unless) it loads.
function useOwnRoomAuthor(userId: string | undefined) {
  const [profile, setProfile] = useState<{ username: string; display_name: string | null; avatar_url: string | null } | null>(null);

  // The room screen is keyed by account, so this never shows another
  // account's profile.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase
      .from('profiles')
      .select('username, display_name, avatar_url')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data) setProfile(data);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return useMemo(
    () => ({
      name: profile?.display_name?.trim() || (profile?.username ? `@${profile.username}` : 'You'),
      avatarUrl: profile?.avatar_url ?? null,
    }),
    [profile],
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: CHAT.bg,
  },
  flex: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 12,
  },
  olderSpinner: {
    marginVertical: 14,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyText: {
    color: PV2.textTertiary,
    fontSize: 15,
    textAlign: 'center',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingHorizontal: 24,
  },
  centeredText: {
    color: PV2.textSecondary,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  retry: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: CHAT.controlBg,
    borderWidth: 1,
    borderColor: CHAT.controlBorder,
  },
  retryPressed: {
    opacity: 0.6,
  },
  newMessagesWrap: {
    alignItems: 'center',
    marginTop: -40,
    height: 40,
    justifyContent: 'center',
  },
  newMessages: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: CHAT.controlBg,
    borderWidth: 1,
    borderColor: CHAT.controlBorder,
  },
  newMessagesText: {
    color: PV2.actionPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  retryText: {
    color: PV2.actionPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
});

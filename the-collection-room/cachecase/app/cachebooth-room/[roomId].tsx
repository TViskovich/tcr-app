// CacheBooth chat room (Community Expansion) — Phase 1: LOCAL UI ONLY.
//
// One dynamic route for every room in components/cachebooth/chat-rooms.ts.
// Messages live only in this screen's state: the room starts with fictional
// sample messages (lib/cachebooth-room-messages.ts) and anything sent here
// is appended locally and disappears when the screen closes. Nothing is
// sent to or stored in Supabase; no realtime, membership or moderation.
// The only network read is the signed-in user's own name and avatar, to
// label the messages they compose.
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getChatRoom, type ChatRoom } from '@/components/cachebooth/chat-rooms';
import { RoomComposer } from '@/components/cachebooth/room/room-composer';
import { RoomHeader } from '@/components/cachebooth/room/room-header';
import { RoomMessageRow } from '@/components/cachebooth/room/room-message-row';
import { RoomNotice } from '@/components/cachebooth/room/room-notice';
import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { useAuth } from '@/lib/auth';
import {
  createLocalMessage,
  sampleRoomMessages,
  startsGroup,
  type RoomAuthor,
  type RoomMessage,
} from '@/lib/cachebooth-room-messages';
import { supabase } from '@/lib/supabase';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';

// The global floating tab bar stays on screen here (as in a DM thread), so
// with the keyboard closed the composer sits above it. Same clearance as
// app/conversation/[id].tsx.
const TAB_BAR_CLEARANCE = TAB_BAR_HEIGHT + 16;

export default function CacheBoothRoomScreen() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const room = getChatRoom(roomId);
  return room ? <RoomView room={room} /> : <UnavailableRoom />;
}

function RoomView({ room }: { room: ChatRoom }) {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const author = useOwnRoomAuthor();
  const listRef = useRef<FlatList<Row>>(null);
  const sequence = useRef(0);
  // Timestamps are labelled relative to when the room was opened.
  const [openedAt] = useState(() => new Date());
  const [messages, setMessages] = useState<RoomMessage[]>(() => sampleRoomMessages(room.id, openedAt));
  const [draft, setDraft] = useState('');

  // Newest first for the inverted list, which keeps the latest message at
  // the bottom and the view pinned there as messages are added.
  const rows = useMemo<Row[]>(
    () =>
      messages
        .map((message, i) => ({ message, startsGroup: startsGroup(messages[i - 1], message) }))
        .reverse(),
    [messages],
  );

  const send = () => {
    sequence.current += 1;
    const message = createLocalMessage({
      roomId: room.id,
      author,
      text: draft,
      now: new Date(),
      sequence: sequence.current,
    });
    if (!message) return;
    setMessages((prev) => [...prev, message]);
    setDraft('');
    // Bring the new message into view even if the list was scrolled up.
    requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
  };

  const hasSamples = messages.some((m) => m.sample);

  return (
    <View style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <RoomHeader title={room.name} subtitle={room.description} logo={room.logo} topInset={insets.top} />
        {room.notice ? <RoomNotice title={room.notice.title} body={room.notice.body} /> : null}
        <FlatList
          ref={listRef}
          style={styles.flex}
          data={rows}
          inverted
          keyExtractor={(row) => row.message.id}
          renderItem={({ item }) => (
            <RoomMessageRow message={item.message} startsGroup={item.startsGroup} now={openedAt} />
          )}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          // Inverted: the footer renders above the oldest message.
          ListFooterComponent={hasSamples ? <SamplesLabel /> : null}
        />
        <RoomComposer
          value={draft}
          onChangeText={setDraft}
          onSend={send}
          placeholder={`Message ${room.name}...`}
          bottomPadding={keyboardVisible ? 8 : Math.max(insets.bottom, 8) + TAB_BAR_CLEARANCE}
        />
      </KeyboardAvoidingView>
    </View>
  );
}

type Row = { message: RoomMessage; startsGroup: boolean };

function SamplesLabel() {
  return (
    <Text style={styles.samplesLabel}>
      Sample messages from fictional collectors. Messages you send stay on this device and disappear when you leave.
    </Text>
  );
}

function UnavailableRoom() {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.container}>
      <RoomHeader title="Chat Room" subtitle="CacheBooth" topInset={insets.top} />
      <View style={styles.unavailable}>
        <Text style={styles.unavailableText}>This chat room isn’t available.</Text>
      </View>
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

// The signed-in user's name and avatar for locally composed messages:
// display name, else @username, else "You" until (or unless) it loads.
function useOwnRoomAuthor(): RoomAuthor {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const [profile, setProfile] = useState<{ username: string; display_name: string | null; avatar_url: string | null } | null>(null);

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

  return {
    id: userId ?? 'local-user',
    name: profile?.display_name?.trim() || profile?.username || 'You',
    avatarUrl: profile?.avatar_url ?? null,
  };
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
  samplesLabel: {
    marginTop: 12,
    marginHorizontal: 24,
    color: PV2.textTertiary,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  unavailable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  unavailableText: {
    color: PV2.textSecondary,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
});

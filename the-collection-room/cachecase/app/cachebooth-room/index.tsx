// CacheBooth Chat Rooms hub (Community Expansion).
//
// Lists the rooms the server says this collector may read (public.chat_rooms
// via hooks/use-chat-rooms.ts; none while the launch gate is off) under
// Pinned and All Chat Rooms; each row opens /cachebooth-room/[roomId]. Pins
// are saved per account in public.chat_room_pins, so they follow the account
// across restarts and devices. Refreshed whenever the hub comes into view.
import { useCallback } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { chatRoomHref, type ChatRoom } from '@/components/cachebooth/chat-rooms';
import { RoomListItem } from '@/components/cachebooth/room/room-list-item';
import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { BackButton } from '@/components/ui/back-button';
import { useChatRooms } from '@/hooks/use-chat-rooms';
import { useAuth } from '@/lib/auth';
import { pinnedRooms } from '@/lib/cachebooth-room-pins';
import { useBottomContentPadding } from '@/lib/floating-tab-bar-layout';

export default function ChatRoomsHubScreen() {
  const { session } = useAuth();
  const userId = session?.user?.id;
  // Keyed by account: another account starts from an empty hub.
  return <ChatRoomsHub key={userId ?? 'signed-out'} userId={userId} />;
}

function ChatRoomsHub({ userId }: { userId: string | undefined }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  // The floating tab bar overlays the bottom of the screen.
  const bottomPadding = useBottomContentPadding();
  const { state, pinned, pinError, reload, setPin } = useChatRooms(userId);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const rooms = state.status === 'ready' ? state.rooms : [];
  const pinnedList = pinnedRooms(rooms, pinned);

  const renderRoom = (room: ChatRoom) => (
    <RoomListItem
      key={room.id}
      room={room}
      pinned={pinned.has(room.id)}
      onPress={() => router.push(chatRoomHref(room.id))}
      onTogglePin={() => void setPin(room.id, !pinned.has(room.id))}
    />
  );

  return (
    <View style={styles.container}>
      <View style={[styles.headerOuter, { paddingTop: insets.top + 6 }]}>
        <View style={styles.header}>
          <BackButton fallbackHref="/cachebooth" size={22} />
          <Text style={styles.title} accessibilityRole="header">
            Chat Rooms
          </Text>
        </View>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={() => void reload()} tintColor={PV2.link} />
        }>
        {state.status === 'loading' ? (
          <View style={styles.stateWrap}>
            <ActivityIndicator color={PV2.textSecondary} accessibilityLabel="Loading chat rooms" />
          </View>
        ) : state.status === 'error' ? (
          <StateMessage message={state.message} onRetry={() => void reload()} />
        ) : rooms.length === 0 ? (
          <StateMessage message="Chat rooms aren’t available right now. Check back soon." />
        ) : (
          <>
            {pinError ? (
              <Text style={styles.pinError} accessibilityLiveRegion="polite">
                {pinError}
              </Text>
            ) : null}
            <Section title="Pinned">
              {pinnedList.length > 0 ? (
                pinnedList.map(renderRoom)
              ) : (
                <Text style={styles.empty}>Pin a room to keep it here.</Text>
              )}
            </Section>
            <Section title="All Chat Rooms">{rooms.map(renderRoom)}</Section>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function StateMessage({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.stateWrap}>
      <Text style={styles.stateText}>{message}</Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => [styles.retry, pressed && styles.retryPressed]}
          accessibilityRole="button">
          <Text style={styles.retryText}>Try Again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: CHAT.bg,
  },
  headerOuter: {
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  // Same glass card as the room header, holding Back and the title.
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 66,
    paddingLeft: 4,
    paddingRight: 16,
    borderRadius: 26,
    backgroundColor: CHAT.glassBg,
    borderWidth: 1,
    borderColor: CHAT.glassBorder,
    borderTopColor: 'rgba(255,255,255,0.13)',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: PV2.textPrimary,
  },
  content: {
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 24,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    marginLeft: 4,
    color: PV2.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  sectionBody: {
    gap: 10,
  },
  empty: {
    marginLeft: 4,
    color: PV2.textTertiary,
    fontSize: 14,
  },
  pinError: {
    marginLeft: 4,
    color: PV2.textSecondary,
    fontSize: 13,
  },
  stateWrap: {
    alignItems: 'center',
    gap: 14,
    paddingTop: 48,
    paddingHorizontal: 24,
  },
  stateText: {
    color: PV2.textSecondary,
    fontSize: 16,
    lineHeight: 22,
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
  retryText: {
    color: PV2.actionPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
});

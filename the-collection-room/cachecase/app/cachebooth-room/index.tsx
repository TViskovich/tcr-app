// CacheBooth Chat Rooms hub (Community Expansion) — FRONTEND ONLY.
//
// Lists the rooms in components/cachebooth/chat-rooms.ts under Pinned and
// All Chat Rooms; each row opens /cachebooth-room/[roomId]. Pins are local
// state on this screen (lib/cachebooth-room-pins.ts): not saved, and reset
// when the hub closes. No memberships, unread or online counts.
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CHAT_ROOMS, chatRoomHref, type ChatRoom } from '@/components/cachebooth/chat-rooms';
import { RoomListItem } from '@/components/cachebooth/room/room-list-item';
import { CHAT } from '@/components/conversation/conversation-theme';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { BackButton } from '@/components/ui/back-button';
import { useBottomContentPadding } from '@/lib/floating-tab-bar-layout';
import { pinnedRooms, togglePinnedRoom, type PinnedRoomIds } from '@/lib/cachebooth-room-pins';

export default function ChatRoomsHubScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  // The floating tab bar overlays the bottom of the screen.
  const bottomPadding = useBottomContentPadding();
  const [pinned, setPinned] = useState<PinnedRoomIds>(() => new Set());
  const pinnedList = pinnedRooms(CHAT_ROOMS, pinned);

  const renderRoom = (room: ChatRoom) => (
    <RoomListItem
      key={room.id}
      room={room}
      pinned={pinned.has(room.id)}
      onPress={() => router.push(chatRoomHref(room.id))}
      onTogglePin={() => setPinned((prev) => togglePinnedRoom(prev, room.id))}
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
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}>
        <Section title="Pinned">
          {pinnedList.length > 0 ? (
            pinnedList.map(renderRoom)
          ) : (
            <Text style={styles.empty}>Pin a room to keep it here.</Text>
          )}
        </Section>
        <Section title="All Chat Rooms">{CHAT_ROOMS.map(renderRoom)}</Section>
      </ScrollView>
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
});

// CacheBooth chat rooms: a local, static list (UI foundation only).
//
// The Live section's Chat Room card opens the Chat Rooms hub
// (/cachebooth-room), which lists these rooms; each opens
// /cachebooth-room/[roomId]. Adding a room here adds its carousel card, its
// hub entry and its screen; nothing else needs to change.
// Messages are local to the room screen (lib/cachebooth-room-messages.ts):
// there is no messaging backend, membership or realtime behind these yet.
import type { ImageSourcePropType } from 'react-native';

import type { BoothCardContent } from './cachebooth-content';

export type ChatRoom = {
  id: string;
  name: string;
  // Header line under the room name.
  description: string;
  // Room logo in the header.
  logo: ImageSourcePropType;
  // Temporary card background until rooms have their own artwork (CacheCase
  // uses the current iOS app icon, as set in app.json).
  background?: ImageSourcePropType;
  // Panel under the header (welcome text now; room announcements later).
  notice?: { title: string; body: string };
};

const CACHECASE_APP_ICON = require('@/assets/brand/cachecase-app-icon-1024.png');

export const CHAT_ROOMS: ChatRoom[] = [
  {
    id: 'cachecase',
    name: 'CacheCase',
    description: 'Official community room',
    logo: CACHECASE_APP_ICON,
    background: CACHECASE_APP_ICON,
    notice: {
      title: 'Welcome to CacheCase',
      body: 'A place for collectors to connect, share and talk about the hobby.',
    },
  },
];

export function getChatRoom(id: string | undefined): ChatRoom | undefined {
  return CHAT_ROOMS.find((room) => room.id === id);
}

export const CHAT_ROOMS_HUB_HREF = '/cachebooth-room';

export function chatRoomHref(id: string) {
  return { pathname: '/cachebooth-room/[roomId]', params: { roomId: id } } as const;
}

// Card content for the Chat Room carousel.
export const CHAT_ROOM_CARDS: BoothCardContent[] = CHAT_ROOMS.map((room) => ({
  id: room.id,
  title: room.name,
  subtitle: 'Chat Room',
  background: room.background,
}));

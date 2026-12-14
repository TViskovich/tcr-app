// CacheBooth chat rooms: bundled branding, keyed by room slug.
//
// The rooms themselves come from the database (public.chat_rooms, via
// lib/cachebooth-rooms-api.ts): only rooms this collector may read are
// returned, and none while the server launch gate is off. Names and
// descriptions come from there too. What stays in the app bundle is the look:
// the logo, the card background and the welcome panel, matched by slug, with
// a neutral fallback for a room the bundle doesn't know yet.
//
// The Live section's Chat Room card (CHAT_ROOM_CARDS) is an entry point to
// the Chat Rooms hub (/cachebooth-room), which lists the rooms; each opens
// /cachebooth-room/[roomId] with the room's database id.
import type { ImageSourcePropType } from 'react-native';

import type { ChatRoomRecord } from '@/lib/cachebooth-rooms-api';

import type { BoothCardContent } from './cachebooth-content';

export type ChatRoomBranding = {
  // Room logo in the header and hub row.
  logo: ImageSourcePropType;
  // Temporary card background until rooms have their own artwork (CacheCase
  // uses the current iOS app icon, as set in app.json).
  background?: ImageSourcePropType;
  // Panel under the header (welcome text now; room announcements later).
  notice?: { title: string; body: string };
};

// A database room with its bundled branding.
export type ChatRoom = ChatRoomRecord &
  ChatRoomBranding & {
    // Header and hub line under the name.
    subtitle: string;
  };

const CACHECASE_APP_ICON = require('@/assets/brand/cachecase-app-icon-1024.png');

const BRANDING_BY_SLUG: Record<string, ChatRoomBranding> = {
  cachecase: {
    logo: CACHECASE_APP_ICON,
    background: CACHECASE_APP_ICON,
    notice: {
      title: 'Welcome to CacheCase',
      body: 'A place for collectors to connect, share and talk about the hobby.',
    },
  },
};

const FALLBACK_BRANDING: ChatRoomBranding = { logo: CACHECASE_APP_ICON };

export function brandChatRoom(record: ChatRoomRecord): ChatRoom {
  const branding = BRANDING_BY_SLUG[record.slug] ?? FALLBACK_BRANDING;
  return { ...record, ...branding, subtitle: record.description?.trim() || 'Chat Room' };
}

export const CHAT_ROOMS_HUB_HREF = '/cachebooth-room';

export function chatRoomHref(id: string) {
  return { pathname: '/cachebooth-room/[roomId]', params: { roomId: id } } as const;
}

// Card content for the Chat Room carousel on the CacheBooth tab: the bundled
// official room's artwork. Every card opens the hub, which shows only the
// rooms the server says this collector may read (none while the gate is off).
export const CHAT_ROOM_CARDS: BoothCardContent[] = [
  { id: 'cachecase', title: 'CacheCase', subtitle: 'Chat Room', background: BRANDING_BY_SLUG.cachecase.background },
];

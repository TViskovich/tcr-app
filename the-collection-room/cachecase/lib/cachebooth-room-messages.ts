// CacheBooth chat room messages — LOCAL ONLY (Community Expansion, Phase 1).
//
// The message model, local-send helpers and fictional sample messages for
// the room screen (app/cachebooth-room/[roomId].tsx). Nothing here talks to
// Supabase: messages exist only in that screen's component state and are
// gone when it unmounts. No React Native imports, so it is unit-tested
// directly (lib/cachebooth-room-messages.test.ts).

export type RoomMessage = {
  id: string;
  roomId: string;
  authorId: string;
  authorName: string;
  avatarUrl: string | null;
  // Shows the administrator indicator. Only the sample fixtures set this;
  // locally composed messages never claim it.
  isAdmin: boolean;
  // ISO 8601.
  createdAt: string;
  body: string;
  // Fictional demonstration message (see sampleRoomMessages).
  sample?: boolean;
};

export type RoomAuthor = {
  id: string;
  name: string;
  avatarUrl: string | null;
};

export const ROOM_MESSAGE_MAX_LENGTH = 2000;

// Consecutive messages from the same author within this window share one
// avatar/name/timestamp header (chronological community-chat layout).
export const MESSAGE_GROUP_WINDOW_MS = 7 * 60_000;

// Whether `message` starts a new group (shows avatar, name and time) rather
// than continuing the previous message's group.
export function startsGroup(previous: RoomMessage | undefined, message: RoomMessage): boolean {
  if (!previous) return true;
  if (previous.authorId !== message.authorId) return true;
  const gap = Date.parse(message.createdAt) - Date.parse(previous.createdAt);
  return !(gap >= 0 && gap <= MESSAGE_GROUP_WINDOW_MS);
}

// The text to send, or null when there is nothing to send. Leading and
// trailing whitespace (including blank lines) is dropped; line breaks inside
// the message are kept.
export function prepareMessageBody(text: string): string | null {
  const body = text.trim();
  if (body.length === 0) return null;
  return body.slice(0, ROOM_MESSAGE_MAX_LENGTH);
}

export function createLocalMessage(input: {
  roomId: string;
  author: RoomAuthor;
  text: string;
  now: Date;
  sequence: number;
}): RoomMessage | null {
  const body = prepareMessageBody(input.text);
  if (body === null) return null;
  return {
    id: `local-${input.now.getTime()}-${input.sequence}`,
    roomId: input.roomId,
    authorId: input.author.id,
    authorName: input.author.name,
    avatarUrl: input.author.avatarUrl,
    isAdmin: false,
    createdAt: input.now.toISOString(),
    body,
  };
}

const defaultFormatTime = (date: Date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// "Today at 4:31 PM", "Yesterday at 9:02 AM", otherwise "12/11/2026 4:31 PM".
export function formatMessageTimestamp(
  iso: string,
  now: Date,
  formatTime: (date: Date) => string = defaultFormatTime,
): string {
  const date = new Date(iso);
  const time = formatTime(date);
  if (sameDay(date, now)) return `Today at ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return `Yesterday at ${time}`;
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()} ${time}`;
}

type SampleSpec = {
  key: string;
  authorId: string;
  authorName: string;
  isAdmin?: boolean;
  minutesAgo: number;
  body: string;
};

// FICTIONAL demonstration messages for the official CacheCase room. The
// authors are not real accounts, and the screen labels the list as samples.
const CACHECASE_SAMPLES: SampleSpec[] = [
  {
    key: '1',
    authorId: 'sample-team',
    authorName: 'CacheCase Team',
    isAdmin: true,
    minutesAgo: 52,
    body: 'Welcome to the official CacheCase room! Introduce yourself and tell everyone what you collect.',
  },
  {
    key: '2',
    authorId: 'sample-rowan',
    authorName: 'Rowan',
    minutesAgo: 47,
    body: 'Hey all 👋 Mostly vintage Pokémon here. Chasing a few Base Set holos to finish the set.',
  },
  {
    key: '3',
    authorId: 'sample-rowan',
    authorName: 'Rowan',
    minutesAgo: 46,
    body: 'Does everyone sleeve before it goes into a top loader?',
  },
  {
    key: '4',
    authorId: 'sample-jules',
    authorName: 'Jules',
    minutesAgo: 31,
    body: "Always. Penny sleeve, then top loader, then a team bag if it's going out for grading.\n\nLearned that one the hard way.",
  },
  {
    key: '5',
    authorId: 'sample-priya',
    authorName: 'Priya',
    minutesAgo: 12,
    body: 'Just picked up my first graded comic. The slab is way heavier than I expected 😄',
  },
  {
    key: '6',
    authorId: 'sample-team',
    authorName: 'CacheCase Team',
    isAdmin: true,
    minutesAgo: 4,
    body: 'Reminder: keep it friendly. More room features are on the way.',
  },
];

const SAMPLES_BY_ROOM: Record<string, SampleSpec[]> = {
  cachecase: CACHECASE_SAMPLES,
};

// The room's sample messages, oldest first, timed relative to `now`.
export function sampleRoomMessages(roomId: string, now: Date): RoomMessage[] {
  return (SAMPLES_BY_ROOM[roomId] ?? []).map((spec) => ({
    id: `sample-${roomId}-${spec.key}`,
    roomId,
    authorId: spec.authorId,
    authorName: spec.authorName,
    avatarUrl: null,
    isAdmin: spec.isAdmin ?? false,
    createdAt: new Date(now.getTime() - spec.minutesAgo * 60_000).toISOString(),
    body: spec.body,
    sample: true,
  }));
}

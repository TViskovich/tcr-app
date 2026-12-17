// CacheBooth chat room messages: the client model and the pure state helpers
// behind hooks/use-chat-room-messages.ts.
//
// The server is the source of truth (supabase/migrations/
// 20261213130000_chat_room_message_rpcs.sql): list_chat_room_messages returns
// the newest messages first, keyset-paginated by (created_at, id), and
// send_chat_room_message returns the stored row. Displayed messages are
// always server rows, deduplicated by id and kept oldest first; a send that
// has not been confirmed yet is a PendingSend, shown separately and never
// given a server id until the server returns one.
//
// No React Native or path-alias imports, so it is unit-tested directly
// (lib/cachebooth-room-messages.test.ts).

// sender_badge from the RPCs: the sender's explicit room role, never global
// admin status. 'admin' is a room owner.
export type RoomBadge = 'admin' | 'moderator';

export type RoomMessage = {
  id: string;
  roomId: string;
  authorId: string;
  // Display name, else @username.
  authorName: string;
  authorUsername: string | null;
  avatarUrl: string | null;
  badge: RoomBadge | null;
  // ISO 8601, stamped by the server.
  createdAt: string;
  body: string;
  // Only ever set on the signed-in collector's OWN messages (the server
  // fills them for the caller alone): the nonce it was sent with, and
  // whether moderation currently hides it from everyone else.
  clientNonce: string | null;
  moderation: RoomModeration | null;
};

// An active moderation restriction on the author's own message. The server
// says only this, never why or by whom.
export type RoomModeration = 'hidden' | 'removed';

// The row send_chat_room_message, list_chat_room_messages and
// find_my_chat_room_message return. Send has no my_* columns.
export type RoomMessageRow = {
  id: string;
  room_id: string;
  sender_id: string;
  body: string | null;
  created_at: string;
  sender_username: string | null;
  sender_display_name: string | null;
  sender_avatar_url: string | null;
  sender_badge: string | null;
  my_client_nonce?: string | null;
  my_moderation_state?: string | null;
};

// A message this device is sending or failed to send. The nonce is reused,
// unchanged, for every retry of the same message, so the server stores it at
// most once.
export type PendingSend = {
  nonce: string;
  body: string;
  // When it was first attempted (local clock): only for display.
  createdAt: string;
  state: 'sending' | 'failed';
};

export const ROOM_MESSAGE_MAX_LENGTH = 2000;
export const ROOM_PAGE_SIZE = 50;

// Consecutive messages from the same author within this window share one
// avatar/name/timestamp header (chronological community-chat layout).
export const MESSAGE_GROUP_WINDOW_MS = 7 * 60_000;

export function roomMessageFromRow(row: RoomMessageRow): RoomMessage | null {
  // Deleted messages never come back from the RPCs; refuse one defensively.
  if (!row?.id || !row.sender_id || typeof row.body !== 'string') return null;
  const displayName = row.sender_display_name?.trim();
  return {
    id: row.id,
    roomId: row.room_id,
    authorId: row.sender_id,
    authorName: displayName || (row.sender_username ? `@${row.sender_username}` : 'Collector'),
    authorUsername: row.sender_username ?? null,
    avatarUrl: row.sender_avatar_url ?? null,
    badge: row.sender_badge === 'admin' || row.sender_badge === 'moderator' ? row.sender_badge : null,
    createdAt: row.created_at,
    body: row.body,
    clientNonce: row.my_client_nonce ?? null,
    moderation:
      row.my_moderation_state === 'hidden' || row.my_moderation_state === 'removed' ? row.my_moderation_state : null,
  };
}

export function roomMessagesFromRows(rows: readonly RoomMessageRow[] | null | undefined): RoomMessage[] {
  const out: RoomMessage[] = [];
  for (const row of rows ?? []) {
    const message = roomMessageFromRow(row);
    if (message) out.push(message);
  }
  return out;
}

// Microseconds since the epoch. Postgres timestamps carry microseconds, which
// Date.parse drops; without them two messages in the same millisecond could
// sort differently here than on the server. (Safe integer up to year 2255.)
export function timeKey(iso: string): number {
  const ms = Date.parse(iso);
  const fraction = /\.(\d+)/.exec(iso)?.[1] ?? '';
  const extraMicros = Number(fraction.padEnd(6, '0').slice(3, 6));
  return ms * 1000 + extraMicros;
}

// Server order: (created_at, id). Negative when a is older than b.
export function compareMessages(a: Pick<RoomMessage, 'createdAt' | 'id'>, b: Pick<RoomMessage, 'createdAt' | 'id'>) {
  const ta = timeKey(a.createdAt);
  const tb = timeKey(b.createdAt);
  if (ta !== tb) return ta - tb;
  // Postgres compares uuids bytewise; lowercase hex strings compare the same.
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// Deduplicated by id (the later copy wins) and sorted oldest first.
export function mergeMessages(...lists: readonly (readonly RoomMessage[])[]): RoomMessage[] {
  const byId = new Map<string, RoomMessage>();
  for (const list of lists) for (const message of list) byId.set(message.id, message);
  return [...byId.values()].sort(compareMessages);
}

// A fresh newest page (in any order) replaces everything it covers: anything
// already shown in that range but missing from the page was deleted, hidden or
// became invisible, so it is dropped. `full` is whether the server returned a
// whole page; if not, the page is the whole history. (It is passed in rather
// than read from the length, because a row may have been left out of the page
// — see pendingInPage.) Older messages loaded earlier are kept only when the
// page reaches back into them; if more than a page arrived since, there may be
// unseen messages between the two, so the page starts over on its own (older
// history then loads again on scroll).
export function mergeNewestPage(
  existing: readonly RoomMessage[],
  page: readonly RoomMessage[],
  full: boolean,
): RoomMessage[] {
  const sortedPage = mergeMessages(page);
  if (!full || sortedPage.length === 0) return sortedPage;
  const oldest = sortedPage[0];
  const overlaps = existing.some((m) => compareMessages(m, oldest) >= 0);
  if (!overlaps) return sortedPage;
  const older = existing.filter((m) => compareMessages(m, oldest) < 0);
  return mergeMessages(older, sortedPage);
}

// A window re-read (the newest messages down to the oldest one loaded,
// re-read) applied to what is shown. It is authoritative for the range it
// covers: anything shown there but missing from it was deleted, hidden or
// became invisible, so it is dropped. Older rows (loaded on scroll while it
// was in flight) are kept only when there is more history and the window
// reached all the way down (`complete`). If it stopped short at its page
// budget, the rows beyond it were not re-checked, so they are dropped (they
// load again, re-checked, on scroll) instead of staying on screen stale; a
// hidden or deleted message never lingers there. `keptOlder` says whether
// older rows were kept (whose own hasOlder answer then stands).
export function mergeWindow(
  existing: readonly RoomMessage[],
  window: readonly RoomMessage[],
  hasOlder: boolean,
  complete: boolean,
): { messages: RoomMessage[]; keptOlder: boolean } {
  const sorted = mergeMessages(window);
  const oldest = sorted[0];
  const older = hasOlder && complete && oldest ? existing.filter((m) => compareMessages(m, oldest) < 0) : [];
  return { messages: mergeMessages(older, sorted), keptOlder: older.length > 0 };
}

// The cursor for the next older page: the oldest message shown.
export function olderPageCursor(messages: readonly RoomMessage[]): { createdAt: string; id: string } | null {
  const oldest = messages[0];
  return oldest ? { createdAt: oldest.createdAt, id: oldest.id } : null;
}

// The pending send's outcome as told by a page of history, matched only by
// the nonce the server returns on the caller's own rows (never by time or
// text):
//   'absent'    not in this page (still unknown);
//   'in_flight' stored, but its send has not returned yet: leave it out of
//               the page so it is shown once, when the send returns it;
//   'stored'    stored and its send already ended (failed): the page row is
//               the message, and the pending send is resolved.
export function pendingInPage(
  pending: Pick<PendingSend, 'nonce' | 'state'> | null,
  page: readonly RoomMessage[],
): { outcome: 'absent' | 'in_flight' | 'stored'; messageId: string | null } {
  const match = pending ? page.find((m) => m.clientNonce === pending.nonce) : undefined;
  if (!pending || !match) return { outcome: 'absent', messageId: null };
  return { outcome: pending.state === 'sending' ? 'in_flight' : 'stored', messageId: match.id };
}

export function removeMessage(messages: readonly RoomMessage[], id: string): RoomMessage[] {
  return messages.filter((m) => m.id !== id);
}

// Whether `message` starts a new group (shows avatar, name and time) rather
// than continuing the previous message's group.
export function startsGroup(
  previous: Pick<RoomMessage, 'authorId' | 'createdAt'> | undefined,
  message: Pick<RoomMessage, 'authorId' | 'createdAt'>,
): boolean {
  if (!previous) return true;
  if (previous.authorId !== message.authorId) return true;
  const gap = Date.parse(message.createdAt) - Date.parse(previous.createdAt);
  return !(gap >= 0 && gap <= MESSAGE_GROUP_WINDOW_MS);
}

// The text to send, or null when there is nothing to send. Leading and
// trailing whitespace (including blank lines) is dropped; line breaks inside
// the message are kept. Over-long text is refused here (the composer caps it
// too) rather than silently cut.
export function prepareMessageBody(text: string): string | null {
  const body = text.trim();
  if (body.length === 0 || body.length > ROOM_MESSAGE_MAX_LENGTH) return null;
  return body;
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

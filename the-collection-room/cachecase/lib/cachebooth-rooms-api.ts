// CacheBooth chat rooms: every Supabase call the client makes. The database
// enforces access (launch gate, listing, membership, bans, blocks, account
// state, moderation); these only call it and classify what it says.
//
// Contracts: supabase/migrations/20261213120000_chat_rooms_core.sql (tables,
// RLS), 20261213130000_chat_room_message_rpcs.sql (send, list, delete) and
// 20261213140000_chat_room_moderation.sql (my_chat_room_restrictions;
// reporting goes through lib/content-reports.ts).
import { classifyChatRoomError, type ChatRoomError } from '@/lib/cachebooth-room-errors';
import {
  ROOM_PAGE_SIZE,
  roomMessageFromRow,
  roomMessagesFromRows,
  type RoomMessage,
  type RoomMessageRow,
} from '@/lib/cachebooth-room-messages';
import { supabase } from '@/lib/supabase';

export type Result<T> = { ok: true; value: T } | { ok: false; error: ChatRoomError };

function fail<T>(error: unknown): Result<T> {
  return { ok: false, error: classifyChatRoomError(error as { message?: unknown }) };
}

async function attempt<T>(run: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await run();
  } catch (error) {
    // A thrown fetch error: the request may or may not have arrived.
    const message = error instanceof Error ? error.message : String(error);
    const classified = classifyChatRoomError({ message });
    return { ok: false, error: classified.kind === 'unknown' ? { kind: 'network', retryAfterSeconds: null } : classified };
  }
}

// ── Rooms and pins ────────────────────────────────────────────────────────

export type ChatRoomRecord = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  status: 'active' | 'read_only' | 'archived';
  access: 'open' | 'members';
  slowModeSeconds: number;
  sortOrder: number;
};

const ROOM_COLUMNS = 'id, slug, name, description, status, access, slow_mode_seconds, sort_order';

type RoomRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  status: ChatRoomRecord['status'];
  access: ChatRoomRecord['access'];
  slow_mode_seconds: number;
  sort_order: number;
};

function roomFromRow(row: RoomRow): ChatRoomRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    status: row.status,
    access: row.access,
    slowModeSeconds: row.slow_mode_seconds ?? 0,
    sortOrder: row.sort_order ?? 0,
  };
}

// The rooms this collector may read. Empty while the launch gate is off (the
// table's policy admits no rows then), which the hub shows as "not available".
export function fetchChatRooms(): Promise<Result<ChatRoomRecord[]>> {
  return attempt(async () => {
    const { data, error } = await supabase
      .from('chat_rooms')
      .select(ROOM_COLUMNS)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (error) return fail(error);
    return { ok: true, value: ((data ?? []) as RoomRow[]).map(roomFromRow) };
  });
}

// One room by id, or null when this collector can't read it.
export function fetchChatRoom(roomId: string): Promise<Result<ChatRoomRecord | null>> {
  return attempt(async () => {
    const { data, error } = await supabase.from('chat_rooms').select(ROOM_COLUMNS).eq('id', roomId).maybeSingle();
    if (error) return fail(error);
    return { ok: true, value: data ? roomFromRow(data as RoomRow) : null };
  });
}

// The signed-in collector's pins (the policy returns only their own).
export function fetchPinnedRoomIds(): Promise<Result<Set<string>>> {
  return attempt(async () => {
    const { data, error } = await supabase.from('chat_room_pins').select('room_id');
    if (error) return fail(error);
    return { ok: true, value: new Set(((data ?? []) as { room_id: string }[]).map((row) => row.room_id)) };
  });
}

// user_id defaults to auth.uid() and pinned_at is stamped by the server.
// Already pinned (another device) counts as done.
export function pinChatRoom(roomId: string): Promise<Result<null>> {
  return attempt(async () => {
    const { error } = await supabase.from('chat_room_pins').insert({ room_id: roomId });
    if (error && error.code !== '23505') return fail(error);
    return { ok: true, value: null };
  });
}

// Not pinned any more (or never was) counts as done.
export function unpinChatRoom(roomId: string): Promise<Result<null>> {
  return attempt(async () => {
    const { error } = await supabase.from('chat_room_pins').delete().eq('room_id', roomId);
    if (error) return fail(error);
    return { ok: true, value: null };
  });
}

// ── Messages ──────────────────────────────────────────────────────────────

export type MessagePage = { messages: RoomMessage[]; full: boolean };

// Newest first from the server; returned oldest first. `before` is the
// oldest message already shown, for the next older page.
export function listChatRoomMessages(
  roomId: string,
  before: { createdAt: string; id: string } | null,
  limit: number = ROOM_PAGE_SIZE,
): Promise<Result<MessagePage>> {
  return attempt(async () => {
    const { data, error } = await supabase.rpc('list_chat_room_messages', {
      p_room_id: roomId,
      p_before_created_at: before?.createdAt ?? null,
      p_before_id: before?.id ?? null,
      p_limit: limit,
    });
    if (error) return fail(error);
    const rows = (data ?? []) as RoomMessageRow[];
    return { ok: true, value: { messages: roomMessagesFromRows(rows).reverse(), full: rows.length >= limit } };
  });
}

// Returns the stored message: new, or the one already stored under this
// nonce (an identical retry inserts nothing).
export function sendChatRoomMessage(roomId: string, body: string, nonce: string): Promise<Result<RoomMessage>> {
  return attempt(async () => {
    const { data, error } = await supabase.rpc('send_chat_room_message', {
      p_room_id: roomId,
      p_body: body,
      p_client_nonce: nonce,
    });
    if (error) return fail(error);
    const row = Array.isArray(data) ? (data[0] as RoomMessageRow | undefined) : (data as RoomMessageRow | null);
    const message = row ? roomMessageFromRow(row) : null;
    // No row back: the outcome can't be confirmed, so it stays retryable.
    if (!message) return { ok: false, error: { kind: 'unknown', retryAfterSeconds: null } };
    return { ok: true, value: message };
  });
}

export function deleteMyChatRoomMessage(messageId: string): Promise<Result<null>> {
  return attempt(async () => {
    const { error } = await supabase.rpc('delete_my_chat_room_message', { p_message_id: messageId });
    if (error) return fail(error);
    return { ok: true, value: null };
  });
}

// Whether a send whose response was lost was in fact stored, by its nonce:
// find_my_chat_room_message answers only for the caller's own messages (the
// table's client_nonce column is not readable by clients). null: not stored.
export type FoundSend = { message: RoomMessage | null; deleted: boolean };

export function findMyChatRoomMessage(roomId: string, nonce: string): Promise<Result<FoundSend | null>> {
  return attempt(async () => {
    const { data, error } = await supabase.rpc('find_my_chat_room_message', {
      p_room_id: roomId,
      p_client_nonce: nonce,
    });
    if (error) return fail(error);
    const row = (Array.isArray(data) ? data[0] : data) as (RoomMessageRow & { is_deleted?: boolean }) | null | undefined;
    if (!row) return { ok: true, value: null };
    if (row.is_deleted) return { ok: true, value: { message: null, deleted: true } };
    return { ok: true, value: { message: roomMessageFromRow(row), deleted: false } };
  });
}

// ── Restrictions ──────────────────────────────────────────────────────────

export type RoomRestriction = {
  roomId: string;
  kind: 'mute' | 'ban';
  since: string;
  // null: until lifted.
  expiresAt: string | null;
};

// The signed-in collector's own active mutes and bans (never the reason or
// who set it). Empty while the launch gate is off.
export function fetchMyRoomRestrictions(roomId: string): Promise<Result<RoomRestriction[]>> {
  return attempt(async () => {
    const { data, error } = await supabase.rpc('my_chat_room_restrictions', { p_room_id: roomId });
    if (error) return fail(error);
    const rows = (data ?? []) as { room_id: string; kind: string; since: string; expires_at: string | null }[];
    return {
      ok: true,
      value: rows
        .filter((row) => row.kind === 'mute' || row.kind === 'ban')
        .map((row) => ({
          roomId: row.room_id,
          kind: row.kind as RoomRestriction['kind'],
          since: row.since,
          expiresAt: row.expires_at,
        })),
    };
  });
}

// ── Live updates (CR4, 20261214130000_chat_room_realtime_signals.sql) ─────

// A short lease saying this collector is viewing the room on this device
// (`clientId`, random per open room screen), so the database addresses change
// signals to their private topic. Refused (unavailable) unless they can read
// the room right now. Returns the lease length and how many signals about
// this room have been sent under this device's lease (null if not reported),
// so missed deliveries can be detected.
export type ChatRoomLease = { seconds: number; signals: number | null };

export function watchChatRoom(roomId: string, clientId: string): Promise<Result<ChatRoomLease>> {
  return attempt(async () => {
    const { data, error } = await supabase.rpc('watch_chat_room', { p_room_id: roomId, p_client_id: clientId });
    if (error) return fail(error);
    const row = (data ?? {}) as { lease?: unknown; signals?: unknown };
    return {
      ok: true,
      value: {
        seconds: typeof row.lease === 'number' && row.lease > 0 ? row.lease : 120,
        signals: typeof row.signals === 'number' ? row.signals : null,
      },
    };
  });
}

// Best effort on leaving: an unrenewed lease lapses on its own. Releases
// only this device's lease (the same account elsewhere keeps theirs).
export function unwatchChatRoom(roomId: string, clientId: string): Promise<Result<null>> {
  return attempt(async () => {
    const { error } = await supabase.rpc('unwatch_chat_room', { p_room_id: roomId, p_client_id: clientId });
    if (error) return fail(error);
    return { ok: true, value: null };
  });
}

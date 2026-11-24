import { messagePreviewText } from '@/lib/dm-attachments';
import {
  type ConversationActivity,
  type ConversationKind,
  directUnread,
  fetchConversationActivity,
  fetchGroupRoster,
  groupTitle,
  groupUnread,
  knownConversationKinds,
  withGroupSchema,
} from '@/lib/group-chat';
import { supabase } from '@/lib/supabase';

// The signed-in user's visible (non-hidden) 1:1 conversations, newest first,
// with the other participant's profile and a one-line last-message preview.
// Moved verbatim from app/(tabs)/messages.tsx so the inbox and Item Detail →
// Send in DM's recent-conversations list (components/share/send-item-dm-
// sheet.tsx) share one query.

export type ConversationItem = {
  id: string;
  // 'group' rows (conversations.kind) use the group fields below; the other*
  // fields describe a DM's one other person and are empty for groups.
  kind: ConversationKind;
  // Group only: its name, else "Ana, Ben +3" (lib/group-chat.ts groupTitle).
  groupTitle: string | null;
  // Group only: the other members' names (default avatar initials, search).
  groupMemberNames: string[];
  // Group only: who sent the latest message, for the "Ana: …" preview.
  lastMessageSenderName: string | null;
  otherUserId: string;
  otherUsername: string;
  otherDisplayName: string | null;
  otherAvatarUrl: string | null;
  lastMessageBody: string | null;
  lastMessageAt: string;
  // Whether the latest message was sent by the signed-in user (inbox "You:"
  // prefix). False when the latest message isn't in the fetched window.
  lastMessageFromMe: boolean;
  // Same rule as the global badge (hooks/use-unread-messages.ts). DM:
  // conversations.last_message_at > my last_read_at (or never read). Group:
  // get_my_conversation_activity's unread_count > 0 — only messages this
  // user can see (never a blocked / hidden sender's, never from before they
  // joined).
  unread: boolean;
  // Group only: visible unread messages (capped at 100 — lib/group-chat-core
  // unreadLabel). 0 for DMs, which have no per-conversation count.
  unreadCount: number;
};

export async function loadInbox(currentUserId: string, signal: AbortSignal): Promise<ConversationItem[]> {
  const { data: myRows, error: myRowsError } = await supabase
    .from('conversation_participants')
    .select('conversation_id, last_read_at')
    .eq('user_id', currentUserId)
    // Conversations this user swipe-deleted from their own inbox — hidden
    // here only; the other participant's own row/inbox is untouched, and a
    // DB trigger clears this back to NULL the moment a new message lands.
    .is('hidden_at', null)
    .abortSignal(signal);

  // Checked after every awaited phase below (not just the final one) so an
  // aborted lifecycle (blur/unmount/foreground-superseded) stops issuing
  // further queries instead of paying for phases whose result can never be
  // applied — the caller (load/onRefresh/refreshInbox) independently checks
  // signal.aborted again before touching state either way.
  if (signal.aborted) return [];
  // Thrown (not swallowed into []) so callers can tell "load failed" apart
  // from "no conversations".
  if (myRowsError) throw new Error(myRowsError.message);
  if (!myRows?.length) return [];

  const myLastReadMap = new Map<string, string | null>(
    (myRows as any[]).map((r) => [r.conversation_id as string, (r.last_read_at as string | null) ?? null]),
  );

  const convIds = (myRows as any[]).map((r) => r.conversation_id as string);

  // Group columns only where the database has them (lib/group-chat.ts
  // withGroupSchema); otherwise the original DM-only selects.
  const [{ result: allParticipantsRes }, { result: conversationsRes }, messagesRes] = await Promise.all([
    withGroupSchema(
      () =>
        supabase
          .from('conversation_participants')
          .select('conversation_id, user_id, joined_at')
          .in('conversation_id', convIds)
          .order('joined_at', { ascending: true })
          .abortSignal(signal),
      () =>
        supabase
          .from('conversation_participants')
          .select('conversation_id, user_id')
          .in('conversation_id', convIds)
          .abortSignal(signal),
    ),
    withGroupSchema(
      () =>
        supabase
          .from('conversations')
          .select('id, last_message_at, kind, name')
          .in('id', convIds)
          .abortSignal(signal),
      () =>
        supabase
          .from('conversations')
          .select('id, last_message_at')
          .in('id', convIds)
          .abortSignal(signal),
    ),
    supabase
      .from('messages')
      .select('conversation_id, sender_id, body, created_at, attachment_type')
      .in('conversation_id', convIds)
      .order('created_at', { ascending: false })
      .limit(200)
      .abortSignal(signal),
  ]);

  if (signal.aborted) return [];

  const groupIds = (conversationsRes.data ?? []).filter((c: any) => c.kind === 'group').map((c: any) => c.id as string);

  // Groups: ordering / unread from the caller's own activity view, members
  // from each roster. A group member can't read other members' participant
  // rows, and conversations.last_message_at does not move for groups — both
  // would otherwise reveal messages this user may not see.
  let groupActivity = new Map<string, ConversationActivity>();
  const rosters = new Map<string, string[]>();
  if (groupIds.length) {
    const [activity, rosterList] = await Promise.all([
      fetchConversationActivity(signal),
      Promise.all(
        groupIds.map((id) =>
          fetchGroupRoster(id, signal).then(
            (roster) => [id, roster] as const,
            () => [id, null] as const,
          ),
        ),
      ),
    ]);
    if (signal.aborted) return [];
    groupActivity = activity ?? groupActivity;
    for (const [id, roster] of rosterList) {
      if (roster) rosters.set(id, roster.filter((r) => r.userId !== currentUserId).map((r) => r.userId));
    }
  }

  // Map: conversation_id → the other participants' user_ids (longest-standing
  // first). A DM has exactly one; a group has every other visible member.
  const convOthersMap = new Map<string, string[]>();
  const groupIdSet = new Set(groupIds);
  for (const row of (allParticipantsRes.data ?? []) as any[]) {
    if (groupIdSet.has(row.conversation_id)) continue;
    if (row.user_id !== currentUserId) {
      const others = convOthersMap.get(row.conversation_id) ?? [];
      others.push(row.user_id);
      convOthersMap.set(row.conversation_id, others);
    }
  }
  for (const [id, others] of rosters) convOthersMap.set(id, others);

  const otherUserIds = [...new Set([...convOthersMap.values()].flat())];
  const { data: profilesData } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url')
    .in('id', otherUserIds)
    .abortSignal(signal);

  if (signal.aborted) return [];

  const profileMap = new Map((profilesData ?? []).map((p: any) => [p.id, p]));

  // Messages are DESC — first seen per conversation_id is the latest
  const latestMsgMap = new Map<string, any>();
  for (const msg of (messagesRes.data ?? []) as any[]) {
    if (!latestMsgMap.has(msg.conversation_id)) {
      latestMsgMap.set(msg.conversation_id, msg);
    }
  }

  const convLastAtMap = new Map<string, string>(
    (conversationsRes.data ?? []).map((c: any) => [c.id, c.last_message_at]),
  );
  const convInfoMap = new Map<string, { kind: ConversationKind; name: string | null }>(
    (conversationsRes.data ?? []).map((c: any) => [
      c.id,
      { kind: c.kind === 'group' ? 'group' : 'direct', name: (c.name as string | null) ?? null },
    ]),
  );
  const nameOf = (userId: string) => {
    const p: any = profileMap.get(userId);
    return (p?.display_name as string | null)?.trim() || (p?.username as string | undefined) || 'user';
  };

  // Remembered so a later "no longer visible" can say it was a group
  // (lib/group-chat-core.ts, knownConversationKinds).
  for (const convId of convIds) {
    knownConversationKinds.remember(currentUserId, convId, convInfoMap.get(convId)?.kind ?? 'direct');
  }

  return convIds
    .map((convId): ConversationItem => {
      const info = convInfoMap.get(convId) ?? { kind: 'direct' as const, name: null };
      const isGroup = info.kind === 'group';
      const others = convOthersMap.get(convId) ?? [];
      const otherUserId = isGroup ? '' : (others[0] ?? '');
      const p = profileMap.get(otherUserId) ?? {};
      // A direct conversation whose other participant no longer exists:
      // their account was permanently deleted (the conversation is kept,
      // read-only, with the survivor's own messages).
      const counterpartDeleted = !isGroup && others.length === 0;
      const lastMsg = latestMsgMap.get(convId);
      const lastMessageAtServer = convLastAtMap.get(convId) ?? null;
      const lastRead = myLastReadMap.get(convId) ?? null;
      const activity = isGroup ? groupActivity.get(convId) : undefined;
      return {
        id: convId,
        kind: info.kind,
        groupTitle: isGroup
          ? groupTitle(
              info.name,
              others.map((id) => ({ id, displayName: nameOf(id), username: nameOf(id) })),
              currentUserId,
            )
          : null,
        groupMemberNames: isGroup ? others.map(nameOf) : [],
        lastMessageSenderName:
          isGroup && lastMsg && lastMsg.sender_id !== currentUserId ? nameOf(lastMsg.sender_id) : null,
        otherUserId,
        otherUsername: counterpartDeleted ? '' : (p.username ?? 'user'),
        otherDisplayName: counterpartDeleted ? 'Deleted account' : (p.display_name ?? null),
        otherAvatarUrl: counterpartDeleted ? null : (p.avatar_url ?? null),
        // Attachment-only messages have a NULL body (see lib/dm-attachments.ts).
        lastMessageBody: lastMsg ? messagePreviewText(lastMsg) : null,
        // Group: the newest message this user can see (else the group's
        // creation time, which conversations.last_message_at keeps).
        lastMessageAt: isGroup
          ? (activity?.lastMessageAt ?? lastMsg?.created_at ?? lastMessageAtServer ?? new Date().toISOString())
          : (lastMsg?.created_at ?? lastMessageAtServer ?? new Date().toISOString()),
        lastMessageFromMe: !!lastMsg && lastMsg.sender_id === currentUserId,
        unread: isGroup ? groupUnread(activity) : directUnread(lastMessageAtServer, lastRead),
        unreadCount: isGroup ? (activity?.unreadCount ?? 0) : 0,
      };
    })
    .sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime(),
    );
}

// --- Session inbox snapshot (Messages tab warm-up) ---
//
// The signed-in user's most recent inbox, in memory only (never persisted),
// so Home's Messages tab can show the list on its first frame instead of a
// skeleton while loadInbox's three round trips run. Filled once in the
// background by prefetchInbox (Home schedules it after Stack's first load,
// at an idle moment) and kept current by every successful inbox refresh
// (rememberInbox). Keyed by user id — a lookup for any other user returns
// nothing — and cleared on any identity change (lib/auth.tsx). It is only a
// first-frame head start: the inbox still refreshes from the server when it
// opens, so ordering and unread state always end up authoritative.

let snapshot: { userId: string; items: ConversationItem[] } | null = null;
let prefetch: { userId: string; promise: Promise<ConversationItem[] | null> } | null = null;
// Bumped by clearInboxSnapshot, so a prefetch that resolves after a
// sign-out / account switch can never write the old user's inbox back.
let generation = 0;

export function peekInboxSnapshot(userId: string): ConversationItem[] | null {
  return snapshot && snapshot.userId === userId ? snapshot.items : null;
}

export function rememberInbox(userId: string, items: ConversationItem[]) {
  snapshot = { userId, items };
}

export function clearInboxSnapshot() {
  knownConversationKinds.clear();
  generation++;
  snapshot = null;
  prefetch = null;
}

// The in-flight prefetch for this user, if any — the inbox joins it rather
// than starting an identical request of its own.
export function joinInboxPrefetch(userId: string): Promise<ConversationItem[] | null> | null {
  return prefetch && prefetch.userId === userId ? prefetch.promise : null;
}

// One background load per user per session: skipped when a snapshot already
// exists or a prefetch is already running. Failures are silent — the inbox
// simply loads normally when opened.
export function prefetchInbox(userId: string) {
  if (peekInboxSnapshot(userId) || joinInboxPrefetch(userId)) return;
  const startedAt = generation;
  const promise = loadInbox(userId, new AbortController().signal)
    .then((items) => {
      if (generation !== startedAt) return null;
      // Never overwrite a fresher snapshot an open inbox already recorded.
      if (!peekInboxSnapshot(userId)) rememberInbox(userId, items);
      return items;
    })
    .catch(() => null)
    .finally(() => {
      if (prefetch?.promise === promise) prefetch = null;
    });
  prefetch = { userId, promise };
}

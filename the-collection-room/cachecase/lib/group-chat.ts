import { accountErrorMessage } from '@/lib/account-errors';
import {
  type ConversationActivity,
  type ConversationKind,
  type ConversationMember,
  type ConversationMeta,
  groupErrorCopy,
  isMissingFunction,
  parseActivityRows,
  parseRosterRows,
} from '@/lib/group-chat-core';
import { supabase } from '@/lib/supabase';

export * from '@/lib/group-chat-core';

// Group conversations — the client half of supabase/migrations/
// 20261205120000_group_conversations.sql. Every permission (admin-only
// actions, the 3–32 size, who can be added, admin succession, blocks,
// suspended / pending-deletion accounts, the server switch) is enforced by
// those server functions; this module only calls them and turns their error
// tokens into words (lib/group-chat-core.ts). Groups are ordinary
// conversations (conversations.kind = 'group'), so messages, attachments and
// notifications go through the existing DM paths — but a group's ordering,
// unread state and roster come ONLY from get_my_conversation_activity /
// get_group_members: other members' participant rows are not readable, and
// conversations.last_message_at does not move for groups.

// ── Schema compatibility ─────────────────────────────────────────────────
// The app can run against a database that doesn't have the group migration
// yet (e.g. a dev build on production before 20261101130000 is applied).
// The first query that hits one of the group-only columns there fails with
// "column … does not exist" (42703); that is remembered for the rest of the
// session, the query is re-run in the original DM-only shape, and every later
// query starts in that shape — no repeated failing requests. Any other error
// is passed through untouched. Group features (New Group) only show once the
// schema is known to have them. Not persisted: the next launch checks again,
// so applying the migration needs nothing more than an app restart.
let groupSchema: boolean | null = null;

const GROUP_ONLY_COLUMNS = /^column (conversations\.(kind|name|created_by)|conversation_participants\.(role|joined_at|added_by)) does not exist$/;

export function isMissingGroupColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  return error?.code === '42703' && GROUP_ONLY_COLUMNS.test(error.message ?? '');
}

// True only once a query has confirmed the database has group messaging.
export function groupMessagingAvailable(): boolean {
  return groupSchema === true;
}

// Runs the group-aware query unless the schema is already known to lack it;
// falls back to the legacy (DM-only) query on a missing group column, and
// records what it learned. Other errors are returned as-is to the caller.
export async function withGroupSchema<R extends { error: { code?: string; message?: string } | null }>(
  groupQuery: () => PromiseLike<R>,
  legacyQuery: () => PromiseLike<R>,
): Promise<{ result: R; groups: boolean }> {
  if (groupSchema !== false) {
    const result = await groupQuery();
    if (!isMissingGroupColumn(result.error)) {
      if (!result.error) groupSchema = true;
      return { result, groups: true };
    }
    groupSchema = false;
    if (__DEV__) console.info('[group-chat] group messaging columns not in this database yet — using the DM-only schema.');
  }
  return { result: await legacyQuery(), groups: false };
}

// Settles groupMessagingAvailable() when nothing has queried a group column
// yet (e.g. an empty inbox never does): one zero-cost probe, same fallback
// rules. False on any other error — group features just stay hidden.
export async function checkGroupMessaging(): Promise<boolean> {
  if (groupSchema !== null) return groupSchema;
  try {
    const { result } = await withGroupSchema<{ error: { code?: string; message?: string } | null }>(
      () => supabase.from('conversations').select('kind').limit(1),
      () => supabase.from('conversations').select('id').limit(1),
    );
    if (result.error && __DEV__) console.warn('[group-chat] group schema check failed:', result.error.message);
  } catch (e) {
    if (__DEV__) console.warn('[group-chat] group schema check threw:', e);
  }
  return groupSchema === true;
}

// The conversation row plus every visible member with their profile — null
// when the signed-in user can't see it (not a member, or it no longer exists;
// RLS answers both the same way). Throws on a request failure.
//   * direct: both participant rows, as before (raw read markers).
//   * group: get_group_members — hidden accounts left out, EFFECTIVE roles,
//     read positions clamped to messages the signed-in user can see.
// On a database without the group migration (see withGroupSchema) it loads
// the original DM shape: every conversation is 'direct', members have no
// role/join time.
export async function loadConversationMeta(conversationId: string, signal?: AbortSignal): Promise<ConversationMeta | null> {
  const withSignal = <Q extends { abortSignal: (s: AbortSignal) => Q }>(q: Q): Q => (signal ? q.abortSignal(signal) : q);
  const [{ result: conversationRes }, { result: participantsRes }] = await Promise.all([
    withGroupSchema(
      () => withSignal(supabase.from('conversations').select('id, kind, name').eq('id', conversationId)).maybeSingle(),
      () => withSignal(supabase.from('conversations').select('id').eq('id', conversationId)).maybeSingle(),
    ),
    withGroupSchema(
      () =>
        withSignal(
          supabase
            .from('conversation_participants')
            .select('user_id, role, joined_at, last_read_at')
            .eq('conversation_id', conversationId)
            .order('joined_at', { ascending: true })
            .order('user_id', { ascending: true }),
        ),
      () =>
        withSignal(
          supabase
            .from('conversation_participants')
            .select('user_id, last_read_at')
            .eq('conversation_id', conversationId)
            .order('user_id', { ascending: true }),
        ),
    ),
  ]);
  if (conversationRes.error) throw conversationRes.error;
  if (participantsRes.error) throw participantsRes.error;
  const conversation = conversationRes.data as { id: string; kind?: ConversationKind | null; name?: string | null } | null;
  if (!conversation) return null;
  // Rows from before the group migration have no kind: they are DMs.
  const kind: ConversationKind = conversation.kind === 'group' ? 'group' : 'direct';

  let participants: { user_id: string; role: 'admin' | 'member'; joined_at: string; last_read_at: string | null }[];
  if (kind === 'group') {
    // The table only shows a group member their own row.
    const roster = await fetchGroupRoster(conversationId, signal);
    if (roster === null) return null;
    participants = roster.map((r) => ({ user_id: r.userId, role: r.role, joined_at: r.joinedAt, last_read_at: r.readThrough }));
  } else {
    participants = ((participantsRes.data ?? []) as {
      user_id: string;
      role?: 'admin' | 'member' | null;
      joined_at?: string | null;
      last_read_at: string | null;
    }[]).map((p) => ({ user_id: p.user_id, role: p.role === 'admin' ? 'admin' : 'member', joined_at: p.joined_at ?? '', last_read_at: p.last_read_at }));
  }

  const ids = participants.map((p) => p.user_id);
  let profiles: { id: string; username: string; display_name: string | null; avatar_url: string | null }[] = [];
  if (ids.length) {
    let profilesQuery = supabase.from('profiles').select('id, username, display_name, avatar_url').in('id', ids);
    if (signal) profilesQuery = profilesQuery.abortSignal(signal);
    const profilesRes = await profilesQuery;
    if (profilesRes.error) throw profilesRes.error;
    profiles = (profilesRes.data ?? []) as typeof profiles;
  }
  const byId = new Map(profiles.map((p) => [p.id, p]));

  return {
    id: conversation.id,
    kind,
    name: conversation.name ?? null,
    members: participants.map((p): ConversationMember => {
      const profile = byId.get(p.user_id);
      return {
        id: p.user_id,
        username: profile?.username ?? 'user',
        displayName: profile?.display_name ?? null,
        avatarUrl: profile?.avatar_url ?? null,
        role: p.role,
        joinedAt: p.joined_at,
        lastReadAt: p.last_read_at,
      };
    }),
  };
}

// get_group_members for one group: null when the signed-in user is not (or
// no longer) a member; throws on any other failure.
export async function fetchGroupRoster(conversationId: string, signal?: AbortSignal) {
  let q = supabase.rpc('get_group_members', { p_conversation_id: conversationId });
  if (signal) q = q.abortSignal(signal);
  const { data, error } = await q;
  if (error) {
    if (error.message?.trim() === 'not_group_member') return null;
    throw error;
  }
  return parseRosterRows(data);
}

// get_my_conversation_activity: the signed-in user's own view of every
// conversation they're in (newest VISIBLE message, unread count, own read
// marker / hide flag). null on a database without it (no group migration),
// so callers keep the DM-only path; throws on any other failure.
export async function fetchConversationActivity(signal?: AbortSignal): Promise<Map<string, ConversationActivity> | null> {
  let q = supabase.rpc('get_my_conversation_activity');
  if (signal) q = q.abortSignal(signal);
  const { data, error } = await q;
  if (error) {
    if (isMissingFunction(error)) return null;
    throw error;
  }
  return parseActivityRows(data);
}

// Can the signed-in user still see this conversation at all? (RLS: a removed
// or departed member, or a deleted group, answers false.) null when the check
// itself failed.
export async function canSeeConversation(conversationId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('conversations').select('id').eq('id', conversationId).maybeSingle();
  if (error) return null;
  return !!data;
}

// ── Server functions ──────────────────────────────────────────────────────

export type GroupResult<T = void> = { ok: true; value: T } | { ok: false; message: string };

// The server's error tokens as user-facing copy (lib/group-chat-core.ts),
// with account-state tokens worded by lib/account-errors.ts.
export function groupErrorMessage(error: { code?: string; message?: string } | null | undefined): string {
  return groupErrorCopy(error, accountErrorMessage);
}

async function callGroupFunction<T>(fn: string, args: Record<string, unknown>): Promise<GroupResult<T>> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) {
      if (__DEV__) console.warn(`[group-chat] ${fn} failed:`, error.message);
      return { ok: false, message: groupErrorMessage(error) };
    }
    return { ok: true, value: data as T };
  } catch (e) {
    if (__DEV__) console.warn(`[group-chat] ${fn} threw:`, e);
    return { ok: false, message: groupErrorMessage(null) };
  }
}

// The caller becomes its admin. Returns the new conversation's id.
export function createGroupConversation(memberIds: string[], name: string | null): Promise<GroupResult<string>> {
  return callGroupFunction<string>('create_group_conversation', { p_member_ids: memberIds, p_name: name });
}

export function addGroupMembers(conversationId: string, memberIds: string[]): Promise<GroupResult<number>> {
  return callGroupFunction<number>('add_group_members', { p_conversation_id: conversationId, p_member_ids: memberIds });
}

export function removeGroupMember(conversationId: string, userId: string): Promise<GroupResult> {
  return callGroupFunction<void>('remove_group_member', { p_conversation_id: conversationId, p_user_id: userId });
}

// The last admin leaving hands admin to the longest-standing member
// (server-side). Leaving removes access to the whole conversation.
export function leaveGroup(conversationId: string): Promise<GroupResult> {
  return callGroupFunction<void>('leave_group', { p_conversation_id: conversationId });
}

// Blank clears the name (the group is then titled after its members).
export function renameGroup(conversationId: string, name: string): Promise<GroupResult> {
  return callGroupFunction<void>('rename_group', { p_conversation_id: conversationId, p_name: name });
}

// Admin only: promote an eligible member, or step down / demote while
// another eligible admin remains (server-enforced; last_group_admin and
// group_member_unavailable otherwise).
export function setGroupMemberRole(conversationId: string, userId: string, role: 'admin' | 'member'): Promise<GroupResult> {
  return callGroupFunction<void>('set_group_member_role', { p_conversation_id: conversationId, p_user_id: userId, p_role: role });
}

// Group messaging — the pure half of lib/group-chat.ts (no React Native or
// Supabase imports), so it is unit-tested with Node (lib/group-chat-core.test.ts)
// and shared by the integration tests. Everything here mirrors the server
// contract in supabase/migrations/20261205120000_group_conversations.sql:
//
//   * get_my_conversation_activity() — the caller's own view of each
//     conversation: the newest message THEY can see and how many of those are
//     unread. For a group this is the only safe source of ordering and unread
//     state: conversations.last_message_at stays at the group's creation time
//     (it would otherwise move for messages some members can't see), and other
//     members' read markers are not readable at all.
//   * get_group_members(conv) — the roster (hidden accounts left out), each
//     member's EFFECTIVE role, and read positions clamped to what the caller
//     can see.
//
// Server authorization is never re-decided here: these helpers only shape what
// the server returned and turn its error tokens into words.

export const GROUP_MAX_MEMBERS = 32;
export const GROUP_MIN_MEMBERS = 3;
export const GROUP_NAME_MAX = 50;

export type ConversationKind = 'direct' | 'group';

export type ConversationMember = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  // For a group: the EFFECTIVE role from get_group_members (an eligible member
  // who succeeds a hidden admin shows as 'admin').
  role: 'admin' | 'member';
  joinedAt: string;
  // DM: the other person's raw read marker. Group: how far they have read,
  // clamped to the newest message the signed-in user can see (never a hidden
  // message's time); the signed-in user's own row carries their own marker.
  lastReadAt: string | null;
};

export type ConversationMeta = {
  id: string;
  kind: ConversationKind;
  name: string | null;
  // Everyone visible in it, the signed-in user included, longest-standing first.
  members: ConversationMember[];
};

export function memberName(member: Pick<ConversationMember, 'displayName' | 'username'>): string {
  return member.displayName?.trim() || member.username;
}

// A group's title: its name, else the other members' names ("Ana, Ben" or
// "Ana, Ben +3").
export function groupTitle(
  name: string | null,
  members: Pick<ConversationMember, 'id' | 'displayName' | 'username'>[],
  currentUserId: string | null | undefined,
): string {
  if (name?.trim()) return name.trim();
  const others = members.filter((m) => m.id !== currentUserId);
  if (others.length === 0) return 'Group';
  const shown = others.slice(0, 2).map(memberName);
  const extra = others.length - shown.length;
  return extra > 0 ? `${shown.join(', ')} +${extra}` : shown.join(', ');
}

// ── Server error tokens → words ──────────────────────────────────────────

type MaybeError = { code?: string; message?: string } | null | undefined;

// The group functions' tokens. group_member_unavailable deliberately stays
// neutral: the server uses it for a block (with anyone in the group), a hidden
// account, and someone who left the group or recently left one of the
// caller's — the copy must not reveal which.
export const GROUP_ERROR_COPY: Readonly<Record<string, string>> = {
  not_authenticated: 'Please sign in again.',
  group_messaging_disabled: 'Group chats aren’t available yet.',
  group_invalid_name: `Group names can be up to ${GROUP_NAME_MAX} characters.`,
  group_invalid_member_count: `Groups need ${GROUP_MIN_MEMBERS}–${GROUP_MAX_MEMBERS} people, including you.`,
  group_duplicate_member: 'Someone you picked is already in this group.',
  group_member_not_found: 'Someone you picked is no longer available.',
  group_member_unavailable: 'Someone you picked can’t be added to this group.',
  group_rate_limited: 'You’ve started a lot of groups today. Please try again tomorrow.',
  group_full: `Groups can have up to ${GROUP_MAX_MEMBERS} people.`,
  not_group_member: 'You’re no longer in this group.',
  not_group_admin: 'Only group admins can do that.',
  cannot_remove_self: 'To leave the group, use Leave Group.',
  last_group_admin: 'Make someone else an admin first.',
  group_invalid_role: 'That isn’t a valid role.',
};

export const GROUP_ERROR_FALLBACK = 'Something went wrong. Please try again.';
export const GROUPS_UNAVAILABLE = 'Group chats aren’t available yet.';

// Words for an error from a group function or a group message send. Account
// state (account_inactive / account_suspended / account_unavailable) goes to
// accountCopy — lib/account-errors.ts accountErrorMessage in the app, which
// also asks the app to re-check the signed-in collector's state — so the copy
// matches the rest of the app. Anything unknown gets a generic retry message.
export function groupErrorCopy(error: MaybeError, accountCopy: (error: MaybeError) => string | null = () => null): string {
  // The group functions don't exist on this database (no migration yet).
  if (error?.code === 'PGRST202') return GROUPS_UNAVAILABLE;
  const account = accountCopy(error);
  if (account) return account;
  const token = error?.message?.trim() ?? '';
  return GROUP_ERROR_COPY[token] ?? GROUP_ERROR_FALLBACK;
}

// A PostgREST "function not found" (the RPC isn't on this database yet).
export function isMissingFunction(error: MaybeError): boolean {
  return error?.code === 'PGRST202' || error?.code === '42883';
}

// ── Activity (get_my_conversation_activity) ──────────────────────────────

export type ConversationActivity = {
  conversationId: string;
  kind: ConversationKind;
  // Newest message the signed-in user can see; null when none is visible.
  lastMessageAt: string | null;
  // Visible messages from others after the read marker, capped at 100.
  unreadCount: number;
  lastReadAt: string | null;
  hiddenAt: string | null;
};

export const UNREAD_COUNT_CAP = 100;

export function parseActivityRows(rows: unknown): Map<string, ConversationActivity> {
  const map = new Map<string, ConversationActivity>();
  if (!Array.isArray(rows)) return map;
  for (const raw of rows) {
    const r = raw as Record<string, unknown>;
    if (typeof r?.conversation_id !== 'string') continue;
    map.set(r.conversation_id, {
      conversationId: r.conversation_id,
      kind: r.kind === 'group' ? 'group' : 'direct',
      lastMessageAt: typeof r.last_message_at === 'string' ? r.last_message_at : null,
      unreadCount: typeof r.unread_count === 'number' ? r.unread_count : 0,
      lastReadAt: typeof r.last_read_at === 'string' ? r.last_read_at : null,
      hiddenAt: typeof r.hidden_at === 'string' ? r.hidden_at : null,
    });
  }
  return map;
}

// "99+" style label for a capped count.
export function unreadLabel(count: number): string {
  return count >= UNREAD_COUNT_CAP ? '99+' : String(count);
}

// The DM rule, unchanged: the conversation's server last_message_at is newer
// than my read marker (or I never read it).
export function directUnread(lastMessageAt: string | null | undefined, lastReadAt: string | null | undefined): boolean {
  if (!lastMessageAt) return false;
  return !lastReadAt || Date.parse(lastMessageAt) > Date.parse(lastReadAt);
}

// The group rule: any visible message from someone else after my marker.
export function groupUnread(activity: ConversationActivity | null | undefined): boolean {
  return (activity?.unreadCount ?? 0) > 0;
}

// The Messages badge: how many conversations are unread and the newest such
// time. DMs keep their rule; groups come only from activity rows. Hidden
// (swipe-deleted) conversations never count.
export function summarizeUnread(
  directs: { lastMessageAt: string | null; lastReadAt: string | null }[],
  groups: Iterable<ConversationActivity>,
): { count: number; latest: string | null } {
  let count = 0;
  let latest: string | null = null;
  const consider = (at: string | null) => {
    count++;
    if (at && (!latest || Date.parse(at) > Date.parse(latest))) latest = at;
  };
  for (const d of directs) if (directUnread(d.lastMessageAt, d.lastReadAt)) consider(d.lastMessageAt);
  for (const g of groups) if (g.kind === 'group' && !g.hiddenAt && groupUnread(g)) consider(g.lastMessageAt);
  return { count, latest };
}

// ── Roster (get_group_members) ───────────────────────────────────────────

export type GroupRosterRow = { userId: string; role: 'admin' | 'member'; joinedAt: string; readThrough: string | null };

export function parseRosterRows(rows: unknown): GroupRosterRow[] {
  if (!Array.isArray(rows)) return [];
  const out: GroupRosterRow[] = [];
  for (const raw of rows) {
    const r = raw as Record<string, unknown>;
    if (typeof r?.user_id !== 'string') continue;
    out.push({
      userId: r.user_id,
      role: r.role === 'admin' ? 'admin' : 'member',
      joinedAt: typeof r.joined_at === 'string' ? r.joined_at : '',
      readThrough: typeof r.read_through === 'string' ? r.read_through : null,
    });
  }
  return out;
}

// ── Access lost: what the client already knew ────────────────────────────
//
// Once a conversation is no longer visible, RLS answers "removed from a
// group", "left", "deleted" and "never a member" identically, so the client
// must not ask the server what kind it was (and no new query may reveal
// inaccessible metadata). Instead it remembers the kind of every conversation
// it was legitimately shown while signed in — inbox rows, a loaded
// conversation, Group Info — in memory for this app session only. A later
// "not visible" for a remembered group can then say so; anything else (a
// direct conversation, a cold start from a notification, a pasted link) gets
// the neutral wording. Scoped to one signed-in user: another account on the
// same device starts from nothing.

export type KnownConversationKinds = {
  remember(userId: string, conversationId: string, kind: ConversationKind): void;
  lookup(userId: string | null | undefined, conversationId: string | null | undefined): ConversationKind | null;
  clear(): void;
};

export function createKnownConversationKinds(limit = 500): KnownConversationKinds {
  let owner: string | null = null;
  const kinds = new Map<string, ConversationKind>();
  return {
    remember(userId, conversationId, kind) {
      if (!userId || !conversationId) return;
      if (owner !== userId) {
        owner = userId;
        kinds.clear();
      }
      kinds.delete(conversationId); // re-insert as newest
      kinds.set(conversationId, kind);
      while (kinds.size > limit) kinds.delete(kinds.keys().next().value as string);
    },
    lookup(userId, conversationId) {
      if (!userId || !conversationId || owner !== userId) return null;
      return kinds.get(conversationId) ?? null;
    },
    clear() {
      owner = null;
      kinds.clear();
    },
  };
}

export const knownConversationKinds = createKnownConversationKinds();

export type AccessLostCopy = { title: string; body: string; backToMessages: boolean };

export const ACCESS_LOST_GROUP: AccessLostCopy = {
  title: 'You’re no longer in this group',
  body: 'You may have left or been removed, or the group no longer exists.',
  backToMessages: true,
};

// Unchanged from before group messaging: shown for direct conversations and
// whenever the kind isn't known.
export const ACCESS_LOST_NEUTRAL: AccessLostCopy = {
  title: 'This conversation isn’t available',
  body: 'It may no longer exist, you may have left it, or someone in it isn’t available right now.',
  backToMessages: false,
};

export function accessLostCopy(knownKind: ConversationKind | null | undefined): AccessLostCopy {
  return knownKind === 'group' ? ACCESS_LOST_GROUP : ACCESS_LOST_NEUTRAL;
}

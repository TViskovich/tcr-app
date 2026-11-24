/// <reference types="node" />
// Group Messaging M2.2A — end-to-end API integration test of the client/data
// contract against an ISOLATED LOCAL Supabase stack (e.g. this worktree's
// "cachecase-gm"). Temporary collectors sign in through Auth and drive the
// same RPCs and table operations the app uses (lib/group-chat.ts,
// lib/dm-inbox.ts, lib/dm-send.ts, hooks/use-unread-messages.ts,
// app/conversation/[id].tsx), each as their own authenticated user; error
// copy comes from the app's own lib/group-chat-core.ts.
//
// Server rules under test: 20261205120000_group_conversations.sql (M2.1 +
// M2.1.1) — server switch, join-window visibility, prevent + hide blocking,
// hidden (suspended) members, admin succession, leave vs remove, per-viewer
// activity and roster.
//
// The group server switch is turned ON only for the part of the run that
// needs it, and back OFF afterwards — also on failure, exception, Ctrl-C
// (scripts/integration/group-gate.ts). It refuses to run against the primary
// "cachecase" stack or anything that is not 127.0.0.1/localhost.
//
// Run (Node 24 runs .ts directly), from the worktree whose stack to use:
//   node scripts/integration/group-messaging.ts
//
// The service role only creates/deletes fixture accounts and their rows;
// suspensions are set/lifted with psql in the same isolated container (as
// a moderator would). Every fixture is tagged (username prefix gmit_,
// app_metadata.fixture) and removed at the end — leftovers from an
// interrupted run are swept first.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import {
  GROUP_ERROR_COPY,
  groupErrorCopy,
  GROUPS_UNAVAILABLE,
  parseActivityRows,
  parseRosterRows,
  summarizeUnread,
} from '../../lib/group-chat-core.ts';
import { groupGate, withGroupGateOn } from './group-gate.ts';

const FIXTURE_TAG = 'group-messaging-it';
const USERNAME_PREFIX = 'gmit_';
const PASSWORD = `gmit-${randomUUID()}`;

// ── Local-only configuration ───────────────────────────────────────────────

function localConfig() {
  const raw = execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const status = JSON.parse(raw.slice(raw.indexOf('{'))) as Record<string, string>;
  const url = status.API_URL;
  const host = new URL(url).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`Refusing to run: API_URL ${url} is not the local stack.`);
  }
  return { url, anonKey: status.ANON_KEY, serviceKey: status.SERVICE_ROLE_KEY };
}

const config = localConfig();
// Same stack, isolated only — refuses otherwise, before anything is written.
const gate = groupGate(config.url);
const psql = (sql: string) =>
  execFileSync('docker', ['exec', gate.db, 'psql', '-U', 'postgres', '-X', '-v', 'ON_ERROR_STOP=1', '-Atc', sql], { encoding: 'utf8' }).trim();
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(config.url, config.serviceKey, clientOptions);

// ── Tiny check harness ─────────────────────────────────────────────────────

const results: { step: string; name: string; ok: boolean; detail?: string }[] = [];
let currentStep = '';

function step(name: string) {
  currentStep = name;
  console.log(`\n${name}`);
}

function check(name: string, ok: boolean, detail?: unknown) {
  const text = ok || detail === undefined ? undefined : typeof detail === 'string' ? detail : JSON.stringify(detail);
  results.push({ step: currentStep, name, ok, detail: text });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${text ? `  — ${text}` : ''}`);
}

function eq(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, `expected ${e}, got ${a}`);
}

// A refusal with this token, worded by the app's copy table.
function refused(name: string, res: { error: { code?: string; message?: string } | null }, token: string) {
  check(
    `${name} → ${token}`,
    res.error?.message?.trim() === token && groupErrorCopy(res.error) === (GROUP_ERROR_COPY[token] ?? groupErrorCopy(res.error)),
    res.error ?? 'no error',
  );
}

// ── Fixtures ───────────────────────────────────────────────────────────────

type Collector = { label: string; id: string; username: string; db: SupabaseClient };

const runId = randomUUID().replace(/-/g, '').slice(0, 8);
const createdConversations = new Set<string>();

async function sweepLeftovers() {
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    for (const u of data.users) if (u.app_metadata?.fixture === FIXTURE_TAG) ids.push(u.id);
    if (data.users.length < 200) break;
  }
  if (ids.length) await deleteFixtures(ids, []);
  return ids.length;
}

async function deleteFixtures(userIds: string[], conversationIds: string[]) {
  if (userIds.length) {
    // Lift test suspensions so the accounts delete like any other.
    psql(`UPDATE public.account_suspensions SET lifted_at = now(), lift_reason = 'test_cleanup'
          WHERE lifted_at IS NULL AND user_id IN (${userIds.map((id) => `'${id}'`).join(',')})`);
  }
  const { data: rows } = await admin.from('conversation_participants').select('conversation_id').in('user_id', userIds);
  const { data: made } = await admin.from('conversations').select('id').in('created_by', userIds);
  const convIds = [...new Set([...conversationIds, ...(rows ?? []).map((r) => r.conversation_id), ...(made ?? []).map((r) => r.id)])];
  if (convIds.length) {
    const { error } = await admin.from('conversations').delete().in('id', convIds);
    if (error) throw new Error(`deleting conversations failed: ${error.message}`);
  }
  await admin.from('notifications').delete().in('user_id', userIds);
  await admin.from('notifications').delete().in('actor_id', userIds);
  for (const id of userIds) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`deleting user ${id} failed: ${error.message}`);
  }
}

async function createCollector(label: string): Promise<Collector> {
  const username = `${USERNAME_PREFIX}${runId}_${label.toLowerCase()}`;
  const email = `${username}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { username, display_name: `Collector ${label}` },
    app_metadata: { fixture: FIXTURE_TAG },
  });
  if (error || !data.user) throw new Error(`createUser ${label} failed: ${error?.message}`);
  const db = createClient(config.url, config.anonKey, clientOptions);
  const { error: signInError } = await db.auth.signInWithPassword({ email, password: PASSWORD });
  if (signInError) throw new Error(`sign-in ${label} failed: ${signInError.message}`);
  return { label, id: data.user.id, username, db };
}

const suspend = (u: Collector) => psql(`INSERT INTO public.account_suspensions (user_id, reason_code) VALUES ('${u.id}', 'spam')`);
const lift = (u: Collector) =>
  psql(`UPDATE public.account_suspensions SET lifted_at = now(), lift_reason = 'appeal_granted' WHERE user_id = '${u.id}' AND lifted_at IS NULL`);

// ── App operations (same calls as the mobile app) ──────────────────────────

const MESSAGE_COLUMNS =
  'id, sender_id, body, created_at, attachment_type, attachment_item_id, attachment_storage_path, attachment_width, attachment_height';

type Message = { id: string; sender_id: string; body: string | null; created_at: string };

// lib/dm-send.ts writeDmMessage + stampSenderReadCursor.
async function send(user: Collector, conversationId: string, body: string, createdAt?: string) {
  const id = randomUUID();
  const { data, error } = await user.db
    .from('messages')
    .insert({ id, conversation_id: conversationId, sender_id: user.id, body, ...(createdAt ? { created_at: createdAt } : {}) })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) return { error, message: null };
  const message = data as Message;
  await user.db
    .from('conversation_participants')
    .update({ last_read_at: message.created_at })
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id);
  return { error: null, message };
}

// app/conversation/[id].tsx fetch (RLS-visible messages).
async function messagesFor(user: Collector, conversationId: string) {
  const { data, error } = await user.db
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  if (error) throw new Error(`${user.label} messages read failed: ${error.message}`);
  return (data ?? []) as Message[];
}
const bodies = async (user: Collector, conversationId: string) => (await messagesFor(user, conversationId)).map((m) => m.body);

// Opening the thread: last_read_at = newest loaded message's created_at.
async function markRead(user: Collector, conversationId: string) {
  const list = await messagesFor(user, conversationId);
  const { error } = await user.db
    .from('conversation_participants')
    .update({ last_read_at: list.length ? list[list.length - 1].created_at : new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id);
  if (error) throw new Error(`${user.label} mark read failed: ${error.message}`);
}

// lib/group-chat.ts fetchConversationActivity.
async function activity(user: Collector) {
  const { data, error } = await user.db.rpc('get_my_conversation_activity');
  if (error) throw new Error(`${user.label} activity failed: ${error.message}`);
  return parseActivityRows(data);
}

// lib/group-chat.ts fetchGroupRoster.
async function roster(user: Collector, conversationId: string) {
  const res = await user.db.rpc('get_group_members', { p_conversation_id: conversationId });
  return { error: res.error, rows: parseRosterRows(res.data) };
}

// hooks/use-unread-messages.ts: DMs by conversations.last_message_at, groups
// by activity (lib/group-chat-core summarizeUnread).
async function badge(user: Collector) {
  const { data: mine } = await user.db
    .from('conversation_participants')
    .select('conversation_id, last_read_at')
    .eq('user_id', user.id)
    .is('hidden_at', null);
  const ids = (mine ?? []).map((r) => r.conversation_id as string);
  const { data: convs } = ids.length
    ? await user.db.from('conversations').select('id, last_message_at, kind').in('id', ids)
    : { data: [] };
  const lastRead = new Map((mine ?? []).map((r) => [r.conversation_id as string, r.last_read_at as string | null]));
  const directs = (convs ?? [])
    .filter((c) => c.kind !== 'group')
    .map((c) => ({ lastMessageAt: c.last_message_at as string | null, lastReadAt: lastRead.get(c.id as string) ?? null }));
  const groups = (convs ?? []).some((c) => c.kind === 'group') ? (await activity(user)).values() : [];
  return summarizeUnread(directs, groups).count;
}

async function messageNotifications(user: Collector, conversationId: string, actorId?: string) {
  let q = user.db.from('notifications').select('id, actor_id').eq('user_id', user.id).eq('type', 'message').eq('conversation_id', conversationId);
  if (actorId) q = q.eq('actor_id', actorId);
  const { data, error } = await q;
  if (error) throw new Error(`${user.label} notifications read failed: ${error.message}`);
  return (data ?? []).length;
}

async function expectNoAccess(user: Collector, conversationId: string, label: string) {
  const conv = await user.db.from('conversations').select('id').eq('id', conversationId).maybeSingle();
  eq(`${label}: conversation hidden (canSeeConversation → false)`, conv.data, null);
  eq(`${label}: messages hidden`, (await messagesFor(user, conversationId)).length, 0);
  check(`${label}: no activity row`, !(await activity(user)).has(conversationId));
  refused(`${label}: roster`, await roster(user, conversationId), 'not_group_member');
  const { error } = await send(user, conversationId, 'should not land');
  check(`${label}: cannot send`, error?.code === '42501', error);
  eq(`${label}: no message notifications from it`, await messageNotifications(user, conversationId), 0);
}

// ── The run ────────────────────────────────────────────────────────────────

async function run(A: Collector, B: Collector, C: Collector, D: Collector, E: Collector) {
  step('0. Preconditions');
  eq('the server switch starts OFF', gate.isOn(), false);

  step('1. Direct messages (baseline, switch OFF)');
  const dm = await A.db.rpc('get_or_create_conversation', { other_user_id: B.id });
  check('A opens a DM with B', !dm.error && typeof dm.data === 'string', dm.error);
  const dmId = dm.data as string;
  createdConversations.add(dmId);
  check('A sends in the DM', !(await send(A, dmId, 'dm hello')).error);
  check('B replies in the DM', !(await send(B, dmId, 'dm hi back')).error);
  const dmConv = await A.db.from('conversations').select('kind, last_message_at').eq('id', dmId).single();
  const dmMsgs = await messagesFor(A, dmId);
  eq('DM is kind direct, last_message_at follows its latest message', [dmConv.data?.kind, dmConv.data?.last_message_at === dmMsgs.at(-1)?.created_at], ['direct', true]);
  eq('DM: A reads both participant rows (unchanged)', (await A.db.from('conversation_participants').select('user_id').eq('conversation_id', dmId)).data?.length, 2);
  eq('DM: A has 1 unread conversation (B replied)', await badge(A), 1);

  step('2. Switch OFF refuses creating groups');
  const off = await A.db.rpc('create_group_conversation', { p_member_ids: [B.id, C.id], p_name: 'Off' });
  refused('create while OFF', off, 'group_messaging_disabled');
  eq('…worded as "not available yet"', groupErrorCopy(off.error), GROUPS_UNAVAILABLE);

  let groupId = '';
  await withGroupGateOn(gate, async () => {
    step('3. Switch ON: A creates a group with B and C');
    eq('the switch is ON for this part only', gate.isOn(), true);
    const created = await A.db.rpc('create_group_conversation', { p_member_ids: [B.id, C.id], p_name: '  Grail Hunters ' });
    check('create_group_conversation succeeds', !created.error && typeof created.data === 'string', created.error);
    groupId = created.data as string;
    createdConversations.add(groupId);
    const r = await roster(B, groupId);
    eq('roster: A, B, C — A admin', r.rows.map((m) => `${m.userId === A.id ? 'A' : m.userId === B.id ? 'B' : 'C'}:${m.role}`), ['A:admin', 'B:member', 'C:member']);
    eq('the table shows a member only their own row', (await B.db.from('conversation_participants').select('user_id').eq('conversation_id', groupId)).data?.map((x) => x.user_id), [B.id]);
    const g = await B.db.from('conversations').select('kind, name').eq('id', groupId).single();
    eq('kind group, trimmed name', [g.data?.kind, g.data?.name], ['group', 'Grail Hunters']);
    refused('create with a block between picks (E blocks C first)', await (async () => {
      await E.db.rpc('block_collector', { p_user_id: C.id });
      const res = await A.db.rpc('create_group_conversation', { p_member_ids: [C.id, E.id], p_name: null });
      await E.db.rpc('unblock_collector', { p_user_id: C.id });
      return res;
    })(), 'group_member_unavailable');
    refused('a 2-person group', await A.db.rpc('create_group_conversation', { p_member_ids: [B.id], p_name: null }), 'group_invalid_member_count');

    step('4. Messaging authorization');
    const a1 = await send(A, groupId, 'Welcome to the group!');
    check('A sends', !a1.error, a1.error);
    const b1 = await send(B, groupId, 'Thanks — show us your grails');
    check('B replies', !b1.error, b1.error);
    const spoof = await B.db.from('messages').insert({ id: randomUUID(), conversation_id: groupId, sender_id: A.id, body: 'spoof' });
    check('B cannot send as A', spoof.error?.code === '42501', spoof.error);
    const forged = await send(C, groupId, 'from the past', '2000-01-01T00:00:00Z');
    check('client-supplied created_at is replaced by server time', !forged.error && !forged.message!.created_at.startsWith('2000'), forged.error ?? forged.message);
    eq('C reads all three in order', await bodies(C, groupId), ['Welcome to the group!', 'Thanks — show us your grails', 'from the past']);
    eq('E (outsider) reads nothing', (await messagesFor(E, groupId)).length, 0);
    check('E (outsider) cannot send', (await send(E, groupId, 'let me in')).error?.code === '42501');
    refused('E (outsider) cannot see the roster', await roster(E, groupId), 'not_group_member');
    const dmCheck = await B.db.from('messages').select('id').eq('conversation_id', dmId);
    eq('C cannot see the A–B DM', (await messagesFor(C, dmId)).length, 0);
    check('B still sees the DM', (dmCheck.data ?? []).length === 2, dmCheck.data);

    step('5. Inbox activity and unread counts');
    const aAct = (await activity(A)).get(groupId);
    eq('A: 2 visible unread (B, C), newest = C’s message', [aAct?.unreadCount, aAct?.lastMessageAt === forged.message!.created_at], [2, true]);
    await markRead(A, groupId);
    eq('A: reading clears it', (await activity(A)).get(groupId)?.unreadCount, 0);
    const groupRow = await A.db.from('conversations').select('created_at, last_message_at').eq('id', groupId).single();
    eq('a group’s shared last_message_at does not move (creation time)', groupRow.data?.last_message_at, groupRow.data?.created_at);
    eq('A’s badge: the DM only (group read)', await badge(A), 1);

    step('6. Adding members: join window, blocks, admin-only');
    refused('B (member) cannot add', await B.db.rpc('add_group_members', { p_conversation_id: groupId, p_member_ids: [D.id] }), 'not_group_admin');
    const added = await A.db.rpc('add_group_members', { p_conversation_id: groupId, p_member_ids: [D.id, E.id] });
    eq('A adds D and E', added.data, 2);
    eq('D sees no history from before joining', (await messagesFor(D, groupId)).length, 0);
    eq('D has nothing unread yet', (await activity(D)).get(groupId)?.unreadCount, 0);
    const a2 = await send(A, groupId, 'Hi D and E');
    check('A posts after they joined', !a2.error);
    eq('D sees only that message', await bodies(D, groupId), ['Hi D and E']);

    step('7. Blocked and hidden content does not leak into activity');
    await D.db.rpc('block_collector', { p_user_id: B.id }); // D blocks B, both stay in the group
    const b2 = await send(B, groupId, 'B after the block');
    check('B (blocked) can still post (no silencing)', !b2.error, b2.error);
    const dAct = (await activity(D)).get(groupId);
    eq('D: B’s message is not unread, not the newest', [dAct?.unreadCount, dAct?.lastMessageAt === a2.message!.created_at], [1, true]);
    eq('D: B’s message is not in the thread / preview', (await bodies(D, groupId)).includes('B after the block'), false);
    eq('D: no notification from B', await messageNotifications(D, groupId, B.id), 0);
    const bRead = (await roster(D, groupId)).rows.find((m) => m.userId === B.id)?.readThrough;
    check('D: B’s read position is clamped to a message D can see', bRead === a2.message!.created_at, { bRead, visible: a2.message!.created_at });
    eq('E: B’s message counts normally', (await activity(E)).get(groupId)?.unreadCount, 2);
    const c2 = await send(C, groupId, 'C’s latest');
    eq('A: C’s message is the newest; 2 unread since A last posted (B, C)', [(await activity(A)).get(groupId)?.lastMessageAt === c2.message?.created_at, (await activity(A)).get(groupId)?.unreadCount], [true, 2]);
    suspend(C); // C’s messages disappear for everyone else
    const aAfter = (await activity(A)).get(groupId);
    check('A: a suspended member’s messages leave ordering and unread', aAfter?.lastMessageAt === b2.message!.created_at && aAfter?.unreadCount === 1, aAfter);
    eq('A: suspended C is left out of the roster', (await roster(A, groupId)).rows.some((m) => m.userId === C.id), false);
    const cSend = await send(C, groupId, 'suspended');
    eq('C (suspended) cannot post: account_suspended', cSend.error?.message, 'account_suspended');
    eq('C (suspended) reads nothing', (await messagesFor(C, groupId)).length, 0);

    step('8. Administration and succession');
    refused('B cannot rename', await B.db.rpc('rename_group', { p_conversation_id: groupId, p_name: 'mine' }), 'not_group_admin');
    refused('B cannot remove', await B.db.rpc('remove_group_member', { p_conversation_id: groupId, p_user_id: E.id }), 'not_group_admin');
    const direct = await B.db.from('conversation_participants').update({ role: 'admin' }).eq('conversation_id', groupId).eq('user_id', B.id).select();
    check('B cannot promote itself by writing the table', direct.error?.code === '42501', direct.error ?? direct.data);
    const directName = await B.db.from('conversations').update({ name: 'x' }).eq('id', groupId).select();
    check('B cannot rename by writing the table', directName.error?.code === '42501', directName.error ?? directName.data);
    check('A renames', !(await A.db.rpc('rename_group', { p_conversation_id: groupId, p_name: 'Grail Hunters II' })).error);
    refused('A cannot make suspended C admin', await A.db.rpc('set_group_member_role', { p_conversation_id: groupId, p_user_id: C.id, p_role: 'admin' }), 'group_member_unavailable');
    refused('A (sole admin) cannot step down', await A.db.rpc('set_group_member_role', { p_conversation_id: groupId, p_user_id: A.id, p_role: 'member' }), 'last_group_admin');
    suspend(A); // the sole admin is suspended
    eq('succession: B (longest-standing eligible) is now admin', (await roster(B, groupId)).rows.find((m) => m.userId === B.id)?.role, 'admin');
    eq('suspended A cannot act: account_suspended', (await A.db.rpc('rename_group', { p_conversation_id: groupId, p_name: 'A' })).error?.message, 'account_suspended');
    check('B (successor) can rename', !(await B.db.rpc('rename_group', { p_conversation_id: groupId, p_name: 'Grail Hunters III' })).error);
    lift(A);
    eq('restored A is a member, not admin', (await roster(A, groupId)).rows.find((m) => m.userId === A.id)?.role, 'member');
    refused('restored A cannot rename', await A.db.rpc('rename_group', { p_conversation_id: groupId, p_name: 'A' }), 'not_group_admin');

    step('9. Removal, re-adding, rejoining');
    check('B removes D', !(await B.db.rpc('remove_group_member', { p_conversation_id: groupId, p_user_id: D.id })).error);
    await send(B, groupId, 'while D was out');
    await expectNoAccess(D, groupId, 'D (removed)');
    refused('re-adding D is refused while D and B have a block', await B.db.rpc('add_group_members', { p_conversation_id: groupId, p_member_ids: [D.id] }), 'group_member_unavailable');
    await D.db.rpc('unblock_collector', { p_user_id: B.id });
    eq('after the unblock B re-adds D (removal is not leaving)', (await B.db.rpc('add_group_members', { p_conversation_id: groupId, p_member_ids: [D.id] })).data, 1);
    eq('rejoined D sees nothing from before (not even their earlier membership)', (await messagesFor(D, groupId)).length, 0);
    await send(E, groupId, 'welcome back D');
    eq('rejoined D sees what comes after', await bodies(D, groupId), ['welcome back D']);

    step('10. Leaving');
    check('E leaves', !(await E.db.rpc('leave_group', { p_conversation_id: groupId })).error);
    await expectNoAccess(E, groupId, 'E (left)');
    refused('someone who left cannot be re-added to that group', await B.db.rpc('add_group_members', { p_conversation_id: groupId, p_member_ids: [E.id] }), 'group_member_unavailable');
    refused('E cannot leave twice', await E.db.rpc('leave_group', { p_conversation_id: groupId }), 'not_group_member');
  });

  step('11. Switch OFF again');
  eq('the switch is back OFF', gate.isOn(), false);
  refused('adding while OFF', await B.db.rpc('add_group_members', { p_conversation_id: groupId, p_member_ids: [E.id] }), 'group_messaging_disabled');
  check('leaving still works while OFF (D leaves)', !(await D.db.rpc('leave_group', { p_conversation_id: groupId })).error);
  check('messaging in an existing group still works', !(await send(B, groupId, 'still here')).error);

  step('12. Direct messages unaffected');
  eq('the A–B DM still holds just its 2 messages', (await messagesFor(A, dmId)).length, 2);
  check('A can still send in the DM', !(await send(A, dmId, 'dm after the group')).error);
  eq('get_or_create_conversation still returns the same DM, never the group', (await B.db.rpc('get_or_create_conversation', { other_user_id: A.id })).data, dmId);
  refused('group functions refuse a DM', await A.db.rpc('rename_group', { p_conversation_id: dmId, p_name: 'x' }), 'not_group_member');
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  console.log(`Local Supabase: ${config.url}  (stack ${gate.project}, run ${runId})`);
  if (gate.isOn()) {
    console.log('The group switch was left ON by an earlier run — turning it OFF first.');
    gate.setOn(false);
  }
  const swept = await sweepLeftovers();
  if (swept) console.log(`Removed ${swept} leftover fixture account(s) from an earlier run.`);

  const users: Collector[] = [];
  let fatal: unknown = null;
  try {
    for (const label of ['A', 'B', 'C', 'D', 'E']) users.push(await createCollector(label));
    const [A, B, C, D, E] = users;
    await run(A, B, C, D, E);
  } catch (e) {
    fatal = e;
    console.error(`\nAborted in "${currentStep}": ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await Promise.all(users.map((u) => u.db.auth.signOut().catch(() => {})));
    await deleteFixtures(users.map((u) => u.id), [...createdConversations]);
    const leftover = await admin.from('profiles').select('id').like('username', `${USERNAME_PREFIX}${runId}%`);
    const leftoverConvs = createdConversations.size
      ? await admin.from('conversations').select('id').in('id', [...createdConversations])
      : { data: [] };
    console.log(`\nCleanup: ${users.length} accounts deleted; leftover profiles ${leftover.data?.length ?? '?'}, leftover conversations ${leftoverConvs.data?.length ?? '?'}; switch ${gate.isOn() ? 'ON (!)' : 'OFF'}.`);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${fatal ? ' (run aborted early)' : ''}.`);
  for (const f of failed) console.log(`  FAIL [${f.step}] ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
  process.exitCode = failed.length || fatal || gate.isOn() ? 1 : 0;
}

await main();

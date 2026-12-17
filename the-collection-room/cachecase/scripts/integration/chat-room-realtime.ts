/// <reference types="node" />
// CacheBooth chat room live updates (20261214130000_chat_room_realtime_signals.sql)
// — end to end through Supabase Realtime with real sockets, which pgTAP
// (one transaction, nothing committed, nothing broadcast) cannot exercise.
//
// Covers: a collector can join only their own private chat_user topic; they
// cannot publish on it or track presence; delivered payloads carry only
// {id, kind, room_id} (no body, sender, nonce or message id); a new message
// reaches every viewer and only viewers; a viewer without a lease gets
// nothing; a banned collector whose socket and lease are still established
// stops receiving room activity at once, and the RPCs refuse them; a blocked
// pair stops signalling each other but not others; a muted collector still
// receives; disabling the gate signals every viewer and the RPCs then refuse;
// 2 × 8 concurrent sends: every viewer is signalled and the list holds all 16
// exactly once.
//
// The launch gate must be on, so this script turns it on for the run and
// restores its previous value afterwards; it runs only on an isolated local
// stack. Disposable collectors (tagged in app_metadata) and one temporary
// room (slug crr-*) are created and removed; nothing else is touched.
//
// Run (Node 24 runs .ts directly):
//   CACHECASE_STACK_WORKDIR=<dir> node scripts/integration/chat-room-realtime.ts
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';

import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

import { requireIsolatedStack } from './local-stack.ts';

const stack = requireIsolatedStack();
const st = stack.st;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(st.API_URL, st.SERVICE_ROLE_KEY, opts);
const run = randomUUID().replace(/-/g, '').slice(0, 6);
const FIXTURE = 'chat-room-realtime-it';

const results: { name: string; ok: boolean }[] = [];
function check(name: string, ok: boolean, detail?: unknown) {
  results.push({ name, ok });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail !== undefined ? `  — ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
}
const step = (s: string) => console.log(`\n${s}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const sql = (q: string) =>
  execFileSync('docker', ['exec', '-i', stack.db, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAc', q], { encoding: 'utf8' }).trim();

type Signal = { raw: string; payload: Record<string, unknown> };
type User = { id: string; token: string; client: SupabaseClient; got: Signal[]; channel: RealtimeChannel | null };
// Never wait forever on Realtime.
const within = <T,>(p: Promise<T>, ms: number, fallback: T) =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

async function makeUser(key: string): Promise<User> {
  const email = `crr${run}${key}@example.test`;
  const password = `Crr-${randomBytes(12).toString('base64url')}`;
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { username: `crr${run}${key}` }, app_metadata: { fixture: FIXTURE },
  });
  if (error || !data.user) throw new Error(`create user ${key}: ${error?.message}`);
  const client = createClient(st.API_URL, st.ANON_KEY, opts);
  const { data: s, error: e } = await client.auth.signInWithPassword({ email, password });
  if (e || !s.session) throw new Error(`sign in ${key}: ${e?.message}`);
  client.realtime.setAuth(s.session.access_token);
  return { id: data.user.id, token: s.session.access_token, client, got: [], channel: null };
}

function join(client: SupabaseClient, topic: string, sink: Signal[], config: Record<string, unknown> = {}) {
  const channel = client.channel(topic, { config: { private: true, ...config } });
  return within(
    new Promise<{ channel: RealtimeChannel; status: string; error?: string }>((resolve) => {
      channel.on('broadcast', { event: '*' }, (m) => sink.push({ raw: JSON.stringify(m), payload: (m.payload ?? {}) as Record<string, unknown> }));
      channel.subscribe((status, err) => {
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') resolve({ channel, status, error: err?.message });
      });
    }),
    15_000,
    { channel, status: 'NO_ANSWER' },
  );
}
async function listen(u: User) {
  const j = await join(u.client, `chat_user:${u.id}`, u.got);
  u.channel = j.channel;
  return j.status;
}
const watch = (u: User, room: string) => u.client.rpc('watch_chat_room', { p_room_id: room });
const send = (u: User, room: string, body: string) =>
  u.client.rpc('send_chat_room_message', { p_room_id: room, p_body: body, p_client_nonce: randomUUID() });
const kinds = (u: User) => u.got.map((s) => s.payload.kind as string);
const reset = (...us: User[]) => us.forEach((u) => (u.got.length = 0));
const settle = () => sleep(1200);

async function sweep() {
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    for (const u of data.users) if (u.app_metadata?.fixture === FIXTURE) ids.push(u.id);
    if (data.users.length < 200) break;
  }
  if (ids.length) sql(`DELETE FROM public.user_blocks WHERE blocker_id IN (${ids.map((i) => `'${i}'`).join(',')})`);
  for (const id of ids) await admin.auth.admin.deleteUser(id); // messages, sanctions, leases and memberships cascade
  sql(`DELETE FROM public.chat_rooms WHERE slug LIKE 'crr-%'`);
  return ids.length;
}

async function main() {
  const room = sql(`INSERT INTO public.chat_rooms (slug, name, access, status, is_listed)
                    VALUES ('crr-${run}', 'Realtime ${run}', 'open', 'active', true) RETURNING id`).split('\n')[0];
  sql(`UPDATE private.chat_rooms_config SET enabled = true, changed_at = clock_timestamp(), changed_by = 'chat-room-realtime-it'`);
  const [A, B, C, D, E] = [await makeUser('a'), await makeUser('b'), await makeUser('c'), await makeUser('d'), await makeUser('e')];
  const all = [A, B, C, D, E];

  step('1. Topic authorization');
  for (const u of all) check(`${u === A ? 'A' : u === B ? 'B' : u === C ? 'C' : u === D ? 'D' : 'E'} joins their own private topic`, (await listen(u)) === 'SUBSCRIBED');
  const snoop: Signal[] = [];
  const other = await join(A.client, `chat_user:${B.id}`, snoop);
  check('joining another collector\'s topic is refused', other.status === 'CHANNEL_ERROR' && /Unauthorized/.test(other.error ?? ''), other.status);
  await A.client.removeChannel(other.channel);
  const mirror: Signal[] = [];
  // A second socket for A, to see whether anything A publishes is delivered.
  const A2 = createClient(st.API_URL, st.ANON_KEY, opts);
  A2.realtime.setAuth(A.token);
  const mirror2: Signal[] = [];
  const a2 = await join(A2, `chat_user:${A.id}`, mirror2);
  const second = await join(A2, `chat_user:${A.id}:publisher`, mirror, { broadcast: { self: true, ack: true } });
  check('a second session of A joins A\'s topic (to watch for published events)', a2.status === 'SUBSCRIBED', a2.status);
  check('…but no other chat_user-prefixed topic', second.status !== 'SUBSCRIBED', second.status);
  const ack = await within(A.channel!.send({ type: 'broadcast', event: 'chat_sync', payload: { room_id: room, kind: 'access' } }), 15_000, 'no answer');
  const track = await within(A.channel!.track({ online: true }).catch(() => 'threw'), 15_000, 'no answer');
  await settle();
  check('a client cannot publish on its topic (delivered to nobody, not even its other session)',
    mirror2.length === 0 && A.got.length === 0, { ack, mirror2: mirror2.length });
  check('…nor track presence there', track !== 'ok', track);
  await A2.removeAllChannels();

  step('2. A new message reaches viewers only');
  for (const u of [A, B, C, D]) {
    const lease = (await watch(u, room)).data as { lease?: number; signals?: number } | null;
    check('a reader takes a 120 s lease (with a signal count)', lease?.lease === 120 && typeof lease?.signals === 'number', lease);
  }
  const sentBefore = ((await watch(B, room)).data as { signals: number }).signals;
  reset(...all);
  const first = await send(A, room, `secret body ${run}`);
  await settle();
  check('B, C and D are signalled; E (not viewing) is not',
    [B, C, D].every((u) => kinds(u).join() === 'message') && E.got.length === 0, all.map(kinds));
  check('the sender, also viewing, gets it too (other devices)', kinds(A).join() === 'message', kinds(A));
  const payloads = all.flatMap((u) => u.got);
  const messageId = (first.data as { id: string }[] | null)?.[0]?.id ?? '';
  const nonce = sql(`SELECT client_nonce FROM public.chat_room_messages WHERE id = '${messageId}'`);
  check('payloads hold exactly id, kind and room_id',
    payloads.length > 0 && payloads.every((p) => Object.keys(p.payload).sort().join() === 'id,kind,room_id'), payloads[0]?.payload);
  check('no body, sender, nonce or message id anywhere in what was delivered',
    payloads.every((p) => !p.raw.includes('secret body') && !p.raw.includes(A.id) && !p.raw.includes(nonce) && !p.raw.includes(messageId)),
    payloads[0]?.raw);
  const sentAfter = ((await watch(B, room)).data as { signals: number }).signals;
  check('a renewal reports exactly the signals sent since (so a dropped delivery is detectable)',
    sentAfter - sentBefore === B.got.length, { sent: sentAfter - sentBefore, received: B.got.length });

  step('3. A ban on an established connection');
  reset(...all);
  sql(`INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES ('${room}', '${D.id}', 'ban', 'spam')`);
  await settle();
  check('the banned collector gets one access signal', kinds(D).join() === 'access', kinds(D));
  reset(...all);
  await send(B, room, 'after the ban');
  await settle();
  check('their socket and lease are still up, yet no room activity reaches them', D.got.length === 0 && kinds(C).join() === 'message', all.map(kinds));
  const banned = await D.client.rpc('list_chat_room_messages', { p_room_id: room });
  check('…and the list refuses them (42501 chat_room_unavailable)', banned.error?.message === 'chat_room_unavailable', banned.error);
  const renew = await watch(D, room);
  check('…as does renewing the lease', renew.error?.message === 'chat_room_unavailable', renew.error);

  step('4. Blocks and mutes');
  sql(`INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES ('${C.id}', '${B.id}')`);
  await settle();
  check('a block signals both collectors (access)', kinds(B).includes('access') && kinds(C).includes('access'), all.map(kinds));
  reset(...all);
  await send(B, room, 'from the blocked one');
  await settle();
  check('the blocker no longer gets the blocked collector\'s activity', C.got.length === 0 && kinds(A).join() === 'message', all.map(kinds));
  reset(...all);
  await send(A, room, 'from a third collector');
  await settle();
  check('…but still gets everyone else\'s', kinds(C).join() === 'message' && kinds(B).join() === 'message', all.map(kinds));
  sql(`INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES ('${room}', '${C.id}', 'mute', 'spam')`);
  await settle();
  reset(...all);
  await send(A, room, 'to a muted reader');
  await settle();
  check('a muted collector still receives room activity', kinds(C).join() === 'message', all.map(kinds));
  const mutedSend = await send(C, room, 'muted');
  check('…but cannot send (chat_muted)', mutedSend.error?.message === 'chat_muted', mutedSend.error);

  step('5. Concurrent sends');
  // Two fresh senders, each within the 8-per-30-seconds limit.
  const [F, G] = [await makeUser('f'), await makeUser('g')];
  reset(...all);
  const before = Number(sql(`SELECT count(*) FROM public.chat_room_messages WHERE room_id = '${room}' AND deleted_at IS NULL`));
  const bodies = [...Array.from({ length: 8 }, (_, i) => [F, `F burst ${i}`] as const), ...Array.from({ length: 8 }, (_, i) => [G, `G burst ${i}`] as const)];
  const sent = await Promise.all(bodies.map(([u, b]) => send(u, room, b)));
  await settle();
  check('16 concurrent sends from two collectors are all stored', sent.every((r) => !r.error), sent.filter((r) => r.error).map((r) => r.error?.message));
  const listed = await A.client.rpc('list_chat_room_messages', { p_room_id: room, p_limit: 100 });
  const ids = ((listed.data ?? []) as { id: string; body: string }[]).map((m) => m.id);
  check('the list holds every message exactly once', new Set(ids).size === ids.length && ids.length === before + 16, { listed: ids.length, before });
  check('every eligible viewer was signalled (one or more, to be coalesced by the client)',
    A.got.length > 0 && C.got.filter((s) => s.payload.kind === 'message').length > 0 && D.got.length === 0, all.map((u) => u.got.length));

  step('6. A viewer without a lease');
  await B.client.rpc('unwatch_chat_room', { p_room_id: room });
  reset(...all);
  await send(A, room, 'B has left');
  await settle();
  check('after leaving, B gets nothing even though their socket is open', B.got.length === 0 && kinds(A).join() === 'message', all.map(kinds));

  step('7. The launch gate');
  reset(...all);
  sql(`UPDATE private.chat_rooms_config SET enabled = false, changed_at = clock_timestamp(), changed_by = 'chat-room-realtime-it'`);
  await settle();
  check('gate off: every current lease holder is told to re-check access',
    kinds(A).join() === 'access' && kinds(C).join() === 'access', all.map(kinds));
  const closed = await A.client.rpc('list_chat_room_messages', { p_room_id: room });
  check('…and the list then refuses (chat_room_unavailable)', closed.error?.message === 'chat_room_unavailable', closed.error);
  sql(`UPDATE private.chat_rooms_config SET enabled = true, changed_at = clock_timestamp(), changed_by = 'chat-room-realtime-it'`);
  await settle();

  step('8. One account on two devices (CR5)');
  // E's second device: its own client and socket on E's topic.
  const E2 = createClient(st.API_URL, st.ANON_KEY, opts);
  E2.realtime.setAuth(E.token);
  const e2got: Signal[] = [];
  check('E\'s second device joins E\'s topic', (await join(E2, `chat_user:${E.id}`, e2got)).status === 'SUBSCRIBED');
  const [dev1, dev2] = [randomUUID(), randomUUID()];
  const w1 = await E.client.rpc('watch_chat_room', { p_room_id: room, p_client_id: dev1 });
  // REST calls go through E's signed-in client; the device is the client id.
  const w2 = await E.client.rpc('watch_chat_room', { p_room_id: room, p_client_id: dev2 });
  check('each device takes its own lease', !w1.error && !w2.error, [w1.error, w2.error]);
  await E.client.rpc('unwatch_chat_room', { p_room_id: room, p_client_id: dev1 });
  reset(...all);
  e2got.length = 0;
  await send(A, room, 'E left on one device');
  await settle();
  check('leaving on device 1 does not end device 2\'s live updates', e2got.map((s) => s.payload.kind).join() === 'message',
    e2got.map((s) => s.payload.kind));
  const renewed = (await E.client.rpc('watch_chat_room', { p_room_id: room, p_client_id: dev2 })).data as { signals: number } | null;
  check('…and device 2\'s count matches what it received (nothing lost, nothing to repair)', renewed?.signals === 1, renewed);
  await E2.removeAllChannels();

  for (const u of all) await u.client.removeAllChannels();
}

console.log(`Isolated local Supabase ${st.API_URL} (project ${stack.project}, run ${run})`);
const gateBefore = sql('SELECT enabled FROM private.chat_rooms_config');
const swept = await sweep();
if (swept) console.log(`Swept ${swept} leftover fixture account(s).`);
let fatal: unknown = null;
try {
  await main();
} catch (e) {
  fatal = e;
  console.error(`\nAborted: ${(e as Error).message}`);
} finally {
  const removed = await sweep();
  sql(`UPDATE private.chat_rooms_config SET enabled = ${gateBefore === 't'}, changed_at = clock_timestamp(), changed_by = 'chat-room-realtime-it'`);
  console.log(`\nCleanup: ${removed} fixture account(s) and the temporary room removed; launch gate restored to ${gateBefore === 't' ? 'ON' : 'OFF'}.`);
}
const failed = results.filter((x) => !x.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${fatal ? ' (aborted early)' : ''}.`);
for (const f of failed) console.log(`  FAIL ${f.name}`);
process.exit(failed.length || fatal ? 1 : 0);

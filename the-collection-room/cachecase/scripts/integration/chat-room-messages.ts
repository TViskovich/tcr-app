/// <reference types="node" />
// CacheBooth chat room messages (20261213120000_chat_rooms_core.sql and
// 20261213130000_chat_room_message_rpcs.sql) — end-to-end through PostgREST,
// with real concurrent requests, which the pgTAP tests (one transaction)
// cannot produce.
//
// Covers: signed-out callers refused; direct table writes and impersonation
// refused; no sender parameter to spoof; no self-assigned room role; the
// sender comes from the session; 10 concurrent identical retries → one row;
// 10 concurrent sends reusing one nonce with different bodies → one wins,
// nine conflict; 20 concurrent sends → exactly 8 accepted (burst limit) with
// a retry hint; retries still succeed while rate-limited; keyset pagination
// with no overlap; page-size limit; author-only deletion leaving a tombstone.
//
// The launch gate (private.chat_rooms_config) must be on for messages to be
// readable, so this script turns it on for the run and restores its previous
// value afterwards. Because it writes that owner-only setting, it runs only on
// an isolated local stack. Disposable collectors (tagged in app_metadata) and
// one temporary room (slug crm-*) are created and removed; nothing else is
// touched.
//
// Prerequisite: an isolated local stack with both migrations applied (no Edge
// Functions needed). Run (Node 24 runs .ts directly):
//   CACHECASE_STACK_WORKDIR=<dir> node scripts/integration/chat-room-messages.ts
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

import { requireIsolatedStack } from './local-stack.ts';

const stack = requireIsolatedStack();
const st = stack.st;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(st.API_URL, st.SERVICE_ROLE_KEY, opts);
const run = randomUUID().replace(/-/g, '').slice(0, 6);
const FIXTURE = 'chat-room-messages-it';

const results: { name: string; ok: boolean }[] = [];
function check(name: string, ok: boolean, detail?: unknown) {
  results.push({ name, ok });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail !== undefined ? `  — ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
}
const step = (s: string) => console.log(`\n${s}`);

// Owner-only objects (the launch gate, rooms) are written as the database owner.
const sql = (q: string) =>
  execFileSync('docker', ['exec', '-i', stack.db, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAc', q], { encoding: 'utf8' }).trim();

type User = { id: string; token: string };
async function makeUser(key: string): Promise<User> {
  const email = `crm${run}${key}@example.test`;
  const password = `Crm-${randomBytes(12).toString('base64url')}`;
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { username: `crm${run}${key}` }, app_metadata: { fixture: FIXTURE },
  });
  if (error || !data.user) throw new Error(`create user ${key}: ${error?.message}`);
  const client = createClient(st.API_URL, st.ANON_KEY, opts);
  const { data: s, error: e } = await client.auth.signInWithPassword({ email, password });
  if (e || !s.session) throw new Error(`sign in ${key}: ${e?.message}`);
  return { id: data.user.id, token: s.session.access_token };
}

type Res = { status: number; json: any };
async function rest(path: string, body: unknown, token?: string): Promise<Res> {
  const res = await fetch(`${st.API_URL}/rest/v1/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: st.ANON_KEY, authorization: `Bearer ${token ?? st.ANON_KEY}` },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = text;
  try { json = JSON.parse(text); } catch { /* keep text */ }
  return { status: res.status, json };
}
const send = (room: string, body: string, nonce: string, token?: string) =>
  rest('rpc/send_chat_room_message', { p_room_id: room, p_body: body, p_client_nonce: nonce }, token);

async function sweep() {
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    for (const u of data.users) if (u.app_metadata?.fixture === FIXTURE) ids.push(u.id);
    if (data.users.length < 200) break;
  }
  for (const id of ids) await admin.auth.admin.deleteUser(id); // their messages and memberships cascade
  sql(`DELETE FROM public.chat_rooms WHERE slug LIKE 'crm-%' AND NOT EXISTS (SELECT 1 FROM public.chat_room_messages m WHERE m.room_id = chat_rooms.id)`);
  return ids.length;
}

async function main() {
  const room = sql(`INSERT INTO public.chat_rooms (slug, name, access, status, is_listed)
                    VALUES ('crm-${run}', 'Integration ${run}', 'open', 'active', true) RETURNING id`).split('\n')[0];
  sql('UPDATE private.chat_rooms_config SET enabled = true, changed_at = clock_timestamp(), changed_by = current_user');
  const [A, B, C] = [await makeUser('a'), await makeUser('b'), await makeUser('c')];

  step('1. Signed-out callers, direct writes and impersonation');
  for (const [fn, body] of [['send_chat_room_message', { p_room_id: room, p_body: 'x', p_client_nonce: randomUUID() }],
    ['list_chat_room_messages', { p_room_id: room }], ['delete_my_chat_room_message', { p_message_id: randomUUID() }]] as const) {
    const r = await rest(`rpc/${fn}`, body);
    check(`signed out: ${fn} refused (401, 42501)`, r.status === 401 && r.json?.code === '42501', r);
  }
  let r = await rest('chat_room_messages', { room_id: room, sender_id: A.id, body: 'direct', client_nonce: randomUUID() }, A.token);
  check('a direct message insert is refused (403, 42501)', r.status === 403 && r.json?.code === '42501', r);
  r = await rest('chat_room_messages', { room_id: room, sender_id: B.id, body: 'as B', client_nonce: randomUUID() }, A.token);
  check('…and so is one claiming another sender', r.status === 403 && r.json?.code === '42501', r);
  r = await rest('rpc/send_chat_room_message', { p_room_id: room, p_body: 'spoof', p_client_nonce: randomUUID(), p_sender_id: B.id }, A.token);
  check('send has no sender parameter to spoof (PGRST202)', r.status === 404 && r.json?.code === 'PGRST202', r);
  r = await rest('chat_room_members', { room_id: room, user_id: A.id, role: 'owner' }, A.token);
  check('a collector cannot make themselves a room owner', r.status === 403 && r.json?.code === '42501', r);

  step('2. Sending');
  r = await send(room, 'hello over the API', randomUUID(), A.token);
  const first = r.json?.[0];
  check('the sender comes from the session; profile and badge are returned',
    r.status === 200 && first?.sender_id === A.id && first?.sender_username === `crm${run}a` && first?.sender_badge === null, r);

  step('3. Concurrent retries and nonce conflicts');
  const n1 = randomUUID();
  const same = await Promise.all(Array.from({ length: 10 }, () => send(room, 'retry me', n1, A.token)));
  check('10 concurrent identical retries all return the same message',
    same.every((x) => x.status === 200) && new Set(same.map((x) => x.json?.[0]?.id)).size === 1, same.map((x) => [x.status, x.json?.message]));
  check('…and store exactly one row', sql(`SELECT count(*) FROM public.chat_room_messages WHERE client_nonce = '${n1}'`) === '1');
  const n2 = randomUUID();
  const clash = await Promise.all(Array.from({ length: 10 }, (_, i) => send(room, `body ${i}`, n2, B.token)));
  check('10 concurrent sends reusing one nonce with different bodies: one wins, nine conflict',
    clash.filter((x) => x.status === 200).length === 1
      && clash.filter((x) => x.json?.code === '23505' && x.json?.message === 'chat_nonce_conflict').length === 9,
    clash.map((x) => [x.status, x.json?.message]));
  check('…and store exactly one row', sql(`SELECT count(*) FROM public.chat_room_messages WHERE client_nonce = '${n2}'`) === '1');

  step('4. Concurrent sends against the rate limit');
  const burst = await Promise.all(Array.from({ length: 20 }, (_, i) => send(room, `burst ${i}`, randomUUID(), C.token)));
  const limited = burst.filter((x) => x.json?.code === '54000' && x.json?.message === 'rate_limited');
  check('20 concurrent sends: exactly 8 accepted, 12 rate-limited',
    burst.filter((x) => x.status === 200).length === 8 && limited.length === 12, burst.map((x) => [x.status, x.json?.message]));
  check('…and exactly 8 rows stored', sql(`SELECT count(*) FROM public.chat_room_messages WHERE sender_id = '${C.id}'`) === '8');
  check('a rate-limited response says when to retry', /retry_after_seconds=\d+/.test(limited[0]?.json?.details ?? ''), limited[0]);
  const accepted = burst.find((x) => x.status === 200)!.json[0];
  const acceptedNonce = sql(`SELECT client_nonce FROM public.chat_room_messages WHERE id = '${accepted.id}'`);
  const again = await Promise.all(Array.from({ length: 5 }, () => send(room, accepted.body, acceptedNonce, C.token)));
  check('retries of an accepted message still succeed while rate-limited',
    again.every((x) => x.status === 200 && x.json?.[0]?.id === accepted.id), again.map((x) => [x.status, x.json?.message]));

  step('5. Listing');
  r = await rest('rpc/list_chat_room_messages', { p_room_id: room, p_limit: 5 }, B.token);
  check('a page of 5 in the documented shape, without the nonce',
    r.status === 200 && r.json?.length === 5 && 'sender_badge' in r.json[0] && !('client_nonce' in r.json[0]), r);
  const last = r.json?.[4];
  const total = Number(sql(`SELECT count(*) FROM public.chat_room_messages WHERE room_id = '${room}' AND deleted_at IS NULL`));
  r = await rest('rpc/list_chat_room_messages', { p_room_id: room, p_before_created_at: last?.created_at, p_before_id: last?.id, p_limit: 100 }, B.token);
  check(`the cursor continues with no overlap (${total} in total)`,
    r.status === 200 && r.json?.length === total - 5 && !r.json.some((m: { id: string }) => m.id === last?.id), { got: r.json?.length, total });
  r = await rest('rpc/list_chat_room_messages', { p_room_id: room, p_limit: 101 }, B.token);
  check('a page size over 100 is refused (22023)', r.status === 400 && r.json?.code === '22023', r);

  step('6. Author deletion');
  r = await rest('rpc/delete_my_chat_room_message', { p_message_id: first?.id }, B.token);
  check('another collector cannot delete the message (P0002)', r.json?.code === 'P0002', r);
  r = await rest('rpc/delete_my_chat_room_message', { p_message_id: first?.id }, A.token);
  check('the author deletes it', r.status === 200 && !!r.json?.[0]?.deleted_at, r);
  check('…leaving a tombstone', sql(`SELECT body IS NULL AND deleted_at IS NOT NULL FROM public.chat_room_messages WHERE id = '${first?.id}'`) === 't');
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
  sql(`UPDATE private.chat_rooms_config SET enabled = ${gateBefore === 't'}, changed_at = clock_timestamp(), changed_by = current_user`);
  console.log(`\nCleanup: ${removed} fixture account(s) and the temporary room removed; launch gate restored to ${gateBefore === 't' ? 'ON' : 'OFF'}.`);
}
const failed = results.filter((x) => !x.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${fatal ? ' (aborted early)' : ''}.`);
for (const f of failed) console.log(`  FAIL ${f.name}`);
process.exitCode = failed.length || fatal ? 1 : 0;

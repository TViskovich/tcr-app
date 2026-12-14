/// <reference types="node" />
// CacheBooth chat room moderation (20261213140000_chat_room_moderation.sql) —
// reporting against concurrent author deletion, through PostgREST with real
// concurrent sessions (pgTAP runs in one transaction and cannot do this).
//
// The rule: a report that succeeds always keeps the message text, and a
// message deleted first cannot be reported. Covers:
//   * report first, held open in a transaction: the author's deletion waits
//     for it, and the report keeps the text;
//   * deletion first, held open: the report waits, then answers not_found
//     and stores nothing;
//   * simultaneous report and deletion pairs: every pair ends with the message
//     deleted, and either a report holding the exact text or no report.
//
// The launch gate (private.chat_rooms_config) must be on, so this script
// turns it on for the run and restores its previous value afterwards. Because
// it writes that owner-only setting, it runs only on an isolated local stack.
// Disposable collectors (tagged in app_metadata) and one temporary room (slug
// crmod-*) are created and removed; their reports and messages go with them.
//
// Prerequisite: an isolated local stack with the chat room migrations applied
// (no Edge Functions needed). Run (Node 24 runs .ts directly):
//   CACHECASE_STACK_WORKDIR=<dir> node scripts/integration/chat-room-moderation.ts
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

import { requireIsolatedStack } from './local-stack.ts';

const stack = requireIsolatedStack();
const st = stack.st;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(st.API_URL, st.SERVICE_ROLE_KEY, opts);
const run = randomUUID().replace(/-/g, '').slice(0, 6);
const FIXTURE = 'chat-room-moderation-it';
const RACES_PER_REPORTER = 4; // the report rate limit is 5 per 10 minutes per reporter
const REPORTERS = 4;

const results: { name: string; ok: boolean }[] = [];
function check(name: string, ok: boolean, detail?: unknown) {
  results.push({ name, ok });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail !== undefined ? `  — ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
}
const step = (s: string) => console.log(`\n${s}`);

const psqlArgs = ['exec', '-i', stack.db, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA'];
const sql = (q: string) => execFileSync('docker', [...psqlArgs, '-c', q], { encoding: 'utf8' }).trim();
// A second database session that holds a transaction open as a signed-in
// collector (the same claims PostgREST sets), then commits.
function heldSession(userId: string, statement: string, holdSeconds: number): Promise<{ code: number | null; out: string }> {
  const script = `BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '${JSON.stringify({ sub: userId, role: 'authenticated' })}', true);
SELECT set_config('request.jwt.claim.sub', '${userId}', true);
${statement};
SELECT pg_sleep(${holdSeconds});
COMMIT;`;
  return new Promise((resolve) => {
    const p = spawn('docker', psqlArgs, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code, out }));
    p.stdin.end(script);
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type User = { id: string; token: string };
async function makeUser(key: string): Promise<User> {
  const email = `crmod${run}${key}@example.test`;
  const password = `Crmod-${randomBytes(12).toString('base64url')}`;
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { username: `crmod${run}${key}` }, app_metadata: { fixture: FIXTURE },
  });
  if (error || !data.user) throw new Error(`create user ${key}: ${error?.message}`);
  const client = createClient(st.API_URL, st.ANON_KEY, opts);
  const { data: s, error: e } = await client.auth.signInWithPassword({ email, password });
  if (e || !s.session) throw new Error(`sign in ${key}: ${e?.message}`);
  return { id: data.user.id, token: s.session.access_token };
}

async function rpc(fn: string, body: unknown, token: string) {
  const res = await fetch(`${st.API_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: st.ANON_KEY, authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = text;
  try { json = JSON.parse(text); } catch { /* keep text */ }
  return { status: res.status, json };
}
const report = (id: string, u: User) => rpc('submit_report', { p_target_type: 'room_message', p_target_id: id, p_reason: 'spam' }, u.token);
const del = (id: string, u: User) => rpc('delete_my_chat_room_message', { p_message_id: id }, u.token);

// Fixture messages are written directly (the send RPC's rate limit would slow
// the run; sending itself is covered by chat-room-messages.ts).
const message = (room: string, author: User, body: string) =>
  sql(`INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce)
       VALUES ('${room}', '${author.id}', '${body}', gen_random_uuid()) RETURNING id`).split('\n')[0];
const reportRow = (id: string) => sql(`SELECT coalesce(evidence ->> 'body', '<null>') FROM public.content_reports
                                       WHERE target_type = 'room_message' AND target_id = '${id}'`);
const isTombstone = (id: string) => sql(`SELECT body IS NULL AND deleted_at IS NOT NULL FROM public.chat_room_messages WHERE id = '${id}'`) === 't';

async function sweep() {
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    for (const u of data.users) if (u.app_metadata?.fixture === FIXTURE) ids.push(u.id);
    if (data.users.length < 200) break;
  }
  if (ids.length) {
    // Reports by or about the fixtures, and their audit rows' report links,
    // are fixture data too. Reports filed here are never actioned or held.
    sql(`DELETE FROM public.content_reports WHERE target_type = 'room_message'
           AND target_id IN (SELECT id FROM public.chat_room_messages WHERE sender_id IN ('${ids.join("','")}'))`);
  }
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  sql(`DELETE FROM public.chat_rooms WHERE slug LIKE 'crmod-%' AND NOT EXISTS (SELECT 1 FROM public.chat_room_messages m WHERE m.room_id = chat_rooms.id)`);
  return ids.length;
}

async function main() {
  const room = sql(`INSERT INTO public.chat_rooms (slug, name, access, status, is_listed)
                    VALUES ('crmod-${run}', 'Moderation ${run}', 'open', 'active', true) RETURNING id`).split('\n')[0];
  sql('UPDATE private.chat_rooms_config SET enabled = true, changed_at = clock_timestamp(), changed_by = current_user');
  const author = await makeUser('a');
  const holder = await makeUser('h');
  const reporters = await Promise.all(Array.from({ length: REPORTERS }, (_, i) => makeUser(`r${i}`)));

  step('1. Report first (held open), deletion second');
  const m1 = message(room, author, 'report wins');
  const held = heldSession(holder.id, `SELECT public.submit_report('room_message', '${m1}', 'spam', NULL)`, 2);
  await sleep(600);
  const t0 = Date.now();
  const d1 = await del(m1, author);
  const waited = Date.now() - t0;
  const h1 = await held;
  check('the report commits', h1.code === 0 && h1.out.includes('"already_reported": false'), h1.out);
  check(`the deletion waited for the report (${waited} ms)`, waited >= 900, waited);
  check('the deletion then succeeds', d1.status === 200 && !!d1.json?.[0]?.deleted_at, d1);
  check('the report kept the exact text', reportRow(m1) === 'report wins', reportRow(m1));
  check('the message is a tombstone', isTombstone(m1));

  step('2. Deletion first (held open), report second');
  const m2 = message(room, author, 'deletion wins');
  const heldDelete = heldSession(author.id, `SELECT public.delete_my_chat_room_message('${m2}')`, 2);
  await sleep(600);
  const t1 = Date.now();
  const r2 = await report(m2, reporters[0]);
  const waited2 = Date.now() - t1;
  const h2 = await heldDelete;
  check('the deletion commits', h2.code === 0, h2.out);
  check(`the report waited for the deletion (${waited2} ms)`, waited2 >= 900, waited2);
  check('the report answers not_found (P0002)', r2.json?.code === 'P0002' && r2.json?.message === 'not_found', r2);
  check('no report was stored', reportRow(m2) === '');
  check('the message is a tombstone', isTombstone(m2));

  step(`3. ${REPORTERS * RACES_PER_REPORTER} simultaneous report/deletion pairs`);
  const outcomes = { reported: 0, refused: 0, bad: [] as unknown[] };
  for (let round = 0; round < RACES_PER_REPORTER; round++) {
    await Promise.all(reporters.map(async (rep, i) => {
      const text = `race ${round}-${i} ${randomUUID().slice(0, 8)}`;
      const id = message(room, author, text);
      const [r, d] = await Promise.all([report(id, rep), del(id, author)]);
      const stored = reportRow(id);
      const okReported = r.status === 200 && r.json?.status === 'received' && stored === text;
      const okRefused = r.json?.code === 'P0002' && r.json?.message === 'not_found' && stored === '';
      if (okReported) outcomes.reported++;
      else if (okRefused) outcomes.refused++;
      else outcomes.bad.push({ report: r, stored, text });
      if (d.status !== 200 || !isTombstone(id)) outcomes.bad.push({ delete: d });
    }));
  }
  check('every pair: the message is deleted, and the report either holds the exact text or does not exist',
    outcomes.bad.length === 0, outcomes.bad);
  check('no stored report has lost its text',
    sql(`SELECT count(*) FROM public.content_reports r JOIN public.chat_room_messages m ON m.id = r.target_id
         WHERE r.target_type = 'room_message' AND m.room_id = '${room}' AND (r.evidence ->> 'body') IS NULL`) === '0');
  console.log(`  (outcomes: ${outcomes.reported} reported before deletion, ${outcomes.refused} refused after deletion)`);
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
  console.log(`\nCleanup: ${removed} fixture account(s), their reports and the temporary room removed; launch gate restored to ${gateBefore === 't' ? 'ON' : 'OFF'}.`);
}
const failed = results.filter((x) => !x.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${fatal ? ' (aborted early)' : ''}.`);
for (const f of failed) console.log(`  FAIL ${f.name}`);
process.exitCode = failed.length || fatal ? 1 : 0;

/// <reference types="node" />
// Existing-account policy acknowledgment — end-to-end through the REAL APIs
// (PostgREST, Storage, Edge Functions, Auth) against an ISOLATED disposable
// local stack (it writes the owner-only requirements table and fixture
// accounts). Covers 20261205113000_policy_acknowledgment.sql:
//   * nothing changes until a requirement is active;
//   * then an already-signed-in collector without an agreement is held —
//     reads empty, writes refused with policy_acknowledgment_required,
//     Storage refused — while their public content stays visible to others;
//   * Download My Data and Delete Account (schedule/cancel) still work;
//   * acknowledging (versions + 18+) releases them, and the archive then
//     contains the agreement (account/policy_acceptances.json);
//   * sign-up with versions other than the active requirement is refused
//     (consent_outdated) and creates nothing;
//   * removing the requirement releases everyone at once.
//
// Prerequisites (isolated stack only — refused anywhere else):
//   supabase start --workdir <dir>            (own project_id and ports)
//   echo CACHECASE_LOCAL_ALLOW_DRAFT_POLICIES=1 > <env file>
//   supabase functions serve --workdir <dir> --env-file <env file>
// Run (Node 24 runs .ts directly):
//   CACHECASE_STACK_WORKDIR=<dir> node scripts/integration/policy-acknowledgment.ts
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { ageConfirmation, currentPolicyConsent } from '../../lib/legal-policies.ts';
import { requireIsolatedStack } from './local-stack.ts';

const stack = requireIsolatedStack();
const st = stack.st;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(st.API_URL, st.SERVICE_ROLE_KEY, opts);
const anon = createClient(st.API_URL, st.ANON_KEY, opts);
const run = randomUUID().replace(/-/g, '').slice(0, 6);
const V = '2027-01-01'; // the required versions used for this run
const work = mkdtempSync(join(tmpdir(), 'cc-policy-ack-'));

const results: { name: string; ok: boolean }[] = [];
function check(name: string, ok: boolean, detail?: unknown) {
  results.push({ name, ok });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail !== undefined ? `  — ${JSON.stringify(detail)}` : ''}`);
}
const step = (s: string) => console.log(`\n${s}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Owner-only table: written through the database owner, as the runbook does.
const sql = (q: string) =>
  execFileSync('docker', ['exec', '-i', stack.db, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAc', q], { encoding: 'utf8' }).trim();
const activate = (terms = V) =>
  sql(`INSERT INTO private.policy_requirements (terms_version, privacy_version, guidelines_version, minimum_age, effective_at)
       VALUES ('${terms}', '${V}', '${V}', 18, now()) ON CONFLICT (singleton) DO UPDATE
       SET terms_version = EXCLUDED.terms_version, privacy_version = EXCLUDED.privacy_version,
           guidelines_version = EXCLUDED.guidelines_version, effective_at = EXCLUDED.effective_at, updated_at = now()`);
const deactivate = () => sql('DELETE FROM private.policy_requirements');

type User = { id: string; email: string; password: string; client: SupabaseClient; token: string };
async function makeUser(key: string): Promise<User> {
  const email = `pa${run}${key}@example.test`;
  const password = `Pa-${randomBytes(12).toString('base64url')}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { username: `pa${run}${key}` } });
  if (error || !data.user) throw new Error(`create user ${key}: ${error?.message}`);
  const client = createClient(st.API_URL, st.ANON_KEY, opts);
  const { data: s, error: e } = await client.auth.signInWithPassword({ email, password });
  if (e || !s.session) throw new Error(`sign in ${key}: ${e?.message}`);
  return { id: data.user.id, email, password, client, token: s.session.access_token };
}
async function fn(name: string, body: Record<string, unknown>, token?: string) {
  const res = await fetch(`${st.API_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: st.ANON_KEY, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  let json: Record<string, any> | null = null;
  try {
    json = (await res.json()) as Record<string, any>;
  } catch {}
  return { status: res.status, json };
}
const status = async (u: User) => (await u.client.rpc('my_policy_status')).data as Record<string, any> | null;

async function sweep() {
  deactivate();
  const users = (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.filter((u) => /^pa[0-9a-f]{6}[a-z]@example\.test$/.test(u.email ?? ''));
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
  await admin.from('waitlist_signups').delete().like('email', 'pa%@example.test');
  return users.length;
}

async function main() {
  const A = await makeUser('a');
  const B = await makeUser('b');
  const { error: postError } = await A.client.from('posts').insert({ user_id: A.id, post_type: 'text', caption: `pa ${run}` });
  if (postError) throw new Error(`A's post: ${postError.message}`);

  step('1. No requirement: nothing changes');
  check('status: not configured, not pending', (await status(A))?.configured === false && (await status(A))?.pending === false, await status(A));
  check('A reads its own post', ((await A.client.from('posts').select('id').eq('user_id', A.id)).data ?? []).length === 1);

  step('2. Requirement takes effect — A\'s session was opened before it');
  activate();
  const sA = await status(A);
  check('A is pending, with the required versions', sA?.pending === true && sA?.terms_version === V && sA?.minimum_age === 18, sA);
  check('A reads nothing (server-side), on the session it already had',
    ((await A.client.from('posts').select('id')).data ?? []).length === 0 && ((await A.client.from('profiles').select('id')).data ?? []).length === 0);
  const follow = await A.client.from('follows').insert({ follower_id: A.id, following_id: B.id });
  check('A\'s writes are refused: policy_acknowledgment_required', follow.error?.message === 'policy_acknowledgment_required', follow.error);
  const upload = await A.client.storage.from('item-images').upload(`${A.id}/pa-${run}.jpg`, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { contentType: 'image/jpeg' });
  check('A\'s Storage uploads are refused', !!upload.error, upload.error?.message);
  const forged = await A.client.from('policy_acceptances').insert({ user_id: A.id, terms_version: V, privacy_version: V, guidelines_version: V, age_confirmed_minimum: 18, context: 'acknowledgment' });
  check('A cannot write an agreement directly', !!forged.error, forged.error?.message);
  check('others (signed out) still see A\'s public post', ((await anon.from('posts').select('id').eq('user_id', A.id)).data ?? []).length === 1);
  check('B (no agreement either) is pending too', (await status(B))?.pending === true);

  step('3. Download My Data and Delete Account stay available while held');
  const exStatus = await fn('account-export', { action: 'status' }, A.token);
  check('export status → 200', exStatus.status === 200, exStatus);
  const exReq = await fn('account-export', { action: 'request' }, A.token);
  check('export request accepted', exReq.status === 200 && !!exReq.json?.export, exReq);
  const sched = await fn('account-deletion', { action: 'schedule', confirmation: 'DELETE' }, A.token);
  check('schedule deletion → 200', sched.status === 200, sched);
  const ackWhileDeleting = (await A.client.rpc('acknowledge_policies', { p_terms_version: V, p_privacy_version: V, p_guidelines_version: V, p_age_confirmed_minimum: 18 })).data;
  check('…while pending deletion there is nothing to acknowledge (account_unavailable)', ackWhileDeleting === 'account_unavailable', ackWhileDeleting);
  const cancel = await fn('account-deletion', { action: 'cancel' }, A.token);
  check('cancel deletion → 200', cancel.status === 200, cancel);

  step('4. Acknowledging');
  const ack = (args: Record<string, unknown>) => A.client.rpc('acknowledge_policies', args).then((r) => r.data);
  check('other versions → outdated', (await ack({ p_terms_version: '2026-01-01', p_privacy_version: V, p_guidelines_version: V, p_age_confirmed_minimum: 18 })) === 'outdated');
  check('age 17 → age_confirmation_required', (await ack({ p_terms_version: V, p_privacy_version: V, p_guidelines_version: V, p_age_confirmed_minimum: 17 })) === 'age_confirmation_required');
  check('still pending after refused attempts', (await status(A))?.pending === true);
  check('required versions + 18 → acknowledged', (await ack({ p_terms_version: V, p_privacy_version: V, p_guidelines_version: V, p_age_confirmed_minimum: 18 })) === 'acknowledged');
  check('A is released: not pending, reads and writes work',
    (await status(A))?.pending === false && ((await A.client.from('posts').select('id').eq('user_id', A.id)).data ?? []).length === 1
      && !(await A.client.from('follows').insert({ follower_id: A.id, following_id: B.id })).error);

  step('5. The agreement is in Download My Data');
  let final: Record<string, any> | null = null;
  for (let i = 0; i < 400; i++) {
    final = (await fn('account-export', { action: 'advance' }, A.token)).json;
    if (['ready', 'failed', 'expired'].includes(final?.export?.state)) break;
    await sleep(150);
  }
  check('the export completes', final?.export?.state === 'ready', final?.export?.state);
  const dl = await fn('account-export', { action: 'download' }, A.token);
  const parts = (dl.json?.parts ?? []) as { part: number; url: string }[];
  let agreements: Record<string, unknown>[] | null = null;
  for (const p of parts) {
    const zip = join(work, `a-part${p.part}.zip`);
    writeFileSync(zip, Buffer.from(await (await fetch(p.url.replace(/^https?:\/\/[^/]+/, st.API_URL))).arrayBuffer()));
    try {
      agreements = JSON.parse(execFileSync('unzip', ['-p', zip, 'account/policy_acceptances.json'], { encoding: 'utf8' }));
    } catch {}
  }
  check('account/policy_acceptances.json lists the acknowledgment (versions, context, age, time) and nothing else',
    agreements?.length === 1 && agreements[0].context === 'acknowledgment' && agreements[0].terms_of_service_version === V
      && agreements[0].community_guidelines_version === V && agreements[0].confirmed_minimum_age === 18 && typeof agreements[0].accepted_at === 'string'
      && !JSON.stringify(agreements).includes(A.id), agreements);

  step('6. Sign-up must match the active requirement');
  const code = Array.from({ length: 20 }, () => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[randomInt(32)]).join('');
  const wEmail = `pa${run}w@example.test`;
  await admin.from('waitlist_signups').insert({ name: 'W', email: wEmail, status: 'access_granted', access_code: createHash('sha256').update(code).digest('hex'),
    access_granted_at: new Date().toISOString(), access_code_expires_at: new Date(Date.now() + 86_400_000).toISOString() });
  const signup = await fn('redeem-waitlist-invite', { code, email: wEmail, username: `pa${run}w`, password: `Pa-${randomBytes(12).toString('base64url')}`,
    policy_consent: currentPolicyConsent(), age_confirmation: ageConfirmation() });
  const wUsers = (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.filter((u) => u.email === wEmail);
  const wRow = (await admin.from('waitlist_signups').select('status').eq('email', wEmail).single()).data;
  check(`this app's versions (${currentPolicyConsent().terms_version}) ≠ the active requirement → 409 consent_outdated, nothing created, invite unused`,
    signup.status === 409 && signup.json?.reason === 'consent_outdated' && wUsers.length === 0 && wRow?.status === 'access_granted', { signup, users: wUsers.length, wRow });

  step('7. New versions: acknowledged accounts are asked again');
  activate('2027-06-01');
  check('A (acknowledged the previous versions) is pending again', (await status(A))?.pending === true);

  step('8. Removing the requirement releases everyone at once');
  deactivate();
  check('A and B are no longer pending, and read normally', (await status(A))?.pending === false && (await status(B))?.pending === false
    && ((await B.client.from('posts').select('id').eq('user_id', A.id)).data ?? []).length === 1);
}

console.log(`Isolated local Supabase ${st.API_URL} (project ${stack.project}, run ${run})`);
const swept = await sweep();
if (swept) console.log(`Swept ${swept} leftover fixture account(s).`);
let fatal: unknown = null;
try {
  await main();
} catch (e) {
  fatal = e;
  console.error(`\nAborted: ${(e as Error).message}`);
} finally {
  console.log(`\nCleanup: ${await sweep()} fixture account(s) removed; requirement cleared.`);
  rmSync(work, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${fatal ? ' (aborted early)' : ''}.`);
for (const f of failed) console.log(`  FAIL ${f.name}`);
process.exitCode = failed.length || fatal ? 1 : 0;

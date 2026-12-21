// Onboarding after first sign-in + Dashboard App Guide — UI test of the real
// app (web build) against the LOCAL Supabase stack. Each page is its own
// browser context (separate storage), i.e. a separate device; reloading a
// page is an app restart.
//
//   N — new account: first sign-in → onboarding → finish → own Profile; restart,
//       sign-out/in, session refresh and a second device never re-open it;
//       App Guide replays it from the Dashboard without changing the record
//   S — new account that skips → own Profile
//   E — existing account (backdated, no record): onboarding once → own Profile;
//       a second device whose session predates the record, a restart and
//       sign-out/in never re-open it; App Guide still replays it
//   C — existing account (backdated) that already skipped it: straight to own
//       Profile, its record left exactly as it was
//   P — new account pending deletion: the Pending Deletion screen, never onboarding
//   U — new account suspended: the Account Suspended screen; once lifted, onboarding
//   M — admin who suspends U
// The service role only creates/deletes accounts (C with its earlier record),
// backdates E and C, schedules P's
// deletion and grants M's admin row; completion is written by the app.
//
// Prerequisites: supabase start; Metro on :8090 whose web bundle points at
// this local stack (127.0.0.1, or this Mac's LAN address for device testing);
// shell-proxy.mjs on :8091.
// Run:  node scripts/integration/ui/onboarding-ui.mjs
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { createClient } from '@supabase/supabase-js';

import { launchChrome } from './cdp.mjs';

const FIXTURE_TAG = 'onboarding-it';
const KEY = 'cachecase_intro';
const APP = process.env.UI_APP_URL ?? 'http://127.0.0.1:8091';
const OUT = process.env.UI_OUT ?? `${process.env.TMPDIR ?? '/tmp'}/cachecase-onboarding-ui`;
mkdirSync(OUT, { recursive: true });

const raw = execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const st = JSON.parse(raw.slice(raw.indexOf('{')));
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(st.API_URL)) throw new Error(`Refusing: ${st.API_URL} is not local.`);
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(APP)) throw new Error(`Refusing: ${APP} is not local.`);
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(st.API_URL, st.SERVICE_ROLE_KEY, opts);
{
  // The web build must talk to THIS local stack: loopback, or a private LAN
  // address on the same port (Metro started for a physical device).
  const html = await (await fetch(APP)).text();
  const src = html.match(/src="([^"]+entry\.bundle[^"]*)"/)?.[1];
  const bundle = await (await fetch(new URL(src, APP))).text();
  const url = bundle.match(/"EXPO_PUBLIC_SUPABASE_URL": \{ enumerable: true, value: "([^"]+)"/)?.[1] ?? '';
  const port = new URL(st.API_URL).port;
  const ok = new RegExp(`^http://(127\\.0\\.0\\.1|localhost|10\\.\\d+\\.\\d+\\.\\d+|192\\.168\\.\\d+\\.\\d+|172\\.(1[6-9]|2\\d|3[01])\\.\\d+\\.\\d+):${port}$`).test(url);
  if (!ok) throw new Error(`Refusing: the web build is not pointed at the local Supabase stack (${url || 'not found'}).`);
}
const psql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_cachecase', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAc', q], { encoding: 'utf8' }).trim();

// ── Check harness ──────────────────────────────────────────────────────────
const results = [];
let current = '';
const step = (name) => {
  current = name;
  console.log(`\n${name}`);
};
function check(name, ok, detail) {
  results.push({ step: current, name, ok: !!ok });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail !== undefined ? `  — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
}
async function eventually(name, page, fn, timeout = 15000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last === true) return check(name, true);
    } catch (e) {
      last = e.message;
    }
    await sleep(300);
  }
  await page.screenshot(`${OUT}/fail-${results.length}.png`);
  check(name, false, `${last ?? 'timed out'} (screenshot fail-${results.length}.png)`);
}
/** Stays true for the whole window (e.g. "onboarding never appears"). */
async function throughout(name, page, fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn().catch((e) => e.message);
    if (v !== true) {
      await page.screenshot(`${OUT}/fail-${results.length}.png`);
      return check(name, false, `${v} (screenshot fail-${results.length}.png)`);
    }
    await sleep(250);
  }
  check(name, true);
}
const must = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

// ── Fixtures ───────────────────────────────────────────────────────────────
const run = randomUUID().replace(/-/g, '').slice(0, 5);
const users = {};

async function sweep() {
  const ids = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) if (u.app_metadata?.fixture === FIXTURE_TAG) ids.push(u.id);
    if (data.users.length < 200) break;
  }
  if (!ids.length) return 0;
  const list = ids.map((i) => `'${i}'`).join(',');
  psql(`BEGIN; SET LOCAL session_replication_role = replica;
        DELETE FROM public.moderation_actions WHERE target_id::text IN (${list}) OR admin_id::text IN (${list});
        DELETE FROM public.account_suspensions WHERE user_id::text IN (${list});
        DELETE FROM public.account_lifecycle WHERE user_id::text IN (${list});
        COMMIT;`);
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  return ids.length;
}

async function createUser(key, displayName, extraMetadata = {}) {
  const username = `ob${run}${key.toLowerCase()}`;
  const email = `${username}@example.test`;
  const password = `ob-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username, display_name: displayName, ...extraMetadata },
    app_metadata: { fixture: FIXTURE_TAG },
  });
  if (error) throw error;
  return { key, id: data.user.id, username, email, password, name: displayName };
}
const serverMeta = async (u) => (await admin.auth.admin.getUserById(u.id)).data.user?.user_metadata ?? {};
const record = async (u) => (await serverMeta(u))[KEY] ?? null;

async function installAlertShim(page) {
  await page.waitFor('typeof __r === "function"', 30000);
  const ok = await page.eval(`(() => {
    const mods = __r.getModules();
    const entries = mods instanceof Map ? [...mods.entries()] : Object.entries(mods);
    const hit = entries.find(([, m]) => /react-native-web\\/dist\\/(cjs\\/)?exports\\/Alert\\/index\\.js$/.test(m.verboseName ?? ''));
    if (!hit) return false;
    const Alert = __r(Number(hit[0])).default ?? __r(Number(hit[0]));
    window.__alertChoices = window.__alertChoices ?? [];
    Alert.alert = (title, message, buttons) => {
      const choice = window.__alertChoices.shift();
      const button = (buttons ?? []).find((b) => b.text === choice);
      if (button?.onPress) setTimeout(() => button.onPress(), 0);
    };
    return true;
  })()`);
  if (!ok) throw new Error('Alert shim: react-native-web Alert module not found');
}
const queueAlert = (page, choice) => page.eval(`(window.__alertChoices = window.__alertChoices ?? []).push(${JSON.stringify(choice)})`);
/** The app's own Supabase client, from the bundle's module registry. */
const appSupabase = `(() => {
  const mods = __r.getModules();
  const entries = mods instanceof Map ? [...mods.entries()] : Object.entries(mods);
  const hit = entries.find(([, m]) => /(^|\\/)lib\\/supabase\\.ts$/.test(m.verboseName ?? ''));
  return hit ? __r(Number(hit[0])).supabase : null;
})()`;

async function login(page, u) {
  await page.goto(`${APP}/login`);
  await page.waitForEl('testid', 'login-email-input', 60000);
  await page.type('testid', 'login-email-input', u.email);
  await page.type('testid', 'login-password-input', u.password);
  await page.tap('text', 'Log In');
  await page.waitFor('!location.pathname.includes("login")', 20000, 'leave login');
}
const path = (page) => page.eval('location.pathname');
const has = (page, testid) => page.exists('testid', testid);
const onWelcome = async (page) => (await has(page, 'onboarding-get-started')) && (await has(page, 'onboarding-exit'));
const exitLabel = (page) => page.eval(`document.querySelector('[data-testid="onboarding-exit"]')?.getAttribute('aria-label') ?? null`);
const inApp = async (page) => {
  const p = await path(page);
  return !p.includes('onboarding') && !p.includes('app-guide') && !p.includes('login') && !(await has(page, 'onboarding-get-started'));
};
// The default landing (lib/default-landing.ts): the collector's own Profile tab
// ('/profile', showing the account's own @handle) — not the Feed ('/').
const onOwnProfile = async (page, u) => {
  const p = await path(page);
  if (p !== '/profile') return `on ${p}`;
  const handle = `@${u.username}`.toLowerCase();
  return (await inApp(page)) && (await page.eval(`document.body.textContent.toLowerCase().includes(${JSON.stringify(handle)})`)) || `no ${handle} on the page`;
};
async function tapLabel(page, label) {
  await page.waitFor(`[...document.querySelectorAll('[aria-label]')].some(e => e.getAttribute('aria-label') === ${JSON.stringify(label)})`, 20000, label);
  const unobstructed = `(() => { const el = [...document.querySelectorAll('[aria-label]')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(label)}).pop();
    if (!el) return false; const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit); })()`;
  for (let i = 0; i < 10 && !(await page.eval(unobstructed)); i++) {
    await page.eval(`[...document.querySelectorAll('[aria-label]')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(label)}).pop()?.scrollIntoView({ block: 'center' })`);
    await sleep(400);
  }
  await page.tap('label', label);
}
/** Welcome → Upload → Collections → Showcase, checking the progress dots on the way. */
async function walkThrough(page, label) {
  await page.tap('testid', 'onboarding-get-started');
  await eventually(`${label}: Upload anything (step 1 of 3)`, page, () => page.exists('label', 'Step 1 of 3'));
  await page.tap('testid', 'onboarding-next');
  await eventually(`${label}: Collections (step 2 of 3)`, page, () => page.exists('label', 'Step 2 of 3'));
  await page.tap('testid', 'onboarding-back');
  await eventually(`${label}: Back returns to step 1`, page, () => page.exists('label', 'Step 1 of 3'));
  await page.tap('testid', 'onboarding-next');
  await eventually(`${label}: Next again to step 2`, page, () => page.exists('label', 'Step 2 of 3'));
  await page.tap('testid', 'onboarding-next');
  await eventually(`${label}: Build your showcase (step 3 of 3)`, page, () => page.exists('label', 'Step 3 of 3'));
}
async function openDashboard(page) {
  await page.goto(`${APP}/dashboard`);
  await installAlertShim(page);
  await page.waitFor(`document.body.textContent.includes('How-To & Knowledge Base')`, 30000, 'dashboard');
}

async function scenario(p) {
  const { N, S, E, C, P, U, M } = users;

  step('1. New account, first sign-in → onboarding');
  await login(p.N1, N);
  await eventually('opens the onboarding Welcome screen', p.N1, async () => (await path(p.N1)) === '/onboarding' && (await onWelcome(p.N1)));
  check('Welcome offers Skip, not Log In', (await exitLabel(p.N1)) === 'Skip' && !(await p.N1.exists('label', 'Log In')), await exitLabel(p.N1));
  check('no tab bar during onboarding', !(await p.N1.exists('label', 'Dashboard')));
  check('nothing recorded yet', (await record(N)) === null);
  await walkThrough(p.N1, 'N');
  await p.N1.tap('testid', 'onboarding-finish');
  await eventually('finishing opens the app', p.N1, () => inApp(p.N1), 20000);
  await eventually('finishing lands on the collector’s own Profile', p.N1, () => onOwnProfile(p.N1, N));
  await throughout('…and stays there (never moved on to the Feed)', p.N1, () => onOwnProfile(p.N1, N));
  await eventually('completion recorded on the account', p.N1, async () => {
    const r = await record(N);
    return r?.version === 1 && r.outcome === 'finished' && !Number.isNaN(Date.parse(r.completedAt)) || JSON.stringify(r);
  });
  const meta = await serverMeta(N);
  check('existing account metadata untouched', meta.username === N.username && meta.display_name === N.name, meta);
  const firstRecord = await record(N);

  step('2. Restart, navigation and session refresh never re-open it');
  await p.N1.goto(`${APP}/`);
  await throughout('after an app restart: straight into the app', p.N1, () => inApp(p.N1));
  await eventually('after an app restart: the launch lands on Profile', p.N1, () => onOwnProfile(p.N1, N));
  await p.N1.goto(`${APP}/onboarding`);
  await eventually('a link to /onboarding sends a completed account into the app', p.N1, () => inApp(p.N1));
  await eventually('…on its own Profile', p.N1, () => onOwnProfile(p.N1, N));
  await p.N1.goto(`${APP}/notifications`);
  await throughout('a deep link into another screen is left alone', p.N1, async () => (await path(p.N1)) === '/notifications' || await path(p.N1));
  await p.N1.goto(`${APP}/profile`);
  await p.N1.waitFor(`typeof __r === "function"`, 30000);
  const refreshed = await p.N1.eval(`(async () => { const s = ${appSupabase}; if (!s) return 'no client'; const r = await s.auth.refreshSession(); return r.error ? r.error.message : 'ok'; })()`);
  check('session refreshed in the app', refreshed === 'ok', refreshed);
  await throughout('after a session refresh: still in the app', p.N1, () => inApp(p.N1));

  step('3. Sign out and back in (same device)');
  await openDashboard(p.N1);
  await queueAlert(p.N1, 'Sign out');
  await tapLabel(p.N1, 'Sign out');
  await eventually('signed out', p.N1, async () => (await path(p.N1)).includes('login'), 20000);
  check('sign-out leaves the record in place', JSON.stringify(await record(N)) === JSON.stringify(firstRecord));
  await login(p.N1, N);
  await throughout('signing in again: straight into the app', p.N1, () => inApp(p.N1));

  step('4. Another device');
  await login(p.N2, N);
  await throughout('a second device goes straight into the app', p.N2, () => inApp(p.N2));

  step('5. Dashboard → App Guide (replay)');
  await openDashboard(p.N1);
  await eventually('App Guide is on the Dashboard (How-To & Knowledge Base)', p.N1, () =>
    p.N1.eval(`!!document.querySelector('[data-testid="dashboard-app-guide"][aria-label="App Guide, explore CacheCase’s features and how to use them"]')`));
  await p.N1.eval(`document.querySelector('[data-testid="dashboard-app-guide"]').scrollIntoView({ block: 'center' })`);
  await sleep(600);
  await p.N1.screenshot(`${OUT}/dashboard-app-guide.png`);
  await tapLabel(p.N1, 'App Guide, explore CacheCase’s features and how to use them');
  await eventually('App Guide opens the Welcome screen', p.N1, async () => (await path(p.N1)) === '/app-guide' && (await onWelcome(p.N1)));
  check('replay offers Close, not Log In or Skip', (await exitLabel(p.N1)) === 'Close', await exitLabel(p.N1));
  await walkThrough(p.N1, 'replay');
  await p.N1.tap('testid', 'onboarding-finish');
  await eventually('finishing the replay returns to the Dashboard', p.N1, async () => (await path(p.N1)) === '/dashboard');
  await tapLabel(p.N1, 'App Guide, explore CacheCase’s features and how to use them');
  await eventually('the guide can be replayed again', p.N1, () => onWelcome(p.N1));
  await p.N1.tap('testid', 'onboarding-exit');
  await eventually('Close returns to the Dashboard', p.N1, async () => (await path(p.N1)) === '/dashboard');
  await eventually('App Guide row copy', p.N1, () => p.N1.eval(`document.body.textContent.includes('Explore CacheCase’s features and how to use them.')`));
  check('replays leave the completion record unchanged', JSON.stringify(await record(N)) === JSON.stringify(firstRecord), await record(N));

  step('6. Skip');
  await login(p.S, S);
  await eventually('new account S sees onboarding', p.S, () => onWelcome(p.S));
  await p.S.tap('testid', 'onboarding-exit');
  await eventually('Skip opens the app', p.S, () => inApp(p.S));
  await eventually('Skip lands on the collector’s own Profile', p.S, () => onOwnProfile(p.S, S));
  await throughout('…and stays there (never moved on to the Feed)', p.S, () => onOwnProfile(p.S, S));
  await eventually('skip recorded as completed', p.S, async () => (await record(S))?.outcome === 'skipped' || JSON.stringify(await record(S)));
  await p.S.goto(`${APP}/`);
  await throughout('after skipping, a restart goes straight into the app', p.S, () => inApp(p.S));
  await eventually('…and lands on Profile', p.S, () => onOwnProfile(p.S, S));

  step('7. Existing account without a record → onboarding once');
  check('E was created before onboarding existed', Date.parse((await admin.auth.admin.getUserById(E.id)).data.user?.created_at) < Date.parse('2026-12-18T00:00:00Z'));
  check('E has no record', (await record(E)) === null);
  await login(p.E, E);
  await eventually('an existing account without a record sees onboarding', p.E, async () => (await path(p.E)) === '/onboarding' && (await onWelcome(p.E)));
  check('…as the automatic introduction (Skip, not Close)', (await exitLabel(p.E)) === 'Skip', await exitLabel(p.E));
  await login(p.E2, E);
  await eventually('a second device signed in before completion offers it too', p.E2, () => onWelcome(p.E2));
  await walkThrough(p.E, 'E');
  await p.E.tap('testid', 'onboarding-finish');
  await eventually('finishing lands the existing account on its own Profile', p.E, () => onOwnProfile(p.E, E), 20000);
  await eventually('completion recorded on the existing account', p.E, async () => (await record(E))?.outcome === 'finished' || JSON.stringify(await record(E)));
  const eRecord = await record(E);
  const eMeta = await serverMeta(E);
  check('its other metadata untouched', eMeta.username === E.username && eMeta.display_name === E.name, eMeta);
  // The second device's stored session still has the metadata from before the
  // record existed: a cold launch must ask the server, not trust that copy.
  check('the second device’s stored session predates the record', await p.E2.eval(`(() => {
    const k = Object.keys(localStorage).find((x) => /auth-token$/.test(x)); if (!k) return 'no session';
    const meta = JSON.parse(localStorage.getItem(k))?.user?.user_metadata ?? {}; return !(${JSON.stringify(KEY)} in meta);
  })()`));
  await p.E2.goto(`${APP}/`);
  await throughout('cold launch on that second device: no replay', p.E2, () => inApp(p.E2));
  await eventually('…on its own Profile', p.E2, () => onOwnProfile(p.E2, E));
  await p.E.goto(`${APP}/`);
  await throughout('app restart: no replay', p.E, () => inApp(p.E));
  await openDashboard(p.E);
  await queueAlert(p.E, 'Sign out');
  await tapLabel(p.E, 'Sign out');
  await eventually('existing account signed out', p.E, async () => (await path(p.E)).includes('login'), 20000);
  await login(p.E, E);
  await throughout('signing in again: no replay', p.E, () => inApp(p.E));
  await eventually('…on its own Profile', p.E, () => onOwnProfile(p.E, E));
  await openDashboard(p.E);
  await tapLabel(p.E, 'App Guide, explore CacheCase’s features and how to use them');
  await eventually('the existing account can still replay it from the App Guide', p.E, async () => (await path(p.E)) === '/app-guide' && (await onWelcome(p.E)));
  check('…with Close, not Skip', (await exitLabel(p.E)) === 'Close', await exitLabel(p.E));
  await p.E.tap('testid', 'onboarding-exit');
  await eventually('Close returns the existing account to the Dashboard', p.E, async () => (await path(p.E)) === '/dashboard');
  check('restarts, sign-in and the replay leave its record unchanged', JSON.stringify(await record(E)) === JSON.stringify(eRecord), await record(E));

  step('7b. Existing account that already skipped it');
  const cBefore = await record(C);
  check('C starts with its earlier skipped record', cBefore?.outcome === 'skipped' && cBefore.completedAt === C.earlier.completedAt, cBefore);
  await login(p.C, C);
  await throughout('an existing record is honoured: straight into the app', p.C, () => inApp(p.C));
  await eventually('…on its own Profile', p.C, () => onOwnProfile(p.C, C));
  check('the earlier record is left exactly as it was', JSON.stringify(await record(C)) === JSON.stringify(cBefore), await record(C));

  step('8. Account restrictions come first');
  await login(p.P, P);
  await eventually('pending deletion: the Pending Deletion screen', p.P, async () => (await path(p.P)).startsWith('/account/pending'), 20000);
  await throughout('pending deletion: onboarding never shows', p.P, async () => !(await has(p.P, 'onboarding-get-started')) && (await path(p.P)).startsWith('/account/pending'));
  await p.P.goto(`${APP}/onboarding`);
  await eventually('pending deletion: a link to /onboarding is bounced', p.P, async () => (await path(p.P)).startsWith('/account/pending'));
  check('pending deletion: nothing recorded', (await record(P)) === null);

  await login(p.U, U);
  await eventually('suspended: the Account Suspended screen', p.U, async () => (await path(p.U)).startsWith('/account/suspended'), 20000);
  await throughout('suspended: onboarding never shows', p.U, async () => !(await has(p.U, 'onboarding-get-started')));
  await p.U.goto(`${APP}/app-guide`);
  await eventually('suspended: the App Guide link is bounced too', p.U, async () => (await path(p.U)).startsWith('/account/suspended'));
  must(await users.M.db.rpc('admin_lift_suspension', { p_user_id: U.id, p_reason_code: 'resolved_in_error' }), 'lift');
  await p.U.goto(`${APP}/`);
  await eventually('once lifted: onboarding on the next launch', p.U, () => onWelcome(p.U), 20000);
  check('suspension never recorded completion', (await record(U)) === null);
  void M;
}

// ── Main ───────────────────────────────────────────────────────────────────
console.log(`App ${APP} → Supabase ${st.API_URL}  (run ${run}); screenshots: ${OUT}`);
const swept = await sweep();
if (swept) console.log(`Swept ${swept} leftover fixture account(s).`);
for (const [key, name] of [['N', 'Onb New'], ['S', 'Onb Skip'], ['E', 'Onb Existing'], ['P', 'Onb Pending'], ['U', 'Onb Suspended'], ['M', 'Onb Mod']]) {
  users[key] = await createUser(key, name);
}
// C: an existing collector who skipped the introduction in an earlier build.
const earlier = { version: 1, completedAt: '2026-12-19T08:00:00.000Z', outcome: 'skipped' };
users.C = { ...(await createUser('C', 'Onb Completed', { [KEY]: earlier })), earlier };
psql(`UPDATE auth.users SET created_at = '2026-11-01T10:00:00Z' WHERE id IN ('${users.E.id}', '${users.C.id}')`);
must(await admin.from('account_lifecycle').insert({
  user_id: users.P.id, state: 'pending_deletion', mode: 'scheduled', scheduled_for: new Date(Date.now() + 14 * 864e5).toISOString(),
}), 'schedule P');
must(await admin.from('admin_users').insert({ user_id: users.M.id }), 'admin M');
users.M.db = createClient(st.API_URL, st.ANON_KEY, opts);
must(await users.M.db.auth.signInWithPassword({ email: users.M.email, password: users.M.password }), 'M sign-in');
must(await users.M.db.rpc('admin_suspend_account', { p_user_id: users.U.id, p_reason_code: 'harassment', p_note: 'onboarding ui test' }), 'suspend U');

const browser = await launchChrome({ port: 9361, profileDir: `${OUT}/chrome-profile-${run}` });
const pages = {};
let fatal = null;
try {
  for (const key of ['N1', 'N2', 'S', 'E', 'E2', 'C', 'P', 'U']) pages[key] = await browser.newPage(key, { width: 402, height: 874 });
  await scenario(pages);
} catch (e) {
  fatal = e;
  console.error(`\nAborted in "${current}": ${e.message}`);
  for (const [key, pg] of Object.entries(pages)) await pg.screenshot(`${OUT}/abort-${key}.png`).catch(() => {});
} finally {
  await browser.close();
  const removed = await sweep();
  console.log(`\nCleanup: ${removed} accounts removed.`);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} UI checks passed${fatal ? ' (aborted early)' : ''}.`);
for (const f of failed) console.log(`  FAIL [${f.step}] ${f.name}`);
process.exitCode = failed.length || fatal ? 1 : 0;

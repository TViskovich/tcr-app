// Onboarding after first sign-in, on the iOS Simulator (native build) against
// the LOCAL Supabase stack: a new temporary account signs in through the real
// Log In screen → the introduction opens (with Skip, not Log In) → finishing
// records completion on the account and lands on the collector's own Profile
// (DEFAULT_LANDING) → an app restart goes straight into the app → Dashboard → App Guide replays it (with Close) and returns to the
// Dashboard without changing the record. Then runs onboarding-scroll-reset.mjs
// against the App Guide while signed in, signs out and deletes the account.
//
// The real handlers run inside the app (found by testID through Metro's
// Hermes inspector, as in onboarding-scroll-reset.mjs); no touch driver.
//
// Prerequisites: supabase start; a booted simulator with the development
// client, connected to a Metro (port 8090) whose bundle points at this local
// stack, and signed out (on Log In).
// Run:  node scripts/integration/ios/onboarding-first-run.mjs
// Env:  METRO_URL (default http://127.0.0.1:8090), SIM (default booted),
//       DEVICE (default "iPhone 17 Pro").
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';

const METRO = process.env.METRO_URL ?? 'http://127.0.0.1:8090';
const SIM = process.env.SIM ?? 'booted';
const DEVICE = process.env.DEVICE ?? 'iPhone 17 Pro';
const FIXTURE_TAG = 'onboarding-ios';
const KEY = 'cachecase_intro';

const raw = execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const st = JSON.parse(raw.slice(raw.indexOf('{')));
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(st.API_URL)) throw new Error(`Refusing: ${st.API_URL} is not local.`);
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(METRO)) throw new Error(`Refusing: ${METRO} is not local.`);
const admin = createClient(st.API_URL, st.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? '✔' : '✘'} ${name}${!ok && detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  if (!ok) failed++;
};

// --- Hermes inspector (reconnects after an app restart) ---------------------
let ws = null;
let nextId = 0;
const pending = new Map();
async function connect() {
  ws?.close();
  for (let i = 0; i < 40; i++) {
    const targets = await (await fetch(`${METRO}/json/list`)).json();
    const target = targets.find((t) => t.title === `app.cachecase.dev (${DEVICE})`);
    if (target) {
      const debugPath = new URL(target.webSocketDebuggerUrl);
      ws = new WebSocket(`${METRO.replace(/^http/, 'ws')}${debugPath.pathname}${debugPath.search}`, { origin: METRO });
      await new Promise((resolve, reject) => {
        ws.once('open', resolve);
        ws.once('error', reject);
      });
      ws.on('message', (data) => {
        const msg = JSON.parse(String(data));
        if (msg.id && pending.has(msg.id)) {
          pending.get(msg.id)(msg);
          pending.delete(msg.id);
        }
      });
      await install();
      return;
    }
    await sleep(500);
  }
  throw new Error(`No "app.cachecase.dev (${DEVICE})" debug target on ${METRO}.`);
}
function evaluate(expression, awaitPromise = false) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => reject(new Error(`inspector timeout: ${expression.slice(0, 60)}`)), 15000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      const r = msg.result;
      if (r?.exceptionDetails) reject(new Error(JSON.stringify(r.exceptionDetails).slice(0, 300)));
      else resolve(r?.result?.value);
    });
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise } }));
  });
}
const install = () => evaluate(`(function () {
  function fibers(visit) {
    var hook = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    hook.renderers.forEach(function (_, rid) {
      hook.getFiberRoots(rid).forEach(function (root) {
        var stack = [root.current];
        while (stack.length) {
          var f = stack.pop();
          if (visit(f) === true) return;
          if (f.sibling) stack.push(f.sibling);
          if (f.child) stack.push(f.child);
        }
      });
    });
  }
  function byTestID(testID, prop) {
    var found = null;
    fibers(function (f) {
      if (found || !f.memoizedProps || f.memoizedProps.testID !== testID) return false;
      for (var g = f; g; g = g.child) if (g.memoizedProps && typeof g.memoizedProps[prop] === 'function') { found = g; return true; }
      return false;
    });
    return found;
  }
  function hasText(f, text, depth) {
    if (!f || depth > 6) return false;
    if (f.memoizedProps && f.memoizedProps.children === text) return true;
    for (var c = f.child; c; c = c.sibling) if (hasText(c, text, depth + 1)) return true;
    return false;
  }
  globalThis.__obIds = function () {
    var ids = {};
    fibers(function (f) { if (f.memoizedProps && typeof f.memoizedProps.testID === 'string') ids[f.memoizedProps.testID] = 1; });
    return Object.keys(ids);
  };
  globalThis.__obPress = function (testID) {
    var f = byTestID(testID, 'onPress');
    if (!f) return 'missing ' + testID;
    f.memoizedProps.onPress({ nativeEvent: {} });
    return 'ok';
  };
  globalThis.__obType = function (testID, text) {
    var f = byTestID(testID, 'onChangeText');
    if (!f) return 'missing ' + testID;
    f.memoizedProps.onChangeText(text);
    return 'ok';
  };
  globalThis.__obPressText = function (text) {
    var hit = null;
    fibers(function (f) {
      if (hit || !f.memoizedProps || typeof f.memoizedProps.onPress !== 'function' || f.memoizedProps.accessibilityLabel) return false;
      if (hasText(f.child, text, 0)) { hit = f; return true; }
      return false;
    });
    if (!hit) return 'missing ' + text;
    hit.memoizedProps.onPress({ nativeEvent: {} });
    return 'ok';
  };
  globalThis.__obHasText = function (text) {
    var hit = false;
    fibers(function (f) {
      var c = f.memoizedProps && f.memoizedProps.children;
      if (c === text || (Array.isArray(c) && c.every(function (x) { return typeof x === 'string'; }) && c.join('') === text)) { hit = true; return true; }
      return false;
    });
    return hit;
  };
  // Expo Router's own idea of the current route (as location.pathname on web).
  globalThis.__obPath = function () {
    var mods = __r.getModules();
    var entries = mods instanceof Map ? Array.from(mods.entries()) : Object.entries(mods);
    for (var i = 0; i < entries.length; i++) {
      if (/expo-router\\/build\\/global-state\\/store\\.js$/.test(entries[i][1].verboseName || '')) return __r(Number(entries[i][0])).store.getRouteInfo().pathname;
    }
    return null;
  };
  globalThis.__obExitLabel = function () {
    var label = null;
    fibers(function (f) { if (f.memoizedProps && f.memoizedProps.testID === 'onboarding-exit' && f.memoizedProps.accessibilityLabel) { label = f.memoizedProps.accessibilityLabel; return true; } });
    return label;
  };
  globalThis.__obStep = function () {
    var now = null;
    fibers(function (f) { var p = f.memoizedProps; if (p && p.accessibilityRole === 'progressbar' && p.accessibilityValue) { now = p.accessibilityValue.now; return true; } });
    return now;
  };
  globalThis.__obSignOut = function () {
    var mods = __r.getModules();
    var entries = mods instanceof Map ? Array.from(mods.entries()) : Object.entries(mods);
    for (var i = 0; i < entries.length; i++) {
      if (/(^|\\/)lib\\/supabase\\.ts$/.test(entries[i][1].verboseName || '')) return __r(Number(entries[i][0])).supabase.auth.signOut().then(function () { return 'ok'; });
    }
    return Promise.resolve('no client');
  };
  return 'ok';
})()`);
const ids = () => evaluate('__obIds()');
async function waitFor(name, fn, timeout = 20000) {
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
  check(name, false, last ?? 'timed out');
}
async function throughout(name, fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn().catch((e) => e.message);
    if (v !== true) return check(name, false, v);
    await sleep(300);
  }
  check(name, true);
}
const onWelcome = async () => (await ids()).includes('onboarding-get-started');
const inApp = async () => {
  const i = await ids();
  return !i.includes('onboarding-get-started') && !i.includes('onboarding-exit') && !i.includes('login-email-input') && !i.includes('onboarding-step-1');
};
// The default landing (lib/default-landing.ts): the collector's own Profile
// tab ('/profile', showing the account's own @handle) — not the Feed ('/').
const onOwnProfile = async () => {
  const p = await evaluate('__obPath()');
  if (p !== '/profile') return `on ${p}`;
  return (await inApp()) && (await evaluate(`__obHasText(${JSON.stringify(`@${username}`)})`)) === true || `no @${username} on screen`;
};
const record = async (id) => (await admin.auth.admin.getUserById(id)).data.user?.user_metadata?.[KEY] ?? null;
const open = (url) => execFileSync('xcrun', ['simctl', 'openurl', SIM, url]);
// SHOTS=<dir>: save simulator screenshots at the key screens.
const shot = async (name) => {
  if (!process.env.SHOTS) return;
  await sleep(1200);
  execFileSync('xcrun', ['simctl', 'io', SIM, 'screenshot', `${process.env.SHOTS}/${name}.png`], { stdio: 'ignore' });
};
async function walk(label) {
  await evaluate("__obPress('onboarding-get-started')");
  await waitFor(`${label}: step 1 of 3`, async () => (await evaluate('__obStep()')) === 1);
  await evaluate("__obPress('onboarding-next')");
  await waitFor(`${label}: step 2 of 3`, async () => (await evaluate('__obStep()')) === 2);
  await evaluate("__obPress('onboarding-back')");
  await waitFor(`${label}: Back to step 1`, async () => (await evaluate('__obStep()')) === 1);
  await evaluate("__obPress('onboarding-next')");
  await sleep(500);
  await evaluate("__obPress('onboarding-next')");
  await waitFor(`${label}: step 3 of 3`, async () => (await evaluate('__obStep()')) === 3);
}

// --- Run ----------------------------------------------------------------------
const run = randomUUID().replace(/-/g, '').slice(0, 5);
const username = `obi${run}`;
const email = `${username}@example.test`;
const password = `obi-${randomUUID()}`;
const { data: created, error } = await admin.auth.admin.createUser({
  email, password, email_confirm: true,
  user_metadata: { username, display_name: 'Onb iOS' },
  app_metadata: { fixture: FIXTURE_TAG },
});
if (error) throw error;
const userId = created.user.id;

try {
  await connect();
  if (!(await ids()).includes('login-email-input')) throw new Error('The simulator app must start signed out, on Log In.');

  console.log('First sign-in');
  await evaluate(`__obType('login-email-input', ${JSON.stringify(email)})`);
  await evaluate(`__obType('login-password-input', ${JSON.stringify(password)})`);
  await sleep(300);
  check('Log In pressed', (await evaluate("__obPressText('Log In')")) === 'ok');
  await waitFor('the introduction opens after sign-in', onWelcome, 30000);
  await shot('1-first-run-welcome');
  check('Welcome offers Skip, not Log In', (await evaluate('__obExitLabel()')) === 'Skip', await evaluate('__obExitLabel()'));
  check('nothing recorded yet', (await record(userId)) === null);
  await walk('first run');
  await evaluate("__obPress('onboarding-finish')");
  await waitFor('finishing opens the app', inApp);
  await waitFor('finishing lands on the collector’s own Profile', onOwnProfile);
  await throughout('…and stays there', onOwnProfile);
  await shot('1b-first-run-profile');
  await waitFor('completion recorded on the account', async () => (await record(userId))?.outcome === 'finished' || JSON.stringify(await record(userId)));
  const first = JSON.stringify(await record(userId));

  console.log('Restart');
  execFileSync('xcrun', ['simctl', 'terminate', SIM, 'app.cachecase.dev']);
  await sleep(1000);
  open(`cachecase-dev://expo-development-client/?url=${encodeURIComponent(METRO)}`);
  await sleep(4000);
  await connect();
  await sleep(3000);
  await throughout('after a restart: straight into the app (not Log In, not the introduction)', inApp);

  console.log('Dashboard → App Guide');
  open('cachecase-dev://dashboard');
  await waitFor('still signed in after the restart: the Dashboard shows App Guide', async () => (await ids()).includes('dashboard-app-guide'));
  await evaluate("__obPress('dashboard-app-guide')");
  await waitFor('App Guide opens Welcome', onWelcome);
  await shot('2-app-guide-welcome');
  check('replay offers Close', (await evaluate('__obExitLabel()')) === 'Close', await evaluate('__obExitLabel()'));
  await walk('replay');
  await evaluate("__obPress('onboarding-finish')");
  await waitFor('finishing the replay returns to the Dashboard', async () => (await ids()).includes('dashboard-app-guide') && !(await ids()).includes('onboarding-step-3'));
  await evaluate("__obPress('dashboard-app-guide')");
  await waitFor('App Guide opens again', onWelcome);
  await evaluate("__obPress('onboarding-exit')");
  await waitFor('Close returns to the Dashboard', async () => (await ids()).includes('dashboard-app-guide') && !(await onWelcome()));
  check('replays leave the record unchanged', JSON.stringify(await record(userId)) === first);

  console.log('\nScroll reset (App Guide, signed in)');
  ws.close();
  try {
    execFileSync('node', [fileURLToPath(new URL('./onboarding-scroll-reset.mjs', import.meta.url))], { stdio: 'inherit', env: process.env });
    check('onboarding-scroll-reset.mjs passed', true);
  } catch {
    check('onboarding-scroll-reset.mjs passed', false);
  }
  await connect();
  open('cachecase-dev://dashboard');
  await sleep(1500);
} finally {
  try {
    if (ws?.readyState === WebSocket.OPEN) {
      await evaluate('__obSignOut()', true);
      await sleep(2000);
      console.log(`signed out: ${(await ids()).includes('login-email-input') ? 'back on Log In' : 'NOT on Log In'}`);
    }
  } catch (e) {
    console.log(`sign-out: ${e.message}`);
  }
  ws?.close();
  await admin.auth.admin.deleteUser(userId);
  console.log('temporary account deleted');
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);

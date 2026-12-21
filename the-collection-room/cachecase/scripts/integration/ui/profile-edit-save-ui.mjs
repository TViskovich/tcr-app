// Edit Profile's bottom Save (it replaced Log Out) — UI test of the real
// Profile screen (web build) against the LOCAL Supabase stack, with one
// temporary collector created and removed by the service role.
//
// Checks: Log Out is gone from Edit Profile (and Profile), and Dashboard
// still has Sign Out; Save persists every edited text field (reopen and
// reload); a validation failure, a refused save (HTTP 400) and a dropped
// connection all show an error, keep Edit Profile open with the typed
// values and write nothing; retrying after a failure saves; a double tap
// sends one update; success shows "Profile saved".
//
// Prerequisites: same as group-messaging-ui.mjs (supabase start, local-only
// Metro on :8090, shell-proxy.mjs on :8091).
// Run:  node scripts/integration/ui/profile-edit-save-ui.mjs
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { createClient } from '@supabase/supabase-js';

import { launchChrome } from './cdp.mjs';
import { completedIntroMetadata } from './intro-fixture.mjs';

const FIXTURE_TAG = 'profile-edit-save-it';
const APP = process.env.UI_APP_URL ?? 'http://127.0.0.1:8091';
const OUT = process.env.UI_OUT ?? `${process.env.TMPDIR ?? '/tmp'}/cachecase-profile-edit-save-ui`;
mkdirSync(OUT, { recursive: true });

const raw = execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const st = JSON.parse(raw.slice(raw.indexOf('{')));
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(st.API_URL)) throw new Error(`Refusing: ${st.API_URL} is not local.`);
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(APP)) throw new Error(`Refusing: ${APP} is not local.`);
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(st.API_URL, st.SERVICE_ROLE_KEY, opts);
{
  const html = await (await fetch(APP)).text();
  const src = html.match(/src="([^"]+entry\.bundle[^"]*)"/)?.[1];
  const bundle = await (await fetch(new URL(src, APP))).text();
  if (!bundle.includes(`"EXPO_PUBLIC_SUPABASE_URL": { enumerable: true, value: "${st.API_URL}"`)) {
    throw new Error('Refusing: the web build is not pointed at the local Supabase URL.');
  }
}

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

// ── Fixture ────────────────────────────────────────────────────────────────
const run = randomUUID().replace(/-/g, '').slice(0, 5);

async function sweep() {
  const ids = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) if (u.app_metadata?.fixture === FIXTURE_TAG) ids.push(u.id);
    if (data.users.length < 200) break;
  }
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  return ids.length;
}

async function createUser() {
  const username = `pe${run}a`;
  const email = `${username}@example.test`;
  const password = `pe-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username, display_name: 'Edit Ana', ...completedIntroMetadata() },
    app_metadata: { fixture: FIXTURE_TAG },
  });
  if (error) throw error;
  const db = createClient(st.API_URL, st.ANON_KEY, opts);
  const { error: signInError } = await db.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user.id, username, email, password, db };
}

// ── Page helpers ───────────────────────────────────────────────────────────
// react-native-web's Alert.alert is a no-op; replace it (this page only)
// with a recorder that presses the next queued button (as dashboard-ui).
async function installAlertShim(page) {
  await page.waitFor('typeof __r === "function"', 30000);
  const ok = await page.eval(`(() => {
    const mods = __r.getModules();
    const entries = mods instanceof Map ? [...mods.entries()] : Object.entries(mods);
    const hit = entries.find(([, m]) => /react-native-web\\/dist\\/(cjs\\/)?exports\\/Alert\\/index\\.js$/.test(m.verboseName ?? ''));
    if (!hit) return false;
    const Alert = __r(Number(hit[0])).default ?? __r(Number(hit[0]));
    window.__alerts = window.__alerts ?? [];
    window.__alertChoices = window.__alertChoices ?? [];
    Alert.alert = (title, message, buttons) => {
      window.__alerts.push({ title, message: message ?? '', buttons: (buttons ?? []).map((b) => b.text) });
      const choice = window.__alertChoices.shift();
      const button = (buttons ?? []).find((b) => b.text === choice);
      if (button?.onPress) setTimeout(() => button.onPress(), 0);
    };
    return true;
  })()`);
  if (!ok) throw new Error('Alert shim: react-native-web Alert module not found');
}
const alerts = (page) => page.eval('window.__alerts ?? []');
const clearAlerts = (page) => page.eval('window.__alerts = []');

async function login(page, u) {
  await page.goto(`${APP}/login`);
  await page.waitForEl('testid', 'login-email-input', 60000);
  await page.type('testid', 'login-email-input', u.email);
  await page.type('testid', 'login-password-input', u.password);
  await page.tap('text', 'Log In');
  await page.waitFor('!location.pathname.includes("login")', 20000, 'leave login');
}
const bodyHas = (page, text) => page.eval(`document.body.textContent.includes(${JSON.stringify(text)})`);
const hasLabel = (page, label) =>
  page.eval(`[...document.querySelectorAll('[aria-label]')].some(e => e.getAttribute('aria-label') === ${JSON.stringify(label)} && e.getBoundingClientRect().width > 0)`);
const hasTestId = (page, id) => page.eval(`!!document.querySelector('[data-testid=${JSON.stringify(id)}]')`);
const visibleText = (page, text) =>
  page.eval(`[...document.querySelectorAll('div,span,button')].some(e => e.textContent.trim() === ${JSON.stringify(text)} && ![...e.children].some(c => c.textContent.trim() === ${JSON.stringify(text)}) && e.getBoundingClientRect().width > 0)`);
const inputValue = (page, label) =>
  page.eval(`[...document.querySelectorAll('input,textarea')].find(e => e.getAttribute('aria-label') === ${JSON.stringify(label)})?.value ?? null`);

// Scroll until the target is the topmost element at its centre (the
// floating tab bar covers the bottom of the screen), then return it.
const UNOBSTRUCTED = (sel) => `(() => { const el = ${sel}; if (!el) return false; const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && el.contains(hit); })()`;
const byLabel = (label) => `[...document.querySelectorAll('[aria-label]')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(label)}).pop()`;
const byTestId = (id) => `document.querySelector('[data-testid=${JSON.stringify(id)}]')`;
async function bringIntoView(page, sel, what) {
  await page.waitFor(`!!(${sel})`, 20000, what);
  for (let i = 0; i < 10 && !(await page.eval(UNOBSTRUCTED(sel))); i++) {
    await page.eval(`(${sel})?.scrollIntoView({ block: 'center' })`);
    await sleep(400);
  }
  return page.eval(`(() => { const r = (${sel}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
}
async function press(page, { x, y }, times = 1) {
  for (let i = 0; i < times; i++) {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, pointerType: 'mouse' });
    }
  }
  await sleep(250);
}
async function tapLabel(page, label) {
  await press(page, await bringIntoView(page, byLabel(label), label));
}
async function tapBottomSave(page, times = 1) {
  await press(page, await bringIntoView(page, byTestId('profile-edit-save-button'), 'bottom Save'), times);
}
// Replace a TextInput's whole value, as a typing collector would.
async function setField(page, label, text) {
  await tapLabel(page, label);
  await page.eval(`(() => { const el = ${byLabel(label)}; el.focus(); el.select(); })()`);
  await page.send('Input.insertText', { text });
  await sleep(200);
}
async function openOwnProfile(page) {
  await page.goto(`${APP}/profile`);
  await installAlertShim(page);
  await page.waitFor(`${byLabel('Profile details')} !== undefined`, 30000, 'own profile');
}
async function openEditProfile(page) {
  await tapLabel(page, 'Profile details');
  await tapLabel(page, 'Edit profile');
  await page.waitFor(`!!${byTestId('profile-edit-save-button')}`, 15000, 'Edit Profile form');
}
const profilePatches = (page) => (page.requestUrls ?? []).filter((u) => /^PATCH .*\/rest\/v1\/profiles\b/.test(u));
const PROFILE_PATCH = { match: /\/rest\/v1\/profiles\b/, bodyMatch: /"display_name"/ };
async function row(u) {
  const { data, error } = await u.db.from('profiles')
    .select('display_name, hero_display_name, bio, location, website').eq('id', u.id).single();
  if (error) throw error;
  return data;
}

// ── Scenario ───────────────────────────────────────────────────────────────
async function scenario(p, A) {
  step('1. Sign in; own Profile has no Log Out');
  await login(p, A);
  await openOwnProfile(p);
  check('no "Log out" control on Profile', !(await hasLabel(p, 'Log out')) && !(await visibleText(p, 'Log Out')));

  step('2. Edit Profile: Save where Log Out was');
  await openEditProfile(p);
  check('bottom Save button shown', await hasLabel(p, 'Save profile'));
  check('no "Log out" control in Edit Profile', !(await hasLabel(p, 'Log out')) && !(await bodyHas(p, 'Log Out')));
  const saveButtons = await p.eval(`[...document.querySelectorAll('div,span,button')].filter(e => e.textContent.trim() === 'Save'
    && ![...e.children].some(c => c.textContent.trim() === 'Save') && e.getBoundingClientRect().width > 0).length`);
  check('the canvas Save is still there too (two Save buttons)', saveButtons === 2, saveButtons);
  await bringIntoView(p, byTestId('profile-edit-save-button'), 'bottom Save');
  await p.screenshot(`${OUT}/01-edit-profile-bottom-save.png`);

  step('3. Validation failure: alert, nothing sent, values kept');
  await p.fakeRequests([]); // record requests from here on
  await setField(p, 'Display name', 'Edit Ana Draft');
  await setField(p, 'Website', 'not a valid url');
  await clearAlerts(p);
  await tapBottomSave(p);
  await eventually('"Invalid Website" alert', p, async () => (await alerts(p)).some((a) => a.title === 'Invalid Website'));
  check('no profile update sent', profilePatches(p).length === 0, profilePatches(p));
  check('still in Edit Profile', await hasTestId(p, 'profile-edit-save-button'));
  check('typed values kept', (await inputValue(p, 'Website')) === 'not a valid url' && (await inputValue(p, 'Display name')) === 'Edit Ana Draft');

  step('4. Save persists every edited field');
  const saved = { display_name: `Ana ${run}`, hero_display_name: `Hero ${run}`, bio: `Bio ${run}`, location: 'Reno, NV', website: 'https://example.test/ana' };
  await setField(p, 'Display name', saved.display_name);
  await setField(p, 'Hero display name', saved.hero_display_name);
  await setField(p, 'Bio', saved.bio);
  await setField(p, 'Location', saved.location);
  await setField(p, 'Website', 'example.test/ana');
  await p.fakeRequests([]);
  await clearAlerts(p);
  await tapBottomSave(p);
  await eventually('"Profile saved" shown', p, () => visibleText(p, 'Profile saved'), 15000);
  await p.screenshot(`${OUT}/02-profile-saved.png`);
  check('Edit Profile closed', !(await hasTestId(p, 'profile-edit-save-button')));
  check('one profile update sent', profilePatches(p).length === 1, profilePatches(p));
  check('no alert', (await alerts(p)).length === 0, await alerts(p));
  const r1 = await row(A);
  check('database holds every saved value (website normalized)', JSON.stringify(r1) === JSON.stringify(saved), r1);
  await eventually('"Profile saved" goes away', p, async () => !(await visibleText(p, 'Profile saved')), 6000);

  step('5. Reopen and reload: saved values load back');
  await openEditProfile(p);
  const fields = { 'Display name': saved.display_name, 'Hero display name': saved.hero_display_name, Bio: saved.bio, Location: saved.location, Website: saved.website };
  const readBack = async () => Object.fromEntries(await Promise.all(Object.keys(fields).map(async (k) => [k, await inputValue(p, k)])));
  check('reopened form shows the saved values', JSON.stringify(await readBack()) === JSON.stringify(fields), await readBack());
  await openOwnProfile(p);
  await openEditProfile(p);
  check('after a reload too', JSON.stringify(await readBack()) === JSON.stringify(fields), await readBack());

  step('6. Refused save (HTTP 400): error, values kept, nothing written');
  await setField(p, 'Bio', `Unsaved bio ${run}`);
  await setField(p, 'Location', 'Elko, NV');
  await p.fakeRequests([{ ...PROFILE_PATCH, status: 400, body: { code: 'P0001', message: 'test: refused', details: null, hint: null } }]);
  await clearAlerts(p);
  await tapBottomSave(p);
  await eventually('"Save failed" alert', p, async () => (await alerts(p)).some((a) => a.title === 'Save failed'));
  check('the update was attempted (and refused)', p.fakedUrls.length === 1, p.fakedUrls);
  check('still in Edit Profile', await hasTestId(p, 'profile-edit-save-button'));
  check('typed values kept', (await inputValue(p, 'Bio')) === `Unsaved bio ${run}` && (await inputValue(p, 'Location')) === 'Elko, NV');
  check('no "Profile saved"', !(await visibleText(p, 'Profile saved')));
  check('bottom Save usable again', await hasLabel(p, 'Save profile'));
  check('database unchanged', JSON.stringify(await row(A)) === JSON.stringify(saved));

  step('7. Dropped connection: error, values kept, nothing written');
  await p.fakeRequests([{ ...PROFILE_PATCH, fail: true }]);
  await clearAlerts(p);
  await tapBottomSave(p);
  await eventually('an error alert', p, async () => (await alerts(p)).some((a) => a.title === 'Save failed' || a.title === 'Save status unknown'));
  check('still in Edit Profile', await hasTestId(p, 'profile-edit-save-button'));
  check('typed values kept', (await inputValue(p, 'Bio')) === `Unsaved bio ${run}` && (await inputValue(p, 'Location')) === 'Elko, NV');
  check('database unchanged', JSON.stringify(await row(A)) === JSON.stringify(saved));
  await p.screenshot(`${OUT}/03-failed-save-values-kept.png`);

  step('8. Retry after the failure saves the kept values');
  await p.fakeRequests([]);
  await clearAlerts(p);
  await tapBottomSave(p);
  await eventually('"Profile saved" shown', p, () => visibleText(p, 'Profile saved'), 15000);
  const r2 = await row(A);
  check('database now holds the retried values', r2.bio === `Unsaved bio ${run}` && r2.location === 'Elko, NV', r2);

  step('9. Double tap sends one update');
  await openEditProfile(p);
  await setField(p, 'Location', 'Ely, NV');
  await p.fakeRequests([]);
  await clearAlerts(p);
  await tapBottomSave(p, 2);
  await eventually('"Profile saved" shown', p, () => visibleText(p, 'Profile saved'), 15000);
  await sleep(1000);
  check('exactly one profile update sent', profilePatches(p).length === 1, profilePatches(p));
  check('no alert', (await alerts(p)).length === 0, await alerts(p));
  check('database holds the new location', (await row(A)).location === 'Ely, NV');

  step('10. Dashboard keeps Sign Out');
  await p.goto(`${APP}/dashboard`);
  await p.waitFor(`document.body.textContent.includes('How-To & Knowledge Base')`, 30000, 'dashboard');
  await eventually('Dashboard shows Sign Out', p, () => hasLabel(p, 'Sign out'));
}

// ── Main ───────────────────────────────────────────────────────────────────
console.log(`App ${APP} → Supabase ${st.API_URL}  (run ${run}); screenshots: ${OUT}`);
const swept = await sweep();
if (swept) console.log(`Swept ${swept} leftover fixture account(s).`);
const A = await createUser();
const browser = await launchChrome({ profileDir: `${OUT}/chrome-profile-${run}` });
let page;
let fatal = null;
try {
  page = await browser.newPage('A');
  await scenario(page, A);
} catch (e) {
  fatal = e;
  console.error(`\nAborted in "${current}": ${e.message}`);
  await page?.screenshot(`${OUT}/abort.png`).catch(() => {});
} finally {
  const pageErrors = (page?.errors ?? []).map((e) => String(e).replace(/\s+/g, ' ').slice(0, 260));
  await browser.close();
  const removed = await sweep();
  const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).like('username', `pe${run}%`);
  console.log(`\nCleanup: ${removed} account(s) removed; leftover profiles: ${count}.`);
  const uniq = [...new Set(pageErrors)];
  if (uniq.length) console.log(`Console errors seen (${uniq.length} distinct):\n  ${uniq.slice(0, 20).join('\n  ')}`);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} UI checks passed${fatal ? ' (aborted early)' : ''}.`);
for (const f of failed) console.log(`  FAIL [${f.step}] ${f.name}`);
process.exitCode = failed.length || fatal ? 1 : 0;

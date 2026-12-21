// Add Item entry points and empty states — UI test of the real web build
// against the LOCAL Supabase stack. Temporary collectors, created and removed
// by the service role; every content row is written through the collector's
// own signed-in client.
//
// Covers: Profile → Items "+" and its empty state (owner only; a visitor sees
// neither); Add Item with no collection (Collection required, Choose
// Collection's empty state, Create Collection — one collection however fast
// Create is tapped); Add Item from Collection Detail (that collection
// preselected, still changeable); Profile's Add menu; Cancel creating
// nothing; the empty Grails pickers' Create New Item / Create Collection,
// returning to the same Grail slot, and nothing put in a slot until the
// collector selects and confirms.
//
// Saving an item with a photo is not covered here: the photo upload reads
// the file with expo-file-system, which has no web implementation. Check
// that save by hand on the iOS simulator (Profile → Items "+", add a photo,
// Create Collection, Save Item).
//
// Prerequisites: same as group-messaging-ui.mjs (supabase start, local-only
// Metro on :8090, shell-proxy.mjs on :8091).
// Run:  node scripts/integration/ui/add-item-flows-ui.mjs
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { createClient } from '@supabase/supabase-js';

import { launchChrome } from './cdp.mjs';
import { completedIntroMetadata } from './intro-fixture.mjs';

const FIXTURE_TAG = 'add-item-flows-it';
const APP = process.env.UI_APP_URL ?? 'http://127.0.0.1:8091';
const OUT = process.env.UI_OUT ?? `${process.env.TMPDIR ?? '/tmp'}/cachecase-add-item-flows-ui`;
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
  await admin.from('profile_grail_slots').delete().in('user_id', ids);
  await admin.from('collection_items').delete().in('user_id', ids);
  await admin.from('folders').delete().in('user_id', ids);
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  return ids.length;
}

async function createUser(key, displayName) {
  const username = `ai${run}${key.toLowerCase()}`;
  const email = `${username}@example.test`;
  const password = `ai-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username, display_name: displayName, ...completedIntroMetadata() },
    app_metadata: { fixture: FIXTURE_TAG },
  });
  if (error) throw error;
  const db = createClient(st.API_URL, st.ANON_KEY, opts);
  const { error: signInError } = await db.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { key, id: data.user.id, username, email, password, db };
}
const count = async (table, userId) => {
  const { count: n, error } = await admin.from(table).select('*', { count: 'exact', head: true }).eq('user_id', userId);
  if (error) throw error;
  return n;
};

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
const path = (page) => page.eval('location.pathname');
const search = (page) => page.eval('location.search');
const bodyHas = (page, text) => page.eval(`document.body.textContent.includes(${JSON.stringify(text)})`);
const visible = `(el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }`;
const hasLabel = (page, label) =>
  page.eval(`[...document.querySelectorAll('[aria-label]')].some(e => e.getAttribute('aria-label') === ${JSON.stringify(label)} && (${visible})(e))`);
const hasTestId = (page, id) => page.eval(`[...document.querySelectorAll('[data-testid=${JSON.stringify(id)}]')].some(${visible})`);

// Scroll until the target is the topmost element at its centre (the
// floating tab bar covers the bottom of the screen), then press it.
const byLabel = (label) => `[...document.querySelectorAll('[aria-label]')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(label)} && (${visible})(e)).pop()`;
const byTestId = (id) => `[...document.querySelectorAll('[data-testid=${JSON.stringify(id)}]')].filter(${visible}).pop()`;
const byText = (text) => `[...document.querySelectorAll('div,span,button')].filter(e => e.textContent.trim() === ${JSON.stringify(text)} && ![...e.children].some(c => c.textContent.trim() === ${JSON.stringify(text)}) && (${visible})(e)).pop()`;
async function centre(page, sel, what) {
  await page.waitFor(`!!(${sel})`, 20000, what);
  const unobstructed = `(() => { const el = ${sel}; if (!el) return false; const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && el.contains(hit); })()`;
  for (let i = 0; i < 10 && !(await page.eval(unobstructed)); i++) {
    await page.eval(`(${sel})?.scrollIntoView({ block: 'center' })`);
    await sleep(400);
  }
  return page.eval(`(() => { const r = (${sel}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
}
async function press(page, sel, what, times = 1) {
  const { x, y } = await centre(page, sel, what);
  for (let i = 0; i < times; i++) {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, pointerType: 'mouse' });
    }
  }
  await sleep(300);
}
const tapLabel = (page, label, times) => press(page, byLabel(label), label, times);
const tapTestId = (page, id, times) => press(page, byTestId(id), id, times);
const tapText = (page, text, times) => press(page, byText(text), text, times);
async function typeInto(page, placeholder, text) {
  const sel = `[...document.querySelectorAll('input,textarea')].filter(e => e.placeholder === ${JSON.stringify(placeholder)} && (${visible})(e)).pop()`;
  await press(page, sel, placeholder);
  await page.eval(`(${sel}).focus()`);
  await page.send('Input.insertText', { text });
  await sleep(200);
}
async function openOwnProfile(page) {
  await page.goto(`${APP}/profile`);
  await installAlertShim(page);
  await page.waitFor(`!!${byTestId('profile-v3-tab-items')}`, 30000, 'own profile');
}
// An empty Grail slot has no label of its own: find its Pressable through
// React's fiber (the GrailSlotPreview with onPressEmpty and no slot).
async function tapEmptyGrailSlot(page, slotIndex) {
  const at = await page.eval(`(() => {
    for (const el of document.querySelectorAll('div')) {
      const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
      if (!key) continue;
      for (let f = el[key], i = 0; f && i < 6; f = f.return, i++) {
        const p = f.memoizedProps;
        if (p && typeof p.onPressEmpty === 'function' && p.slotIndex === ${slotIndex} && !p.slot) {
          const r = el.getBoundingClientRect();
          if (r.width > 20) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
      }
    }
    return null;
  })()`);
  if (!at) throw new Error(`empty Grail slot ${slotIndex} not found`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await page.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1, pointerType: 'mouse' });
  }
  await sleep(400);
}

// ── Scenario ───────────────────────────────────────────────────────────────
async function scenario(p) {
  const { A, V, G, H } = users;

  step('1. Owner, zero items and collections: Items tab empty state and "+"');
  await login(p.A, A);
  await openOwnProfile(p.A);
  await tapTestId(p.A, 'profile-v3-tab-items');
  await eventually('Items empty state shown', p.A, () => hasTestId(p.A, 'profile-items-empty'));
  check('"No items yet" with an explanation', (await bodyHas(p.A, 'No items yet')) && (await bodyHas(p.A, 'Add your first item')));
  check('"+" (Add Item) shown', await hasLabel(p.A, 'Add Item'));
  await p.A.screenshot(`${OUT}/01-items-empty-owner.png`);

  step('2. "+" opens a working Add Item with no collection chosen');
  await tapLabel(p.A, 'Add Item');
  await eventually('Add Item opened', p.A, async () => (await path(p.A)) === '/item/new' && (await hasLabel(p.A, 'Collection, none chosen')));
  check('header is "Add Item"', await bodyHas(p.A, 'Add Item'));
  check('no "Folder assignment required" dead end', !(await bodyHas(p.A, 'Folder assignment required')));
  check('Save Item is offered', await hasTestId(p.A, 'add-item-save'));
  await p.A.screenshot(`${OUT}/02-add-item-no-collection.png`);

  step('3. Cancel creates nothing');
  await tapLabel(p.A, 'Back');
  await eventually('back on Profile', p.A, async () => (await path(p.A)) === '/profile');
  check('no item, no collection', (await count('collection_items', A.id)) === 0 && (await count('folders', A.id)) === 0);

  step('4. Save without a collection: told to choose one, nothing saved');
  await installAlertShim(p.A);
  await tapLabel(p.A, 'Add Item');
  await p.A.waitFor(`!!${byTestId('add-item-save')}`, 15000, 'Add Item');
  await installAlertShim(p.A);
  await clearAlerts(p.A);
  await tapTestId(p.A, 'add-item-save');
  await eventually('"Collection required" alert', p.A, async () => (await alerts(p.A)).some((a) => a.title === 'Collection required'));
  check('nothing saved', (await count('collection_items', A.id)) === 0);

  step('5. Choose Collection with none yet → Create Collection → chosen');
  await tapLabel(p.A, 'Collection, none chosen');
  await eventually('Choose Collection explains and offers Create', p.A, async () =>
    (await bodyHas(p.A, 'Choose Collection')) && (await bodyHas(p.A, 'No collections yet')) && (await hasTestId(p.A, 'choose-collection-create')));
  await p.A.screenshot(`${OUT}/03-choose-collection-empty.png`);
  await tapTestId(p.A, 'choose-collection-create');
  await p.A.waitFor(`[...document.querySelectorAll('input')].some(e => e.placeholder === 'Collection Title')`, 15000, 'Create Collection sheet');
  const binder = `Binder ${run}`;
  await typeInto(p.A, 'Collection Title', binder);
  await tapText(p.A, 'Create Collection', 3); // a fast triple tap on the sheet's own Create
  await eventually('the new collection is chosen', p.A, () => hasLabel(p.A, `Collection, ${binder}`));
  check('header reads "Add to …"', await bodyHas(p.A, `Add to ${binder}`));
  const folders = must(await A.db.from('folders').select('id, name, is_public').eq('user_id', A.id), 'folders');
  check('exactly one collection created', folders.length === 1 && folders[0].name === binder, folders);
  const binderId = folders[0]?.id;
  await p.A.screenshot(`${OUT}/04-collection-chosen.png`);

  step('6. Existing validation still applies (photo required); nothing saved');
  await clearAlerts(p.A);
  await tapTestId(p.A, 'add-item-save');
  await eventually('"Photo required" alert', p.A, async () => (await alerts(p.A)).some((a) => a.title === 'Photo required'));
  check('nothing saved', (await count('collection_items', A.id)) === 0);
  await tapLabel(p.A, 'Back');
  await eventually('back on Profile', p.A, async () => (await path(p.A)) === '/profile');
  check('still no item (the collection stays: it was created on purpose)', (await count('collection_items', A.id)) === 0 && (await count('folders', A.id)) === 1);

  step('7. Owner with items and collections: "+" after the items');
  must(await A.db.from('collection_items').insert({
    folder_id: binderId, user_id: A.id, title: `Card ${run}`, item_type: 'sports_card', is_public: true, collection_status: 'active',
  }), 'item');
  // The item was written behind the app's back (a real save marks the
  // own-profile cache stale itself), so drop the web cache before reloading.
  await p.A.eval(`Object.keys(localStorage).filter(k => k.startsWith('profile-v2-cache')).forEach(k => localStorage.removeItem(k))`);
  await openOwnProfile(p.A);
  await tapTestId(p.A, 'profile-v3-tab-items');
  // The empty state has a "+" of its own: this is the list's "+", after the items.
  await eventually('"+" shown after the items, no empty state', p.A, async () =>
    (await hasTestId(p.A, 'profile-items-add')) && !(await hasTestId(p.A, 'profile-items-empty')));
  await p.A.screenshot(`${OUT}/05-items-with-plus.png`);

  step('8. Visitor: no "+" and no owner empty state on Items');
  await login(p.V, V);
  await p.V.goto(`${APP}/user/${A.username}`);
  await p.V.waitFor(`!!${byTestId('profile-v3-tab-items')}`, 30000, 'A profile');
  await tapTestId(p.V, 'profile-v3-tab-items');
  await sleep(2500);
  check('no "+" for a visitor', !(await hasTestId(p.V, 'profile-items-add')) && !(await hasLabel(p.V, 'Add Item')));
  check('no owner empty state for a visitor', !(await hasTestId(p.V, 'profile-items-empty')));
  await p.V.goto(`${APP}/user/${H.username}`); // a collector with no items at all
  await p.V.waitFor(`!!${byTestId('profile-v3-tab-items')}`, 30000, 'H profile');
  await tapTestId(p.V, 'profile-v3-tab-items');
  await sleep(2500);
  check('empty profile, visitor: still no "+" or owner empty state', !(await hasTestId(p.V, 'profile-items-add')) && !(await hasTestId(p.V, 'profile-items-empty')));

  step('9. Add Item from Collection Detail: that collection preselected, still changeable');
  await p.A.goto(`${APP}/collection/${binderId}`);
  await installAlertShim(p.A);
  await tapLabel(p.A, 'Add');
  await tapText(p.A, 'Add Item');
  await eventually('Add Item opened for the collection', p.A, async () => (await path(p.A)) === '/item/new' && (await hasLabel(p.A, `Collection, ${binder}`)));
  check('header reads "Add to …"', await bodyHas(p.A, `Add to ${binder}`));
  await tapLabel(p.A, `Collection, ${binder}`);
  await eventually('picker marks the current collection', p.A, () => hasLabel(p.A, `${binder}, selected`));
  await tapTestId(p.A, 'choose-collection-create');
  await p.A.waitFor(`[...document.querySelectorAll('input')].some(e => e.placeholder === 'Collection Title')`, 15000, 'Create Collection sheet');
  const second = `Second ${run}`;
  await typeInto(p.A, 'Collection Title', second);
  await tapText(p.A, 'Create Collection');
  await eventually('switched to the new collection', p.A, () => hasLabel(p.A, `Collection, ${second}`));
  await tapLabel(p.A, `Collection, ${second}`);
  await eventually('picker lists both collections', p.A, async () => (await hasLabel(p.A, binder)) && (await hasLabel(p.A, `${second}, selected`)));
  await tapLabel(p.A, binder);
  await eventually('switched back to the first collection', p.A, () => hasLabel(p.A, `Collection, ${binder}`));
  await tapLabel(p.A, 'Back');
  await eventually('back on Collection Detail', p.A, async () => (await path(p.A)) === `/collection/${binderId}`);
  check('no item added by going back', (await count('collection_items', A.id)) === 1);
  check('two collections, no duplicates', (await count('folders', A.id)) === 2);

  step("10. Profile's Add menu → Add Item: same flow, no collection preselected");
  await openOwnProfile(p.A);
  await tapTestId(p.A, 'profile-v3-tab-collections');
  await p.A.longPress('testid', 'profile-v3-tab-collections', 1200);
  await eventually('Add menu opened', p.A, () => bodyHas(p.A, 'Add Collection'));
  await tapText(p.A, 'Add Item');
  await eventually('Add Item opened with no collection', p.A, async () => (await path(p.A)) === '/item/new' && (await hasLabel(p.A, 'Collection, none chosen')));
  await tapLabel(p.A, 'Back');

  step('11. Empty Grail slot → Single Item: Create New Item, and back to the same slot');
  await login(p.G, G);
  await openOwnProfile(p.G);
  await tapEmptyGrailSlot(p.G, 4);
  await eventually('Add to Grails sheet', p.G, () => bodyHas(p.G, 'Add to Grails'));
  await tapText(p.G, 'Single Item');
  await eventually('item picker opened', p.G, async () => (await path(p.G)) === '/grail-slot/pick-item');
  const slotSearch = await search(p.G);
  check('picker is for slot 4', new URLSearchParams(slotSearch).get('slotIndex') === '4', slotSearch);
  await eventually('empty picker explains and offers Create New Item', p.G, async () =>
    (await bodyHas(p.G, 'No items yet')) && (await bodyHas(p.G, 'come back here to choose it')) && (await hasTestId(p.G, 'grail-pick-item-create')));
  await p.G.screenshot(`${OUT}/06-grail-item-picker-empty.png`);
  await tapTestId(p.G, 'grail-pick-item-create');
  await eventually('Add Item opened, no collection chosen', p.G, async () => (await path(p.G)) === '/item/new' && (await hasLabel(p.G, 'Collection, none chosen')));
  await tapLabel(p.G, 'Back');
  await eventually('back on the same Grail slot picker', p.G, async () => (await path(p.G)) === '/grail-slot/pick-item' && (await search(p.G)) === slotSearch);
  check('nothing created, nothing in Grails', (await count('collection_items', G.id)) === 0 && (await count('profile_grail_slots', G.id)) === 0);

  step('12. A new item shows up in the picker, and goes in only when chosen and confirmed');
  const gFolder = randomUUID();
  must(await G.db.from('folders').insert({ id: gFolder, user_id: G.id, name: `G box ${run}`, is_public: true }), 'G folder');
  const gItem = randomUUID();
  await tapTestId(p.G, 'grail-pick-item-create');
  await eventually('Add Item opened again', p.G, async () => (await path(p.G)) === '/item/new');
  // Stands in for Add Item's own save (photo upload has no web support; the
  // iOS simulator run covers it): the item appears while Add Item is open.
  must(await G.db.from('collection_items').insert({
    id: gItem, folder_id: gFolder, user_id: G.id, title: `Grail card ${run}`, item_type: 'sports_card', is_public: true, collection_status: 'active',
  }), 'G item');
  await tapLabel(p.G, 'Back');
  await eventually('back on the picker, which now lists the new item', p.G, async () =>
    (await path(p.G)) === '/grail-slot/pick-item' && (await bodyHas(p.G, `Grail card ${run}`)));
  check('same slot', (await search(p.G)) === slotSearch);
  check('not put in a Grail slot on its own', (await count('profile_grail_slots', G.id)) === 0);
  await tapText(p.G, `Grail card ${run}`);
  await tapText(p.G, 'Save');
  await eventually('saved into slot 4 once confirmed', p.G, async () => {
    const { data } = await admin.from('profile_grail_slots').select('slot_index, item_id').eq('user_id', G.id);
    return data?.length === 1 && data[0].slot_index === 4 && data[0].item_id === gItem;
  });

  step('13. Empty Grail slot → Collection: Create Collection, then choose it');
  await login(p.H, H);
  await openOwnProfile(p.H);
  await tapEmptyGrailSlot(p.H, 2);
  await eventually('Add to Grails sheet', p.H, () => bodyHas(p.H, 'Add to Grails'));
  await tapText(p.H, 'Collection');
  await eventually('collection picker opened', p.H, async () => (await path(p.H)) === '/grail-slot/pick-collection');
  const hSearch = await search(p.H);
  await eventually('empty picker explains and offers Create Collection', p.H, async () =>
    (await bodyHas(p.H, 'No collections yet')) && (await bodyHas(p.H, 'then choose it for this Grail slot')) && (await hasTestId(p.H, 'grail-pick-collection-create')));
  await p.H.screenshot(`${OUT}/07-grail-collection-picker-empty.png`);
  await tapTestId(p.H, 'grail-pick-collection-create');
  await p.H.waitFor(`[...document.querySelectorAll('input')].some(e => e.placeholder === 'Collection Title')`, 15000, 'Create Collection sheet');
  const hName = `H set ${run}`;
  await typeInto(p.H, 'Collection Title', hName);
  await tapText(p.H, 'Create Collection', 2);
  await eventually('the new collection is listed in the same picker', p.H, async () =>
    (await path(p.H)) === '/grail-slot/pick-collection' && (await search(p.H)) === hSearch && (await bodyHas(p.H, hName)));
  check('one collection created', (await count('folders', H.id)) === 1);
  check('not put in a Grail slot on its own', (await count('profile_grail_slots', H.id)) === 0);
  await tapText(p.H, hName);
  await tapText(p.H, 'Save');
  await eventually('saved into slot 2 once confirmed', p.H, async () => {
    const { data } = await admin.from('profile_grail_slots').select('slot_index, entry_type').eq('user_id', H.id);
    return data?.length === 1 && data[0].slot_index === 2 && data[0].entry_type === 'collection';
  });
}

// ── Main ───────────────────────────────────────────────────────────────────
console.log(`App ${APP} → Supabase ${st.API_URL}  (run ${run}); screenshots: ${OUT}`);
const swept = await sweep();
if (swept) console.log(`Swept ${swept} leftover fixture account(s).`);
for (const [key, name] of [['A', 'Add Ana'], ['V', 'Visit Val'], ['G', 'Grail Gus'], ['H', 'Grail Hal']]) users[key] = await createUser(key, name);
const browser = await launchChrome({ profileDir: `${OUT}/chrome-profile-${run}` });
const pages = {};
let fatal = null;
try {
  for (const key of ['A', 'V', 'G', 'H']) pages[key] = await browser.newPage(key);
  await scenario(pages);
} catch (e) {
  fatal = e;
  console.error(`\nAborted in "${current}": ${e.message}`);
  for (const [key, pg] of Object.entries(pages)) await pg.screenshot(`${OUT}/abort-${key}.png`).catch(() => {});
} finally {
  const pageErrors = Object.entries(pages).flatMap(([k, pg]) => pg.errors.map((e) => `${k}: ${String(e).replace(/\s+/g, ' ').slice(0, 220)}`));
  await browser.close();
  const removed = await sweep();
  const { count: left } = await admin.from('profiles').select('id', { count: 'exact', head: true }).like('username', `ai${run}%`);
  console.log(`\nCleanup: ${removed} accounts removed; leftover profiles: ${left}.`);
  const uniq = [...new Set(pageErrors)];
  if (uniq.length) console.log(`Console errors seen (${uniq.length} distinct):\n  ${uniq.slice(0, 20).join('\n  ')}`);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} UI checks passed${fatal ? ' (aborted early)' : ''}.`);
for (const f of failed) console.log(`  FAIL [${f.step}] ${f.name}`);
process.exitCode = failed.length || fatal ? 1 : 0;

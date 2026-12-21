// Profile → Tagged as private saved content — UI test of the real app
// screens (web build) against the LOCAL Supabase stack. The Tag icon on Item
// Detail and Collection Detail is the save action (saved_cards /
// saved_folders through hooks/use-saved.ts; outline = not saved, filled =
// saved; no bookmark icon anywhere), the owner-only Tagged tab lists what was
// saved with the existing grid and Search Tagged Items, and the old
// collector-tagging actions are switched off (lib/beta-features.ts
// collectorTagging) while existing tags and tag notifications keep working. Driven as a bookmarking collector (B),
// the content owner (A) and a visitor (V) in isolated browser contexts. All
// reads and writes go through the app's own signed-in client (RLS applies);
// the service role only creates/deletes fixture accounts and checks rows.
//
// Prerequisites: same as collector-tagging-ui.mjs (supabase start, local-only
// Metro on :8090, shell-proxy.mjs on :8091).
// Run:  node scripts/integration/ui/tagged-bookmarks-ui.mjs
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { createClient } from '@supabase/supabase-js';

import { launchChrome } from './cdp.mjs';
import { completedIntroMetadata } from './intro-fixture.mjs';

const FIXTURE_TAG = 'tagged-bookmarks-it';
const APP = process.env.UI_APP_URL ?? 'http://127.0.0.1:8091';
const OUT = process.env.UI_OUT ?? `${process.env.TMPDIR ?? '/tmp'}/cachecase-tagged-bookmarks-ui`;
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
async function eventuallyDb(name, fn, timeout = 10000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last === true) return check(name, true);
    await sleep(300);
  }
  check(name, false, last);
}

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
  await admin.from('notifications').delete().in('user_id', ids);
  await admin.from('notifications').delete().in('actor_id', ids);
  await admin.from('collection_items').delete().in('user_id', ids);
  await admin.from('folders').delete().in('user_id', ids);
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  return ids.length;
}

async function createUser(key, displayName) {
  const username = `bm${run}${key.toLowerCase()}`;
  const email = `${username}@example.test`;
  const password = `bm-${randomUUID()}`;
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
  return { key, id: data.user.id, username, email, password, name: displayName, db };
}

// ── Page helpers ───────────────────────────────────────────────────────────
async function login(page, u) {
  await page.goto(`${APP}/login`);
  await page.waitForEl('testid', 'login-email-input', 60000);
  await page.type('testid', 'login-email-input', u.email);
  await page.type('testid', 'login-password-input', u.password);
  await page.tap('text', 'Log In');
  await page.waitFor('!location.pathname.includes("login")', 20000, 'leave login');
}
const bodyHas = (page, text) => page.eval(`document.body.textContent.includes(${JSON.stringify(text)})`);
const rect = (page, label) =>
  page.eval(`(() => { const e = [...document.querySelectorAll('[aria-label="${label}"]')].filter(e => e.getBoundingClientRect().width > 0).pop(); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
// Present anywhere in the page and laid out (tiles can sit below the fold).
const hasLabel = (page, label) =>
  page.eval(`[...document.querySelectorAll('[aria-label]')].some(e => e.getAttribute('aria-label') === ${JSON.stringify(label)} && e.getBoundingClientRect().width > 0)`);
// The Tag icon's glyph (web renders IconSymbol with MaterialIcons):
// outline 'sell' = not saved, filled 'local-offer' = saved. react-native-web
// doesn't emit aria-selected from accessibilityState, so the glyph is the
// web-observable saved state (iOS/Android read accessibilityState natively).
const GLYPH = { outline: 61531, filled: 58702, bookmark: [59494, 59495] };
const tagGlyph = (page) =>
  page.eval(`(() => { const e = [...document.querySelectorAll('[aria-label="Tag"],[aria-label="Remove tag"]')].filter(e => e.getBoundingClientRect().width > 0).pop(); const t = e?.textContent ?? ''; return t ? t.codePointAt(0) : null; })()`);
const tagSelected = async (page) => {
  const g = await tagGlyph(page);
  return g === GLYPH.filled ? 'true' : g === GLYPH.outline ? 'false' : `unknown glyph ${g}`;
};
// No bookmark control or bookmark glyph anywhere visible (item/collection
// titles may contain the word, so labels are matched exactly).
const noBookmarkControl = (page) =>
  page.eval(`![...document.querySelectorAll('*')].some(e => e.getBoundingClientRect().width > 0 && ((/^(remove )?bookmark$/i.test(e.getAttribute('aria-label') ?? '')) || (e.children.length === 0 && ${JSON.stringify(GLYPH.bookmark)}.includes(e.textContent.codePointAt(0)))))`);
const hasTaggedPill = (page) =>
  page.eval(`[...document.querySelectorAll('[data-testid="profile-v3-tab-tagged"]')].some(e => e.getBoundingClientRect().width > 0)`);
const visiblePills = (page) =>
  page.eval(`[...document.querySelectorAll('[data-testid^="profile-v3-tab-"]')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.getAttribute('data-testid').replace('profile-v3-tab-', ''))`);
async function scrollTo(page, kind, value) {
  await page.eval(`(() => { const sel = ${JSON.stringify(kind)} === 'label' ? [...document.querySelectorAll('[aria-label]')].filter(e => e.getAttribute('aria-label') === ${JSON.stringify(value)}) : [...document.querySelectorAll('div,span')].filter(e => e.textContent.trim() === ${JSON.stringify(value)} && ![...e.children].some(c => c.textContent.trim() === ${JSON.stringify(value)}));
    const el = sel.filter(e => e.getBoundingClientRect().width > 0).pop(); el?.scrollIntoView({ block: 'center' }); })()`);
  await sleep(400);
}
async function tapScrolled(page, kind, value) {
  await scrollTo(page, kind, value);
  await page.tap(kind, value);
}
async function openProfile(page, path) {
  await page.goto(`${APP}${path}`);
  await page.waitForEl('testid', 'profile-v3-tab-posts', 30000);
  await sleep(1500);
}
async function openTaggedTab(page) {
  await openProfile(page, '/profile');
  await tapScrolled(page, 'text', 'Tagged');
  await sleep(2500);
}
async function setSearch(page, text) {
  await page.eval(`(() => { const el = [...document.querySelectorAll('input')].filter(i => i.placeholder === 'Search tagged items').pop(); el.focus(); el.select(); })()`);
  await page.send('Input.insertText', { text });
  await sleep(800);
}

// ── Scenario ───────────────────────────────────────────────────────────────
async function scenario(p) {
  const { A, B, V } = users;

  // A's content (A's own client): a public collection holding two public
  // items. B's own item, to check an owner is never offered a bookmark.
  const folder = randomUUID();
  const saveItem = randomUUID();
  const tagItem = randomUUID();
  const bItem = randomUUID();
  const bFolder = randomUUID();
  {
    const f = await A.db.from('folders').insert({ id: folder, user_id: A.id, name: 'Bookmark Binder', is_public: true });
    if (f.error) throw f.error;
    const i = await A.db.from('collection_items').insert([
      { id: saveItem, folder_id: folder, user_id: A.id, title: 'Bookmark Rookie', is_public: true, collection_status: 'active' },
      { id: tagItem, folder_id: folder, user_id: A.id, title: 'Collector Tagged Card', is_public: true, collection_status: 'active' },
    ]);
    if (i.error) throw i.error;
    const bf = await B.db.from('folders').insert({ id: bFolder, user_id: B.id, name: 'Ben Binder', is_public: true });
    if (bf.error) throw bf.error;
    const bi = await B.db.from('collection_items').insert({ id: bItem, folder_id: bFolder, user_id: B.id, title: 'Ben Own Card', is_public: true, collection_status: 'active' });
    if (bi.error) throw bi.error;
  }
  // A tags B in one item and the collection: collector tagging keeps working
  // (and notifying) but must not appear in B's Tagged tab.
  const t1 = await A.db.from('collection_item_tags').insert({ item_id: tagItem, tagged_user_id: B.id });
  const t2 = await A.db.from('folder_tags').insert({ folder_id: folder, tagged_user_id: B.id });
  if (t1.error || t2.error) throw t1.error ?? t2.error;

  step('0. Sign in (real login screen)');
  for (const key of ['A', 'B', 'V']) {
    await login(p[key], users[key]);
    check(`${key} signed in`, true);
  }

  step('1. Empty Tagged tab on your own profile');
  await openTaggedTab(p.B);
  await eventually('empty state explains bookmarks', p.B, async () =>
    (await bodyHas(p.B, 'No tagged items yet')) && (await bodyHas(p.B, 'Only you can see what you’ve saved.')));
  check('collector-tagged item is NOT listed', !(await hasLabel(p.B, 'Collector Tagged Card')));
  check('collector-tagged collection is NOT listed', !(await hasLabel(p.B, 'Collection: Bookmark Binder')));
  await p.B.screenshot(`${OUT}/01-tagged-empty.png`);

  step('2. Save another collector’s item with the Tag icon (Item Detail)');
  await p.B.goto(`${APP}/item/${saveItem}`);
  await p.B.waitForEl('label', 'Share', 30000);
  await eventually('Tag icon present for a non-owner', p.B, () => hasLabel(p.B, 'Tag'));
  const order = await p.B.eval(`['Comment', 'Like', 'Share', 'Tag'].map(l => { const e = [...document.querySelectorAll('[aria-label="' + l + '"]')].filter(e => e.getBoundingClientRect().width > 0).pop(); return e ? Math.round(e.getBoundingClientRect().x) : null; })`);
  check('order is Comment → Like → Share → Tag', order.every((x) => x !== null) && order.every((x, i) => i === 0 || x > order[i - 1]), order);
  const share = await rect(p.B, 'Share');
  const bm = await rect(p.B, 'Tag');
  check('Tag sits in the same row as Share, same 36×36 size', bm && share && Math.abs(bm.y - share.y) < 1 && bm.w === share.w && bm.h === share.h, { share, bm });
  check('outline glyph before saving', (await tagSelected(p.B)) === 'false', await tagSelected(p.B));
  check('no bookmark control on Item Detail', await noBookmarkControl(p.B));
  await p.B.screenshot(`${OUT}/02a-item-unsaved.png`);
  await p.B.tap('label', 'Tag');
  await eventually('Tag turns on (“Remove tag”, filled glyph)', p.B, async () => (await hasLabel(p.B, 'Remove tag')) && (await tagSelected(p.B)) === 'true');
  await eventuallyDb('saved_cards row written for B (B’s own client, RLS)', async () => {
    const { data } = await admin.from('saved_cards').select('item_id').eq('user_id', B.id).eq('item_id', saveItem);
    return data?.length === 1 || data;
  });
  await p.B.screenshot(`${OUT}/02b-item-saved.png`);
  await p.B.goto(`${APP}/item/${saveItem}`);
  await eventually('saved state survives a reload', p.B, () => hasLabel(p.B, 'Remove tag'), 30000);

  step('3. Save another collector’s collection with the Tag icon (Collection Detail)');
  await p.B.goto(`${APP}/collection/${folder}`);
  await eventually('Tag icon present on the collection', p.B, () => hasLabel(p.B, 'Tag'), 30000);
  check('no bookmark control on Collection Detail', await noBookmarkControl(p.B));
  await p.B.tap('label', 'Tag');
  await eventually('collection Tag turns on (“Remove tag”, filled glyph)', p.B, async () => (await hasLabel(p.B, 'Remove tag')) && (await tagSelected(p.B)) === 'true');
  await eventuallyDb('saved_folders row written for B', async () => {
    const { data } = await admin.from('saved_folders').select('folder_id').eq('user_id', B.id).eq('folder_id', folder);
    return data?.length === 1 || data;
  });
  await p.B.screenshot(`${OUT}/03-collection-saved.png`);
  await p.B.tap('label', 'Remove tag');
  await eventually('collection unsave: Tag back to outline', p.B, async () => (await hasLabel(p.B, 'Tag')) && (await tagSelected(p.B)) === 'false');
  await eventuallyDb('saved_folders row removed', async () => {
    const { data } = await admin.from('saved_folders').select('folder_id').eq('user_id', B.id).eq('folder_id', folder);
    return data?.length === 0 || data;
  });
  await p.B.tap('label', 'Tag');
  await eventually('collection saved again (filled)', p.B, async () => (await hasLabel(p.B, 'Remove tag')) && (await tagSelected(p.B)) === 'true');
  await eventuallyDb('saved_folders row back', async () => {
    const { data } = await admin.from('saved_folders').select('folder_id').eq('user_id', B.id).eq('folder_id', folder);
    return data?.length === 1 || data;
  });

  step('4. Owners get no Tag icon on their own content (collector tagging off)');
  await p.A.goto(`${APP}/item/${saveItem}`);
  await p.A.waitForEl('label', 'Share', 30000);
  await sleep(1500);
  check('A (owner): no Tag on own item', !(await hasLabel(p.A, 'Tag')) && !(await hasLabel(p.A, 'Remove tag')));
  await p.A.goto(`${APP}/collection/${folder}`);
  await p.A.waitForEl('label', 'Share', 30000).catch(() => {});
  await sleep(1500);
  check('A (owner): no Tag on own collection', !(await hasLabel(p.A, 'Tag')) && !(await hasLabel(p.A, 'Remove tag')));
  await p.B.goto(`${APP}/item/${bItem}`);
  await p.B.waitForEl('label', 'Share', 30000);
  await sleep(1500);
  check('B (owner): no Tag on own item', !(await hasLabel(p.B, 'Tag')) && !(await hasLabel(p.B, 'Remove tag')));

  step('5. Own Tagged tab lists the bookmarks, not collector tags');
  await openTaggedTab(p.B);
  await eventually('saved item and saved collection tiles shown', p.B, async () =>
    (await hasLabel(p.B, 'Bookmark Rookie')) && (await hasLabel(p.B, 'Collection: Bookmark Binder')));
  check('collector-tagged item still NOT listed', !(await hasLabel(p.B, 'Collector Tagged Card')));
  check('own pills: Posts, Collections, Items, Tagged', JSON.stringify(await visiblePills(p.B)) === JSON.stringify(['posts', 'collections', 'items', 'tagged']), await visiblePills(p.B));
  await p.B.screenshot(`${OUT}/05-tagged-bookmarks.png`);

  step('6. Search Tagged Items (long-press) searches the bookmarks');
  await scrollTo(p.B, 'text', 'Tagged');
  await p.B.longPress('text', 'Tagged');
  await eventually('search sheet opens', p.B, () => p.B.exists('placeholder', 'Search tagged items'));
  await setSearch(p.B, 'Rookie');
  await eventually('finds the bookmarked item, context names A', p.B, async () =>
    (await p.B.exists('text', 'Bookmark Rookie')) && (await bodyHas(p.B, `@${A.username}'s`)));
  await setSearch(p.B, 'Collector');
  check('does not find the collector-tagged item', !(await p.B.exists('text', 'Collector Tagged Card')));
  await setSearch(p.B, 'Rookie');
  await p.B.screenshot(`${OUT}/06-search.png`);
  await p.B.tap('text', 'Bookmark Rookie');
  await eventually('result opens the original item', p.B, async () => (await p.B.eval('location.pathname')) === `/item/${saveItem}`);

  step('7. Un-bookmark: the item leaves Tagged on return (refresh on focus)');
  await openTaggedTab(p.B);
  await eventually('tiles loaded', p.B, () => hasLabel(p.B, 'Bookmark Rookie'));
  await tapScrolled(p.B, 'label', 'Bookmark Rookie');
  await eventually('tile opens A’s Item Detail', p.B, async () =>
    (await p.B.eval('location.pathname')) === `/item/${saveItem}` && (await bodyHas(p.B, `@${A.username}`)), 30000);
  await eventually('shown as saved', p.B, () => hasLabel(p.B, 'Remove tag'));
  await p.B.tap('label', 'Remove tag');
  await eventually('Tag back to outline (“Tag”, outline glyph)', p.B, async () => (await hasLabel(p.B, 'Tag')) && (await tagSelected(p.B)) === 'false');
  await eventuallyDb('saved_cards row removed', async () => {
    const { data } = await admin.from('saved_cards').select('item_id').eq('user_id', B.id).eq('item_id', saveItem);
    return data?.length === 0 || data;
  });
  await p.B.eval('history.back()');
  await eventually('back on Tagged: item gone, collection stays', p.B, async () =>
    (await p.B.eval('location.pathname')) === '/profile' && !(await hasLabel(p.B, 'Bookmark Rookie')) && (await hasLabel(p.B, 'Collection: Bookmark Binder')), 20000);
  await p.B.screenshot(`${OUT}/07-after-unsave.png`);
  const { data: original } = await admin.from('collection_items').select('user_id, folder_id').eq('id', saveItem).single();
  check('content never copied or moved (still A’s, same collection)', original?.user_id === A.id && original?.folder_id === folder, original);

  step('8. Bookmarks are private: no Tagged tab on anyone else’s profile');
  await openProfile(p.V, `/user/${B.username}`);
  check('visitor on B’s profile: no Tagged pill', !(await hasTaggedPill(p.V)));
  check('visitor pills: Posts, Collections, Items', JSON.stringify(await visiblePills(p.V)) === JSON.stringify(['posts', 'collections', 'items']), await visiblePills(p.V));
  check('visitor never sees B’s bookmarked collection', !(await hasLabel(p.V, 'Collection: Bookmark Binder')));
  await p.V.screenshot(`${OUT}/08-visitor-no-tagged.png`);
  await openProfile(p.A, `/user/${B.username}`);
  check('A on B’s profile: no Tagged pill', !(await hasTaggedPill(p.A)));
  const vRead = await V.db.from('saved_folders').select('folder_id').eq('user_id', B.id);
  const aRead = await A.db.from('saved_folders').select('folder_id').eq('user_id', B.id);
  check('RLS: other users read none of B’s saved_folders rows', !vRead.error && vRead.data.length === 0 && !aRead.error && aRead.data.length === 0, { vRead, aRead });

  step('9. Leaving your own Tagged tab for someone else’s profile');
  await openTaggedTab(p.B);
  await openProfile(p.B, `/user/${A.username}`);
  check('A’s profile from B: no Tagged pill, Posts shown', !(await hasTaggedPill(p.B)) && (await visiblePills(p.B)).length === 3);

  step('10. Old collector-tagging actions are off; tags and their notifications are kept but hidden');
  // Same two calls the app's useFollow makes: the follow, then its notification.
  const fol = await A.db.from('follows').insert({ follower_id: A.id, following_id: B.id });
  const folNotif = fol.error ? fol : await A.db.rpc('create_or_refresh_follow_notification', { p_followed_user_id: B.id });
  const { data: followRows } = await admin.from('notifications').select('id').eq('user_id', B.id).eq('type', 'follow');
  check('(A follows B — a non-tag notification exists)', !fol.error && !folNotif.error && followRows?.length === 1, fol.error ?? folNotif.error ?? followRows);
  const { data: notifs } = await admin.from('notifications').select('type, read').eq('user_id', B.id).in('type', ['item_tag', 'folder_tag']);
  check('B’s item_tag and folder_tag notifications still exist, unread', notifs?.length === 2 && notifs.every((n) => n.read === false), notifs);
  await p.B.goto(`${APP}/notifications`);
  await eventually('other notification types still listed (follow)', p.B, () => bodyHas(p.B, `${A.name} started following you.`), 20000);
  check('tag notifications are not listed', !(await bodyHas(p.B, 'tagged you in')));
  await p.B.screenshot(`${OUT}/10-notifications.png`);
  await p.B.tap('text', 'Mark all read');
  await eventuallyDb('Mark all read: follow read, hidden tag notifications left unread', async () => {
    const { data } = await admin.from('notifications').select('type, read').eq('user_id', B.id);
    const tags = (data ?? []).filter((n) => n.type === 'item_tag' || n.type === 'folder_tag');
    const follow = (data ?? []).find((n) => n.type === 'follow');
    return (tags.length === 2 && tags.every((n) => !n.read) && follow?.read === true) || data;
  });
  await p.A.goto(`${APP}/item/${tagItem}`);
  await p.A.waitForEl('label', 'Share', 30000);
  await sleep(1500);
  check('owner A: no collector Tag action on the item', !(await hasLabel(p.A, 'Tag')));
  await p.B.goto(`${APP}/item/${tagItem}`);
  await p.B.waitForEl('label', 'Share', 30000);
  await eventually('tagged collector B: the Tag icon is the save action', p.B, () => hasLabel(p.B, 'Tag'));
  await p.B.tap('label', 'Tag');
  await eventually('…it saves (no collector Tag sheet opens)', p.B, () => hasLabel(p.B, 'Remove tag'));
  check('no Tag Collectors sheet', !(await bodyHas(p.B, 'Tag Collectors')) && !(await bodyHas(p.B, 'tagged yet')));
  await p.B.tap('label', 'Remove tag');
  await eventually('…and unsaves', p.B, () => hasLabel(p.B, 'Tag'));
  await p.B.goto(`${APP}/dashboard`);
  await sleep(4000);
  check('dashboard: no “Times tagged” metric or tagging copy', !(await bodyHas(p.B, 'Times tagged')) && !(await bodyHas(p.B, 'When you’re tagged')));
  const tagRows = await B.db.from('collection_item_tags').select('item_id').eq('tagged_user_id', B.id);
  check('existing tag rows are untouched and readable', !tagRows.error && tagRows.data.length === 1, tagRows);

  step('11. A visitor’s own Tagged tab');
  await openTaggedTab(p.V);
  await eventually('V sees the empty bookmark state', p.V, () => bodyHas(p.V, 'No tagged items yet'));
  check('V sees none of B’s bookmarks', !(await hasLabel(p.V, 'Collection: Bookmark Binder')));
}

// ── Main ───────────────────────────────────────────────────────────────────
console.log(`App ${APP} → Supabase ${st.API_URL}  (run ${run}); screenshots: ${OUT}`);
const swept = await sweep();
if (swept) console.log(`Swept ${swept} leftover fixture account(s).`);
for (const [key, name] of [['A', 'Mark Ana'], ['B', 'Mark Ben'], ['V', 'Mark Vic']]) {
  users[key] = await createUser(key, name);
}
const browser = await launchChrome({ profileDir: `${OUT}/chrome-profile-${run}` });
const pages = {};
let fatal = null;
try {
  for (const key of ['A', 'B', 'V']) pages[key] = await browser.newPage(key);
  await scenario(pages);
} catch (e) {
  fatal = e;
  console.error(`\nAborted in "${current}": ${e.message}`);
  for (const [key, pg] of Object.entries(pages)) await pg.screenshot(`${OUT}/abort-${key}.png`).catch(() => {});
} finally {
  const pageErrors = Object.entries(pages).flatMap(([k, pg]) => pg.errors.map((e) => `${k}: ${String(e).replace(/\s+/g, ' ').slice(0, 260)}`));
  await browser.close();
  const removed = await sweep();
  const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).like('username', `bm${run}%`);
  console.log(`\nCleanup: ${removed} accounts and their content/bookmarks/tags removed; leftover profiles: ${count}.`);
  const uniq = [...new Set(pageErrors)];
  if (uniq.length) console.log(`Console errors seen (${uniq.length} distinct):\n  ${uniq.slice(0, 20).join('\n  ')}`);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} UI checks passed${fatal ? ' (aborted early)' : ''}.`);
for (const f of failed) console.log(`  FAIL [${f.step}] ${f.name}`);
process.exitCode = failed.length || fatal ? 1 : 0;

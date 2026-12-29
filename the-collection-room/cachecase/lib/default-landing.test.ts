/// <reference types="node" />
// Unit tests for the default landing (Profile instead of the Feed, for now).
// Run: node --test lib/default-landing.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { DEFAULT_LANDING, FEED_PATH, landingDue, nextLanding, type Landing } from './default-landing.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const layout = src('app/_layout.tsx');

// Replays what app/_layout.tsx does on each render: work out the landing
// state, then whether to move. Each step is one render.
type Step = { userId: string | null; appShown: boolean; pathname: string };
function replay(steps: Step[]): boolean[] {
  let landing: Landing = null;
  return steps.map((s) => {
    landing = nextLanding(landing, s);
    return landingDue(landing, s.userId, s.pathname);
  });
}
const shown = (pathname: string, userId: string | null = 'u1'): Step => ({ userId, appShown: true, pathname });
const gated = (pathname: string, userId: string | null = 'u1'): Step => ({ userId, appShown: false, pathname });

test('the default landing is the owner Profile tab; the Feed is the Home tab path', () => {
  assert.equal(DEFAULT_LANDING, '/(tabs)/profile');
  assert.equal(FEED_PATH, '/');
});

test('cold launch with a session on the Feed path moves to Profile once', () => {
  // Lifecycle check first (gated), then the app shows on '/', then Profile.
  assert.deepEqual(replay([gated('/'), shown('/'), shown('/profile')]), [false, true, false]);
});

test('nothing moves while an account check or gate is still showing', () => {
  assert.deepEqual(replay([gated('/'), gated('/account/pending'), gated('/account/acknowledge')]), [false, false, false]);
});

test('sign-in: the auth screen redirect goes to Profile, then no second move', () => {
  // The layout replaces the auth screen with DEFAULT_LANDING; the landing
  // is then decided on Profile, so nothing more happens.
  assert.match(layout, /if \(inAuthGroup \|\| onPendingScreen \|\| onSuspendedScreen \|\| onAcknowledgeScreen\) router\.replace\(DEFAULT_LANDING\);/);
  assert.deepEqual(replay([gated('/login', null), gated('/login'), shown('/profile'), shown('/')]), [false, false, false, false]);
});

test('intentional navigation to the Feed after landing stays on the Feed', () => {
  assert.deepEqual(
    replay([shown('/'), shown('/profile'), shown('/'), shown('/post/abc'), shown('/')]),
    [true, false, false, false, false],
  );
});

test('session refreshes and foregrounding (same account, re-renders) never move again', () => {
  assert.deepEqual(replay([shown('/'), shown('/profile'), shown('/'), shown('/'), shown('/')]), [true, false, false, false, false]);
});

test('a cold-launch deep link or notification into another screen is left alone', () => {
  for (const path of ['/post/abc', '/item/abc', '/conversation/abc', '/notifications', '/user/sam', '/(auth)/reset-password']) {
    assert.deepEqual(replay([gated(path), shown(path), shown('/')]), [false, false, false], path);
  }
});

test('a different account signing in later in the same launch is decided afresh', () => {
  // u2 arrives through sign-in (auth group → DEFAULT_LANDING), so Profile.
  assert.deepEqual(replay([shown('/'), shown('/profile'), gated('/login', null), shown('/profile', 'u2'), shown('/', 'u2')]),
    [true, false, false, false, false]);
});

test('nextLanding returns the same object when nothing changes (no extra renders)', () => {
  const l = nextLanding(null, shown('/profile'));
  assert.equal(nextLanding(l, shown('/')), l);
  assert.equal(nextLanding(l, gated('/')), l);
});

test('the root layout moves to the landing only after every account gate, and covers the Feed meanwhile', () => {
  const effect = layout.slice(layout.indexOf('if (loading) return;'), layout.indexOf('}, [session, loading, moveToLanding'));
  const move = effect.indexOf('else if (moveToLanding) router.replace(DEFAULT_LANDING);');
  assert.ok(move > 0, 'the landing move is inside the redirect effect');
  for (const gate of ["'/(auth)/login'", "'/(auth)/reset-password'", "'/account/pending'", "'/account/suspended'", "'/account/acknowledge'"]) {
    assert.ok(effect.indexOf(gate) > 0 && effect.indexOf(gate) < move, `${gate} is handled before the landing`);
  }
  assert.match(layout, /const appShown = !!session && !held && !inAuthGroup && !lifecycleChecking && !lifecycleUnknown && !accountHidden && !accountSuspended\s*&& !policyRequired && !onPendingScreen && !onSuspendedScreen && !onAcknowledgeScreen;/);
  assert.match(layout, /\{moveToLanding \? <View style=\{\[StyleSheet\.absoluteFill/);
});

test('the Feed screen, tab order and incoming-link rewriting are unchanged', () => {
  assert.doesNotMatch(src('app/(tabs)/index.tsx'), /default-landing|DEFAULT_LANDING/);
  const tabs = src('app/(tabs)/_layout.tsx');
  assert.doesNotMatch(tabs, /initialRouteName|default-landing/);
  // Messages follows profile so the bar reads Home | Discover | CacheCase |
  // Messages | Profile; index is still the first route.
  const order = ['name="index"', 'name="search"', 'name="collection"', 'name="notifications"', 'name="profile"', 'name="messages"', 'name="dashboard"']
    .map((n) => tabs.indexOf(n));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.doesNotMatch(src('app/+native-intent.tsx'), /default-landing|profile/);
});

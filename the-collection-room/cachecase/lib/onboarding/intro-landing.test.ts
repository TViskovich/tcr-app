/// <reference types="node" />
// Where finishing or skipping the onboarding introduction lands: the
// collector's own Profile (DEFAULT_LANDING), never the Feed.
// Run: node --test lib/onboarding/intro-landing.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { DEFAULT_LANDING, landingDue, nextLanding, type Landing } from '../default-landing.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const layout = src('app/_layout.tsx');
const screen = src('components/onboarding/onboarding-screen.tsx');

// The root layout's redirect effect, from its first line to its dependency list.
const effect = layout.slice(layout.indexOf('if (loading) return;'), layout.indexOf('}, [session, loading, moveToLanding'));

// Replays the layout's one-time launch landing, one render per step.
type Step = { userId: string | null; appShown: boolean; pathname: string };
function replay(steps: Step[]): boolean[] {
  let landing: Landing = null;
  return steps.map((s) => {
    landing = nextLanding(landing, s);
    return landingDue(landing, s.userId, s.pathname);
  });
}
const shown = (pathname: string): Step => ({ userId: 'u1', appShown: true, pathname });
const gated = (pathname: string, userId: string | null = 'u1'): Step => ({ userId, appShown: false, pathname });

test('the default landing is the collector’s own Profile tab', () => {
  assert.equal(DEFAULT_LANDING, '/(tabs)/profile');
});

test('Finish and Skip both only record completion; neither navigates on its own', () => {
  // First run: Skip and the last step's Finish each record the outcome…
  assert.match(screen, /mode === 'first-run'\s*\? \{ label: 'Skip', [^}]*onPress: \(\) => complete\('skipped'\) \}/);
  assert.match(screen, /onFinish=\{mode === 'first-run' \? \(\) => complete\('finished'\) : leaveReplay\}/);
  // …and recording is all they do: the root layout's exit decides where they land.
  const complete = screen.slice(screen.indexOf('const complete = '), screen.indexOf('const leaveReplay = '));
  assert.match(complete, /markIntroComplete\(userId, outcome\)/);
  assert.doesNotMatch(complete, /router\./);
});

test('the layout’s introduction exit, used by Finish and Skip, lands on DEFAULT_LANDING', () => {
  assert.ok(effect.length > 0, 'redirect effect found');
  assert.match(effect, /if \(onIntroScreen\) \{\s*router\.replace\(DEFAULT_LANDING\);\s*return;\s*\}/);
  // No route to the Feed is left anywhere in the redirect effect.
  assert.doesNotMatch(effect, /replace\('\/\(tabs\)'\)|replace\('\/'\)|replace\("\/\(tabs\)"\)/);
  const targets = [...effect.matchAll(/router\.replace\(('[^']*'|[A-Za-z_]+)\)/g)];
  assert.equal(targets.length, (effect.match(/router\.replace\(/g) ?? []).length, 'every redirect target was read');
  for (const m of targets) {
    assert.ok(m[1] === 'DEFAULT_LANDING' || /^'\/(onboarding|\(auth\)\/(login|reset-password)|account\/(pending|suspended|acknowledge))'$/.test(m[1]), `unexpected redirect target ${m[1]}`);
  }
});

test('account gates still come first, then the introduction, then the launch landing', () => {
  const at = (s: string) => {
    const i = effect.indexOf(s);
    assert.ok(i >= 0, `${s} is in the redirect effect`);
    return i;
  };
  const gates = ["'/(auth)/login'", "'/(auth)/reset-password'", "'/account/pending'", "'/account/suspended'", "'/account/acknowledge'"].map(at);
  const checking = at("if (intro === 'checking') return;");
  const show = at("router.replace('/onboarding');");
  const exit = at('if (onIntroScreen) {');
  const move = at('else if (moveToLanding) router.replace(DEFAULT_LANDING);');
  for (const g of gates) assert.ok(g < checking, 'every account gate is handled before the introduction');
  assert.ok(checking < show && show < exit && exit < move, 'introduction: decide, show, exit; then the launch landing');
  // The effect re-runs when the introduction's state or screen changes.
  assert.match(layout, /\}, \[session, loading, moveToLanding, intro, onIntroScreen, held,/);
});

test('why the exit must name DEFAULT_LANDING: the launch move never fires once on /onboarding', () => {
  // Cold launch on the Feed's path for a new account: the move is due while
  // the introduction is being decided (the effect waits), then the
  // introduction opens and the move is dropped. Had the exit gone to the
  // Feed, nothing would move it on to Profile.
  assert.deepEqual(replay([gated('/'), shown('/'), shown('/onboarding'), shown('/onboarding'), shown('/')]), [false, true, false, false, false]);
  // Through sign-in: Log In → introduction → the exit's Profile; no second move.
  assert.deepEqual(replay([gated('/login', null), gated('/login'), shown('/onboarding'), shown('/profile')]), [false, false, false, false]);
});

test('after landing on Profile, later visits to the Feed stay on the Feed', () => {
  assert.deepEqual(replay([gated('/login'), shown('/onboarding'), shown('/profile'), shown('/'), shown('/'), shown('/post/abc'), shown('/')]),
    [false, false, false, false, false, false, false]);
});

test('the Dashboard App Guide replay still returns to the Dashboard, outside the layout’s exit', () => {
  assert.match(screen, /const leaveReplay = \(\) => \{\s*if \(router\.canGoBack\(\)\) router\.back\(\);\s*else router\.replace\('\/\(tabs\)\/dashboard'\);/);
  assert.match(layout, /const onGuideScreen = \(segments as string\[\]\)\[0\] === 'app-guide';/);
  assert.doesNotMatch(effect, /onGuideScreen/);
});

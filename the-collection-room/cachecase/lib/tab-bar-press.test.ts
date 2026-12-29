/// <reference types="node" />
// Unit tests for the bottom tab bar's press handling (lib/tab-bar-press.ts),
// including the SDK 58 crash: Expo Router 58 gives a custom tabBar `emitter`
// and `navigateToTab` instead of `navigation`, so the old navigation.emit
// threw "Cannot read property 'emit' of undefined" on every tab press.
// Navigation runs through the INSTALLED Expo Router TabRouter, so a router
// upgrade that changes these semantics fails here.
// Run: node --test lib/tab-bar-press.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { handleTabPress, type TabPressDeps, type TabPressRoute } from './tab-bar-press.ts';

const require = createRequire(import.meta.url);
const { TabRouter } = require('expo-router/build/react-navigation/routers/TabRouter');
const { navigate, goBack } = require('expo-router/build/react-navigation/routers/CommonActions');

// The (tabs) navigator's routes, in declaration order (app/(tabs)/_layout.tsx).
const routeNames = ['index', 'search', 'collection', 'notifications', 'profile', 'messages', 'dashboard'];
type Route = { key: string; name: string; params?: object };
type TabState = { type: 'tab'; key: string; index: number; routes: Route[]; [k: string]: unknown };

// A harness shaped like the SDK 58 tabBar props: Expo Router's
// createBottomTabNavigator implements navigateToTab as "find the route by key,
// then navigate(route.name, route.params)", applied here through the
// installed TabRouter. Listeners stand in for screens' tabPress listeners.
function tabBar(focused = 'profile') {
  const router = TabRouter({});
  const config = { routeNames, routeGetIdList: {} };
  const routes = routeNames.map((name) => ({ key: `${name}-key`, name }));
  let state: TabState = {
    type: 'tab',
    key: 'tabs',
    index: routeNames.indexOf(focused),
    stale: false,
    routeNames,
    routeKeySeq: routes.length,
    routes,
    history: [{ type: 'route', key: `${focused}-key` }],
    preloadedRouteKeys: [],
  };
  const log: string[] = [];
  const listeners: ((e: { target: string; preventDefault(): void }) => void)[] = [];
  const dispatch = (action: object) => {
    const result = router.getStateForAction(state, action, config);
    if (result && typeof result === 'object' && 'state' in result) state = result.state;
  };
  const props = {
    get state() {
      return state;
    },
    descriptors: {},
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    emitter: {
      emit(e: { type: 'tabPress'; target: string; canPreventDefault: true }) {
        log.push(`emit:${e.type}:${e.target}`);
        let defaultPrevented = false;
        for (const l of listeners) l({ target: e.target, preventDefault: () => (defaultPrevented = true) });
        return { defaultPrevented };
      },
    },
    navigateToTab(routeKey: string) {
      log.push(`navigateToTab:${routeKey}`);
      const route = state.routes.find((r) => r.key === routeKey);
      if (route) dispatch(navigate(route.name, route.params));
    },
  };
  // What AnimatedTabBar passes: only the SDK 58 props, never `navigation`.
  assert.ok(!('navigation' in props));
  let scrollHandled = true;
  const deps: TabPressDeps = {
    emitter: props.emitter,
    navigateToTab: props.navigateToTab,
    replaceWithProfile: () => log.push('replace:/(tabs)/profile'),
    requestScrollToTop: (key) => (log.push(`scrollToTop:${key}`), scrollHandled),
    requestTabReselect: (key) => void log.push(`reselect:${key}`),
    haptic: () => log.push('haptic'),
  };
  const focusedName = () => state.routes[state.index].name;
  // A press as AnimatedTabBar makes it: isFocused from the current state.
  const press = (name: string, pathname: string, fromDrag = false) => {
    const route = state.routes.find((r) => r.name === name) as TabPressRoute;
    return handleTabPress(deps, { route, featured: name === 'profile', isFocused: focusedName() === name, pathname, fromDrag });
  };
  return {
    props,
    deps,
    log,
    press,
    focusedName,
    listeners,
    dispatch,
    setScrollHandled: (v: boolean) => (scrollHandled = v),
    get state() {
      return state;
    },
  };
}

test('regression: a press works with the SDK 58 tabBar props (no navigation prop)', () => {
  const t = tabBar('profile');
  assert.equal(t.press('index', '/profile'), 'navigated'); // Feed
  assert.equal(t.focusedName(), 'index');
  assert.equal(t.press('dashboard', '/'), 'navigated'); // Dashboard
  assert.equal(t.focusedName(), 'dashboard');
});

test('regression: the old navigation.emit call fails against SDK 58 props, the new path does not', () => {
  const t = tabBar('profile');
  const { navigation } = t.props as unknown as { navigation?: { emit: (e: object) => unknown } };
  // Exactly the pre-fix line, against the props SDK 58 actually passes.
  assert.throws(() => navigation!.emit({ type: 'tabPress', target: 'index-key', canPreventDefault: true }), TypeError);
  assert.doesNotThrow(() => t.press('index', '/profile'));
});

test('an unfocused tab: haptic, then the tabPress event, then navigateToTab with the route key', () => {
  const t = tabBar('profile');
  t.press('dashboard', '/profile');
  assert.deepEqual(t.log, ['haptic', 'emit:tabPress:dashboard-key', 'navigateToTab:dashboard-key']);
});

test('navigating keeps the same tab routes: no duplicate tabs, no remount', () => {
  const t = tabBar('profile');
  const keys = t.state.routes.map((r) => r.key);
  for (const name of ['index', 'dashboard', 'index', 'messages', 'dashboard']) t.press(name, '/x');
  assert.deepEqual(t.state.routes.map((r) => r.key), keys);
  assert.equal(t.focusedName(), 'dashboard');
});

test('repeated presses on the same tab navigate once; later presses are reselects', () => {
  const t = tabBar('profile');
  const outcomes = [1, 2, 3, 4, 5].map(() => t.press('dashboard', '/dashboard'));
  assert.deepEqual(outcomes, ['navigated', 'none', 'none', 'none', 'none']);
  assert.equal(t.log.filter((l) => l.startsWith('navigateToTab')).length, 1);
  assert.equal(t.log.filter((l) => l === 'haptic').length, 5, 'haptic on every press');
  assert.equal(t.log.filter((l) => l.startsWith('emit:')).length, 5, 'tabPress on every press');
});

test('a prevented tabPress stops everything after the event', () => {
  const t = tabBar('profile');
  t.listeners.push((e) => e.target === 'dashboard-key' && e.preventDefault());
  assert.equal(t.press('dashboard', '/profile'), 'prevented');
  assert.equal(t.focusedName(), 'profile');
  assert.deepEqual(t.log, ['haptic', 'emit:tabPress:dashboard-key']);
});

test('Home reselected on Home scrolls the feed to the top; not from a drag, not on a pushed screen', () => {
  const t = tabBar('index');
  assert.equal(t.press('index', '/'), 'reselected_home');
  assert.ok(t.log.includes('reselect:home'));
  assert.equal(t.press('index', '/', true), 'none'); // a drag starting over Home
  assert.equal(t.press('index', '/post/1'), 'none'); // pathname is not Home's own screen
  assert.equal(t.log.filter((l) => l === 'reselect:home').length, 1);
  assert.ok(!t.log.some((l) => l.startsWith('navigateToTab')));
});

test('Messages reselected on the inbox scrolls it to the top; from another tab it navigates', () => {
  const t = tabBar('profile');
  assert.equal(t.press('messages', '/profile'), 'navigated');
  assert.equal(t.focusedName(), 'messages');
  assert.equal(t.press('messages', '/messages'), 'reselected_messages');
  assert.ok(t.log.includes('reselect:messages'));
  assert.equal(t.press('messages', '/messages', true), 'none'); // a drag starting over Messages
});

test('the featured (CacheCase) tab: scroll to top on the profile root, otherwise reset to the profile', () => {
  const t = tabBar('profile');
  assert.equal(t.press('profile', '/profile'), 'scrolled_to_top');
  assert.ok(!t.log.includes('replace:/(tabs)/profile'));
  t.setScrollHandled(false); // no mounted screen handled it
  assert.equal(t.press('profile', '/profile'), 'replaced_profile');
  assert.equal(t.press('profile', '/profile/settings'), 'replaced_profile'); // a screen pushed on top
  const other = tabBar('index');
  assert.equal(other.press('profile', '/'), 'replaced_profile'); // from another tab
  assert.ok(!other.log.some((l) => l.startsWith('navigateToTab')), 'featured never uses navigateToTab');
});

test('back behaviour is unchanged: going back from a tab returns to Feed (firstRoute)', () => {
  const t = tabBar('index');
  t.press('dashboard', '/');
  assert.equal(t.focusedName(), 'dashboard');
  t.dispatch(goBack());
  assert.equal(t.focusedName(), 'index');
});

test('without a haptic (Android) the press still works', () => {
  const t = tabBar('profile');
  const { haptic: _omit, ...noHaptic } = t.deps;
  const route = t.state.routes.find((r) => r.name === 'dashboard')!;
  assert.equal(handleTabPress(noHaptic, { route, featured: false, isFocused: false, pathname: '/profile' }), 'navigated');
  assert.ok(!t.log.includes('haptic'));
});

test('the tab bar uses the SDK 58 props and the shared handler, never `navigation`', () => {
  const src = readFileSync(new URL('../app/(tabs)/_layout.tsx', import.meta.url), 'utf8');
  assert.match(src, /import type \{ BottomTabBarProps \} from 'expo-router\/tabs';/);
  assert.match(src, /function AnimatedTabBar\(\{ state, descriptors, emitter, navigateToTab \}: BottomTabBarProps\)/);
  assert.match(src, /handleTabPress\(/);
  assert.doesNotMatch(src, /\bnavigation\.(emit|navigate|dispatch)\(/);
  // A tap and the drag/scrub gesture share one handler.
  assert.match(src, /const onPress = \(\) => selectRoute\(route, featured, isFocused\);/);
  assert.match(src, /selectRoute\(route, featured, isFocused, true\);/);
  // The four buttons, in order: Home | CacheCase | Messages | Dashboard.
  assert.match(src, /const HIDDEN_TABS = new Set\(\['search', 'notifications', 'collection'\]\);/);
  const order = ['name="index"', 'name="profile"', 'name="messages"', 'name="dashboard"'].map((n) => src.indexOf(n));
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), 'Tabs.Screen order');
});

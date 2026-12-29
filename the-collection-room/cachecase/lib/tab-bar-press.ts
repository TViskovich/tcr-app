// What a press on the bottom tab bar (app/(tabs)/_layout.tsx AnimatedTabBar)
// does. A tap and the drag/scrub gesture both come through here. Pure:
// everything it touches is passed in, so it is unit-tested without React
// Native (lib/tab-bar-press.test.ts).
//
// Expo Router 58 (SDK 58) changed what a custom `tabBar` receives. It is now
// { state, descriptors, emitter, navigateToTab, insets } (BottomTabBarProps
// from 'expo-router/tabs'), and the old `navigation` prop is gone. So the
// tabPress event goes through `emitter.emit` and switching tabs through
// `navigateToTab(route.key)`, the same two calls Expo Router's own
// BottomTabBar makes. navigateToTab looks the route up by key and navigates
// to its name and params, exactly what navigation.navigate(route.name,
// route.params) did before.

export type TabPressRoute = { key: string; name: string };

export type TabPressDeps = {
  // The tab bar props' emitter and navigateToTab (BottomTabBarProps).
  emitter: {
    emit(event: { type: 'tabPress'; target: string; canPreventDefault: true }): { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
  // The featured (center) tab always lands on the owner's own profile root.
  replaceWithProfile: () => void;
  // Scroll-to-top / reselect requests (lib/scroll-to-top). requestScrollToTop
  // reports whether a mounted screen handled it.
  requestScrollToTop: (key: 'profile') => boolean;
  requestTabReselect: (key: 'home' | 'messages') => void;
  // Light impact feedback; the layout passes one on iOS only.
  haptic?: () => void;
};

export type TabPress = {
  route: TabPressRoute;
  featured: boolean;
  isFocused: boolean;
  pathname: string;
  fromDrag?: boolean;
};

export type TabPressOutcome =
  | 'prevented' // a tabPress listener called preventDefault
  | 'scrolled_to_top' // featured tab reselected on the profile root
  | 'replaced_profile' // featured tab: reset to the owner's profile
  | 'navigated' // switched to another tab
  | 'reselected_home' // Home reselected on Home: scroll its feed to the top
  | 'reselected_messages' // Messages reselected on the inbox: scroll it to the top
  | 'none'; // focused tab pressed again with nothing to do

export function handleTabPress(deps: TabPressDeps, press: TabPress): TabPressOutcome {
  const { route, featured, isFocused, pathname, fromDrag = false } = press;
  deps.haptic?.();
  const event = deps.emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
  if (event.defaultPrevented) return 'prevented';
  if (featured) {
    // Already on the owner profile itself (not a screen pushed on top of it):
    // like tapping the status bar, scroll to top with no navigation and no
    // refetch. Falls through to the reset if no screen handled it.
    if (isFocused && pathname === '/profile' && deps.requestScrollToTop('profile')) return 'scrolled_to_top';
    deps.replaceWithProfile();
    return 'replaced_profile';
  }
  if (!isFocused) {
    deps.navigateToTab(route.key);
    return 'navigated';
  }
  // Home tapped while already on Home's own screen: Home scrolls its feed to
  // the top (app/(tabs)/index.tsx). Taps only: a drag that merely starts over
  // Home is on its way to another tab, not a reselect.
  if (!fromDrag && route.name === 'index' && pathname === '/') {
    deps.requestTabReselect('home');
    return 'reselected_home';
  }
  // Same for the Messages tab's inbox (app/(tabs)/messages.tsx).
  if (!fromDrag && route.name === 'messages' && pathname === '/messages') {
    deps.requestTabReselect('messages');
    return 'reselected_messages';
  }
  return 'none';
}

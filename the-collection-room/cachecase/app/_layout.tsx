import { DarkTheme, ThemeProvider, type Theme } from 'expo-router/react-navigation';
import { enableLegacyHeaderAppearance, Stack, usePathname, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { AccountStatusUnknown } from '@/components/account/account-status-unknown';
import { DeletionNoticeScreen } from '@/components/account/deletion-notice-screen';
import { AccountLifecycleProvider, useAccountLifecycle } from '@/lib/account-lifecycle';
import { BETA_FEATURES } from '@/lib/beta-features';
import { DEFAULT_LANDING, landingDue, nextLanding, type Landing } from '@/lib/default-landing';
import { AuthProvider, useAuth } from '@/lib/auth';
import { useUnreadMessages } from '@/hooks/use-unread-messages';
import { GlobalFloatingTabBar } from '@/components/navigation/global-floating-tab-bar';
import { MessageBadgeContext } from '@/lib/message-badge-context';
import { ONBOARDING_AVAILABLE } from '@/lib/onboarding/available';
import { useIntroGate } from '@/lib/onboarding/intro-gate';
import { introAllowed } from '@/lib/onboarding/intro-record';
import { FloatingBarAllowedProvider } from '@/lib/floating-tab-bar-layout';
import { TabVisibilityProvider } from '@/lib/tab-visibility-context';

export const unstable_settings = {
  anchor: '(tabs)',
};

// SDK 58 (Expo Router 58): on iOS 26+ a native header with no background of
// its own became a transparent Liquid Glass bar, with screen content running
// underneath it and the title colour left to the system. CacheCase's native
// headers rely on CACHECASE_NAV_THEME below (opaque PV2 panel, PV2 text) with
// content laid out below the header, as in SDK 57; without this, Settings,
// New Post, Saved, the admin screens and others drew their content under the
// status bar and back button. Must run before the root layout renders.
// Expo Router marks this deprecated for a future release; adopting the native
// header appearance screen by screen is the follow-up.
enableLegacyHeaderAppearance();

// CacheCase is always-dark — every PV2 token is a fixed dark value, with no
// light-mode counterpart anywhere in the app's own screen styling. Before
// this, the native Stack header (title/back/right-button chrome — used
// unmodified by screens like app/post/[id].tsx, which don't set headerShown:
// false) followed the DEVICE's own light/dark setting via useColorScheme(),
// completely independent of PV2 — a phone set to light mode got a white
// native header bar directly above this app's already-dark screen content.
// Built from React Navigation's own DarkTheme (not invented from scratch)
// with just its `colors` remapped onto the equivalent PV2 tokens, so native
// chrome (headers, and anything else that reads from navigation theme
// colors) matches the same palette the rest of the app already uses,
// unconditionally — not layering a second dark-theme system alongside PV2.
const CACHECASE_NAV_THEME: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: PV2.bg,
    card: PV2.panel,
    text: PV2.textPrimary,
    border: PV2.border,
    primary: PV2.accent,
  },
};

function RootLayoutNav() {
  const { session, loading, recoveryHold } = useAuth();
  const segments = useSegments();
  const pathname = usePathname();
  const router = useRouter();
  // One-time launch landing (lib/default-landing.ts), per account per launch
  // — so a session refresh, foregrounding or a later visit to the Feed never
  // redirects again.
  const [landing, setLanding] = useState<Landing>(null);

  const inAuthGroup = segments[0] === '(auth)';
  // Password recovery (lib/auth.tsx): a session created by verifying a
  // recovery code is HELD on the reset screen until the new password is
  // saved or the reset is cancelled — no tabs, no account screens (Delete
  // Account, Download My Data, Pending Deletion), whatever route is asked for
  // (back gesture, deep link, relaunch).
  const held = !!session && recoveryHold;
  const onResetScreen = inAuthGroup && (segments as string[])[1] === 'reset-password';
  // Account lifecycle (Dashboard Milestone 2): a collector whose account is
  // pending deletion — or being deleted — sees only the Pending Deletion
  // screen. The database already hides and freezes the account; this keeps
  // the app from showing an empty, failing version of itself.
  const { status: lifecycleStatus, deletionNotice } = useAccountLifecycle();
  const lifecycleChecking = !!session && lifecycleStatus === 'checking';
  // The state couldn't be confirmed and this device has never seen it:
  // don't show the app (it may be pending deletion) until it's known.
  const lifecycleUnknown = !!session && lifecycleStatus === 'unknown';
  const accountHidden = !!session && (lifecycleStatus === 'pending_deletion' || lifecycleStatus === 'deleting');
  const onPendingScreen = (segments as string[])[0] === 'account' && (segments as string[])[1] === 'pending';
  // Suspension (Phase 2B M3): a suspended collector sees only the Account
  // Suspended screen — and Delete Account, which it links to. The database
  // already hides the account and refuses its activity.
  const accountSuspended = !!session && lifecycleStatus === 'suspended';
  const onSuspendedScreen = (segments as string[])[0] === 'account' && (segments as string[])[1] === 'suspended';
  const onDeleteScreen = (segments as string[])[0] === 'account' && (segments as string[])[1] === 'delete';
  // Updated policies in effect and not yet acknowledged (20261205113000):
  // the server already holds the account (reads empty, writes refused); the
  // app shows only the acknowledgment screen — plus the policy readers it
  // links to and Delete Account — until the acknowledgment is recorded.
  const policyRequired = !!session && lifecycleStatus === 'policy_required';
  const onAcknowledgeScreen = (segments as string[])[0] === 'account' && (segments as string[])[1] === 'acknowledge';
  const onPolicyReader = (segments as string[])[0] === 'account' && (segments as string[])[1] === 'policy';
  // Introduction (app/onboarding.tsx): once per account, after a new
  // account's first sign-in — considered only once every check above has
  // passed (lib/onboarding/intro-record.ts introAllowed), so it can never get
  // ahead of recovery, deletion, suspension or a policy acknowledgment.
  // Never in a release build whose onboarding artwork isn't approved. The App
  // Guide (app/app-guide.tsx) is the Dashboard's replay of the same screens.
  const introEnabled = introAllowed({ signedIn: !!session, recoveryHold: held, lifecycle: lifecycleStatus });
  const intro = useIntroGate(session?.user, introEnabled);
  const onIntroScreen = (segments as string[])[0] === 'onboarding';
  const onGuideScreen = (segments as string[])[0] === 'app-guide';

  // The app itself is on screen: signed in, no recovery hold, no account
  // gate showing or pending. Decides the launch landing the first time this
  // is true for an account (React's adjust-state-while-rendering pattern).
  const userId = session?.user?.id ?? null;
  const appShown = !!session && !held && !inAuthGroup && !lifecycleChecking && !lifecycleUnknown && !accountHidden && !accountSuspended
    && !policyRequired && !onPendingScreen && !onSuspendedScreen && !onAcknowledgeScreen;
  const nextLandingState = nextLanding(landing, { userId, appShown, pathname });
  if (nextLandingState !== landing) setLanding(nextLandingState);
  const moveToLanding = landingDue(nextLandingState, userId, pathname);

  // Single authoritative unread-DM-message source for the whole
  // authenticated session — mounted here (above both <Stack> and
  // <GlobalFloatingTabBar>) so the Tabs-group badge and the floating bar's
  // own badge, rendered outside the tabs subtree, share one query/poll
  // lifecycle and one count instead of each owning a private instance.
  const { unreadCount, latestUnreadAt, refresh: refreshMessageBadge } = useUnreadMessages(accountHidden || accountSuspended || policyRequired || lifecycleUnknown || held ? undefined : session?.user?.id);
  const messageBadgeContextValue = useMemo(
    () => ({ unreadCount, latestUnreadAt, refreshMessageBadge }),
    [unreadCount, latestUnreadAt, refreshMessageBadge],
  );

  useEffect(() => {
    if (loading) return;
    if (!session) {
      if (!inAuthGroup) router.replace('/(auth)/login');
      return;
    }
    if (held) {
      if (!onResetScreen) {
        if (router.canDismiss()) router.dismissAll();
        router.replace('/(auth)/reset-password');
      }
      return;
    }
    if (lifecycleChecking || lifecycleUnknown) return;
    if (accountHidden) {
      // Every other route (back gesture, deep link, a stale tab) bounces
      // here. Emptying the stack first unmounts the app's screens, so none
      // of them keeps loading data underneath the Pending Deletion screen.
      if (!onPendingScreen) {
        if (router.canDismiss()) router.dismissAll();
        router.replace('/account/pending');
      }
      return;
    }
    if (accountSuspended) {
      // Same bounce as above; Delete Account stays reachable.
      if (!onSuspendedScreen && !onDeleteScreen) {
        if (router.canDismiss()) router.dismissAll();
        router.replace('/account/suspended');
      }
      return;
    }
    if (policyRequired) {
      if (!onAcknowledgeScreen && !onPolicyReader && !onDeleteScreen) {
        if (router.canDismiss()) router.dismissAll();
        router.replace('/account/acknowledge');
      }
      return;
    }
    if (intro === 'checking') return;
    if (intro === 'show') {
      if (!onIntroScreen) {
        if (router.canDismiss()) router.dismissAll();
        router.replace('/onboarding');
      }
      return;
    }
    // Finished or skipped (or not this account's to see): into the app, on
    // the default landing. The one-time launch move below acts only on the
    // Feed's path, never on /onboarding, so this exit names it itself.
    if (onIntroScreen) {
      router.replace(DEFAULT_LANDING);
      return;
    }
    if (inAuthGroup || onPendingScreen || onSuspendedScreen || onAcknowledgeScreen) router.replace(DEFAULT_LANDING);
    else if (moveToLanding) router.replace(DEFAULT_LANDING);
  }, [session, loading, moveToLanding, intro, onIntroScreen, held, onResetScreen, inAuthGroup, lifecycleChecking, lifecycleUnknown, accountHidden, onPendingScreen,
      accountSuspended, onSuspendedScreen, onDeleteScreen, policyRequired, onAcknowledgeScreen, onPolicyReader, router]);

  // The floating tab bars are part of the app only while the app itself is
  // shown. Also tells scrollable screens whether to reserve room for the bar
  // (lib/floating-tab-bar-layout.tsx) — e.g. Delete Account, reachable from
  // the Account Suspended screen, where no bar is shown.
  const floatingBarAllowed =
    !!session && !held && !inAuthGroup && !accountHidden && !accountSuspended && !policyRequired && !lifecycleChecking && !lifecycleUnknown && !onPendingScreen &&
    !onIntroScreen && !onGuideScreen && intro !== 'show';
  // Account confirmed active, introduction not yet decided (or about to be
  // opened): hold the app back so it doesn't paint for a frame first.
  const introPending = introEnabled && (intro === 'checking' || (intro === 'show' && !onIntroScreen));

  // Withhold the route tree until the initial session restore resolves —
  // otherwise (auth) or (tabs) can paint for a frame before the redirect
  // above runs. Plain view, not null: matches the native splash screen's
  // backgroundColor (app.json expo-splash-screen config) so there's no
  // color flash between splash and this holding frame.
  if (loading) {
    return <View style={{ flex: 1, backgroundColor: '#000000' }} />;
  }

  return (
    <ThemeProvider value={CACHECASE_NAV_THEME}>
      <TabVisibilityProvider>
        <FloatingBarAllowedProvider allowed={floatingBarAllowed}>
        <MessageBadgeContext.Provider value={messageBadgeContextValue}>
          <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            {/* CacheCase ID button (ItemActionBar) opens this as a slide-up
                modal instead of a normal push — the same route/component,
                app/registry/[id].tsx, still owns its own header/title via its
                own inline Stack.Screen options; this only attaches the
                presentation transition. */}
            {/* Release scope (lib/beta-features.ts): routes of a feature
                switched off are removed from the navigator, so neither
                in-app navigation nor a typed/opened URL can reach them
                (Expo Router falls back to the anchor). Their screens and
                backend are untouched; flip the flag to bring them back. */}
            <Stack.Protected guard={BETA_FEATURES.registry}>
              <Stack.Screen name="registry/[id]" options={{ presentation: 'modal' }} />
              <Stack.Screen name="registry-history/[id]" />
              <Stack.Screen name="claim-card/[id]" />
            </Stack.Protected>
            <Stack.Protected guard={BETA_FEATURES.transfers}>
              <Stack.Screen name="transactions/[userId]" />
            </Stack.Protected>
            <Stack.Protected guard={BETA_FEATURES.groupMessaging}>
              <Stack.Screen name="group-info/[id]" />
            </Stack.Protected>
            {/* Reply composer (Feed comment redesign) — same modal
                presentation treatment as registry/[id] above, but unlike
                that one headerShown is set statically here rather than via
                an inline Stack.Screen inside app/post-reply/[id].tsx: that
                screen renders its own custom "Cancel · Reply · Post" header,
                so the native header must never be shown at all, not shown-
                then-hidden. Setting it here means the navigator mounts the
                screen already knowing headerShown is false — dynamically
                flipping it post-mount (which is what the removed inline
                Stack.Screen was doing) forces a modal to remount its whole
                content to switch header configurations, discarding local
                state (React Navigation's own "Dynamically changing header's
                visibility in modals..." warning, confirmed reproduced
                before this fix). */}
            <Stack.Screen name="post-reply/[id]" options={{ presentation: 'modal', headerShown: false }} />
            {/* Quote composer — same modal, own-header treatment as the reply
                composer above (app/quote/[id].tsx). */}
            <Stack.Screen name="quote/[id]" options={{ presentation: 'modal', headerShown: false }} />
            {/* DM thread renders its own glass ConversationHeader — set
                statically (not via an inline Stack.Screen) so the native
                header never paints for a frame before being hidden. */}
            <Stack.Screen name="conversation/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="account/delete" options={{ headerShown: false }} />
            <Stack.Screen name="account/export" options={{ headerShown: false }} />
            <Stack.Screen name="account/password" options={{ headerShown: false }} />
            <Stack.Screen name="account/blocked" options={{ headerShown: false }} />
            <Stack.Screen name="account/legal" options={{ headerShown: false }} />
            <Stack.Screen name="account/policy/[document]" options={{ headerShown: false }} />
            <Stack.Screen name="account/pending" options={{ headerShown: false, gestureEnabled: false }} />
            <Stack.Screen name="account/suspended" options={{ headerShown: false, gestureEnabled: false }} />
            <Stack.Screen name="account/acknowledge" options={{ headerShown: false, gestureEnabled: false }} />
            {/* Onboarding — unreachable in a release build whose artwork isn't
                approved (lib/onboarding/available.ts). */}
            <Stack.Protected guard={ONBOARDING_AVAILABLE}>
              <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
              <Stack.Screen name="app-guide" options={{ headerShown: false }} />
            </Stack.Protected>
          </Stack>
          {floatingBarAllowed ? <GlobalFloatingTabBar /> : null}
          {/* Until the account's state is known, nothing of the app shows —
              a pending collector never sees it flash. */}
          {(lifecycleChecking && !held) || introPending ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} /> : null}
          {lifecycleUnknown && !held ? <AccountStatusUnknown /> : null}
          {/* While the launch move from the Feed to the default landing is
              due, the Feed doesn't flash for a frame before it. */}
          {moveToLanding ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} /> : null}
          {/* After a permanent deletion from this device, once signed out. */}
          {!session && deletionNotice ? <DeletionNoticeScreen notice={deletionNotice} /> : null}
        </MessageBadgeContext.Provider>
        </FloatingBarAllowedProvider>
      </TabVisibilityProvider>
      {/* "light" (not "auto") — always white/light status-bar content,
          matching CacheCase's always-dark screens regardless of the
          device's own system light/dark setting; "auto" was choosing
          based on device state, which could land on dark status-bar
          content (hard to see) against this app's dark backgrounds. */}
      <StatusBar style="light" />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <AccountLifecycleProvider>
          <RootLayoutNav />
        </AccountLifecycleProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

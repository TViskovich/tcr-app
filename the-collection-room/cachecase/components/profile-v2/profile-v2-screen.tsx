import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  type AlertButton,
  BackHandler,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';

import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { PostgrestError } from '@supabase/supabase-js';

import { FolderCoverWarmup } from '@/components/collection/folder-cover-warmup';
import { fetchUserPosts, removeOwnRepost, setRepostState, type FeedPost } from '@/components/feed/post-card';
import { RepostMenu } from '@/components/feed/repost-menu';
import { PrivateImageWarmup } from '@/components/images/private-image-warmup';
import { TransactionsList } from '@/components/transactions/transactions-list';
import { BackButton } from '@/components/ui/back-button';
import { CollectionAddMenu } from '@/components/collection/collection-add-menu';
import { CreateFolderModal } from '@/components/collection/create-folder-modal';
import { CreateMenu } from '@/components/create/create-menu';
import { ShareSheet } from '@/components/share/share-sheet';
import { useGrailsShareImage } from '@/components/share/grails-share-image';
import { IconSymbol } from '@/components/ui/icon-symbol';
import {
  getHeroCanvasPickerThemes,
  HERO_CANVAS_THEMES,
  resolveHeroCanvasTheme,
  type HeroCanvasThemeId,
} from '@/components/profile/hero-canvas-themes';
import { useAllItems, useFolders, type CollectionGridEntry } from '@/hooks/use-collection';
import {
  expectedRefIdForSlot,
  useGrailSlots,
  type ExpectedGrailSlot,
} from '@/hooks/use-grail-slots';
import { useProfile } from '@/hooks/use-profile';
import { type ProfileViewMode, useProfileViewMode } from '@/hooks/use-profile-view-mode';
import { type SavedCardEntry, useSavedGrails } from '@/hooks/use-saved';
import { useScrollResponsiveNavbar } from '@/hooks/use-scroll-responsive-navbar';
import { prefetchFolderHeaderCover, useSignedFolderCovers } from '@/hooks/use-signed-folder-covers';
import { prefetchItemDetailImages, useSignedItemImages } from '@/hooks/use-signed-item-images';
import { accountErrorMessage } from '@/lib/account-errors';
import { useAuth } from '@/lib/auth';
import { deletePost, repostPost, undoRepost } from '@/lib/posts';
import { COMPACT_IMAGE_TIER } from '@/lib/image-tiers';
import { itemImageCacheKey } from '@/lib/private-image-cache-key';
import { navigateToProfile } from '@/lib/profile-navigation';
import {
  fetchLockedProfileFields,
  isProfileFieldLockedError,
  keepLockedProfileFields,
  PROFILE_MODERATION_COPY,
  type ModeratedProfileField,
} from '@/lib/profile-moderation';
import {
  invalidateOwnProfileCache,
  peekOwnProfileCacheSync,
  writeOwnProfileCache,
} from '@/lib/own-profile-cache';
import {
  canPersistOwnProfile,
  currentOwnPostsGeneration,
  focusRefreshPlan,
  markOwnPostsSeen,
  ownPostsDirty,
  pullToRefreshEnabled,
  subscribeOwnPostsChanged,
  type PostsStatus,
} from '@/lib/own-profile-refresh';
import { resetSignedImageNegatives } from '@/lib/persisted-signed-url-cache';
import {
  deleteProfileImage,
  uploadAvatar,
  uploadHeroImage,
  type ProfileImageKind,
} from '@/lib/storage';
import { registerScrollToTop } from '@/lib/scroll-to-top';
import { tabRevealOffset } from '@/lib/profile-tab-reveal';
import {
  classifyStorageUploadFailure,
  ImageUploadFailure,
  prepareFailureAlert,
  PROFILE_PHOTO_RULES,
  uploadFailureAlert,
  UploadImagePrepareError,
} from '@/lib/upload-image-plan';
import { prepareImageForUpload } from '@/lib/upload-images';
import { clearPreviousShareImages } from '@/lib/share/share-image';
import { shareElsewhere } from '@/lib/share/share-target';
import { supabase } from '@/lib/supabase';
import { recordRecentProfile } from '@/lib/recent-profiles';
import { BLOCK_COPY, blockCollector, getBlockStatus, subscribeBlockChanges, unblockCollector } from '@/lib/user-blocks';
import { peekVisitedProfile, rememberVisitedProfile } from '@/lib/visited-profile-cache';
import { type SavedFolderOrder, withSavedFolderOrder } from '@/lib/folder-order';
import { saveFolderOrder, saveProfileItemMove } from '@/lib/profile-ordering';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';
import type { CollectionItem, Folder, GrailChooserTarget, GrailSlot, Profile } from '@/types';

import { GrailActionMenu } from './grail-action-menu';
import { GrailSlotChooser } from './grail-slot-chooser';
import { GrailsEffectPicker } from './grails-effect-picker';
import { getGrailsEffectTheme, resolveGrailsShowcaseEffect, type GrailsShowcaseEffect } from './grails-showcase-effects';
import { resolveProfileBannerVariant, type ProfileBannerVariant } from './profile-banner-variants';
import { resolveProfileLogoVariant, type ProfileLogoVariant } from './profile-logo-variants';
import { ProfileV2BannerPicker } from './profile-v2-banner-picker';
import { ProfileV2Collections } from './profile-v2-collections';
import { ProfileV2ExpandedDetails } from './profile-v2-expanded-details';
import { GrailImagesWarmup, ProfileV2Grid } from './profile-v2-grid';
import { ProfileV2HeroCanvas } from './profile-v2-hero-canvas';
import { ProfileV2Identity } from './profile-v2-identity';
import { ProfileV2IdentityCard } from './profile-v2-identity-card';
import { ProfileV2ItemsGrid } from './profile-v2-items-grid';
import { ProfileV2Posts } from './profile-v2-posts';
import { ProfileV2VisitorMenu } from './profile-v2-visitor-menu';
import { useReportFlow } from '@/components/moderation/report-sheet';
import { ProfileV2CollectionSearchSheet } from './profile-v2-collection-search-sheet';
import { ProfileV2ItemSearchSheet } from './profile-v2-item-search-sheet';
import { ProfileV2ReorderCollections, ProfileV2ReorderItems } from './profile-v2-reorder';
import { ProfileV2TaggedSearchSheet } from './profile-v2-tagged-search-sheet';
import { ProfileV2SectionPage } from './profile-v2-section-page';
import { ProfileV2Stats } from './profile-v2-stats';
import { ProfileV2TabRow, type ProfileV2Section } from './profile-v2-tab-row';
import { ProfileV2TagEditor, TAG_EDITOR_MAX_ITEMS, TAG_EDITOR_MAX_ITEM_LENGTH } from './profile-v2-tag-editor';
import { ProfileV2Tagged } from './profile-v2-tagged';
import { PV2 } from './profile-v2-theme';
import { BETA_FEATURES } from '@/lib/beta-features';

// The floating tab bar's gap above the bottom safe-area inset (BAR_BOTTOM_GAP
// in components/navigation/global-floating-tab-bar.tsx) — Edit Mode's
// auto-scroll treats the bar's top edge as the bottom of the visible area.
const FLOATING_NAV_BOTTOM_GAP = 4;
// Space below the page's last content, above the floating nav: the
// ScrollView's paddingBottom is TAB_BAR_HEIGHT + insets.bottom + this. A tab
// revealed on switch (lib/profile-tab-reveal.ts) ends the same distance
// above the nav as the page's own end does.
const CONTENT_END_CLEARANCE = 24;
// Items tab render window: items mounted per step, and how close (pt) to
// the end of the page scrolling must get before the next step mounts.
const ITEMS_WINDOW_STEP = 120;
const ITEMS_WINDOW_NEAR_END = 1500;

const DISPLAY_NAME_MAX_LENGTH = 18;
const TAGLINE_MAX_LENGTH = 80;
const LOCATION_MAX_LENGTH = 80;
// Deliberately small and fixed — "prefetch the first visible Collection
// preview row(s)", never "prefetch the whole collection". See the
// boundedPreviewItemUrls comment further down for how this is applied.
const PREVIEW_PREFETCH_LIMIT = 6;

// Owner-only action row (see ownerActionRow below). Its Settings button
// was removed (redundant with the profile options icon). TEMP (Profile V3
// cleanup pass) — the Saved bookmark shortcut stays hidden while it waits
// on a new home elsewhere in the redesigned layout; nothing behind it
// (route, handler, the icon's own JSX) was removed — flip this flag back to
// true to restore it exactly as it was. The row is owner-only — the public
// viewer's Back and Grails-bookmark controls live in the top action row
// above the identity card (publicBackRow), so there's no public-viewer
// branch for this flag to interact with.
const SHOW_OWNER_SAVED_ICON = false;

// How long the "Profile saved" confirmation stays up after an Edit Profile
// save.
const SAVED_NOTICE_MS = 2200;

// TEMP (Profile V3 cleanup pass) — the Edit Profile form's Hero Theme
// label + swatch picker are hidden from the rendered UI while this
// selector is reworked. Nothing behind it (selectedTheme state, the save
// path that persists it, hero_theme resolution for already-saved
// profiles) was removed — flip this back to true to restore the picker
// exactly as it was. Gating the JSX (rather than deleting it) rather than
// a spacer keeps sectionHeader's own marginTop the only gap above
// "Collector Preferences" when this is off, same as every other section
// boundary on this form.
const SHOW_HERO_THEME_PICKER = false;

// TEMP (Profile V3 cleanup pass) — the Edit Profile form's entire
// "Collector Preferences" section (Favorite Sports/Teams, Collecting
// Categories, Collector Tags — all four ProfileV2TagEditor rows) is
// hidden from the rendered UI while this section is reworked. Nothing
// behind it was touched: favoriteSports/favoriteTeams/
// collectingCategories/collectorTags state, their setters,
// findArraySectionIssue's save-time re-validation, and the save payload
// that persists them all still run exactly as before — an already-saved
// profile's preference values are untouched and still round-trip through
// Save. Flip this back to true to restore the section exactly as it was.
const SHOW_COLLECTOR_PREFERENCES = false;

// The one place the "tab row → tab content" gap is defined — matches the
// Grails→tab-row gap (ProfileV2HeroCanvas's gridStage paddingBottom 4 +
// ProfileV2TabRow's own row marginTop 2 = 6) so the tab row reads as a
// symmetric divider, gap-for-gap, between the shared showcase above it and
// whichever tab's content is below it. Both sides were brought in together
// from an initial, too-large 42/42 pass — still one shared, deliberately
// small value, not two independently-tuned numbers. Trimmed 26 → 10 → 6
// (default-load-fold pass, then a further nudge, both alongside the
// matching gridStage/TabRow change) — the Grails grid above is tall by
// design (9 trading-card-ratio cells) and untouched, but the old 26px gap
// on top of that, plus the floating nav's own clearance below, left the
// tab row partially hidden behind the nav on a typical phone's default
// (unscrolled) profile load. Previously this same conceptual gap was
// split across tabRowInner's paddingBottom and tabBodyWrap's marginTop,
// AND each tab body (ProfileV2Posts/ProfileV2Collections/
// ProfileV2ItemsGrid) added its own additional top margin on top of that
// — three different totals for three tabs. Posts/Collection/Items/Tagged
// must all rely on this single value alone for their starting offset;
// none of them should carry their own separate top margin/padding before
// their first element.
const TAB_CONTENT_TOP_GAP = 6;

// Deliberately does NOT use `new URL(...)` as the validator. React
// Native's actual global URL (node_modules/react-native/Libraries/Blob/URL.js,
// registered by Libraries/Core/setUpXHR.js) is a small regex-based shim,
// not a spec-compliant WHATWG implementation — its constructor never
// throws for malformed input when called without a `base` argument, so a
// try/catch-around-`new URL()` pattern is silently dead code on the actual
// app runtime (the same issue was found and fixed the same way in
// profile-v2-identity.tsx's getSafeWebsiteUrl). These two plain, fully
// anchored regexes replace it — deterministic, and their behavior is
// identical between Node (where they're easy to test) and Hermes (where
// the app actually runs), since both are just standard ECMAScript regex.
//
// WEBSITE_SCHEME_PATTERN detects whether input already has a real scheme.
// It requires "://" specifically (not just any "letters-then-colon"
// prefix) — matching only "letters-then-colon" would misclassify a bare
// "hostname:port" value like "example.com:8080" as if "example.com" were
// a custom URI scheme, which is exactly the bug an earlier version of
// this function had.
//
// WEBSITE_URL_PATTERN validates the final candidate end-to-end: required
// http/https scheme, then a host made of one-or-more characters that are
// never whitespace/"/"/":"/"?"/"#" (so "javascript:alert(1)",
// "not a valid url", and "https:// example.com" all fail here — an empty
// or space-containing or colon-containing "host" can't match), an
// optional :port (digits only), and optional /path, ?query, #hash. This
// is deliberately not full RFC 3986 URL validation — just enough
// structure to accept the shapes this field needs to accept and reject
// the ones it needs to reject.
const WEBSITE_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//;
const WEBSITE_URL_PATTERN = /^https?:\/\/[^\s/:?#]+(:\d+)?(\/[^\s?#]*)?(\?[^\s#]*)?(#\S*)?$/i;

type WebsiteNormalizeResult = { ok: true; value: string | null } | { ok: false; message: string };

function normalizeWebsiteInput(raw: string): WebsiteNormalizeResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };

  const hasScheme = WEBSITE_SCHEME_PATTERN.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  // A real (non-http/https) scheme was present before any https://
  // prepending happened — reject with the specific "wrong protocol"
  // message (ftp://, file://, etc.).
  if (hasScheme && !/^https?:\/\//i.test(candidate)) {
    return {
      ok: false,
      message: "Website must use http or https — links like javascript: or data: aren't allowed.",
    };
  }

  // Structural check — catches everything else: empty host ("https://"),
  // whitespace in the host ("https:// example.com", "not a valid url"
  // once https:// is prepended), a missing/garbled scheme ("://example.com"),
  // and any candidate that isn't cleanly scheme+host(+port)(+path)(+query)(+hash).
  if (!WEBSITE_URL_PATTERN.test(candidate)) {
    return {
      ok: false,
      message: 'Website must be a valid URL, like cachecase.app or https://cachecase.app.',
    };
  }

  // Stores the trimmed/scheme-prepended candidate itself, not a
  // re-serialized/re-cased version — only trim + conditional https://
  // prepending are the requested normalizations, nothing more.
  return { ok: true, value: candidate };
}

type ArraySection = {
  label: string;
  values: string[];
};

// Defensive re-validation of the four array fields at save time — the
// ProfileV2TagEditor already enforces these same limits at the point of
// entry (add is refused with its own Alert before it ever reaches state),
// so this should never actually trip in normal use. It exists as a second
// layer for the same reason RPCs in this codebase re-verify things the UI
// already gates.
function findArraySectionIssue(sections: ArraySection[]): string | null {
  for (const section of sections) {
    if (section.values.length > TAG_EDITOR_MAX_ITEMS) {
      return `${section.label} can have up to ${TAG_EDITOR_MAX_ITEMS} values.`;
    }
    for (const value of section.values) {
      if (value.length > TAG_EDITOR_MAX_ITEM_LENGTH) {
        return `${section.label} values must be ${TAG_EDITOR_MAX_ITEM_LENGTH} characters or fewer.`;
      }
    }
    const seen = new Set<string>();
    for (const value of section.values) {
      const key = value.toLowerCase();
      if (seen.has(key)) {
        return `${section.label} can't contain duplicate values.`;
      }
      seen.add(key);
    }
  }
  return null;
}

// Content-and-order comparison for the four preference arrays' dirty-state
// check — deliberately a plain index walk, never .sort()/.join() on either
// input (which would mutate a persisted array reference in place if it
// were ever called with one directly) and never a reference-identity (===)
// check on the arrays themselves, since a freshly-fetched `profile` after
// a mid-edit refresh() is a new array instance even when its contents are
// unchanged.
function arraysEqualOrdered(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

// The exact set of columns handleSave's profiles.update() writes. Used for
// BOTH the update payload and the response-loss reconciliation read below,
// so there is only ever one definition of "the intended state" to drift
// out of sync.
type IntendedProfileFields = Pick<
  Profile,
  | 'hero_display_name'
  | 'display_name'
  | 'bio'
  | 'tagline'
  | 'location'
  | 'website'
  | 'favorite_sports'
  | 'favorite_teams'
  | 'collecting_categories'
  | 'collector_tags'
  | 'avatar_url'
  | 'hero_image_url'
  | 'hero_theme'
  | 'banner_variant'
  | 'profile_logo_variant'
  | 'grails_showcase_effect'
>;

// True only if the row currently holds EXACTLY the state this save attempt
// intended to write, across every column the UPDATE touched — not just the
// image URLs. A text-only or remove-to-already-null edit gives the image
// columns zero signal on their own, so partial (image-only) comparison
// would misclassify most non-image saves; comparing the full payload is
// what actually proves commit vs. non-commit.
function intendedProfileMatchesRow(intended: IntendedProfileFields, row: IntendedProfileFields): boolean {
  return (
    intended.hero_display_name === row.hero_display_name &&
    intended.display_name === row.display_name &&
    intended.bio === row.bio &&
    intended.tagline === row.tagline &&
    intended.location === row.location &&
    intended.website === row.website &&
    intended.avatar_url === row.avatar_url &&
    intended.hero_image_url === row.hero_image_url &&
    intended.hero_theme === row.hero_theme &&
    intended.banner_variant === row.banner_variant &&
    intended.profile_logo_variant === row.profile_logo_variant &&
    intended.grails_showcase_effect === row.grails_showcase_effect &&
    arraysEqualOrdered(intended.favorite_sports, row.favorite_sports) &&
    arraysEqualOrdered(intended.favorite_teams, row.favorite_teams) &&
    arraysEqualOrdered(intended.collecting_categories, row.collecting_categories) &&
    arraysEqualOrdered(intended.collector_tags, row.collector_tags)
  );
}

// notifications_follow_unique is a live, undocumented-in-migrations partial
// unique index on (user_id, actor_id) WHERE type = 'follow' — one row ever
// per (recipient, follower) pair, not one row per follow event, so a
// re-follow after an earlier unfollow needs the existing row refreshed
// (fresh created_at, read reset to false), not a second insert.
//
// A prior client-side attempt did this as insert-then-on-23505-delete-then-
// reinsert, but that can't work under RLS: the actor's own session can
// never SELECT the recipient's notification row (notifications_select_own
// is USING (user_id = auth.uid())), so PostgREST's row-visibility-gated
// DELETE silently affects zero rows and the replacement insert hits the
// same 23505 again. The refresh has to happen server-side, where it isn't
// constrained by the actor's own SELECT visibility — see
// create_or_refresh_follow_notification in supabase/migrations/
// 20260822120000_create_or_refresh_follow_notification_rpc.sql. That
// function is SECURITY DEFINER, derives the actor exclusively from its own
// internal auth.uid() (never a client-supplied id), and only ever writes
// the one row shaped (user_id = followedUserId, actor_id = caller, type =
// 'follow') — no broader RLS or index change involved.
async function createFollowNotification(followedUserId: string): Promise<void> {
  const { error } = await supabase.rpc('create_or_refresh_follow_notification', {
    p_followed_user_id: followedUserId,
  });
  if (error) {
    console.error('[createFollowNotification] RPC failed:', error.message);
  }
}

type Props = {
  // The profile being VIEWED — the signed-in user's own id when opened
  // from app/(tabs)/profile.tsx, or another user's resolved id when
  // opened from app/user/[username].tsx. Every data hook below is keyed
  // off this, never off the viewer's session directly.
  userId: string;
};

// The single shared profile screen — same visuals/structure whether it's
// your own profile (app/(tabs)/profile.tsx) or someone else's
// (app/user/[username].tsx resolves their username to a userId and
// renders this directly). isOwnProfile is derived here, not passed in,
// so it can never disagree with the actual signed-in session.
export function ProfileV2Screen({ userId }: Props) {
  const { session } = useAuth();
  const currentUserId = session?.user?.id;
  // Same identity the signed-image hooks below already key their own
  // caches by — reused here only to build each warmed image's stable
  // expo-image cacheKey (Phase 2/3 of the private-image caching upgrade —
  // see lib/private-image-cache-key.ts). Never a second identity concept.
  const identity = currentUserId ?? 'anon';
  const isOwnProfile = currentUserId === userId;
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // Startup-performance cache (lib/own-profile-cache.ts) — OWN profile
  // only, never a visitor's. peekOwnProfileCacheSync is a synchronous
  // memory-mirror read (warmed as early as a session is known — see
  // lib/auth.tsx — well before this screen could mount), read once here so
  // every hook below can seed from the SAME snapshot rather than each
  // hitting the mirror independently at a potentially different moment.
  // Supabase stays authoritative: each hook's own load()/refresh() below is
  // completely unchanged and still runs and still overwrites this seed —
  // this only changes what the very first render already shows. Read once,
  // via useState's lazy initializer, not on every render — a later mirror
  // write (e.g. this same screen's own cache-write effect below) must not
  // retroactively change what "the seed" was for this mount.
  // Someone else's profile instead seeds from this session's in-memory
  // snapshot of it (lib/visited-profile-cache.ts), if the viewer already
  // loaded it — never fresh, so the focus refresh below always revalidates
  // it; it only replaces a cold spinner-first load with the last view.
  const [ownCacheEntry] = useState(() => {
    if (isOwnProfile) return peekOwnProfileCacheSync(userId);
    const visited = peekVisitedProfile(identity, userId);
    return visited ? { payload: visited, fresh: false } : null;
  });
  const ownProfileSeed = ownCacheEntry?.payload ?? null;
  // Whether the seed was fresh (< OWN_PROFILE_CACHE_FRESHNESS_MS old) AT
  // MOUNT — this is what gates the one-shot skipInitialLoad passed to each
  // hook below (each hook only ever consults its own skipInitialLoad value
  // once, at its own first mount effect — see each hook's own comment).
  const ownProfileSeedFresh = ownCacheEntry?.fresh ?? false;
  // True once any of the five own-profile pipelines below has ACTUALLY run
  // a real network load in this mount — starts true when there was no
  // fresh seed (so the very first settle, from a real load, is correctly
  // persisted, exactly like before this pass), and false when a fresh seed
  // let every pipeline skip its initial load — in that case nothing has
  // ever really been fetched yet, so the cache-write effect below must NOT
  // persist yet (that would just be re-writing what hydration already
  // handed it — the exact "do not rewrite just because cached state was
  // hydrated" rule this pass adds). Flipped to true the moment a real
  // refresh is actually triggered (the useFocusEffect's non-skip branch,
  // or an explicit in-screen mutation like handleEditProfileSave/grail
  // actions below).
  const hasRealSettleOccurredRef = useRef(!ownProfileSeedFresh);
  // Freshness is read straight from lib/own-profile-cache.ts's own memory
  // mirror (peekOwnProfileCacheSync) on EVERY focus, not a screen-local
  // timestamp — deliberately, because Profile is a Tabs screen that stays
  // mounted across tab switches (never remounts on blur/refocus). A
  // mutation made on a DIFFERENT screen (add/edit/delete/move an item,
  // folder changes, grail add via the picker route, create/delete a post)
  // calls invalidateOwnProfileCache from that other screen's own component
  // tree — it has no way to reach back into this already-mounted screen
  // instance's local state, but it DOES update the shared module mirror
  // directly. Consulting that same mirror here is what makes an external
  // invalidation actually visible on the next focus, instead of only ever
  // being caught by this screen's own writes (which is all a screen-local
  // ref could ever see).
  function isOwnProfileCacheStillFresh(): boolean {
    if (!isOwnProfile) return false;
    return peekOwnProfileCacheSync(userId)?.fresh ?? false;
  }

  const { profile, stats, loading, refresh, adjustFollowerCount } = useProfile(
    userId,
    ownProfileSeed && { profile: ownProfileSeed.profile, stats: ownProfileSeed.stats },
    ownProfileSeedFresh,
  );
  const {
    slots: grailSlots,
    loading: grailSlotsLoading,
    error: grailSlotsError,
    refresh: refreshGrailSlots,
    reorder: reorderGrailSlots,
    removeSlot: removeGrailSlotOptimistic,
  } = useGrailSlots(userId, ownProfileSeed?.grailSlots, ownProfileSeedFresh);
  // Explicit chooser intent, not a bare slotIndex — an 'add' can never
  // silently become a 'replace' (or vice versa) if the target slot's
  // occupancy changes while the chooser/picker is open. expectedSlotId/
  // expectedEntryType/expectedRefId (replace only) are re-verified by
  // replaceGrailSlot in one conditional UPDATE immediately before it
  // writes — this state just carries what was true when Replace was
  // chosen.
  const [grailChooserTarget, setGrailChooserTarget] = useState<GrailChooserTarget | null>(null);
  // Owner-only "+" at the bottom of the Collection tab (see
  // ProfileV2Collections' onCreateFolderPress) — opens the SAME
  // CreateFolderModal app/(tabs)/collection.tsx and app/collection/
  // [folderId].tsx already use for root-level folder creation, rendered
  // inline on this screen instead of navigating away (unlike the existing
  // onCreatePress below, which still navigates to the old Collection page
  // and is left untouched).
  const [showCreateFolderModal, setShowCreateFolderModal] = useState(false);
  // Long-pressing the tab row's Collection pill, by context:
  // - Own profile: the same Add menu (Add Item / Add Collection) as the
  //   Collections screen's "+ Add". Add Collection reuses this screen's own
  //   CreateFolderModal (root level, refreshes folders on create); Add Item
  //   opens Add Item in the same no-folder preview mode that "+ Add" → Add
  //   Item does (app/(tabs)/collection.tsx's addItemPreview) — never picks a
  //   folder. A Search Collections field sits above those two options
  //   (CollectionAddMenu's `search`); it only focuses when tapped.
  // - Another collector's profile: Search Collections
  //   (ProfileV2CollectionSearchSheet) — never any creation action.
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showCollectionSearch, setShowCollectionSearch] = useState(false);
  function handleCollectionLongPress() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (isOwnProfile) setShowAddMenu(true);
    else setShowCollectionSearch(true);
  }
  // Own profile only: long-pressing the Posts pill (while Posts is active)
  // opens the same Create Post menu as Home → Stack's "+" — the existing
  // CreateMenu component, which owns its actions and navigation.
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  function handlePostsLongPress() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setShowCreateMenu(true);
  }
  // Owner and visitor alike: long-pressing the Items pill (while Items is
  // active) opens Search Items over this profile's Items tab rows
  // (allItems). A result opens the normal Item Detail screen
  // (handleGrailItemPress — the Items grid's own tap), which decides the
  // signed-in viewer's actions from ownership and RLS.
  const [showItemSearch, setShowItemSearch] = useState(false);
  // Grid View / List View for the Collection and Items tabs — the signed-in
  // viewer's own preference per tab (device-local), applied on every
  // profile they view. A "List View" switch (on = List View) in the same
  // long-press menus: the owner's Add menu, a visitor's Search Collections,
  // and Search Items. It always shows the saved preference, and flipping it
  // re-lays the tab out immediately, behind the still-open menu.
  const [collectionsView, setCollectionsView] = useProfileViewMode(currentUserId, 'collections');
  const [itemsView, setItemsView] = useProfileViewMode(currentUserId, 'items');
  function listViewSwitch(mode: ProfileViewMode, setMode: (next: ProfileViewMode) => void) {
    return {
      icon: 'list.bullet' as const,
      label: 'List View',
      value: mode === 'list',
      onChange: (on: boolean) => setMode(on ? 'list' : 'grid'),
    };
  }
  function handleItemsLongPress() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setShowItemSearch(true);
  }
  // Own profile only: long-pressing the Tagged pill (while Tagged is
  // active) opens Search Tagged Items over exactly the bookmarked items the
  // Tagged tab is showing — ProfileV2Tagged hands them up (onCardsChange),
  // so there's no second query and no wider item set. A result opens what
  // tapping it in the Tagged grid opens (handleGrailItemPress). Another
  // collector's profile has no Tagged pill at all (bookmarks are private).
  const [taggedCards, setTaggedCards] = useState<SavedCardEntry[]>([]);
  const [showTaggedSearch, setShowTaggedSearch] = useState(false);
  function handleTaggedLongPress() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setShowTaggedSearch(true);
  }
  // Bookmarking a whole Grails showcase, not any single item — the same
  // saved_grails-backed hook already used by app/grails/[userId].tsx
  // (a route with no live entry point from normal browsing; this profile
  // screen is what a non-owner viewer actually lands on). null ownerId for
  // isOwnProfile mirrors that screen's own !isOwnGrails gate, so an owner
  // never gets a control to save their own showcase.
  const { isSaved: isGrailsSaved, saving: savingGrails, toggle: toggleGrailsSave } = useSavedGrails(
    !isOwnProfile ? userId : null,
    currentUserId,
  );
  // Someone else's private folders never load client-side at all — not
  // just hidden in the UI, per hooks/use-collection.ts's publicOnly.
  const {
    folders: loadedFolders,
    previewEntries,
    itemCounts,
    loading: foldersLoading,
    refresh: refreshFolders,
  } = useFolders(userId, {
    publicOnly: !isOwnProfile,
    // The owner's saved Collection-tab order (Edit Mode's Reorder
    // Collections), the same for the owner and for visitors.
    order: 'saved',
    seed:
      ownProfileSeed &&
      {
        folders: ownProfileSeed.folders,
        itemCounts: ownProfileSeed.folderItemCounts,
        previewItems: {},
        previewEntries: ownProfileSeed.folderPreviewEntries,
      },
    skipInitialLoad: ownProfileSeedFresh,
  });
  // Reorder Collections' last confirmed order (see lib/folder-order.ts):
  // shown as soon as a drop saves, and kept through Done until the next
  // folder load (which then has the same order) replaces the list it was
  // based on. Everything below reads `folders`, so Edit Mode, the normal
  // view and the own-profile cache all agree.
  const [savedFolderOrder, setSavedFolderOrder] = useState<SavedFolderOrder<Folder> | null>(null);
  const folders = useMemo(() => withSavedFolderOrder(loadedFolders, savedFolderOrder), [loadedFolders, savedFolderOrder]);
  // Profile V3's Items tab — flat, all-folders view of this profile's own
  // items (see ProfileV2ItemsGrid below). Same publicOnly convention as
  // useFolders just above, so a visitor never loads a private item
  // client-side either.
  const {
    items: allItems,
    loading: allItemsLoading,
    refresh: refreshAllItems,
  } = useAllItems(userId, {
    publicOnly: !isOwnProfile,
    seed: ownProfileSeed?.items,
    skipInitialLoad: ownProfileSeedFresh,
  });

  // Warms the Collection tab's signed image/cover URLs as soon as the
  // underlying preview data is available — regardless of which tab is
  // currently selected. Collections is now the default tab (see `section`
  // below), so this mostly overlaps HorizontalCardPreview's own request
  // (the hooks dedupe in-flight ids); it still matters whenever another tab
  // is showing, when HorizontalCardPreview (which calls these same two
  // hooks with the same ids) doesn't mount — and doesn't request anything —
  // until the user actually switches to Collection. Measured: the
  // signed-URL Edge Function round-trip alone was ~2.3s on a cold
  // invocation, so waiting for the tab switch to even START that request
  // made two small preview images feel like a fresh multi-second wait on
  // every open. Both hooks' caches are module-level and shared, so
  // this call's only purpose is populating that cache early — its own
  // return value is unused here; HorizontalCardPreview's later call (on
  // tab switch) reads the by-then-likely-already-resolved cache instead of
  // starting the request from scratch.
  const previewGridEntries = Object.values(previewEntries).flat();
  // Nested folder tiles render their first card (Folder.first_item_image_id
  // — see components/collection/nested-folder-tile-image.ts), so those ids
  // are warmed in this same batch too.
  const { urls: previewItemUrls, servedTiers: previewServedTiers } = useSignedItemImages(
    previewGridEntries.map((e) => (e.kind === 'item' ? e.item.primary_image_id : e.folder.first_item_image_id)),
    COMPACT_IMAGE_TIER,
  );
  // Same COMPACT tier HorizontalCardPreview requests, so this warms the exact
  // cache entries it will read.
  useSignedFolderCovers(
    previewGridEntries
      .filter((e): e is Extract<CollectionGridEntry, { kind: 'folder' }> => e.kind === 'folder')
      .map((e) => e.folder.id),
    COMPACT_IMAGE_TIER,
  );

  // Bounded warmup of the actual image bytes for whatever's likely to be
  // the FIRST visible Collection preview row(s) — deliberately capped, not
  // "warm every resolved preview URL," so this can never turn into
  // preloading a large collection just because its cover/preview URLs were
  // already warmed above. previewGridEntries is folder-by-folder in the
  // same order the Collection tab renders them, so the first
  // PREVIEW_PREFETCH_LIMIT item entries approximate "what's on screen
  // before any scrolling" without needing real viewport measurement.
  //
  // Phase 3: this used to be a plain Image.prefetch(url[]) call, but that
  // API has no cacheKey option in the installed expo-image version — it
  // would only ever populate a cache entry keyed by the URL itself, which
  // HorizontalCardPreview's own CollectionPreviewCard (Phase 2) no longer
  // reads from (it reads by stable cacheKey). Rendering PrivateImageWarmup
  // below with the same {uri, cacheKey} shape the real preview cards use
  // is what actually warms the bucket the Collection tab will hit.
  const boundedPreviewWarmupEntries = useMemo(
    () =>
      previewGridEntries
        .filter((e): e is Extract<CollectionGridEntry, { kind: 'item' }> => e.kind === 'item')
        .slice(0, PREVIEW_PREFETCH_LIMIT)
        .flatMap((e) => {
          const imageId = e.item.primary_image_id;
          const uri = imageId ? previewItemUrls.get(imageId) : undefined;
          if (!imageId || !uri) return [];
          return [
            { id: imageId, uri, cacheKey: itemImageCacheKey(identity, imageId, COMPACT_IMAGE_TIER, previewServedTiers) },
          ];
        }),
    [previewGridEntries, previewItemUrls, previewServedTiers, identity],
  );

  const { onScroll: navbarOnScroll, scrollEventThrottle } = useScrollResponsiveNavbar();
  // The one outer scroll container for this whole screen (identity card,
  // Grails grid, sticky tab row, and every tab's body all scroll inside
  // this single ScrollView — see the render below) — ref'd only so the
  // focus-lifecycle effect further down can reset its position back to
  // top on blur. Not used for anything else (navbarOnScroll above is a
  // separate onScroll handler, not this ref).
  const scrollRef = useRef<ScrollView>(null);

  // This profile's post history for the "posts" section — chronological
  // (posts.created_at DESC), scoped to the profile being viewed
  // (`userId`), not the viewer. currentUserId is passed separately only
  // for like-state/ownership within each post — see fetchUserPosts.
  const [profilePosts, setProfilePosts] = useState<FeedPost[]>(() => ownProfileSeed?.posts ?? []);
  // Distinct from "profilePosts.length === 0" — fetchUserPosts now throws
  // on a genuine query failure (it used to silently swallow it), which
  // must never be presented identically to "this user has no posts."
  const [profilePostsError, setProfilePostsError] = useState<string | null>(null);
  // P2.3 (B8a): where the posts list stands. Only 'ok' (a successful fetch,
  // or a fresh cache seed) lets the own-profile cache be persisted — see
  // canPersistOwnProfile (lib/own-profile-refresh.ts).
  const [postsStatus, setPostsStatus] = useState<PostsStatus>(() => (ownProfileSeedFresh ? 'ok' : 'idle'));
  const isFocusedRef = useRef(false);
  // An in-flight fetchUserPosts request left running past the point this
  // screen loses focus (tab switch) or userId/currentUserId changes can
  // have its underlying XHR connection torn down by the native networking
  // layer and crash with whatwg-fetch's status-0 RangeError — see
  // hooks/use-profile.ts for the full mechanism writeup. Aborted in the
  // useFocusEffect cleanup below.
  const postsControllerRef = useRef<AbortController | null>(null);
  const refreshPosts = useCallback(async () => {
    postsControllerRef.current?.abort();
    const controller = new AbortController();
    postsControllerRef.current = controller;
    // Captured at the START: a post created after this fetch began is not
    // in its result, so it must stay pending (lib/own-profile-refresh.ts).
    const generation = currentOwnPostsGeneration();

    setProfilePostsError(null);
    setPostsStatus('loading');
    try {
      const nextPosts = await fetchUserPosts(userId, controller.signal, currentUserId);
      if (postsControllerRef.current !== controller || controller.signal.aborted) return;
      setProfilePosts(nextPosts);
      setPostsStatus('ok');
      if (currentUserId === userId) markOwnPostsSeen(generation);
    } catch (e) {
      if (controller.signal.aborted || postsControllerRef.current !== controller) return;
      console.error('[refreshPosts] failed:', e);
      setPostsStatus('error');
      setProfilePostsError(e instanceof Error ? e.message : 'Failed to load posts.');
      // Preserve any posts already loaded rather than clearing them.
    } finally {
      if (postsControllerRef.current === controller) {
        postsControllerRef.current = null;
      }
    }
  }, [userId, currentUserId]);

  // Profile V3 shell: the new ProfileV2TabRow's four pills are posts/
  // collections/items/tagged — 'cachecase' (the old default) has no pill in
  // that row anymore; 'collections' is the default/first-selected tab.
  // Persists the own-profile cache once every underlying piece has settled
  // (no full network load or background refresh currently in flight) AND
  // that settle came from a REAL fetch, not just this mount's own fresh-
  // cache hydration (hasRealSettleOccurredRef — see its own comment above:
  // without this guard, a fresh-cache mount would re-persist the exact same
  // hydrated snapshot on its very first render, which is not "fresh
  // server-backed state" and must not count as a legitimate cache write).
  // writeOwnProfileCache stamps a fresh cachedAt into the shared module
  // mirror synchronously (before this effect's own call even returns —
  // see that function's own comment), which is what makes the NEXT
  // isOwnProfileCacheStillFresh() check (the focus effect below, which
  // reads that same mirror) agree with a freshly-persisted cache instead
  // of an earlier, now-stale timestamp. Own profile only; never runs for a
  // visitor's profile.
  useEffect(() => {
    // P2.3 (B8a, D1): never while the posts fetch is pending, aborted or
    // failed — that used to stamp the OLD posts list as fresh.
    if (
      !profile ||
      !canPersistOwnProfile({
        isOwnProfile,
        hasProfile: !!profile,
        anyLoading: loading || grailSlotsLoading || foldersLoading || allItemsLoading,
        realSettle: hasRealSettleOccurredRef.current,
        postsStatus,
      })
    ) {
      return;
    }
    writeOwnProfileCache(userId, {
      profile,
      stats,
      grailSlots,
      folders,
      folderItemCounts: itemCounts,
      folderPreviewEntries: previewEntries,
      items: allItems,
      posts: profilePosts,
    });
  }, [
    isOwnProfile,
    userId,
    profile,
    stats,
    loading,
    grailSlots,
    grailSlotsLoading,
    folders,
    itemCounts,
    previewEntries,
    foldersLoading,
    allItems,
    allItemsLoading,
    profilePosts,
    postsStatus,
  ]);

  // Find User's "Recent" list (lib/recent-profiles.ts): someone else's
  // profile counts as visited once it has actually loaded — with its
  // current username/display name and public avatar — for the signed-in
  // viewer only.
  const recentDisplayName = profile ? profile.hero_display_name || profile.display_name || null : null;
  useEffect(() => {
    if (isOwnProfile || !currentUserId || !profile || profile.id !== userId) return;
    void recordRecentProfile(currentUserId, {
      id: profile.id,
      username: profile.username,
      displayName: recentDisplayName,
      avatarUrl: profile.avatar_url ?? null,
    });
  }, [isOwnProfile, currentUserId, userId, profile, recentDisplayName]);

  // Visitor counterpart of the effect above: remembers the last fully
  // settled view of someone else's profile in memory only (see
  // lib/visited-profile-cache.ts), for this viewer, so opening it again this
  // session starts from it. Same "every pipeline settled" gate.
  useEffect(() => {
    if (isOwnProfile || !profile) return;
    if (loading || grailSlotsLoading || foldersLoading || allItemsLoading) return;
    rememberVisitedProfile(identity, userId, {
      profile,
      stats,
      grailSlots,
      folders,
      folderItemCounts: itemCounts,
      folderPreviewEntries: previewEntries,
      items: allItems,
      posts: profilePosts,
    });
  }, [
    isOwnProfile,
    identity,
    userId,
    profile,
    stats,
    loading,
    grailSlots,
    grailSlotsLoading,
    folders,
    itemCounts,
    previewEntries,
    foldersLoading,
    allItems,
    allItemsLoading,
    profilePosts,
  ]);

  // Collections is the default tab (first in ProfileV2TabRow's order).
  const [section, setSection] = useState<ProfileV2Section>('collections');
  // Tab bodies that stay mounted (hidden) once visited, so switching back is
  // instant: no remount means no re-resolving signed URLs (which, past their
  // 5-minute lifetime, used to drop every tile back to a blank placeholder
  // until re-signed) and no image re-decode/fade-in. Only for tabs that
  // render this screen's own resident data (posts/folders/allItems, loaded
  // and refreshed by the hooks above regardless of tab) — 'tagged' keeps
  // remounting, and also reloads on focus (ProfileV2Tagged / useSavedAll),
  // so un-bookmarks and visibility changes show up on return. Scoped to the userId it was recorded for: a
  // different profile starts over with just its current tab mounted, so no
  // hidden tab from the previous profile survives.
  const [visitedSections, setVisitedSections] = useState<{
    userId: string;
    sections: ReadonlySet<ProfileV2Section>;
  }>(() => ({ userId, sections: new Set<ProfileV2Section>(['collections']) }));

  // Tagged is your own bookmarks — it doesn't exist on anyone else's
  // profile (the tab row hides its pill, and its body never renders there).
  // If this screen instance ends up showing someone else's profile while
  // Tagged was selected (or the session changes), fall back to Collections (the default) so no
  // tab is left selected without a pill. Adjusted during render (React's
  // "adjusting state when a prop changes" pattern), not in an effect, so a
  // frame with no selected tab is never committed.
  const showTaggedTab = isOwnProfile && !!currentUserId;
  if (section === 'tagged' && !showTaggedTab) setSection('collections');

  function handleSectionChange(next: ProfileV2Section) {
    if (next !== section) {
      clampAfterSectionChangeRef.current = true;
      revealAfterSectionChangeRef.current = true;
      if (next === 'tagged') setTaggedEmptyState(false);
      exitReorder(); // Edit Mode belongs to the tab it was opened on
    }
    setSection(next);
    setVisitedSections((prev) => {
      if (prev.userId === userId && prev.sections.has(next)) return prev;
      const sections = new Set<ProfileV2Section>(prev.userId === userId ? prev.sections : []);
      sections.add(next);
      return { userId, sections };
    });
  }

  // Render a resident tab's body at all: it's active, or it was visited on
  // this same profile. isSectionHidden then hides (display: 'none') the
  // mounted-but-inactive ones.
  const isSectionMounted = (s: ProfileV2Section) =>
    s === section || (visitedSections.userId === userId && visitedSections.sections.has(s));
  // Every tab's body is its own real height (no shared floor — see
  // ProfileV2SectionPage below), so switching from a long tab scrolled far
  // down to a shorter one can leave the offset past the new end. The next
  // content-size change after a switch (the new tab's layout) clamps it to
  // the new bottom — once, only after a switch, so it never fights the
  // user or iOS's keyboard inset in edit mode.
  const scrollYRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const clampAfterSectionChangeRef = useRef(false);
  function clampScrollToContent(contentHeight: number) {
    if (!clampAfterSectionChangeRef.current) return;
    clampAfterSectionChangeRef.current = false;
    const maxY = Math.max(0, contentHeight - viewportHeightRef.current);
    if (scrollYRef.current > maxY + 1) scrollRef.current?.scrollTo({ y: maxY, animated: false });
  }

  // Tab reveal: the showcase above the tab row (identity card + Grails) is
  // about a screen tall, so an unscrolled profile's tab body starts below
  // the floating nav, and a switch only swaps the body. After a switch to a
  // tab showing its empty state ("No tagged items yet", "No items yet" +
  // Add First Item) or its load error, that body is scrolled into view by
  // the least distance (lib/profile-tab-reveal.ts). A tab with content is
  // never moved — browsing populated grids behaves exactly as before. Stays
  // armed while the body settles (a loading skeleton turning into the empty
  // state, the Grails above loading in) until the collector scrolls,
  // switches again, leaves the screen, or starts editing.
  const revealAfterSectionChangeRef = useRef(false);
  // Reduce Motion: the reveal jumps instead of animating.
  const reduceMotion = useReducedMotion();
  // Whether the active tab is showing its empty state (or load error) —
  // settled, not a loading placeholder (a skeleton grid, or a "No posts yet"
  // shown before the posts arrive). Only then is it revealed; the reveal
  // waits, armed, for it (see the effect below). Tagged reports its own; it
  // mounts fresh on every switch to it, loading.
  const [taggedEmptyState, setTaggedEmptyState] = useState(false);
  const activeSectionEmpty =
    section === 'posts'
      ? (postsStatus === 'ok' || postsStatus === 'error') && profilePosts.length === 0
      : section === 'collections'
        ? !foldersLoading && folders.length === 0
        : section === 'items'
          ? !allItemsLoading && allItems.length === 0
          : section === 'tagged'
            ? taggedEmptyState
            : false;
  const activeSectionEmptyRef = useRef(activeSectionEmpty);
  activeSectionEmptyRef.current = activeSectionEmpty;
  const tabBodyTopRef = useRef(0);
  const activeBodyRef = useRef<{ section: ProfileV2Section; y: number; height: number } | null>(null);
  const revealFrameRef = useRef<number | null>(null);
  function cancelTabReveal() {
    revealAfterSectionChangeRef.current = false;
    if (revealFrameRef.current !== null) cancelAnimationFrame(revealFrameRef.current);
    revealFrameRef.current = null;
  }
  // Layout and content-size events of one pass arrive together; act once,
  // on the next frame, with all of them in.
  function scheduleTabReveal() {
    if (!revealAfterSectionChangeRef.current || revealFrameRef.current !== null) return;
    revealFrameRef.current = requestAnimationFrame(() => {
      revealFrameRef.current = null;
      revealActiveSection();
    });
  }
  function revealActiveSection() {
    if (!revealAfterSectionChangeRef.current || editMode || reorder || !activeSectionEmptyRef.current) return;
    const body = activeBodyRef.current;
    if (!body || body.section !== section) return;
    const target = tabRevealOffset({
      scrollY: scrollYRef.current,
      viewportHeight: viewportHeightRef.current,
      contentHeight: contentHeightRef.current,
      bodyTop: tabBodyTopRef.current + body.y,
      bodyHeight: body.height,
      pinnedTop: tabRowHeightRef.current,
      navTop: windowHeight - insets.bottom - FLOATING_NAV_BOTTOM_GAP - TAB_BAR_HEIGHT - scrollViewTopRef.current,
      clearance: CONTENT_END_CLEARANCE - FLOATING_NAV_BOTTOM_GAP,
    });
    if (target !== null) scrollRef.current?.scrollTo({ y: target, animated: !reduceMotion });
  }
  // onLayout for each tab body's own wrapper — a hidden (display: 'none')
  // or newly mounted body lays out again when it becomes the active one, so
  // every switch reports the new body's real position and height.
  const tabBodyLayout = (s: ProfileV2Section) => (e: LayoutChangeEvent) => {
    if (s !== section) return;
    activeBodyRef.current = { section: s, y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height };
    scheduleTabReveal();
  };
  // The active tab settled on its empty state: reveal it now (its wrapper
  // may not lay out again if the placeholder was the same height).
  useEffect(() => {
    if (activeSectionEmpty) scheduleTabReveal();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scheduleTabReveal only reads refs
  }, [activeSectionEmpty]);

  // Grails Divider Glow only animates while the Grails are on screen: the
  // showcase (this ScrollView's first child, which holds them) has a bottom
  // edge; once the page scrolls past it the glow pauses. State changes only
  // when that line is crossed — never per scroll event.
  const showcaseBottomRef = useRef(Number.POSITIVE_INFINITY);
  const grailsOnScreenRef = useRef(true);
  const [grailsOnScreen, setGrailsOnScreen] = useState(true);
  function trackGrailsOnScreen(scrollY: number) {
    const onScreen = scrollY < showcaseBottomRef.current;
    if (onScreen === grailsOnScreenRef.current) return;
    grailsOnScreenRef.current = onScreen;
    setGrailsOnScreen(onScreen);
  }

  // ── Owner Edit Mode (drag-and-drop rearranging) ───────────────────────────
  // Long-pressing a collection or item entry on your own profile opens that
  // tab's Edit Mode (ProfileV2ReorderCollections / ProfileV2ReorderItems):
  // entries stop navigating, and long-press-and-drag rearranges them. Each
  // drop saves through the reorder RPCs (lib/profile-ordering.ts); Done
  // exits after any in-flight save. Never offered on someone else's
  // profile. Leaving the tab or the screen also exits; the tab's data is
  // then refreshed, so it shows the saved order from the server.
  const [reorder, setReorder] = useState<{ tab: 'collections' | 'items'; activeId: string } | null>(null);
  // An entry is lifted — the page stops scrolling so a vertical drag moves
  // the entry, not the profile (same as the Grails drag).
  const [reorderDragActive, setReorderDragActive] = useState(false);
  function enterReorder(tab: 'collections' | 'items', activeId: string) {
    if (!isOwnProfile) return;
    cancelTabReveal();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setReorder({ tab, activeId });
  }
  function exitReorder() {
    if (!reorder) return;
    const tab = reorder.tab;
    setReorder(null);
    setReorderDragActive(false);
    if (tab === 'collections') refreshFolders();
    else refreshAllItems();
  }
  const saveCollectionsOrder = useCallback(
    async (ids: string[]) => {
      // The list this order applies to; a load that lands meanwhile wins.
      const from = loadedFolders;
      const result = await saveFolderOrder(null, ids);
      if (result.ok) {
        setSavedFolderOrder({ ids, from });
        invalidateOwnProfileCache(userId);
      }
      return result;
    },
    [userId, loadedFolders],
  );
  const saveItemsOrder = useCallback(
    async (next: string[], previous: string[]) => {
      const result = await saveProfileItemMove(previous, next);
      if (result.ok) invalidateOwnProfileCache(userId);
      return result;
    },
    [userId],
  );
  // Items tab render window: how many items the grid/list (and Edit Mode)
  // mount and sign images for. Starts at one step and grows by a step each
  // time the page scrolls near its end, so a large profile never mounts or
  // signs every tile at once — while every row is still loaded (search,
  // Edit Mode's neighbours). Per profile: a different profile starts over.
  const [itemsWindow, setItemsWindow] = useState({ userId, limit: ITEMS_WINDOW_STEP });
  const itemsRenderLimit = itemsWindow.userId === userId ? itemsWindow.limit : ITEMS_WINDOW_STEP;
  function growItemsWindowNearEnd(scrollY: number) {
    if (section !== 'items' || itemsRenderLimit >= allItems.length) return;
    if (contentHeightRef.current - (scrollY + viewportHeightRef.current) > ITEMS_WINDOW_NEAR_END) return;
    // Grow once per render, however many scroll events arrive before it.
    setItemsWindow((prev) => {
      const current = prev.userId === userId ? prev.limit : ITEMS_WINDOW_STEP;
      return current === itemsRenderLimit ? { userId, limit: current + ITEMS_WINDOW_STEP } : prev;
    });
  }
  // List View edge auto-scroll: scrolls this screen's ScrollView within its
  // real range, and reports the visible content area — below the pinned tab
  // row, above the floating nav — in window coordinates.
  const { height: windowHeight } = useWindowDimensions();
  const contentHeightRef = useRef(0);
  const scrollViewTopRef = useRef(0);
  const tabRowHeightRef = useRef(0);
  const reorderAutoScroll = {
    scrollBy: (dy: number) => {
      const maxY = Math.max(0, contentHeightRef.current - viewportHeightRef.current);
      const next = Math.min(maxY, Math.max(0, scrollYRef.current + dy));
      const moved = next - scrollYRef.current;
      if (moved !== 0) {
        scrollRef.current?.scrollTo({ y: next, animated: false });
        scrollYRef.current = next;
      }
      return moved;
    },
    getEdges: () => ({
      top: scrollViewTopRef.current + tabRowHeightRef.current,
      bottom: windowHeight - insets.bottom - FLOATING_NAV_BOTTOM_GAP - TAB_BAR_HEIGHT,
    }),
  };

  // ProfileV2IdentityCard's expandable details panel (ProfileV2ExpandedDetails,
  // rendered directly beneath it) — a plain, ephemeral, per-screen-instance
  // toggle. Not persisted: collapses again on next visit, same as any other
  // "revealed" UI state (e.g. `editMode` below) in this screen. Forced back
  // to false on entering edit mode (see enterEdit) — while editing, the
  // canvas's own Cancel/Save row is the profile's one active control
  // surface, so a stale expanded Edit Profile/Follow/Message row underneath
  // it would be confusing and, for the owner's "Edit Profile" button
  // specifically, an active footgun (tapping it would re-run enterEdit and
  // silently discard any in-progress unsaved edit).
  const [detailsExpanded, setDetailsExpanded] = useState(false);

  // Defensive reset alongside the useFocusEffect cleanup below: if this
  // screen instance is ever reused for a different profile (e.g. router
  // navigation changes to setParams/replace on the same route instance
  // instead of always pushing a fresh one), detailsExpanded/scroll
  // position must not carry over from whichever profile was previously
  // viewed in it. scrollTo here (not just on blur) covers the same-
  // instance-different-userId case directly, since a blur/focus cycle
  // isn't guaranteed to happen in between.
  useEffect(() => {
    setDetailsExpanded(false);
    cancelTabReveal();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [userId]);

  // Lets the bottom nav's CacheCase (center) button scroll this screen to
  // the top when it's tapped while already on this tab — see
  // lib/scroll-to-top.ts. Registered only while focused.
  useFocusEffect(
    useCallback(
      () =>
        registerScrollToTop('profile', () => {
          cancelTabReveal();
          scrollRef.current?.scrollTo({ y: 0, animated: true });
        }),
      [],
    ),
  );

  // Screen-local, transient only (never persisted) — collapses again the
  // moment this screen loses focus, so returning to a profile (this one or
  // another) always starts collapsed. Switching Posts/Collection/Items/
  // Tagged via `section` doesn't blur this screen, so detailsExpanded is
  // untouched by that.
  useFocusEffect(
    useCallback(() => {
      return () => {
        setDetailsExpanded(false);
        cancelTabReveal();
      };
    }, []),
  );

  // Deliberately NOT reset on blur (unlike detailsExpanded above) — opening
  // a folder/item and hitting Back should return to this same scroll
  // position, not jump to top. The profile route stays mounted underneath
  // a pushed folder/item screen (same reason detailsExpanded's own
  // blur-reset above works the way it does), so simply not touching
  // scrollRef here is enough: React Native already preserves a mounted
  // ScrollView's native offset on its own. A genuinely different profile
  // (userId actually changes) still resets to top — see the `[userId]`
  // effect above, which isn't tied to focus/blur at all.

  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState({
    heroName: '',
    displayName: '',
    bio: '',
    tagline: '',
    location: '',
    website: '',
  });
  // Profile 2.0 collector-preference arrays — local draft only, exactly
  // like editForm above; never written to `profile` until a successful
  // Save, and re-initialized from the persisted profile every time edit
  // mode is (re-)entered.
  const [favoriteSports, setFavoriteSports] = useState<string[]>([]);
  const [favoriteTeams, setFavoriteTeams] = useState<string[]>([]);
  const [collectingCategories, setCollectingCategories] = useState<string[]>([]);
  const [collectorTags, setCollectorTags] = useState<string[]>([]);
  const [newAvatarUri, setNewAvatarUri] = useState<string | null>(null);
  // Explicit removal, distinct from "no new avatar selected" (newAvatarUri
  // stays null in both cases) — same three-state model already used for
  // banner below (newXUri = replacement picked, removeX = explicit
  // removal, neither set = unchanged).
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [newHeroUri, setNewHeroUri] = useState<string | null>(null);
  const [removeHero, setRemoveHero] = useState(false);
  // Placeholder only — always overwritten by enterEdit's own
  // setSelectedTheme(resolveHeroCanvasTheme(profile?.hero_theme)) before
  // edit mode is ever reachable/visible (owner-only, profile already
  // loaded by then), so this literal value never actually shows to a
  // user. Kept in sync with DEFAULT_HERO_CANVAS_THEME for consistency,
  // not because it's functionally reachable.
  const [selectedTheme, setSelectedTheme] = useState<HeroCanvasThemeId>('base');
  // Same placeholder-then-enterEdit pattern as selectedTheme above. null =
  // the original neon frame (a pre-banner profile that hasn't chosen yet).
  const [selectedBanner, setSelectedBanner] = useState<ProfileBannerVariant | null>(null);
  // Same pattern, for the card's CacheCase logo — drafted alongside the
  // banner (one combination picker) but stored independently. null = the
  // original wordmark (a pre-logo profile that hasn't chosen yet).
  const [selectedLogo, setSelectedLogo] = useState<ProfileLogoVariant | null>(null);
  // Edit-mode draft of the owner's Grails showcase effect (profiles.
  // grails_showcase_effect: Off / Animated Dividers / Static Outlines) —
  // previewed live on the Grails above while editing, saved with the rest of
  // the profile.
  const [selectedGrailsEffect, setSelectedGrailsEffect] = useState<GrailsShowcaseEffect>('off');
  // What the Grails show: the draft while editing, otherwise the saved choice.
  const grailsEffect = editMode ? selectedGrailsEffect : resolveGrailsShowcaseEffect(profile);
  const [saving, setSaving] = useState(false);
  // Synchronous re-entry lock for handleSave — `saving` (React state) only
  // reflects the UI's loading indicator and updates asynchronously, so two
  // fast taps can both fire handleSave() before disabled={saving} visually
  // updates. This ref is set the instant handleSave starts, before any
  // await, so a second call in the same tick is rejected immediately.
  const savingRef = useRef(false);
  // "Profile saved" confirmation after an Edit Profile save (see
  // handleEditProfileSave). Each save bumps the key, which restarts the
  // timer below; 0 = hidden. Failures keep using handleSave's own alerts.
  const [savedNoticeKey, setSavedNoticeKey] = useState(0);
  useEffect(() => {
    if (!savedNoticeKey) return;
    const timer = setTimeout(() => setSavedNoticeKey(0), SAVED_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [savedNoticeKey]);
  // Profile fields an admin has cleared and locked (lib/profile-moderation.ts).
  // Own profile only; the server enforces the lock — this just keeps the
  // editor from offering or sending a change it would refuse.
  const [lockedProfileFields, setLockedProfileFields] = useState<ReadonlySet<ModeratedProfileField>>(() => new Set());
  const refreshLockedProfileFields = useCallback(async () => {
    if (!isOwnProfile) return;
    setLockedProfileFields(await fetchLockedProfileFields());
  }, [isOwnProfile]);
  useEffect(() => {
    if (!isOwnProfile) return;
    let active = true;
    void fetchLockedProfileFields().then((locked) => {
      if (active) setLockedProfileFields(locked);
    });
    return () => {
      active = false;
    };
  }, [isOwnProfile, userId]);

  // Follow/message state — only ever meaningful (and only ever loaded)
  // when viewing someone else's profile.
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [msgLoading, setMsgLoading] = useState(false);

  useFocusEffect(
    useCallback(() => {
      // Own-profile freshness gate: when a fresh cache/settle already covers
      // this moment (< OWN_PROFILE_CACHE_FRESHNESS_MS old), this focus event
      // — including the very first one, immediately after mount, which is
      // exactly what would otherwise defeat each hook's own skipInitialLoad
      // one render later — skips every one of these five redundant
      // requests. Re-evaluated on EVERY focus (not a one-shot flag), so a
      // quick tab-away-and-back still skips, while a focus after the
      // window has elapsed — or after an in-screen mutation explicitly
      // reset lastSettledAtRef, see handleEditProfileSave's finishSuccess —
      // runs the normal full refresh. Always unconditional for a visitor's
      // profile (isOwnProfileCacheStillFresh is hard-false there).
      // P2.3 (B8a): a pending own-post change refreshes the posts even when
      // the cache is fresh (focusRefreshPlan, lib/own-profile-refresh.ts).
      isFocusedRef.current = true;
      const plan = focusRefreshPlan({
        isOwnProfile,
        cacheFresh: isOwnProfileCacheStillFresh(),
        postsDirty: isOwnProfile && ownPostsDirty(),
      });
      if (plan === 'full') {
        hasRealSettleOccurredRef.current = true;
        refresh();
        refreshGrailSlots();
        refreshFolders();
        refreshAllItems();
        refreshPosts();
      } else if (plan === 'posts') {
        hasRealSettleOccurredRef.current = true;
        refreshPosts();
      }
      return () => {
        isFocusedRef.current = false;
        // Only cancels the fetchUserPosts batch owned by postsControllerRef
        // — refresh/refreshGrailSlots/refreshFolders/refreshAllItems own
        // their own cancellation internally (see their respective hooks)
        // and are deliberately left untouched here.
        postsControllerRef.current?.abort();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refresh, refreshGrailSlots, refreshFolders, refreshAllItems, refreshPosts]),
  );

  // P2.3 (B8a, D6): a post created/deleted/reposted while this own profile is
  // ON SCREEN refreshes the list right away. While it is not focused the
  // change stays pending (ownPostsDirty) and the next focus refreshes — no
  // request is started for an unfocused screen (see postsControllerRef).
  useEffect(() => {
    if (!isOwnProfile) return;
    return subscribeOwnPostsChanged(() => {
      if (!isFocusedRef.current) return;
      hasRealSettleOccurredRef.current = true;
      refreshPosts();
    });
  }, [isOwnProfile, refreshPosts]);

  // P2.3 (B8a, D5): pull-to-refresh — a full reload that bypasses the
  // freshness gate, for any profile (own or visited).
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const onPullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    resetSignedImageNegatives();
    hasRealSettleOccurredRef.current = true;
    try {
      await Promise.allSettled([refresh(), refreshGrailSlots(), refreshFolders(), refreshAllItems(), refreshPosts()]);
    } finally {
      setPullRefreshing(false);
    }
  }, [refresh, refreshGrailSlots, refreshFolders, refreshAllItems, refreshPosts]);

  useFocusEffect(
    useCallback(() => {
      if (isOwnProfile || !currentUserId) return;
      supabase
        .from('follows')
        .select('follower_id')
        .eq('follower_id', currentUserId)
        .eq('following_id', userId)
        .maybeSingle()
        .then(({ data }) => setIsFollowing(!!data));
    }, [isOwnProfile, currentUserId, userId]),
  );

  async function toggleFollow() {
    if (!currentUserId || !userId || isOwnProfile || followLoading) return;
    setFollowLoading(true);
    try {
      if (isFollowing) {
        const { error } = await supabase
          .from('follows')
          .delete()
          .eq('follower_id', currentUserId)
          .eq('following_id', userId);
        if (error) {
          console.error('[toggleFollow] unfollow failed:', {
            follower_id: currentUserId,
            following_id: userId,
            code: error.code,
            message: error.message,
          });
          Alert.alert('Error', accountErrorMessage(error) ?? 'Unable to unfollow this user. Please try again.');
          return;
        }
        setIsFollowing(false);
        adjustFollowerCount(-1);
        // Unlike the rest of this screen's mutations, this one changes a
        // stat on the ACTOR's (currentUserId's) own profile, not on the
        // profile being viewed (`userId`, someone else's here — toggleFollow
        // is only ever reachable when !isOwnProfile). adjustFollowerCount
        // above already corrected the viewed profile's follower count
        // locally; this separately marks the signed-in user's own cached
        // "following" count stale so their own Profile screen (a different,
        // already-mounted instance) picks up the change on its next focus
        // instead of serving up to 45s of stale count.
        if (currentUserId) invalidateOwnProfileCache(currentUserId);
      } else {
        const { error } = await supabase
          .from('follows')
          .insert({ follower_id: currentUserId, following_id: userId });
        if (error) {
          console.error('[toggleFollow] follow failed:', {
            follower_id: currentUserId,
            following_id: userId,
            code: error.code,
            message: error.message,
          });
          Alert.alert('Error', accountErrorMessage(error) ?? 'Unable to follow this user. Please try again.');
          return;
        }
        setIsFollowing(true);
        adjustFollowerCount(1);
        // See the unfollow branch's own comment above for why this targets
        // currentUserId, not userId.
        if (currentUserId) invalidateOwnProfileCache(currentUserId);
        // Notification delivery is secondary to the follow mutation above,
        // which has already succeeded — never let a notification failure
        // surface as a failed follow.
        createFollowNotification(userId);
      }
    } finally {
      setFollowLoading(false);
    }
  }

  // ── Collector blocking (lib/user-blocks.ts) ─────────────────────────────
  // Only "did I block them?" is ever known here — never whether they blocked
  // the viewer (a profile hidden that way doesn't load at all; see
  // app/user/[username].tsx). null = not yet known.
  const [blockedByMe, setBlockedByMe] = useState<boolean | null>(null);
  const [blockBusy, setBlockBusy] = useState(false);
  // Content reporting (lib/content-reports.ts): this collector's profile.
  const report = useReportFlow(currentUserId);
  const blockBusyRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (isOwnProfile || !currentUserId || !userId) return;
      let cancelled = false;
      getBlockStatus(userId).then((result) => {
        if (!cancelled && result.ok) setBlockedByMe(result.value.blockedByMe);
      });
      return () => {
        cancelled = true;
      };
    }, [isOwnProfile, currentUserId, userId]),
  );

  // A block or unblock made elsewhere (a conversation, Blocked Collectors).
  useEffect(() => {
    if (isOwnProfile) return;
    return subscribeBlockChanges((change) => {
      if (change.userId === userId) setBlockedByMe(change.blocked);
    });
  }, [isOwnProfile, userId]);

  // After a change, reload what the database now lets this viewer see.
  function refreshAfterBlockChange() {
    refresh();
    refreshGrailSlots();
    refreshFolders();
    refreshAllItems();
    refreshPosts();
  }

  function confirmBlock() {
    const name = profile?.username ?? '';
    Alert.alert(BLOCK_COPY.confirmTitle(name), BLOCK_COPY.confirmBody, [
      { text: 'Cancel', style: 'cancel' },
      { text: BLOCK_COPY.confirmAction, style: 'destructive', onPress: () => void runBlockChange(true) },
    ]);
  }

  function confirmUnblock() {
    const name = profile?.username ?? '';
    Alert.alert(BLOCK_COPY.unblockTitle(name), BLOCK_COPY.unblockBody, [
      { text: 'Cancel', style: 'cancel' },
      { text: BLOCK_COPY.unblockAction, onPress: () => void runBlockChange(false) },
    ]);
  }

  async function runBlockChange(block: boolean) {
    if (!currentUserId || !userId || isOwnProfile || blockBusyRef.current) return;
    blockBusyRef.current = true;
    setBlockBusy(true);
    try {
      const result = block ? await blockCollector(currentUserId, userId) : await unblockCollector(currentUserId, userId);
      if (!result.ok) {
        Alert.alert(block ? 'Couldn’t block' : 'Couldn’t unblock', result.message);
        return;
      }
      setBlockedByMe(block);
      if (block) setIsFollowing(false); // the database removed follows both ways
      refreshAfterBlockChange();
    } finally {
      blockBusyRef.current = false;
      setBlockBusy(false);
    }
  }

  async function handleMessage() {
    if (!currentUserId || isOwnProfile || msgLoading) return;
    setMsgLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_or_create_conversation', { other_user_id: userId });
      if (error || !data) {
        console.error('[handleMessage] get_or_create_conversation failed:', error?.message);
        Alert.alert('Couldn’t start conversation', accountErrorMessage(error) ?? 'Please try again.');
        return;
      }
      router.push({
        pathname: '/conversation/[id]',
        params: {
          id: data as string,
          otherUsername: profile?.username ?? '',
          otherDisplayName: profile?.display_name ?? '',
        },
      });
    } catch (e) {
      console.error('[handleMessage] unexpected error:', e);
      Alert.alert('Couldn’t start conversation', 'Please try again.');
    } finally {
      setMsgLoading(false);
    }
  }

  // Share (in the expandable profile-details panel below
  // ProfileV2IdentityCard) opens the shared CacheCase Share sheet. Profiles
  // have no feed post type and DMs only carry item/photo attachments, so
  // Share to Feed / Share to DM are shown as unavailable; Share Elsewhere
  // sends this profile's deep link (app/user/[username].tsx — see
  // lib/share/share-target.ts).
  const [shareSheetVisible, setShareSheetVisible] = useState(false);
  // Offscreen renderer for the Grails picture attached to Share Elsewhere
  // (components/share/grails-share-image.tsx); renders nothing until used.
  const { renderer: grailsShareRenderer, compose: composeGrailsShareImage } = useGrailsShareImage();

  function handleShareProfileElsewhere() {
    if (!profile) return;
    clearPreviousShareImages();
    // Same hero_display_name → display_name → username fallback used for
    // the rest of this screen (see the `displayName` const near the
    // bottom of this component). Attaches a picture of the Grails showcase
    // exactly as this viewer sees it (the slots already loaded here, each
    // image signed for this viewer) when there's at least one Grail.
    shareElsewhere(
      {
        type: 'profile',
        username: profile.username,
        title: profile.hero_display_name || profile.display_name || profile.username,
      },
      composeGrailsShareImage(grailSlots, profile.username),
    );
  }

  // Temporary owner-only entry point for testing the real
  // ownership-transfer management screen (app/transactions/[userId].tsx).
  // Always the AUTHENTICATED user's own id — never the viewed profile's
  // userId, a username, or any other caller-supplied value — matching
  // that screen's own auth guard, which only ever renders real data when
  // the route param equals the signed-in session's id.
  function handleOpenTransfers() {
    if (!isOwnProfile || !currentUserId) return;
    router.push({
      pathname: '/transactions/[userId]',
      params: { userId: currentUserId },
    });
  }

  // Any signed-in viewer can like any visible post here — this is no
  // longer only ever "your own post" now that this screen also renders
  // someone else's profile, so (unlike the old owner-only version) this
  // notifies the post's actual owner when that's someone other than the
  // viewer, matching app/(tabs)/index.tsx's own handleLike.
  async function handleLike(postId: string) {
    if (!currentUserId) return;
    const post = profilePosts.find((p) => p.id === postId);
    if (!post) return;
    const wasLiked = post.liked;

    setProfilePosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, liked: !wasLiked, likeCount: wasLiked ? p.likeCount - 1 : p.likeCount + 1 }
          : p,
      ),
    );

    if (wasLiked) {
      const { error } = await supabase.from('likes').delete().eq('user_id', currentUserId).eq('post_id', postId);
      if (error) {
        console.error('Unlike failed:', error.message);
      } else {
        supabase.from('notifications').delete()
          .eq('actor_id', currentUserId).eq('post_id', postId).eq('type', 'like')
          .then(({ error: e }) => { if (e) console.error('Like notif delete failed:', e.message); });
      }
    } else {
      const { error } = await supabase.from('likes').insert({ user_id: currentUserId, post_id: postId });
      if (error) {
        console.error('Like failed:', error.message);
      } else if (post.user_id !== currentUserId) {
        // Server-verified against the likes row that just committed
        // (create_or_refresh_like_notification RPC), never a direct client
        // insert.
        supabase.rpc('create_or_refresh_like_notification', { p_post_id: postId }).then(({ error: e }) => {
          if (e) console.error('Like notif failed:', e.message);
        });
      }
    }
  }

  // Originals with a repost/undo in flight (double-tap guard) — same
  // pattern as app/(tabs)/index.tsx's handleRepost.
  const repostInFlightRef = useRef(new Set<string>());
  // The Posts-tab entry whose Repost control opened the Repost / Quote
  // menu (null = closed); the menu acts on its ORIGINAL.
  const [repostMenuFor, setRepostMenuFor] = useState<FeedPost | null>(null);
  const repostMenuOriginal = repostMenuFor ? (repostMenuFor.repostOf ?? repostMenuFor) : null;

  // Repost / undo repost of an entry's ORIGINAL, from this profile's Posts
  // tab. Optimistic count/state, rolled back on failure. The signed-in
  // user's own Posts tab gains/loses its repost entry on its next refresh
  // (own-profile cache invalidated); a confirmed undo removes it here
  // immediately when this list contains it.
  async function handleRepost(entry: FeedPost) {
    if (!currentUserId) return;
    const original = entry.repostOf ?? entry;
    if (repostInFlightRef.current.has(original.id)) return;
    repostInFlightRef.current.add(original.id);
    const undo = !!original.repostedByMe;
    setProfilePosts((prev) => setRepostState(prev, original.id, !undo));
    try {
      const result = undo ? await undoRepost(currentUserId, original.id) : await repostPost(currentUserId, original.id);
      if (result.status !== 'ok') {
        setProfilePosts((prev) => setRepostState(prev, original.id, undo));
        Alert.alert(
          undo ? 'Couldn’t remove repost' : 'Couldn’t repost',
          result.reason === 'not_found' ? 'This post is no longer available.' : 'Please try again.',
        );
        return;
      }
      if (undo) setProfilePosts((prev) => removeOwnRepost(prev, original.id, currentUserId));
      invalidateOwnProfileCache(currentUserId);
    } finally {
      repostInFlightRef.current.delete(original.id);
    }
  }

  // Owner-only (PostCard itself gates the "..." affordance to
  // currentUserId === post.user_id, same as app/(tabs)/index.tsx's own
  // handleDeletePost) — optimistic removal, spliced back into its exact
  // original position if the delete actually fails.
  async function handleDeletePost(postId: string) {
    const index = profilePosts.findIndex((p) => p.id === postId);
    if (index === -1) return;
    const removed = profilePosts[index];

    setProfilePosts((prev) => prev.filter((p) => p.id !== postId));

    const result = await deletePost(postId);
    if (result.status !== 'ok') {
      console.error('[ProfileV2Screen] handleDeletePost failed:', result.reason);
      setProfilePosts((prev) => {
        if (prev.some((p) => p.id === postId)) return prev;
        const next = [...prev];
        next.splice(Math.min(index, next.length), 0, removed);
        return next;
      });
      Alert.alert('Error', 'Could not delete post. Please try again.');
      return;
    }
    // Deleting your own repost un-reposts its original.
    if (removed.repostOf) {
      const originalId = removed.repostOf.id;
      setProfilePosts((prev) => setRepostState(prev, originalId, false));
    }
    // Real mutation succeeded — same reasoning as handleGrailDragReorder
    // above. Only meaningful when this IS the signed-in user's own
    // profile (the Posts tab this screen shows always belongs to `userId`,
    // which only equals the cache's own key when isOwnProfile) — deleting
    // someone else's post is never reachable here (PostCard gates the
    // delete affordance to the post's own owner).
    if (isOwnProfile) {
      hasRealSettleOccurredRef.current = true;
      invalidateOwnProfileCache(userId);
    }
  }

  // Same destination/params as app/(tabs)/collection.tsx's own
  // openFolder/addItem — the compact preview below must land on the exact
  // same screen as the main Collection page, not a profile-only route.
  // Folder navigation always works, own profile or public; addFolderItem
  // (below) is owner-only.
  function openFolder(folder: Pick<Folder, 'id' | 'name'>) {
    // Start signing its header cover now, not after the folder screen mounts.
    prefetchFolderHeaderCover(folder.id);
    router.push({ pathname: '/collection/[folderId]', params: { folderId: folder.id, title: folder.name } });
  }

  function addFolderItem(folder: Folder) {
    if (!isOwnProfile) return;
    router.push({ pathname: '/item/new', params: { folderId: folder.id, folderName: folder.name } });
  }

  // Grail reorder (owner only): drag-to-reorder in Profile's reorder mode
  // (entered by long-pressing a Grail). Long-press a Grail again to lift it,
  // drag, release — GrailDragGrid hands back the full new order, saved here
  // once per drop through reorder_grail_slots (the occupied slot indexes
  // stay occupied; the dragged Grail moves and the ones between shift). On
  // failure the grid animates back to the previous order. Done just exits.
  const [grailReorderMode, setGrailReorderMode] = useState(false);
  const [savingGrailReorder, setSavingGrailReorder] = useState(false);
  // While a Grail is lifted the page itself stops scrolling, so a vertical
  // drag moves the card rather than the profile.
  const [grailDragActive, setGrailDragActive] = useState(false);
  // Reorder mode's per-Grail action menu (GrailActionMenu), opened by a
  // quick tap on a Grail in the drag grid: Replace / Remove / Cancel. Held
  // by slot id and looked up in live grailSlots, so a Grail that changes
  // underneath it simply closes the menu.
  const [grailMenuSlotId, setGrailMenuSlotId] = useState<string | null>(null);
  const grailMenuSlot = grailMenuSlotId ? (grailSlots.find((s) => s.id === grailMenuSlotId) ?? null) : null;
  // True while a Remove from Grails is being saved — no new menu meanwhile.
  const [removingGrail, setRemovingGrail] = useState(false);
  // iOS: the menu's chosen action, run from the sheet's onDismiss once its
  // close animation has finished (see chooseGrailAction).
  const pendingGrailActionRef = useRef<{ kind: 'replace' | 'remove'; slotIndex: number } | null>(null);

  // Leaving the screen exits reorder mode (every completed drop is
  // already saved).
  useFocusEffect(
    useCallback(() => {
      return () => {
        setGrailReorderMode(false);
        setGrailDragActive(false);
        setGrailMenuSlotId(null);
      };
    }, []),
  );

  // Leaving the screen also exits the Collection/Items Edit Mode (every
  // completed drop is already saved; this screen refetches on focus).
  useFocusEffect(
    useCallback(() => {
      return () => {
        setReorder(null);
        setReorderDragActive(false);
      };
    }, []),
  );

  async function handleGrailDragReorder(orderedSlotIds: string[]): Promise<boolean> {
    setSavingGrailReorder(true);
    try {
      const { error } = await reorderGrailSlots(orderedSlotIds);
      if (error) {
        Alert.alert('Reorder failed', 'Couldn’t save your Grail order, so it’s been put back. Please try again.');
        return false;
      }
      // Real mutation succeeded — see handleEditProfileSave's finishSuccess
      // for why both of these are needed: hasRealSettleOccurredRef lets the
      // cache-write effect actually persist the reordered slots (already
      // updated in useGrailSlots' own local state by reorderGrailSlots
      // above), and invalidateOwnProfileCache marks the shared cache stale
      // in case that effect doesn't fire before this screen is next
      // queried (e.g. another loading pipeline is still in flight).
      hasRealSettleOccurredRef.current = true;
      invalidateOwnProfileCache(userId);
      return true;
    } finally {
      setSavingGrailReorder(false);
    }
  }

  function openGrailAdd(slotIndex: number) {
    if (!isOwnProfile) return;
    setGrailChooserTarget({ mode: 'add', slotIndex });
  }

  // Long-press "Replace" only ever passes a slotIndex (GrailSlotPreview
  // has no reason to hold a full GrailSlot reference) — the currently
  // loaded slot is looked up here, from live grailSlots state, not
  // trusted from whatever GrailSlotPreview last rendered. If it's already
  // gone, or its ref id can't be resolved, refresh and tell the user
  // rather than opening the chooser against a target that's already
  // stale or invalid.
  function openGrailReplace(slotIndex: number) {
    if (!isOwnProfile) return;
    const slot = grailSlots.find((s) => s.slot_index === slotIndex);
    if (!slot) {
      refreshGrailSlots();
      Alert.alert('Try Again', 'That Grail slot changed. Please try again.');
      return;
    }
    const expectedRefId = expectedRefIdForSlot(slot);
    if (!expectedRefId) {
      refreshGrailSlots();
      Alert.alert('Unavailable', 'This Grail slot is no longer valid.');
      return;
    }
    setGrailChooserTarget({
      mode: 'replace',
      slotIndex,
      expectedSlotId: slot.id,
      expectedEntryType: slot.entry_type,
      expectedRefId,
    });
  }

  function closeGrailChooser() {
    setGrailChooserTarget(null);
  }

  function handleGrailItemPress(item: CollectionItem) {
    prefetchItemDetailImages([item.primary_image_id]);
    router.push({ pathname: '/item/[id]', params: { id: item.id } });
  }

  function handleGrailCollectionPress(collection: Folder) {
    prefetchFolderHeaderCover(collection.id);
    router.push({ pathname: '/collection/[folderId]', params: { folderId: collection.id, title: collection.name } });
  }

  // Captures the exact row/source BEFORE the confirmation dialog opens,
  // not just the slotIndex — the confirmation targets a specific row
  // identity, and removeGrailSlot's conditional DELETE re-verifies that
  // same identity still holds at the moment of the actual delete (the
  // dialog can stay open arbitrarily long).
  function handleRemoveGrailSlot(slotIndex: number) {
    if (!isOwnProfile || !currentUserId || currentUserId !== userId) return;

    const slot = grailSlots.find((s) => s.slot_index === slotIndex);
    if (!slot) {
      refreshGrailSlots();
      Alert.alert('Try Again', 'That Grail slot changed. Please try again.');
      return;
    }
    const expectedRefId = expectedRefIdForSlot(slot);
    if (!expectedRefId) {
      refreshGrailSlots();
      Alert.alert('Unavailable', 'This Grail slot is no longer valid.');
      return;
    }
    const expected: ExpectedGrailSlot = {
      slotIndex: slot.slot_index,
      expectedSlotId: slot.id,
      expectedEntryType: slot.entry_type,
      expectedRefId,
    };

    Alert.alert(
      'Remove Grail Slot',
      'This will remove it from your Grails. It will not delete the item or collection itself.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            // Optimistic: the slot leaves the grid (and any other mounted
            // Grails surface) right now; rolled back if the DELETE fails.
            // hasRealSettleOccurredRef lets the own-profile cache-write
            // effect persist the updated grailSlots (and again on rollback)
            // — only that part of the cached payload changes, so there's no
            // full invalidation/refetch for a removal made here.
            hasRealSettleOccurredRef.current = true;
            setRemovingGrail(true);
            try {
              const outcome = await removeGrailSlotOptimistic(expected);
              if (outcome === 'conflict') {
                Alert.alert('Already Changed', 'That Grail slot changed or was already removed.');
              } else if (outcome === 'failed') {
                Alert.alert('Couldn’t remove from Grails. Try again.');
              }
            } finally {
              setRemovingGrail(false);
            }
          },
        },
      ],
    );
  }

  // Reorder mode: a quick tap on a Grail opens its action menu (owner only,
  // and not while a reorder or removal is still saving).
  function openGrailMenu(slotId: string) {
    if (!isOwnProfile || savingGrailReorder || removingGrail) return;
    setGrailMenuSlotId(slotId);
  }

  // Replace / Remove reuse the exact flows above (stale-slot checks, the
  // chooser, the Remove confirmation and its optimistic delete). On iOS the
  // action waits for the menu's own close animation (onDismiss) — presenting
  // the chooser Modal or the confirmation alert while the sheet is still
  // dismissing can silently fail — the same deferral FolderCoverMenu uses.
  // Android's Modal has no onDismiss, so it runs right away.
  function chooseGrailAction(kind: 'replace' | 'remove', slot: GrailSlot) {
    const action = { kind, slotIndex: slot.slot_index };
    setGrailMenuSlotId(null);
    if (Platform.OS === 'ios') pendingGrailActionRef.current = action;
    else runGrailAction(action);
  }

  function runGrailAction({ kind, slotIndex }: { kind: 'replace' | 'remove'; slotIndex: number }) {
    if (kind === 'replace') openGrailReplace(slotIndex);
    else handleRemoveGrailSlot(slotIndex);
  }

  function handleGrailMenuDismiss() {
    const action = pendingGrailActionRef.current;
    pendingGrailActionRef.current = null;
    if (action) runGrailAction(action);
  }

  // Shared by enterEdit (initial open) and cancelEdit (explicit restore) —
  // both must produce identical draft state from the same persisted
  // profile, so Cancel behaves correctly even if a caller relies on it
  // directly rather than on the next enterEdit() re-initializing things.
  function resetTextAndPreferenceDraftsFromProfile() {
    setEditForm({
      heroName: profile?.hero_display_name ?? '',
      displayName: profile?.display_name ?? '',
      bio: profile?.bio ?? '',
      tagline: profile?.tagline ?? '',
      location: profile?.location ?? '',
      website: profile?.website ?? '',
    });
    setFavoriteSports(profile?.favorite_sports ?? []);
    setFavoriteTeams(profile?.favorite_teams ?? []);
    setCollectingCategories(profile?.collecting_categories ?? []);
    setCollectorTags(profile?.collector_tags ?? []);
  }

  function enterEdit() {
    if (!isOwnProfile) return;
    cancelTabReveal();
    resetTextAndPreferenceDraftsFromProfile();
    setNewAvatarUri(null);
    setRemoveAvatar(false);
    setNewHeroUri(null);
    setRemoveHero(false);
    setSelectedTheme(resolveHeroCanvasTheme(profile?.hero_theme));
    setSelectedBanner(resolveProfileBannerVariant(profile?.banner_variant));
    setSelectedLogo(resolveProfileLogoVariant(profile?.profile_logo_variant));
    setSelectedGrailsEffect(resolveGrailsShowcaseEffect(profile));
    setDetailsExpanded(false);
    setEditMode(true);
    void refreshLockedProfileFields();
  }

  // Every editable field compared against the CURRENTLY persisted profile
  // (not a snapshot captured when edit mode began) — matching
  // resetTextAndPreferenceDraftsFromProfile's own `profile?.field ?? ''`
  // normalization exactly, so a field reads as dirty precisely when it
  // differs from what re-entering edit mode would load. Deliberately does
  // NOT run normalizeWebsiteInput on editForm.website before comparing —
  // a typed change must count as unsaved even if it would normalize to
  // the same saved URL. Compared by value, never by object/array
  // reference, so this stays correct even if `profile` is replaced by a
  // new (but content-identical) object from a mid-edit refresh() — e.g.
  // switching tabs and back on app/(tabs)/profile.tsx, which keeps this
  // screen instance (and editMode) mounted and re-fires the focus effect.
  // The one edge case this doesn't attempt to solve: if the PERSISTED
  // profile genuinely changes mid-edit (a concurrent edit from another
  // session), dirty-state reflects the draft against that new persisted
  // truth, not against what the user originally saw — judged the more
  // correct behavior for "discard" to mean "discard relative to what's
  // actually saved now," not a stale snapshot.
  const hasUnsavedProfileChanges =
    editMode &&
    (editForm.displayName !== (profile?.display_name ?? '') ||
      editForm.heroName !== (profile?.hero_display_name ?? '') ||
      editForm.tagline !== (profile?.tagline ?? '') ||
      editForm.bio !== (profile?.bio ?? '') ||
      editForm.location !== (profile?.location ?? '') ||
      editForm.website !== (profile?.website ?? '') ||
      !arraysEqualOrdered(favoriteSports, profile?.favorite_sports ?? []) ||
      !arraysEqualOrdered(favoriteTeams, profile?.favorite_teams ?? []) ||
      !arraysEqualOrdered(collectingCategories, profile?.collecting_categories ?? []) ||
      !arraysEqualOrdered(collectorTags, profile?.collector_tags ?? []) ||
      selectedTheme !== resolveHeroCanvasTheme(profile?.hero_theme) ||
      selectedBanner !== resolveProfileBannerVariant(profile?.banner_variant) ||
      selectedLogo !== resolveProfileLogoVariant(profile?.profile_logo_variant) ||
      selectedGrailsEffect !== resolveGrailsShowcaseEffect(profile) ||
      newAvatarUri !== null ||
      removeAvatar ||
      newHeroUri !== null ||
      removeHero);

  // The actual discard — identical to the old unconditional cancelEdit
  // body. No Storage or database operation happens here; it only resets
  // local draft state. Used by cancelEdit below (after confirmation, or
  // immediately when nothing is dirty) and is the only path that ever
  // clears editMode outside of a successful Save.
  function discardEditsAndClose() {
    resetTextAndPreferenceDraftsFromProfile();
    setNewAvatarUri(null);
    setRemoveAvatar(false);
    setNewHeroUri(null);
    setRemoveHero(false);
    setEditMode(false);
  }

  // Wired to both the explicit Cancel button (ProfileV2HeroCanvas's
  // onCancelPress) and the Android hardware-back listener below — same
  // function, same confirmation, same discard path either way. Never
  // shows the prompt while a save is in flight (mirrors the existing
  // Save-button saving guard, which this function didn't previously
  // respect at all).
  function cancelEdit() {
    if (saving) return;
    if (!hasUnsavedProfileChanges) {
      discardEditsAndClose();
      return;
    }
    Alert.alert(
      'Discard changes?',
      'Your unsaved profile changes will be lost.',
      [
        { text: 'Keep Editing', style: 'cancel' },
        { text: 'Discard Changes', style: 'destructive', onPress: discardEditsAndClose },
      ],
    );
  }

  // Always holds the LATEST cancelEdit closure (fresh hasUnsavedProfileChanges/
  // saving/draft values every render) without re-subscribing the listener
  // on every keystroke — the effect below only re-runs when `editMode`
  // itself toggles, not on every render.
  const cancelEditRef = useRef(cancelEdit);
  cancelEditRef.current = cancelEdit;

  // Android hardware back only — this is a no-op on iOS (there is no
  // hardwareBackPress event to fire there). Registered/removed purely by
  // `editMode`, so re-entering edit mode never accumulates duplicate
  // listeners, and it's a true no-op for visitors (editMode can only ever
  // be true when isOwnProfile, since enterEdit() early-returns otherwise).
  // Returning `true` swallows the back press only while actively editing —
  // cancelEdit() itself decides immediate-exit vs. confirm vs. (while
  // saving) do-nothing; returning `false` would let default back
  // navigation proceed underneath the open Alert, which must never happen.
  // Header/back-button and other owner controls were audited and found
  // unreachable during edit mode (see the report accompanying this
  // change) — this listener is the one system-navigation path this
  // screen can safely intercept without a broader navigation refactor;
  // tab-switch and stack swipe-back gestures are not covered here.
  useEffect(() => {
    if (!editMode) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      cancelEditRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [editMode]);

  // Low-level pick-only helpers, shared by both avatar-edit flows below
  // (Edit Profile's stage-then-Save flow, and the direct profile-page tap's
  // stage-and-persist-immediately flow) — the permission request + picker
  // launch is identical either way; only what happens with the resulting
  // uri differs, which is left entirely to each caller.
  async function pickAvatarFromCamera(): Promise<string | null> {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow camera access in settings.');
      return null;
    }
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return null;
    return prepareProfilePhoto(result.assets[0]);
  }

  async function pickAvatarFromLibrary(): Promise<string | null> {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo library access in settings.');
      return null;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return null;
    return prepareProfilePhoto(result.assets[0]);
  }

  // Sizes the picked photo for upload (lib/upload-images.ts — at most
  // 1440px, JPEG unless it's already a JPEG/PNG/WebP within limits) before
  // anything is staged or saved. A photo that can't be used is explained
  // here and nothing changes: the current (or already-staged) photo stays.
  async function prepareProfilePhoto(asset: ImagePicker.ImagePickerAsset): Promise<string | null> {
    try {
      const prepared = await prepareImageForUpload(asset, PROFILE_PHOTO_RULES);
      return prepared.uri;
    } catch (e: unknown) {
      if (__DEV__) console.warn('[profile photo] preparation failed:', e);
      const copy = prepareFailureAlert(e instanceof UploadImagePrepareError ? e.code : 'unreadable');
      Alert.alert(copy.title, copy.message);
      return null;
    }
  }

  async function launchCamera() {
    const uri = await pickAvatarFromCamera();
    if (uri) {
      setNewAvatarUri(uri);
      setRemoveAvatar(false);
    }
  }

  async function launchLibrary() {
    const uri = await pickAvatarFromLibrary();
    if (uri) {
      setNewAvatarUri(uri);
      setRemoveAvatar(false);
    }
  }

  // Edit Profile's avatar picker — stages the pick into newAvatarUri/
  // removeAvatar only; persistence happens later, only via the explicit
  // Save button (handleSave), exactly as for every other edited field.
  function pickAvatar() {
    const canRemove = !!(profile?.avatar_url || newAvatarUri);
    const options: AlertButton[] = [
      { text: 'Take Photo', onPress: launchCamera },
      { text: 'Choose from Library', onPress: launchLibrary },
    ];
    if (canRemove) {
      options.push({
        text: 'Remove Avatar',
        style: 'destructive',
        onPress: () => {
          setNewAvatarUri(null);
          setRemoveAvatar(true);
        },
      });
    }
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Change Photo', undefined, options);
  }

  // Persists a direct (non-Edit-Profile) avatar change through the exact
  // same canonical handleSave() used by Edit Profile's Save button — see
  // handleSave's own `directAvatar` parameter doc for why an explicit
  // argument (rather than relying on newAvatarUri/removeAvatar state) is
  // required here. newAvatarUri/removeAvatar are still set for an
  // immediate optimistic preview while the upload/update are in flight;
  // handleSave's own success path (finishSuccess) clears them and calls
  // refresh() once the real persisted avatar_url is available, so the
  // preview seamlessly becomes the real thing rather than staying a
  // dangling local file:// uri. On failure, handleSave shows its own
  // existing "Save failed" alert (unchanged) and this reverts the optimistic
  // preview back to the last-persisted avatar — there's no visible Cancel
  // control outside edit mode to let the user discard a failed pick
  // otherwise, unlike handleSave's normal (Edit Profile) failure path,
  // which deliberately leaves the draft in place for the user to retry.
  async function persistDirectAvatarChange(uri: string | null, remove: boolean) {
    setNewAvatarUri(uri);
    setRemoveAvatar(remove);
    const ok = await handleSave({ uri, remove });
    if (!ok) {
      setNewAvatarUri(null);
      setRemoveAvatar(false);
    }
  }

  async function launchCameraDirect() {
    const uri = await pickAvatarFromCamera();
    if (uri) await persistDirectAvatarChange(uri, false);
  }

  async function launchLibraryDirect() {
    const uri = await pickAvatarFromLibrary();
    if (uri) await persistDirectAvatarChange(uri, false);
  }

  // Tapping the avatar directly from the profile page (outside Edit
  // Profile) — same picker options as pickAvatar, but each selection
  // persists immediately via persistDirectAvatarChange instead of staging
  // for a separate Save step, since there's no Save button reachable here.
  function pickAvatarDirect() {
    const canRemove = !!profile?.avatar_url;
    const options: AlertButton[] = [
      { text: 'Take Photo', onPress: launchCameraDirect },
      { text: 'Choose from Library', onPress: launchLibraryDirect },
    ];
    if (canRemove) {
      options.push({
        text: 'Remove Avatar',
        style: 'destructive',
        onPress: () => persistDirectAvatarChange(null, true),
      });
    }
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Change Photo', undefined, options);
  }

  // Single entry point wired to the collector panel's avatar tap target —
  // routes to whichever of the two flows above applies depending on
  // whether Edit Profile is currently open.
  function handleAvatarPress() {
    if (editMode) {
      pickAvatar();
    } else {
      pickAvatarDirect();
    }
  }

  // The one canonical avatar (and every other profile field) persistence
  // path — used directly by Edit Profile's Save button (no args: reads the
  // current editForm/array/theme/avatar draft state exactly as before) AND
  // by persistDirectAvatarChange above (passes `directAvatar` explicitly).
  // An explicit argument, not newAvatarUri/removeAvatar state, is required
  // for the direct-avatar path specifically because React state updates
  // are asynchronous — setNewAvatarUri() immediately followed by a
  // synchronous call into this function would still read the PREVIOUS
  // render's (stale) state, not the just-picked uri. Returns whether the
  // save actually committed, so persistDirectAvatarChange can revert its
  // own optimistic preview on failure; the Save button ignores the return
  // value (onSavePress is typed () => void, which accepts any return type).
  async function handleSave(directAvatar?: { uri: string | null; remove: boolean }): Promise<boolean> {
    if (!isOwnProfile) return false;
    // Synchronous re-entry lock. Acquired here — after isOwnProfile but
    // before any upload/DB work — so two fast taps can't both pass this
    // point in the same tick, unlike disabled={saving}, which only updates
    // once React re-renders. NOT acquired any earlier: the validation
    // checks immediately below return early (bypassing the try/finally
    // that releases it), so acquiring before them would permanently lock
    // out every future save after the first validation failure.
    if (savingRef.current) return false;
    // A locked profile photo can't be changed (the server would refuse).
    if (directAvatar && lockedProfileFields.has('avatar_url')) {
      Alert.alert('Profile photo', PROFILE_MODERATION_COPY.photoLocked);
      return false;
    }
    savingRef.current = true;

    // Full validation pass BEFORE setSaving/any upload/any DB write, in the
    // exact order requested: display name length, tagline length, website,
    // array counts, array item lengths, array duplicates. Stops at the
    // first failure with one
    // Alert; edit mode stays open, nothing is uploaded or saved. Each early
    // return here happens before the try/finally below, so each one must
    // release savingRef itself rather than relying on the finally. Skipped
    // entirely for a direct-avatar save — it never touches any of these
    // fields (see the intendedProfileFields construction below, which
    // sources them straight from `profile` in that case), so there is
    // nothing here to validate.
    let trimmedDisplayName = '';
    let trimmedTagline = '';
    let normalizedWebsite: string | null = null;
    if (!directAvatar) {
      trimmedDisplayName = editForm.displayName.trim();
      if (trimmedDisplayName.length > DISPLAY_NAME_MAX_LENGTH) {
        savingRef.current = false;
        Alert.alert('Display Name Too Long', `Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`);
        return false;
      }

      trimmedTagline = editForm.tagline.trim();
      if (trimmedTagline.length > TAGLINE_MAX_LENGTH) {
        savingRef.current = false;
        Alert.alert('Tagline Too Long', `Tagline must be ${TAGLINE_MAX_LENGTH} characters or fewer.`);
        return false;
      }

      const websiteResult = normalizeWebsiteInput(editForm.website);
      if (!websiteResult.ok) {
        savingRef.current = false;
        Alert.alert('Invalid Website', websiteResult.message);
        return false;
      }
      normalizedWebsite = websiteResult.value;

      const arraySectionIssue = findArraySectionIssue([
        { label: 'Favorite Sports', values: favoriteSports },
        { label: 'Favorite Teams', values: favoriteTeams },
        { label: 'Collecting Categories', values: collectingCategories },
        { label: 'Collector Tags', values: collectorTags },
      ]);
      if (arraySectionIssue) {
        savingRef.current = false;
        Alert.alert('Check Collector Preferences', arraySectionIssue);
        return false;
      }
    }

    // Captured BEFORE any upload/state change below — these are what
    // cleanup compares the final saved URLs against once the row update
    // has actually succeeded. Never mutated after this point.
    const oldAvatarUrl = profile?.avatar_url ?? null;
    const oldHeroUrl = profile?.hero_image_url ?? null;

    setSaving(true);
    try {
      // Storage objects successfully uploaded during THIS invocation only —
      // never old/unchanged URLs, never remove-only fields, never carried
      // over from a prior attempt. An entry is added only immediately after
      // its corresponding upload helper successfully returns. Scoped
      // strictly to the upload phase below: nothing durable has been
      // written to the database yet at any point this array is read, so a
      // later field's failure can always safely best-effort delete every
      // object already uploaded in this same attempt before rethrowing.
      // profiles.update()'s own error handling further down is a
      // deliberately separate, untouched boundary — once that call has
      // been issued, DB commit state can be ambiguous in a way it never is
      // here, and this cleanup must never run for that case.
      const uploadedThisAttempt: { url: string; kind: ProfileImageKind }[] = [];

      // directAvatar (when present) takes over the avatar decision entirely
      // — see handleSave's own doc comment for why this can't just read
      // newAvatarUri/removeAvatar state for that call. Hero stays state-
      // driven unconditionally: newHeroUri/removeHero are only ever
      // non-neutral while editMode is true (enterEdit/discardEditsAndClose/
      // finishSuccess all reset them to null/false the moment it isn't), and
      // a direct-avatar save only ever happens while editMode is false — so
      // this always resolves to the current persisted hero_image_url, a
      // true no-op, for that call.
      let avatarUrl: string | null;
      let heroUrl: string | null;
      try {
        // A locked image is never uploaded or removed (keepLockedProfileFields
        // below also pins its URL to the stored value).
        const avatarLocked = lockedProfileFields.has('avatar_url');
        const avatarUriChoice = avatarLocked ? null : directAvatar ? directAvatar.uri : newAvatarUri;
        const avatarRemoveChoice = avatarLocked ? false : directAvatar ? directAvatar.remove : removeAvatar;
        if (avatarUriChoice) {
          try {
            avatarUrl = await uploadAvatar(avatarUriChoice, userId);
          } catch (uploadErr: unknown) {
            const detail = uploadErr instanceof Error ? uploadErr.message : 'unknown';
            throw new ImageUploadFailure(classifyStorageUploadFailure(uploadErr), `Avatar upload failed: ${detail}`);
          }
          uploadedThisAttempt.push({ url: avatarUrl, kind: 'avatar' });
        } else if (avatarRemoveChoice) {
          avatarUrl = null;
        } else {
          avatarUrl = profile?.avatar_url ?? null;
        }

        const heroLocked = lockedProfileFields.has('hero_image_url');
        if (newHeroUri && !heroLocked) {
          try {
            heroUrl = await uploadHeroImage(newHeroUri, userId);
          } catch (uploadErr: unknown) {
            const detail = uploadErr instanceof Error ? uploadErr.message : 'unknown';
            throw new ImageUploadFailure(classifyStorageUploadFailure(uploadErr), `Banner upload failed: ${detail}`);
          }
          uploadedThisAttempt.push({ url: heroUrl, kind: 'hero' });
        } else if (removeHero && !heroLocked) {
          heroUrl = null;
        } else {
          heroUrl = profile?.hero_image_url ?? null;
        }
      } catch (uploadPhaseErr: unknown) {
        // A later field's upload failed after one or more earlier uploads
        // in this same attempt already succeeded — those are now
        // unreferenced by any row (profiles.update() below never ran) and
        // would otherwise linger as permanent orphans. Best-effort only:
        // deleteProfileImage never throws, so this can't mask or replace
        // the original, already-field-labeled upload error being rethrown
        // unchanged right after.
        await Promise.all(
          uploadedThisAttempt.map(({ url, kind }) => deleteProfileImage(url, userId, kind)),
        );
        throw uploadPhaseErr;
      }

      // The one and only definition of "what this attempt intends the row
      // to look like" — fed to BOTH the update call below and the
      // response-loss reconciliation comparison, so there's never a
      // second, independently-maintained copy of this state to drift out
      // of sync with the first. Every field OTHER than avatar_url/
      // hero_image_url is sourced from the current persisted `profile`
      // (not editForm/the preference arrays/selectedTheme) when this is a
      // direct-avatar save — editForm etc. may still hold stale or blank
      // draft values from before Edit Profile was ever opened this
      // session, and a direct-avatar save must never touch any field it
      // isn't actually changing. Echoing the persisted value back is a
      // true no-op for those columns either way.
      // Locked fields (profile moderation) always carry their stored value.
      const intendedProfileFields: IntendedProfileFields = keepLockedProfileFields<IntendedProfileFields>(directAvatar
        ? {
            hero_display_name: profile?.hero_display_name ?? null,
            display_name: profile?.display_name ?? null,
            bio: profile?.bio ?? null,
            tagline: profile?.tagline ?? null,
            location: profile?.location ?? null,
            website: profile?.website ?? null,
            favorite_sports: profile?.favorite_sports ?? [],
            favorite_teams: profile?.favorite_teams ?? [],
            collecting_categories: profile?.collecting_categories ?? [],
            collector_tags: profile?.collector_tags ?? [],
            avatar_url: avatarUrl,
            hero_image_url: heroUrl,
            hero_theme: resolveHeroCanvasTheme(profile?.hero_theme),
            banner_variant: resolveProfileBannerVariant(profile?.banner_variant),
            profile_logo_variant: resolveProfileLogoVariant(profile?.profile_logo_variant),
            grails_showcase_effect: resolveGrailsShowcaseEffect(profile),
          }
        : {
            hero_display_name: editForm.heroName.trim() || null,
            display_name: trimmedDisplayName || null,
            bio: editForm.bio.trim() || null,
            tagline: trimmedTagline || null,
            location: editForm.location.trim() || null,
            website: normalizedWebsite,
            favorite_sports: favoriteSports,
            favorite_teams: favoriteTeams,
            collecting_categories: collectingCategories,
            collector_tags: collectorTags,
            avatar_url: avatarUrl,
            hero_image_url: heroUrl,
            hero_theme: selectedTheme,
            banner_variant: selectedBanner,
            profile_logo_variant: selectedLogo,
            grails_showcase_effect: selectedGrailsEffect,
          }, profile as Partial<Record<keyof IntendedProfileFields, unknown>> | null, lockedProfileFields);

      // Shared by every branch below that has proven (either directly or
      // via reconciliation) that the row was NOT updated to
      // intendedProfileFields: the OLD images are still exactly what the
      // (unchanged) row points to — never touch those. Any image freshly
      // uploaded THIS attempt, though, is now unreferenced by any row —
      // best-effort clean it up so it doesn't linger as an orphan.
      // deleteProfileImage never throws, so this can't mask or replace the
      // real error thrown right after, and a failure here (e.g. the
      // storage bucket has no delete permission configured yet) simply
      // leaves an orphaned file rather than causing any further problem.
      const cleanupUploadedThisAttempt = () =>
        Promise.all(uploadedThisAttempt.map(({ url, kind }) => deleteProfileImage(url, userId, kind)));

      // Shared by every branch below that has proven (either directly or
      // via reconciliation) that the row now holds intendedProfileFields —
      // only NOW is it safe to clean up whichever old Storage objects are
      // no longer referenced by this profile. Skipped entirely when the
      // URL didn't actually change (unchanged image) or when there was
      // nothing to clean up (no old image). Never deletes the newly
      // uploaded image — only the old one. Best-effort only:
      // deleteProfileImage never throws, so a cleanup failure here can
      // never be mistaken for the save itself failing.
      const finishSuccess = async () => {
        await Promise.all([
          oldAvatarUrl && oldAvatarUrl !== avatarUrl ? deleteProfileImage(oldAvatarUrl, userId, 'avatar') : Promise.resolve(),
          oldHeroUrl && oldHeroUrl !== heroUrl ? deleteProfileImage(oldHeroUrl, userId, 'hero') : Promise.resolve(),
        ]);

        await refresh();
        // Explicit mutation — marks the shared own-profile cache stale (see
        // invalidateOwnProfileCache's own comment) so a fresh-cache window
        // from before this edit can't make a later focus, or a different
        // screen instance, skip past this just-saved change.
        // hasRealSettleOccurredRef is set so the cache-write effect above
        // actually persists this real settle rather than skipping it.
        if (isOwnProfile) {
          hasRealSettleOccurredRef.current = true;
          invalidateOwnProfileCache(userId);
        }
        setNewAvatarUri(null);
        setRemoveAvatar(false);
        setNewHeroUri(null);
        setRemoveHero(false);
        setEditMode(false);
      };

      // Reads the row back and proves, from its ACTUAL current state,
      // whether intendedProfileFields ever committed — used whenever the
      // update call's own outcome can't be trusted (status === 0, a 5xx
      // response, or the call itself threw). UNKNOWN DB STATE => DELETE
      // NOTHING: if the read itself can't produce an authoritative row, no
      // Storage object — new or old — is touched, and the user stays in
      // edit mode with pending changes intact rather than risk deleting
      // something still referenced by a write we can't prove happened.
      const resolveAmbiguousUpdateOutcome = async (): Promise<boolean> => {
        let reconciledRow: IntendedProfileFields | null = null;
        try {
          const { data: reconData, error: reconError } = await supabase
            .from('profiles')
            .select(
              'hero_display_name, display_name, bio, tagline, location, website, favorite_sports, favorite_teams, collecting_categories, collector_tags, avatar_url, hero_image_url, hero_theme, banner_variant, profile_logo_variant, grails_showcase_effect'
            )
            .eq('id', userId)
            .maybeSingle();
          reconciledRow = !reconError && reconData ? (reconData as IntendedProfileFields) : null;
        } catch {
          reconciledRow = null;
        }

        if (!reconciledRow) {
          Alert.alert(
            'Save status unknown',
            "We couldn't confirm whether your changes were saved. Check your connection before trying again."
          );
          return false;
        }

        if (intendedProfileMatchesRow(intendedProfileFields, reconciledRow)) {
          // The row currently holds exactly the intended state — the
          // ambiguous update DID commit.
          await finishSuccess();
          return true;
        }

        // The row provably does not hold the intended state — the
        // ambiguous update did NOT commit.
        await cleanupUploadedThisAttempt();
        throw new Error(
          __DEV__
            ? 'Failed to save profile: reconciliation proved the update did not commit'
            : 'Failed to save profile. Please try again.'
        );
      };

      const updateOutcome = await (async (): Promise<
        | { kind: 'resolved'; data: { id: string }[] | null; error: PostgrestError | null; status: number }
        | { kind: 'threw' }
      > => {
        try {
          const { data, error, status } = await supabase
            .from('profiles')
            .update(intendedProfileFields)
            .eq('id', userId)
            .select('id');
          return { kind: 'resolved', data, error, status };
        } catch {
          // The request may already have reached the server before this
          // threw, so its commit state can't be assumed either way —
          // handled identically to an ambiguous resolved response below,
          // never as a definitive failure.
          return { kind: 'threw' };
        }
      })();

      if (updateOutcome.kind === 'resolved') {
        const { data, error, status } = updateOutcome;

        if (!error && data && data.length > 0) {
          // Authoritative success — the row was updated and returned.
          await finishSuccess();
          return true;
        }

        if (!error) {
          // Zero-row "success": the request was processed without error
          // but matched/returned no row. For an authenticated user's own
          // id this should never legitimately happen, so this is treated
          // as definitive proof the row was NOT updated, not as an
          // ambiguous outcome — error is null, so there's nothing
          // non-authoritative about this response.
          if (__DEV__) {
            console.error('[handleSave] Supabase profile update returned zero rows for own id');
          }
          await cleanupUploadedThisAttempt();
          throw new Error(
            __DEV__
              ? 'Failed to save profile: update matched zero rows'
              : 'Failed to save profile. Please try again.'
          );
        }

        if (status >= 400 && status < 500) {
          // Definitive server rejection — an authoritative PostgREST 4xx
          // response means the server processed and explicitly rejected
          // the request. The row is provably unchanged.
          if (__DEV__) {
            console.error('[handleSave] Supabase profile update failed:', {
              code: error.code,
              message: error.message,
              details: error.details,
              hint: error.hint,
            });
          }
          await cleanupUploadedThisAttempt();
          if (isProfileFieldLockedError(error)) {
            // A field was locked after this form loaded: pick up the lock so
            // the next save keeps it, instead of repeating the refused write.
            await refreshLockedProfileFields();
            throw new Error(PROFILE_MODERATION_COPY.saveRefused);
          }
          throw new Error(
            __DEV__
              ? `Failed to save profile: ${error.message}${error.code ? ` (${error.code})` : ''}`
              : 'Failed to save profile. Please try again.'
          );
        }

        // Genuinely ambiguous/non-authoritative response: status === 0
        // (response lost), a 5xx (infrastructure/server failure — not
        // proof the database itself never committed the write), or any
        // other unexpected status. Falls through to reconciliation below
        // — DELETE NOTHING until that proves which actually happened.
        if (__DEV__) {
          console.error('[handleSave] Supabase profile update response ambiguous, reconciling:', {
            code: error.code,
            message: error.message,
            status,
          });
        }
      } else if (__DEV__) {
        console.error('[handleSave] Supabase profile update threw, reconciling');
      }

      return await resolveAmbiguousUpdateOutcome();
    } catch (e: unknown) {
      if (e instanceof ImageUploadFailure) {
        // A photo upload failed before anything was saved: the profile row
        // and its current photos are untouched. Edit Profile keeps every
        // draft (photo included) for Save to retry; a direct avatar change
        // has no Save to come back to, so it offers Try Again with the same
        // photo instead of making the collector pick it again (not for a
        // photo the server refused — the same photo would be refused again).
        if (__DEV__) console.warn('[handleSave] photo upload failed:', e.kind, e.message);
        const copy = uploadFailureAlert(e.kind, 'profile_photo');
        const retryUri = directAvatar?.uri ?? null;
        if (retryUri && e.kind !== 'rejected') {
          Alert.alert(copy.title, copy.message, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Try Again', onPress: () => void persistDirectAvatarChange(retryUri, false) },
          ]);
        } else if (!directAvatar) {
          Alert.alert(copy.title, `${copy.message} Your changes are still here.`);
        } else {
          Alert.alert(copy.title, copy.message);
        }
        return false;
      }
      Alert.alert('Save failed', e instanceof Error ? e.message : 'Something went wrong.');
      return false;
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  }

  // The ONLY function ever wired to onSavePress. Deliberately declared
  // with zero parameters — ProfileV2HeroCanvas's Save TouchableOpacity
  // calls onPress={onSavePress}, and React Native always invokes an
  // onPress handler with a GestureResponderEvent argument. handleSave
  // previously WAS onSavePress directly, so that event object was being
  // passed as handleSave's own `directAvatar` parameter: truthy (any
  // object is), so handleSave read `directAvatar.uri`/`directAvatar.remove`
  // off a GestureResponderEvent (both undefined) and silently treated
  // every Edit Profile save as an avatar-untouched, other-fields-untouched
  // no-op — the exact regression this wrapper exists to make structurally
  // impossible. This function takes no parameters, so no matter what
  // TouchableOpacity passes to it, `handleSave()` below is always called
  // with truly zero arguments — directAvatar can only ever be `undefined`
  // here, which is what routes handleSave into reading the staged
  // newAvatarUri/removeAvatar (and editForm/array/selectedTheme) state,
  // exactly as it did before the direct-avatar-save refactor.
  // On success, a brief "Profile saved" confirmation (and a screen-reader
  // announcement); handleSave has already closed Edit Profile by then. A
  // refused or failed save (validation, upload, server) shows handleSave's
  // own alert and leaves edit mode open with every draft value intact.
  async function handleEditProfileSave() {
    const ok = await handleSave();
    if (ok) {
      setSavedNoticeKey((k) => k + 1);
      AccessibilityInfo.announceForAccessibility('Profile saved');
    }
    return ok;
  }

  const avatarUri = removeAvatar ? null : (newAvatarUri ?? profile?.avatar_url ?? null);
  const heroTheme = editMode ? selectedTheme : resolveHeroCanvasTheme(profile?.hero_theme);
  const themeDef = HERO_CANVAS_THEMES.find((t) => t.id === heroTheme);
  const themeFallbackSwatch: [string, string] =
    themeDef?.kind === 'procedural' ? themeDef.swatch : ['#1C1C1E', '#0A0A0C'];

  // Grails preview signing + bytes start as soon as the slot rows arrive,
  // NOT once the grid can render: the grid sits behind `profile`, which
  // only settles after useProfile's slowest count query. Keyed and first in
  // BOTH root SafeAreaViews (spinner and loaded), so React keeps this one
  // instance mounted across that swap instead of remounting it. Invisible
  // and outside layout — see GrailImagesWarmup / PrivateImageWarmup.
  const grailImagesWarmup = (
    <GrailImagesWarmup key="grail-images-warmup" slots={grailSlots} isOwnProfile={isOwnProfile} />
  );

  if (loading && !profile) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        {grailImagesWarmup}
        <View style={styles.center}>
          <ActivityIndicator size="large" color={PV2.actionPrimary} />
        </View>
      </SafeAreaView>
    );
  }

  const displayName = profile?.hero_display_name || profile?.display_name || profile?.username || '';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {grailImagesWarmup}
      {/* Repost / Quote menu for a Posts-tab entry (see repostMenuFor). */}
      <RepostMenu
        visible={!!repostMenuOriginal}
        reposted={!!repostMenuOriginal?.repostedByMe}
        onRepost={() => {
          const entry = repostMenuFor;
          setRepostMenuFor(null);
          if (entry) handleRepost(entry);
        }}
        onQuote={() => {
          const original = repostMenuOriginal;
          setRepostMenuFor(null);
          if (original) router.push({ pathname: '/quote/[id]', params: { id: original.id } });
        }}
        onClose={() => setRepostMenuFor(null)}
      />
      {/* Absolutely positioned/invisible (see PrivateImageWarmup itself) —
          deliberately a sibling OUTSIDE the ScrollView below, not one of
          its direct children, so it can never shift
          stickyHeaderIndices={[1]}'s own index-1 assumption (that index
          must always resolve to the tab row — see that prop's own
          comment). */}
      <PrivateImageWarmup entries={boundedPreviewWarmupEntries} />
      {savedNoticeKey ? (
        <Animated.View
          key={savedNoticeKey}
          entering={FadeIn.duration(180)}
          exiting={FadeOut.duration(220)}
          pointerEvents="none"
          style={[styles.savedNotice, { top: insets.top + 8 }]}
          testID="profile-saved-notice">
          <IconSymbol name="checkmark.circle.fill" size={16} color={PV2.statusPositive} accessible={false} />
          <Text style={styles.savedNoticeText}>Profile saved</Text>
        </Animated.View>
      ) : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? undefined : 'height'}>
        <ScrollView
          ref={scrollRef}
          // Stays mounted while reordering, but inert then (no refresh, see
          // pullToRefreshEnabled). On iOS the RefreshControl is the
          // ScrollView's first child, so adding or removing it remounts the
          // whole page; that's what made entering and leaving Reorder jerk.
          // Edit Mode still drops it, as before.
          refreshControl={
            !editMode ? (
              <RefreshControl
                refreshing={pullToRefreshEnabled({ editMode, reordering: !!reorder }) && pullRefreshing}
                onRefresh={pullToRefreshEnabled({ editMode, reordering: !!reorder }) ? onPullRefresh : undefined}
                tintColor={PV2.actionPrimary}
              />
            ) : undefined
          }
          contentContainerStyle={[styles.scroll, { paddingBottom: TAB_BAR_HEIGHT + insets.bottom + CONTENT_END_CLEARANCE }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
          onScroll={(e) => {
            scrollYRef.current = e.nativeEvent.contentOffset.y;
            growItemsWindowNearEnd(e.nativeEvent.contentOffset.y);
            trackGrailsOnScreen(e.nativeEvent.contentOffset.y);
            navbarOnScroll(e);
          }}
          scrollEventThrottle={scrollEventThrottle}
          onLayout={(e) => {
            viewportHeightRef.current = e.nativeEvent.layout.height;
            // Where this view starts on screen — Edit Mode's auto-scroll edge.
            scrollRef.current?.getNativeScrollRef()?.measureInWindow((_x, y) => {
              scrollViewTopRef.current = y;
            });
          }}
          onContentSizeChange={(_w, h) => {
            contentHeightRef.current = h;
            clampScrollToContent(h);
            scheduleTabReveal();
          }}
          // The user scrolled first — their position wins over a pending
          // tab-switch clamp.
          onScrollBeginDrag={() => {
            clampAfterSectionChangeRef.current = false;
            cancelTabReveal();
          }}
          stickyHeaderIndices={[1]}
          scrollEnabled={!grailDragActive && !reorderDragActive}>

          {/* index 0 — shared profile showcase: identity card, Grails, and
              the owner/public action row. Grails renders here now — above
              the tab row, identically for every tab — instead of below it
              and hidden specifically for 'items' (the bug this restructure
              fixes). Always a stable top-level ScrollView child (never
              conditionally omitted), so stickyHeaderIndices={[1]} below
              always resolves to the tab row, regardless of
              profile/editMode state. */}
          <View
            onLayout={(e) => {
              // Where the Grails showcase ends — the Divider Glow pauses below it.
              showcaseBottomRef.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
            }}>
            {/* Standalone top action row — public/visitor view only. Back
                (shared BackButton, components/ui/back-button.tsx — bare
                chevron, no pill/circle/background) on the left, the Grails
                bookmark toggle on the right, vertically aligned and at the
                same bare/borderless visible scale. The bookmark used to
                live in its own row below the Grails grid (see
                ownerActionRow further down) — moved up here so the top row
                reads as one balanced back/bookmark pair, mirroring the
                reference layout this app's back buttons are standardized
                on. Owner view is untouched — this whole row doesn't
                render, so the identity card's own borderWrap.marginTop: 12
                is the only spacing above it, same as before this change. */}
            {!isOwnProfile && (
              <View style={styles.publicBackRow}>
                <BackButton fallbackHref="/(tabs)" />
                {/* Save/unsave this profile's whole Grails showcase
                    (saved_grails via useSavedGrails above) — same handler/
                    state/data source as always, only the position and bare
                    (no ownerIconBtn pill) styling changed. */}
                {currentUserId && (
                  <View style={styles.publicActions}>
                  {!blockedByMe && (
                  <TouchableOpacity
                    onPress={toggleGrailsSave}
                    disabled={savingGrails}
                    hitSlop={10}
                    style={styles.publicBookmarkBtn}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={isGrailsSaved ? 'Remove Grails bookmark' : 'Bookmark Grails'}
                    accessibilityState={{ selected: isGrailsSaved, disabled: savingGrails }}
                    testID="profile-grails-bookmark-button">
                    <IconSymbol
                      name={isGrailsSaved ? 'bookmark.fill' : 'bookmark'}
                      size={24}
                      color={isGrailsSaved ? PV2.accent : PV2.textPrimary}
                      accessible={false}
                    />
                  </TouchableOpacity>
                  )}
                  <ProfileV2VisitorMenu
                    username={profile?.username ?? ''}
                    blockedByMe={profile ? blockedByMe : null}
                    busy={blockBusy}
                    onBlock={confirmBlock}
                    onUnblock={confirmUnblock}
                    onReport={
                      profile
                        ? () =>
                            report.open({
                              type: 'profile',
                              id: userId,
                              label: `@${profile.username}`,
                              ownerId: userId,
                              ownerUsername: profile.username,
                            })
                        : undefined
                    }
                  />
                  {report.sheet}
                  </View>
                )}
              </View>
            )}

            {profile && (
              <ProfileV2IdentityCard
                username={profile.username}
                title={displayName}
                itemCount={stats.itemCount}
                avatarUri={avatarUri}
                accountNumber={profile.account_number}
                bannerVariant={editMode ? selectedBanner : resolveProfileBannerVariant(profile.banner_variant)}
                logoVariant={editMode ? selectedLogo : resolveProfileLogoVariant(profile.profile_logo_variant)}
                onAvatarPress={isOwnProfile && !saving ? handleAvatarPress : undefined}
                onPress={!editMode ? () => setDetailsExpanded((v) => !v) : undefined}
                expanded={detailsExpanded}
              />
            )}

            {/* Collector blocking: the viewer blocked this collector. Their
                posts and collection are hidden by the database; this says why
                and keeps Unblock one tap away. */}
            {!isOwnProfile && blockedByMe && profile && (
              <View style={styles.blockedNotice} accessibilityRole="summary" testID="profile-blocked-notice">
                <Text style={styles.blockedNoticeText}>{BLOCK_COPY.blockedNotice(profile.username)}</Text>
                <Pressable
                  onPress={confirmUnblock}
                  disabled={blockBusy}
                  style={({ pressed }) => [styles.blockedNoticeButton, (pressed || blockBusy) && { opacity: 0.6 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Unblock @${profile.username}`}
                  accessibilityState={{ disabled: blockBusy, busy: blockBusy }}>
                  {blockBusy ? <ActivityIndicator size="small" color={PV2.textPrimary} /> : <Text style={styles.blockedNoticeButtonText}>Unblock</Text>}
                </Pressable>
              </View>
            )}

            {/* Expandable profile-details panel — opens directly beneath
                ProfileV2IdentityCard when it's tapped, closes on a second
                tap. A plain conditional render (not absolute-positioned),
                so it pushes ProfileV2HeroCanvas/the Grails grid/tab row
                down while open and lets them return to their normal
                position when it collapses — no overlay, no modal, no
                separate route. Animated.View's entering/exiting fade
                (react-native-reanimated, already a dependency elsewhere in
                this app — grail-slot-preview.tsx, premium-empty-card.tsx —
                not a new one added for this) gives the mount/unmount a
                short, smooth transition instead of an abrupt cut. */}
            {profile && detailsExpanded && !editMode && (
              <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)}>
                <ProfileV2ExpandedDetails
                  location={profile.location ?? null}
                  bio={profile.bio ?? null}
                  website={profile.website ?? null}
                  followers={stats.followerCount}
                  following={stats.followingCount}
                  mode={isOwnProfile ? 'owner' : 'public'}
                  onEditPress={isOwnProfile ? enterEdit : undefined}
                  onToggleFollow={isOwnProfile || blockedByMe ? undefined : toggleFollow}
                  onMessagePress={isOwnProfile || blockedByMe ? undefined : handleMessage}
                  isFollowing={isFollowing}
                  followLoading={followLoading}
                  messageLoading={msgLoading}
                  onSharePress={() => setShareSheetVisible(true)}
                  onFollowersPress={() => router.push({ pathname: '/followers/[userId]', params: { userId } })}
                  onFollowingPress={() => router.push({ pathname: '/following/[userId]', params: { userId } })}
                  onOpenInboxPress={isOwnProfile ? () => router.navigate('/(tabs)/messages') : undefined}
                />
              </Animated.View>
            )}

            {/* No longer conditioned on `section` — Grails is shared
                content above every tab now, not a per-section block, so
                the old (editMode || section !== 'items') exclusion is
                gone. Still renders during edit mode too, unchanged: the
                canvas itself owns the Cancel/Save row regardless of which
                tab was active when Edit Profile was opened. */}
            {profile && (
              // Animated.View + layout (not a plain View) purely so this
              // slides smoothly to its new position when the expandable
              // details panel above it mounts/unmounts, instead of
              // snapping straight there — the panel itself still owns the
              // actual expand/collapse (this has no entering/exiting of
              // its own, nothing here renders conditionally).
              <Animated.View
                style={[styles.heroCanvasWrap, !isOwnProfile && styles.heroCanvasWrapPublic]}
                layout={LinearTransition.duration(200)}>
                <ProfileV2HeroCanvas
                  heroTheme={heroTheme}
                  themeFallbackSwatch={themeFallbackSwatch}
                  editMode={editMode}
                  saving={saving}
                  onCancelPress={cancelEdit}
                  onSavePress={handleEditProfileSave}>
                  {!editMode && (
                    <>
                  {isOwnProfile && grailReorderMode && (
                    <View style={styles.grailReorderBar}>
                      <Text style={styles.grailReorderText}>Hold and drag</Text>
                      <Text style={styles.grailReorderTitle}>Reorder Grails</Text>
                      <TouchableOpacity
                        onPress={() => setGrailReorderMode(false)}
                        disabled={savingGrailReorder}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel="Done reordering Grails">
                        {savingGrailReorder ? (
                          <ActivityIndicator size="small" color={PV2.actionPrimary} />
                        ) : (
                          <Text style={[styles.grailReorderText, styles.grailReorderDone]}>Done</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  )}
                  <ProfileV2Grid
                      // The profile OWNER's Grails showcase effect (their
                      // saved choice — or, while they edit, the draft), in
                      // the owner's banner colours, so a visitor sees
                      // exactly what the owner chose (silver-white for a
                      // black banner). Off = omitted = the grid exactly as
                      // before.
                      showcaseEffect={
                        grailsEffect !== 'off'
                          ? {
                              effect: grailsEffect,
                              ...getGrailsEffectTheme(
                                editMode ? selectedBanner : resolveProfileBannerVariant(profile?.banner_variant),
                              ),
                              active: grailsOnScreen,
                            }
                          : undefined
                      }
                      reorderMode={grailReorderMode}
                      onDragReorder={isOwnProfile ? handleGrailDragReorder : undefined}
                      onDragActiveChange={setGrailDragActive}
                      onPressDragGrail={isOwnProfile ? openGrailMenu : undefined}
                      onEnterReorder={
                        isOwnProfile && grailSlots.length >= 2 ? () => setGrailReorderMode(true) : undefined
                      }
                      slots={grailSlots}
                      loading={grailSlotsLoading}
                      error={grailSlotsError}
                      onRetry={refreshGrailSlots}
                      isOwnProfile={isOwnProfile}
                      onPressEmpty={openGrailAdd}
                      onPressItem={handleGrailItemPress}
                      onPressCollection={handleGrailCollectionPress}
                      onReplace={openGrailReplace}
                      onRemove={handleRemoveGrailSlot}
                    />
                    </>
                  )}
                </ProfileV2HeroCanvas>
              </Animated.View>
            )}

            {/* Owner-only control row — moved out of ProfileV2HeroCanvas so
                the canvas itself is dimensionally identical for owner and
                public view mode (same gridStage 32/32 padding, no action
                row inside either way). Used to also carry the public
                viewer's Back + Grails-bookmark controls; both moved up to
                the standalone top action row above the identity card (see
                publicBackRow), so this row is owner-only now — skipped
                entirely for a public viewer rather than rendered empty, so
                the grid→tab-row gap below can close up to its normal
                spacing instead of reserving room for a row with nothing in
                it. Gated by SHOW_OWNER_SAVED_ICON (its only button); with it
                off the row isn't rendered at all, so no empty, padded row
                is left behind. Hidden
                during edit mode — never coexisted with Cancel/Save when
                Back lived inside the canvas either. */}
            {profile && !editMode && isOwnProfile && SHOW_OWNER_SAVED_ICON && (
              <View style={styles.ownerActionRow}>
                {/* Saved screen (app/saved.tsx) — fully built (Saved
                    Collections/Cards/Grails, already on the signed-image
                    architecture) but had no reachable entry point anywhere
                    in the app; this row's own justifyContent: 'space-between'
                    plus this doc comment block's "Owner sees Settings/Saved"
                    already assumed a second icon here. */}
                {SHOW_OWNER_SAVED_ICON && (
                  <TouchableOpacity
                    onPress={() => router.push('/saved')}
                    hitSlop={10}
                    style={styles.ownerIconBtn}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Saved"
                    testID="profile-saved-button">
                    <IconSymbol name="bookmark.fill" size={18} color="#fff" accessible={false} />
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>

          {/* index 1 — sticky tab row. A stable slot (an empty, zero-height
              View, never an omitted one) whenever it has nothing to show —
              edit mode, or before `profile` has loaded — so
              stickyHeaderIndices={[1]} above always pins the tab row
              specifically, not whichever child happens to be second that
              render. Opaque PV2.bg background is required once this pins
              to the top: ProfileV2TabRow's own row has no background
              between/around its pills, so without this, content scrolling
              underneath would show through the gaps once pinned.
              tabRowStickyFilled adds extra opaque space BELOW the pills
              (paddingBottom only — the pills' own position is set by
              ProfileV2TabRow's own marginTop, unaffected by padding added
              after it) so bright scrolling imagery has a solid buffer
              before it reaches the pill borders, without moving the pills
              themselves. Applied only alongside a real ProfileV2TabRow, so
              an empty tabRowSticky (edit mode, or before `profile` loads)
              still collapses to true zero height. */}
          <View
            style={[styles.tabRowSticky, profile && !editMode && styles.tabRowStickyFilled]}
            // Its height marks the top of the visible content once it pins —
            // Edit Mode's auto-scroll edge.
            onLayout={(e) => {
              tabRowHeightRef.current = e.nativeEvent.layout.height;
            }}>
            {profile && !editMode && (
              <ProfileV2TabRow
                active={section}
                onChange={handleSectionChange}
                showTagged={showTaggedTab}
                bannerVariant={resolveProfileBannerVariant(profile.banner_variant)}
                onCollectionLongPress={currentUserId ? handleCollectionLongPress : undefined}
                collectionLongPressHint={
                  isOwnProfile ? 'Long press to add an item or collection' : 'Long press to search collections'
                }
                onPostsLongPress={isOwnProfile && currentUserId ? handlePostsLongPress : undefined}
                postsLongPressHint="Long press to create a post"
                onItemsLongPress={handleItemsLongPress}
                itemsLongPressHint="Long press to search items"
                // Own profile only — a visitor has no Tagged pill at all.
                onTaggedLongPress={isOwnProfile && currentUserId ? handleTaggedLongPress : undefined}
                taggedLongPressHint={isOwnProfile ? 'Long press to search tagged items' : undefined}
              />
            )}
          </View>

          {/* index 2 — selected tab body (or the edit form), scrolling
              underneath the sticky tab row above. */}
          <View
            style={styles.tabBodyWrap}
            onLayout={(e) => {
              // Where the tab body starts in the page (moves as the Grails above load).
              tabBodyTopRef.current = e.nativeEvent.layout.y;
              scheduleTabReveal();
            }}>
          {editMode ? (
            /* ── Edit Mode (owner only — unreachable otherwise, since
                 enterEdit early-returns and nothing renders the trigger
                 for a public view) ── */
            <View style={styles.editSection}>
              {lockedProfileFields.size > 0 ? (
                <Text style={styles.fieldHint} accessibilityRole="text" testID="profile-moderation-notice">
                  {PROFILE_MODERATION_COPY.notice}
                </Text>
              ) : null}
              <Text style={styles.fieldLabel}>Display Name</Text>
              <TextInput
                style={styles.fieldInput}
                value={editForm.displayName}
                onChangeText={(v) => setEditForm((p) => ({ ...p, displayName: v }))}
                placeholder="Display name"
                placeholderTextColor="rgba(255,255,255,0.35)"
                maxLength={DISPLAY_NAME_MAX_LENGTH}
                accessibilityLabel="Display name"
                editable={!lockedProfileFields.has('display_name')}
              />
              <Text style={styles.displayNameCounter}>
                {editForm.displayName.length} / {DISPLAY_NAME_MAX_LENGTH}
              </Text>

              <Text style={styles.fieldLabel}>Hero Name</Text>
              <TextInput
                style={styles.fieldInput}
                value={editForm.heroName}
                onChangeText={(v) => setEditForm((p) => ({ ...p, heroName: v }))}
                placeholder="Knicks Vault, Griffey Guy, The Ruler…"
                placeholderTextColor="rgba(255,255,255,0.35)"
                maxLength={40}
                accessibilityLabel="Hero display name"
                editable={!lockedProfileFields.has('hero_display_name')}
              />
              <Text style={styles.fieldHint}>
                Shown large on your profile. Leave blank to use your display name.
              </Text>

              {/* Tagline field intentionally hidden from this form (UI-only
                  removal) — editForm.tagline/TAGLINE_MAX_LENGTH validation
                  and the save payload below (`tagline: trimmedTagline ||
                  null`) are all left in place, so an existing stored
                  tagline still round-trips through Save unchanged; there's
                  just no control here to edit it anymore. Re-add this block
                  (it previously sat here, between Hero Name and Bio) to
                  bring the picker back. */}

              <Text style={styles.fieldLabel}>Bio</Text>
              <TextInput
                style={[styles.fieldInput, styles.bioInput]}
                value={editForm.bio}
                onChangeText={(v) => setEditForm((p) => ({ ...p, bio: v }))}
                placeholder="Tell people about yourself..."
                placeholderTextColor="rgba(255,255,255,0.35)"
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                maxLength={160}
                accessibilityLabel="Bio"
                editable={!lockedProfileFields.has('bio')}
              />

              <Text style={styles.fieldLabel}>Location</Text>
              <TextInput
                style={styles.fieldInput}
                value={editForm.location}
                onChangeText={(v) => setEditForm((p) => ({ ...p, location: v }))}
                placeholder="Las Vegas, NV"
                placeholderTextColor="rgba(255,255,255,0.35)"
                maxLength={LOCATION_MAX_LENGTH}
                accessibilityLabel="Location"
                editable={!lockedProfileFields.has('location')}
              />
              <Text style={styles.fieldHint}>City/region only — never precise coordinates.</Text>

              <Text style={styles.fieldLabel}>Website</Text>
              <TextInput
                style={styles.fieldInput}
                value={editForm.website}
                onChangeText={(v) => setEditForm((p) => ({ ...p, website: v }))}
                placeholder="cachecase.app"
                placeholderTextColor="rgba(255,255,255,0.35)"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                accessibilityLabel="Website"
                editable={!lockedProfileFields.has('website')}
              />

              <Text style={styles.sectionHeader}>Profile Banner</Text>
              {profile && (
                <ProfileV2BannerPicker
                  banner={selectedBanner}
                  logo={selectedLogo}
                  onChange={(nextBanner, nextLogo) => {
                    setSelectedBanner(nextBanner);
                    setSelectedLogo(nextLogo);
                  }}
                  preview={{
                    username: profile.username,
                    title: displayName,
                    itemCount: stats.itemCount,
                    avatarUri,
                    accountNumber: profile.account_number,
                  }}
                />
              )}

              {/* Owner-only (this whole form is): the Grails showcase
                  effect, in the banner's colours — previewed live on the
                  Grails above, saved with the rest of the profile. Off by
                  default; one effect at a time. */}
              <Text style={styles.glowLabel}>Grails Effect</Text>
              <GrailsEffectPicker
                value={selectedGrailsEffect}
                onChange={setSelectedGrailsEffect}
                colors={getGrailsEffectTheme(selectedBanner).colors}
              />

              {SHOW_HERO_THEME_PICKER && (
                <>
                  <Text style={styles.fieldLabel}>Hero Theme</Text>
                  <View style={styles.themeRow}>
                    {getHeroCanvasPickerThemes().map((t) => (
                      <TouchableOpacity
                        key={t.id}
                        style={[
                          styles.themeSwatch,
                          selectedTheme === t.id && styles.themeSwatchSelected,
                        ]}
                        onPress={() => setSelectedTheme(t.id)}
                        activeOpacity={0.8}>
                        {t.kind === 'image' ? (
                          <Image
                            source={t.asset.source}
                            style={styles.themeSwatchFill}
                            contentFit="cover"
                            contentPosition={t.asset.focalPoint}
                          />
                        ) : (
                          <LinearGradient
                            colors={t.swatch}
                            style={styles.themeSwatchFill}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                          />
                        )}
                        <Text style={styles.themeSwatchLabel}>{t.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              {SHOW_COLLECTOR_PREFERENCES && (
                <>
                  <Text style={styles.sectionHeader}>Collector Preferences</Text>
                  <ProfileV2TagEditor
                    label="Favorite Sports"
                    values={favoriteSports}
                    onChange={setFavoriteSports}
                    placeholder="Basketball"
                  />
                  <ProfileV2TagEditor
                    label="Favorite Teams"
                    values={favoriteTeams}
                    onChange={setFavoriteTeams}
                    placeholder="Lakers"
                  />
                  <ProfileV2TagEditor
                    label="Collecting Categories"
                    values={collectingCategories}
                    onChange={setCollectingCategories}
                    placeholder="Rookie Cards"
                  />
                  <ProfileV2TagEditor
                    label="Collector Tags"
                    values={collectorTags}
                    onChange={setCollectorTags}
                    placeholder="Grader, Vintage, PC Only"
                  />
                </>
              )}

              {/* Always the last thing in this form, regardless of which
                  optional sections above are currently shown/hidden: a
                  second Save at the end of the form, so a long edit doesn't
                  need a scroll back up to the canvas's Save. Same handler
                  (handleEditProfileSave) and so the same savingRef lock
                  and `saving` state as that one — never a second save path,
                  and never two saves at once. Log Out lives only in the
                  Dashboard. Extra marginTop (well past fieldLabel's own 16)
                  sets it apart from the fields above. */}
              <TouchableOpacity
                style={[styles.editSaveButton, saving && styles.editSaveButtonBusy]}
                onPress={handleEditProfileSave}
                disabled={saving}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={saving ? 'Saving profile' : 'Save profile'}
                accessibilityState={{ disabled: saving, busy: saving }}
                testID="profile-edit-save-button">
                {saving ? (
                  <View style={styles.editSaveBusyRow}>
                    <ActivityIndicator size="small" color={PV2.actionPrimary} />
                    <Text style={styles.editSaveButtonText}>Saving…</Text>
                  </View>
                ) : (
                  <Text style={styles.editSaveButtonText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            /* ── View Mode ──
                 ProfileV2TabRow (the four pills) now renders up top, directly
                 under ProfileV2IdentityCard — see the Profile V3 shell block
                 near the start of this ScrollView. Nothing here selects a
                 section anymore; this block only renders whichever
                 section's content is currently active. */
            <>
              {/* One container for whichever section is active, sized by
                  that section's own content — no shared height floor. (It
                  used to hold every tab to the posts section's measured
                  height, which for an active poster runs to several
                  screens: a one-item Tagged tab could scroll nearly a whole
                  screen of empty space. Items and Collections had already
                  been exempted for the same reason.) The ScrollView's own
                  TAB_BAR_HEIGHT+insets.bottom+CONTENT_END_CLEARANCE padding is the only space
                  below the content — just enough to lift the last row clear
                  of the floating nav. A shorter tab's scroll offset is
                  clamped on switch (clampScrollToContent). */}
              <ProfileV2SectionPage>
                {section === 'cachecase' && (
                  <>
                    <ProfileV2Identity
                      displayName={displayName}
                      username={profile?.username ?? ''}
                      tagline={profile?.tagline ?? null}
                      bio={profile?.bio ?? null}
                      location={profile?.location ?? null}
                      website={profile?.website ?? null}
                      createdAt={profile?.created_at ?? null}
                      mode={isOwnProfile ? 'owner' : 'public'}
                      onEditPress={isOwnProfile ? enterEdit : undefined}
                      onFollowPress={isOwnProfile || blockedByMe ? undefined : toggleFollow}
                      onMessagePress={isOwnProfile || blockedByMe ? undefined : handleMessage}
                      isFollowing={isFollowing}
                      followLoading={followLoading}
                      messageLoading={msgLoading}
                    />

                    <ProfileV2Stats followers={stats.followerCount} following={stats.followingCount} />
                  </>
                )}

                {/* posts/collections/items stay mounted once visited and are
                    only hidden when inactive — see visitedSections. */}
                {isSectionMounted('posts') && (
                  <View style={section !== 'posts' && styles.hiddenSection} onLayout={tabBodyLayout('posts')}>
                    <ProfileV2Posts
                      posts={profilePosts}
                      currentUserId={currentUserId}
                      onUserPress={(authorId, username) => navigateToProfile(router, currentUserId, authorId, username)}
                      onRepost={setRepostMenuFor}
                      onPostPress={(postId) => router.push({ pathname: '/post/[id]', params: { id: postId } })}
                      onSourceOwnerPress={(ownerId, username) => navigateToProfile(router, currentUserId, ownerId, username)}
                      onSourceItemPress={(itemId) => router.push({ pathname: '/item/[id]', params: { id: itemId } })}
                      onCommentPress={(postId) => router.push({ pathname: '/post-reply/[id]', params: { id: postId } })}
                      onLike={handleLike}
                      onDelete={handleDeletePost}
                      error={profilePostsError}
                      onRetry={refreshPosts}
                    />
                  </View>
                )}

                {isSectionMounted('collections') && (
                  <View style={section !== 'collections' && styles.hiddenSection} onLayout={tabBodyLayout('collections')}>
                    {reorder?.tab === 'collections' && isOwnProfile ? (
                      <ProfileV2ReorderCollections
                        folders={folders}
                        itemCounts={itemCounts}
                        onSave={saveCollectionsOrder}
                        initialActiveId={reorder.activeId}
                        onDone={exitReorder}
                        onDragActiveChange={setReorderDragActive}
                        autoScroll={reorderAutoScroll}
                      />
                    ) : (
                      <ProfileV2Collections
                        folders={folders}
                        previewEntries={previewEntries}
                        itemCounts={itemCounts}
                        onOpenFolder={openFolder}
                        onOpenItem={handleGrailItemPress}
                        onOpenChildFolder={openFolder}
                        onAddItem={isOwnProfile ? addFolderItem : undefined}
                        onCreatePress={isOwnProfile ? () => router.push('/(tabs)/collection' as any) : undefined}
                        onCreateFolderPress={isOwnProfile ? () => setShowCreateFolderModal(true) : undefined}
                        layout={collectionsView}
                        onLongPressCollection={isOwnProfile ? (folder) => enterReorder('collections', folder.id) : undefined}
                      />
                    )}
                  </View>
                )}
                {/* Background cover warmup for this profile's first few
                    folders (signing + bytes) — mounts the first time the
                    Collection tab is selected on this profile (the same
                    visitedSections latch as the tab body), identical for the
                    owner and a visitor (`folders` is already public-only for
                    a visitor). Outside the hidden tab wrapper so switching
                    tabs mid-warmup doesn't stall it. See FolderCoverWarmup. */}
                {isSectionMounted('collections') && <FolderCoverWarmup folders={folders} />}

                {section === 'transfer' && isOwnProfile && BETA_FEATURES.transfers && (
                  <TransactionsList currentUserId={currentUserId} onViewAll={handleOpenTransfers} />
                )}

                {isSectionMounted('items') && (
                  <View style={section !== 'items' && styles.hiddenSection} onLayout={tabBodyLayout('items')}>
                    {reorder?.tab === 'items' && isOwnProfile ? (
                      <ProfileV2ReorderItems
                        items={allItems}
                        layout={itemsView}
                        ownerId={userId}
                        onSave={saveItemsOrder}
                        initialActiveId={reorder.activeId}
                        onDone={exitReorder}
                        onDragActiveChange={setReorderDragActive}
                        autoScroll={reorderAutoScroll}
                        renderLimit={itemsRenderLimit}
                      />
                    ) : (
                      <ProfileV2ItemsGrid
                        items={allItems}
                        loading={allItemsLoading}
                        onPressItem={handleGrailItemPress}
                        layout={itemsView}
                        ownerId={userId}
                        isOwnProfile={isOwnProfile}
                        onLongPressItem={isOwnProfile ? (item) => enterReorder('items', item.id) : undefined}
                        renderLimit={itemsRenderLimit}
                        // Owner only: Add Item, choosing its collection there.
                        onAddItemPress={isOwnProfile ? () => router.push('/item/new') : undefined}
                      />
                    )}
                  </View>
                )}

                {/* Tagged: the Items / Collections you've bookmarked
                    (saved_cards / saved_folders via useSavedAll). Private
                    — own profile only; collector-tagged content is no
                    longer listed here. Same navigation handlers Grails
                    already uses for an item/collection tap — no parallel
                    navigation path. */}
                {section === 'tagged' && showTaggedTab && !!currentUserId && (
                  <View onLayout={tabBodyLayout('tagged')}>
                    <ProfileV2Tagged
                      userId={currentUserId}
                      onPressItem={handleGrailItemPress}
                      onPressFolder={handleGrailCollectionPress}
                      onCardsChange={setTaggedCards}
                      onEmptyStateChange={setTaggedEmptyState}
                    />
                  </View>
                )}

              </ProfileV2SectionPage>
            </>
          )}
          </View>

        </ScrollView>
      </KeyboardAvoidingView>

      <GrailSlotChooser target={grailChooserTarget} onClose={closeGrailChooser} />
      {isOwnProfile && (
        <GrailActionMenu
          slot={grailMenuSlot}
          onReplace={(slot) => chooseGrailAction('replace', slot)}
          onRemove={(slot) => chooseGrailAction('remove', slot)}
          onClose={() => setGrailMenuSlotId(null)}
          onDismiss={handleGrailMenuDismiss}
        />
      )}

      {profile && (
        <ShareSheet
          visible={shareSheetVisible}
          onClose={() => setShareSheetVisible(false)}
          heading="Share Profile"
          imageUri={profile.avatar_url}
          imageShape="circle"
          title={displayName}
          subtitle={`@${profile.username}`}
          feed={{ kind: 'unsupported', subtitle: 'Not available for profiles yet' }}
          dm={{ kind: 'unsupported', subtitle: 'Not available for profiles yet' }}
          onShareElsewhere={handleShareProfileElsewhere}
        />
      )}
      {grailsShareRenderer}

      {isOwnProfile && currentUserId && (
        <ProfileV2TaggedSearchSheet
          visible={showTaggedSearch}
          items={taggedCards}
          onClose={() => setShowTaggedSearch(false)}
          onSelect={(item) => {
            setShowTaggedSearch(false);
            handleGrailItemPress(item);
          }}
        />
      )}

      {profile && (
        <ProfileV2ItemSearchSheet
          visible={showItemSearch}
          ownerId={userId}
          ownerName={displayName}
          isOwnProfile={isOwnProfile}
          items={allItems}
          toggle={listViewSwitch(itemsView, setItemsView)}
          onClose={() => setShowItemSearch(false)}
          onSelect={(item) => {
            setShowItemSearch(false);
            handleGrailItemPress(item);
          }}
        />
      )}

      {!isOwnProfile && profile && (
        <ProfileV2CollectionSearchSheet
          visible={showCollectionSearch}
          ownerId={userId}
          ownerName={displayName}
          toggle={listViewSwitch(collectionsView, setCollectionsView)}
          onClose={() => setShowCollectionSearch(false)}
          onSelect={(collection) => {
            setShowCollectionSearch(false);
            openFolder(collection);
          }}
        />
      )}

      {isOwnProfile && currentUserId && (
        <CreateMenu visible={showCreateMenu} onClose={() => setShowCreateMenu(false)} />
      )}

      {isOwnProfile && currentUserId && (
        <CollectionAddMenu
          visible={showAddMenu}
          onClose={() => setShowAddMenu(false)}
          onAddFolder={() => {
            setShowAddMenu(false);
            setShowCreateFolderModal(true);
          }}
          onAddItem={() => {
            setShowAddMenu(false);
            router.push('/item/new');
          }}
          // Search Collections at the top of the owner's Add menu — every
          // one of their own collections, nested ones included.
          search={{
            ownerId: currentUserId,
            onSelect: (collection) => {
              setShowAddMenu(false);
              openFolder(collection);
            },
          }}
          // The "List View" switch — the same row as Search Items / Search
          // Collections, set apart below the actions.
          toggleOption={listViewSwitch(collectionsView, setCollectionsView)}
        />
      )}

      {isOwnProfile && currentUserId && (
        <CreateFolderModal
          visible={showCreateFolderModal}
          userId={currentUserId}
          onClose={() => setShowCreateFolderModal(false)}
          onCreated={() => {
            setShowCreateFolderModal(false);
            refreshFolders();
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Mounted-but-inactive tab body (see visitedSections): out of layout and
  // the accessibility tree, but its components and images stay alive.
  hiddenSection: {
    display: 'none',
  },
  // Grail reorder controls — a slim row directly above the Grails grid.
  grailReorderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  grailReorderText: {
    fontSize: 13,
    fontWeight: '600',
    color: PV2.textSecondary,
  },
  grailReorderTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: PV2.textPrimary,
  },
  grailReorderDone: {
    color: PV2.actionPrimary,
    fontWeight: '700',
  },
  container: {
    flex: 1,
    backgroundColor: PV2.bg,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {},
  // No margin — the identity header→grid gap is now owned entirely by
  // ProfileV2HeroCanvas's own gridStage.paddingTop (Profile V3
  // background-removal/spacing pass), so the grid sits almost flush
  // under the header instead of being pushed down an extra step here.
  heroCanvasWrap: {},
  // Public viewer only. Originally pulled the tab row up below the grid
  // (via a negative marginBottom) so it sat ~8px below the grid instead of
  // the owner case's larger design gap — that gap used to also have
  // ownerActionRow's public Back/bookmark row stacked on top of it (another
  // ~50-60px) before both those controls moved to the top action row, and
  // this closed the resulting oversized gap without touching the shared
  // TAB_CONTENT_TOP_GAP/TabRow marginTop themselves, since those also
  // govern the owner case and the tab-row→tab-body gap for all four tabs.
  // No-op now (was -18, then -2 as the owner gap itself got trimmed,
  // default-load-fold passes): the owner gap is down to 6px, already
  // tighter than that original ~8px public target, so public and owner
  // converge on the same gap and no further pull-up is needed — a
  // negative value here now would only overlap the grid with the tab row.
  heroCanvasWrapPublic: {},
  // Opaque backdrop for the sticky tab row (ScrollView's stickyHeaderIndices
  // index 1) — matches the screen's own background so scrolled content
  // underneath doesn't show through ProfileV2TabRow's own transparent gaps
  // once this is pinned to the top. No height/padding of its own: when
  // empty (edit mode, or before `profile` loads) it must collapse to zero,
  // not just render an empty colored strip.
  tabRowSticky: {
    backgroundColor: PV2.bg,
  },
  // Extra solid space below the pills only — does not move them (their own
  // marginTop, inside ProfileV2TabRow, is untouched) and does not affect
  // the sticky pin threshold (governed by this wrapper's own top edge,
  // unaffected by its bottom padding). Trimmed from 8 to 4 — 8 read as too
  // much extra box beneath the pills.
  tabRowStickyFilled: {
    paddingBottom: 4,
  },
  // The one shared gap between the (sticky) tab row and whichever tab's
  // content follows — TAB_CONTENT_TOP_GAP, matching the Grails→tab-row gap
  // for a symmetric divider. Every tab body relies on this alone for its
  // starting offset now; ProfileV2Posts/ProfileV2Collections/
  // ProfileV2ItemsGrid no longer carry their own separate top margin (that
  // was the actual source of the three tabs starting at three different
  // heights).
  tabBodyWrap: {
    marginTop: TAB_CONTENT_TOP_GAP,
  },
  // Owner-only now (see the render site) — the Saved shortcut, gated by
  // SHOW_OWNER_SAVED_ICON.
  ownerActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
  },
  // Top action row, public/visitor profile only — BackButton on the left,
  // the Grails-bookmark toggle on the right (see publicBookmarkBtn below),
  // vertically centered and balanced across the row. Neither carries a
  // background/border/radius (contrast ownerIconBtn's filled circle below,
  // used for Settings/Saved), matching the reference layout this app's
  // back buttons are standardized on. SafeAreaView(edges: ['top']) on the
  // screen's own container already clears the status bar/notch, so this
  // only needs a small amount of its own breathing room above
  // ProfileV2IdentityCard (borderWrap.marginTop: 12 in
  // profile-v2-identity-card.tsx) below it.
  publicActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  blockedNotice: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PV2.border,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  blockedNoticeText: {
    color: PV2.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  blockedNoticeButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: PV2.border,
  },
  blockedNoticeButtonText: {
    color: PV2.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  publicBackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 8,
  },
  // Same 44x44 invisible touch target / bare-icon treatment as the shared
  // BackButton (components/ui/back-button.tsx) it sits opposite — no
  // background/border/radius, only size and centering, so the two ends of
  // publicBackRow read as one balanced pair.
  publicBookmarkBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editSection: {
    padding: 16,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: PV2.textSecondary,
    marginTop: 16,
    marginBottom: 6,
  },
  // Edit Profile's Grails Effect heading, above GrailsEffectPicker (under
  // the banner picker).
  glowLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: PV2.textPrimary,
    marginTop: 16,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: PV2.textSecondary,
    marginTop: 28,
    marginBottom: 4,
  },
  fieldHint: {
    fontSize: 12,
    color: PV2.textTertiary,
    marginTop: 5,
  },
  // Live "N / DISPLAY_NAME_MAX_LENGTH" counter directly under the Display
  // Name input — same muted size/color/top-spacing as fieldHint above, just
  // right-aligned to sit under the input's own right edge instead of
  // reading as a left-aligned hint line.
  displayNameCounter: {
    fontSize: 11,
    color: PV2.textTertiary,
    marginTop: 5,
    textAlign: 'right',
  },
  fieldInput: {
    borderWidth: 1,
    borderColor: PV2.panelBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    backgroundColor: PV2.panel,
    color: '#fff',
  },
  bioInput: {
    height: 100,
    paddingTop: 12,
  },
  // Edit Profile's bottom Save. Full-width row, same dark panel/border
  // language as fieldInput above (the layout Log Out had); blue label, the
  // theme's color for a normal action like save (red is for destructive
  // ones). marginTop is well past fieldLabel's own
  // 16 so this reads as the form's closing action rather than one more
  // field. minHeight (not just padding) guarantees the ≥44px touch target
  // regardless of the label's own line height.
  editSaveButton: {
    marginTop: 40,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PV2.panelBorder,
    backgroundColor: PV2.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editSaveButtonBusy: {
    opacity: 0.7,
  },
  editSaveBusyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editSaveButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: PV2.actionPrimary,
  },
  // "Profile saved" — shown briefly over the top of the profile after an
  // Edit Profile save. Absolutely positioned and pointerEvents="none", so
  // it never moves the content or catches a tap.
  savedNotice: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PV2.panelBorder,
    backgroundColor: PV2.panel,
  },
  savedNoticeText: {
    fontSize: 14,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  themeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  themeSwatch: {
    alignItems: 'center',
    gap: 6,
    padding: 6,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  themeSwatchSelected: {
    borderColor: PV2.actionPrimary,
  },
  themeSwatchFill: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  themeSwatchLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: PV2.textSecondary,
  },
});

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CollectionAddMenu } from '@/components/collection/collection-add-menu';
import { PREVIEW_CARD_ASPECT_RATIO } from '@/components/collection/collection-preview-card';
import { CollectionSearchBar } from '@/components/collection/collection-search-bar';
import { CollectionReorderGrid, type ReorderGridAutoScroll } from '@/components/collection/collection-reorder-grid';
import { CreateFolderModal } from '@/components/collection/create-folder-modal';
import { FolderCommentsSheet } from '@/components/collection/folder-comments-sheet';
import { EngagementRail, type EngagementRailAction } from '@/components/engagement/engagement-rail';
import { ShareSheet } from '@/components/share/share-sheet';
import { FolderCoverAdjuster } from '@/components/collection/folder-cover-adjuster';
import { FolderCoverImage } from '@/components/collection/folder-cover-image';
import { ArtworkReflectionBelow, ItemArtworkHeaderReflection } from '@/components/item-detail/item-artwork-reflection';
import { ItemPanelGlowBorder } from '@/components/item-detail/item-panel-glow-border';
import { getNestedFolderTileImage } from '@/components/collection/nested-folder-tile-image';
import { FolderCoverItemPicker } from '@/components/collection/folder-cover-item-picker';
import { FolderCoverMenu } from '@/components/collection/folder-cover-menu';
import { GalleryCommentsSheet } from '@/components/collection/gallery-comments-sheet';
import { FolderEditModal } from '@/components/collection/folder-edit-modal';
import { AddExistingItemsModal } from '@/components/collection/add-existing-items-modal';
import { AddToCollectionsModal } from '@/components/item-detail/add-to-collections-modal';
import { MoveItemModal } from '@/components/item-detail/move-item-modal';
import { AnchoredMenu, menuStyles, useAnchoredMenu } from '@/components/profile-v2/profile-v2-anchored-menu';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { CollectorTagSheet } from '@/components/tagging/collector-tag-sheet';
import { useReportFlow } from '@/components/moderation/report-sheet';
import { BackButton } from '@/components/ui/back-button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { FOLDER_COVER_ASPECT_RATIO, FOLDER_COVER_RADIUS } from '@/constants/folder-cover';
import {
  type CollectionGridEntry,
  compareGridEntriesByRecency,
  NO_PLAYER_KEY,
  itemMatchesSearch,
  useChildFolders,
  useFolderTally,
  useItems,
} from '@/hooks/use-collection';
import { useFolderLikes } from '@/hooks/use-folder-likes';
import { useSavedFolder } from '@/hooks/use-saved';
import { tagIconAction } from '@/lib/tag-icon-action';
import { useCollectionItemSearch } from '@/hooks/use-item-search';
import {
  invalidateFolderCoversForItemChange,
  invalidateSignedFolderCover,
  FOLDER_HEADER_COVER_TIER,
  peekCachedSignedFolderCover,
  prefetchFolderHeaderCover,
  useSignedFolderCovers,
} from '@/hooks/use-signed-folder-covers';
import { prefetchItemDetailImages, useSignedItemImages } from '@/hooks/use-signed-item-images';
import { useScrollResponsiveNavbar } from '@/hooks/use-scroll-responsive-navbar';
import { useTaggingAvailable } from '@/hooks/use-tagging-available';
import { useCommentCount } from '@/hooks/use-comment-count';
import { useAuth } from '@/lib/auth';
import { folderMetadataLine } from '@/lib/folder-metadata';
import { applySavedOrder, type GridGeometry, reconcileOrder, sameOrder } from '@/lib/grid-reorder';
import { COMPACT_IMAGE_TIER, DETAIL_IMAGE_TIER } from '@/lib/image-tiers';
import { folderCoverCacheKey, itemImageCacheKey } from '@/lib/private-image-cache-key';
import { invalidateOwnProfileCache } from '@/lib/own-profile-cache';
import { deleteFolderCover, uploadFolderCover } from '@/lib/storage';
import {
  classifyStorageUploadFailure,
  COLLECTION_COVER_RULES,
  prepareFailureAlert,
  uploadFailureAlert,
  UploadImagePrepareError,
} from '@/lib/upload-image-plan';
import { prepareImageForUpload } from '@/lib/upload-images';
import { clearPreviousShareImages, prepareFolderShareImage } from '@/lib/share/share-image';
import { shareElsewhere } from '@/lib/share/share-target';
import { fetchPlacementCounts, removeItemsFromCollection } from '@/lib/collection-memberships';
import {
  COLLECTION_DISPLAY_OPTIONS,
  COLLECTION_ITEM_FILTERS,
  displayModeLabel,
  itemsForDisplay,
  type CollectionDisplayMode,
  type CollectionItemFilter,
} from '@/lib/collection-display';
import { fetchItemViewCounts } from '@/lib/collection-item-view-counts';
import { VIEW_TRACKING_SINCE } from '@/lib/item-views';
import { itemsOnlyInOneCollection } from '@/lib/collection-membership-rules';
import { supabase } from '@/lib/supabase';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';
import type { CollectionItem, Folder, FolderCoverCrop } from '@/types';
import { foldersAffectedBy } from '@/lib/folder-cover-invalidation';

// Wraps expo-image's Image so the hero's overlay layer can drive its
// opacity from a Reanimated shared value on the UI thread.
const AnimatedExpoImage = Animated.createAnimatedComponent(Image);

// Swipe-to-advance threshold for the hero preview — below this, the
// gesture is treated as a tap/scroll attempt, not a page change.
const HERO_SWIPE_THRESHOLD = 40;
// Fixed crossfade duration for hero image transitions (swipe or grid tap).
const HERO_TRANSITION_DURATION = 240;
// Top-biased focal crop for the hero image — expo-image's own contentFit
// "cover" + contentPosition combination, not a manual translateY hack.
// top: '0%' means the source image's own top edge is never cropped (excess
// height is trimmed from the bottom instead), so a card's face/upper body
// stays fully visible. Applied identically to every hero image layer.
const HERO_IMAGE_CONTENT_POSITION = { top: '0%', left: '50%' } as const;

// FOLDER_COVER_ASPECT_RATIO/FOLDER_COVER_RADIUS now live in
// constants/folder-cover.ts, shared with FolderCoverAdjuster/
// FolderCoverImage so the adjust-cover preview stays exactly WYSIWYG with
// this screen's own hero banner (below).

type OwnerProfile = {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

// Dense, edge-to-edge Instagram-profile-grid density. Gap is applied via
// FlatList's own contentContainerStyle/columnWrapperStyle gap support — no
// per-item margin math, no ItemSeparatorComponent (unreliable with
// numColumns > 1). GRID_PAGE_PADDING is 0 (the grid runs flush to both
// screen edges, like Instagram's) but is named explicitly, rather than left
// as an implicit assumption, so cardThumbWidth below reads as the exact
// "(available width - left/right padding - total column gaps) / columns"
// formula and stays correct if page padding is ever reintroduced.
const CARD_NUM_COLUMNS = 3;
const GRID_PAGE_PADDING = 0;
// How far below the cover its artwork reflection reaches.
const COVER_REFLECTION_BELOW_HEIGHT = 200;
// Over how much scrolling (pt) the sticky filter row's background fades in
// before it pins.
const STICKY_BAR_SOLID_FADE = 48;
// The filter row is a panel with rounded top corners laid over the cover's
// bottom edge — Item Detail's information panel's radius and overlap
// (app/item/[id].tsx INFO_PANEL_RADIUS / INFO_PANEL_OVERLAP).
const FILTER_PANEL_RADIUS = 30;
const FILTER_PANEL_OVERLAP = 28;
// The panel's illuminated outline fades out down its sides within about
// the filter row's own height (no outline along the bottom).
const FILTER_PANEL_SIDE_FADE = 44;
// Pinned, the panel's corners show the header's artwork band (not the grid
// scrolling under them); it fades in over the last few points before the
// pin, when the cover has all but gone under the header.
const FILTER_PANEL_CORNER_FADE = 8;
// The cover overlay's own bottom inset (raised by the overlap above it).
const COVER_OVERLAY_PADDING_BOTTOM = 6;
const GRID_GAP = 1;
// 0 — square, 90-degree tile corners, matching Instagram's own profile
// grid. Distinct from the shared PREVIEW_CARD_RADIUS (12, used by the
// Collection tab's horizontal previews, which stays rounded) — scoped to
// this grid's own `thumb` style only, so the Collection tab's preview
// cards are unaffected. This is the tile's only radius; `thumb`'s
// overflow:'hidden' clips both the real Image and the thumbPlaceholder
// fallback to it (neither sets its own radius), so 0 here squares off
// both at once.
const GRID_CARD_RADIUS = 0;

// Phase 2 bulk action bar — the extra vertical clearance it needs above
// the global floating tab bar's own reserved space (TAB_BAR_HEIGHT +
// insets.bottom), so the bar never overlaps the last grid row and the last
// grid row is never scrollable-behind it. Covers the bar's own gap above
// the tab pill (16, see its render-site bottom offset below) plus its
// rendered height (padding + one line of text/button content, ~54) with a
// small margin — approximate on purpose, not measured via onLayout, since
// slightly over-reserving scroll padding has no visible downside here.
const BULK_BAR_RESERVED_HEIGHT = 96;

// The global floating tab bar's gap above the bottom inset (components/
// navigation/global-floating-tab-bar.tsx's BAR_BOTTOM_GAP) — the bottom edge
// of the visible area Reorder mode's edge auto-scroll measures against.
const FLOATING_NAV_BOTTOM_GAP = 4;

// Default (non-card-mode) grid only — the FlatList's own `data` there is no
// longer CollectionGridEntry[] directly (which relied on FlatList's built-in
// numColumns row-grouping). To get a native sticky header (stickyHeaderIndices)
// for the black title/info panel, that panel has to be a real, independently
// addressable row inside the SAME FlatList as the grid — not a sibling
// rendered above it — so numColumns/columnWrapperStyle's automatic grouping
// (which only ever produces uniform item rows) is replaced with rows chunked
// by hand ahead of time, with the sticky bar prepended as its own row. Card
// mode (isCardMode) is untouched and still uses the original
// numColumns-based FlatList — this type/the grid-row chunking below is not
// used there.
//
// Reorder mode swaps the grid rows for ONE 'reorderGrid' row (after a
// one-line 'reorderHint') in this SAME FlatList: the folder's items as the
// same 3-column grid, arranged by drag and drop (components/collection/
// collection-reorder-grid.tsx). Child folders aren't reorderable and aren't
// shown there. The Move list ('moveHint'/'moveItem') swaps the rows for one
// compact list row per item.
type FolderGridRow =
  | { kind: 'sticky' }
  // The folder's optional Description + "Year · Type · Genre" line, right
  // under the sticky panel — a normal scrolling row (never part of the
  // pinned panel, which stays compact), only present when the folder has
  // any metadata and only in the plain grid/empty views.
  | { kind: 'row'; entries: CollectionGridEntry[]; isLast: boolean }
  | { kind: 'empty' }
  | { kind: 'reorderHint' }
  | { kind: 'reorderGrid' }
  | { kind: 'moveHint' }
  | { kind: 'moveItem'; item: CollectionItem };

// The compact list's header button, per action (see listAction).
const LIST_ACTION_LABEL = { move: 'Move', add: 'Add To', remove: 'Remove' } as const;

// Move list row — thumbnail height (card-ratio width), and the row's
// vertical padding around it: 56 + 2 * 8 = 72pt rows, several times denser
// than the 3-column card grid.
const REORDER_THUMB_HEIGHT = 56;
const REORDER_ROW_PADDING_V = 8;

// "2018 · Topps Chrome · PSA 10" — fields already on every loaded item, no
// extra fetch. Empty parts are skipped; an item with none gets no line.
function reorderRowMetadata(item: CollectionItem): string {
  const grade = [item.grading_company, item.grade].filter(Boolean).join(' ');
  return [item.year, item.brand, grade].filter(Boolean).join(' · ');
}

// The gallery for one folder. The default view (no `player` route param)
// renders every CollectionItem in the folder directly, one tile each — no
// automatic grouping by player. The same screen also still answers a
// `player` param (isCardMode below) by filtering to just that player's
// cards inside the identical grid, and keeps its own hero-carousel header
// and per-player gallery-comments thread (hooks/use-gallery-comments.ts) —
// nothing currently links to that mode, but it's left intact rather than
// deleted, since an explicit user-created-grouping feature could reuse this
// same filtered-view plumbing later; only the *automatic* player grouping
// that used to run by default has been removed.
export default function CollectionFolderScreen() {
  const params = useLocalSearchParams<{
    folderId?: string | string[];
    title?: string | string[];
    player?: string | string[];
  }>();

  // Expo Router params can be string or string[] — always take the first value.
  const folderId = Array.isArray(params.folderId) ? params.folderId[0] : params.folderId;
  const passedTitle = Array.isArray(params.title) ? params.title[0] : params.title;
  const activePlayer = Array.isArray(params.player) ? params.player[0] : params.player;

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { onScroll: navbarOnScroll, scrollEventThrottle } = useScrollResponsiveNavbar();

  const { session } = useAuth();
  const currentUserId = session?.user?.id;
  // Content reporting (lib/content-reports.ts): someone else's collection.
  const report = useReportFlow(currentUserId);
  // Same identity the signed-image hooks below already key their own
  // caches by (hooks/use-signed-item-images.ts, hooks/
  // use-signed-folder-covers.ts) — reused here only to build stable
  // expo-image cacheKeys (Phase 2 of the private-image caching upgrade —
  // see lib/private-image-cache-key.ts). Never a second identity concept.
  const identity = currentUserId ?? 'anon';

  // Existing hook (hooks/use-collection.ts) — already filters
  // collection_items by folder_id and orders newest-first. Not duplicated,
  // and shared by both grouping mode and card mode below.
  const { items, loading, error: itemsError, refresh: refreshItems } = useItems(folderId);

  // Direct children of this folder only (never grandchildren) — nested
  // Collections Piece 1. RLS (folder_is_effectively_visible) already
  // enforces recursive ancestor privacy for whoever is viewing, so this
  // hook does no privacy filtering of its own; see hooks/use-collection.ts.
  const { folders: childFolders, refresh: refreshChildFolders } = useChildFolders(folderId);

  // Header tally ("69 items | 3 collections") — total active items across
  // this folder AND every nested gallery, plus its direct child galleries,
  // from one aggregate RPC (never item rows). Both numbers arrive together,
  // so the label never shows a half-loaded pair. The hook never loads on
  // its own — the focus effect below is its single trigger (it also fires
  // on the initial focus), so opening the screen makes one request.
  const { tally, status: tallyStatus, refresh: refreshTally } = useFolderTally(folderId);

  // Legacy app/folder/[id].tsx refreshed on focus so returning here after
  // adding a card (or from any other entry point) shows it immediately —
  // preserved since Profile/Saved/public-profile now land on this screen.
  // Child folders are refreshed the same way, e.g. after creating one.
  useFocusEffect(
    useCallback(() => {
      refreshItems();
      refreshChildFolders();
      refreshTally();
    }, [refreshItems, refreshChildFolders, refreshTally]),
  );

  // Folder record itself (name, owner, visibility, cover) — this screen used
  // to rely solely on the `title` route param, but now that every folder
  // entry point (Profile, public profiles, Saved) routes here instead of the
  // legacy app/folder/[id].tsx, it needs the real row to enforce ownership
  // and privacy the same way that screen did.
  const [folder, setFolder] = useState<Folder | null>(null);
  const [folderLoading, setFolderLoading] = useState(true);
  // Distinct from "folder is null because it genuinely doesn't exist" —
  // see loadFolder below. Only a real request failure sets this.
  const [folderError, setFolderError] = useState<string | null>(null);
  const [ownerProfile, setOwnerProfile] = useState<OwnerProfile | null>(null);
  // Your own username/avatar for the navigation header on your own
  // collection (ownerProfile above is only loaded for someone else's).
  const [ownHeaderProfile, setOwnHeaderProfile] = useState<OwnerProfile | null>(null);
  useEffect(() => {
    if (!currentUserId) return;
    let cancelled = false;
    supabase
      .from('profiles')
      .select('username, display_name, avatar_url')
      .eq('id', currentUserId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data) setOwnHeaderProfile(data as OwnerProfile);
      });
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);
  const [editVisible, setEditVisible] = useState(false);
  // Add Folder / Add Item chooser (same CollectionAddMenu the root
  // Collections screen uses) and the folder-creation sheet it can open —
  // nested Collections Piece 1. Add Item still routes through the existing
  // addCard() below; Add Folder opens CreateFolderModal with this folder's
  // id as the new folder's parent_folder_id.
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showCreateFolderModal, setShowCreateFolderModal] = useState(false);
  // Folder cover/hero — FolderCoverMenu (Choose from Folder / Choose from
  // Photo Library / Remove Cover) opened from FolderEditModal's own
  // "Change Cover" row; FolderCoverItemPicker is the "Choose from Folder"
  // sub-flow, reusing this screen's own already-loaded items/signedUrls.
  const [showCoverMenu, setShowCoverMenu] = useState(false);
  const [showCoverItemPicker, setShowCoverItemPicker] = useState(false);
  // Both "Choose from Folder" (tap an item) and "Choose from Library"
  // (pick a photo, native editing disabled) converge on this single
  // FolderCoverAdjuster instance instead of saving immediately — one
  // shared crop/zoom/reposition UI for both sources, never a second
  // cropper. `kind` distinguishes them only for handleSaveAdjustedCover's
  // own persistence branch below (an 'item' cover just points at that
  // item's existing image; a 'library' cover still needs its local uri
  // uploaded to Storage first) — FolderCoverAdjuster itself only ever
  // reads the common `uri` field. Non-null exactly while the adjuster is
  // open.
  const [adjustingCover, setAdjustingCover] = useState<
    | { kind: 'item'; item: CollectionItem; uri: string }
    | { kind: 'library'; uri: string }
    | null
  >(null);
  // "Choose from Folder" pick waiting for its own 'detail' URL: the adjuster
  // frames the photo across the full hero width, where the grid's 500px
  // preview would look soft, so it opens once ONLY this one item's detail
  // URL resolves (see the effect below) instead of borrowing a preview URL.
  const [pendingCoverItem, setPendingCoverItem] = useState<CollectionItem | null>(null);
  const { urls: pendingCoverUrls } = useSignedItemImages(
    pendingCoverItem?.primary_image_id ? [pendingCoverItem.primary_image_id] : [],
    DETAIL_IMAGE_TIER,
  );
  useEffect(() => {
    const imageId = pendingCoverItem?.primary_image_id;
    if (!pendingCoverItem || !imageId) return;
    const uri = pendingCoverUrls.get(imageId);
    if (!uri) return;
    setAdjustingCover({ kind: 'item', item: pendingCoverItem, uri });
    setPendingCoverItem(null);
  }, [pendingCoverItem, pendingCoverUrls]);
  const [savingCover, setSavingCover] = useState(false);
  // iOS only — set right before closing FolderCoverMenu when the user picks
  // "Choose from Photo Library," then consumed by that Modal's onDismiss
  // (see runLibraryCoverPick below for why launchImageLibraryAsync can't
  // just be called synchronously after setShowCoverMenu(false)).
  const pendingLibraryPickRef = useRef(false);
  const [commentsVisible, setCommentsVisible] = useState(false);
  // Separate from commentsVisible/FolderCommentsSheet (whole-folder
  // comments, grouping mode) — the gallery/card-mode comment thread is its
  // own, scoped to this folder+player group. See GalleryCommentsSheet.
  const [galleryCommentsVisible, setGalleryCommentsVisible] = useState(false);

  const {
    likeCount,
    liked,
    inFlight: folderLikeInFlight,
    toggle: toggleFolderLike,
  } = useFolderLikes(folderId, currentUserId);
  // Comment counts for the engagement rail — the same rows each comments
  // sheet lists, re-counted when that sheet closes.
  const { count: folderCommentCount, refresh: refreshFolderCommentCount } = useCommentCount(
    'folder_comments',
    folderId ? { folder_id: folderId } : null,
  );
  const { count: galleryCommentCount, refresh: refreshGalleryCommentCount } = useCommentCount(
    'gallery_comments',
    folderId && activePlayer ? { folder_id: folderId, player_key: activePlayer } : null,
  );

  // Request-identity guard — plain incrementing counter, not
  // AbortController: loadFolder is called from two places (the mount/
  // folderId-change effect below, and a Retry button), so a stale response
  // from an older call (superseded by a folderId change or a manual Retry
  // while the first was still in flight) must never win a race and commit
  // over a newer call's result. Every async continuation below re-checks
  // isCurrent() immediately before it's about to touch folder/folderError/
  // ownerProfile/folderLoading state; a superseded call's checks all fail
  // and it simply stops without touching anything.
  const folderRequestIdRef = useRef(0);

  // Reusable so both the mount/folderId-change effect below and a Retry
  // action can call the exact same loader — no duplicated fetch logic.
  //
  // error.code === 'PGRST116' is .single()'s own "legitimately no such
  // row" signal (0 rows matched) — covers both a genuinely deleted/
  // nonexistent folder and one hidden by RLS, which are indistinguishable
  // by design (RLS isn't meant to leak existence) and aren't something to
  // separate further. Any other error, or a thrown exception, is a real
  // request failure and must never be represented as "Collection not
  // found."
  const loadFolder = useCallback(async () => {
    const requestId = ++folderRequestIdRef.current;
    const isCurrent = () => folderRequestIdRef.current === requestId;

    if (!folderId) {
      if (isCurrent()) setFolderLoading(false);
      return;
    }
    setFolderLoading(true);
    try {
      const { data, error: queryError } = await supabase
        .from('folders')
        .select('*')
        .eq('id', folderId)
        .single();

      if (!isCurrent()) return;

      if (queryError) {
        if (queryError.code === 'PGRST116') {
          setFolder(null);
          setFolderError(null);
        } else {
          console.error('[CollectionFolderScreen] folder query failed:', queryError.message, queryError);
          setFolderError(queryError.message);
        }
        return;
      }

      setFolder(data as Folder);
      setFolderError(null);

      // Owner-profile enrichment — best-effort: the folder itself already
      // loaded successfully above, so a failure here must never set
      // folderError or clear `folder`, only leave ownerProfile unset. Same
      // isCurrent() guard as the primary query, since this is still part
      // of the same requestId's lifecycle.
      if (data.user_id !== currentUserId) {
        try {
          const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('username, display_name, avatar_url')
            .eq('id', data.user_id)
            .single();
          if (!isCurrent()) return;
          if (profileError) {
            console.error(
              '[CollectionFolderScreen] owner profile lookup failed (best-effort):',
              profileError.message,
              profileError,
            );
          } else if (profile) {
            setOwnerProfile(profile as OwnerProfile);
          }
        } catch (profileErr) {
          if (!isCurrent()) return;
          console.error('[CollectionFolderScreen] owner profile lookup failed (best-effort):', profileErr);
        }
      }
    } catch (e) {
      if (!isCurrent()) return;
      // A thrown exception from the primary folder query — never converted
      // into "not found"; folderError makes the failure explicit instead.
      console.error('[CollectionFolderScreen] folder load failed:', e);
      setFolderError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      // A superseded request must never clear folderLoading out from under
      // whichever newer request is now responsible for it.
      if (isCurrent()) setFolderLoading(false);
    }
  }, [folderId, currentUserId]);

  useEffect(() => {
    loadFolder();
  }, [loadFolder]);

  const isOwner = !!currentUserId && folder?.user_id === currentUserId;
  function openFolderReport() {
    if (!folder) return;
    report.open({
      type: 'folder',
      id: folder.id,
      label: ownerProfile ? `“${folder.name}” by @${ownerProfile.username}` : `“${folder.name}”`,
      ownerId: folder.user_id,
      ownerUsername: ownerProfile?.username ?? null,
    });
  }
  // Collector tagging — Tag action only where the database has it.
  const taggingAvailable = useTaggingAvailable();
  const [tagSheetVisible, setTagSheetVisible] = useState(false);
  const isPrivate = folder !== null && !folder.is_public && !isOwner;
  // The Tag icon (lib/tag-icon-action.ts): for a signed-in non-owner of a
  // public collection it always saves it (saved_folders) to their Profile →
  // Tagged (which lists public collections only); for the owner it opens the
  // collector Tag sheet only while that feature is on. null keeps the save
  // hook idle (no query) whenever it isn't 'save'.
  const tagAction = tagIconAction({
    signedIn: !!currentUserId,
    isOwner,
    saveable: !!folder && folder.is_public,
    collectorTaggingAvailable: taggingAvailable,
  });
  const canSave = tagAction === 'save';
  const {
    isSaved: folderSaved,
    saving: savingFolderSave,
    toggle: toggleFolderSave,
  } = useSavedFolder(canSave && folder ? folder.id : null, currentUserId);
  // The Tag icon, last in both action rows (default sticky bar and gallery
  // mode) — one icon, one action (tagAction above). 'save': outline when
  // not saved, filled + accent when saved. 'collectorTags': the owner's
  // collector Tag sheet. null: no icon.
  function renderTagButton() {
    if (canSave) {
      return (
        <Pressable
          onPress={toggleFolderSave}
          disabled={savingFolderSave}
          hitSlop={10}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={folderSaved ? 'Remove tag' : 'Tag'}
          accessibilityState={{ selected: folderSaved, disabled: savingFolderSave }}
          testID="collection-tag-button">
          <IconSymbol name={folderSaved ? 'tag.fill' : 'tag'} size={20} color={folderSaved ? PV2.accent : PV2.textPrimary} />
        </Pressable>
      );
    }
    if (tagAction === 'collectorTags') {
      return (
        <Pressable
          onPress={() => setTagSheetVisible(true)}
          hitSlop={10}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Tag">
          <IconSymbol name="tag" size={20} color={PV2.textPrimary} />
        </Pressable>
      );
    }
    return null;
  }

  // The hero's engagement rail (components/engagement/engagement-rail.tsx):
  // the same Like / Comments / Tag / Share handlers as the row it replaces.
  // Comments is the collection's thread, or in gallery mode the gallery's.
  function folderRailActions(comments: { onPress: () => void; count: number | null; label: string }): EngagementRailAction[] {
    return [
      {
        key: 'like',
        onPress: toggleFolderLike,
        selected: liked,
        disabled: folderLikeInFlight,
        count: likeCount,
        accessibilityLabel: liked ? 'Unlike collection' : 'Like collection',
      },
      { key: 'comments', onPress: comments.onPress, count: comments.count, accessibilityLabel: comments.label },
      {
        key: 'tag',
        onPress: canSave ? toggleFolderSave : tagAction === 'collectorTags' ? () => setTagSheetVisible(true) : undefined,
        selected: canSave && folderSaved,
        disabled: canSave && savingFolderSave,
        accessibilityLabel: canSave && folderSaved ? 'Remove tag' : 'Tag',
        testID: 'collection-tag-button',
      },
      { key: 'share', onPress: () => setShareSheetVisible(true), accessibilityLabel: 'Share collection' },
    ];
  }

  const [search, setSearch] = useState('');
  // The full-width CollectionSearchBar now only mounts once this is true —
  // toggled by the new header search icon (see headerTopActions below).
  // Collapsing it also clears `search`, so the grid never stays silently
  // filtered by a query the (now-hidden) bar isn't showing.
  const [searchVisible, setSearchVisible] = useState(false);
  // The default grid's FlatList — scrolled to the top when Search opens or
  // closes (see toggleSearch / searchLayout).
  const gridListRef = useRef<FlatList<FolderGridRow>>(null);

  function toggleSearch() {
    const opening = !searchVisible;
    if (!opening) {
      setSearch('');
      Keyboard.dismiss();
    }
    setSearchVisible(opening);
    // Opening: the search field (the pinned row in search mode) lands
    // directly under the navigation. Closing: the restored cover and
    // collection header are back in view from the top.
    requestAnimationFrame(() => gridListRef.current?.scrollToOffset({ offset: 0, animated: false }));
  }

  // Phase 2 bulk move — Select mode. Local UI-only state (see
  // move-item-modal.tsx's bulk mode / move_collection_items RPC for the
  // actual move); selection never triggers its own fetch, only the FlatList
  // re-rendering the (already-loaded) tiles it's built from. Scoped to the
  // default (non-card-mode) grid only — isCardMode's per-player hero
  // gallery is a different, narrower view with its own fixed header and no
  // entry point into Select mode below, so the two can never interact.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  function toggleItemSelected(itemId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  function enterSelectMode(firstItemId?: string) {
    setSelectMode(true);
    if (firstItemId) setSelectedIds(new Set([firstItemId]));
  }

  function cancelSelectMode() {
    setSelectMode(false);
    setMoveListMode(false);
    setSelectedIds(new Set());
  }

  // Resets whenever this screen is actually navigating to a different
  // folder (folderId route param changes) — a fresh mount already starts
  // with the defaults above, but this also covers the (rarer) case of the
  // same mounted screen instance being redirected to a different folderId
  // without unmounting, so a stale selection can never carry over onto the
  // wrong folder's items.
  useEffect(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
    setReorderMode(false);
    setReorderDraft([]);
    setReorderSaveFailed(false);
  }, [folderId]);

  // Drops any selected id that's no longer present in this folder's own
  // freshly-refetched item list — covers "item removed/moved externally
  // while Select mode is active" (e.g. deleted, or moved out from under
  // this screen by another device) without ever needing a query of its
  // own: `items` here is the same already-loaded list the grid renders
  // from (hooks/use-collection.ts's useItems, refetched on every
  // useFocusEffect refocus above).
  useEffect(() => {
    if (!selectMode || selectedIds.size === 0) return;
    const liveIds = new Set(items.map((i) => i.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (liveIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const [showBulkMoveModal, setShowBulkMoveModal] = useState(false);
  // Move list — the compact multi-select list the bulk bar's (always
  // enabled) Move button opens, mirroring Reorder: pick the action first,
  // then the items. A sub-step of Select mode using selectedIds, cleared on
  // entry so the list always starts with nothing selected. Its own Move
  // button then opens the existing MoveItemModal unchanged.
  const [moveListMode, setMoveListMode] = useState(false);

  // Which action the compact list is choosing items for: the bulk bar's
  // Move, or (from its More button) Add to other collections / Remove from
  // this one. Same list, same selection; only the header button differs.
  const [listAction, setListAction] = useState<'move' | 'add' | 'remove'>('move');
  const [showBulkAddModal, setShowBulkAddModal] = useState(false);
  const [removingFromCollection, setRemovingFromCollection] = useState(false);
  const [showAddExisting, setShowAddExisting] = useState(false);

  function handleEnterMoveList() {
    handleEnterListFor('move');
  }

  function handleEnterListFor(action: 'move' | 'add' | 'remove') {
    setListAction(action);
    setSelectedIds(new Set());
    setMoveListMode(true);
  }

  function openMoreActions() {
    Alert.alert('More Actions', undefined, [
      { text: 'Add to Other Collections', onPress: () => handleEnterListFor('add') },
      { text: 'Remove from This Collection', onPress: () => handleEnterListFor('remove') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function handleListAction() {
    if (selectedIds.size === 0) return;
    if (listAction === 'move') setShowBulkMoveModal(true);
    else if (listAction === 'add') setShowBulkAddModal(true);
    else void confirmRemoveFromCollection();
  }

  // Multiple collections per item: the selected items now also appear in
  // the chosen collections; they stay here too.
  function handleBulkAdded(added: number, folderNames: string[], folderIds: string[]) {
    setShowBulkAddModal(false);
    cancelSelectMode();
    invalidateFolderCoversForItemChange(folderIds, currentUserId);
    if (currentUserId) invalidateOwnProfileCache(currentUserId);
    const where = folderNames.length === 1 ? folderNames[0] : `${folderNames.length} collections`;
    Alert.alert(
      added ? 'Added' : 'Already there',
      added ? `Added ${added === 1 ? '1 item' : `${added} items`} to ${where}.` : `The selected items are already in ${where}.`,
    );
  }

  // Remove = this collection stops showing the items; they stay in every
  // other collection they're in. Never the item's last collection.
  async function confirmRemoveFromCollection() {
    if (!folderId || removingFromCollection) return;
    const ids = Array.from(selectedIds);
    let counts: Map<string, number>;
    try {
      counts = await fetchPlacementCounts(ids);
    } catch {
      Alert.alert('Couldn’t remove', 'Something went wrong. Please try again.');
      return;
    }
    const onlyHere = new Set(itemsOnlyInOneCollection(ids, counts));
    const removable = ids.filter((id) => !onlyHere.has(id));
    if (!removable.length) {
      Alert.alert(
        'Can’t Remove',
        `${ids.length === 1 ? 'This item is' : 'These items are'} only in this collection. An item has to stay in at least one collection — move or delete ${ids.length === 1 ? 'it' : 'them'} instead.`,
      );
      return;
    }
    const n = removable.length;
    const what = n === 1 ? '1 item' : `${n} items`;
    const skipped = onlyHere.size
      ? `\n\n${onlyHere.size === 1 ? '1 selected item is' : `${onlyHere.size} selected items are`} only in this collection, so ${onlyHere.size === 1 ? 'it stays' : 'they stay'}.`
      : '';
    Alert.alert(
      'Remove from Collection',
      `Remove ${what} from “${folder?.name ?? 'this collection'}”? ${n === 1 ? 'It stays' : 'They stay'} in your other collections and ${n === 1 ? 'isn’t' : 'aren’t'} deleted.${skipped}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => void removeFromCollection(removable) },
      ],
    );
  }

  async function removeFromCollection(ids: string[]) {
    if (!folderId) return;
    setRemovingFromCollection(true);
    try {
      const result = await removeItemsFromCollection(folderId, ids);
      if (!result.ok) {
        Alert.alert('Couldn’t remove', result.message);
        return;
      }
      // Hidden at once, like a move away; the refetch then confirms it.
      setMovedAway({ ids: new Set(ids), from: items });
      // This collection's cover may have been one of them, and an item whose
      // home this was now has a different home.
      invalidateFolderCoversForItemChange([folderId, ...items.filter((i) => ids.includes(i.id)).map((i) => i.folder_id)], currentUserId);
      cancelSelectMode();
      refreshItems();
      refreshTally();
      if (currentUserId) invalidateOwnProfileCache(currentUserId);
      Alert.alert('Removed', `Removed ${ids.length === 1 ? '1 item' : `${ids.length} items`} from this collection.`);
    } finally {
      setRemovingFromCollection(false);
    }
  }

  function handleExistingItemsAdded(added: number) {
    setShowAddExisting(false);
    refreshItems();
    refreshTally();
    if (folderId) invalidateFolderCoversForItemChange([folderId], currentUserId);
    if (currentUserId) invalidateOwnProfileCache(currentUserId);
    Alert.alert(added ? 'Added' : 'Already here', added ? `Added ${added === 1 ? '1 item' : `${added} items`}.` : 'Those items are already in this collection.');
  }
  // Items just moved out, hidden from this folder at once instead of
  // waiting on the background refetch. Scoped to the exact `items` array
  // they were moved from: the refetch's new array (which no longer has
  // them) replaces it as the truth automatically; if that refetch fails,
  // `items` is unchanged and they stay hidden, since the move itself
  // already succeeded server-side.
  const [movedAway, setMovedAway] = useState<{ ids: Set<string>; from: CollectionItem[] } | null>(null);

  // Mirrors app/item/[id].tsx's handleItemMoved: the modal itself already
  // confirmed the RPC committed (all-or-nothing — see
  // move_collection_items), so this only owns reacting to that confirmed
  // result, never re-validating it. refreshItems() re-fetches this folder's
  // items from the DB, which drops the moved items from the grid, and
  // refreshTally() re-reads the header tally (a move into one of this
  // folder's own galleries keeps the total; a move elsewhere lowers it) —
  // no local splicing needed. The
  // destination folder's own count/preview (Collections tab, its own
  // folder-detail screen) isn't touched from here; both already refresh via
  // their own useFocusEffect on next visit, same as Phase 1.
  function handleBulkMoved(movedCount: number, folderName: string, destinationFolderId: string) {
    // P2.3 (review F4): the moved items may have been this folder's cover
    // ('first_card' / 'item') and may now be the destination's — refresh both.
    invalidateFolderCoversForItemChange(
      foldersAffectedBy({
        kind: 'bulkMoved',
        fromFolderIds: [folder?.id, ...items.filter((i) => selectedIds.has(i.id)).map((i) => i.folder_id)],
        toFolderId: destinationFolderId,
      }),
      currentUserId,
    );
    setMovedAway({ ids: new Set(selectedIds), from: items });
    setShowBulkMoveModal(false);
    cancelSelectMode();
    refreshItems();
    refreshTally();
    Alert.alert('Moved', `Moved ${movedCount} ${movedCount === 1 ? 'item' : 'items'} to ${folderName}`);
    // Mark the own-profile cache stale — both the source and destination
    // folder's item counts/previews on Profile's Collection tab are now
    // wrong until a fresh load. See lib/own-profile-cache.ts's own
    // invalidateOwnProfileCache comment.
    if (currentUserId) invalidateOwnProfileCache(currentUserId);
  }

  // Manual item reordering — drag and drop, a third mode alongside normal
  // browsing and Select mode (mutually exclusive with both: entering it
  // always exits Select mode, and closes Search so every item is on the
  // grid). Owner-only; entered from the Edit Collection sheet's "Reorder
  // Items" row or Select mode's Reorder button. reorderDraft is the order
  // being arranged, a local draft: `items` (useItems) is never touched until
  // Done saves, so Cancel just discards the draft. Done saves the whole
  // draft ONCE through reorder_collection_items — the existing RPC (the
  // folder's full active-item list in order; ownership and exact membership
  // checked server-side, dense 0-based sort_order written in one UPDATE) —
  // never per drop.
  const [reorderMode, setReorderMode] = useState(false);
  const [reorderDraft, setReorderDraft] = useState<string[]>([]);
  const [savingReorder, setSavingReorder] = useState(false);
  const savingReorderRef = useRef(false);
  // The last Done failed and the draft was put back to the saved order —
  // said in the hint row until the next drop or exit.
  const [reorderSaveFailed, setReorderSaveFailed] = useState(false);
  // True while a card is lifted — the list stops scrolling under it (the
  // grid's own edge auto-scroll drives it instead).
  const [reorderDragActive, setReorderDragActive] = useState(false);
  // The order just saved, applied to the exact `items` array it was saved
  // from (same pattern as movedAway below), so the grid shows it at once
  // instead of waiting on the refetch. The refetch's new array (already in
  // that order) replaces it as the truth; if the refetch fails, the saved
  // order still shows, since the save itself succeeded.
  const [savedReorder, setSavedReorder] = useState<{ order: string[]; from: CollectionItem[] } | null>(null);
  // Set when a save fails: the refetch it triggers then resets the draft to
  // the freshly loaded saved order (see the reconcile effect below), so a
  // save refused over a stale item list (an item added or moved elsewhere
  // meanwhile) can succeed on the next try.
  const resetDraftOnRefreshRef = useRef(false);

  function handleEnterReorderMode() {
    if (!isOwner || isCardMode || savingReorderRef.current) return;
    cancelSelectMode();
    if (searchVisible) {
      setSearch('');
      Keyboard.dismiss();
      setSearchVisible(false);
    }
    setReorderDraft(cardItems.map((item) => item.id));
    setReorderSaveFailed(false);
    // Reordering arranges the saved (Feature) order, so show that order,
    // unfiltered, once it's done.
    setDisplayMode('feature');
    setItemFilter('all');
    setReorderMode(true);
  }

  function exitReorderMode() {
    setReorderMode(false);
    setReorderDraft([]);
    setReorderSaveFailed(false);
    setReorderDragActive(false);
  }

  function handleReorderCancel() {
    if (savingReorderRef.current) return;
    exitReorderMode();
  }

  function handleReorderDrop(next: string[]) {
    setReorderSaveFailed(false);
    setReorderDraft(next);
  }

  async function handleReorderDone() {
    if (savingReorderRef.current || !folderId) return;
    // cardItems is the folder's current items in their saved order (no
    // `player` filter in this mode, and Search is closed).
    const saved = cardItems.map((item) => item.id);
    const draft = reconcileOrder(reorderDraft, saved);
    if (sameOrder(draft, saved)) {
      exitReorderMode();
      return;
    }
    savingReorderRef.current = true;
    setSavingReorder(true);
    setReorderSaveFailed(false);
    try {
      const { error } = await supabase.rpc('reorder_collection_items', {
        p_folder_id: folderId,
        p_item_ids: draft,
      });
      if (error) throw new Error(error.message);
      setSavedReorder({ order: draft, from: items });
      exitReorderMode();
      refreshItems();
      // Mark the own-profile cache stale — this folder's preview order on
      // Profile's Collection tab is now wrong until a fresh load. See
      // lib/own-profile-cache.ts's own invalidateOwnProfileCache comment.
      // (Folder covers need nothing: a 'first_card' cover is the newest
      // item by created_at, never by sort_order.)
      if (currentUserId) invalidateOwnProfileCache(currentUserId);
    } catch (e) {
      console.warn('[reorder] save failed:', e instanceof Error ? e.message : e);
      // Put the grid back to the order that's actually saved, and stay in
      // Reorder mode so the owner can arrange again and retry, or Cancel.
      setReorderDraft(saved);
      setReorderSaveFailed(true);
      resetDraftOnRefreshRef.current = true;
      refreshItems();
      Alert.alert('Order not saved', 'Something went wrong, so your previous order has been restored. Please try again.');
    } finally {
      savingReorderRef.current = false;
      setSavingReorder(false);
    }
  }

  const folderTitle = folder?.name || passedTitle || 'Collection';
  const existingItemIds = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  // Optional Collection/Gallery metadata (lib/folder-metadata.ts) — read
  // straight off the folder row this screen already loads (select('*')),
  // so no extra query. Only populated parts render; a folder with none
  // shows neither line.
  const folderDescription = folder?.description?.trim() || null;
  const folderMetaLine = folder ? folderMetadataLine(folder) : null;
  // Long descriptions start clamped; tracked per folder id so a new folder
  // (same screen instance, new route id) never opens pre-expanded.
  const [expandedDescriptionFor, setExpandedDescriptionFor] = useState<string | null>(null);
  const descriptionExpanded = !!folder && expandedDescriptionFor === folder.id;
  // Over the square cover the description gets two lines; a longer one
  // offers Show more, which moves the full text into a block just below
  // the image (a 500-character description can't fit over the cover on a
  // small iPhone).
  const descriptionClampable = !!folderDescription && (folderDescription.length > 90 || folderDescription.split('\n').length > 2);
  const cardThumbWidth =
    (windowWidth - GRID_PAGE_PADDING * 2 - GRID_GAP * (CARD_NUM_COLUMNS - 1)) / CARD_NUM_COLUMNS;

  // One batched call covering every item currently loaded for this folder,
  // at the small 'preview' tier — this map now backs only the grid cells
  // (and the cover item picker's grid). The card-mode hero requests its own
  // bounded 'detail' set below instead of sharing this one (item-images beta
  // privacy hardening, Phase 3B). Also carries each nested child folder's
  // first-card image id (Folder.first_item_image_id) in the SAME batch, so
  // nested folder tiles render their first card at this exact tier/cache key
  // — see getNestedFolderTileImage.
  const {
    urls: signedUrls,
    statuses: gridStatuses,
    servedTiers: gridServedTiers,
  } = useSignedItemImages(
    [...items.map((i) => i.primary_image_id), ...childFolders.map((f) => f.first_item_image_id)],
    COMPACT_IMAGE_TIER,
  );

  // The folder-level cover/hero banner (below, default view only) — same
  // privacy-enforced signed-delivery hook already used by app/saved.tsx,
  // claim-folder-picker.tsx, and pick-collection.tsx, not a new resolution
  // path. The hero is its own call, keyed on the route's folderId alone, so
  // its request goes out at mount and is never tied to (or re-keyed by) the
  // child-folder load. It signs the existing 1400px 'detail' tier (not the
  // full original) — ample for a full-width banner.
  // Child folders' tile covers (the empty-gallery fallback in
  // getNestedFolderTileImage) are one separate batched call at the small
  // preview tier, like every other tile on this grid.
  const {
    urls: heroCoverUrls,
    statuses: coverStatuses,
    servedTiers: coverHeroServedTiers,
    tokens: coverHeroTokens,
  } = useSignedFolderCovers([folderId], FOLDER_HEADER_COVER_TIER);
  const {
    urls: childCoverUrls,
    servedTiers: childCoverServedTiers,
    tokens: childCoverTokens,
  } = useSignedFolderCovers(
    childFolders.map((f) => f.id),
    COMPACT_IMAGE_TIER,
  );
  const coverUrl = folderId ? heroCoverUrls.get(folderId) : undefined;
  const coverStatus = folderId ? coverStatuses.get(folderId) : undefined;
  // This folder's cover at the small preview tier, if another surface
  // (Saved, Tagged, a picker, a parent's empty-gallery tile, the Profile
  // prewarm) already signed it this session — memory-only peek, no
  // request. Shown first and then upgraded to the detail URL (see the
  // hero's FolderCoverImage), so a warm preview never means a blank banner.
  const coverPreviewPeek = folderId ? peekCachedSignedFolderCover(identity, folderId, COMPACT_IMAGE_TIER) : null;
  // Only takes up layout space once there's an actual cover to show (or one
  // is still resolving) — a folder that has never had a cover set renders
  // exactly as it did before this feature existed, no empty placeholder
  // banner.
  const showCoverHero = coverStatus === 'loading' || coverStatus === 'ready';

  // The item grid's actual source list. With no `player` param (the
  // default view) this is simply every item in the folder — one tile per
  // CollectionItem, no automatic grouping. A `player` param (isCardMode,
  // currently unreachable from any in-app navigation — see the top-level
  // comment) still filters down to just that player's cards, reusing this
  // exact same grid rather than a second parallel one.
  const cardItems = useMemo(() => {
    const ordered = savedReorder && savedReorder.from === items ? applySavedOrder(items, savedReorder.order) : items;
    const present =
      movedAway && movedAway.from === items ? ordered.filter((i) => !movedAway.ids.has(i.id)) : ordered;
    if (!activePlayer) return present;
    return activePlayer === NO_PLAYER_KEY
      ? present.filter((i) => !i.player?.trim())
      : present.filter((i) => i.player?.trim() === activePlayer);
  }, [items, activePlayer, movedAway, savedReorder]);

  // Keeps Reorder mode's draft in step with the live item list (an item
  // added, moved or deleted underneath it): departed ids drop out, new ones
  // join at the end — reorder_collection_items rejects any list that isn't
  // exactly the folder's current items.
  useEffect(() => {
    if (!reorderMode) {
      resetDraftOnRefreshRef.current = false;
      return;
    }
    const liveIds = cardItems.map((item) => item.id);
    if (resetDraftOnRefreshRef.current) {
      resetDraftOnRefreshRef.current = false;
      setReorderDraft(liveIds);
      return;
    }
    setReorderDraft((prev) => reconcileOrder(prev, liveIds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardItems]);

  // Hero preview — a stable collection cover, not an auto-playing slideshow.
  // Ordered newest-first (useItems already orders collection_items by
  // created_at DESC), so index 0 doubles as both "default cover" and
  // "newest item" — there's no separate per-player-group cover-selection
  // concept in the data model to draw a distinct "selected cover" from.
  const heroItems = useMemo(() => cardItems.filter((i) => !!i.primary_image_id), [cardItems]);
  const [heroIndex, setHeroIndex] = useState(0);
  // Non-null only while a transition is in flight — the overlay layer
  // renders (and fades in) exactly when this is set, then disappears once
  // the transition commits and heroIndex catches up to it.
  const [heroPendingIndex, setHeroPendingIndex] = useState<number | null>(null);
  // Tracks which item the hero is actually displaying, independent of its
  // array position — heroIndex is re-derived from this id whenever
  // heroItems changes (e.g. an item was deleted elsewhere and this screen
  // refetched on refocus, see useFocusEffect above). Without this, a
  // deletion of an unrelated, earlier item would silently swap the
  // displayed card once positions shift, and a deletion of the displayed
  // item itself would leave heroIndex stale (possibly out of bounds —
  // this is what crashed: heroItems[heroIndex].image_url on an undefined
  // element once heroItems shrank).
  const heroItemIdRef = useRef<string | null>(null);
  const heroOverlayOpacity = useSharedValue(0);
  const [reduceMotionEnabled, setReduceMotionEnabled] = useState(false);

  useEffect(() => {
    let isMounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (isMounted) setReduceMotionEnabled(enabled);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotionEnabled);
    return () => {
      isMounted = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    setHeroIndex(0);
    setHeroPendingIndex(null);
    // Cancel any in-flight crossfade before resetting — without this, a
    // transition that was already animating could still resolve and
    // commit a now-meaningless target after the folder/group has changed
    // out from under it.
    cancelAnimation(heroOverlayOpacity);
    heroOverlayOpacity.value = 0;
    heroItemIdRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderId, activePlayer]);

  // Re-syncs heroIndex whenever the underlying item list changes. If the
  // item being viewed still exists, follow it to its new position (so an
  // unrelated deletion elsewhere in the list doesn't swap what's on
  // screen); if it's gone, fall back to the same numeric slot clamped to
  // the new, possibly shorter array — "the next available item," per the
  // requirement. setHeroIndex uses the functional form here so this
  // correctly chains after the reset effect above when both fire in the
  // same commit (e.g. navigating into a different player group).
  useEffect(() => {
    // Cancel any in-flight crossfade first — a pending transition's target
    // may no longer exist (or may no longer be the right index) once
    // heroItems has changed, so it must not be allowed to commit.
    cancelAnimation(heroOverlayOpacity);

    if (heroItems.length === 0) {
      setHeroIndex(0);
      setHeroPendingIndex(null);
      heroOverlayOpacity.value = 0;
      heroItemIdRef.current = null;
      return;
    }

    const viewedId = heroItemIdRef.current;
    const foundIndex = viewedId ? heroItems.findIndex((i) => i.id === viewedId) : -1;

    if (foundIndex !== -1) {
      setHeroIndex(foundIndex);
      heroItemIdRef.current = heroItems[foundIndex].id;
    } else {
      setHeroIndex((prev) => {
        const clamped = Math.max(0, Math.min(prev, heroItems.length - 1));
        heroItemIdRef.current = heroItems[clamped]?.id ?? null;
        return clamped;
      });
    }
    setHeroPendingIndex(null);
    heroOverlayOpacity.value = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroItems]);

  // Hero images render large, so they use the 'detail' tier — but ONLY for
  // what the hero can actually show next: the displayed item, its immediate
  // neighbours (so a swipe is ready), and any in-flight pending target. Never
  // the whole folder (a folder can hold far more cards than a hero ever
  // shows), and nothing at all outside card mode, where the hero isn't
  // mounted. Grid cells keep their own 'preview' map above.
  const heroDetailIds = useMemo(() => {
    if (!activePlayer) return [];
    const indexes = [heroIndex - 1, heroIndex, heroIndex + 1, ...(heroPendingIndex !== null ? [heroPendingIndex] : [])];
    return indexes.map((i) => heroItems[i]?.primary_image_id).filter((id): id is string => !!id);
  }, [activePlayer, heroItems, heroIndex, heroPendingIndex]);
  const { urls: heroDetailUrls, servedTiers: heroServedTiers } = useSignedItemImages(heroDetailIds, DETAIL_IMAGE_TIER);

  // What a hero <Image> should show for one image: its 'detail' URL when
  // resolved, else the already-resolved grid 'preview' URL for that same
  // image as a temporary stand-in (e.g. a grid tap that jumps far from the
  // current neighbours) — each keyed by the tier actually served, so the two
  // never share an expo-image cacheKey. Null when neither has resolved.
  function heroImageSource(imageId: string): { uri: string; cacheKey: string } | null {
    const detailUri = heroDetailUrls.get(imageId);
    if (detailUri) {
      return { uri: detailUri, cacheKey: itemImageCacheKey(identity, imageId, DETAIL_IMAGE_TIER, heroServedTiers) };
    }
    const previewUri = signedUrls.get(imageId);
    if (previewUri) {
      return { uri: previewUri, cacheKey: itemImageCacheKey(identity, imageId, COMPACT_IMAGE_TIER, gridServedTiers) };
    }
    return null;
  }

  // Warm the cache for the hero's bounded 'detail' set (displayed item,
  // neighbours, pending target — see heroDetailIds), so a swipe or grid tap
  // never has to wait on a network fetch mid-transition. Re-runs as
  // heroDetailUrls fills in.
  useEffect(() => {
    const uris = heroDetailIds
      .map((id) => heroDetailUrls.get(id))
      .filter((u): u is string => !!u);
    if (uris.length) Image.prefetch(uris).catch(() => {});
  }, [heroDetailIds, heroDetailUrls]);

  // Single entry point for every hero change (swipe or grid tap) — decodes
  // the target image first, then runs one 240ms opacity crossfade on the UI
  // thread. No timers, no automatic advancing; only ever called from a
  // discrete user action.
  function goToHeroIndex(targetIndex: number) {
    if (targetIndex < 0 || targetIndex >= heroItems.length) return;
    if (targetIndex === heroIndex || heroPendingIndex !== null) return;

    // Re-validated against heroItems here (not just at the top of
    // goToHeroIndex) because commit runs asynchronously, after the
    // prefetch/crossfade — by the time it actually fires, heroItems may
    // have changed underneath the pending transition (e.g. a deletion
    // elsewhere refetched mid-animation). The reconciliation effect above
    // would eventually correct a bad index too, but this avoids ever
    // committing one in the first place.
    const commit = () => {
      const safeTarget = Math.max(0, Math.min(targetIndex, heroItems.length - 1));

      if (heroItems.length === 0) {
        setHeroIndex(0);
        setHeroPendingIndex(null);
        heroItemIdRef.current = null;
        heroOverlayOpacity.value = 0;
        return;
      }

      setHeroIndex(safeTarget);
      setHeroPendingIndex(null);
      heroOverlayOpacity.value = 0;
      heroItemIdRef.current = heroItems[safeTarget]?.id ?? null;
    };

    if (reduceMotionEnabled) {
      commit();
      return;
    }

    // May still be undefined if this target's signed URL hasn't resolved
    // yet (rare — the up-front prefetch effect above usually wins the
    // race) — the crossfade still proceeds either way; the overlay layer
    // below simply renders nothing until signedUrls fills in, per the
    // "no raw URL fallback" requirement, rather than blocking the gesture.
    const targetImageId = heroItems[targetIndex].primary_image_id;
    const targetUri = targetImageId ? heroDetailUrls.get(targetImageId) : undefined;
    setHeroPendingIndex(targetIndex);
    heroOverlayOpacity.value = 0;
    (targetUri ? Image.prefetch(targetUri) : Promise.resolve())
      .catch(() => {})
      .finally(() => {
        heroOverlayOpacity.value = withTiming(1, { duration: HERO_TRANSITION_DURATION }, (finished) => {
          if (finished) runOnJS(commit)();
        });
      });
  }

  function goToNextHero() {
    goToHeroIndex(heroIndex + 1);
  }

  function goToPreviousHero() {
    goToHeroIndex(heroIndex - 1);
  }

  const heroOverlayStyle = useAnimatedStyle(() => ({ opacity: heroOverlayOpacity.value }));

  const heroPan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .failOffsetY([-15, 15])
    .onEnd((e) => {
      if (e.translationX <= -HERO_SWIPE_THRESHOLD) {
        runOnJS(goToNextHero)();
      } else if (e.translationX >= HERO_SWIPE_THRESHOLD) {
        runOnJS(goToPreviousHero)();
      }
    });

  // Metadata search (hooks/use-item-search.ts): the database matches the
  // query against every item's title AND category details (a comic's
  // characters or printing, a card's set, a sneaker's colorway, ...) under
  // the viewer's own RLS, a page of matching ids at a time — more pages load
  // as the grid scrolls to its end (onEndReached below). The instant local
  // title/player/team/brand match is kept alongside it, so results appear
  // while the server responds and search still works if the server search
  // is unavailable. Runs over `cardItems` (by default every item in the
  // folder — see its own comment above), so the visible order, grid/list
  // presentation and card-mode scoping are unchanged; the server's ids only
  // decide which of those items match.
  const {
    matchIds: searchMatchIds,
    searching: searchPending,
    loadMore: loadMoreSearchMatches,
  } = useCollectionItemSearch(folderId, search);
  const filteredCardItems = useMemo(() => {
    const q = search.trim();
    if (!q) return cardItems;
    return cardItems.filter((item) => itemMatchesSearch(item, q) || !!searchMatchIds?.has(item.id));
  }, [cardItems, search, searchMatchIds]);
  const handleGridEndReached = search.trim() ? loadMoreSearchMatches : undefined;

  const isCardMode = !!activePlayer;
  const headerUser = isOwner ? ownHeaderProfile : ownerProfile;
  const screenTitle = isCardMode ? (activePlayer === NO_PLAYER_KEY ? 'Other' : activePlayer!) : folderTitle;
  const visibleCount = isCardMode ? cardItems.length : items.length;

  // ── Display dropdown + item filters (default view only) ───────────
  // Feature = the owner's saved order (each item's sort_order is its
  // position in THIS collection, linked items included); Collections = the
  // nested collections; A-Z / Most Viewed re-sort a copy, never the saved
  // order. The filters (All / Newest / Favorites, lib/collection-display.ts)
  // are the same for every item type and read only the loaded item rows.
  const [displayMode, setDisplayMode] = useState<CollectionDisplayMode>('feature');
  const [itemFilter, setItemFilter] = useState<CollectionItemFilter>('all');
  const [viewCounts, setViewCounts] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error';
    counts: Map<string, number>;
  }>(() => ({ status: 'idle', counts: new Map() }));
  const [viewCountsAttempt, setViewCountsAttempt] = useState(0);
  // A new route id on the same screen instance starts over (adjusted during
  // render, so no frame shows the previous collection's mode or filters).
  const [displayStateFor, setDisplayStateFor] = useState(folderId);
  if (displayStateFor !== folderId) {
    setDisplayStateFor(folderId);
    setDisplayMode('feature');
    setItemFilter('all');
    setViewCounts({ status: 'idle', counts: new Map() });
  }

  // Recorded view totals, read only while Most Viewed is chosen (reading
  // never records a view).
  const wantViewCounts = !isCardMode && displayMode === 'most_viewed';
  useEffect(() => {
    if (!wantViewCounts || items.length === 0) return;
    let cancelled = false;
    fetchItemViewCounts(items.map((i) => i.id)).then(
      (counts) => {
        if (!cancelled) setViewCounts({ status: 'ready', counts });
      },
      () => {
        if (!cancelled) setViewCounts((prev) => ({ status: 'error', counts: prev.counts }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [wantViewCounts, items, viewCountsAttempt]);

  function selectDisplayMode(mode: CollectionDisplayMode) {
    if (mode === 'most_viewed' && displayMode !== 'most_viewed') {
      setViewCounts((prev) => ({ status: 'loading', counts: prev.counts }));
    }
    setDisplayMode(mode);
  }

  function retryViewCounts() {
    setViewCounts((prev) => ({ status: 'loading', counts: prev.counts }));
    setViewCountsAttempt((n) => n + 1);
  }

  // Item filters never appear to apply to nested collections (Collections
  // mode hides the pills), and Search (which replaces the pill row) looks
  // through every item.
  const showFilterRow = !isCardMode && displayMode !== 'collections';
  const activeFilter: CollectionItemFilter =
    isCardMode || searchVisible || displayMode === 'collections' ? 'all' : itemFilter;
  const displayItems = useMemo(
    () => itemsForDisplay(filteredCardItems, activeFilter, displayMode, viewCounts.counts),
    [filteredCardItems, activeFilter, displayMode, viewCounts.counts],
  );
  const displayMenu = useAnchoredMenu();

  // Final defensive guard against the one-render-frame gap between
  // heroItems shrinking (on refetch, e.g. after a deletion elsewhere) and
  // the reconciliation effect above correcting heroIndex — clamped, never
  // reads an out-of-bounds index. The effect is what fixes *which* item
  // this settles on; this only guarantees the read itself can never crash.
  const clampedHeroDisplayIndex = heroItems.length > 0 ? Math.min(heroIndex, heroItems.length - 1) : -1;
  const activeHeroItem = clampedHeroDisplayIndex >= 0 ? heroItems[clampedHeroDisplayIndex] : null;
  const clampedHeroPendingIndex =
    heroPendingIndex !== null && heroPendingIndex >= 0 && heroPendingIndex < heroItems.length
      ? heroPendingIndex
      : null;
  const pendingHeroItem = clampedHeroPendingIndex !== null ? heroItems[clampedHeroPendingIndex] : null;

  function openItem(item: CollectionItem) {
    // Hero-carousel sync only matters while that carousel is actually
    // mounted (isCardMode) — skipping it in the default grid avoids an
    // unnecessary crossfade/prefetch on every tap there.
    if (isCardMode) {
      const heroIdx = heroItems.findIndex((i) => i.id === item.id);
      if (heroIdx !== -1) goToHeroIndex(heroIdx);
    }
    prefetchItemDetailImages([item.primary_image_id]);
    // fromCollection: this collection, so the item's Move takes it out of
    // here (it may be linked here from its home elsewhere).
    router.push({ pathname: '/item/[id]', params: { id: item.id, ...(folderId ? { fromCollection: folderId } : {}) } });
  }

  // Same /item/new + folderId/folderName params app/folder/[id].tsx and
  // app/(tabs)/collection.tsx already use — not a new creation flow.
  function addCard() {
    if (!isOwner) return;
    router.push({
      pathname: '/item/new',
      params: { folderId: folderId ?? '', folderName: folderTitle },
    });
  }

  // Share — opens the shared CacheCase Share sheet (see the ShareSheet
  // below). Share to Feed reuses the existing durable folder_share flow
  // (app/share-folder/new.tsx, preselected via folderId) for the owner AND
  // for anyone else viewing it — a non-owner can only open a folder that is
  // effectively public (RLS), and their post is a repost attributed to the
  // owner. create-snapshot-post re-checks effective public visibility
  // server-side either way. DMs only carry item/photo attachments today,
  // so Share to DM is shown as unavailable for folders.
  const [shareSheetVisible, setShareSheetVisible] = useState(false);

  function handleShareToFeed() {
    router.push({ pathname: '/share-folder/new', params: { folderId } } as never);
  }

  // Share Elsewhere — native share sheet with the folder's deep link (see
  // lib/share/share-target.ts). The owner's own folder omits the "by @"
  // part rather than guessing a handle from their email. Attaches the
  // folder's cover (as the header shows it), else the first visible card's
  // image, when it can be prepared in time — see lib/share/share-image.ts.
  function handleShareElsewhere() {
    if (!folder) return;
    clearPreviousShareImages();
    const fallbackImageId =
      items.find((i) => i.primary_image_id)?.primary_image_id ??
      childFolders.find((f) => f.first_item_image_id)?.first_item_image_id ??
      null;
    shareElsewhere(
      {
        type: 'folder',
        id: folder.id,
        title: folder.name,
        ownerUsername: isOwner ? null : (ownerProfile?.username ?? null),
      },
      prepareFolderShareImage(folder.id, fallbackImageId),
    );
  }


  // Closes Edit Folder and opens FolderCoverMenu in its place — sequential,
  // not stacked, since Edit Folder has nothing left to show once the owner
  // has moved on to changing the cover.
  function openCoverMenu() {
    setEditVisible(false);
    setShowCoverMenu(true);
  }

  // Edit Collection's "Reorder Items" row — closes the sheet and enters
  // Reorder mode, the same hand-off as Change Cover above.
  function openReorderFromMenu() {
    setEditVisible(false);
    handleEnterReorderMode();
  }

  // Single write path for every cover change below — always sets all four
  // cover columns together (never a partial update that could leave e.g.
  // cover_source out of sync with cover_storage_path/cover_item_id/
  // cover_crop), then invalidates this folder's cached signed cover so the
  // hero re-fetches immediately instead of serving a stale cached result
  // for up to the signed-URL's own TTL. Returns the updated row on success
  // so callers can do their own best-effort Storage cleanup of whatever the
  // PREVIOUS cover pointed at — only ever after the DB write actually
  // succeeds, since deleting that object before confirming the write would
  // risk orphaning the still-active cover if the write then failed.
  async function applyCoverUpdate(patch: {
    cover_source: string;
    cover_storage_path: string | null;
    cover_item_id: string | null;
    cover_image_url: string | null;
    cover_crop: FolderCoverCrop | null;
  }): Promise<Folder | null> {
    if (!folder || !currentUserId) return null;
    try {
      const { data, error } = await supabase
        .from('folders')
        .update(patch)
        .eq('id', folder.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      if (data) {
        setFolder(data as Folder);
        invalidateSignedFolderCover(folder.id, currentUserId);
        // Single shared write path for every cover change (item, upload,
        // remove — see this function's own doc comment) — one wiring point
        // covers all three. Mark the own-profile cache stale, since this
        // folder's cover thumbnail shows on Profile's Collection tab. See
        // lib/own-profile-cache.ts's own invalidateOwnProfileCache comment.
        invalidateOwnProfileCache(currentUserId);
        return data as Folder;
      }
      return null;
    } catch (e) {
      Alert.alert('Cover update failed', e instanceof Error ? e.message : 'Something went wrong.');
      return null;
    }
  }

  // "Choose from Folder" -> tap an item no longer saves immediately — it
  // opens FolderCoverAdjuster (Adjust Cover) so the owner can frame the
  // item's photo inside the hero's actual aspect ratio first. Reuses this
  // screen's own already-resolved signedUrls (no second item/image query);
  // if that item's signed URL genuinely hasn't resolved yet, there's
  // nothing to adjust yet, so the tap is a no-op rather than opening the
  // adjuster on a blank image.
  function handleChooseFromFolderItem(item: CollectionItem) {
    if (savingCover || !item.primary_image_id) return;
    // Same no-op-if-unresolved guard as before: the picker's own (preview)
    // URL resolving is what proves this item is signable at all.
    if (!signedUrls.get(item.primary_image_id)) return;
    setShowCoverItemPicker(false);
    setShowCoverMenu(false);
    setPendingCoverItem(item);
  }

  // Single save path for both adjustingCover sources — an 'item' cover
  // never re-uploads anything (it just points cover_item_id at the
  // already-stored item image, exactly as before); a 'library' cover
  // uploads the picker's untouched local uri to Storage first (the native
  // editor no longer pre-crops it — see runLibraryCoverPick), then points
  // at that upload. Either way, `crop` (from FolderCoverAdjuster) is saved
  // the same way, since FolderCoverImage now applies it for both sources.
  async function handleSaveAdjustedCover(crop: FolderCoverCrop) {
    if (!adjustingCover || savingCover || !folder || !currentUserId) return;
    const source = adjustingCover;
    setAdjustingCover(null);
    await saveCover(source, crop);
  }

  // Also the Try Again of a failed upload: the same photo and the same crop,
  // so a failed upload never makes the collector pick and frame it again.
  async function saveCover(source: NonNullable<typeof adjustingCover>, crop: FolderCoverCrop) {
    if (savingCover || !folder || !currentUserId) return;
    setSavingCover(true);
    const previousUploadPath = folder.cover_source === 'upload' ? folder.cover_storage_path : null;
    try {
      if (source.kind === 'item') {
        const updated = await applyCoverUpdate({
          cover_source: 'item',
          cover_item_id: source.item.id,
          cover_storage_path: null,
          cover_image_url: null,
          cover_crop: crop,
        });
        if (updated && previousUploadPath) {
          await deleteFolderCover(previousUploadPath, currentUserId);
        }
      } else {
        let uploaded;
        try {
          uploaded = await uploadFolderCover(source.uri, currentUserId);
        } catch (uploadErr: unknown) {
          // Nothing changed: the folder still has its current cover.
          if (__DEV__) console.warn('[cover] upload failed:', uploadErr);
          const kind = classifyStorageUploadFailure(uploadErr);
          const copy = uploadFailureAlert(kind, 'cover');
          // A refused photo would be refused again — no Try Again for it.
          Alert.alert(
            copy.title,
            copy.message,
            kind === 'rejected'
              ? undefined
              : [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Try Again', onPress: () => void saveCover(source, crop) },
                ],
          );
          return;
        }
        const updated = await applyCoverUpdate({
          cover_source: 'upload',
          cover_storage_path: uploaded.storagePath,
          cover_item_id: null,
          cover_image_url: uploaded.publicUrl,
          cover_crop: crop,
        });
        if (updated && previousUploadPath && previousUploadPath !== uploaded.storagePath) {
          await deleteFolderCover(previousUploadPath, currentUserId);
        } else if (!updated) {
          // P2.3: the new upload never became this folder's cover — release it.
          await deleteFolderCover(uploaded.storagePath, currentUserId);
        }
      }
    } catch (e) {
      if (__DEV__) console.warn('[cover] save failed:', e);
      Alert.alert('Cover not saved', 'Something went wrong saving your cover. Please try again.');
    } finally {
      setSavingCover(false);
    }
  }

  function handleCancelAdjustCover() {
    setAdjustingCover(null);
  }

  // Menu-row press handler — deliberately does NOT call
  // ImagePicker.launchImageLibraryAsync() itself. FolderCoverMenu's own
  // <Modal> is still fully presented/mounted at the instant this fires, and
  // closing it via setShowCoverMenu(false) only *starts* its dismiss
  // animation — it does not complete synchronously. launchImageLibraryAsync()
  // on iOS calls through to presenting a native
  // UIImagePickerController/PHPickerViewController; presenting that while
  // FolderCoverMenu's own UIViewController-backed Modal is still
  // mid-dismissal is a documented iOS pitfall ("Attempt to present <X>
  // while a presentation is in progress") — UIKit can decline the
  // presentation outright, in which case launchImageLibraryAsync's returned
  // promise never resolves, since the native completion handler it's
  // waiting on never fires. Every OTHER expo-image-picker call site in this
  // app (profile-v2-screen.tsx's avatar picker, item/[id].tsx's add-photos)
  // either launches from a native Alert.alert (whose own dismissal is
  // already complete by the time its onPress fires — no RN Modal involved)
  // or from inline screen UI with no modal to race at all. FolderCoverMenu
  // is the only RN <Modal> immediately followed by a native picker launch
  // anywhere in this codebase, so there's no other in-app precedent to
  // directly copy — this defers to Modal's own onDismiss (iOS-only, but
  // exactly the class this bug is) instead of guessing at a delay.
  function handleChooseCoverFromLibrary() {
    if (savingCover || !folder || !currentUserId) return;
    if (Platform.OS === 'ios') {
      pendingLibraryPickRef.current = true;
      setShowCoverMenu(false);
    } else {
      // Android's Modal has no onDismiss callback, and its native photo
      // picker is a separate Activity (launched via Intent) rather than a
      // UIViewController presentation racing FolderCoverMenu's own — this
      // exact failure mode is iOS-specific, so Android keeps the original
      // immediate close-then-launch sequence.
      setShowCoverMenu(false);
      void runLibraryCoverPick();
    }
  }

  async function runLibraryCoverPick() {
    if (!folder || !currentUserId) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow access to your photo library.');
      return;
    }
    // allowsEditing: false — this picker now only SELECTS a photo. Native
    // iOS/Android cropping is skipped entirely; the selected image is
    // handed straight to FolderCoverAdjuster (the same "Choose from
    // Folder" crop/zoom/reposition UI) below, converging both cover
    // sources onto one cropper instead of two different UIs. quality: 1
    // (no picker-side recompression) since the adjuster's own Save is now
    // the only place this image gets uploaded.
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 1,
    });
    if (result.canceled || !result.assets[0]) return;

    // Sized for upload before framing (lib/upload-images.ts — at most 4096px
    // long edge, aspect ratio kept, JPEG unless it's already a JPEG/PNG/WebP
    // within limits), so the adjuster frames exactly the photo that will be
    // uploaded. A photo that can't be used is explained here; the current
    // cover is untouched.
    let prepared;
    try {
      prepared = await prepareImageForUpload(result.assets[0], COLLECTION_COVER_RULES);
    } catch (e: unknown) {
      if (__DEV__) console.warn('[cover] preparation failed:', e);
      const copy = prepareFailureAlert(e instanceof UploadImagePrepareError ? e.code : 'unreadable');
      Alert.alert(copy.title, copy.message);
      return;
    }
    setAdjustingCover({ kind: 'library', uri: prepared.uri });
  }

  async function handleRemoveCover() {
    if (savingCover || !folder || !currentUserId) return;
    setShowCoverMenu(false);
    setSavingCover(true);
    const previousUploadPath = folder.cover_source === 'upload' ? folder.cover_storage_path : null;
    // Reverts to the same implicit default a folder starts with — no
    // separate "no cover at all" cover_source value exists, and this
    // matches that existing convention rather than inventing a new one.
    const updated = await applyCoverUpdate({
      cover_source: 'first_card',
      cover_storage_path: null,
      cover_item_id: null,
      cover_image_url: null,
      cover_crop: null,
    });
    if (updated && previousUploadPath) {
      await deleteFolderCover(previousUploadPath, currentUserId);
    }
    setSavingCover(false);
  }

  const showInitialLoading = loading && items.length === 0;
  // Search-focused layout for the default grid while Search is open: the
  // cover banner, the identity/title/social panel and the about row step
  // aside, and the search field takes the pinned row's place directly under
  // the navigation, so results get the screen above the keyboard. Closing
  // Search restores everything. Card mode keeps its own layout.
  const searchLayout = searchVisible && !isCardMode && !showInitialLoading && items.length > 0;
  // Retry after a failed load re-requests the header tally too, so one tap
  // recovers both the grid and the count.
  function retryLoad() {
    refreshItems();
    refreshTally();
  }

  // Failed refresh with items already on screen — kept visible below (never
  // cleared/replaced), just flagged with this lightweight inline row above
  // the grid. Same shape as the Collections-tab's refreshErrorRow/refresh()
  // pattern. Computed once, rendered in both isCardMode and grouping-mode
  // branches below rather than duplicated.
  const itemsErrorBanner =
    itemsError && items.length > 0 ? (
      <View style={styles.refreshErrorRow}>
        <Text style={styles.refreshErrorText} numberOfLines={1}>
          Couldn&apos;t refresh cards
        </Text>
        <Pressable onPress={retryLoad} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.refreshErrorRetry}>Retry</Text>
        </Pressable>
      </View>
    ) : null;

  // Mixed grid — nested Collections Piece 2. Child folders are first-class
  // tiles in the SAME 3-column grid as items (no separate "Folders"
  // section/heading), interleaved by the exact same newest-first
  // created_at ordering useItems already applies to collection_items —
  // compareGridEntriesByRecency (hooks/use-collection.ts) is the one shared
  // comparator every mixed grid/preview in the app uses, so `kind` never
  // determines position, only recency does. Not shown in isCardMode (that
  // per-player filtered gallery is a narrower slice of this folder's own
  // items, not the right place to also surface child folders).
  // Grandchildren/descendant items are deliberately never included — only
  // this folder's own direct children and direct items.
  const gridEntries = useMemo<CollectionGridEntry[]>(() => {
    if (isCardMode) {
      return filteredCardItems.map((item) => ({ kind: 'item' as const, item }));
    }
    // Collections: the nested collections alone, in the owner's sibling order.
    if (displayMode === 'collections') {
      return childFolders
        .map((folder) => ({ kind: 'folder' as const, folder }))
        .sort(compareGridEntriesByRecency);
    }
    // Feature with no filter: the grid exactly as before (items in saved
    // order, nested collections interleaved).
    if (displayMode === 'feature' && activeFilter === 'all') {
      const combined: CollectionGridEntry[] = [
        ...childFolders.map((folder) => ({ kind: 'folder' as const, folder })),
        ...filteredCardItems.map((item) => ({ kind: 'item' as const, item })),
      ];
      return combined.sort(compareGridEntriesByRecency);
    }
    // A filter, A-Z or Most Viewed: items only.
    return displayItems.map((item) => ({ kind: 'item' as const, item }));
  }, [isCardMode, childFolders, filteredCardItems, displayMode, activeFilter, displayItems]);

  // Default (non-card-mode) grid only — see FolderGridRow's own comment.
  // Chunked once here (not inside renderItem) so identical chunking logic
  // isn't repeated per render pass, and so isLast (for exact-parity bottom
  // spacing, see styles.manualGridRow) is known up front.
  const gridRows = useMemo(() => {
    const rows: CollectionGridEntry[][] = [];
    for (let i = 0; i < gridEntries.length; i += CARD_NUM_COLUMNS) {
      rows.push(gridEntries.slice(i, i + CARD_NUM_COLUMNS));
    }
    return rows;
  }, [gridEntries]);

  // Reorder mode's grid — the draft order (kept in step with the live items,
  // see reconcileOrder) as items, and the default grid's exact cell geometry
  // (same column width, card aspect ratio and 1pt gaps), so entering the
  // mode doesn't shift or resize a single tile.
  const reorderDraftItems = useMemo(() => {
    if (!reorderMode) return [];
    const byId = new Map(cardItems.map((item) => [item.id, item]));
    return reconcileOrder(
      reorderDraft,
      cardItems.map((item) => item.id),
    ).flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
  }, [reorderMode, reorderDraft, cardItems]);
  const reorderGeometry = useMemo<GridGeometry>(
    () => ({
      cellWidth: cardThumbWidth,
      cellHeight: cardThumbWidth / PREVIEW_CARD_ASPECT_RATIO,
      columnGap: GRID_GAP,
      rowGap: GRID_GAP,
      columns: CARD_NUM_COLUMNS,
    }),
    [cardThumbWidth],
  );

  // Reorder mode's edge auto-scroll: scrolls the default grid's FlatList
  // within its real range, and reports the visible content area — below the
  // pinned identity panel, above the floating tab bar — in window
  // coordinates (this screen has no native header, so the list's own layout
  // y is already its window y).
  const gridScrollYRef = useRef(0);
  const gridContentHeightRef = useRef(0);
  const gridListFrameRef = useRef({ top: 0, height: 0 });
  const stickyBarHeightRef = useRef(0);
  // The default grid's scroll offset and where its sticky filter row sits
  // in the list (the cover/header block's height), on the UI thread: the
  // filter row is see-through at rest (over the cover's reflection) and
  // turns solid as it reaches its pinned position.
  const gridScrollY = useSharedValue(0);
  const stickyRowTop = useSharedValue(0);
  const stickyBarBgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      gridScrollY.value,
      [stickyRowTop.value - STICKY_BAR_SOLID_FADE, stickyRowTop.value],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));
  const stickyBarCornersStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      gridScrollY.value,
      [stickyRowTop.value - FILTER_PANEL_CORNER_FADE, stickyRowTop.value],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));
  // The default-grid header row's height, for lining its artwork band up
  // with the cover's top edge.
  const [headerRowHeight, setHeaderRowHeight] = useState(0);
  function handleGridScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    gridScrollYRef.current = e.nativeEvent.contentOffset.y;
    gridScrollY.value = e.nativeEvent.contentOffset.y;
    navbarOnScroll(e);
  }
  const reorderAutoScroll: ReorderGridAutoScroll = {
    scrollBy: (dy) => {
      const maxY = Math.max(0, gridContentHeightRef.current - gridListFrameRef.current.height);
      const next = Math.min(maxY, Math.max(0, gridScrollYRef.current + dy));
      const moved = next - gridScrollYRef.current;
      if (moved !== 0) {
        gridListRef.current?.scrollToOffset({ offset: next, animated: false });
        gridScrollYRef.current = next;
      }
      return moved;
    },
    getEdges: () => {
      const frame = gridListFrameRef.current;
      return {
        top: frame.top + stickyBarHeightRef.current,
        bottom: Math.min(
          frame.top + frame.height,
          windowHeight - insets.bottom - FLOATING_NAV_BOTTOM_GAP - TAB_BAR_HEIGHT,
        ),
      };
    },
  };

  const stickyRowsData = useMemo<FolderGridRow[]>(() => {
    if (moveListMode && filteredCardItems.length > 0) {
      return [
        { kind: 'sticky' },
        { kind: 'moveHint' },
        ...filteredCardItems.map((item) => ({ kind: 'moveItem' as const, item })),
      ];
    }
    if (reorderMode && cardItems.length > 0) {
      return [{ kind: 'sticky' }, { kind: 'reorderHint' }, { kind: 'reorderGrid' }];
    }
    if (gridRows.length === 0) return [{ kind: 'sticky' }, { kind: 'empty' }];
    return [
      { kind: 'sticky' },
      ...gridRows.map((entries, index) => ({ kind: 'row' as const, entries, isLast: index === gridRows.length - 1 })),
    ];
  }, [gridRows, reorderMode, moveListMode, filteredCardItems, cardItems]);

  // ── Loading / not-found / private states ────────────────────────
  // Only relevant now that non-owner traffic (public profiles, Saved,
  // shared links) can reach this screen — folder loading used to be a
  // no-op here since the Collection tab only ever opened the signed-in
  // user's own folders.
  if (folderLoading) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <SafeAreaView style={styles.container} edges={['bottom']}>
          <View style={styles.center}>
            <ActivityIndicator size="large" color={PV2.actionPrimary} />
          </View>
        </SafeAreaView>
      </>
    );
  }

  if (!folder && folderError) {
    // Distinct from the legitimate not-found branch below — a real
    // query/network failure, never mistaken for "this collection doesn't
    // exist." Retry calls the same loadFolder() the mount effect uses.
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <SafeAreaView style={styles.container} edges={['bottom']}>
          <View style={[styles.headerTop, { paddingTop: insets.top + 10 }]}>
            {/* '/collection' — COLLECTION_ROOT_ROUTE in lib/cachecase-navigation.ts,
                the tabs group's Collection root — not '/(tabs)' (Feed), since a
                folder route's natural fallback is the collection it lives in. */}
            <BackButton fallbackHref="/collection" />
          </View>
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>Couldn&apos;t load this collection</Text>
            <Text style={styles.emptyBody}>Check your connection and try again.</Text>
            <Pressable style={styles.emptyButton} onPress={loadFolder}>
              <Text style={styles.emptyButtonText}>Retry</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </>
    );
  }

  if (!folder) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <SafeAreaView style={styles.container} edges={['bottom']}>
          <View style={[styles.headerTop, { paddingTop: insets.top + 10 }]}>
            {/* '/collection' — COLLECTION_ROOT_ROUTE in lib/cachecase-navigation.ts,
                the tabs group's Collection root — not '/(tabs)' (Feed), since a
                folder route's natural fallback is the collection it lives in. */}
            <BackButton fallbackHref="/collection" />
          </View>
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>Collection not found</Text>
          </View>
        </SafeAreaView>
      </>
    );
  }

  if (isPrivate) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <SafeAreaView style={styles.container} edges={['bottom']}>
          <View style={[styles.headerTop, { paddingTop: insets.top + 10 }]}>
            {/* '/collection' — COLLECTION_ROOT_ROUTE in lib/cachecase-navigation.ts,
                the tabs group's Collection root — not '/(tabs)' (Feed), since a
                folder route's natural fallback is the collection it lives in. */}
            <BackButton fallbackHref="/collection" />
          </View>
          <View style={styles.center}>
            <Text style={styles.privateIcon}>🔒</Text>
            <Text style={styles.emptyTitle}>This collection is private</Text>
            <Text style={styles.emptyBody}>Only the owner can view this collection.</Text>
          </View>
        </SafeAreaView>
      </>
    );
  }

  // Default (non-card-mode) grid's FlatList ListHeaderComponent — cover
  // banner + search bar, exactly the same JSX/styles that used to render as
  // plain siblings above the grid (see the removed block's comment further
  // up). Non-sticky: this scrolls away normally, which is what makes it
  // ListHeaderComponent rather than part of the sticky data[0] row below.
  // Always passed to FlatList (never conditionally omitted) even when both
  // conditions below are false and it renders nothing visible — omitting
  // the prop itself would shift every ScrollView child index down by one,
  // breaking stickyHeaderIndices={[1]}, which assumes this occupies index 0.
  function renderFolderListHeader() {
    return (
      // Measured outside the overlap: its height is exactly where the
      // filter panel sits (and pins) in the list.
      <View
        onLayout={(e) => {
          stickyRowTop.value = e.nativeEvent.layout.height;
        }}>
      <View style={filterPanelOverlap > 0 && { marginBottom: -filterPanelOverlap }}>
        {/* The cover's colours continuing below it, behind the (see-through
            at rest) filter row. Before the cover, so the cover hides its
            bleed — unless the filter panel overlaps the cover (below). */}
        {showCoverReflection && filterPanelOverlap === 0 && (
          <ArtworkReflectionBelow
            uri={coverSource!.uri}
            cacheKey={coverSource!.cacheKey}
            width={windowWidth}
            top={windowWidth / FOLDER_COVER_ASPECT_RATIO}
            height={COVER_REFLECTION_BELOW_HEIGHT}
            artworkAspectRatio={FOLDER_COVER_ASPECT_RATIO}
          />
        )}
        {/* Square cover with the collection's title, description, counts
            and Like/Comment/Share over its lower part — purely a display
            surface (cover changes go through Edit Folder → Change Cover).
            A collection with no cover gets the same details as a plain
            block instead, with no empty image space. Hidden while
            searching (the search field takes over the top). */}
        {!searchLayout && !showCoverHero && <View style={styles.folderInfoPlain}>{renderFolderInfo(false)}</View>}
        {showCoverHero && !searchLayout && (
          <View style={styles.coverHero}>
            {/* Waits for the folder row (a fast plain read, started at mount
                alongside the cover request) so the image's FIRST load already
                uses its final stable cacheKey — otherwise a cover URL that
                arrived first would download under its URL, then download
                again once the key could be built. The id check keeps a
                previous folder's row (same screen instance, new route id)
                from ever keying this folder's cover. */}
            {coverSource && (
              <FolderCoverImage
                // Detail URL once signed; until then the cached preview.
                uri={coverSource.uri}
                cacheKey={coverSource.cacheKey}
                // While the detail bytes download, keep showing the preview.
                placeholder={
                  coverUrl && coverPreviewPeek && folder
                    ? {
                        uri: coverPreviewPeek.url,
                        cacheKey: folderCoverCacheKey(
                          identity,
                          folder,
                          coverPreviewPeek.servedTier ?? COMPACT_IMAGE_TIER,
                          coverPreviewPeek.token,
                        ),
                      }
                    : undefined
                }
                crop={
                  folder?.cover_source === 'item' || folder?.cover_source === 'upload'
                    ? (folder.cover_crop ?? null)
                    : null
                }
              />
            )}
            {/* Bottom-up shade so white text reads on light and dark covers. */}
            <LinearGradient
              pointerEvents="none"
              colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.45)', 'rgba(0,0,0,0.85)']}
              locations={[0, 0.45, 1]}
              style={styles.coverHeroShade}
            />
            {/* Details on the left, the engagement rail on the right, bottom
                aligned — the rail rises with a longer title/description. */}
            {/* Raised clear of the filter panel laid over the cover's bottom. */}
            <View
              style={[
                styles.coverHeroOverlay,
                filterPanelOverlap > 0 && { paddingBottom: COVER_OVERLAY_PADDING_BOTTOM + filterPanelOverlap },
              ]}>
              <View style={styles.coverHeroInfo}>{renderFolderInfo(true)}</View>
              <EngagementRail
                actions={folderRailActions({
                  onPress: () => setCommentsVisible(true),
                  count: folderCommentCount,
                  label: 'Collection comments',
                })}
              />
            </View>
          </View>
        )}
        {/* Show more on a long description: the full text, below the cover. */}
        {showCoverHero && !searchLayout && descriptionExpanded && folderDescription && (
          <Pressable
            style={styles.folderDescriptionFull}
            onPress={() => setExpandedDescriptionFor(null)}
            accessibilityRole="button"
            accessibilityHint="Shows less">
            <Text style={styles.folderDescription}>{folderDescription}</Text>
            <Text style={styles.folderDescriptionToggle}>Show less</Text>
          </Pressable>
        )}
        {/* The filter panel's rounded top over the cover's bottom edge: the
            cover's reflection, drawn over the cover from the panel's top
            down. The panel itself (the sticky row) is see-through at rest. */}
        {showCoverReflection && filterPanelOverlap > 0 && (
          <ArtworkReflectionBelow
            uri={coverSource!.uri}
            cacheKey={coverSource!.cacheKey}
            width={windowWidth}
            top={windowWidth / FOLDER_COVER_ASPECT_RATIO}
            height={COVER_REFLECTION_BELOW_HEIGHT}
            artworkAspectRatio={FOLDER_COVER_ASPECT_RATIO}
            overlap={filterPanelOverlap}
            radius={FILTER_PANEL_RADIUS}
          />
        )}
      </View>
      </View>
    );
  }

  // The collection's title, description, year/type/genre line, counts and
  // Like/Comment/Share (+ Tag). `onCover`: laid over the square cover (white
  // text, shade behind it, description clamped to two lines — Show more
  // opens the full text below the cover); otherwise a plain block for a
  // collection without a cover.
  function renderFolderInfo(onCover: boolean) {
    const clampDescription = descriptionClampable && !(onCover ? false : descriptionExpanded);
    const showDescriptionHere = !!folderDescription && !(onCover && descriptionExpanded);
    return (
      <>
        <Text
          style={[styles.folderInfoTitle, onCover && styles.onCoverText]}
          numberOfLines={2}
          accessibilityRole="header">
          {screenTitle}
        </Text>
        {showDescriptionHere && (
          <Pressable
            disabled={!descriptionClampable}
            onPress={() => setExpandedDescriptionFor(descriptionExpanded ? null : (folder?.id ?? null))}
            accessibilityRole={descriptionClampable ? 'button' : 'text'}
            accessibilityHint={
              descriptionClampable ? (descriptionExpanded ? 'Shows less' : 'Shows the full description') : undefined
            }>
            <Text
              style={[styles.heroDescription, onCover && styles.onCoverText]}
              numberOfLines={clampDescription ? 2 : undefined}>
              {folderDescription}
            </Text>
            {descriptionClampable && (
              <Text style={[styles.folderDescriptionToggle, onCover && styles.onCoverToggle]}>
                {descriptionExpanded && !onCover ? 'Show less' : 'Show more'}
              </Text>
            )}
          </Pressable>
        )}
        {folderMetaLine && (
          <Text style={[styles.folderMetaLine, onCover && styles.onCoverSecondary]} numberOfLines={1}>
            {folderMetaLine}
          </Text>
        )}
        {/* "N items | M collections": items include every nested gallery,
            collections are direct children (useFolderTally). Only the RPC's
            complete answer — an empty slot while loading, a plain note if
            it failed. */}
        <View style={styles.heroMetaActionsRow}>
          {showInitialLoading || tallyStatus === 'loading' ? (
            <View />
          ) : tally ? (
            <Text style={[styles.itemCountLabel, onCover && styles.onCoverSecondary]}>
              {tally.totalItems} {tally.totalItems === 1 ? 'item' : 'items'} |{' '}
              {tally.childCollections} {tally.childCollections === 1 ? 'collection' : 'collections'}
            </Text>
          ) : (
            <Text style={[styles.itemCountLabel, onCover && styles.onCoverSecondary]}>Collection count unavailable</Text>
          )}

          {/* On the cover these live in the engagement rail instead. */}
          {!onCover && (
          <View style={styles.galleryActionsGroup}>
            <Pressable onPress={() => setCommentsVisible(true)} hitSlop={10} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Collection comments">
              <IconSymbol name="message" size={20} color={PV2.textPrimary} />
            </Pressable>
            <Pressable
              onPress={toggleFolderLike}
              disabled={folderLikeInFlight}
              hitSlop={10}
              style={styles.likeBtn}
              accessibilityRole="button"
              accessibilityLabel={liked ? 'Unlike collection' : 'Like collection'}
              accessibilityState={{ selected: liked }}>
              <IconSymbol
                name={liked ? 'heart.fill' : 'heart'}
                size={20}
                color={liked ? PV2.accent : PV2.textPrimary}
              />
              <Text style={[styles.likeCount, onCover && styles.onCoverSecondary, liked && styles.likeCountActive]}>
                {likeCount}
              </Text>
            </Pressable>
            <Pressable onPress={() => setShareSheetVisible(true)} hitSlop={10} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Share collection">
              <IconSymbol name="square.and.arrow.up" size={20} color={PV2.textPrimary} />
            </Pressable>
            {renderTagButton()}
          </View>
          )}
        </View>
      </>
    );
  }

  // Default (non-card-mode) grid's sticky FlatList row (data[0], kind:
  // 'sticky') — the entire black identity/title/actions panel as ONE
  // pinned unit, per the "do not split the black panel into multiple
  // independently sticky pieces" requirement. compactUserRow/titleRow
  // unchanged; the item-count + Comment/Like/Share row below them now
  // shares one line (styles.metaActionsRow) instead of two stacked ones —
  // still wrapped in one extra View (styles.folderStickyBar) so it has an opaque
  // background (matches styles.container's own PV2.bg) and the 10px gap to
  // whatever follows it (previously gridContent's own paddingTop:10; now
  // that this panel — not the grid's first row — is what directly precedes
  // that gap, the gap moved onto this wrapper instead, see
  // styles.folderStickyBar's own comment).
  function renderFolderStickyBar() {
    // Search-focused layout: the search field IS the pinned row (so it stays
    // put under the navigation while results scroll), standing in for the
    // identity/title/social panel until Search closes.
    if (searchLayout) {
      return (
        <View style={styles.searchStickyBar}>
          <CollectionSearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search players, teams..."
            style={styles.searchBar}
            autoFocus
          />
        </View>
      );
    }
    // Reorder / move-list modes work on the saved order — no controls.
    if (reorderMode || moveListMode) return <View style={styles.folderStickyBarEmpty} />;
    // Nothing to arrange yet (no items, no nested collections).
    if (items.length === 0 && childFolders.length === 0) return <View style={styles.folderStickyBarEmpty} />;
    // Disabled while selecting, so a selection never includes items a
    // filter has just hidden.
    const controlsDisabled = selectMode;
    return (
      <View style={styles.folderStickyBar}>
        {/* The bar's background: clear at rest (the cover's reflection shows
            through), solid by the time it pins, so the grid never shows
            through it while pinned. */}
        {/* Pinned, the rounded corners show the header's artwork band
            continuing below it (the header's own bleed), not the grid. */}
        <Animated.View pointerEvents="none" style={[styles.folderStickyBarCorners, stickyBarCornersStyle]}>
          {showCoverReflection && headerRowHeight > 0 ? (
            <View style={[styles.folderStickyBarCornersBand, { top: -headerRowHeight, height: headerRowHeight }]}>
              <ItemArtworkHeaderReflection
                uri={coverSource!.uri}
                cacheKey={coverSource!.cacheKey}
                width={windowWidth}
                heroTop={headerRowHeight}
                headerBottom={headerRowHeight}
                artworkAspectRatio={FOLDER_COVER_ASPECT_RATIO}
              />
            </View>
          ) : null}
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.folderStickyBarBg, stickyBarBgStyle]} />
        {/* Item Detail's illuminated outline along the rounded top. */}
        <ItemPanelGlowBorder
          width={windowWidth}
          radius={FILTER_PANEL_RADIUS}
          sideFadeHeight={FILTER_PANEL_SIDE_FADE}
        />
        <View style={[styles.displayControlsRow, controlsDisabled && styles.displayControlsDisabled]}>
          {showFilterRow ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.facetScroll}
              contentContainerStyle={styles.facetRow}
              accessibilityRole="tablist">
              {COLLECTION_ITEM_FILTERS.map(({ value, label }) => {
                const selected = value === activeFilter;
                return (
                  <Pressable
                    key={value}
                    // One at a time; tapping the selected filter again
                    // returns to All.
                    onPress={() => setItemFilter(selected ? 'all' : value)}
                    disabled={controlsDisabled}
                    style={[styles.facetPill, selected && styles.facetPillSelected]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected, disabled: controlsDisabled }}
                    accessibilityLabel={value === 'all' ? 'Show all items' : `Filter: ${label}`}
                    testID={`collection-filter-${value}`}>
                    <Text style={[styles.facetPillText, selected && styles.facetPillTextSelected]}>{label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <View style={styles.facetScroll} />
          )}
          <Pressable
            ref={displayMenu.triggerRef}
            onPress={displayMenu.openMenu}
            disabled={controlsDisabled}
            hitSlop={8}
            style={styles.displayTrigger}
            accessibilityRole="button"
            accessibilityLabel={`Display: ${displayModeLabel(displayMode)}`}
            accessibilityHint="Changes how this collection is shown"
            testID="collection-display-trigger">
            <Text style={styles.displayTriggerText}>{displayModeLabel(displayMode)}</Text>
            <IconSymbol name="chevron.down" size={12} color={PV2.textSecondary} />
          </Pressable>
        </View>
        {displayMode === 'most_viewed' && !isCardMode && (
          <View style={styles.displayNoteRow}>
            {viewCounts.status === 'error' ? (
              <>
                <Text style={styles.displayNoteText} numberOfLines={1}>
                  Couldn’t load view counts — showing Feature order.
                </Text>
                <Pressable onPress={retryViewCounts} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.displayNoteAction}>Retry</Text>
                </Pressable>
              </>
            ) : (
              <Text style={styles.displayNoteText} numberOfLines={1}>
                {viewCounts.status === 'ready'
                  ? `Views by other collectors since ${VIEW_TRACKING_SINCE}.`
                  : 'Loading view counts…'}
              </Text>
            )}
          </View>
        )}
        <AnchoredMenu
          visible={displayMenu.open}
          anchor={displayMenu.anchor}
          onRequestClose={displayMenu.closeMenu}
          align="end">
          {COLLECTION_DISPLAY_OPTIONS.map((option) => {
            const selected = option.value === displayMode;
            return (
              <Pressable
                key={option.value}
                style={[menuStyles.item, styles.displayMenuItem]}
                onPress={() => {
                  displayMenu.closeMenu();
                  selectDisplayMode(option.value);
                }}
                hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                testID={`collection-display-${option.value}`}>
                <Text style={[menuStyles.itemLabel, styles.displayMenuLabel]} numberOfLines={1}>
                  {option.label}
                </Text>
                {/* Always reserves the checkmark's width, so the menu is as
                    wide as its longest label plus the mark whichever option
                    is selected. */}
                <View style={styles.displayMenuCheck}>
                  {selected && <IconSymbol name="checkmark" size={14} color={PV2.textPrimary} />}
                </View>
              </Pressable>
            );
          })}
        </AnchoredMenu>
      </View>
    );
  }

  // Single-tile renderer shared by BOTH grids below — card mode's original
  // numColumns-based FlatList (key supplied by its own keyExtractor, this
  // component's key prop is simply unused/harmless there) and the default
  // mode's manually-chunked rows (key required there, since those tiles are
  // built via a raw .map(), not FlatList's own renderItem+keyExtractor
  // pairing). Exactly the same JSX/styles/logic as before — only extracted
  // into a function so it isn't duplicated between the two grids.
  function renderGridTile(entry: CollectionGridEntry, key: string) {
    if (entry.kind === 'folder') {
      // First card inside the nested folder, falling back to its cover —
      // see getNestedFolderTileImage. This folder's OWN hero (above) is
      // untouched and still uses its cover.
      const tileImage = getNestedFolderTileImage(
        entry.folder,
        identity,
        { urls: signedUrls, statuses: gridStatuses, servedTiers: gridServedTiers },
        { urls: childCoverUrls, servedTiers: childCoverServedTiers, tokens: childCoverTokens },
      );
      return (
        <Pressable
          key={key}
          testID={`child-folder-${entry.folder.id}`}
          style={[styles.thumb, { width: cardThumbWidth, aspectRatio: PREVIEW_CARD_ASPECT_RATIO }]}
          // Nested folders are never a bulk-move or reorder candidate
          // (both are items-only) — disabled rather than removed from the
          // grid, so neither mode reshuffles the layout, matching how the
          // current-folder row in MoveItemModal stays visible-but-disabled
          // rather than vanishing.
          disabled={selectMode || reorderMode}
          onPress={() => {
            prefetchFolderHeaderCover(entry.folder.id);
            router.push({
              pathname: '/collection/[folderId]',
              params: { folderId: entry.folder.id, title: entry.folder.name },
            });
          }}>
          {tileImage ? (
            <Image
              source={tileImage}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.thumbPlaceholder} />
          )}
          {/* Small, subtle upper-right badge — the only thing that
              distinguishes a nested-collection tile from an ordinary item
              tile. Same dark-scrim-circle language as this screen's own
              heroCounterBadge, so it reads as "this tile is a folder"
              without competing with the cover photo underneath it.
              pointerEvents="none" so it never steals the tile's own tap
              target. */}
          <View style={styles.folderBadge} pointerEvents="none">
            <IconSymbol name="folder.fill" size={12} color="#fff" />
          </View>
        </Pressable>
      );
    }
    const isSelected = selectMode && selectedIds.has(entry.item.id);
    return (
      <Pressable
        key={key}
        testID={`collection-item-${entry.item.id}`}
        style={[
          styles.thumb,
          { width: cardThumbWidth, aspectRatio: PREVIEW_CARD_ASPECT_RATIO },
          isSelected && styles.thumbSelected,
        ]}
        onPress={() => {
          if (selectMode) toggleItemSelected(entry.item.id);
          else openItem(entry.item);
        }}
        // Long-press only ever enters Select mode from the default (non-
        // card-mode) grid — isCardMode's per-player hero gallery has no
        // Select-mode header/bulk-action-bar of its own (see the header
        // JSX below), so entering it there would produce selection state
        // with no visible way to act on or exit it. Reorder mode never
        // renders these tiles (its drag grid replaces them), so this
        // long-press can't compete with the drag's own. The long-pressed item is
        // NOT pre-selected — long-press just opens the Reorder/Move bar;
        // items are then picked for Move by tapping them.
        onLongPress={() => {
          if (!isCardMode && !selectMode && !reorderMode) enterSelectMode();
        }}
        accessibilityRole="button"
        accessibilityState={selectMode ? { selected: isSelected } : undefined}>
        {entry.item.primary_image_id && signedUrls.get(entry.item.primary_image_id) ? (
          <Image
            source={{
              uri: signedUrls.get(entry.item.primary_image_id),
              cacheKey: itemImageCacheKey(identity, entry.item.primary_image_id, COMPACT_IMAGE_TIER, gridServedTiers),
            }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={styles.thumbPlaceholder} />
        )}
        {/* Selection checkmark — only rendered once actually selected, so
            an unselected tile in Select mode looks identical to normal
            browsing (no dimming/scrim needed for "no ambiguity": a
            selected tile always has both the accent border above AND this
            badge, never just one). */}
        {isSelected && (
          <View style={styles.selectionBadge} pointerEvents="none">
            <IconSymbol name="checkmark.circle.fill" size={22} color={PV2.actionPrimary} />
          </View>
        )}
      </Pressable>
    );
  }

  // Compact list row shared by the Order Items and Move lists — thumbnail,
  // title, one metadata line, and a caller-supplied trailing marker. Same
  // COMPACT-tier signed URL + cache key (signedUrls/gridServedTiers) as the
  // grid, so no new image work.
  function renderCompactItemRow(
    item: CollectionItem,
    {
      testID,
      highlighted,
      onPress,
      disabled,
      accessibilityLabel,
      trailing,
    }: {
      testID: string;
      highlighted: boolean;
      onPress: () => void;
      disabled?: boolean;
      accessibilityLabel: string;
      trailing: ReactNode;
    },
  ) {
    const title = item.title ?? item.player ?? 'Card';
    const metadata = reorderRowMetadata(item);
    const imageUri = item.primary_image_id ? signedUrls.get(item.primary_image_id) : undefined;
    return (
      <Pressable
        testID={testID}
        style={({ pressed }) => [styles.reorderRow, highlighted && styles.reorderRowRanked, pressed && styles.reorderRowPressed]}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ selected: highlighted }}
        accessibilityLabel={accessibilityLabel}>
        <View style={styles.reorderThumb}>
          {item.primary_image_id && imageUri ? (
            <Image
              source={{
                uri: imageUri,
                cacheKey: itemImageCacheKey(identity, item.primary_image_id, COMPACT_IMAGE_TIER, gridServedTiers),
              }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.thumbPlaceholder} />
          )}
        </View>
        <View style={styles.reorderRowText}>
          <Text style={styles.reorderRowTitle} numberOfLines={1}>
            {title}
          </Text>
          {metadata ? (
            <Text style={styles.reorderRowMeta} numberOfLines={1}>
              {metadata}
            </Text>
          ) : null}
        </View>
        {trailing}
      </Pressable>
    );
  }

  // Reorder mode's grid cell — the same thumbnail as the default grid's tile
  // (same signed COMPACT-tier URL and expo-image cacheKey from signedUrls/
  // gridServedTiers, so it's already in memory: no new signing request and
  // no re-download, however often cards move). No fade-in, so a card never
  // flickers as it's rearranged.
  function renderReorderTile(item: CollectionItem) {
    const imageId = item.primary_image_id;
    const uri = imageId ? signedUrls.get(imageId) : undefined;
    return (
      <View style={styles.reorderTile}>
        {imageId && uri ? (
          <Image
            source={{ uri, cacheKey: itemImageCacheKey(identity, imageId, COMPACT_IMAGE_TIER, gridServedTiers) }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={styles.thumbPlaceholder} />
        )}
      </View>
    );
  }

  // Move list row — tap-to-select, the same selectedIds/toggleItemSelected
  // the grid's Select mode uses. Check on the right: filled accent check when
  // selected, empty ring when not.
  function renderMoveRow(item: CollectionItem) {
    const selected = selectedIds.has(item.id);
    const title = item.title ?? item.player ?? 'Card';
    return renderCompactItemRow(item, {
      testID: `move-item-${item.id}`,
      highlighted: selected,
      onPress: () => toggleItemSelected(item.id),
      accessibilityLabel: selected ? `${title}, selected, tap to deselect` : `${title}, tap to select`,
      trailing: selected ? (
        <IconSymbol name="checkmark.circle.fill" size={24} color={PV2.actionPrimary} />
      ) : (
        <View style={styles.moveCheckEmpty} />
      ),
    });
  }

  // Move list's Select All / Clear — over the rows actually listed (the
  // search-filtered set, same as the rows on screen).
  const allListedSelected =
    filteredCardItems.length > 0 && filteredCardItems.every((item) => selectedIds.has(item.id));
  function toggleSelectAllListed() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of filteredCardItems) {
        if (allListedSelected) next.delete(item.id);
        else next.add(item.id);
      }
      return next;
    });
  }

  function gridTileKey(entry: CollectionGridEntry) {
    return entry.kind === 'folder' ? `folder-${entry.folder.id}` : entry.item.id;
  }

  // Exactly the same two empty states as before (same copy/styles) — now a
  // plain JSX value instead of a ListEmptyComponent function, since the
  // default grid's FlatList always has at least one row (the sticky bar),
  // so FlatList's own "data.length === 0" ListEmptyComponent trigger would
  // never fire there; this is rendered directly as data[1]'s content (kind:
  // 'empty') instead. Card mode's FlatList still has no other guaranteed
  // row, so it keeps using this via the real ListEmptyComponent prop.
  // While the metadata search is still answering, "No matches" would be
  // premature — say it's searching instead.
  const emptyStateContent =
    !isCardMode && activeFilter === 'favorites' ? (
      <View style={styles.emptyWrap}>
        <Text style={styles.emptyTitle}>No favorites yet</Text>
        <Text style={styles.emptyBody}>
          {isOwner
            ? 'Tap the star on an item to add it to your Favorites.'
            : 'This collector hasn’t marked any favorites in this collection.'}
        </Text>
      </View>
    ) : !isCardMode && displayMode === 'collections' ? (
      <View style={styles.emptyWrap}>
        <Text style={styles.emptyTitle}>No collections inside</Text>
        <Text style={styles.emptyBody}>
          {isOwner ? 'Collections you add inside this one appear here.' : 'This collection has no collections inside it.'}
        </Text>
        {isOwner && (
          <Pressable style={styles.emptyButton} onPress={() => setShowCreateFolderModal(true)}>
            <Text style={styles.emptyButtonText}>Add Collection</Text>
          </Pressable>
        )}
      </View>
    ) : search.trim() && cardItems.length > 0 ? (
      searchPending ? (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyBody}>Searching…</Text>
        </View>
      ) : (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyTitle}>No matches</Text>
          <Text style={styles.emptyBody}>Try a different search term.</Text>
        </View>
      )
    ) : (
      <View style={styles.emptyWrap}>
        <Text style={styles.emptyTitle}>No items yet</Text>
        <Text style={styles.emptyBody}>Add your first item to this collection.</Text>
        {isOwner && (
          <Pressable style={styles.emptyButton} onPress={addCard}>
            <Text style={styles.emptyButtonText}>Add Item</Text>
          </Pressable>
        )}
      </View>
    );

  // The cover image as the hero shows it: the detail URL once signed, until
  // then the cached preview, each under its stable cacheKey. Shared by the
  // cover itself and its artwork reflections (same bytes, no extra download).
  // The id check keeps a previous folder's row (same screen instance, new
  // route id) from ever keying this folder's cover.
  const coverSource: { uri: string; cacheKey?: string } | null =
    folder && folder.id === folderId && (coverUrl || coverPreviewPeek)
      ? coverUrl
        ? {
            uri: coverUrl,
            cacheKey: folderCoverCacheKey(
              identity,
              folder,
              coverHeroServedTiers.get(folder.id) ?? FOLDER_HEADER_COVER_TIER,
              coverHeroTokens.get(folder.id),
            ),
          }
        : {
            uri: coverPreviewPeek!.url,
            cacheKey: folderCoverCacheKey(
              identity,
              folder,
              coverPreviewPeek!.servedTier ?? COMPACT_IMAGE_TIER,
              coverPreviewPeek!.token,
            ),
          }
      : null;
  // Browse view with a cover: the header and the area under the cover take
  // on the cover's colours.
  const showCoverReflection = !!coverSource && showCoverHero && !searchLayout;
  // The filter panel (the sticky row, when it has controls) overlaps the
  // cover's bottom edge. Not while the long description is open below the
  // cover (the panel would cover its text).
  const showFilterPanel =
    !searchLayout && !reorderMode && !moveListMode && (items.length > 0 || childFolders.length > 0);
  const filterPanelOverlap =
    showFilterPanel && showCoverReflection && !descriptionExpanded ? FILTER_PANEL_OVERLAP : 0;

  return (
    <>
      {/* No swipe-back while reordering: an edge swipe that starts as a
          drag in the left column must never leave (and drop the draft, or
          abandon a save in flight). Cancel/Done are the way out. */}
      <Stack.Screen options={{ headerShown: false, gestureEnabled: !reorderMode }} />
      {report.sheet}
      <SafeAreaView style={styles.container} edges={['bottom']}>
        {isCardMode ? (
          // Individual-card gallery — layout only for now (matches the
          // latest mockup): top bar with back/add/menu, the hero cover box,
          // then an action row (like/comment left, search/bookmark/share
          // right). Only the search icon has no handler yet — everything
          // else reuses the folder-level actions already wired below.
          <>
            <View style={[styles.headerTop, { paddingTop: insets.top + 10 }]}>
              <BackButton fallbackHref="/collection" />

              <View style={styles.headerTopActions}>
                {isOwner && (
                  <Pressable
                    onPress={addCard}
                    hitSlop={10}
                    style={styles.iconBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Add Item">
                    <IconSymbol name="plus" size={24} color={PV2.textPrimary} />
                  </Pressable>
                )}
                {isOwner && (
                  <Pressable onPress={() => setEditVisible(true)} hitSlop={10} style={styles.iconBtn}>
                    <IconSymbol name="line.3.horizontal" size={22} color={PV2.textPrimary} />
                  </Pressable>
                )}
                {!isOwner && currentUserId && folder && (
                  <Pressable
                    onPress={openFolderReport}
                    hitSlop={10}
                    style={styles.iconBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Report collection">
                    <IconSymbol name="ellipsis" size={22} color={PV2.textPrimary} />
                  </Pressable>
                )}
              </View>
            </View>

            <View style={styles.heroSection}>
              <GestureDetector gesture={heroPan}>
                <View style={styles.heroBox}>
                  {activeHeroItem && (
                    <>
                      {/* Base layer — the committed, settled image. Never
                          animates itself; only the overlay below does.
                          contentPosition top:'0%' keeps the source image's
                          own top edge (face/upper body) fully uncropped —
                          cover-fit trims the excess from the bottom instead.
                          Resolved via the signed-delivery Edge Function
                          (item-images beta privacy hardening) — renders
                          nothing (the panel's own dark background shows
                          through) rather than falling back to a raw public
                          URL while the signed URL is still resolving. */}
                      {activeHeroItem.primary_image_id && heroImageSource(activeHeroItem.primary_image_id) && (
                        <Image
                          source={heroImageSource(activeHeroItem.primary_image_id)!}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          contentPosition={HERO_IMAGE_CONTENT_POSITION}
                          cachePolicy="memory-disk"
                        />
                      )}
                      {/* Overlay — present only mid-transition, crossfades
                          the incoming image on top of the base layer. Once
                          fully opaque, heroIndex commits to match and this
                          layer unmounts with no visible change. Same
                          contentPosition as the base layer so nothing jumps
                          vertically during the crossfade. */}
                      {pendingHeroItem && pendingHeroItem.primary_image_id && heroImageSource(pendingHeroItem.primary_image_id) && (
                        <AnimatedExpoImage
                          source={heroImageSource(pendingHeroItem.primary_image_id)!}
                          style={[StyleSheet.absoluteFill, heroOverlayStyle]}
                          contentFit="cover"
                          contentPosition={HERO_IMAGE_CONTENT_POSITION}
                          cachePolicy="memory-disk"
                        />
                      )}
                      <LinearGradient
                        colors={['transparent', 'rgba(0,0,0,0.75)']}
                        style={StyleSheet.absoluteFill}
                        pointerEvents="none"
                      />
                      {heroItems.length > 1 && (
                        <View style={styles.heroCounterBadge} pointerEvents="none">
                          <Text style={styles.heroCounterText}>
                            {clampedHeroDisplayIndex + 1} / {heroItems.length}
                          </Text>
                        </View>
                      )}
                    </>
                  )}
                  <View style={styles.heroBottomRow}>
                    <View style={styles.heroTextWrap}>
                      <Text style={styles.heroTitle} numberOfLines={1}>
                        {screenTitle}
                      </Text>
                      {!showInitialLoading && (
                        <Text style={styles.heroCount}>ITEMS {String(visibleCount).padStart(2, '0')}</Text>
                      )}
                    </View>
                    <EngagementRail
                      style={styles.heroRail}
                      actions={folderRailActions({
                        onPress: () => setGalleryCommentsVisible(true),
                        count: galleryCommentCount,
                        label: 'Gallery comments',
                      })}
                    />
                  </View>
                </View>
              </GestureDetector>
            </View>

          </>
        ) : (
          <>
            <View
              style={[styles.headerTop, { paddingTop: insets.top + 10 }]}
              onLayout={(e) => setHeaderRowHeight(e.nativeEvent.layout.height)}>
              {/* The cover's colours, blurred and mirrored above it, behind
                  the navigation row. Clipped to the row. */}
              {showCoverReflection && headerRowHeight > 0 && (
                <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.headerReflectionClip]}>
                  <ItemArtworkHeaderReflection
                    uri={coverSource!.uri}
                    cacheKey={coverSource!.cacheKey}
                    width={windowWidth}
                    heroTop={headerRowHeight}
                    headerBottom={headerRowHeight}
                    artworkAspectRatio={FOLDER_COVER_ASPECT_RATIO}
                  />
                </View>
              )}
              {reorderMode ? (
                // Disabled mid-save (it would abandon it) and while a card is
                // lifted (a second finger can't end the mode mid-drag).
                <Pressable
                  onPress={handleReorderCancel}
                  hitSlop={10}
                  disabled={savingReorder || reorderDragActive}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel reordering">
                  <Text style={[styles.selectCancelText, savingReorder && styles.selectCancelTextDisabled]}>
                    Cancel
                  </Text>
                </Pressable>
              ) : moveListMode ? (
                // Back to the grid, still in Select mode with the selection
                // kept — the outer Cancel there exits Select mode entirely.
                <Pressable onPress={() => setMoveListMode(false)} hitSlop={10}>
                  <Text style={styles.selectCancelText}>Cancel</Text>
                </Pressable>
              ) : selectMode ? (
                <Pressable onPress={cancelSelectMode} hitSlop={10}>
                  <Text style={styles.selectCancelText}>Cancel</Text>
                </Pressable>
              ) : (
                <BackButton fallbackHref="/collection" />
              )}

              {/* The collection owner's @username, centred in the navigation
                  bar (browse mode only). Opens their profile for anyone but
                  the owner. */}
              {!reorderMode && !moveListMode && !selectMode && headerUser && (
                <View style={styles.headerUserWrap} pointerEvents="box-none">
                  <Pressable
                    style={styles.headerUserPress}
                    disabled={isOwner}
                    hitSlop={8}
                    onPress={() =>
                      router.push({ pathname: '/user/[username]', params: { username: headerUser.username } })
                    }
                    accessibilityRole={isOwner ? 'text' : 'link'}
                    accessibilityLabel={isOwner ? `@${headerUser.username}` : `Open @${headerUser.username}'s profile`}>
                    <View style={styles.headerAvatar}>
                      {headerUser.avatar_url ? (
                        <Image
                          source={{ uri: headerUser.avatar_url }}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          transition={200}
                        />
                      ) : (
                        <View style={[StyleSheet.absoluteFill, styles.compactAvatarPlaceholder]}>
                          <Text style={styles.headerAvatarInitial}>
                            {(headerUser.display_name || headerUser.username).charAt(0).toUpperCase()}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.headerUsername} numberOfLines={1}>
                      @{headerUser.username}
                    </Text>
                  </Pressable>
                </View>
              )}

              {reorderMode ? (
                <View style={styles.reorderHeaderRight}>
                  <Text style={styles.selectCountText}>Reorder Items</Text>
                  <Pressable
                    onPress={handleReorderDone}
                    hitSlop={10}
                    disabled={savingReorder || reorderDragActive}
                    style={styles.reorderDoneBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Done reordering">
                    {savingReorder ? (
                      <ActivityIndicator size="small" color={PV2.actionPrimary} />
                    ) : (
                      <Text style={styles.reorderDoneText}>Done</Text>
                    )}
                  </Pressable>
                </View>
              ) : moveListMode ? (
                <View style={styles.reorderHeaderRight}>
                  <Text style={styles.selectCountText}>{selectedIds.size} Selected</Text>
                  <Pressable
                    onPress={handleListAction}
                    hitSlop={10}
                    disabled={selectedIds.size === 0 || removingFromCollection}
                    style={styles.reorderDoneBtn}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: selectedIds.size === 0 }}
                    accessibilityLabel={`${LIST_ACTION_LABEL[listAction]} ${selectedIds.size} selected`}
                    testID="collection-list-action">
                    {removingFromCollection ? (
                      <ActivityIndicator size="small" color={PV2.actionPrimary} />
                    ) : (
                      <Text style={[styles.reorderDoneText, selectedIds.size === 0 && styles.moveHeaderBtnDisabled]}>
                        {LIST_ACTION_LABEL[listAction]}
                      </Text>
                    )}
                  </Pressable>
                </View>
              ) : selectMode ? (
                <Text style={styles.selectCountText}>
                  {selectedIds.size} Selected
                </Text>
              ) : (
                <View style={styles.headerTopActions}>
                  {!showInitialLoading && items.length > 0 && (
                    <Pressable
                      onPress={toggleSearch}
                      hitSlop={10}
                      style={styles.iconBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Search"
                      accessibilityState={{ selected: searchVisible }}>
                      <IconSymbol
                        name="magnifyingglass"
                        size={22}
                        color={searchVisible ? PV2.actionPrimary : PV2.textPrimary}
                      />
                    </Pressable>
                  )}
                  {isOwner && (
                    <Pressable
                      onPress={() => setShowAddMenu(true)}
                      hitSlop={10}
                      style={styles.iconBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Add">
                      <IconSymbol name="plus" size={24} color={PV2.textPrimary} />
                    </Pressable>
                  )}
                  {isOwner && (
                    <Pressable onPress={() => setEditVisible(true)} hitSlop={10} style={styles.iconBtn}>
                      <IconSymbol name="line.3.horizontal" size={22} color={PV2.textPrimary} />
                    </Pressable>
                  )}
                  {!isOwner && currentUserId && folder && (
                    <Pressable
                      onPress={openFolderReport}
                      hitSlop={10}
                      style={styles.iconBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Report collection">
                      <IconSymbol name="ellipsis" size={22} color={PV2.textPrimary} />
                    </Pressable>
                  )}
                </View>
              )}
            </View>

            {/* Cover/search (non-sticky) and the identity/title/actions
                "black panel" (sticky) used to render here as plain
                siblings, directly above the grid's own FlatList. They now
                render INSIDE that same FlatList instead — cover+search via
                ListHeaderComponent (renderFolderListHeader), the panel as
                the FlatList's own first data row (renderFolderStickyBar,
                data[0], kind: 'sticky') — so FlatList's native
                stickyHeaderIndices can pin the panel natively once it
                reaches the top, without a second nested scroll container or
                manual scrollY tracking. See renderFolderListHeader/
                renderFolderStickyBar below and the FlatList render further
                down for the actual JSX (unchanged in content/styling, only
                moved). isCardMode's own hero/actions above this branch is
                untouched — it keeps its original fixed-header layout. */}
          </>
        )}

        {showInitialLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={PV2.actionPrimary} />
          </View>
        ) : itemsError && items.length === 0 ? (
          // Real query/network failure with nothing already on screen —
          // distinct from the legitimate "No items yet" empty state further
          // down. Retry re-runs the items and tally loads the focus effect uses.
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>Couldn&apos;t load cards</Text>
            <Text style={styles.emptyBody}>Check your connection and try again.</Text>
            <Pressable style={styles.emptyButton} onPress={retryLoad}>
              <Text style={styles.emptyButtonText}>Retry</Text>
            </Pressable>
          </View>
        ) : isCardMode ? (
          // Card mode's original grid — untouched: numColumns/
          // columnWrapperStyle's automatic row-grouping, gridEntries
          // directly as data, ListEmptyComponent for the empty state. Card
          // mode has its own fixed (non-scrolling) header rendered above
          // (heroSection/galleryActionsRow) and was never part of this
          // request — no sticky behavior applies here.
          <>
            {itemsErrorBanner}
            <FlatList
              data={gridEntries}
              numColumns={CARD_NUM_COLUMNS}
              keyExtractor={(entry) => gridTileKey(entry)}
              columnWrapperStyle={styles.row}
              contentContainerStyle={[
                styles.gridContent,
                styles.cardGridContent,
                { paddingBottom: TAB_BAR_HEIGHT + insets.bottom + 24 },
              ]}
              onScroll={navbarOnScroll}
              scrollEventThrottle={scrollEventThrottle}
              onEndReached={handleGridEndReached}
              onEndReachedThreshold={0.5}
              renderItem={({ item: entry }) => renderGridTile(entry, gridTileKey(entry))}
              ListEmptyComponent={() => emptyStateContent}
            />
          </>
        ) : (
          // Default (non-card-mode) grid — the same visual grid as before,
          // now sharing one FlatList with the cover/search header
          // (ListHeaderComponent, non-sticky) and the black identity/title/
          // actions panel (data[0], kind: 'sticky') so stickyHeaderIndices
          // can pin that panel natively. See FolderGridRow/
          // renderFolderListHeader/renderFolderStickyBar's own comments.
          <>
            {itemsErrorBanner}
            <FlatList<FolderGridRow>
              ref={gridListRef}
              data={stickyRowsData}
              keyExtractor={(row, index) =>
                row.kind === 'sticky'
                  ? 'sticky-header'
                  : row.kind === 'empty'
                      ? 'empty-state'
                      : row.kind === 'reorderHint'
                        ? 'reorder-hint'
                        : row.kind === 'reorderGrid'
                          ? 'reorder-grid'
                          : row.kind === 'moveHint'
                            ? 'move-hint'
                            : row.kind === 'moveItem'
                              ? `move-${row.item.id}`
                              : `row-${index}`
              }
              keyboardShouldPersistTaps="handled"
              // Search layout: any drag on the results dismisses the keyboard
              // (Search stays open), and on iOS the keyboard's height is
              // added to the list's bottom inset so every result — the last
              // row included — can be scrolled above it.
              keyboardDismissMode={searchLayout || Platform.OS !== 'ios' ? 'on-drag' : 'interactive'}
              automaticallyAdjustKeyboardInsets={searchLayout && Platform.OS === 'ios'}
              // Called here (an already-built element), NOT passed as a bare
              // function reference. VirtualizedList's own rendering does
              // `isValidElement(ListHeaderComponent) ? ListHeaderComponent :
              // <ListHeaderComponent />` — renderFolderListHeader is a new
              // closure on every render of this screen (rank taps, the
              // reorder-save refetch, etc.), so passing the function itself
              // made every one of those re-renders look like "a different
              // component type" to React, which fully unmounted and
              // remounted the whole header subtree — including
              // FolderCoverImage's <Image> — on every single one. Passing
              // the element instead lets normal reconciliation (diffing the
              // same <View>/<FolderCoverImage> tags) take over, so the cover
              // image is updated in place, never torn down.
              ListHeaderComponent={renderFolderListHeader()}
              stickyHeaderIndices={[1]}
              contentContainerStyle={[
                styles.gridContentSticky,
                {
                  // Extra reserved space while the bulk action bar is
                  // showing (see BULK_BAR_RESERVED_HEIGHT's own comment) —
                  // otherwise the last grid row would sit directly behind
                  // it once scrolled to the bottom. The bar itself now
                  // shows for the whole of Select mode (Move disabled at 0
                  // selected, Reorder always available — see the bar's own
                  // render site), not just once something is selected.
                  paddingBottom: TAB_BAR_HEIGHT + insets.bottom + 24 + (selectMode ? BULK_BAR_RESERVED_HEIGHT : 0),
                },
              ]}
              onScroll={handleGridScroll}
              scrollEventThrottle={scrollEventThrottle}
              // Reorder mode: the list holds still under a lifted card (the
              // grid's edge auto-scroll moves it instead), and these three
              // keep what that auto-scroll measures against current.
              scrollEnabled={!reorderDragActive}
              onLayout={(e) => {
                gridListFrameRef.current = { top: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height };
              }}
              onContentSizeChange={(_w, h) => {
                gridContentHeightRef.current = h;
              }}
              onEndReached={handleGridEndReached}
              onEndReachedThreshold={0.5}
              renderItem={({ item: row }) => {
                if (row.kind === 'sticky') {
                  return (
                    <View
                      onLayout={(e) => {
                        stickyBarHeightRef.current = e.nativeEvent.layout.height;
                      }}>
                      {renderFolderStickyBar()}
                    </View>
                  );
                }
                if (row.kind === 'empty') return emptyStateContent;
                if (row.kind === 'reorderHint') {
                  return (
                    <Text
                      style={[styles.reorderHint, reorderSaveFailed && styles.reorderHintError]}
                      accessibilityLiveRegion="polite">
                      {savingReorder
                        ? 'Saving the new order…'
                        : reorderSaveFailed
                          ? "Couldn't save the new order, so your previous order was restored. Arrange your items again and tap Done to retry."
                          : 'Press and hold an item, then drag it to a new spot. Tap Done to save.'}
                    </Text>
                  );
                }
                if (row.kind === 'reorderGrid') {
                  return (
                    <CollectionReorderGrid
                      items={reorderDraftItems}
                      geometry={reorderGeometry}
                      enabled={!savingReorder}
                      onReorder={handleReorderDrop}
                      onDragActiveChange={setReorderDragActive}
                      autoScroll={reorderAutoScroll}
                      renderItem={renderReorderTile}
                      accessibilityLabelFor={(item, index) =>
                        `${item.title ?? item.player ?? 'Card'}, position ${index + 1} of ${reorderDraftItems.length}`
                      }
                      testIDFor={(item) => `reorder-item-${item.id}`}
                    />
                  );
                }
                if (row.kind === 'moveHint') {
                  return (
                    <View style={styles.moveHintRow}>
                      <Text style={styles.moveHintText}>Tap items to select them.</Text>
                      <Pressable onPress={toggleSelectAllListed} hitSlop={10} accessibilityRole="button">
                        <Text style={styles.moveSelectAllText}>{allListedSelected ? 'Clear' : 'Select All'}</Text>
                      </Pressable>
                    </View>
                  );
                }
                if (row.kind === 'moveItem') return renderMoveRow(row.item);
                return (
                  <View style={[styles.manualGridRow, !row.isLast && styles.manualGridRowGap]}>
                    {row.entries.map((entry) => renderGridTile(entry, gridTileKey(entry)))}
                  </View>
                );
              }}
            />
          </>
        )}
      </SafeAreaView>

      {/* Bulk action bar — absolutely positioned above the global floating
          tab bar (components/navigation/global-floating-tab-bar.tsx:
          bottom = insets.bottom + 4, height TAB_BAR_HEIGHT), never a sibling
          inside the scrolling FlatList, so it stays fixed/accessible while
          scrolling and can never be scrolled behind the tab pill. Shown for
          the whole of Select mode now, not just once ≥1 item is selected —
          Reorder is a mode switch, not a bulk operation on the current
          selection, so it has to stay reachable at 0 selected too; Move
          alone becomes "unavailable" there via its own disabled state
          below, never by hiding the whole bar. */}
      {selectMode && !moveListMode && (
        <View style={[styles.bulkBar, { bottom: TAB_BAR_HEIGHT + insets.bottom + 16 }]} pointerEvents="box-none">
          {/* Just the two actions, centered — the selection count already
              shows in the header ("N Selected"). */}
          <View style={styles.bulkBarInner}>
            <View style={styles.bulkBarActions}>
              {/* Reorder is owner-only (the RPC refuses anyone else anyway). */}
              {isOwner && (
                <Pressable style={styles.bulkBarReorderBtn} onPress={handleEnterReorderMode}>
                  <Text style={styles.bulkBarReorderBtnText}>Reorder</Text>
                </Pressable>
              )}
              {/* Always enabled, like Reorder — picks the action; the items
                  are chosen in the Move list it opens, which starts clean. */}
              <Pressable style={styles.bulkBarMoveBtn} onPress={handleEnterMoveList}>
                <Text style={styles.bulkBarMoveBtnText}>Move</Text>
              </Pressable>
              {/* Add to other collections / Remove from this one (owner-only;
                  the RPCs refuse anyone else anyway). */}
              {isOwner && (
                <Pressable
                  style={styles.bulkBarReorderBtn}
                  onPress={openMoreActions}
                  accessibilityRole="button"
                  accessibilityLabel="More actions"
                  testID="collection-bulk-more">
                  <IconSymbol name="ellipsis" size={18} color={PV2.textPrimary} />
                </Pressable>
              )}
            </View>
          </View>
        </View>
      )}

      {isOwner && folderId && (
        <MoveItemModal
          mode="bulk"
          visible={showBulkMoveModal}
          itemIds={Array.from(selectedIds)}
          sourceFolderId={folderId}
          currentUserId={currentUserId}
          onClose={() => setShowBulkMoveModal(false)}
          onMoved={handleBulkMoved}
        />
      )}

      {isOwner && currentUserId && (
        <AddToCollectionsModal
          visible={showBulkAddModal}
          currentUserId={currentUserId}
          items={items
            .filter((i) => selectedIds.has(i.id))
            .map((i) => ({ id: i.id, is_public: i.is_public, folder_id: i.folder_id }))}
          alreadyInFolderIds={folderId ? [folderId] : []}
          onClose={() => setShowBulkAddModal(false)}
          onAdded={handleBulkAdded}
        />
      )}

      {isOwner && folderId && (
        <AddExistingItemsModal
          visible={showAddExisting}
          currentUserId={currentUserId}
          folderId={folderId}
          folderName={folderTitle}
          existingItemIds={existingItemIds}
          onClose={() => setShowAddExisting(false)}
          onAdded={handleExistingItemsAdded}
        />
      )}

      {isOwner && (
        <CollectionAddMenu
          visible={showAddMenu}
          onClose={() => setShowAddMenu(false)}
          onAddExisting={() => {
            setShowAddMenu(false);
            setShowAddExisting(true);
          }}
          onAddFolder={() => {
            setShowAddMenu(false);
            setShowCreateFolderModal(true);
          }}
          onAddItem={() => {
            setShowAddMenu(false);
            addCard();
          }}
        />
      )}

      {isOwner && currentUserId && (
        <CreateFolderModal
          visible={showCreateFolderModal}
          userId={currentUserId}
          parentFolderId={folderId}
          onClose={() => setShowCreateFolderModal(false)}
          onCreated={() => {
            setShowCreateFolderModal(false);
            refreshChildFolders();
            refreshTally();
          }}
        />
      )}

      {isOwner && (
        <FolderEditModal
          visible={editVisible}
          folder={folder}
          currentUserId={currentUserId}
          onClose={() => setEditVisible(false)}
          onSaved={(updated) => setFolder(updated)}
          onDeleted={() => router.back()}
          onChangeCover={openCoverMenu}
          // Offered only where Reorder mode exists (the default grid) and
          // there's something to arrange.
          onReorderItems={!isCardMode && cardItems.length >= 2 ? openReorderFromMenu : undefined}
        />
      )}

      {isOwner && (
        <FolderCoverMenu
          visible={showCoverMenu}
          onClose={() => setShowCoverMenu(false)}
          onDismiss={() => {
            // iOS only (see runLibraryCoverPick's own comment) — fires once
            // this Modal's dismiss animation has actually finished, which
            // is the deterministic signal handleChooseCoverFromLibrary
            // defers to instead of a guessed delay.
            if (pendingLibraryPickRef.current) {
              pendingLibraryPickRef.current = false;
              void runLibraryCoverPick();
            }
          }}
          onChooseFromFolder={() => {
            setShowCoverMenu(false);
            setShowCoverItemPicker(true);
          }}
          onChooseFromLibrary={handleChooseCoverFromLibrary}
          onRemoveCover={handleRemoveCover}
          hasCover={folder?.cover_source === 'upload' || folder?.cover_source === 'item'}
        />
      )}

      {isOwner && (
        <FolderCoverItemPicker
          visible={showCoverItemPicker}
          onClose={() => setShowCoverItemPicker(false)}
          items={items}
          signedUrls={signedUrls}
          onSelect={handleChooseFromFolderItem}
        />
      )}

      {isOwner && adjustingCover && (
        <FolderCoverAdjuster
          visible
          uri={adjustingCover.uri}
          onSave={handleSaveAdjustedCover}
          onCancel={handleCancelAdjustCover}
        />
      )}

      <ShareSheet
        visible={shareSheetVisible}
        onClose={() => setShareSheetVisible(false)}
        heading="Share Collection"
        imageUri={coverUrl ?? coverPreviewPeek?.url ?? null}
        imageShape="square"
        title={folderTitle}
        subtitle={ownerProfile ? `@${ownerProfile.username}` : null}
        feed={
          !currentUserId
            ? { kind: 'unsupported', subtitle: 'Sign in to post to your feed' }
            : isOwner && folder && !folder.is_public
              ? {
                  kind: 'blocked',
                  subtitle: 'Make this collection public to share',
                  noticeTitle: 'This collection must be public before it can be posted.',
                  noticeText: 'Change the collection’s visibility and try again.',
                  fixLabel: 'Edit Collection',
                  onFix: () => setTimeout(() => setEditVisible(true), 350),
                }
              : { kind: 'available', subtitle: 'Post with this collection.', onPress: handleShareToFeed }
        }
        dm={{ kind: 'unsupported', subtitle: 'Not available for collections yet' }}
        onShareElsewhere={handleShareElsewhere}
      />

      {taggingAvailable && folderId ? (
        <CollectorTagSheet
          visible={tagSheetVisible}
          onClose={() => setTagSheetVisible(false)}
          target={{ kind: 'collection', id: folderId }}
          ownerId={folder?.user_id}
          ownerUsername={ownerProfile?.username ?? null}
          contentTitle={folderTitle}
        />
      ) : null}

      <FolderCommentsSheet
        visible={commentsVisible}
        onClose={() => {
          setCommentsVisible(false);
          refreshFolderCommentCount();
        }}
        folderId={folderId}
        folderTitle={folderTitle}
        currentUserId={currentUserId}
      />

      <GalleryCommentsSheet
        visible={galleryCommentsVisible}
        onClose={() => {
          setGalleryCommentsVisible(false);
          refreshGalleryCommentCount();
        }}
        folderId={folderId}
        playerKey={activePlayer}
        galleryTitle={screenTitle}
        currentUserId={currentUserId}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PV2.bg,
  },
  // Top row — back chevron on the left, management icons (add/menu) on the
  // right. Title + its own action row (heart/comment/bookmark/share) live
  // in a separate row below the search bar, not inline with back here.
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  headerTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerReflectionClip: {
    overflow: 'hidden',
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Phase 2 Select mode — text buttons/label replacing headerTopActions'
  // icon row while active (see headerTop's own conditional above). Not
  // `iconBtn` (fixed 36x36 square, sized for a single glyph) — these are
  // variable-width text, so they get their own minimal hit-area padding
  // instead.
  selectCancelText: {
    fontSize: 16,
    color: PV2.textSecondary,
  },
  selectCancelTextDisabled: {
    color: PV2.textTertiary,
  },
  selectCountText: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  // Reorder mode header — groups the "Reorder Items" label with the Done
  // button on the header's right side (Cancel stays alone on the left, via
  // headerTop's own space-between) — see that render site's own comment
  // for why this isn't a true 3-slot centered layout.
  reorderHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  reorderDoneBtn: {
    minWidth: 40,
    alignItems: 'flex-end',
  },
  reorderDoneText: {
    fontSize: 16,
    fontWeight: '700',
    color: PV2.actionPrimary,
  },
  // Phase 2 bulk action bar — see its own render-site comment for why this
  // is absolutely positioned as a sibling of the SafeAreaView rather than
  // inside the FlatList (stays fixed while scrolling, sits above the
  // global floating tab bar). left/right match BAR_HORIZONTAL_INSET's
  // general sizing intent (a floating pill inset from both edges) without
  // importing that private constant from global-floating-tab-bar.tsx.
  bulkBar: {
    position: 'absolute',
    left: 20,
    right: 20,
  },
  bulkBarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(9,10,16,0.97)',
    borderWidth: 1,
    borderColor: 'rgba(100,105,145,0.28)',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
  bulkBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bulkBarReorderBtn: {
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: PV2.border,
  },
  bulkBarReorderBtnText: {
    color: PV2.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  bulkBarMoveBtn: {
    backgroundColor: PV2.actionPrimaryFill,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 22,
  },
  bulkBarMoveBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  // Title's own full-width row — the like/comment/bookmark/share controls
  // that used to share this row (squeezing the title's available width)
  // now live in their own row below (styles.metaActionsRow, alongside the
  // item count), which carries the title-row-to-grid gap that used to live
  // here.
  titleRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingTop: 4,
    // metaActionsRow below now carries the title-to-actions-row gap (via its
    // own marginBottom), so this only needs to clear the title's descenders.
    paddingBottom: 0,
  },
  likeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 4,
    height: 36,
  },
  likeCount: {
    fontSize: 13,
    fontWeight: '600',
    color: PV2.textSecondary,
    minWidth: 10,
  },
  likeCountActive: {
    color: PV2.accent,
  },
  // flex:1 (its only sibling in titleRow was removed) — takes the row's
  // full width now instead of competing for space with the action icons
  // that used to share this row.
  title: {
    flex: 1,
    fontSize: 24,
    fontWeight: '800',
    color: PV2.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  // Item count (left) + Comment/Like/Share (right), one row — see this
  // block's own JSX comment (renderFolderStickyBar) for why an empty View
  // (not omitting the child entirely) fills this slot during initial load.
  // Owns the horizontal/vertical spacing itemCountLabel and galleryActionsRow
  // used to carry separately when they were two stacked rows.
  metaActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    marginTop: 4,
    marginBottom: 6,
  },
  // Folder metadata, not an action control — reads as part of the title
  // above it, so it uses the same muted secondary-text token as the rest of
  // this screen's metadata (compactUsername/likeCount/etc.) rather than
  // introducing a new color. No margin/padding of its own now — metaActionsRow
  // (its flex parent) owns that.
  itemCountLabel: {
    fontSize: 13,
    color: PV2.textSecondary,
    // With four actions beside it (Tag added), a long count on a narrow
    // phone wraps instead of pushing the icons off the edge.
    flexShrink: 1,
    marginRight: 12,
  },
  // Comment/Like/Share group as it sits nested inside metaActionsRow —
  // same icon gap (24) as galleryActionsRow below, but no padding/margin of
  // its own (metaActionsRow's own paddingHorizontal already provides the
  // row's right edge). Distinct from galleryActionsRow (still used
  // unchanged by the card-mode header further down, which is NOT part of
  // this layout pass) so that row's own self-contained padding is never
  // doubled up by being nested here.
  galleryActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
  },
  privateIcon: {
    fontSize: 40,
    marginBottom: 12,
  },
  // Compact identity row — non-owner viewing someone else's folder only
  // (public profiles, Saved). Lightweight on purpose: just avatar +
  // @username, no name/border/background shell/chevron. The outer wrap
  // carries the page's normal horizontal padding and the row-to-title-row
  // gap; the press target itself is content-sized (alignSelf:'flex-start'),
  // not the full row width.
  compactUserRow: {
    paddingHorizontal: 12,
    // Combined with searchBar's own marginBottom (10, unchanged — so the
    // owner's own view, which never renders this row, keeps its original
    // search-to-title spacing untouched) this lands the search-to-row gap
    // at 24px, within the requested 22-28px range.
    marginTop: 14,
    // Combined with titleRow's own paddingTop (4, unchanged) this lands
    // the row-to-title gap at 16px, within the requested 14-18px range.
    marginBottom: 12,
  },
  compactUserPress: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 10,
    paddingVertical: 4,
  },
  compactAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: 'hidden',
    backgroundColor: PV2.collectorPanelBg,
    flexShrink: 0,
  },
  compactAvatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactAvatarInitial: {
    fontSize: 14,
    fontWeight: '700',
    color: PV2.textPrimary,
  },
  compactUsername: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  // Card-mode-only "cover" — a large gray banner holding the title/count,
  // sitting below its own headerTop row (back/add/menu) rather than having
  // those buttons float on top of it.
  heroSection: {
    paddingHorizontal: 12,
  },
  heroBox: {
    width: '100%',
    aspectRatio: 1.55,
    borderRadius: 20,
    backgroundColor: PV2.collectorPanelBg,
    borderWidth: 1,
    borderColor: PV2.collectorPanelBorder,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  // Gallery hero: title block on the left, engagement rail on the right,
  // bottom aligned.
  heroBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  heroTextWrap: {
    flex: 1,
    padding: 18,
  },
  heroRail: {
    paddingRight: 8,
    paddingBottom: 12,
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: PV2.textPrimary,
  },
  heroCount: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: PV2.textSecondary,
    textTransform: 'uppercase',
  },
  heroCounterBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  heroCounterText: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.85)',
  },
  // Folder cover/hero banner — edge-to-edge (no horizontal margin, like
  // this screen's own grid below), landscape FOLDER_COVER_ASPECT_RATIO,
  // square corners (FOLDER_COVER_RADIUS = 0) — a banner, not another
  // rounded trading-card tile. backgroundColor preserves the existing dark
  // page background showing through while the signed URL is still
  // resolving (see showCoverHero's own "loading OR ready" gate above).
  coverHero: {
    width: '100%',
    aspectRatio: FOLDER_COVER_ASPECT_RATIO,
    borderRadius: FOLDER_COVER_RADIUS,
    overflow: 'hidden',
    backgroundColor: PV2.bg,
  },
  // Bottom-up shade behind the overlay — tall enough for a two-line title,
  // two description lines, the meta line and the actions row.
  coverHeroShade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
  },
  // The details laid over the cover's lower part, inset from both edges.
  coverHeroOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 6,
    paddingBottom: COVER_OVERLAY_PADDING_BOTTOM,
  },
  coverHeroInfo: {
    flex: 1,
    gap: 4,
  },
  // A collection without a cover: the same details, no image space.
  folderInfoPlain: {
    paddingHorizontal: 14,
    paddingTop: 4,
    gap: 4,
  },
  folderInfoTitle: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '800',
    color: PV2.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  heroDescription: {
    fontSize: 14,
    lineHeight: 19,
    color: PV2.textPrimary,
  },
  onCoverText: {
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  onCoverSecondary: {
    color: 'rgba(255,255,255,0.85)',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  onCoverToggle: {
    color: '#FFFFFF',
    textDecorationLine: 'underline',
  },
  heroMetaActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  folderDescriptionFull: {
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 2,
  },
  folderStickyBarEmpty: {
    height: 0,
  },
  // Filter bubbles (scrolling) + the display dropdown (fixed, right).
  displayControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 2,
  },
  displayControlsDisabled: {
    opacity: 0.4,
  },
  facetScroll: {
    flex: 1,
  },
  facetRow: {
    paddingLeft: 12,
    paddingRight: 8,
    gap: 8,
    alignItems: 'center',
  },
  facetPill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PV2.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facetPillSelected: {
    backgroundColor: PV2.textPrimary,
    borderColor: PV2.textPrimary,
  },
  facetPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  facetPillTextSelected: {
    color: PV2.bg,
  },
  // The display-mode selector: a dark rounded pill, fixed at the right of
  // the filter row (never shrinks, so the bubbles scroll beside it).
  displayTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 14,
    marginLeft: 4,
    marginRight: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(22,23,30,0.92)',
    flexShrink: 0,
  },
  displayTriggerText: {
    fontSize: 13,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  displayMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    minWidth: 168,
  },
  displayMenuLabel: {
    flexShrink: 0,
  },
  displayMenuCheck: {
    width: 14,
    alignItems: 'center',
  },
  displayNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 6,
  },
  displayNoteText: {
    flexShrink: 1,
    fontSize: 12,
    color: PV2.textSecondary,
  },
  displayNoteAction: {
    fontSize: 12,
    fontWeight: '700',
    color: PV2.actionPrimary,
  },
  // Takes the space between Back and the actions and centres the username
  // in it, so it never runs under either; a long username truncates.
  headerUserWrap: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 8,
  },
  headerUserPress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '100%',
    height: 32,
  },
  headerAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    overflow: 'hidden',
    backgroundColor: PV2.collectorPanelBg,
  },
  headerAvatarInitial: {
    fontSize: 12,
    fontWeight: '700',
    color: PV2.textPrimary,
  },
  headerUsername: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '700',
    color: PV2.textPrimary,
  },
  searchBar: {
    marginHorizontal: 12,
    marginBottom: 10,
  },
  // Default (non-card-mode) grid only — wraps compactUserRow/titleRow/
  // galleryActionsRow (rendered by renderFolderStickyBar) as ONE sticky
  // FlatList row. backgroundColor: PV2.bg matches styles.container's own
  // background exactly (this app's dark theme background IS the "black
  // panel" look — there's no separate/lighter panel color to preserve) —
  // needed explicitly here now, since once pinned this row visually floats
  // above grid rows scrolling underneath it and must stay opaque rather
  // than letting them show through. marginBottom: 10 replicates the exact
  // gap that used to come from gridContent's own paddingTop: 10, back when
  // this panel was a sibling before the FlatList and that padding applied
  // to the grid's first row instead — now that this panel is what directly
  // precedes that gap, the 10px moved here with it; gridContentSticky
  // itself carries no paddingTop for this same reason (see its own
  // comment).
  folderStickyBar: {
    marginBottom: 10,
  },
  // folderStickyBar's background (see its render site), reaching down over
  // the 10pt gap below it like the bar's own background used to.
  folderStickyBarBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: -10,
    backgroundColor: PV2.bg,
    borderTopLeftRadius: FILTER_PANEL_RADIUS,
    borderTopRightRadius: FILTER_PANEL_RADIUS,
  },
  // Behind the rounded background: only its corners show. The page colour
  // when there is no cover (the header's own background then).
  folderStickyBarCorners: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: FILTER_PANEL_RADIUS,
    overflow: 'hidden',
    backgroundColor: PV2.bg,
  },
  // The header's artwork band, lined up as if continuing below the header.
  folderStickyBarCornersBand: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  // The pinned row in the search-focused layout — opaque like
  // folderStickyBar, so results scroll beneath it, with the search bar's own
  // margins (styles.searchBar) giving the gap to the first result row.
  searchStickyBar: {
    backgroundColor: PV2.bg,
    paddingTop: 4,
  },
  // Same horizontal inset as titleRow/metaActionsRow, so the text lines up
  // under the title in the sticky panel above.
  folderAbout: {
    paddingHorizontal: 12,
    marginBottom: 14,
    gap: 6,
  },
  folderDescription: {
    fontSize: 14,
    lineHeight: 20,
    color: PV2.textPrimary,
  },
  folderDescriptionToggle: {
    fontSize: 13,
    fontWeight: '600',
    color: PV2.actionPrimary,
    marginTop: 2,
  },
  folderMetaLine: {
    fontSize: 13,
    fontWeight: '600',
    color: PV2.textSecondary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    gap: GRID_GAP,
  },
  gridContent: {
    gap: GRID_GAP,
    paddingHorizontal: GRID_PAGE_PADDING,
    paddingTop: 10,
    // paddingBottom intentionally omitted — always overridden at the
    // FlatList call site with TAB_BAR_HEIGHT + insets.bottom + 24 (this
    // app's standard floating-nav clearance, see every other tab/stack
    // screen's own contentContainerStyle for the same pattern), so a
    // static value here would just be dead/misleading.
    flexGrow: 1,
  },
  // Default (non-card-mode) grid's own contentContainerStyle — deliberately
  // NOT gridContent (that style's `gap` would insert GRID_GAP between
  // EVERY direct FlatList child, including between ListHeaderComponent and
  // the sticky bar, and between the sticky bar and the first grid row,
  // neither of which existed before this restructuring). Vertical spacing
  // here instead comes from each row's own margin — folderStickyBar's
  // marginBottom above (sticky bar → first row) and manualGridRowGap below
  // (row → row) — reproducing gridContent's old spacing exactly rather than
  // approximating it.
  gridContentSticky: {
    paddingHorizontal: GRID_PAGE_PADDING,
    // paddingBottom intentionally omitted — see gridContent's own comment;
    // overridden the same way at this FlatList's own call site.
    flexGrow: 1,
  },
  // Default (non-card-mode) grid only — the manually-chunked replacement
  // for FlatList's own numColumns+columnWrapperStyle row grouping (see
  // FolderGridRow's comment for why). Same gap value as styles.row's own
  // (GRID_GAP) for the horizontal gap between columns within a row;
  // flexDirection: 'row' is spelled out here because, unlike
  // columnWrapperStyle (where FlatList itself supplies flexDirection:
  // 'row' and columnWrapperStyle only adds to it), this row is a plain View
  // this screen builds and styles entirely itself.
  manualGridRow: {
    flexDirection: 'row',
    gap: GRID_GAP,
  },
  // Applied to every row except the last (see stickyRowsData's own isLast)
  // — reproduces gridContent's old inter-row `gap` exactly, without also
  // adding a trailing gap after the final row that plain `gap` never would
  // have.
  manualGridRowGap: {
    marginBottom: GRID_GAP,
  },
  // Card mode only — pulls the grid up closer to the hero header below it.
  cardGridContent: {
    paddingTop: 3,
  },
  // Square-cornered (GRID_CARD_RADIUS = 0), borderless tile — this grid
  // intentionally reads as a dense, edge-to-edge Instagram-style grid, not
  // the Collection page's own bordered preview-card look. No borderWidth:
  // the Image below only fills this tile's padding-box (inside any border),
  // so even a 1px border here would sit outside the photo and silently
  // double the real GRID_GAP as visible space between adjacent photos.
  // backgroundColor is the only remaining paint — just the fallback shown
  // behind a still-loading/missing image, not a spacing source.
  thumb: {
    borderRadius: GRID_CARD_RADIUS,
    overflow: 'hidden',
    backgroundColor: PV2.collectorPanelBg,
  },
  thumbPlaceholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: PV2.collectorPanelBg,
  },
  // Nested-collection badge — same rgba(0,0,0,~0.5) dark-scrim-circle
  // language as heroCounterBadge above, just small and corner-anchored
  // instead of centered/larger, so it reads as "this tile is a folder"
  // without competing with the cover photo underneath it.
  folderBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Phase 2 Select mode — applied on top of `thumb` (border layers inside
  // its own overflow:hidden clip, same as any other bordered tile in this
  // app) only for a selected item tile, never for an unselected one in
  // Select mode, so a selected tile is unambiguous: border AND checkmark
  // together, always both.
  thumbSelected: {
    borderWidth: 3,
    borderColor: PV2.actionPrimary,
  },
  selectionBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: PV2.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Reorder mode — the one-line instruction/status row above the drag grid,
  // and each grid cell's thumbnail (the cell itself is sized by the grid).
  reorderHint: {
    color: PV2.textTertiary,
    fontSize: 12,
    lineHeight: 16,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  reorderHintError: {
    color: PV2.accent,
  },
  reorderTile: {
    flex: 1,
    borderRadius: GRID_CARD_RADIUS,
    overflow: 'hidden',
    backgroundColor: PV2.collectorPanelBg,
  },
  // Compact item list (the Move list) — dark rows on the page background,
  // hairline separators, thumbnail left, check right.
  reorderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: REORDER_ROW_PADDING_V,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PV2.dividerColor,
    // Reserved transparent left edge so the ranked accent bar below never
    // shifts the row's content.
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
  },
  // Ranked = picked: a faint accent wash plus a thin accent bar on the left
  // edge, alongside the numbered badge on the right.
  reorderRowRanked: {
    backgroundColor: PV2.actionPrimarySoft,
    borderLeftColor: PV2.actionPrimary,
  },
  reorderRowPressed: {
    opacity: 0.7,
  },
  reorderThumb: {
    height: REORDER_THUMB_HEIGHT,
    aspectRatio: PREVIEW_CARD_ASPECT_RATIO,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: PV2.collectorPanelBg,
  },
  reorderRowText: {
    flex: 1,
    gap: 3,
  },
  reorderRowTitle: {
    color: PV2.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  reorderRowMeta: {
    color: PV2.textSecondary,
    fontSize: 12,
  },
  moveHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  moveHintText: {
    color: PV2.textTertiary,
    fontSize: 12,
  },
  moveSelectAllText: {
    color: PV2.actionPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  // Unselected check — an empty ring the size of the filled check icon.
  moveCheckEmpty: {
    width: 22,
    height: 22,
    marginHorizontal: 1,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: PV2.textTertiary,
  },
  moveHeaderBtnDisabled: {
    color: PV2.textTertiary,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingTop: 80,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: PV2.textPrimary,
  },
  emptyBody: {
    fontSize: 14,
    color: PV2.textSecondary,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: 14,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 22,
    backgroundColor: PV2.actionPrimarySoft,
    borderWidth: 1,
    borderColor: PV2.actionPrimary,
  },
  emptyButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: PV2.textPrimary,
  },
  // Inline banner for a failed item-list refresh when cards are already on
  // screen — same shape/tokens as the Collections tab's own refreshErrorRow
  // (app/(tabs)/collection.tsx), deliberately lightweight, no toast system.
  refreshErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 12,
    marginTop: 4,
    marginBottom: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: PV2.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(232,24,26,0.35)',
  },
  refreshErrorText: {
    flex: 1,
    fontSize: 13,
    color: PV2.textSecondary,
    marginRight: 12,
  },
  refreshErrorRetry: {
    fontSize: 13,
    fontWeight: '700',
    color: PV2.accent,
  },
});

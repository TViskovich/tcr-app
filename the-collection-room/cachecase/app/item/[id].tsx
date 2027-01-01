import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';

import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Animated, { useAnimatedScrollHandler, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PhotoAdjuster } from '@/components/collection/photo-adjuster';
import { CollapsibleSection } from '@/components/item-detail/collapsible-section';
import { GradedToggle, GradingCompanyField } from '@/components/item-detail/graded-toggle';
import { OptionWithOtherField } from '@/components/item-detail/option-with-other-field';
import { EngagementRail } from '@/components/engagement/engagement-rail';
import { ItemActionBar } from '@/components/item-detail/item-action-bar';
import { ItemArtworkHeaderReflection, ItemArtworkReflection } from '@/components/item-detail/item-artwork-reflection';
import { ItemDetailHeaderBackdrop } from '@/components/item-detail/item-detail-header-backdrop';
import { ItemPanelGlowBorder } from '@/components/item-detail/item-panel-glow-border';
import { useReportFlow } from '@/components/moderation/report-sheet';
import { ItemCommentsSheet } from '@/components/item-detail/item-comments-sheet';
import { CollectorTagSheet } from '@/components/tagging/collector-tag-sheet';
import { ItemDescription } from '@/components/item-detail/item-description';
import { ItemIdentity } from '@/components/item-detail/item-identity';
import { buildItemImageList, ItemImageCarousel, type CarouselImage } from '@/components/item-detail/item-image-carousel';
import { ItemImageGalleryManager } from '@/components/item-detail/item-image-gallery-manager';
import { infoCardStyles, ItemMetadataSection, type MetadataRow } from '@/components/item-detail/item-metadata-section';
import { ITEM_OWNER_ROW_HEIGHT, ItemOwnerRow } from '@/components/item-detail/item-owner-row';
import { AddToCollectionsModal } from '@/components/item-detail/add-to-collections-modal';
import { MoveItemModal } from '@/components/item-detail/move-item-modal';
import { ItemFeaturedIn } from '@/components/item-detail/item-featured-in';
import { RelatedItemsGrid } from '@/components/item-detail/related-items-grid';
import { ReplaceGrailSheet } from '@/components/item-detail/replace-grail-sheet';
import { OTHER_CATEGORY_ENTRIES } from '@/components/item-detail/other-category-forms';
import { MultiSelectField, SelectField } from '@/components/item-detail/select-field';
import { AnchoredMenuHost, AnchoredMenuLayer } from '@/components/profile-v2/profile-v2-anchored-menu';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { ShareSheet } from '@/components/share/share-sheet';
import { SendItemDmSheet } from '@/components/share/send-item-dm-sheet';
import { BackButton } from '@/components/ui/back-button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useItemGrailMembership } from '@/hooks/use-item-grail-membership';
import { useItemImages } from '@/hooks/use-item-images';
import { invalidateFolderCoversForItemChange } from '@/hooks/use-signed-folder-covers';
import { useCommentCount } from '@/hooks/use-comment-count';
import { useItemLikes } from '@/hooks/use-item-likes';
import { useSavedCard } from '@/hooks/use-saved';
import { fetchItemCollectionIds } from '@/lib/collection-memberships';
import {
  formatPlayerNumber,
  parsePlayerNumber,
  PLAYER_NUMBER_NONE,
  PLAYER_NUMBER_FIELD_WIDTH,
  PLAYER_NUMBER_MENU_HEIGHT,
  PLAYER_NUMBER_OPTIONS,
  playerNumberFromOption,
  playerNumberToForm,
} from '@/lib/player-number';
import { tagIconAction } from '@/lib/tag-icon-action';
import { useSignedItemImages } from '@/hooks/use-signed-item-images';
import { useRegisteredCardForItem } from '@/hooks/use-registered-card';
import { BETA_FEATURES } from '@/lib/beta-features';
import { useScrollResponsiveNavbar } from '@/hooks/use-scroll-responsive-navbar';
import { useTaggingAvailable } from '@/hooks/use-tagging-available';
import { useAuth } from '@/lib/auth';
import {
  POKEMON_GRADING_COMPANIES,
  SPORTS_CARD_GRADING_COMPANIES,
  TRADING_CARD_GRADING_COMPANIES,
} from '@/lib/card-grading-options';
import { POKEMON_EDITION_OPTIONS, POKEMON_LANGUAGE_OPTIONS, POKEMON_RARITY_OPTIONS } from '@/lib/pokemon-card-options';
import { updateComicBookItem } from '@/lib/comic-book-items';
import {
  COMIC_EDITION_OPTIONS,
  COMIC_GRADING_COMPANY_OPTIONS,
  COMIC_KEY_TYPE_OPTIONS,
  COMIC_PRINTING_OPTIONS,
  COMIC_RAW_CONDITION_OPTIONS,
  COMIC_SPECIAL_COVER_FINISH_OPTIONS,
} from '@/lib/comic-book-options';
import { cleanupOrphanedItemImages, materializeLegacyItemImage, MAX_ITEM_IMAGES } from '@/lib/item-images';
import { invalidateOwnProfileCache } from '@/lib/own-profile-cache';
import {
  fetchItemPrivateDetails,
  fetchOtherItemDetails,
  formatMoney,
  otherCategoryDisplayName,
  updateOtherItem,
} from '@/lib/other-items';
import { updatePokemonItem } from '@/lib/pokemon-items';
import { updateTradingCardItem } from '@/lib/trading-card-items';
import {
  isUnspecifiedFranchise,
  TRADING_CARD_FRANCHISE_OPTIONS,
  UNSPECIFIED_FRANCHISE_MESSAGE,
} from '@/lib/trading-card-options';
import { DETAIL_IMAGE_TIER } from '@/lib/image-tiers';
import { recordItemView } from '@/lib/item-views';
import { itemImageCacheKey } from '@/lib/private-image-cache-key';
import { navigateToProfile } from '@/lib/profile-navigation';
import { clearPreviousShareImages, prepareItemShareImage } from '@/lib/share/share-image';
import { shareElsewhere } from '@/lib/share/share-target';
import { supabase } from '@/lib/supabase';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';
import type {
  ComicBookDetails,
  ComicConditionType,
  CollectionItem,
  CollectionItemPrivateDetails,
  OtherItemDetails,
  PokemonCardDetails,
  TradingCardDetails,
} from '@/types';
import { shouldMaterializeLegacyImage } from '@/lib/legacy-item-image';

type EditForm = {
  title: string;
  player: string;
  // '' = not specified (lib/player-number.ts).
  playerNumber: string;
  team: string;
  year: string;
  brand: string;
  grade: string;
  gradingCompany: string;
  serialNumber: string;
  estimatedValue: string;
  description: string;
};

// Pokémon's own edit-form shape (Phase 2 — supabase/migrations/
// 20260917120000_create_pokemon_card_details.sql /
// 20260917120100_create_pokemon_item_rpcs.sql), mirroring app/item/new.tsx's
// PokemonFormState. No title field — collection_items.title is derived
// server-side from pokemonName by update_pokemon_item, same as at creation.
type PokemonEditForm = {
  pokemonName: string;
  setName: string;
  cardNumber: string;
  rarity: string;
  language: string;
  edition: string;
  holoType: string;
  gradingCompany: string;
  grade: string;
  estimatedValue: string;
  description: string;
};

// Trading Card (Other)'s edit-form shape (supabase/migrations/
// 20261017120000_add_trading_card_items.sql). No title field —
// collection_items.title is derived server-side from cardName by
// update_trading_card_item, same as at creation.
type TradingCardEditForm = {
  franchise: string;
  cardName: string;
  setName: string;
  cardNumber: string;
  rarity: string;
  language: string;
  edition: string;
  gradingCompany: string;
  grade: string;
  estimatedValue: string;
  description: string;
};

// Comic Book's own edit-form shape (Phase 3 — supabase/migrations/
// 20260917130000_create_comic_book_details.sql /
// 20260917130100_create_comic_book_item_rpcs.sql), mirroring
// app/item/new.tsx's ComicFormState. No title field — collection_items.title
// is derived server-side from seriesTitle (plus issueNumber) by
// update_comic_book_item, same as at creation.
type ComicEditForm = {
  seriesTitle: string;
  issueNumber: string;
  publisher: string;
  publicationYear: string;
  volume: string;
  coverVariant: string;
  printing: string;
  conditionType: ComicConditionType;
  condition: string;
  gradingCompany: string;
  grade: string;
  certificationNumber: string;
  labelType: string;
  pageQuality: string;
  isKeyIssue: boolean;
  keyTypes: string[];
  keyDescription: string;
  characters: string;
  storyArc: string;
  writer: string;
  interiorArtist: string;
  coverArtist: string;
  edition: string;
  variantName: string;
  variantArtist: string;
  incentiveRatio: string;
  retailerExclusive: string;
  specialCoverFinish: string;
  countryMarket: string;
  isSigned: boolean;
  signedBy: string;
  signatureAuthentication: string;
  isRestored: boolean;
  restorationNotes: string;
  estimatedValue: string;
  description: string;
};

type OwnerProfile = {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

// fetchItem's single joined request. collection_items.user_id references
// profiles directly; pokemon_card_details / comic_book_details are keyed by
// item_id (their primary key), so each embeds as one object or null.
const ITEM_DETAIL_SELECT =
  '*, owner:profiles!collection_items_user_id_fkey(username, display_name, avatar_url), ' +
  'pokemon_details:pokemon_card_details(*), comic_details:comic_book_details(*), ' +
  'trading_details:trading_card_details(*)';

type ItemDetailRow = CollectionItem & {
  owner: OwnerProfile | null;
  pokemon_details: PokemonCardDetails | null;
  comic_details: ComicBookDetails | null;
  trading_details: TradingCardDetails | null;
};

function itemToForm(item: CollectionItem): EditForm {
  return {
    title: item.title ?? '',
    player: item.player ?? '',
    playerNumber: playerNumberToForm(item.player_number),
    team: item.team ?? '',
    year: item.year?.toString() ?? '',
    brand: item.brand ?? '',
    grade: item.grade ?? '',
    gradingCompany: item.grading_company ?? '',
    serialNumber: item.serial_number ?? '',
    estimatedValue: item.estimated_value?.toString() ?? '',
    description: item.description ?? '',
  };
}

function pokemonItemToForm(item: CollectionItem, details: PokemonCardDetails | null): PokemonEditForm {
  return {
    pokemonName: details?.pokemon_name ?? '',
    setName: details?.set_name ?? '',
    cardNumber: details?.card_number ?? '',
    rarity: details?.rarity ?? '',
    language: details?.language ?? '',
    edition: details?.edition ?? '',
    holoType: details?.holo_type ?? '',
    gradingCompany: details?.grading_company ?? '',
    grade: details?.grade ?? '',
    estimatedValue: item.estimated_value?.toString() ?? '',
    description: item.description ?? '',
  };
}

function tradingCardItemToForm(item: CollectionItem, details: TradingCardDetails | null): TradingCardEditForm {
  return {
    franchise: details?.franchise ?? '',
    cardName: details?.card_name ?? '',
    setName: details?.set_name ?? '',
    cardNumber: details?.card_number ?? '',
    rarity: details?.rarity ?? '',
    language: details?.language ?? '',
    edition: details?.edition ?? '',
    gradingCompany: details?.grading_company ?? '',
    grade: details?.grade ?? '',
    estimatedValue: item.estimated_value?.toString() ?? '',
    description: item.description ?? '',
  };
}

function comicItemToForm(item: CollectionItem, details: ComicBookDetails | null): ComicEditForm {
  return {
    seriesTitle: details?.series_title ?? '',
    issueNumber: details?.issue_number ?? '',
    publisher: details?.publisher ?? '',
    publicationYear: details?.publication_year?.toString() ?? '',
    volume: details?.volume ?? '',
    coverVariant: details?.cover_variant ?? '',
    printing: details?.printing ?? '',
    conditionType: details?.condition_type ?? 'raw',
    condition: details?.condition ?? '',
    gradingCompany: details?.grading_company ?? '',
    grade: details?.grade ?? '',
    certificationNumber: details?.certification_number ?? '',
    labelType: details?.label_type ?? '',
    pageQuality: details?.page_quality ?? '',
    isKeyIssue: details?.is_key_issue ?? false,
    keyTypes: details?.key_types ?? [],
    keyDescription: details?.key_description ?? '',
    characters: details?.characters ?? '',
    storyArc: details?.story_arc ?? '',
    writer: details?.writer ?? '',
    interiorArtist: details?.interior_artist ?? '',
    coverArtist: details?.cover_artist ?? '',
    edition: details?.edition ?? '',
    variantName: details?.variant_name ?? '',
    variantArtist: details?.variant_artist ?? '',
    incentiveRatio: details?.incentive_ratio ?? '',
    retailerExclusive: details?.retailer_exclusive ?? '',
    specialCoverFinish: details?.special_cover_finish ?? '',
    countryMarket: details?.country_market ?? '',
    isSigned: details?.is_signed ?? false,
    signedBy: details?.signed_by ?? '',
    signatureAuthentication: details?.signature_authentication ?? '',
    isRestored: details?.is_restored ?? false,
    restorationNotes: details?.restoration_notes ?? '',
    estimatedValue: item.estimated_value?.toString() ?? '',
    description: item.description ?? '',
  };
}

// Player is the primary identity (matches how collectors actually refer to
// a card); the item's own title/brand/year become supporting detail lines
// instead. Falls back to the item's own title, then a generic label, if
// there's no player set.
// Same formatting convention already used for dates elsewhere in this
// registry-adjacent screen family (e.g. app/registry/[id].tsx's own
// formatDate) — not shared, since each is a small, standalone helper.
// Accepts a possibly-missing/malformed value and never returns a
// renderable "Invalid Date" string: null covers both "no timestamp" and
// "unparseable timestamp" identically, so the call site can gate on one
// simple truthiness check either way.
function formatTransferredOutDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function buildIdentity(item: CollectionItem): { title: string; subtitleLines: (string | null)[] } {
  const title = item.player?.trim() || item.title?.trim() || 'Untitled Item';
  const yearAndSet = [item.year != null ? String(item.year) : null, item.brand]
    .filter(Boolean)
    .join(' ') || null;
  const cardTitle = item.title && item.title.trim() !== title ? item.title : null;
  return { title, subtitleLines: [yearAndSet, cardTitle] };
}

function buildMetadataRows(item: CollectionItem): MetadataRow[] {
  return [
    { label: 'Player', value: item.player, badge: formatPlayerNumber(item.player_number) },
    { label: 'Team', value: item.team },
    { label: 'Year', value: item.year != null ? String(item.year) : null },
    { label: 'Set', value: item.brand },
    { label: 'Grade', value: item.grade },
    { label: 'Grading Company', value: item.grading_company },
    { label: 'Serial Number', value: item.serial_number },
    { label: 'Estimated Value', value: item.estimated_value != null ? `$${item.estimated_value.toFixed(2)}` : null },
  ];
}

// Pokémon's own identity/metadata builders — item.title IS the Pokémon name
// (derived server-side, see pokemonItemToForm's own comment above), so no
// "player vs title" fallback logic is needed here the way buildIdentity
// above has for sports cards; the set/card-number line is this type's
// closest equivalent to buildIdentity's yearAndSet line.
function buildPokemonIdentity(
  item: CollectionItem,
  details: PokemonCardDetails | null,
): { title: string; subtitleLines: (string | null)[] } {
  const title = item.title?.trim() || 'Untitled Item';
  const setLine = [details?.set_name, details?.card_number ? `#${details.card_number}` : null]
    .filter(Boolean)
    .join(' ') || null;
  return { title, subtitleLines: [setLine, details?.rarity ?? null] };
}

// Trading Card (Other): title is the card name; the subtitle leads with the
// franchise, then the set/number line, then rarity.
function buildTradingCardIdentity(
  item: CollectionItem,
  details: TradingCardDetails | null,
): { title: string; subtitleLines: (string | null)[] } {
  const title = item.title?.trim() || 'Untitled Item';
  const setLine = [details?.set_name, details?.card_number ? `#${details.card_number}` : null]
    .filter(Boolean)
    .join(' ') || null;
  return { title, subtitleLines: [details?.franchise ?? null, setLine, details?.rarity ?? null] };
}

function buildTradingCardMetadataRows(item: CollectionItem, details: TradingCardDetails | null): MetadataRow[] {
  return [
    { label: 'Franchise', value: details?.franchise ?? null },
    { label: 'Card Name', value: details?.card_name ?? null },
    { label: 'Set', value: details?.set_name ?? null },
    { label: 'Card #', value: details?.card_number ?? null },
    { label: 'Rarity', value: details?.rarity ?? null },
    { label: 'Language', value: details?.language ?? null },
    { label: 'Edition / Variation', value: details?.edition ?? null },
    { label: 'Grading Company', value: details?.grading_company ?? null },
    { label: 'Grade', value: details?.grade ?? null },
    { label: 'Estimated Value', value: item.estimated_value != null ? `${item.estimated_value.toFixed(2)}` : null },
  ];
}

// Other items whose category has no adapter here yet (or whose details row
// couldn't be loaded): the shared collection_items fields only.
function buildOtherIdentity(
  item: CollectionItem,
  details: OtherItemDetails | null,
): { title: string; subtitleLines: (string | null)[] } {
  const brandYear = [item.brand, item.year != null ? String(item.year) : null].filter(Boolean).join(' · ') || null;
  return {
    title: item.title?.trim() || 'Untitled Item',
    subtitleLines: [details ? otherCategoryDisplayName(details) : null, brandYear],
  };
}

function buildOtherMetadataRows(item: CollectionItem, details: OtherItemDetails | null): MetadataRow[] {
  return [
    { label: 'Category', value: details ? otherCategoryDisplayName(details) : null },
    { label: 'Brand', value: item.brand },
    { label: 'Year', value: item.year != null ? String(item.year) : null },
    { label: 'Identifier', value: details?.search_identifier ?? null },
    { label: 'Estimated Value', value: formatMoney(item.estimated_value) },
  ];
}

function buildPokemonMetadataRows(item: CollectionItem, details: PokemonCardDetails | null): MetadataRow[] {
  return [
    { label: 'Pokémon', value: details?.pokemon_name ?? null },
    { label: 'Set', value: details?.set_name ?? null },
    { label: 'Card #', value: details?.card_number ?? null },
    { label: 'Rarity', value: details?.rarity ?? null },
    { label: 'Language', value: details?.language ?? null },
    { label: 'Edition', value: details?.edition ?? null },
    { label: 'Holo Type', value: details?.holo_type ?? null },
    { label: 'Grading Company', value: details?.grading_company ?? null },
    { label: 'Grade', value: details?.grade ?? null },
    { label: 'Estimated Value', value: item.estimated_value != null ? `$${item.estimated_value.toFixed(2)}` : null },
  ];
}

// Comics' own identity/metadata builders — item.title IS "Series #Issue"
// (derived server-side, see comicItemToForm's own comment above). Only the
// active Raw-or-Graded condition group is ever surfaced here, matching the
// form's own conditional rendering; Key Issue/Signed/Restored's conditional
// fields are likewise only included when their own toggle is on.
function buildComicIdentity(
  item: CollectionItem,
  details: ComicBookDetails | null,
): { title: string; subtitleLines: (string | null)[] } {
  const title = item.title?.trim() || 'Untitled Item';
  const publisherLine = [details?.publisher, details?.publication_year ? String(details.publication_year) : null]
    .filter(Boolean)
    .join(' · ') || null;
  return { title, subtitleLines: [publisherLine, details?.is_key_issue ? 'Key Issue' : null] };
}

function buildComicMetadataRows(item: CollectionItem, details: ComicBookDetails | null): MetadataRow[] {
  const isGraded = details?.condition_type === 'graded';
  return [
    { label: 'Series / Title', value: details?.series_title ?? null },
    { label: 'Issue Number', value: details?.issue_number ?? null },
    { label: 'Publisher', value: details?.publisher ?? null },
    { label: 'Publication Year', value: details?.publication_year != null ? String(details.publication_year) : null },
    { label: 'Volume', value: details?.volume ?? null },
    { label: 'Cover / Variant', value: details?.cover_variant ?? null },
    { label: 'Printing', value: details?.printing ?? null },
    { label: 'Condition Type', value: isGraded ? 'Graded' : 'Raw' },
    { label: 'Condition', value: !isGraded ? details?.condition ?? null : null },
    { label: 'Grading Company', value: isGraded ? details?.grading_company ?? null : null },
    { label: 'Grade', value: isGraded ? details?.grade ?? null : null },
    { label: 'Certification Number', value: isGraded ? details?.certification_number ?? null : null },
    { label: 'Label Type', value: isGraded ? details?.label_type ?? null : null },
    { label: 'Page Quality', value: isGraded ? details?.page_quality ?? null : null },
    { label: 'Key Type', value: details?.is_key_issue && details.key_types.length > 0 ? details.key_types.join(', ') : null },
    { label: 'Key Description', value: details?.is_key_issue ? details?.key_description ?? null : null },
    { label: 'Characters', value: details?.characters ?? null },
    { label: 'Story Arc / Event', value: details?.story_arc ?? null },
    { label: 'Writer', value: details?.writer ?? null },
    { label: 'Interior Artist', value: details?.interior_artist ?? null },
    { label: 'Cover Artist', value: details?.cover_artist ?? null },
    { label: 'Edition', value: details?.edition ?? null },
    { label: 'Variant Name', value: details?.variant_name ?? null },
    { label: 'Variant Artist', value: details?.variant_artist ?? null },
    { label: 'Incentive Ratio', value: details?.incentive_ratio ?? null },
    { label: 'Retailer Exclusive', value: details?.retailer_exclusive ?? null },
    { label: 'Special Cover / Finish', value: details?.special_cover_finish ?? null },
    { label: 'Country / Market', value: details?.country_market ?? null },
    { label: 'Signed By', value: details?.is_signed ? details?.signed_by ?? null : null },
    { label: 'Signature Authentication', value: details?.is_signed ? details?.signature_authentication ?? null : null },
    { label: 'Restoration Notes', value: details?.is_restored ? details?.restoration_notes ?? null : null },
    { label: 'Estimated Value', value: item.estimated_value != null ? `$${item.estimated_value.toFixed(2)}` : null },
  ];
}

function EditField({
  label,
  value,
  onChange,
  extra,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  extra?: object;
}) {
  return (
    <View style={editStyles.wrap}>
      <Text style={editStyles.label}>{label}</Text>
      <TextInput
        style={editStyles.input}
        value={value}
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor="#999"
        {...extra}
      />
    </View>
  );
}

// A labeled Switch row for one of Comics' three boolean toggles in Edit mode
// (Key Issue, Signed, Restored) — same visual language as this screen's own
// Private Item toggle further down (editStyles.toggleRow/toggleTextArea/
// toggleTitle/toggleHint), reused across the three since Comics needs it
// more than once here.
function EditToggleRow({
  label,
  sublabel,
  value,
  onValueChange,
}: {
  label: string;
  sublabel: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  return (
    <View style={editStyles.toggleRow}>
      <View style={editStyles.toggleTextArea}>
        <Text style={editStyles.toggleTitle}>{label}</Text>
        <Text style={editStyles.toggleHint}>{sublabel}</Text>
      </View>
      <Switch value={value} onValueChange={onValueChange} trackColor={{ true: '#0a7ea4' }} />
    </View>
  );
}

// Custom header bar — replaces the native Stack header entirely for this
// screen (every Stack.Screen below sets headerShown: false). react-navigation's
// native header picks up the OS's own rounded/"Liquid Glass" pill chrome
// around header bar items on iOS 18+ — confirmed on-device, and not
// something any headerLeft/headerRight style prop can suppress, since it's
// applied by the native header itself rather than by anything this app
// controls (see components/ui/back-button.tsx's own doc comment on the same
// finding). Rendering the header row as plain in-screen content is the only
// way to guarantee a bare chevron here. leftSlot/rightSlot are both
// HEADER_SIDE_WIDTH wide regardless of their actual content (a 44px
// BackButton vs. "Cancel"/"Edit"/"Save" text) so the title in between is
// truly centered on the row, not just centered between two unequal-width
// controls.
const HEADER_SIDE_WIDTH = 70;
const HEADER_ROW_HEIGHT = 44;

function ItemDetailHeaderBar({
  insetsTop,
  title,
  left,
  right,
  scrollY,
  transparentAtRest,
}: {
  insetsTop: number;
  title: string;
  left: ReactNode;
  right?: ReactNode;
  // Given: the bar floats over the page (which must pad its top by
  // insetsTop + HEADER_ROW_HEIGHT) and blurs what scrolls under it.
  scrollY?: SharedValue<number>;
  // Clear at rest, over the page's artwork reflection band.
  transparentAtRest?: boolean;
}) {
  if (scrollY) {
    return (
      <View style={[headerBarStyles.floating, { paddingTop: insetsTop }]}>
        <ItemDetailHeaderBackdrop scrollY={scrollY} transparentAtRest={transparentAtRest} />
        <View style={headerBarStyles.row}>
          <View style={headerBarStyles.slotLeft}>{left}</View>
          <Text style={headerBarStyles.title} numberOfLines={1}>
            {title}
          </Text>
          <View style={headerBarStyles.slotRight}>{right}</View>
        </View>
      </View>
    );
  }
  return (
    <View style={[headerBarStyles.bar, { paddingTop: insetsTop }]}>
      <View style={headerBarStyles.row}>
        <View style={headerBarStyles.slotLeft}>{left}</View>
        <Text style={headerBarStyles.title} numberOfLines={1}>
          {title}
        </Text>
        <View style={headerBarStyles.slotRight}>{right}</View>
      </View>
    </View>
  );
}

const headerBarStyles = StyleSheet.create({
  bar: {
    backgroundColor: PV2.bg,
  },
  floating: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: HEADER_ROW_HEIGHT,
  },
  slotLeft: {
    width: HEADER_SIDE_WIDTH,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  slotRight: {
    width: HEADER_SIDE_WIDTH,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 12,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    color: PV2.textPrimary,
    fontSize: 17,
    fontWeight: '600',
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// Permanent layout/component architecture for the item detail screen — see
// components/item-detail/*. Order: hero image → action bar (placeholder,
// unwired) → identity → owner card (non-owners only) → description →
// metadata → related items grid → owner-only management actions. Edit mode
// keeps its existing metadata form UI; the hero area swaps to
// ItemImageGalleryManager (add/remove/reorder/set cover) instead.
export default function ItemDetailScreen() {
  // fromCollection: the collection this item was opened from (its grid),
  // so Move takes it out of THAT collection rather than its home.
  const { id, fromCollection } = useLocalSearchParams<{ id: string; fromGrails?: string; fromCollection?: string }>();
  const { session } = useAuth();
  const router = useRouter();
  const currentUserId = session?.user?.id;
  // Content reporting (lib/content-reports.ts): someone else's item.
  const report = useReportFlow(currentUserId);
  // Same identity useSignedItemImages itself keys its cache by
  // (hooks/use-signed-item-images.ts's own `session?.user?.id ?? 'anon'`)
  // — reused here only to build the carousel's stable expo-image cacheKeys
  // (Phase 2 of the private-image caching upgrade — see
  // lib/private-image-cache-key.ts). Never a second identity concept. Named
  // `cacheIdentity` (not `identity`) — this file already has an unrelated
  // local `identity` further down (buildIdentity(item)'s own title/
  // subtitle display data).
  const cacheIdentity = currentUserId ?? 'anon';
  const insets = useSafeAreaInsets();
  const { scrollEventThrottle: navbarScrollEventThrottle } = useScrollResponsiveNavbar();
  // Page scroll offset, on the UI thread: drives the header blur fade.
  // (The navbar hook's onScroll is a no-op, so this handler replaces it.)
  const scrollY = useSharedValue(0);
  const onPageScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });

  const [item, setItem] = useState<CollectionItem | null>(null);
  const [ownerProfile, setOwnerProfile] = useState<OwnerProfile | null>(null);
  const [fetching, setFetching] = useState(true);
  const [editMode, setEditMode] = useState(false);
  // The hero page showing (reported by ItemImageCarousel after a swipe);
  // the information panel's artwork reflection follows it. The carousel
  // remounts at its first page whenever edit mode toggles, so this resets
  // with it.
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroIndexEditMode, setHeroIndexEditMode] = useState(editMode);
  if (heroIndexEditMode !== editMode) {
    setHeroIndexEditMode(editMode);
    setHeroIndex(0);
  }
  const [form, setForm] = useState<EditForm | null>(null);
  // Pokémon-specific metadata (Phase 2) — fetched alongside the base item
  // only when item.item_type === 'pokemon' (see fetchItem below), never for
  // any other type and never for list/preview surfaces elsewhere in the
  // app, so this stays a single extra query scoped to item detail/edit only.
  // pokemonForm mirrors form/EditForm's own separate-state pattern.
  const [pokemonDetails, setPokemonDetails] = useState<PokemonCardDetails | null>(null);
  const [pokemonForm, setPokemonForm] = useState<PokemonEditForm | null>(null);
  const isPokemonItem = item?.item_type === 'pokemon';
  // Comic Book-specific metadata (Phase 3) — same fetched-alongside-the-base-
  // item, only-when-needed pattern as pokemonDetails/pokemonForm above.
  const [comicDetails, setComicDetails] = useState<ComicBookDetails | null>(null);
  const [comicForm, setComicForm] = useState<ComicEditForm | null>(null);
  // Graded for Sports Card / Pokémon edit forms. No stored flag: derived on
  // entering edit mode from whether a grade or grading company exists, and
  // setting it back to "-" clears both so the save removes them.
  const [sportsGraded, setSportsGraded] = useState(false);
  const [pokemonGraded, setPokemonGraded] = useState(false);
  const isComicBookItem = item?.item_type === 'comic_book';
  // Trading Card (Other) — same fetched-alongside-the-item pattern.
  const [tradingDetails, setTradingDetails] = useState<TradingCardDetails | null>(null);
  const [tradingForm, setTradingForm] = useState<TradingCardEditForm | null>(null);
  const [tradingGraded, setTradingGraded] = useState(false);
  const isTradingCardItem = item?.item_type === 'trading_card';
  // Other (supabase/migrations/20261024120000_add_other_item_details.sql) —
  // its details row is fetched separately, only for 'other' items (see
  // fetchItem), with the owner's private row (purchase price) for the owner
  // only. otherDetailsFailed blocks editing when either couldn't be loaded,
  // so a save can never overwrite data it never saw. otherForm holds the
  // category's own form state (components/item-detail/other-category-forms.ts
  // pairs it with the right form and adapter).
  const [otherDetails, setOtherDetails] = useState<OtherItemDetails | null>(null);
  const [otherPrivate, setOtherPrivate] = useState<CollectionItemPrivateDetails | null>(null);
  const [otherDetailsFailed, setOtherDetailsFailed] = useState(false);
  const [otherForm, setOtherForm] = useState<unknown>(null);
  const isOtherItem = item?.item_type === 'other';
  const otherEntry = isOtherItem && otherDetails ? (OTHER_CATEGORY_ENTRIES[otherDetails.category] ?? null) : null;
  // Item-level privacy (Model A, most-restrictive-wins — see
  // supabase/migrations/20260825120000_add_collection_item_privacy.sql).
  // Kept separate from `form`/EditForm (same convention as
  // folder-edit-modal.tsx's editIsPublic vs. its rename field) since it's a
  // boolean switch, not a text field. Seeded from the item's own current
  // value in enterEdit()/cancelEdit() below — this is an existing item
  // being edited, so it starts from what it already is, not from the
  // parent folder (that seeding only applies to a brand-new item, in
  // app/item/new.tsx).
  const [editItemIsPublic, setEditItemIsPublic] = useState(true);
  const editItemIsPrivate = !editItemIsPublic;
  const [saving, setSaving] = useState(false);
  const [grailsLoading, setGrailsLoading] = useState(false);
  const [favoriteSaving, setFavoriteSaving] = useState(false);
  const [grailsRemoving, setGrailsRemoving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  // Phase 1 item move — single-item only (see components/item-detail/
  // move-item-modal.tsx). Kept as a top-level bool here, not folded into
  // editMode: Move is reachable from the edit form but is its own
  // independent action/modal, not a form field.
  const [showMoveModal, setShowMoveModal] = useState(false);
  // Multi-photo "Add Photos" queue — handleAddPhotos below seeds this from
  // however many library assets the user multi-selected in one pass, then
  // PhotoAdjuster is shown once per entry (see the render below) so every
  // photo gets the same crop/adjust step a single photo already got,
  // rather than uploading the raw, unedited picker output. photoQueue is
  // cleared (empty array) whenever there's nothing pending; queueIndex is
  // only meaningful while it isn't.
  const [photoQueue, setPhotoQueue] = useState<{ uri: string; width: number; height: number }[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [queueAdjustedUris, setQueueAdjustedUris] = useState<string[]>([]);

  const isOwner = !!currentUserId && item?.user_id === currentUserId;
  function openItemReport() {
    if (!item) return;
    report.open({
      type: 'collection_item',
      id: item.id,
      label: ownerProfile ? `“${item.title ?? 'Item'}” by @${ownerProfile.username}` : `“${item.title ?? 'Item'}”`,
      ownerId: item.user_id,
      ownerUsername: ownerProfile?.username ?? null,
    });
  }
  // Collector tagging (the Tag sheet) — only while the feature is switched
  // on (lib/beta-features.ts collectorTagging) and the database has it.
  const taggingAvailable = useTaggingAvailable();
  const [tagSheetVisible, setTagSheetVisible] = useState(false);
  // The Tag icon (lib/tag-icon-action.ts): for a signed-in non-owner it
  // always saves the item (saved_cards) to their Profile → Tagged; for the
  // owner it opens the collector Tag sheet only while that feature is on.
  // null keeps the save hook idle (no query) whenever it isn't 'save'.
  const tagAction = tagIconAction({
    signedIn: !!currentUserId,
    isOwner,
    saveable: !!item,
    collectorTaggingAvailable: taggingAvailable,
  });
  const canSave = tagAction === 'save';
  const {
    isSaved: itemSaved,
    saving: savingItemSave,
    toggle: toggleItemSave,
  } = useSavedCard(canSave && item ? item.id : null, currentUserId);
  // Sender Transferred-Out Item Lifecycle — a top-level derived flag, not
  // a separate query: collection_status already comes back on the same
  // row this screen fetches by id. Used both to gate the header Edit
  // button below and to swap the entire view-mode action area for the
  // historical state (see the single top-level conditional further down,
  // rather than hiding many individual buttons).
  const isTransferredOut = item?.collection_status === 'transferred_out';

  // Item-level social row (Comment/Like/Share) — Like is the optimistic
  // item_likes toggle, same shape as hooks/use-folder-likes.ts's own
  // toggle(). Comment (below) opens ItemCommentsSheet, which owns its own
  // useItemComments call internally (mounted-gated, same convention as
  // FolderCommentsSheet/GalleryCommentsSheet) — this screen only tracks
  // whether that sheet is open. Not owner-gated — everyone (including the
  // owner) can comment/like/share, matching the collection detail screen.
  const { likeCount: itemLikeCount, liked: itemLiked, inFlight: itemLikeInFlight, toggle: toggleItemLike } =
    useItemLikes(id, currentUserId);
  const [itemCommentsVisible, setItemCommentsVisible] = useState(false);
  // The engagement rail's comment count: the same rows ItemCommentsSheet
  // lists, re-counted when it closes.
  const { count: itemCommentCount, refresh: refreshItemCommentCount } = useCommentCount(
    'item_comments',
    id ? { item_id: id } : null,
  );
  // CacheCase-owned Share Item sheet (replaces jumping straight to the
  // native share sheet) — see components/share/share-sheet.tsx.
  // shareNavigatingRef is a synchronous re-entry guard for its "Post to
  // Feed" row: the sheet's own onClose->onPostToFeed sequence still leaves
  // a brief window (Modal close animation + router.push) where a second
  // rapid tap could fire router.push twice before React re-renders
  // anything that would otherwise block it, same reasoning as
  // handleDelete's deletingRef above.
  const [shareSheetVisible, setShareSheetVisible] = useState(false);
  const shareNavigatingRef = useRef(false);
  // Send in DM recipient sheet (components/share/send-item-dm-sheet.tsx).
  const [sendDmVisible, setSendDmVisible] = useState(false);

  // Lightweight membership view (just the viewer's slot rows), not the full
  // Grails payload — see hooks/use-item-grail-membership.ts.
  const {
    loading: grailSlotsLoading,
    isFull,
    isInGrails,
    addToGrails,
    removeFromGrails,
    replaceGrail,
    refresh: refreshGrailMembership,
  } = useItemGrailMembership(currentUserId);
  // "Replace a Grail" picker (all 9 slots full) — see ReplaceGrailSheet.
  const [replaceGrailOpen, setReplaceGrailOpen] = useState(false);
  // Re-check on returning to this screen (e.g. the item was added to or
  // removed from Grails elsewhere while this screen was underneath). The
  // first focus is skipped — the hook already loads on mount. Removals made
  // anywhere also arrive instantly via the shared Grails event stream.
  // Another collector viewing this item: the owner's slot rows (read-only;
  // profile_grail_slots is publicly readable under the usual block /
  // moderation / hidden-account guards) — only for the Grails badge.
  const { isInGrails: isInOwnerGrails, refresh: refreshOwnerGrailMembership } = useItemGrailMembership(
    item && !isOwner ? item.user_id : undefined,
  );
  // Grails badge: 64pt box (the star fills ~82% of it), a little smaller
  // on narrow screens.
  const { width: windowWidth } = useWindowDimensions();
  const grailBadgeSize = Math.round(Math.min(64, windowWidth * 0.16));
  const grailFocusCountRef = useRef(0);
  useFocusEffect(
    useCallback(() => {
      if (grailFocusCountRef.current++ > 0) {
        refreshGrailMembership();
        refreshOwnerGrailMembership();
      }
    }, [refreshGrailMembership, refreshOwnerGrailMembership]),
  );
  // Not gated on isOwner — RLS (registered_cards_select_visible) already
  // restricts what a non-owner can read (public rows, or their own), so
  // this only lets an already-permitted read happen. It has to run for
  // every viewer because the CacheCase ID button in ItemActionBar (below)
  // is visible to everyone, not just the owner; the owner-only register/
  // edit UI stays gated separately, at the JSX level (see isOwner &&
  // below), unaffected by this. The hook's own automatic effect only ever
  // performs a SELECT (see hooks/use-registered-card.ts) — registerItem()
  // is a separate function, never auto-invoked.
  //
  // Keyed on the route id (not item?.id) so this SELECT starts at mount, in
  // parallel with fetchItem, instead of waiting for it — same id, same
  // RLS-filtered read; an item the viewer can't see simply has no row.
  const {
    registeredCard,
    loading: registryLoading,
    registering,
    registerItem,
    retrySnapshotImage,
  } = useRegisteredCardForItem(id);
  // P2.3 Issue 4: a photo change can change which image this item's folder
  // cover resolves to ('first_card' / 'item' covers) — re-sign it now.
  const itemFolderId = item?.folder_id ?? null;
  const onGalleryChanged = useCallback(() => {
    invalidateFolderCoversForItemChange([itemFolderId], currentUserId);
    // P2.3 (review F2): the server re-derives collection_items.image_url on
    // every photo change (cleared when the last photo is removed) — keep the
    // screen's copy authoritative instead of stale.
    void supabase
      .from('collection_items')
      .select('image_url')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) return;
        setItem((prev) => (prev && prev.id === id ? { ...prev, image_url: data.image_url as string | null } : prev));
      });
  }, [itemFolderId, currentUserId, id]);

  const {
    images: galleryImages,
    loading: galleryLoading,
    mutating: galleryMutating,
    refresh: refreshGalleryImages,
    addImages: addGalleryImages,
    removeImage: removeGalleryImage,
    setPrimary: setPrimaryGalleryImage,
    reorder: reorderGalleryImages,
    // Route id, not item?.id: the gallery rows (and so the detail-tier
    // signing that follows them) load in parallel with fetchItem rather than
    // after it. RLS filters collection_item_images exactly as before.
  } = useItemImages(id, onGalleryChanged);

  // The item this screen visit already reported a view for (see fetchItem)
  // — so a re-run of the load effect (e.g. the session resolving after the
  // first load) never sends a second request for the same visit.
  const viewRecordedForRef = useRef<string | null>(null);

  // Every collection this item is in (multiple collections per item), as
  // this viewer can see them. Loaded beside the item and re-read on focus
  // and after Add/Move, so Featured In, the pickers and the delete
  // confirmation stay current. null until the first load.
  const [collectionIds, setCollectionIds] = useState<string[] | null>(null);
  const refreshCollectionIds = useCallback(() => {
    if (!id) return;
    fetchItemCollectionIds(id)
      .then(setCollectionIds)
      .catch((e) => console.warn('[ItemDetail] collection list failed:', e instanceof Error ? e.message : e));
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      refreshCollectionIds();
    }, [refreshCollectionIds]),
  );
  const [showAddToCollections, setShowAddToCollections] = useState(false);
  // Move's source: the collection the item was opened from, if it is still
  // in it; otherwise its home (the original behavior).
  const moveSourceFolderId =
    fromCollection && collectionIds?.includes(fromCollection) ? fromCollection : (item?.folder_id ?? undefined);

  function handleAddedToCollections(added: number, folderNames: string[], folderIds: string[]) {
    setShowAddToCollections(false);
    refreshCollectionIds();
    invalidateFolderCoversForItemChange(folderIds, currentUserId);
    if (currentUserId) invalidateOwnProfileCache(currentUserId);
    const where = folderNames.length === 1 ? folderNames[0] : `${folderNames.length} collections`;
    Alert.alert(added ? 'Added' : 'Already there', added ? `Added to ${where}` : `This item is already in ${where}.`);
  }

  useEffect(() => {
    async function fetchItem() {
      // One request: the item plus everything the first render needs — the
      // owner's identity (ItemOwnerRow shows it to every viewer) and, for
      // Pokémon / comic book items, their one-to-one detail row. These used
      // to be three sequential round trips (item -> owner -> details).
      // Embedded rows go through the same RLS as the old separate queries;
      // a details row the viewer can't see, or that doesn't exist, comes
      // back null exactly like the old maybeSingle().
      const { data: row } = await supabase
        .from('collection_items')
        .select(ITEM_DETAIL_SELECT)
        .eq('id', id)
        .single();

      if (row) {
        const { owner, pokemon_details, comic_details, trading_details, ...itemRow } = row as unknown as ItemDetailRow;
        const data = itemRow as CollectionItem;
        setItem(data);
        setForm(itemToForm(data));
        if (owner) setOwnerProfile(owner);

        // Counts toward Most Viewed: a signed-in viewer who isn't the owner
        // opened this item and it loaded. Once per visit, fire-and-forget
        // (lib/item-views.ts); the database dedupes repeats within 30
        // minutes and ignores the owner and items the viewer can't see.
        // This effect only runs on open (not on refocus or image swipes).
        if (currentUserId && data.user_id !== currentUserId && viewRecordedForRef.current !== data.id) {
          viewRecordedForRef.current = data.id;
          recordItemView(data.id);
        }

        // Only populated for the matching item_type, same as before.
        if (data.item_type === 'pokemon') {
          const details = pokemon_details ?? null;
          setPokemonDetails(details);
          setPokemonForm(pokemonItemToForm(data, details));
        }
        if (data.item_type === 'comic_book') {
          const details = comic_details ?? null;
          setComicDetails(details);
          setComicForm(comicItemToForm(data, details));
        }
        if (data.item_type === 'trading_card') {
          const details = trading_details ?? null;
          setTradingDetails(details);
          setTradingForm(tradingCardItemToForm(data, details));
        }
        if (data.item_type === 'other') {
          try {
            // The private row is owner-only (RLS) — only the owner asks.
            const [details, privateDetails] = await Promise.all([
              fetchOtherItemDetails(data.id),
              data.user_id === currentUserId ? fetchItemPrivateDetails(data.id) : Promise.resolve(null),
            ]);
            const entry = details ? (OTHER_CATEGORY_ENTRIES[details.category] ?? null) : null;
            setOtherDetails(details);
            setOtherPrivate(privateDetails);
            setOtherDetailsFailed(false);
            setOtherForm(entry ? entry.adapter.fromItem(data, details, privateDetails) : null);
          } catch {
            setOtherDetails(null);
            setOtherPrivate(null);
            setOtherDetailsFailed(true);
          }
        }
      }
      setFetching(false);
    }
    fetchItem();
  }, [id, currentUserId]);

  // Legacy items (and, defensively, any item whose creation-time gallery
  // row is somehow missing) predate this feature and only have
  // collection_items.image_url — self-heal into a real gallery row on
  // entering edit mode so the gallery manager always operates on real rows
  // (the migration's backfill already does this in bulk for every item
  // that existed at deploy time; this covers the rare gap).
  async function enterEdit() {
    if (!isOwner) return;
    if (item) {
      setForm(itemToForm(item));
      setSportsGraded(!!(item.grade || item.grading_company));
      setPokemonGraded(!!(pokemonDetails?.grade || pokemonDetails?.grading_company));
      setTradingGraded(!!(tradingDetails?.grade || tradingDetails?.grading_company));
      setEditItemIsPublic(item.is_public);
      if (item.item_type === 'pokemon') {
        setPokemonForm(pokemonItemToForm(item, pokemonDetails));
      }
      if (item.item_type === 'comic_book') {
        setComicForm(comicItemToForm(item, comicDetails));
      }
      if (item.item_type === 'trading_card') {
        setTradingForm(tradingCardItemToForm(item, tradingDetails));
      }
      if (item.item_type === 'other' && otherEntry) {
        setOtherForm(otherEntry.adapter.fromItem(item, otherDetails, otherPrivate));
      }
    }
    if (!galleryLoading && galleryImages.length === 0 && item && currentUserId) {
      // P2.3 (review F2): decided from AUTHORITATIVE server state only — the
      // screen's `item.image_url` can still name a photo the owner just
      // removed (the server cleared it), and re-creating a row from it would
      // cancel that photo's deletion or point at a deleted file. A failed
      // read re-creates nothing.
      try {
        const [itemRes, galleryRes] = await Promise.all([
          supabase.from('collection_items').select('image_url').eq('id', item.id).maybeSingle(),
          supabase.from('collection_item_images').select('id', { count: 'exact', head: true }).eq('item_id', item.id),
        ]);
        const serverImageUrl = itemRes.error ? undefined : ((itemRes.data?.image_url as string | null | undefined) ?? null);
        if (serverImageUrl !== undefined && serverImageUrl !== item.image_url) {
          setItem((prev) => (prev && prev.id === item.id ? { ...prev, image_url: serverImageUrl } : prev));
        }
        if (shouldMaterializeLegacyImage({ serverGalleryCount: galleryRes.error ? null : galleryRes.count, serverImageUrl })) {
          await materializeLegacyItemImage(item.id, currentUserId, serverImageUrl as string);
          await refreshGalleryImages();
        }
      } catch {
        // Best-effort — edit mode still opens; the gallery manager simply
        // starts empty and the next successful add becomes primary. (The
        // database also refuses a photo whose deletion has started.)
      }
    }
    setEditMode(true);
  }

  function cancelEdit() {
    if (item) {
      setForm(itemToForm(item));
      setEditItemIsPublic(item.is_public);
      if (item.item_type === 'pokemon') {
        setPokemonForm(pokemonItemToForm(item, pokemonDetails));
      }
      if (item.item_type === 'comic_book') {
        setComicForm(comicItemToForm(item, comicDetails));
      }
      if (item.item_type === 'trading_card') {
        setTradingForm(tradingCardItemToForm(item, tradingDetails));
      }
      if (item.item_type === 'other' && otherEntry) {
        setOtherForm(otherEntry.adapter.fromItem(item, otherDetails, otherPrivate));
      }
    }
    setEditMode(false);
  }

  function updatePokemonField(key: keyof PokemonEditForm) {
    return (value: string) =>
      setPokemonForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function updateComicField(key: keyof ComicEditForm) {
    return (value: string) =>
      setComicForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function setComicFieldValue<K extends keyof ComicEditForm>(key: K, value: ComicEditForm[K]) {
    setComicForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function updateField(key: keyof EditForm) {
    return (value: string) =>
      setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function changeSportsGraded(next: boolean) {
    if (!next) setForm((prev) => (prev ? { ...prev, grade: '', gradingCompany: '' } : prev));
    setSportsGraded(next);
  }

  function changePokemonGraded(next: boolean) {
    if (!next) setPokemonForm((prev) => (prev ? { ...prev, grade: '', gradingCompany: '' } : prev));
    setPokemonGraded(next);
  }

  function updateTradingField(key: keyof TradingCardEditForm) {
    return (value: string) =>
      setTradingForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  function changeTradingGraded(next: boolean) {
    if (!next) setTradingForm((prev) => (prev ? { ...prev, grade: '', gradingCompany: '' } : prev));
    setTradingGraded(next);
  }

  async function handleAddPhotos() {
    if (!item || !currentUserId) return;
    const remaining = MAX_ITEM_IMAGES - galleryImages.length;
    if (remaining <= 0) {
      Alert.alert('Limit reached', `You can add up to ${MAX_ITEM_IMAGES} photos per item.`);
      return;
    }
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow access to your photo library.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.85,
    });
    if (result.canceled || !result.assets.length) return;

    // Queue every selected asset through PhotoAdjuster (one at a time, in
    // the order iOS returned them) instead of uploading the raw picker
    // output directly — see the PhotoAdjuster render below and
    // handleQueuedPhotoAdjusted/handleQueuedPhotoSkipped.
    setQueueAdjustedUris([]);
    setQueueIndex(0);
    setPhotoQueue(result.assets.map((asset) => ({ uri: asset.uri, width: asset.width, height: asset.height })));
  }

  // Runs once the queue is done — either every photo was adjusted/skipped,
  // or the user hit Cancel partway through — and uploads whatever was
  // actually adjusted. Can run with anywhere from 0 to photoQueue.length
  // uris.
  async function finishPhotoQueue(adjustedUris: string[]) {
    setPhotoQueue([]);
    setQueueIndex(0);
    setQueueAdjustedUris([]);
    if (adjustedUris.length === 0 || !currentUserId) return;
    try {
      const { failed } = await addGalleryImages(currentUserId, adjustedUris);
      if (failed > 0) {
        Alert.alert(
          'Some photos failed',
          `${failed} of ${adjustedUris.length} photo${adjustedUris.length === 1 ? '' : 's'} could not be uploaded. The rest were added.`,
        );
      }
    } catch (e) {
      Alert.alert('Upload failed', e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    }
  }

  function handleQueuedPhotoAdjusted(uri: string) {
    const adjusted = [...queueAdjustedUris, uri];
    if (queueIndex + 1 < photoQueue.length) {
      setQueueAdjustedUris(adjusted);
      setQueueIndex(queueIndex + 1);
    } else {
      finishPhotoQueue(adjusted);
    }
  }

  // Skip discards only the current photo and continues to the next one —
  // distinct from Cancel below, which stops the whole remaining queue.
  function handleQueuedPhotoSkipped() {
    if (queueIndex + 1 < photoQueue.length) {
      setQueueIndex(queueIndex + 1);
    } else {
      finishPhotoQueue(queueAdjustedUris);
    }
  }

  // Cancel stops the ENTIRE remaining queue (this photo plus every
  // unprocessed one after it) but keeps whatever was already accepted via
  // Use Photo earlier in this same batch — never silently treated the same
  // as Skip.
  function handleQueueCancelled() {
    finishPhotoQueue(queueAdjustedUris);
  }

  async function handleRemovePhoto(imageId: string) {
    try {
      await removeGalleryImage(imageId);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Could not remove photo.');
    }
  }

  async function handleSetPrimaryPhoto(imageId: string) {
    try {
      await setPrimaryGalleryImage(imageId);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Could not update cover photo.');
    }
  }

  async function handleReorderPhotos(orderedIds: string[]) {
    try {
      await reorderGalleryImages(orderedIds);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Could not reorder photos.');
    }
  }

  // Pokémon edit-save — routes through update_pokemon_item (lib/pokemon-items.ts)
  // instead of a plain client update, so the common collection_items fields
  // and pokemon_card_details are written atomically in one transaction, same
  // reasoning as create_pokemon_item at creation time. item_type itself is
  // never part of either payload — treated as fixed once the item exists
  // (also enforced independently at the database privilege level, see that
  // RPC's own header comment).
  async function handleSavePokemon() {
    if (!item || !pokemonForm || !currentUserId) return;
    if (!pokemonForm.pokemonName.trim()) {
      Alert.alert('Pokémon name required', 'Please enter the Pokémon name for this card.');
      return;
    }
    setSaving(true);
    try {
      const updated = await updatePokemonItem(item.id, {
        estimatedValue: pokemonForm.estimatedValue ? parseFloat(pokemonForm.estimatedValue) : null,
        description: pokemonForm.description.trim() || null,
        isPublic: editItemIsPublic,
        pokemonName: pokemonForm.pokemonName.trim() || null,
        setName: pokemonForm.setName.trim() || null,
        cardNumber: pokemonForm.cardNumber.trim() || null,
        rarity: pokemonForm.rarity.trim() || null,
        language: pokemonForm.language.trim() || null,
        edition: pokemonForm.edition.trim() || null,
        holoType: pokemonForm.holoType.trim() || null,
        gradingCompany: pokemonGraded ? pokemonForm.gradingCompany.trim() || null : null,
        grade: pokemonGraded ? pokemonForm.grade.trim() || null : null,
      });
      // The RPC returns only the updated collection_items row — the detail
      // row is rebuilt locally from the exact values just submitted (the
      // RPC applied the same trim/NULLIF rules server-side) rather than a
      // second round-trip re-read, same "trust what was just sent" pattern
      // handleSave below already uses for the sports-card common fields.
      const updatedDetails: PokemonCardDetails = {
        item_id: item.id,
        pokemon_name: pokemonForm.pokemonName.trim() || null,
        set_name: pokemonForm.setName.trim() || null,
        card_number: pokemonForm.cardNumber.trim() || null,
        rarity: pokemonForm.rarity.trim() || null,
        language: pokemonForm.language.trim() || null,
        edition: pokemonForm.edition.trim() || null,
        holo_type: pokemonForm.holoType.trim() || null,
        grading_company: pokemonGraded ? pokemonForm.gradingCompany.trim() || null : null,
        grade: pokemonGraded ? pokemonForm.grade.trim() || null : null,
      };
      setItem(updated);
      setEditItemIsPublic(updated.is_public);
      setPokemonDetails(updatedDetails);
      setPokemonForm(pokemonItemToForm(updated, updatedDetails));
      setEditMode(false);
      // Mark the own-profile cache stale — this item's edited fields (and
      // possibly is_public) can change what Profile's Items/Collection tabs
      // show. See lib/own-profile-cache.ts's own invalidateOwnProfileCache
      // comment.
      invalidateOwnProfileCache(currentUserId);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  // Trading Card (Other) edit-save — update_trading_card_item
  // (lib/trading-card-items.ts), same atomic-write approach as
  // handleSavePokemon above.
  async function handleSaveTradingCard() {
    if (!item || !tradingForm || !currentUserId) return;
    if (!tradingForm.cardName.trim()) {
      Alert.alert('Card name required', 'Please enter the card name.');
      return;
    }
    // "Other" needs a custom franchise — the bare word is never saved.
    if (isUnspecifiedFranchise(tradingForm.franchise)) {
      Alert.alert('Franchise required', UNSPECIFIED_FRANCHISE_MESSAGE);
      return;
    }
    setSaving(true);
    try {
      const fields = {
        franchise: tradingForm.franchise.trim() || null,
        cardName: tradingForm.cardName.trim() || null,
        setName: tradingForm.setName.trim() || null,
        cardNumber: tradingForm.cardNumber.trim() || null,
        rarity: tradingForm.rarity.trim() || null,
        language: tradingForm.language.trim() || null,
        edition: tradingForm.edition.trim() || null,
        gradingCompany: tradingGraded ? tradingForm.gradingCompany.trim() || null : null,
        grade: tradingGraded ? tradingForm.grade.trim() || null : null,
      };
      const updated = await updateTradingCardItem(item.id, {
        ...fields,
        estimatedValue: tradingForm.estimatedValue ? parseFloat(tradingForm.estimatedValue) : null,
        description: tradingForm.description.trim() || null,
        isPublic: editItemIsPublic,
      });
      // Rebuilt locally from exactly what was sent (the RPC applies the same
      // trim/NULLIF rules), same as handleSavePokemon.
      const updatedDetails: TradingCardDetails = {
        item_id: item.id,
        franchise: fields.franchise,
        card_name: fields.cardName,
        set_name: fields.setName,
        card_number: fields.cardNumber,
        rarity: fields.rarity,
        language: fields.language,
        edition: fields.edition,
        grading_company: fields.gradingCompany,
        grade: fields.grade,
      };
      setItem(updated);
      setEditItemIsPublic(updated.is_public);
      setTradingDetails(updatedDetails);
      setTradingForm(tradingCardItemToForm(updated, updatedDetails));
      setEditMode(false);
      invalidateOwnProfileCache(currentUserId);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  // Other edit-save — update_other_item (lib/other-items.ts). Item type and
  // category are fixed. Never saves when the details or private row failed
  // to load (the update writes every field, so it would clear what it
  // never saw).
  async function handleSaveOther() {
    if (!item || !currentUserId) return;
    if (!otherEntry || otherDetailsFailed || !otherDetails) {
      Alert.alert('Can\u2019t save', 'This item\u2019s details couldn\u2019t be loaded. Please go back and try again.');
      return;
    }
    const issue = otherEntry.adapter.validate(otherForm);
    if (issue) {
      Alert.alert(issue.title, issue.message);
      return;
    }
    setSaving(true);
    try {
      const fields = otherEntry.adapter.toFields(otherForm);
      const updated = await updateOtherItem(item.id, {
        ...fields,
        customCategoryName: otherDetails.custom_category_name,
        isPublic: editItemIsPublic,
      });
      // Rebuilt locally from exactly what was sent (the RPC applies the same
      // trim/NULLIF rules), same as handleSavePokemon.
      const updatedDetails: OtherItemDetails = {
        ...otherDetails,
        search_identifier: fields.searchIdentifier,
        details: fields.details,
      };
      const updatedPrivate: CollectionItemPrivateDetails | null =
        fields.purchasePrice != null ? { item_id: item.id, purchase_price: fields.purchasePrice } : null;
      setItem(updated);
      setEditItemIsPublic(updated.is_public);
      setOtherDetails(updatedDetails);
      setOtherPrivate(updatedPrivate);
      setOtherForm(otherEntry.adapter.fromItem(updated, updatedDetails, updatedPrivate));
      setEditMode(false);
      invalidateOwnProfileCache(currentUserId);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  // Comic edit-save — routes through update_comic_book_item (lib/comic-book-items.ts)
  // instead of a plain client update, same atomic-write reasoning as
  // handleSavePokemon above. item_type itself is never part of the payload —
  // fixed once the item exists.
  async function handleSaveComic() {
    if (!item || !comicForm || !currentUserId) return;
    if (!comicForm.seriesTitle.trim()) {
      Alert.alert('Series / Title required', 'Please enter the series or title for this comic.');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateComicBookItem(item.id, {
        estimatedValue: comicForm.estimatedValue ? parseFloat(comicForm.estimatedValue) : null,
        description: comicForm.description.trim() || null,
        isPublic: editItemIsPublic,
        seriesTitle: comicForm.seriesTitle.trim() || null,
        issueNumber: comicForm.issueNumber.trim() || null,
        publisher: comicForm.publisher.trim() || null,
        publicationYear: comicForm.publicationYear ? parseInt(comicForm.publicationYear, 10) : null,
        volume: comicForm.volume.trim() || null,
        coverVariant: comicForm.coverVariant.trim() || null,
        printing: comicForm.printing.trim() || null,
        conditionType: comicForm.conditionType,
        condition: comicForm.condition.trim() || null,
        gradingCompany: comicForm.gradingCompany.trim() || null,
        grade: comicForm.grade.trim() || null,
        certificationNumber: comicForm.certificationNumber.trim() || null,
        labelType: comicForm.labelType.trim() || null,
        pageQuality: comicForm.pageQuality.trim() || null,
        isKeyIssue: comicForm.isKeyIssue,
        keyTypes: comicForm.keyTypes,
        keyDescription: comicForm.keyDescription.trim() || null,
        characters: comicForm.characters.trim() || null,
        storyArc: comicForm.storyArc.trim() || null,
        writer: comicForm.writer.trim() || null,
        interiorArtist: comicForm.interiorArtist.trim() || null,
        coverArtist: comicForm.coverArtist.trim() || null,
        edition: comicForm.edition.trim() || null,
        variantName: comicForm.variantName.trim() || null,
        variantArtist: comicForm.variantArtist.trim() || null,
        incentiveRatio: comicForm.incentiveRatio.trim() || null,
        retailerExclusive: comicForm.retailerExclusive.trim() || null,
        specialCoverFinish: comicForm.specialCoverFinish.trim() || null,
        countryMarket: comicForm.countryMarket.trim() || null,
        isSigned: comicForm.isSigned,
        signedBy: comicForm.signedBy.trim() || null,
        signatureAuthentication: comicForm.signatureAuthentication.trim() || null,
        isRestored: comicForm.isRestored,
        restorationNotes: comicForm.restorationNotes.trim() || null,
      });
      // Same "trust what was just sent" reconstruction handleSavePokemon
      // already uses, rather than a second round-trip re-read — the RPC
      // applied the same trim/NULLIF/conditional-nulling rules server-side.
      const updatedDetails: ComicBookDetails = {
        item_id: item.id,
        series_title: comicForm.seriesTitle.trim() || null,
        issue_number: comicForm.issueNumber.trim() || null,
        publisher: comicForm.publisher.trim() || null,
        publication_year: comicForm.publicationYear ? parseInt(comicForm.publicationYear, 10) : null,
        volume: comicForm.volume.trim() || null,
        cover_variant: comicForm.coverVariant.trim() || null,
        printing: comicForm.printing.trim() || null,
        condition_type: comicForm.conditionType,
        condition: comicForm.conditionType === 'raw' ? comicForm.condition.trim() || null : null,
        grading_company: comicForm.conditionType === 'graded' ? comicForm.gradingCompany.trim() || null : null,
        grade: comicForm.conditionType === 'graded' ? comicForm.grade.trim() || null : null,
        certification_number: comicForm.conditionType === 'graded' ? comicForm.certificationNumber.trim() || null : null,
        label_type: comicForm.conditionType === 'graded' ? comicForm.labelType.trim() || null : null,
        page_quality: comicForm.conditionType === 'graded' ? comicForm.pageQuality.trim() || null : null,
        is_key_issue: comicForm.isKeyIssue,
        key_types: comicForm.isKeyIssue ? comicForm.keyTypes : [],
        key_description: comicForm.isKeyIssue ? comicForm.keyDescription.trim() || null : null,
        characters: comicForm.characters.trim() || null,
        story_arc: comicForm.storyArc.trim() || null,
        writer: comicForm.writer.trim() || null,
        interior_artist: comicForm.interiorArtist.trim() || null,
        cover_artist: comicForm.coverArtist.trim() || null,
        edition: comicForm.edition.trim() || null,
        variant_name: comicForm.variantName.trim() || null,
        variant_artist: comicForm.variantArtist.trim() || null,
        incentive_ratio: comicForm.incentiveRatio.trim() || null,
        retailer_exclusive: comicForm.retailerExclusive.trim() || null,
        special_cover_finish: comicForm.specialCoverFinish.trim() || null,
        country_market: comicForm.countryMarket.trim() || null,
        is_signed: comicForm.isSigned,
        signed_by: comicForm.isSigned ? comicForm.signedBy.trim() || null : null,
        signature_authentication: comicForm.isSigned ? comicForm.signatureAuthentication.trim() || null : null,
        is_restored: comicForm.isRestored,
        restoration_notes: comicForm.isRestored ? comicForm.restorationNotes.trim() || null : null,
      };
      setItem(updated);
      setEditItemIsPublic(updated.is_public);
      setComicDetails(updatedDetails);
      setComicForm(comicItemToForm(updated, updatedDetails));
      setEditMode(false);
      // See handleSavePokemon's own comment above.
      invalidateOwnProfileCache(currentUserId);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    if (!item || !currentUserId) return;
    if (item.item_type === 'pokemon') {
      await handleSavePokemon();
      return;
    }
    if (item.item_type === 'comic_book') {
      await handleSaveComic();
      return;
    }
    if (item.item_type === 'trading_card') {
      await handleSaveTradingCard();
      return;
    }
    // Never falls through to the Sports Card update below.
    if (item.item_type === 'other') {
      await handleSaveOther();
      return;
    }
    if (!form) return;
    setSaving(true);
    try {
      // image_url is no longer written here — it's owned exclusively by the
      // gallery helpers (lib/item-images.ts), which keep it synced to
      // whichever photo is currently primary as soon as a gallery action
      // happens, independent of this Save button.
      const { data: updated, error } = await supabase
        .from('collection_items')
        .update({
          title: form.title.trim() || null,
          player: form.player.trim() || null,
          player_number: parsePlayerNumber(form.playerNumber),
          team: form.team.trim() || null,
          year: form.year ? parseInt(form.year, 10) : null,
          brand: form.brand.trim() || null,
          grade: sportsGraded ? form.grade.trim() || null : null,
          grading_company: sportsGraded ? form.gradingCompany.trim() || null : null,
          serial_number: form.serialNumber.trim() || null,
          estimated_value: form.estimatedValue ? parseFloat(form.estimatedValue) : null,
          description: form.description.trim() || null,
          is_public: editItemIsPublic,
        })
        .eq('id', item.id)
        .select()
        .single();

      if (error) throw new Error('Failed to save changes. Please try again.');
      if (updated) {
        setItem(updated);
        setForm(itemToForm(updated));
        setEditItemIsPublic(updated.is_public);
      }
      setEditMode(false);
      // See handleSavePokemon's own comment above.
      invalidateOwnProfileCache(currentUserId);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  // Move Item — the modal itself owns the folder picker UI and the
  // folder_id UPDATE (including its own error handling/re-entrancy guard);
  // this screen only owns reflecting the confirmed result: update local
  // `item` state so the new folder is visible immediately (no refetch
  // needed), close the picker, and show a brief non-blocking confirmation.
  // Source/destination folder screens (Collections tab, folder detail) are
  // not told about this directly — both already re-fetch their own folder/
  // item queries on every useFocusEffect refocus, so navigating back to
  // either after a move picks it up automatically, same as every other
  // cross-screen mutation in this app.
  // MoveItemModal now returns only the destination folder id (it shares
  // move_collection_items with bulk mode, which only ever returns a moved
  // row count, not full rows) — a move never touches anything about the
  // item besides its folder_id, so patching that one field locally is
  // exactly as correct as replacing the whole row would be, with no extra
  // round-trip.
  function handleItemMoved(destinationFolderId: string, folderName: string) {
    // P2.3 Issue 4: both folders' covers may now resolve differently.
    invalidateFolderCoversForItemChange([moveSourceFolderId, item?.folder_id, destinationFolderId], currentUserId);
    // Moving out of its home makes the destination the new home; moving
    // out of another collection leaves the home as it was.
    setItem((prev) =>
      prev && moveSourceFolderId === prev.folder_id ? { ...prev, folder_id: destinationFolderId } : prev,
    );
    refreshCollectionIds();
    setShowMoveModal(false);
    Alert.alert('Moved', `Moved to ${folderName}`);
    // Mark the own-profile cache stale — both the source and destination
    // folder's item counts/previews on Profile's Collection tab are now
    // wrong until a fresh load. See lib/own-profile-cache.ts's own
    // invalidateOwnProfileCache comment.
    if (currentUserId) invalidateOwnProfileCache(currentUserId);
  }

  // Reconciliation for the two ambiguous delete outcomes (resolved {error}
  // and thrown exception) — both can mean either "never committed" or
  // "committed but the response was lost", and the two are indistinguishable
  // from the client's perspective without an authoritative re-read.
  //
  // Queries by id only, with no .eq('user_id', ...) filter — but this is
  // always the CALLER'S OWN just-attempted delete (handleDelete is
  // owner-gated), and items_select_public's owner clause (auth.uid() =
  // collection_items.user_id) grants the owner full read access regardless
  // of either the folder's or the item's own is_public flag (see
  // supabase/migrations/20260819120000_enforce_collection_folder_privacy.sql
  // and 20260825120000_add_collection_item_privacy.sql). So a null result
  // here still reliably means "this row does not exist" for this specific
  // caller, never "exists but hidden from this viewer" — this is
  // authoritative for "does the item still exist", which is the only
  // question that matters for reconciling a delete this user already
  // issued. (It is NOT authoritative in general — a non-owner's SELECT can
  // return null for a row that exists but is private to them; that's an
  // intentional RLS property, not a bug, and irrelevant here since this
  // function is never called for anyone but the owner.)
  //
  // Catches its own read failure internally so it never rethrows into a
  // second reconciliation attempt.
  async function reconcileItemDeleteAfterError(itemId: string, capturedPaths: string[]) {
    try {
      const { data, error } = await supabase
        .from('collection_items')
        .select('id')
        .eq('id', itemId)
        .maybeSingle();

      if (error) {
        console.error('[ItemDetail] reconciliation read failed:', error.message, error);
        Alert.alert(
          'Delete status unknown',
          "We couldn't confirm whether the item was deleted. Refresh your collection before trying again.",
        );
        return;
      }

      if (data === null) {
        await cleanupOrphanedItemImages(capturedPaths);
        invalidateFolderCoversForItemChange([item?.folder_id], currentUserId);
        // Confirmed deleted (despite the ambiguous original response) —
        // mark the own-profile cache stale. See lib/own-profile-cache.ts's
        // own invalidateOwnProfileCache comment.
        if (currentUserId) invalidateOwnProfileCache(currentUserId);
        router.back();
        return;
      }

      console.error('[ItemDetail] reconciliation confirms item still exists:', { itemId });
      Alert.alert('Delete failed', 'This item could not be deleted. Please try again.');
    } catch (e) {
      console.error('[ItemDetail] reconciliation read threw:', e);
      Alert.alert(
        'Delete status unknown',
        "We couldn't confirm whether the item was deleted. Refresh your collection before trying again.",
      );
    }
  }

  // deletingRef is the actual re-entry lock: it's acquired synchronously
  // here, before Alert.alert is even shown, so a second tap on the delete
  // button while the confirmation dialog is already open bails out above
  // without ever queueing a second dialog. It's released on Cancel and on
  // Android's outside-tap/back-button dismissal (onDismiss below); on
  // Delete it stays held through the whole mutation and is only released in
  // the mutation's own finally. `settled` (local per invocation, not state)
  // distinguishes "a button already claimed this dismissal" from a bare
  // onDismiss, since Android fires onDismiss after every button press too —
  // without that guard, onDismiss would immediately re-release the lock
  // while the Delete mutation it just started is still in flight.
  // `deleting` (React state) is separate: it only reflects the actual
  // mutation/loading window, for button UI, not the confirmation-dialog
  // window.
  function handleDelete() {
    if (deletingRef.current) return;
    deletingRef.current = true;

    let settled = false;

    const title = isTransferredOut ? 'Remove from Collection?' : 'Delete Item';
    const body = isTransferredOut
      ? 'This permanently removes this historical item from your collection. It will not affect the transferred Cache ID or the recipient\'s ownership.'
      : collectionIds && collectionIds.length > 1
        ? `This permanently deletes the item from all ${collectionIds.length} collections it’s in. This cannot be undone.`
        : 'Are you sure? This cannot be undone.';
    Alert.alert(
      title,
      body,
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            settled = true;
            deletingRef.current = false;
          },
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            settled = true;
            if (!currentUserId) {
              deletingRef.current = false;
              return;
            }

            setDeleting(true);

            // Gallery storage_path values must be captured before the
            // parent DELETE — ON DELETE CASCADE destroys the
            // collection_item_images rows the instant it commits, so this
            // is the last point they're readable. Best-effort only: Storage
            // cleanup must never block the authoritative item deletion.
            let capturedPaths: string[] = [];
            try {
              const { data: galleryRows, error: galleryReadError } = await supabase
                .from('collection_item_images')
                .select('storage_path')
                .eq('item_id', id);
              if (!galleryReadError && galleryRows) {
                capturedPaths = galleryRows.map((r) => r.storage_path).filter((p): p is string => !!p);
              }
            } catch (galleryReadErr) {
              if (__DEV__) {
                console.warn('[ItemDetail] pre-delete gallery path capture failed:', galleryReadErr);
              }
            }

            // No manual posts cleanup here — posts.item_id is FK'd to
            // collection_items(id) ON DELETE SET NULL (see supabase/
            // schema.sql), so any post referencing this item is preserved
            // (its own image_url/caption are already denormalized onto the
            // post row at creation time) and just loses its "view original
            // card" link, exactly like the card_share_items/
            // rate_my_grail_cards snapshot pattern. A manual delete()...
            // eq('item_id', id) here would be a second, non-atomic
            // destructive operation — if it succeeded but the item delete
            // below then failed, the user's feed post would be gone while
            // the collection item survived.

            try {
              // .select('id') is what makes a silently-zero-row delete (e.g.
              // an RLS/ownership mismatch) detectable at all — without it, a
              // DELETE whose WHERE clause (id + the RLS USING policy)
              // matches nothing still returns { error: null },
              // indistinguishable from success. The .eq('user_id',
              // currentUserId) is a defense-in-depth client-side ownership
              // check on top of RLS, not a replacement for it.
              const { data: deletedRows, error: deleteError } = await supabase
                .from('collection_items')
                .delete()
                .eq('id', id)
                .eq('user_id', currentUserId)
                .select('id');

              if (deleteError) {
                console.error('[ItemDetail] delete failed:', deleteError.message, deleteError);
                await reconcileItemDeleteAfterError(id, capturedPaths);
                return;
              }

              if (!deletedRows || deletedRows.length === 0) {
                console.error('[ItemDetail] delete returned zero rows:', { itemId: id, currentUserId });
                Alert.alert('Delete failed', 'No item was deleted. Check ownership and database permissions.');
                return;
              }

              await cleanupOrphanedItemImages(capturedPaths);
              // P2.3 Issue 4: the deleted item may have been its folder's cover.
              invalidateFolderCoversForItemChange([item?.folder_id], currentUserId);
              // Mark the own-profile cache stale — see
              // lib/own-profile-cache.ts's own invalidateOwnProfileCache
              // comment.
              invalidateOwnProfileCache(currentUserId);
              router.back();
            } catch (e) {
              console.error('[ItemDetail] delete threw:', e);
              await reconcileItemDeleteAfterError(id, capturedPaths);
            } finally {
              deletingRef.current = false;
              setDeleting(false);
            }
          },
        },
      ],
      {
        cancelable: true,
        onDismiss: () => {
          if (!settled) {
            deletingRef.current = false;
          }
        },
      },
    );
  }

  function handleRegisterPress() {
    if (!item || !isOwner || registering) return;
    Alert.alert(
      'Register with CacheCase?',
      'Registration creates a permanent CacheCase identity and provenance record for this physical card.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Register',
          onPress: async () => {
            const { error, registeredCardId } = await registerItem({
              serialNumber: item.serial_number,
              gradeCompany: item.grading_company,
              grade: item.grade,
            });
            if (!error) return;

            // registeredCardId is only present when the registered_cards
            // row itself was created — i.e. the failure is scoped to the
            // durable image copy, not the registration itself. Retrying
            // here re-invokes only that copy (via retrySnapshotImage), and
            // never register_card again, so it can't produce a duplicate
            // registration or the "already registered" rejection a full
            // re-registration attempt would hit.
            if (registeredCardId) {
              Alert.alert('Registry image not saved', error, [
                { text: 'Later', style: 'cancel' },
                {
                  text: 'Retry',
                  onPress: async () => {
                    const { error: retryError } = await retrySnapshotImage(registeredCardId);
                    if (retryError) {
                      Alert.alert('Retry failed', retryError);
                    }
                  },
                },
              ]);
            } else {
              Alert.alert('Registration failed', error);
            }
          },
        },
      ],
    );
  }

  function handleViewRegistry() {
    if (!registeredCard) return;
    router.push({ pathname: '/registry/[id]', params: { id: registeredCard.id } });
  }

  // Consolidated CacheCase ID entry point — replaces the old ItemActionBar
  // logo button's placeholder sheet. Reuses handleViewRegistry rather than
  // duplicating the navigation call.
  function handleCacheCaseIdPress() {
    if (registryLoading) return;
    if (registeredCard) {
      handleViewRegistry();
      return;
    }
    Alert.alert('Not Registered', 'This card has not been registered with CacheCase yet.');
  }

  // Share Elsewhere — native share sheet with the item's deep link (see
  // lib/share/share-target.ts). handle: always the ITEM'S OWNER
  // (ownerProfile — fetched for every viewer, owner included), never the
  // viewer's own email-derived guess. Attaches the primary image (the one
  // the carousel shows first) when it can be prepared in time — see
  // lib/share/share-image.ts.
  function handleShareOutside() {
    if (!item) return;
    clearPreviousShareImages();
    const primaryImage = galleryImages.find((img) => img.is_primary) ?? galleryImages[0];
    shareElsewhere(
      {
        type: 'item',
        id: item.id,
        title: item.title || 'this card',
        ownerUsername: ownerProfile?.username ?? null,
      },
      prepareItemShareImage(primaryImage?.id),
    );
  }

  // Send in DM — the Share Item sheet has already started closing (its own
  // handleSendInDM calls onClose() first). Same 350ms modal-to-modal gap as
  // handleShareOutside above, so the recipient sheet isn't presented while
  // the share sheet is still mid-dismiss.
  function handleSendInDM() {
    setTimeout(() => setSendDmVisible(true), 350);
  }

  // After a successful send, View Conversation closes the sheet and opens
  // the DM; Done (onClose) just returns here. Short delay so the push
  // doesn't race the page sheet's own dismiss.
  function handleViewSentConversation(
    conversationId: string,
    recipient: { username: string; displayName: string | null },
  ) {
    setSendDmVisible(false);
    setTimeout(() => {
      router.push({
        pathname: '/conversation/[id]',
        params: {
          id: conversationId,
          otherUsername: recipient.username,
          otherDisplayName: recipient.displayName ?? '',
        },
      });
    }, 350);
  }

  // Post to Feed — closes the Share Item sheet then hands off to the
  // existing Share Card composer (app/share-card/new.tsx), preselecting
  // this item via itemId. source: 'item' puts that composer in its direct
  // Share Item mode (caption + preview only, no collection picker), since
  // the item has already been chosen here. See shareNavigatingRef's own
  // comment above for the rapid-tap guard.
  function handleShareToFeed() {
    if (!item || shareNavigatingRef.current) return;
    shareNavigatingRef.current = true;
    router.push({ pathname: '/share-card/new', params: { itemId: item.id, source: 'item' } });
    // Released on next tick rather than immediately — this screen isn't
    // unmounted by the push (Share Card is a separate stacked route), so
    // the ref would otherwise stay permanently latched.
    setTimeout(() => {
      shareNavigatingRef.current = false;
    }, 500);
  }

  // Favorite (owner only): the star flips at once; a failed save puts it
  // back. The item's own flag, so it shows under Favorites in every
  // collection the item is in. RLS keeps it owner-only (items_update_own).
  async function handleFavoriteToggle() {
    if (!item || !isOwner || favoriteSaving) return;
    const itemId = item.id;
    const next = !item.is_favorite;
    const setFlag = (value: boolean) =>
      setItem((prev) => (prev && prev.id === itemId ? { ...prev, is_favorite: value } : prev));
    setFavoriteSaving(true);
    setFlag(next);
    const { data, error } = await supabase
      .from('collection_items')
      .update({ is_favorite: next })
      .eq('id', itemId)
      .select('is_favorite')
      .maybeSingle();
    setFavoriteSaving(false);
    if (error || !data) {
      setFlag(!next);
      Alert.alert('Error', next ? 'Couldn’t add to Favorites. Please try again.' : 'Couldn’t remove from Favorites. Please try again.');
      return;
    }
    setFlag(data.is_favorite === true);
  }

  async function handleGrailsToggle() {
    if (!item) return;
    if (isInGrails(item.id)) {
      // Optimistic — the button flips to "Add to Grails" immediately (and
      // Profile V2 updates too); it's only disabled, without a spinner,
      // until the DELETE settles so a fast re-tap can't race it.
      setGrailsRemoving(true);
      await removeFromGrails(item.id);
      setGrailsRemoving(false);
    } else {
      setGrailsLoading(true);
      await addToGrails(item.id);
      setGrailsLoading(false);
    }
  }

  // View-mode carousel now renders through the signed-delivery Edge
  // Function (item-images beta privacy hardening, Phase 3) instead of each
  // row's raw public image_url — one batched call for the whole gallery,
  // fired the moment `galleryImages` itself is known (see useItemImages),
  // never waiting on anything else first.
  const galleryImageIds = useMemo(() => galleryImages.map((img) => img.id), [galleryImages]);
  // The carousel is full-width (5:7), so it uses the 'detail' tier rather
  // than the untransformed original. Only a slide the user is actively
  // pinch-zooming additionally requests 'original' (below), on demand.
  // displayExpiredWhileRefreshing — OWNER only, same rule as the own-profile
  // grid (components/profile-v2/profile-v2-grid.tsx): signed URLs live 5
  // minutes, so reopening an item later used to show the grid's 'preview'
  // (soft at full width) for the whole ~0.5–1s re-sign even though the
  // 1400px bytes were already on disk under their stable cacheKey. With the
  // expired URL + that cacheKey, expo-image renders those bytes immediately
  // while the fresh URL signs. Never for someone else's item: an image there
  // may have been made private since it was cached, so it must wait for a
  // fresh signing answer.
  const {
    urls: signedGalleryUrls,
    statuses: signedGalleryStatuses,
    servedTiers: galleryServedTiers,
  } = useSignedItemImages(galleryImageIds, DETAIL_IMAGE_TIER, { displayExpiredWhileRefreshing: isOwner });

  // Source-quality image for the ONE slide currently being pinch-zoomed —
  // empty (no request at all) whenever nothing is zoomed. The handler only
  // clears when the reporting id is the zoomed one, since every page
  // reports zoomed=false on mount.
  const [zoomedImageId, setZoomedImageId] = useState<string | null>(null);
  const handleZoomedImageChange = useCallback((imageId: string, zoomed: boolean) => {
    setZoomedImageId((prev) => (zoomed ? imageId : prev === imageId ? null : prev));
  }, []);
  // The legacy single-image fallback slide carries a synthetic id (not a
  // collection_item_images.id), which must never be sent for signing.
  const zoomedGalleryImageId =
    zoomedImageId && galleryImages.some((img) => img.id === zoomedImageId) ? zoomedImageId : null;
  const { urls: zoomOriginalUrls } = useSignedItemImages(zoomedGalleryImageId ? [zoomedGalleryImageId] : [], 'original');

  // Gallery STRUCTURE vs. IMAGE AVAILABILITY are deliberately separate here.
  // One carouselImages entry per gallery row, ALWAYS — never filtered down
  // to only the rows whose signed URL has resolved so far. That filtering
  // used to be exactly what made a 2-photo item render as a single,
  // non-paginated image for however long signing took: galleryImageUrls
  // (the old plain string[]) only grew to length 2 once BOTH signed URLs
  // were in, so ItemImageCarousel never even learned a second photo
  // existed until then. Now `carouselImages.length` reflects the gallery
  // row count immediately; a still-unresolved row just carries `uri:
  // undefined` and its own real `status` ('loading' or 'unavailable', read
  // straight off useSignedItemImages' existing statuses map — no second
  // signing call) and fills in, in place, once its own url resolves — the
  // array's own length/order never changes at that point, only that one
  // entry's `uri`/`status`. This is also what lets ItemImageCarousel show
  // an honest "still loading" spinner instead of "No image" for a slide
  // that simply hasn't resolved yet (see CarouselImage's own status
  // comment in item-image-carousel.tsx). Falls back to the legacy single
  // image_url only when the gallery genuinely has no rows yet (a rare gap
  // Phase 1A's backfill — and enterEdit's self-heal — mostly close); that
  // narrow fallback has no real collection_item_images.id (a stable
  // synthetic one is used purely as a React/FlatList key) and no signing
  // status at all — it's either a real, permanent uri or nothing, so
  // `status` is left unset there, which ItemImageCarousel already treats
  // as "not loading" (i.e. genuinely unavailable, never a fake spinner).
  const carouselImages: CarouselImage[] = useMemo(() => {
    if (galleryImages.length > 0) {
      // 'detail' tier only — the previous screen's ~500px 'preview' is no
      // longer shown stretched across the hero while this signs/downloads
      // (see ItemImageCarousel's ZoomableItemImage for the loading state).
      return galleryImages.map((img) => ({
        id: img.id,
        uri: signedGalleryUrls.get(img.id),
        status: signedGalleryStatuses.get(img.id),
        cacheKey: itemImageCacheKey(cacheIdentity, img.id, DETAIL_IMAGE_TIER, galleryServedTiers),
        zoomUri: img.id === zoomedImageId ? zoomOriginalUrls.get(img.id) : undefined,
        zoomCacheKey: img.id === zoomedImageId ? itemImageCacheKey(cacheIdentity, img.id, 'original') : undefined,
      }));
    }
    return buildItemImageList([item?.image_url]).map((uri, i) => ({
      id: `legacy-${item?.id ?? 'unknown'}-${i}`,
      uri,
    }));
  }, [
    galleryImages,
    signedGalleryUrls,
    signedGalleryStatuses,
    galleryServedTiers,
    zoomedImageId,
    zoomOriginalUrls,
    cacheIdentity,
    item?.image_url,
    item?.id,
  ]);
  // The image the information panel reflects: the hero page showing, or
  // (while that page's signed uri is still pending) the first image that
  // has one.
  const reflectionImage =
    (carouselImages[heroIndex]?.uri ? carouselImages[heroIndex] : undefined) ??
    carouselImages.find((img) => !!img.uri);

  const headerTitle = editMode ? 'Edit Item' : (item?.title ?? 'Item Detail');
  const showHeaderReflection = !editMode && !!reflectionImage?.uri;

  if (fetching) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ headerShown: false }} />
        <ItemDetailHeaderBar
          insetsTop={insets.top}
          title="Item Detail"
          left={<BackButton fallbackHref="/(tabs)" />}
        />
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0a7ea4" />
        </View>
      </View>
    );
  }

  if (!item || !form) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ headerShown: false }} />
        <ItemDetailHeaderBar
          insetsTop={insets.top}
          title="Item Not Found"
          left={<BackButton fallbackHref="/(tabs)" />}
        />
        <View style={styles.center}>
          <Text style={styles.errorText}>Item not found.</Text>
        </View>
      </View>
    );
  }

  const identity = isPokemonItem
    ? buildPokemonIdentity(item, pokemonDetails)
    : isComicBookItem
      ? buildComicIdentity(item, comicDetails)
      : isTradingCardItem
        ? buildTradingCardIdentity(item, tradingDetails)
        : otherEntry
          ? otherEntry.adapter.identity(item, otherDetails)
          : isOtherItem
            ? buildOtherIdentity(item, otherDetails)
            : buildIdentity(item);
  // Send in DM client PRE-CHECK — blocks only what this screen already knows
  // for certain, with no extra query: the viewer's OWN item with
  // is_public = false. Excluded: an item in one of the owner's Grail slots
  // (items_select_public's Grail exception makes it shareable despite
  // is_public = false), and the moment before grail slots have loaded (not
  // yet knowable → allowed). Folder privacy isn't loaded on this screen, so
  // a public item in a private folder still goes through to the server's
  // item_not_shareable check, which stays authoritative for every case.
  const dmShareKnownBlocked =
    isOwner && item.is_public === false && !grailSlotsLoading && !isInGrails(item.id);
  const showGrailBadge = isOwner ? isInGrails(item.id) : isInOwnerGrails(item.id);
  const metadataRows = isPokemonItem
    ? buildPokemonMetadataRows(item, pokemonDetails)
    : isComicBookItem
      ? buildComicMetadataRows(item, comicDetails)
      : isTradingCardItem
        ? buildTradingCardMetadataRows(item, tradingDetails)
        : otherEntry
          ? otherEntry.adapter.metadataRows(item, otherDetails, otherPrivate)
          : isOtherItem
            ? buildOtherMetadataRows(item, otherDetails)
            : buildMetadataRows(item);
  const transferredOutDateLabel = formatTransferredOutDate(item.transferred_out_at);

  return (
    // Dropdowns open as part of the page here (AnchoredMenuHost +
    // AnchoredMenuLayer): the page keeps scrolling with a menu open, and the
    // menu moves with it.
    // topInset: this screen's header is drawn inside the host, so menus
    // keep below it.
    <AnchoredMenuHost style={styles.screen} topInset={insets.top + HEADER_ROW_HEIGHT}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Non-owner viewers get the Report "..." as their header-right
          control. Saving is the Tag icon in ItemActionBar (below), last
          after Share, for non-owners only. */}
      <ItemDetailHeaderBar
        insetsTop={insets.top}
        scrollY={scrollY}
        transparentAtRest={showHeaderReflection}
        title={headerTitle}
        left={
          editMode ? (
            <TouchableOpacity onPress={cancelEdit} style={styles.headerBtn}>
              <Text style={[styles.headerBtnText, styles.cancelBtnText]}>Cancel</Text>
            </TouchableOpacity>
          ) : (
            <BackButton fallbackHref="/(tabs)" />
          )
        }
        right={
          isOwner && !isTransferredOut ? (
            editMode ? (
              <TouchableOpacity onPress={handleSave} disabled={saving} style={styles.headerBtn}>
                {saving ? (
                  <ActivityIndicator size="small" color="#0a7ea4" />
                ) : (
                  <Text style={styles.headerBtnText}>Save</Text>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={enterEdit} style={styles.headerBtn}>
                <Text style={styles.headerBtnText}>Edit</Text>
              </TouchableOpacity>
            )
          ) : !isOwner && currentUserId && item ? (
            <TouchableOpacity
              onPress={openItemReport}
              hitSlop={10}
              style={styles.headerBtn}
              accessibilityRole="button"
              accessibilityLabel="Report item">
              <IconSymbol name="ellipsis" size={22} color={PV2.textPrimary} />
            </TouchableOpacity>
          ) : undefined
        }
      />

      {report.sheet}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? undefined : 'height'}>
        <Animated.ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + HEADER_ROW_HEIGHT,
              paddingBottom: TAB_BAR_HEIGHT + insets.bottom + 24,
            },
          ]}
          scrollIndicatorInsets={{ top: HEADER_ROW_HEIGHT }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          onScroll={onPageScroll}
          scrollEventThrottle={navbarScrollEventThrottle}>

          {/* Instagram-style owner identity row — avatar + @username,
              directly above the hero image below. Shown for every viewer
              (owner included, same as Instagram's own post header), purely
              a navigation/identity row: no edit affordance, and it doesn't
              affect the existing owner-only card further down the screen
              (that one stays gated to !isOwner). */}
          {/* View mode: the hero's artwork, blurred and mirrored above it,
              behind the floating header and the collector row. */}
          {showHeaderReflection && reflectionImage ? (
            <ItemArtworkHeaderReflection
              uri={reflectionImage.uri}
              cacheKey={reflectionImage.cacheKey}
              width={windowWidth}
              headerBottom={insets.top + HEADER_ROW_HEIGHT}
              heroTop={insets.top + HEADER_ROW_HEIGHT + (ownerProfile ? ITEM_OWNER_ROW_HEIGHT : 0)}
            />
          ) : null}
          {ownerProfile && (
            <ItemOwnerRow
              username={ownerProfile.username}
              avatarUrl={ownerProfile.avatar_url}
              onPress={() =>
                navigateToProfile(router, currentUserId, item?.user_id ?? '', ownerProfile.username)
              }
            />
          )}

          {/* Hero — edit mode shows the editable gallery manager (add/
              remove/reorder/set cover); view mode shows the swipeable
              carousel. Both read from the same useItemImages data, so what
              you arrange in edit mode is exactly what view mode swipes
              through. The carousel's own tap is reserved for a future
              full-screen viewer. */}
          {editMode ? (
            <ItemImageGalleryManager
              images={galleryImages}
              loading={galleryLoading}
              mutating={galleryMutating}
              maxImages={MAX_ITEM_IMAGES}
              onAdd={handleAddPhotos}
              onRemove={handleRemovePhoto}
              onSetPrimary={handleSetPrimaryPhoto}
              onReorder={handleReorderPhotos}
            />
          ) : (
            <ItemImageCarousel
              images={carouselImages}
              onZoomedImageChange={handleZoomedImageChange}
              onActiveIndexChange={setHeroIndex}
              overlay={
                // View mode only (edit mode has the gallery manager; a
                // transferred-out item has no social actions) — the same
                // handlers as the row it replaces.
                item && !isTransferredOut ? (
                  <EngagementRail
                    // Lifted clear of the information panel's overlap.
                    style={styles.railAboveInfoPanel}
                    actions={[
                      {
                        key: 'like',
                        onPress: toggleItemLike,
                        selected: itemLiked,
                        disabled: itemLikeInFlight,
                        count: itemLikeCount,
                        accessibilityLabel: itemLiked ? 'Unlike' : 'Like',
                      },
                      {
                        key: 'comments',
                        onPress: () => setItemCommentsVisible(true),
                        count: itemCommentCount,
                        accessibilityLabel: 'Comment',
                      },
                      {
                        // Owner only (no Tag on your own item).
                        key: 'favorite',
                        onPress: isOwner ? handleFavoriteToggle : undefined,
                        selected: item.is_favorite === true,
                        disabled: favoriteSaving,
                        accessibilityLabel: item.is_favorite ? 'Remove from Favorites' : 'Add to Favorites',
                        testID: 'item-favorite-button',
                      },
                      {
                        key: 'tag',
                        onPress:
                          tagAction === 'save'
                            ? toggleItemSave
                            : tagAction === 'collectorTags'
                              ? () => setTagSheetVisible(true)
                              : undefined,
                        selected: canSave && itemSaved,
                        disabled: canSave && savingItemSave,
                        accessibilityLabel: canSave && itemSaved ? 'Remove tag' : 'Tag',
                        testID: 'item-tag-button',
                      },
                      { key: 'share', onPress: () => setShareSheetVisible(true), accessibilityLabel: 'Share' },
                    ]}
                  />
                ) : undefined
              }
            />
          )}

          {editMode ? (
            /* ── Edit Mode (owner only) — existing form, plus the Private
                Item toggle below (same dynamic label/helper pattern as
                create-folder-modal.tsx / folder-edit-modal.tsx). ── */
            <View style={styles.editSection}>
              {isPokemonItem ? (
                pokemonForm && (
                  <>
                    {/* Pokémon Details */}
                    <Text style={editStyles.sectionHeader}>Pokémon Details</Text>
                    <EditField label="Pokémon" value={pokemonForm.pokemonName} onChange={updatePokemonField('pokemonName')} />
                    <EditField label="Set" value={pokemonForm.setName} onChange={updatePokemonField('setName')} />
                    <EditField label="Card Number" value={pokemonForm.cardNumber} onChange={updatePokemonField('cardNumber')} />
                    <OptionWithOtherField
                      label="Rarity"
                      options={POKEMON_RARITY_OPTIONS}
                      value={pokemonForm.rarity}
                      onChange={updatePokemonField('rarity')}
                    />
                    <OptionWithOtherField
                      label="Language"
                      options={POKEMON_LANGUAGE_OPTIONS}
                      value={pokemonForm.language}
                      onChange={updatePokemonField('language')}
                    />
                    <OptionWithOtherField
                      label="Edition"
                      options={POKEMON_EDITION_OPTIONS}
                      value={pokemonForm.edition}
                      onChange={updatePokemonField('edition')}
                    />
                    <EditField label="Holo Type" value={pokemonForm.holoType} onChange={updatePokemonField('holoType')} />

                    {/* Grading */}
                    <Text style={editStyles.sectionHeader}>Grading</Text>
                    <GradedToggle graded={pokemonGraded} onChange={changePokemonGraded}>
                      <GradingCompanyField
                        companies={POKEMON_GRADING_COMPANIES}
                        value={pokemonForm.gradingCompany}
                        onChange={updatePokemonField('gradingCompany')}
                      />
                      <EditField label="Grade" value={pokemonForm.grade} onChange={updatePokemonField('grade')} extra={{ autoCapitalize: 'characters' }} />
                    </GradedToggle>

                    {/* Value & Notes */}
                    <Text style={editStyles.sectionHeader}>Value & Notes</Text>
                    <EditField label="Estimated Value ($)" value={pokemonForm.estimatedValue} onChange={updatePokemonField('estimatedValue')} extra={{ keyboardType: 'decimal-pad' }} />
                    <View style={editStyles.wrap}>
                      <Text style={editStyles.label}>Description</Text>
                      <TextInput
                        style={[editStyles.input, { height: 100, paddingTop: 12 }]}
                        value={pokemonForm.description}
                        onChangeText={updatePokemonField('description')}
                        placeholder="Description"
                        placeholderTextColor="#999"
                        multiline
                        numberOfLines={4}
                        textAlignVertical="top"
                      />
                    </View>
                  </>
                )
              ) : isTradingCardItem ? (
                tradingForm && (
                  <>
                    {/* Trading Card Details */}
                    <Text style={editStyles.sectionHeader}>Trading Card Details</Text>
                    <OptionWithOtherField
                      label="Card Game / Franchise"
                      options={TRADING_CARD_FRANCHISE_OPTIONS}
                      value={tradingForm.franchise}
                      onChange={updateTradingField('franchise')}
                      customPlaceholder="Specify franchise"
                    />
                    <EditField label="Card Name" value={tradingForm.cardName} onChange={updateTradingField('cardName')} />
                    <EditField label="Set" value={tradingForm.setName} onChange={updateTradingField('setName')} />
                    <EditField label="Card Number" value={tradingForm.cardNumber} onChange={updateTradingField('cardNumber')} />
                    <EditField label="Rarity" value={tradingForm.rarity} onChange={updateTradingField('rarity')} />
                    <EditField label="Language" value={tradingForm.language} onChange={updateTradingField('language')} />
                    <EditField
                      label="Edition / Variation (optional)"
                      value={tradingForm.edition}
                      onChange={updateTradingField('edition')}
                    />

                    {/* Grading */}
                    <Text style={editStyles.sectionHeader}>Grading</Text>
                    <GradedToggle graded={tradingGraded} onChange={changeTradingGraded}>
                      <GradingCompanyField
                        companies={TRADING_CARD_GRADING_COMPANIES}
                        value={tradingForm.gradingCompany}
                        onChange={updateTradingField('gradingCompany')}
                      />
                      <EditField label="Grade" value={tradingForm.grade} onChange={updateTradingField('grade')} extra={{ autoCapitalize: 'characters' }} />
                    </GradedToggle>

                    {/* Value & Notes */}
                    <Text style={editStyles.sectionHeader}>Value & Notes</Text>
                    <EditField label="Estimated Value ($)" value={tradingForm.estimatedValue} onChange={updateTradingField('estimatedValue')} extra={{ keyboardType: 'decimal-pad' }} />
                    <View style={editStyles.wrap}>
                      <Text style={editStyles.label}>Description</Text>
                      <TextInput
                        style={[editStyles.input, { height: 100, paddingTop: 12 }]}
                        value={tradingForm.description}
                        onChangeText={updateTradingField('description')}
                        placeholder="Description"
                        placeholderTextColor="#999"
                        multiline
                        numberOfLines={4}
                        textAlignVertical="top"
                      />
                    </View>
                  </>
                )
              ) : isComicBookItem ? (
                comicForm && (
                  <>
                    {/* Main Comic Information */}
                    <Text style={editStyles.sectionHeader}>Comic Details</Text>
                    <EditField label="Series / Title" value={comicForm.seriesTitle} onChange={updateComicField('seriesTitle')} />
                    <EditField label="Issue Number" value={comicForm.issueNumber} onChange={updateComicField('issueNumber')} />
                    <EditField label="Publisher" value={comicForm.publisher} onChange={updateComicField('publisher')} />
                    <EditField
                      label="Publication Year"
                      value={comicForm.publicationYear}
                      onChange={updateComicField('publicationYear')}
                      extra={{ keyboardType: 'number-pad', maxLength: 4 }}
                    />
                    <EditField label="Volume" value={comicForm.volume} onChange={updateComicField('volume')} />
                    <EditField label="Cover / Variant" value={comicForm.coverVariant} onChange={updateComicField('coverVariant')} />
                    <SelectField
                      label="Printing"
                      value={comicForm.printing || null}
                      options={COMIC_PRINTING_OPTIONS}
                      onChange={(v) => setComicFieldValue('printing', v)}
                    />

                    {/* Condition */}
                    <Text style={editStyles.sectionHeader}>Condition</Text>
                    <SelectField
                      label="Condition Type"
                      value={comicForm.conditionType === 'graded' ? 'Graded' : 'Raw'}
                      options={['Raw', 'Graded']}
                      onChange={(v) => setComicFieldValue('conditionType', v === 'Graded' ? 'graded' : 'raw')}
                    />
                    {comicForm.conditionType === 'raw' ? (
                      <SelectField
                        label="Condition"
                        value={comicForm.condition || null}
                        options={COMIC_RAW_CONDITION_OPTIONS}
                        onChange={(v) => setComicFieldValue('condition', v)}
                      />
                    ) : (
                      <>
                        <SelectField
                          label="Grading Company"
                          value={comicForm.gradingCompany || null}
                          options={COMIC_GRADING_COMPANY_OPTIONS}
                          onChange={(v) => setComicFieldValue('gradingCompany', v)}
                        />
                        <EditField label="Grade" value={comicForm.grade} onChange={updateComicField('grade')} extra={{ autoCapitalize: 'characters' }} />
                        <EditField label="Certification Number" value={comicForm.certificationNumber} onChange={updateComicField('certificationNumber')} />
                        <EditField label="Label Type" value={comicForm.labelType} onChange={updateComicField('labelType')} />
                        <EditField label="Page Quality" value={comicForm.pageQuality} onChange={updateComicField('pageQuality')} />
                      </>
                    )}

                    {/* Key Issue */}
                    <Text style={editStyles.sectionHeader}>Key Issue</Text>
                    <EditToggleRow
                      label="Key Issue"
                      sublabel="This issue has notable collector significance"
                      value={comicForm.isKeyIssue}
                      onValueChange={(v) => setComicFieldValue('isKeyIssue', v)}
                    />
                    {comicForm.isKeyIssue && (
                      <>
                        <MultiSelectField
                          label="Key Type"
                          values={comicForm.keyTypes}
                          options={COMIC_KEY_TYPE_OPTIONS}
                          onChange={(v) => setComicFieldValue('keyTypes', v)}
                        />
                        <View style={editStyles.wrap}>
                          <Text style={editStyles.label}>Key Description</Text>
                          <TextInput
                            style={[editStyles.input, { height: 80, paddingTop: 12 }]}
                            value={comicForm.keyDescription}
                            onChangeText={updateComicField('keyDescription')}
                            placeholder="e.g. First full appearance of Venom"
                            placeholderTextColor="#999"
                            multiline
                            numberOfLines={3}
                            textAlignVertical="top"
                          />
                        </View>
                      </>
                    )}

                    {/* Additional Details */}
                    <CollapsibleSection title="Additional Details">
                      <EditField label="Characters" value={comicForm.characters} onChange={updateComicField('characters')} />
                      <EditField label="Story Arc / Event" value={comicForm.storyArc} onChange={updateComicField('storyArc')} />
                      <EditField label="Writer" value={comicForm.writer} onChange={updateComicField('writer')} />
                      <EditField label="Interior Artist" value={comicForm.interiorArtist} onChange={updateComicField('interiorArtist')} />
                      <EditField label="Cover Artist" value={comicForm.coverArtist} onChange={updateComicField('coverArtist')} />
                      <SelectField
                        label="Edition"
                        value={comicForm.edition || null}
                        options={COMIC_EDITION_OPTIONS}
                        onChange={(v) => setComicFieldValue('edition', v)}
                      />
                      <EditField label="Variant Name" value={comicForm.variantName} onChange={updateComicField('variantName')} />
                      <EditField label="Variant Artist" value={comicForm.variantArtist} onChange={updateComicField('variantArtist')} />
                      <EditField label="Incentive Ratio" value={comicForm.incentiveRatio} onChange={updateComicField('incentiveRatio')} />
                      <EditField label="Retailer Exclusive" value={comicForm.retailerExclusive} onChange={updateComicField('retailerExclusive')} />
                      <SelectField
                        label="Special Cover / Finish"
                        value={comicForm.specialCoverFinish || null}
                        options={COMIC_SPECIAL_COVER_FINISH_OPTIONS}
                        onChange={(v) => setComicFieldValue('specialCoverFinish', v)}
                      />
                      <EditField label="Country / Market" value={comicForm.countryMarket} onChange={updateComicField('countryMarket')} />

                      <EditToggleRow
                        label="Signed"
                        sublabel="This copy has been autographed"
                        value={comicForm.isSigned}
                        onValueChange={(v) => setComicFieldValue('isSigned', v)}
                      />
                      {comicForm.isSigned && (
                        <>
                          <EditField label="Signed By" value={comicForm.signedBy} onChange={updateComicField('signedBy')} />
                          <EditField
                            label="Signature Authentication"
                            value={comicForm.signatureAuthentication}
                            onChange={updateComicField('signatureAuthentication')}
                          />
                        </>
                      )}

                      <EditToggleRow
                        label="Restored"
                        sublabel="This copy has undergone restoration work"
                        value={comicForm.isRestored}
                        onValueChange={(v) => setComicFieldValue('isRestored', v)}
                      />
                      {comicForm.isRestored && (
                        <View style={editStyles.wrap}>
                          <Text style={editStyles.label}>Restoration Notes</Text>
                          <TextInput
                            style={[editStyles.input, { height: 80, paddingTop: 12 }]}
                            value={comicForm.restorationNotes}
                            onChangeText={updateComicField('restorationNotes')}
                            placeholder="Restoration Notes"
                            placeholderTextColor="#999"
                            multiline
                            numberOfLines={3}
                            textAlignVertical="top"
                          />
                        </View>
                      )}
                    </CollapsibleSection>

                    {/* Value & Notes */}
                    <Text style={editStyles.sectionHeader}>Value & Notes</Text>
                    <EditField label="Estimated Value ($)" value={comicForm.estimatedValue} onChange={updateComicField('estimatedValue')} extra={{ keyboardType: 'decimal-pad' }} />
                    <View style={editStyles.wrap}>
                      <Text style={editStyles.label}>Description</Text>
                      <TextInput
                        style={[editStyles.input, { height: 100, paddingTop: 12 }]}
                        value={comicForm.description}
                        onChangeText={updateComicField('description')}
                        placeholder="Description"
                        placeholderTextColor="#999"
                        multiline
                        numberOfLines={4}
                        textAlignVertical="top"
                      />
                    </View>
                  </>
                )
              ) : isOtherItem ? (
                /* Other — the same form Add Item uses for the category.
                   Category itself is fixed and not shown as editable. */
                otherEntry && !otherDetailsFailed ? (
                  <otherEntry.Form value={otherForm} onChange={setOtherForm} />
                ) : (
                  <Text style={editStyles.label}>
                    This item&apos;s details couldn&apos;t be loaded. Go back and try again to edit them.
                  </Text>
                )
              ) : (
                <>
                  <Text style={editStyles.sectionHeader}>Card Details</Text>
                  <EditField label="Title" value={form.title} onChange={updateField('title')} />
                  <EditField label="Player" value={form.player} onChange={updateField('player')} />
                  <SelectField
                    label="Player Number"
                    value={form.playerNumber || null}
                    options={PLAYER_NUMBER_OPTIONS}
                    triggerWidth={PLAYER_NUMBER_FIELD_WIDTH}
                    menuMaxHeight={PLAYER_NUMBER_MENU_HEIGHT}
                    placeholder={PLAYER_NUMBER_NONE}
                    onChange={(option) => updateField('playerNumber')(playerNumberFromOption(option))}
                    scrollable
                  />
                  <EditField label="Team" value={form.team} onChange={updateField('team')} />
                  <EditField label="Year" value={form.year} onChange={updateField('year')} extra={{ keyboardType: 'number-pad', maxLength: 4 }} />

                  <Text style={editStyles.sectionHeader}>Card Info</Text>
                  <EditField label="Brand" value={form.brand} onChange={updateField('brand')} />
                  <GradedToggle graded={sportsGraded} onChange={changeSportsGraded}>
                    <GradingCompanyField
                      companies={SPORTS_CARD_GRADING_COMPANIES}
                      value={form.gradingCompany}
                      onChange={updateField('gradingCompany')}
                    />
                    <EditField label="Grade" value={form.grade} onChange={updateField('grade')} extra={{ autoCapitalize: 'characters' }} />
                  </GradedToggle>
                  <EditField label="Serial Number" value={form.serialNumber} onChange={updateField('serialNumber')} />

                  <Text style={editStyles.sectionHeader}>Value</Text>
                  <EditField label="Estimated Value ($)" value={form.estimatedValue} onChange={updateField('estimatedValue')} extra={{ keyboardType: 'decimal-pad' }} />

                  <Text style={editStyles.sectionHeader}>Notes</Text>
                  <View style={editStyles.wrap}>
                    <Text style={editStyles.label}>Description</Text>
                    <TextInput
                      style={[editStyles.input, { height: 100, paddingTop: 12 }]}
                      value={form.description}
                      onChangeText={updateField('description')}
                      placeholder="Description"
                      placeholderTextColor="#999"
                      multiline
                      numberOfLines={4}
                      textAlignVertical="top"
                    />
                  </View>
                </>
              )}

              {/* Private Item toggle — editItemIsPublic is the field that's
                  actually persisted (see handleSave's update above);
                  editItemIsPrivate is display-only. */}
              <View style={editStyles.toggleRow}>
                <View style={editStyles.toggleTextArea}>
                  <Text style={editStyles.toggleTitle}>
                    {editItemIsPrivate ? 'Private Item' : 'Public Item'}
                  </Text>
                  <Text style={editStyles.toggleHint}>
                    {editItemIsPrivate ? 'Only you can view this item.' : 'Anyone can view this item.'}
                  </Text>
                </View>
                <Switch
                  value={editItemIsPrivate}
                  onValueChange={(value) => setEditItemIsPublic(!value)}
                  trackColor={{ true: '#0a7ea4' }}
                />
              </View>

              {/* Move Item — Phase 1 (single item, no bulk/drag-drop). Opens
                  MoveItemModal's folder picker; that modal owns the actual
                  UPDATE + its own error/re-entrancy handling, this screen
                  only reacts to a confirmed move via handleItemMoved. */}
              <Text style={editStyles.sectionHeader}>Organization</Text>
              <TouchableOpacity
                style={editStyles.moveRow}
                onPress={() => setShowAddToCollections(true)}
                activeOpacity={0.7}
                testID="item-add-to-collections">
                <Text style={editStyles.moveRowLabel}>Add to Collections</Text>
                <IconSymbol name="chevron.right" size={16} color={PV2.textTertiary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={editStyles.moveRow}
                onPress={() => setShowMoveModal(true)}
                activeOpacity={0.7}>
                <Text style={editStyles.moveRowLabel}>Move to Another Folder</Text>
                <IconSymbol name="chevron.right" size={16} color={PV2.textTertiary} />
              </TouchableOpacity>

              {/* Delete Item — moved here from the normal Item Detail view
                  (Save/Cancel live in the header, not this form body, so
                  this is already well separated from them by scroll
                  distance alone; the top divider/spacing below adds a
                  further visual break from the privacy toggle above).
                  Reuses handleDelete unchanged — same confirmation Alert,
                  same DB/Storage cleanup, same navigation, same
                  reconciliation-on-error path as before. */}
              <View style={editStyles.deleteSection}>
                <TouchableOpacity style={styles.deleteButton} onPress={handleDelete} disabled={deleting}>
                  <Text style={styles.deleteText}>Delete Item</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : isTransferredOut ? (
            /* ── Transferred Out — one top-level conditional replacing the
                whole normal action area, rather than hiding many
                individual controls. No edit, register, relink, custody,
                transfer, or gallery-edit action exists in this branch at
                all — only the three explicitly allowed actions below. The
                item's own identity/description/metadata still render, as
                historical information. */
            <>
              <View style={styles.transferredOutBanner}>
                <Text style={styles.transferredOutTitle}>Transferred Out</Text>
                <Text style={styles.transferredOutBody}>This card is no longer in your collection.</Text>
                {transferredOutDateLabel && (
                  <Text style={styles.transferredOutDate}>Transferred on {transferredOutDateLabel}</Text>
                )}
              </View>

              <ItemIdentity title={identity.title} subtitleLines={identity.subtitleLines} />

              <ItemDescription description={item.description} />

              <ItemMetadataSection key={item.id} rows={metadataRows} />

              {isOwner && (
                <View style={styles.ownerActions}>
                  {BETA_FEATURES.registry && item.transferred_registered_card_id && (
                    <>
                      <TouchableOpacity
                        style={styles.transferredOutActionButton}
                        onPress={() =>
                          router.push({
                            pathname: '/registry/[id]',
                            params: { id: item.transferred_registered_card_id! },
                          })
                        }
                        activeOpacity={0.8}>
                        <Text style={styles.transferredOutActionText}>View Registry</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.transferredOutActionButton}
                        onPress={() =>
                          router.push({
                            pathname: '/registry-history/[id]',
                            params: { id: item.transferred_registered_card_id! },
                          })
                        }
                        activeOpacity={0.8}>
                        <Text style={styles.transferredOutActionText}>View Registry History</Text>
                      </TouchableOpacity>
                    </>
                  )}
                  <TouchableOpacity style={styles.deleteButton} onPress={handleDelete} disabled={deleting}>
                    <Text style={styles.deleteText}>Remove from Collection</Text>
                  </TouchableOpacity>
                </View>
              )}
            </>
          ) : (
            /* ── View Mode — the new permanent layout ── */
            // The information panel: rounded top corners, laid slightly
            // over the bottom of the image so they show against it.
            <View style={styles.infoPanel}>
              {reflectionImage?.uri ? (
                // The hero image, blurred and mirrored, fading into the
                // page colour (Apple Music–style). Same signed uri and
                // cacheKey as the hero: no second download.
                <ItemArtworkReflection
                  uri={reflectionImage.uri}
                  cacheKey={reflectionImage.cacheKey}
                  width={windowWidth}
                  radius={INFO_PANEL_RADIUS}
                />
              ) : (
                <>
                  {/* No image: the dark charcoal gradient, with a muted
                      teal/navy cast at the top, easing through a restrained
                      warm brown/plum into the page background. */}
                  <LinearGradient
                    pointerEvents="none"
                    colors={['#1E252B', '#141B23', '#16141A', PV2.bg]}
                    locations={[0, 0.35, 0.7, 1]}
                    style={styles.infoPanelGradient}
                  />
                  <LinearGradient
                    pointerEvents="none"
                    colors={['rgba(64,120,150,0.10)', 'rgba(0,0,0,0)', 'rgba(120,70,60,0.10)', 'rgba(0,0,0,0)']}
                    locations={[0, 0.4, 0.75, 1]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.infoPanelGradient}
                  />
                </>
              )}
              {/* Illuminated cyan → blue → violet outline along the
                  rounded top, fading down the sides. */}
              <ItemPanelGlowBorder width={windowWidth} radius={INFO_PANEL_RADIUS} />
              {/* Gold foil badge while the item holds one of its owner's
                  Grails slots (entry_type 'item'). Decorative. */}
              {showGrailBadge && (
                <Image
                  source={GRAILS_BADGE}
                  style={[styles.grailBadge, { width: grailBadgeSize, height: grailBadgeSize }]}
                  contentFit="contain"
                  pointerEvents="none"
                  accessibilityRole="image"
                  accessibilityLabel="In Grails"
                />
              )}
              {/* Comment / Like / Tag / Share are on the image (engagement
                  rail above); this keeps only the CacheCase ID button. */}
              <ItemActionBar onPressCacheCaseId={BETA_FEATURES.registry ? handleCacheCaseIdPress : undefined} />

              <ItemIdentity
                title={identity.title}
                subtitleLines={identity.subtitleLines}
                trailingInset={showGrailBadge ? grailBadgeSize - 8 : 0}
              />

              <ItemDescription description={item.description} />

              {/* Featured In — the collection path this item lives in, each
                  level linking to that collection — sits beside Estimated
                  Value. Not shown for transferred-out items (separate
                  branch above): they're no longer in it. */}
              <ItemMetadataSection
                key={item.id}
                rows={metadataRows}
                featuredIn={<ItemFeaturedIn folderId={item.folder_id} otherFolderIds={collectionIds ?? []} />}
              />

              {/* Collector card — non-owners only (edit mode is gated to
                  isOwner above). Same rounded card as the metadata cells;
                  the row above the image is the compact identity, this adds
                  the display name. */}
              {!isOwner && ownerProfile && (
                <TouchableOpacity
                  style={[infoCardStyles.card, styles.ownerCard]}
                  onPress={() =>
                    router.push({
                      pathname: '/user/[username]',
                      params: { username: ownerProfile.username },
                    })
                  }
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`Collector, ${ownerProfile.display_name || ownerProfile.username}, @${ownerProfile.username}`}>
                  <Text style={infoCardStyles.label}>Collector</Text>
                  <View style={styles.ownerRow}>
                    <View style={styles.ownerAvatar}>
                      {ownerProfile.avatar_url ? (
                        <Image
                          source={{ uri: ownerProfile.avatar_url }}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          transition={200}
                        />
                      ) : (
                        <View style={[StyleSheet.absoluteFill, styles.ownerAvatarPlaceholder]}>
                          <Text style={styles.ownerAvatarInitial}>
                            {(ownerProfile.display_name || ownerProfile.username).charAt(0).toUpperCase()}
                          </Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.ownerText}>
                      <Text style={styles.ownerName} numberOfLines={1}>
                        {ownerProfile.display_name || ownerProfile.username}
                      </Text>
                      <Text style={styles.ownerUsername} numberOfLines={1}>
                        @{ownerProfile.username}
                      </Text>
                    </View>
                    <IconSymbol name="chevron.right" size={14} color={PV2.textTertiary} />
                  </View>
                </TouchableOpacity>
              )}

              <RelatedItemsGrid />

              {isOwner && (
                <View style={styles.ownerActions}>
                  {/* Registry remains sports-card-only (Phase 2 of
                      multi-collectible-type support) — this owner-only
                      register action, the only path that ever calls
                      register_card()/populates registry snapshot fields, is
                      hidden entirely for every other item_type. The
                      read-only CacheCase ID button in ItemActionBar above
                      stays visible for every type (registeredCard is simply
                      always null for a non-sports-card item, so it already
                      shows "Not Registered" harmlessly with no RPC call). */}
                  {/* Release scope: hidden while the Registry is excluded
                      (lib/beta-features.ts); registration logic unchanged. */}
                  {BETA_FEATURES.registry && item.item_type === 'sports_card' &&
                    (registryLoading ? (
                      <View style={styles.registryLoadingWrap}>
                        <ActivityIndicator size="small" color={PV2.textTertiary} />
                      </View>
                    ) : registeredCard ? null : (
                      <TouchableOpacity
                        style={styles.registerButton}
                        onPress={handleRegisterPress}
                        disabled={registering}
                        activeOpacity={0.8}>
                        {registering ? (
                          <>
                            <ActivityIndicator color="#fff" />
                            <Text style={styles.registerButtonText}>Registering…</Text>
                          </>
                        ) : (
                          <>
                            <Text style={styles.registerButtonText}>Register with CacheCase</Text>
                            <Text style={styles.registerButtonSubtext}>
                              Create a permanent CacheCase identity and provenance record for this physical card.
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    ))}

                  {(() => {
                    const inGrails = isInGrails(item.id);
                    // All 9 full and this item isn't one of them: offer to
                    // swap it into a chosen slot (was a disabled "Grails
                    // Full"). Already a Grail keeps Remove; otherwise Add.
                    const replaceMode = !inGrails && isFull;
                    return (
                      <TouchableOpacity
                        style={[styles.grailsButton, inGrails && styles.grailsButtonRemove]}
                        onPress={replaceMode ? () => setReplaceGrailOpen(true) : handleGrailsToggle}
                        disabled={grailsLoading || grailsRemoving}
                        activeOpacity={0.8}>
                        {grailsLoading ? (
                          <ActivityIndicator color={inGrails ? '#C9952C' : '#fff'} />
                        ) : (
                          <Text style={[styles.grailsText, inGrails && styles.grailsTextRemove]}>
                            {inGrails ? 'Remove from Grails' : replaceMode ? 'Replace a Grail' : 'Add to Grails'}
                          </Text>
                        )}
                      </TouchableOpacity>
                    );
                  })()}
                </View>
              )}
            </View>
          )}

          {/* Open dropdowns draw here — part of the scrolling page. */}
          <AnchoredMenuLayer />
        </Animated.ScrollView>
      </KeyboardAvoidingView>

      {isOwner && (
        <MoveItemModal
          mode="single"
          visible={showMoveModal}
          item={item}
          sourceFolderId={moveSourceFolderId}
          currentUserId={currentUserId}
          onClose={() => setShowMoveModal(false)}
          onMoved={handleItemMoved}
        />
      )}

      {isOwner && item && (
        <AddToCollectionsModal
          visible={showAddToCollections}
          currentUserId={currentUserId}
          items={[{ id: item.id, is_public: item.is_public, folder_id: item.folder_id }]}
          alreadyInFolderIds={collectionIds ?? [item.folder_id]}
          onClose={() => setShowAddToCollections(false)}
          onAdded={handleAddedToCollections}
        />
      )}

      {isOwner && currentUserId && (
        <ReplaceGrailSheet
          visible={replaceGrailOpen}
          userId={currentUserId}
          itemLabel={identity.title ? `“${identity.title}”` : 'this item'}
          onClose={() => setReplaceGrailOpen(false)}
          onReplace={(expected) => replaceGrail(item.id, expected)}
        />
      )}

      {photoQueue.length > 0 && (
        <PhotoAdjuster
          uri={photoQueue[queueIndex].uri}
          imageWidth={photoQueue[queueIndex].width}
          imageHeight={photoQueue[queueIndex].height}
          progressLabel={photoQueue.length > 1 ? `Photo ${queueIndex + 1} of ${photoQueue.length}` : undefined}
          onUse={handleQueuedPhotoAdjusted}
          onSkip={photoQueue.length > 1 ? handleQueuedPhotoSkipped : undefined}
          onCancel={handleQueueCancelled}
        />
      )}

      {taggingAvailable ? (
        <CollectorTagSheet
          visible={tagSheetVisible}
          onClose={() => setTagSheetVisible(false)}
          target={{ kind: 'item', id }}
          ownerId={item.user_id}
          ownerUsername={ownerProfile?.username ?? null}
          contentTitle={identity.title}
        />
      ) : null}

      <ItemCommentsSheet
        visible={itemCommentsVisible}
        onClose={() => {
          setItemCommentsVisible(false);
          refreshItemCommentCount();
        }}
        itemId={id}
        itemTitle={item.title || 'Card'}
        currentUserId={currentUserId}
      />

      {/* Share to DM pre-check — see dmShareKnownBlocked above. */}
      <ShareSheet
        visible={shareSheetVisible}
        onClose={() => setShareSheetVisible(false)}
        heading="Share Item"
        imageUri={carouselImages[0]?.uri}
        title={identity.title}
        subtitle={identity.subtitleLines.filter(Boolean).join(' · ') || null}
        feed={{ kind: 'available', subtitle: 'Post with this item.', onPress: handleShareToFeed }}
        dm={
          dmShareKnownBlocked
            ? {
                kind: 'blocked',
                subtitle: 'Make this item public to share',
                noticeTitle: 'This item must be public before it can be shared in DM.',
                noticeText: 'Change the item’s visibility and try again.',
                ...(isOwner && !isTransferredOut ? { fixLabel: 'Edit Item', onFix: enterEdit } : {}),
              }
            : { kind: 'available', subtitle: 'Send to user', onPress: handleSendInDM }
        }
        onShareElsewhere={handleShareOutside}
      />

      <SendItemDmSheet
        visible={sendDmVisible}
        onClose={() => setSendDmVisible(false)}
        onViewConversation={handleViewSentConversation}
        itemId={item.id}
        imageUri={carouselImages[0]?.uri}
        title={identity.title}
        subtitleLines={identity.subtitleLines}
      />
    </AnchoredMenuHost>
  );
}

const editStyles = StyleSheet.create({
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.40)',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: 8,
    marginBottom: 12,
  },
  wrap: {
    marginBottom: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.50)',
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: PV2.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    backgroundColor: PV2.collectorPanelBg,
    color: PV2.textPrimary,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 10,
    padding: 16,
    marginTop: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  toggleTextArea: {
    flex: 1,
    marginRight: 12,
  },
  toggleTitle: {
    fontSize: 15,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  toggleHint: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.50)',
    marginTop: 2,
  },
  moveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PV2.collectorPanelBg,
    borderWidth: 1,
    borderColor: PV2.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  moveRowLabel: {
    fontSize: 15,
    color: PV2.textPrimary,
  },
  // Visually separates the destructive Delete Item action (below) from the
  // normal editable controls above it (fields, then the privacy toggle) —
  // same top-divider convention as the view-mode ownerActions section.
  deleteSection: {
    marginTop: 28,
    paddingTop: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
});

// assets/images/grails-badge.png — the Grails artwork (192px, transparent).
const GRAILS_BADGE = require('@/assets/images/grails-badge.png');

const INFO_PANEL_RADIUS = 30;
const INFO_PANEL_OVERLAP = 28;
const INFO_PANEL_GRADIENT_HEIGHT = 720;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PV2.bg,
  },
  // View mode's information panel: the page background with rounded top
  // corners, overlapping the image's bottom edge by INFO_PANEL_OVERLAP
  // (drawn after the image, so it sits on top of it).
  infoPanel: {
    marginTop: -INFO_PANEL_OVERLAP,
    paddingTop: 8,
    backgroundColor: PV2.bg,
    borderTopLeftRadius: INFO_PANEL_RADIUS,
    borderTopRightRadius: INFO_PANEL_RADIUS,
  },
  // The panel's gradient covers its upper part (title, cells, collector)
  // and ends in the page color, so a long page below it continues
  // seamlessly.
  infoPanelGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: INFO_PANEL_GRADIENT_HEIGHT,
    borderTopLeftRadius: INFO_PANEL_RADIUS,
    borderTopRightRadius: INFO_PANEL_RADIUS,
  },
  // Top-right of the information panel, inside its rounded corner.
  grailBadge: {
    position: 'absolute',
    top: 6,
    right: 12,
  },
  railAboveInfoPanel: {
    marginBottom: INFO_PANEL_OVERLAP,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PV2.bg,
  },
  errorText: {
    fontSize: 16,
    color: PV2.textSecondary,
  },
  headerBtn: {
    paddingHorizontal: 4,
  },
  headerBtnText: {
    color: '#0a7ea4',
    fontSize: 16,
    fontWeight: '600',
  },
  cancelBtnText: {
    color: '#687076',
  },
  scroll: {
    flex: 1,
    backgroundColor: PV2.bg,
  },
  content: {
    paddingBottom: 48,
  },
  // Collector card — full width under the metadata grid.
  ownerCard: {
    marginTop: 10,
    marginHorizontal: 20,
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  ownerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#2A2A2A',
  },
  ownerAvatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarInitial: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  ownerText: {
    flex: 1,
    minWidth: 0,
  },
  ownerName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  ownerUsername: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.55)',
  },
  // Owner-only management actions — kept at the very bottom, out of the
  // primary browsing flow, per the "understated" design direction.
  ownerActions: {
    marginTop: 32,
    paddingHorizontal: 20,
    gap: 12,
  },
  registryLoadingWrap: {
  minHeight: 104,
  paddingVertical: 18,
  alignItems: 'center',
  justifyContent: 'center',
},
registerButton: {
  backgroundColor: '#A08CDC',
  borderRadius: 12,
  paddingVertical: 15,
  paddingHorizontal: 18,
  alignItems: 'center',
  gap: 5,
},
registerButtonText: {
  color: '#fff',
  fontSize: 16,
  fontWeight: '700',
},
registerButtonSubtext: {
  color: 'rgba(255,255,255,0.82)',
  fontSize: 12,
  textAlign: 'center',
  lineHeight: 17,
  maxWidth: 290,
},
registryStatusCard: {
  borderRadius: 12,
  borderWidth: 1,
  borderColor: 'rgba(160,140,220,0.38)',
  backgroundColor: 'rgba(160,140,220,0.10)',
  paddingVertical: 16,
  paddingHorizontal: 18,
  alignItems: 'center',
  gap: 9,
},
registryStatusRow: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 7,
},
registryStatusDot: {
  width: 8,
  height: 8,
  borderRadius: 4,
  backgroundColor: '#34C759',
},
registryStatusText: {
  color: 'rgba(255,255,255,0.86)',
  fontSize: 13,
  fontWeight: '700',
  letterSpacing: 0.3,
  textTransform: 'uppercase',
},
registryCcId: {
  color: '#fff',
  fontSize: 20,
  fontWeight: '800',
  letterSpacing: 1.2,
},
registryViewButton: {
  marginTop: 5,
  minHeight: 40,
  paddingVertical: 10,
  paddingHorizontal: 20,
  borderRadius: 20,
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.24)',
  backgroundColor: 'rgba(255,255,255,0.07)',
  alignItems: 'center',
  justifyContent: 'center',
},
registryViewButtonText: {
  color: '#fff',
  fontSize: 14,
  fontWeight: '700',
},
  grailsButton: {
    backgroundColor: '#0a7ea4',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  grailsButtonRemove: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#C9952C',
  },
  grailsText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  grailsTextRemove: {
    color: '#C9952C',
  },
  deleteButton: {
    borderWidth: 1,
    borderColor: '#FF3B30',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  deleteText: {
    color: '#FF3B30',
    fontSize: 16,
    fontWeight: '600',
  },
  transferredOutBanner: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PV2.collectorPanelBorder,
    backgroundColor: PV2.collectorPanelBg,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  transferredOutTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PV2.accent,
  },
  transferredOutBody: {
    marginTop: 4,
    fontSize: 13,
    color: PV2.textSecondary,
  },
  transferredOutDate: {
    marginTop: 8,
    fontSize: 12,
    color: PV2.textTertiary,
  },
  transferredOutActionButton: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PV2.border,
    backgroundColor: PV2.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transferredOutActionText: {
    color: PV2.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  editSection: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 24,
  },
});

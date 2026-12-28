import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { LinearGradient } from 'expo-linear-gradient';

import { getProfileBannerAccent, type ProfileBannerVariant } from './profile-banner-variants';
import { PV2 } from './profile-v2-theme';

// Profile V3's shared top-shell sections. 'cachecase' and 'transfer' are the
// OLD ProfileV2Selector carousel's values (components/profile-v2/profile-v2-
// selector.tsx) — kept here, not deleted, so the profile-v2-screen.tsx
// content branches that still key off them keep type-checking and keep
// working; the new tab row below just never sets state to either of them,
// same as it already can't reach Discover/Messages-style hidden tabs
// elsewhere in this app. 'items' and 'tagged' are new: this piece only
// wires them up as selectable states — see profile-v2-screen.tsx for each
// one's actual content (ProfileV2ItemsGrid and ProfileV2Tagged
// respectively). 'tagged' keeps its "Tagged" label here even though its
// content is the viewer's own bookmarks (saved_cards / saved_folders), not
// collector tags — this file only owns the tab strip, not what renders
// below it. Bookmarks are private, so the pill exists only on your own
// profile (showTagged).
export type ProfileV2Section = 'posts' | 'collections' | 'items' | 'tagged' | 'cachecase' | 'transfer';

// Every label fits its pill at full size on the narrowest supported width
// (375pt: four ~80pt pills; "Collections", the longest, is ~64pt at 12pt
// bold). A larger Dynamic Type size or a narrower screen shrinks a label
// slightly to fit — never clips it or widens one pill over the others.
const LABEL_MIN_FONT_SCALE = 0.8;

// Display (and screen-reader) order. Collections is first and is the
// default tab (profile-v2-screen.tsx `section`).
const TABS: { section: ProfileV2Section; label: string }[] = [
  { section: 'collections', label: 'Collections' },
  { section: 'items', label: 'Items' },
  { section: 'posts', label: 'Posts' },
  { section: 'tagged', label: 'Tagged' },
];

const TAB_HEIGHT = 34;
// Themed outline: the profile's banner gradient drawn as a thin stroke
// around each pill. 1dp — the same width as the plain border it replaces,
// so the pill's interior, label position and overall size are unchanged —
// and far thinner than the identity card's 4dp frame, so it reads as a
// supporting accent, not four more banners.
const STROKE_WIDTH = 1;
// Active pill gets the full-strength stroke; inactive pills the same colors
// subdued. Active state is still carried mainly by the existing fill/label
// treatment — this only reinforces it.
const ACTIVE_STROKE_OPACITY = 1;
const INACTIVE_STROKE_OPACITY = 0.5;

type Props = {
  active: ProfileV2Section;
  onChange: (section: ProfileV2Section) => void;
  // Whether the Tagged pill exists at all — your own profile only (it lists
  // your private bookmarks). false: three pills share the row evenly.
  showTagged: boolean;
  // The profile OWNER's banner (profiles.banner_variant), so a visitor sees
  // the owner's theme. null = legacy neon, same as the identity card.
  bannerVariant: ProfileBannerVariant | null;
  // Long-pressing the Collection pill — the Add menu on your own profile,
  // Search Collections on someone else's (see profile-v2-screen.tsx). Only
  // while Collection is already the active tab; from Posts/Items/Tagged a
  // long-press does nothing at all. Omitted = tap-only.
  onCollectionLongPress?: () => void;
  // Screen-reader hint for that long-press (it differs by context).
  collectionLongPressHint?: string;
  // Long-pressing the Posts pill — the Create Post menu, own profile only
  // (see profile-v2-screen.tsx). Same rule: only while Posts is already the
  // active tab. Omitted (a visitor) = tap-only.
  onPostsLongPress?: () => void;
  postsLongPressHint?: string;
  // Long-pressing the Items pill — Search Items, owner and visitor alike.
  // Same rule: only while Items is already the active tab.
  onItemsLongPress?: () => void;
  itemsLongPressHint?: string;
  // Long-pressing the Tagged pill — Search Tagged Items on your own profile.
  // Same rule: only while Tagged is already the active tab.
  onTaggedLongPress?: () => void;
  taggedLongPressHint?: string;
};

// Hold time on a pill before its long-press action fires.
const LONG_PRESS_MS = 400;

// Evenly-spaced pill tabs (four on your own profile, three — no Tagged — on
// anyone else's) directly under ProfileV2IdentityCard —
// replaces the old snap-to-center carousel (ProfileV2Selector) for Profile
// V3's shared shell. Static row, no scroll/animation: tapping a pill just
// sets `active` directly.
export function ProfileV2TabRow({
  active,
  onChange,
  showTagged,
  bannerVariant,
  onCollectionLongPress,
  collectionLongPressHint,
  onPostsLongPress,
  postsLongPressHint,
  onItemsLongPress,
  itemsLongPressHint,
  onTaggedLongPress,
  taggedLongPressHint,
}: Props) {
  const accent = getProfileBannerAccent(bannerVariant);
  // Pills with a long-press action.
  const longPresses: Partial<Record<ProfileV2Section, { action?: () => void; hint?: string }>> = {
    posts: { action: onPostsLongPress, hint: postsLongPressHint },
    collections: { action: onCollectionLongPress, hint: collectionLongPressHint },
    items: { action: onItemsLongPress, hint: itemsLongPressHint },
    tagged: { action: onTaggedLongPress, hint: taggedLongPressHint },
  };

  return (
    <View style={styles.row}>
      {TABS.filter((tab) => showTagged || tab.section !== 'tagged').map((tab) => {
        const selected = tab.section === active;
        // Keyed off `active` itself (never a separate, possibly stale flag).
        // Selected: the pill's long-press action. Not selected: a no-op
        // that's still attached — without any onLongPress, releasing a long
        // hold fires onPress and would switch tabs; with one, a fired
        // long-press swallows the release. So from another tab a long-press
        // opens nothing and changes nothing, while a normal tap still
        // switches tabs.
        const longPress = longPresses[tab.section];
        const longPressEnabled = !!longPress?.action;
        const onLongPress = longPressEnabled ? (selected ? longPress!.action : () => {}) : undefined;
        return (
          <TouchableOpacity
            key={tab.section}
            testID={`profile-v3-tab-${tab.section}`}
            style={styles.pill}
            onPress={() => onChange(tab.section)}
            onLongPress={onLongPress}
            delayLongPress={onLongPress ? LONG_PRESS_MS : undefined}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityHint={longPressEnabled && selected ? longPress!.hint : undefined}>
            {/* Stroke = gradient filling the pill, covered by the opaque
                surface inset STROKE_WIDTH on every side. */}
            <LinearGradient
              colors={accent.colors}
              locations={accent.locations}
              start={accent.start}
              end={accent.end}
              style={[
                styles.stroke,
                { opacity: selected ? ACTIVE_STROKE_OPACITY : INACTIVE_STROKE_OPACITY },
              ]}
            />
            <View style={styles.surface}>
              <View style={[StyleSheet.absoluteFill, selected ? styles.fillSelected : styles.fill]} />
            </View>
            <Text
              style={[styles.label, selected && styles.labelSelected]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={LABEL_MIN_FONT_SCALE}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // Same 16px horizontal inset as ProfileV2IdentityCard's own marginHorizontal
  // — keeps the row's outer edges aligned with the card above it.
  // marginTop trimmed 10 → 4 → 2 (default-load-fold pass, then a further
  // nudge) — combined with ProfileV2HeroCanvas's own gridStage.paddingBottom
  // (4) that's a 6px Grails→tab-row gap profile-v2-screen.tsx's
  // TAB_CONTENT_TOP_GAP still matches on the tab row's other side.
  row: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 2,
  },
  pill: {
    flex: 1,
    height: TAB_HEIGHT,
    borderRadius: TAB_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stroke: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: TAB_HEIGHT / 2,
  },
  // Opaque PV2.bg backing (what used to show through the selected pill's
  // translucent fill — the sticky row behind it is PV2.bg), so the fills
  // below look exactly as before and the gradient only shows as the stroke.
  surface: {
    position: 'absolute',
    top: STROKE_WIDTH,
    right: STROKE_WIDTH,
    bottom: STROKE_WIDTH,
    left: STROKE_WIDTH,
    borderRadius: TAB_HEIGHT / 2 - STROKE_WIDTH,
    overflow: 'hidden',
    backgroundColor: PV2.bg,
  },
  fill: {
    backgroundColor: PV2.panel,
  },
  fillSelected: {
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  label: {
    color: PV2.textTertiary,
    fontSize: 12,
    fontWeight: '600',
    // Keeps a long label off the pill's rounded ends.
    paddingHorizontal: 6,
  },
  labelSelected: {
    color: PV2.textPrimary,
    fontWeight: '700',
  },
});

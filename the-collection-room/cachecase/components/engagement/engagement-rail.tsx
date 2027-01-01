import type { ComponentProps } from 'react';
import { type StyleProp, StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';

// Vertical engagement rail laid over a hero image's right edge — Collection
// Detail (cover and gallery heroes) and Item Detail. Each screen passes its
// own existing handlers and counts; this only lays them out.
//
// Order is fixed: Like, Comments, Favorite, Tag, Share. An action whose
// handler is missing is left out (e.g. no Tag for a signed-out viewer; only
// the owner gets Favorite, and the owner has no Tag). A count shows
// under an icon only when the screen has a real number for it — never a
// placeholder.

type IconName = ComponentProps<typeof IconSymbol>['name'];

export type EngagementRailAction = {
  key: 'like' | 'comments' | 'favorite' | 'tag' | 'share';
  onPress?: () => void;
  // Selected state (liked / favorited / tagged): the icon turns its accent color.
  selected?: boolean;
  disabled?: boolean;
  count?: number | null;
  accessibilityLabel: string;
  testID?: string;
};

// Solid glyphs throughout (TikTok-style): white when idle, the accent color
// when selected (liked / tagged), so the state reads by color, not outline.
// Favorite: a solid white star like the others, solid gold (the metadata
// cells' gold) when the item is a Favorite.
const ICONS: Record<EngagementRailAction['key'], IconName> = {
  like: 'heart.fill',
  comments: 'ellipsis.bubble.fill',
  favorite: 'star.fill',
  tag: 'tag.fill',
  share: 'arrowshape.turn.up.right.fill',
};
// Item Detail's METADATA_GOLD (components/item-detail/item-metadata-section.tsx).
const FAVORITE_GOLD = '#E3BF6B';
const ICON_SIZE = 30;
const ORDER: EngagementRailAction['key'][] = ['like', 'comments', 'favorite', 'tag', 'share'];

export function EngagementRail({ actions, style }: { actions: EngagementRailAction[]; style?: StyleProp<ViewStyle> }) {
  const byKey = new Map(actions.map((a) => [a.key, a]));
  return (
    <View style={[styles.rail, style]}>
      {ORDER.map((key) => {
        const action = byKey.get(key);
        if (!action?.onPress) return null;
        const hasCount = typeof action.count === 'number';
        return (
          <TouchableOpacity
            key={key}
            style={styles.action}
            onPress={action.onPress}
            disabled={action.disabled}
            activeOpacity={0.7}
            hitSlop={{ left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={
              hasCount ? `${action.accessibilityLabel}, ${action.count}` : action.accessibilityLabel
            }
            accessibilityState={{ selected: action.selected, disabled: action.disabled }}
            testID={action.testID}>
            {/* Dark backing drawn from the glyph itself (iOS shapes a shadow
                to its content): a wide soft halo that lifts the white shape
                off bright images and all but vanishes on dark ones, plus a
                tight shadow that keeps its edge crisp. No panel shape. */}
            <View style={styles.halo}>
              <View style={styles.iconShadow}>
                <IconSymbol
                  name={ICONS[key]}
                  size={ICON_SIZE}
                  weight="semibold"
                  color={action.selected ? (key === 'favorite' ? FAVORITE_GOLD : PV2.accent) : '#FFFFFF'}
                />
              </View>
            </View>
            {hasCount && (
              <View style={styles.halo}>
                <Text style={styles.count}>{action.count}</Text>
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { alignItems: 'center', gap: 8 },
  // 44pt wide touch target; height follows icon + count.
  action: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingVertical: 2 },
  halo: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 7,
  },
  iconShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.45,
    shadowRadius: 2.5,
  },
  count: {
    marginTop: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
});

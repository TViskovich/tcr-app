import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';

import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { type GridCell, metadataCells, pairCells } from '@/lib/metadata-grid';

export type MetadataRow = {
  label: string;
  value: string | null | undefined;
  // Pill beside the value (sports cards' "#23" player number).
  badge?: string | null;
};

type Props = {
  rows: MetadataRow[];
  // Item Detail's Featured In cell, shown beside Estimated Value in one row.
  featuredIn?: ReactNode;
};

// Muted gold for real year/value figures (a lighter cousin of the Grails
// control's #C9952C, so it reads on the dark cells).
export const METADATA_GOLD = '#E3BF6B';
// Restrained coral for a sports card's Team value (same for every team).
export const METADATA_CORAL = '#E88A9B';
// Below this width the Featured In / Estimated Value pair stacks.
const PAIR_MIN_WIDTH = 360;

// Rounded metadata cells in a two-column grid. The rows come from the item
// type's own builder (only fields that type supports, in its order);
// lib/metadata-grid.ts decides which show and how they pair: the type's key
// fields and Estimated Value always show ("Not specified" when empty),
// other fields only when filled; long values and Estimated Value take the
// full width. Estimated Value sits beside Featured In (equal halves; the
// shorter one stretches to match). Filled rows past the main grid sit
// behind "Additional Details", collapsed on mount — callers key this by
// item id, so opening a different item always starts collapsed.
export function ItemMetadataSection({ rows, featuredIn }: Props) {
  const [expanded, setExpanded] = useState(false);
  const { width } = useWindowDimensions();
  // One chevron that turns over: down when collapsed, up when expanded.
  const chevronTurn = useSharedValue(0);
  useEffect(() => {
    chevronTurn.value = withTiming(expanded ? 1 : 0, { duration: 200 });
  }, [expanded, chevronTurn]);
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronTurn.value * 180}deg` }],
  }));
  const { primary, additional, estimatedValue } = metadataCells(rows);
  if (primary.length === 0 && !estimatedValue && !featuredIn) return null;

  // Labels keep to one line in the main grid; Additional Details' longer
  // labels ("Signature Authentication") may take two.
  const renderCell = (cell: GridCell, extra?: ViewStyle, labelLines = 1) => (
    <View
      key={cell.label}
      style={[infoCardStyles.card, styles.cell, extra]}
      accessible
      accessibilityLabel={`${cell.label}, ${cell.value}${cell.badge ? `, ${cell.badge}` : ''}`}>
      <Text style={infoCardStyles.label} numberOfLines={labelLines}>
        {cell.label}
      </Text>
      {/* Wraps rather than truncating, so long values (key descriptions,
          character lists) stay fully readable. A pill is laid inline right
          after the value's last word (a no-break space ties them), so a
          long name wraps at full size with the pill still beside it. */}
      <Text
        style={[
          styles.value,
          cell.accent === 'gold' && styles.valueGold,
          cell.accent === 'coral' && styles.valueCoral,
        ]}>
        {cell.value}
        {cell.badge ? (
          <>
            {'\u00A0\u00A0'}
            <View style={styles.pill}>
              <Text style={styles.pillText}>{cell.badge}</Text>
            </View>
          </>
        ) : null}
      </Text>
    </View>
  );

  const renderGrid = (cells: GridCell[], labelLines = 1) =>
    pairCells(cells).map((line) => (
      <View key={line.map((cell) => cell.label).join('|')} style={styles.line}>
        {line.map((cell) => renderCell(cell, undefined, labelLines))}
      </View>
    ));

  return (
    <View style={styles.wrap}>
      {renderGrid(primary)}

      {(featuredIn || estimatedValue) && (
        <View style={width < PAIR_MIN_WIDTH ? styles.stack : styles.line}>
          {/* Both halves get the same padding-free wrapper, so flex splits
              the row evenly (a padded child would start wider). */}
          {featuredIn ? <View style={styles.cell}>{featuredIn}</View> : null}
          {estimatedValue && (
            <View style={styles.cell}>{renderCell(estimatedValue, styles.fill)}</View>
          )}
        </View>
      )}

      {additional.length > 0 && (
        <>
          {/* Full-width row in the cells' own styling. The details open
              below it, so the page grows downward and the row stays put. */}
          <Pressable
            style={({ pressed }) => [infoCardStyles.card, styles.toggleRow, pressed && styles.togglePressed]}
            onPress={() => setExpanded((open) => !open)}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel="Additional Details"
            accessibilityHint={expanded ? 'Hides the extra details' : 'Shows the extra details'}>
            <Text style={styles.toggleText}>Additional Details</Text>
            <Animated.View style={chevronStyle}>
              <IconSymbol name="chevron.down" size={15} color="rgba(255,255,255,0.72)" />
            </Animated.View>
          </Pressable>
          {expanded && (
            <Animated.View style={styles.additional} entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)}>
              {renderGrid(additional, 2)}
            </Animated.View>
          )}
        </>
      )}
    </View>
  );
}

// Shared by Item Detail's other information cards (collector, Featured In)
// so they read as one set with the metadata cells.
// Near-black interiors with a visible fine gray border, set off from the
// information panel's lighter gradient behind them.
export const infoCardStyles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(6,7,10,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.13)',
    borderRadius: 18,
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.58)',
    marginBottom: 4,
  },
});

const GRID_GAP = 10;

const styles = StyleSheet.create({
  wrap: {
    marginTop: 18,
    paddingHorizontal: 20,
    gap: GRID_GAP,
  },
  // Equal-height cells in a line (stretch), two per line or one wide.
  line: {
    flexDirection: 'row',
    gap: GRID_GAP,
  },
  cell: {
    flex: 1,
    minWidth: 0,
  },
  stack: {
    gap: GRID_GAP,
  },
  fill: {
    flex: 1,
  },
  value: {
    fontSize: 17,
    fontWeight: '700',
    color: PV2.textPrimary,
  },
  valueGold: {
    color: METADATA_GOLD,
  },
  valueCoral: {
    color: METADATA_CORAL,
  },
  // Light silver pill, dark text (the reference's "#23").
  // Inline views sit on the text baseline; the nudge centers the pill on
  // the name's capitals.
  pill: {
    transform: [{ translateY: 3 }],
    backgroundColor: '#DADDE2',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#15171B',
  },
  additional: {
    gap: GRID_GAP,
  },
  // At least 48pt tall: a comfortable touch target.
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
  },
  togglePressed: {
    opacity: 0.7,
  },
  toggleText: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
});

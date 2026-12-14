import { useState, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { CB, CB_GRID_GAP, CB_GUTTER } from './cachebooth-theme';

type Props<T> = {
  items: T[];
  // How many items share one page (1 for Selling/Chat Room, 2 for Bulletin).
  perPage?: number;
  keyOf: (item: T) => string;
  renderItem: (item: T, width: number) => ReactNode;
  accessibilityLabel?: string;
};

// Horizontal, page-snapping carousel with pagination dots underneath.
// Pages are one screen-gutter-inset wide; items within a page split it evenly.
export function PagedCarousel<T>({ items, perPage = 1, keyOf, renderItem, accessibilityLabel }: Props<T>) {
  const { width } = useWindowDimensions();
  const pageWidth = width - CB_GUTTER * 2;
  const interval = pageWidth + CB_GRID_GAP;
  const itemWidth = Math.floor((pageWidth - CB_GRID_GAP * (perPage - 1)) / perPage);
  const pageCount = Math.max(1, Math.ceil(items.length / perPage));
  const [page, setPage] = useState(0);

  const pages = Array.from({ length: pageCount }, (_, i) => items.slice(i * perPage, (i + 1) * perPage));

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.min(pageCount - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / interval)));
    if (next !== page) setPage(next);
  };

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={interval}
        decelerationRate="fast"
        disableIntervalMomentum
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={styles.track}
        accessibilityLabel={accessibilityLabel}>
        {pages.map((group, i) => (
          <View key={i} style={[styles.page, { width: pageWidth }]}>
            {group.map((item) => (
              <View key={keyOf(item)}>{renderItem(item, itemWidth)}</View>
            ))}
          </View>
        ))}
      </ScrollView>
      <PaginationDots count={pageCount} active={page} />
    </View>
  );
}

const DOT = 7;
const DOT_ACTIVE_WIDTH = 26;

export function PaginationDots({ count, active }: { count: number; active: number }) {
  if (count < 2) return null;
  return (
    <View
      style={styles.dots}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`Page ${active + 1} of ${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.dot, i === active && styles.dotActive]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    paddingHorizontal: CB_GUTTER,
    gap: CB_GRID_GAP,
  },
  page: {
    flexDirection: 'row',
    gap: CB_GRID_GAP,
  },
  dots: {
    flexDirection: 'row',
    alignSelf: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
  },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: CB.dotInactive,
  },
  dotActive: {
    width: DOT_ACTIVE_WIDTH,
    backgroundColor: CB.dotActive,
  },
});

import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { CB, CB_GUTTER } from './cachebooth-theme';

type Item<K extends string> = { key: K; label: string };

type Props<K extends string> = {
  items: Item<K>[];
  selected: K;
  onSelect: (key: K) => void;
};

const MARKER_WIDTH = 16;
const MARKER_HEIGHT = 9;

// Secondary navigation inside a CacheBooth section (Booths: Following /
// Explore / Local). Evenly spaced labels; the selected one is brighter and
// has a small outlined downward triangle under it.
export function BoothsSubNav<K extends string>({ items, selected, onSelect }: Props<K>) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {items.map((item) => {
        const active = item.key === selected;
        return (
          <Pressable
            key={item.key}
            style={styles.item}
            onPress={() => onSelect(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.label}>
            <Text style={[styles.label, active && styles.labelActive]}>{item.label}</Text>
            {/* Always laid out so switching never shifts the row. */}
            <View style={[styles.marker, !active && styles.markerHidden]}>
              <SelectedMarker />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function SelectedMarker() {
  return (
    <Svg width={MARKER_WIDTH} height={MARKER_HEIGHT} viewBox={`0 0 ${MARKER_WIDTH} ${MARKER_HEIGHT}`}>
      <Path
        d={`M1 1 L${MARKER_WIDTH - 1} 1 L${MARKER_WIDTH / 2} ${MARKER_HEIGHT - 1} Z`}
        stroke={CB.textPrimary}
        strokeWidth={1.4}
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    paddingHorizontal: CB_GUTTER,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 4,
    gap: 6,
  },
  label: {
    color: CB.textTertiary,
    fontSize: 16,
    fontWeight: '600',
  },
  labelActive: {
    color: CB.textPrimary,
    fontWeight: '700',
  },
  marker: {
    height: MARKER_HEIGHT,
  },
  markerHidden: {
    opacity: 0,
  },
});

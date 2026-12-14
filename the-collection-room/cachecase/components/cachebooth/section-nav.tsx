import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CB, CB_GUTTER } from './cachebooth-theme';

type Item<K extends string> = { key: K; label: string };

type Props<K extends string> = {
  items: Item<K>[];
  selected: K;
  onSelect: (key: K) => void;
};

const HEIGHT = 44;
const RADIUS = HEIGHT / 2;
const BORDER = 1.5;

// Segmented top navigation (Live / Booths / Directory). The selected segment
// gets a brand-foil outline; the others are plain muted labels.
export function SectionNav<K extends string>({ items, selected, onSelect }: Props<K>) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {items.map((item) => {
        const active = item.key === selected;
        return (
          <Pressable
            key={item.key}
            style={styles.segment}
            onPress={() => onSelect(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.label}>
            {active ? (
              <LinearGradient
                colors={[...CB.foil]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.activeBorder}>
                <View style={styles.activeFill}>
                  <Text style={[styles.label, styles.labelActive]}>{item.label}</Text>
                </View>
              </LinearGradient>
            ) : (
              <View style={styles.inactive}>
                <Text style={styles.label}>{item.label}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    paddingHorizontal: CB_GUTTER,
    gap: 8,
  },
  segment: {
    flex: 1,
    height: HEIGHT,
  },
  activeBorder: {
    flex: 1,
    borderRadius: RADIUS,
    padding: BORDER,
  },
  activeFill: {
    flex: 1,
    borderRadius: RADIUS - BORDER,
    backgroundColor: CB.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inactive: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: CB.textTertiary,
    fontSize: 17,
    fontWeight: '600',
  },
  labelActive: {
    color: CB.textPrimary,
  },
});

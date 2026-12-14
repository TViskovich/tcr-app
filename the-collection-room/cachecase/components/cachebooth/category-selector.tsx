import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { CategoryOption } from './cachebooth-content';
import { CB, CB_GUTTER } from './cachebooth-theme';

type Props = {
  options: CategoryOption[];
  selected: string;
  onSelect: (key: string) => void;
};

const CHIP_HEIGHT = 44;
const CHIP_RADIUS = 12;
const CHIP_MIN_WIDTH = 96;

// Horizontal category chips (For You). Selection is local UI state only —
// there is no recommendation logic behind it.
export function CategorySelector({ options, selected, onSelect }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.key === selected;
        return (
          <Pressable
            key={option.key}
            onPress={() => onSelect(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label}>
            {active ? (
              <LinearGradient colors={[...CB.foil]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.chip}>
                <Text style={[styles.label, styles.labelActive]}>{option.label}</Text>
              </LinearGradient>
            ) : (
              <View style={[styles.chip, styles.chipInactive]}>
                <Text style={styles.label}>{option.label}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: CB_GUTTER,
    gap: 8,
  },
  chip: {
    height: CHIP_HEIGHT,
    minWidth: CHIP_MIN_WIDTH,
    paddingHorizontal: 18,
    borderRadius: CHIP_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipInactive: {
    backgroundColor: CB.card,
  },
  label: {
    color: CB.textSecondary,
    fontSize: 16,
    fontWeight: '700',
  },
  labelActive: {
    color: CB.onFoil,
  },
});

import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { CB, CB_FONT, CB_GUTTER } from '../cachebooth-theme';
import type { BoothPageTab } from './booth-page-content';

const HEIGHT = 38;
const RADIUS = 8;

type Props = {
  items: { key: BoothPageTab; label: string }[];
  selected: BoothPageTab;
};

// Booth / About / Reviews. The selected tab gets the filled brand-foil
// treatment; the others are muted dark chips. Display only for now: About
// and Reviews have no screens yet, so the tabs are not pressable.
export function BoothPageTabs({ items, selected }: Props) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {items.map((item) => {
        const active = item.key === selected;
        return (
          <View
            key={item.key}
            style={styles.tab}
            accessible
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active, disabled: !active }}>
            {active ? (
              <LinearGradient
                colors={[...CB.foil]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.fill, styles.activeFill]}>
                <Text style={[styles.label, styles.labelActive]}>{item.label}</Text>
              </LinearGradient>
            ) : (
              <View style={[styles.fill, styles.inactiveFill]}>
                <Text style={styles.label}>{item.label}</Text>
              </View>
            )}
          </View>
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
  tab: {
    flex: 1,
    height: HEIGHT,
  },
  fill: {
    flex: 1,
    borderRadius: RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeFill: {
    opacity: 0.92,
  },
  inactiveFill: {
    backgroundColor: CB.card,
  },
  label: {
    color: CB.textTertiary,
    fontSize: 18,
    ...CB_FONT.condensedBold,
  },
  labelActive: {
    color: CB.onFoil,
  },
});

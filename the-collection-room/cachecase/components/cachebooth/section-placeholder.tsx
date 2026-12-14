import { StyleSheet, Text, View } from 'react-native';

import { CB, CB_CARD_RADIUS, CB_GUTTER } from './cachebooth-theme';

// Empty state for sections that aren't built yet (Directory; Booths > Explore and Local).
export function SectionPlaceholder({ title }: { title: string }) {
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>Coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: CB_GUTTER,
    paddingVertical: 48,
    borderRadius: CB_CARD_RADIUS,
    backgroundColor: CB.placeholderFill,
    alignItems: 'center',
    gap: 6,
  },
  title: {
    color: CB.textSecondary,
    fontSize: 18,
    fontWeight: '700',
  },
  body: {
    color: CB.textTertiary,
    fontSize: 14,
  },
});

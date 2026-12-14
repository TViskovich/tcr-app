import { StyleSheet, Text } from 'react-native';

import { CB, CB_GUTTER } from './cachebooth-theme';

export function SectionHeading({ title }: { title: string }) {
  return (
    <Text style={styles.title} accessibilityRole="header">
      {title}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: {
    color: CB.textPrimary,
    fontSize: 24,
    fontWeight: '800',
    paddingHorizontal: CB_GUTTER,
    marginBottom: 12,
  },
});

import { StyleSheet, Text, View } from 'react-native';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';

type Props = {
  title: string;
  // e.g. ["2026 Topps Chrome", "RC • #5"] — joined into one line under
  // the title. The caller decides what belongs here from real item fields;
  // this component only lays it out. Empty/falsy lines are skipped.
  subtitleLines?: (string | null | undefined)[];
  // Extra right padding, keeping the text clear of something laid over the
  // block's top-right corner (Item Detail's Grails badge).
  trailingInset?: number;
};

// Clean, premium identity block — no pills, no glass, no background panel.
export function ItemIdentity({ title, subtitleLines = [], trailingInset = 0 }: Props) {
  const lines = subtitleLines.filter((line): line is string => !!line);

  return (
    <View style={[styles.wrap, trailingInset > 0 && { paddingRight: 20 + trailingInset }]}>
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      {/* One muted line ("1998 Fleer · Flair Showcase"); wraps to a
          second line rather than cutting a part off. */}
      {lines.length > 0 && (
        <Text style={styles.subtitle} numberOfLines={2}>
          {lines.join(' · ')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 4,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    color: PV2.textPrimary,
  },
  subtitle: {
    fontSize: 17,
    color: 'rgba(255,255,255,0.62)',
  },
});

import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { BoothCardFace } from './booth-card-face';
import type { BoothCardContent } from './cachebooth-content';
import { CB_GRID_GAP, CB_GUTTER } from './cachebooth-theme';

const COLUMNS = 3;
// Portrait tiles, as in the reference (roughly 0.9:1 width:height).
const ASPECT = 1.12;

export function ActivityCard({ content, width }: { content: BoothCardContent; width: number }) {
  return <BoothCardFace content={content} style={{ width, height: Math.round(width * ASPECT) }} titleSize={14} />;
}

// Top Activity: three columns, wrapping into rows (two rows for six items).
export function ActivityGrid({ items }: { items: BoothCardContent[] }) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - CB_GUTTER * 2 - CB_GRID_GAP * (COLUMNS - 1)) / COLUMNS);
  return (
    <View style={styles.grid}>
      {items.map((item) => (
        <ActivityCard key={item.id} content={item} width={cardWidth} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CB_GRID_GAP,
    paddingHorizontal: CB_GUTTER,
  },
});

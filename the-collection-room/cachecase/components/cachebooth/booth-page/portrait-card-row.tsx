import { LinearGradient } from 'expo-linear-gradient';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View, type ImageSourcePropType } from 'react-native';

import { CB, CB_FONT, CB_GUTTER } from '../cachebooth-theme';
import { BoothArt } from './booth-art';

// About three cards across the content width, with part of the next one
// showing so the row reads as scrollable.
const CARDS_ACROSS = 3.1;
const CARD_GAP = 8;
const CARD_ASPECT = 0.8; // width / height
const CARD_RADIUS = 10;

export type PortraitCardItem = {
  id: string;
  title: string;
  // Optional second line (e.g. an item count).
  caption?: string;
  image?: ImageSourcePropType;
};

// Horizontal row of portrait image cards with a bottom fade and the title
// over the image. Used by Showcase and Collections. Display only.
export function PortraitCardRow({ items, label }: { items: PortraitCardItem[]; label: string }) {
  const { width: windowWidth } = useWindowDimensions();
  const contentWidth = windowWidth - CB_GUTTER * 2;
  const width = Math.floor((contentWidth - CARD_GAP * 2) / CARDS_ACROSS);
  const height = Math.round(width / CARD_ASPECT);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      decelerationRate="fast"
      snapToInterval={width + CARD_GAP}
      accessibilityLabel={label}>
      {items.map((item) => (
        <View
          key={item.id}
          style={[styles.card, { width, height }]}
          accessible
          accessibilityLabel={[item.title, item.caption].filter(Boolean).join(', ')}>
          <BoothArt source={item.image} />
          <LinearGradient colors={SCRIM} style={styles.scrim} pointerEvents="none" />
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {item.title}
            </Text>
            {item.caption ? <Text style={styles.caption}>{item.caption}</Text> : null}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

// Transparent at the top, darkening behind the title.
const SCRIM = ['rgba(0,0,0,0)', 'rgba(0,0,0,0.72)'] as const;

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: CB_GUTTER,
    gap: CARD_GAP,
  },
  card: {
    borderRadius: CARD_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: CB.cardBorder,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    top: '45%',
  },
  text: {
    paddingHorizontal: 10,
    paddingBottom: 11,
  },
  title: {
    color: CB.textPrimary,
    fontSize: 18,
    ...CB_FONT.condensedBold,
  },
  caption: {
    color: CB.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
});

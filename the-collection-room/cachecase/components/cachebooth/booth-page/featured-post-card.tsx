import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { CB, CB_GUTTER } from '../cachebooth-theme';
import { BoothArt, BoothAvatarImage } from './booth-art';
import type { FeaturedPost } from './booth-page-content';

// Card width / minimum height (the card grows to fit longer post text), and
// the share of the width the text side takes.
const CARD_ASPECT = 1.9;
const TEXT_SHARE = 0.58;
const CARD_RADIUS = 14;
const AVATAR = 26;
const IMAGE_GAP = 2;

// Featured post: author, relative time, post text and a Read more label on
// the left, with one or two stacked images on the right. Display only —
// Read more and the card are not pressable.
export function FeaturedPostCard({ post }: { post: FeaturedPost }) {
  const { width: windowWidth } = useWindowDimensions();
  const width = windowWidth - CB_GUTTER * 2;
  const images = post.images.length > 0 ? post.images : [undefined];

  return (
    <View style={[styles.card, { minHeight: Math.round(width / CARD_ASPECT) }]}>
      <View style={[styles.text, { flex: TEXT_SHARE }]}>
        <View style={styles.authorRow}>
          <BoothAvatarImage avatar={post.authorAvatar} size={AVATAR} />
          <Text style={styles.handle} numberOfLines={1}>
            {post.authorHandle}
          </Text>
          <Text style={styles.time} numberOfLines={1}>
            {post.timeLabel}
          </Text>
        </View>
        <Text style={styles.body} numberOfLines={3}>
          {post.body}
        </Text>
        <Text style={styles.readMore}>Read more</Text>
      </View>
      <View style={[styles.images, { flex: 1 - TEXT_SHARE }]}>
        {images.slice(0, 2).map((image, i) => (
          <View key={i} style={styles.imageCell}>
            <BoothArt source={image} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: CB_GUTTER,
    flexDirection: 'row',
    borderRadius: CARD_RADIUS,
    backgroundColor: CB.card,
    overflow: 'hidden',
  },
  text: {
    paddingHorizontal: 13,
    paddingTop: 14,
    paddingBottom: 16,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  handle: {
    flex: 1,
    color: CB.textSecondary,
    fontSize: 15,
    fontWeight: '700',
  },
  time: {
    color: CB.textTertiary,
    fontSize: 12,
  },
  body: {
    color: CB.textPrimary,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
    marginTop: 16,
  },
  readMore: {
    color: CB.textSecondary,
    fontSize: 14,
    marginTop: 8,
  },
  images: {
    gap: IMAGE_GAP,
  },
  imageCell: {
    flex: 1,
    overflow: 'hidden',
  },
});

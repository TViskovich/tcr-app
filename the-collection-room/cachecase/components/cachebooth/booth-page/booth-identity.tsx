import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { CB, CB_FONT, CB_GUTTER } from '../cachebooth-theme';
import { BoothArt, BoothAvatarImage } from './booth-art';
import type { BoothIdentity } from './booth-page-content';

// Cover width / height.
const COVER_ASPECT = 1.63;
const COVER_RADIUS = 3;
// Avatar: the image inside a thin light ring with a dark gap between.
const AVATAR_OUTER = 76;
const AVATAR_RING = 2;
const AVATAR_GAP = 4;
const AVATAR_INNER = AVATAR_OUTER - 2 * (AVATAR_RING + AVATAR_GAP);

// Booth identity: cover image with the classification badge, then name,
// booth number and follower count beside the round avatar, then the short
// description. Display only; the follower count is fixture text.
export function BoothIdentitySection({ identity }: { identity: BoothIdentity }) {
  const { width: windowWidth } = useWindowDimensions();
  const coverWidth = windowWidth - CB_GUTTER * 2;

  return (
    <View style={styles.container}>
      <View style={[styles.cover, { height: Math.round(coverWidth / COVER_ASPECT) }]}>
        <BoothArt source={identity.cover} />
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{identity.classification.toUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.identityRow}>
        <View style={styles.identityText}>
          <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} accessibilityRole="header">
            {identity.name}
          </Text>
          <Text style={styles.number}>{`Booth ${identity.displayNumber}`}</Text>
          <View style={styles.followers} accessible accessibilityLabel={`${identity.followersLabel} followers`}>
            <PeopleIcon />
            <Text style={styles.followersText}>{`${identity.followersLabel} Followers`}</Text>
          </View>
        </View>
        <View style={styles.avatarRing}>
          <BoothAvatarImage avatar={identity.avatar} size={AVATAR_INNER} />
        </View>
      </View>

      <Text style={styles.description}>{identity.description}</Text>
    </View>
  );
}

function PeopleIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Circle cx={9} cy={8} r={3.4} stroke={CB.directoryEntry} strokeWidth={1.7} />
      <Path d="M2.8 19.5c0-3.3 2.8-5.6 6.2-5.6s6.2 2.3 6.2 5.6" stroke={CB.directoryEntry} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M15.6 4.9a3.2 3.2 0 0 1 0 6.2" stroke={CB.directoryEntry} strokeWidth={1.7} strokeLinecap="round" />
      <Path d="M18.4 14.4c1.7.7 2.8 2.4 2.8 4.6" stroke={CB.directoryEntry} strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: CB_GUTTER,
  },
  cover: {
    borderRadius: COVER_RADIUS,
    overflow: 'hidden',
    backgroundColor: CB.bannerFill,
    justifyContent: 'flex-end',
  },
  badge: {
    alignSelf: 'flex-start',
    marginLeft: 18,
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: CB.bannerControl,
  },
  badgeText: {
    color: CB.textPrimary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 14,
    gap: 12,
  },
  identityText: {
    flex: 1,
    minWidth: 0,
    paddingTop: 8,
  },
  name: {
    color: CB.textPrimary,
    fontSize: 38,
    lineHeight: 44,
    ...CB_FONT.condensedBold,
  },
  number: {
    color: CB.textSecondary,
    fontSize: 22,
    lineHeight: 28,
    ...CB_FONT.condensedDemi,
  },
  followers: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 10,
  },
  followersText: {
    color: CB.directoryEntry,
    fontSize: 15,
    fontWeight: '700',
  },
  avatarRing: {
    width: AVATAR_OUTER,
    height: AVATAR_OUTER,
    borderRadius: AVATAR_OUTER / 2,
    borderWidth: AVATAR_RING,
    borderColor: '#D9DBE0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  description: {
    color: CB.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 18,
  },
});

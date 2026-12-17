import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { BoothDirectory } from './booth-directory';
import type { BoothBannerContent } from './cachebooth-content';
import { CB, CB_GUTTER } from './cachebooth-theme';

// Width / height. Featured booths get a slightly taller banner.
const STANDARD_ASPECT = 3;
const FEATURED_ASPECT = 2.5;
// The nameplate triangle runs from the banner's left edge to its tip here
// (fraction of the banner width), with a rounded tip of this radius
// (fraction of the banner height).
const TIP_X = 0.5;
const TIP_RADIUS = 0.11;
const NAME_INSET = 0.055;
// Name and number sit around the triangle's widest point (its vertical
// centre): the name's line box ends just below centre, the number starts
// just after it.
const NAME_LINE = 26;
const NAME_BELOW_CENTER = 4;
const NUMBER_GAP = 8;
// Clearance kept between the name and the triangle's slanted edge.
const EDGE_CLEARANCE = 10;
const CHEVRON_SIZE = 30;
const BANNER_RADIUS = 3;
const BANNER_GAP = 10;
const DIRECTORY_GAP = 14;
// Expand/collapse timing: the directory fades while the banners below it
// slide to their new positions. Reanimated follows the system Reduce Motion
// setting.
const MOVE_MS = 220;
const FADE_IN_MS = 200;
const FADE_OUT_MS = 120;
const LAYOUT = LinearTransition.duration(MOVE_MS);

// Condensed lettering like the reference. Avenir Next Condensed ships with
// iOS (no font asset); other platforms fall back to the bold system font.
const NAME_FONT = Platform.select({
  ios: { fontFamily: 'AvenirNextCondensed-Bold' },
  default: { fontWeight: '800' as const },
});
const NUMBER_FONT = Platform.select({
  ios: { fontFamily: 'AvenirNextCondensed-DemiBold' },
  default: { fontWeight: '700' as const },
});

type BannerProps = {
  booth: BoothBannerContent;
  width: number;
  expanded: boolean;
  onToggle: () => void;
  // Opens this booth's page from the directory's Visit Booth button.
  onVisitBooth?: () => void;
};

// One booth banner: a landscape frame with a dark placeholder where the
// booth's image will go, the light-gray nameplate triangle holding the name
// and display number, and an optional Featured badge. Tapping anywhere on
// the banner expands or collapses the booth's directory underneath; the
// chevron shows which. Static: no images, no data.
export function BoothBanner({ booth, width, expanded, onToggle, onVisitBooth }: BannerProps) {
  const height = Math.round(width / (booth.featured ? FEATURED_ASPECT : STANDARD_ASPECT));
  const nameInset = Math.max(16, width * NAME_INSET);
  const nameTop = height / 2 + NAME_BELOW_CENTER - NAME_LINE;
  // The triangle narrows away from its centre line, so the room for the name
  // is the triangle's width at the top of the name's line box.
  const triangleWidthAtName = width * TIP_X * (1 - (height / 2 - nameTop) / (height / 2));
  const nameWidth = Math.max(0, triangleWidthAtName - nameInset - EDGE_CLEARANCE);

  return (
    <Animated.View layout={LAYOUT}>
      <Pressable
        style={({ pressed }) => [styles.frame, { height }, pressed && styles.pressed]}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${booth.name} ${booth.displayNumber}`}
        accessibilityHint={expanded ? 'Collapses the booth directory' : 'Expands the booth directory'}
        accessibilityState={{ expanded }}>
        <Nameplate width={width} height={height} />
        <Text
          style={[styles.name, { top: nameTop, left: nameInset, width: nameWidth }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.55}
          pointerEvents="none">
          {booth.name}
        </Text>
        <Text
          style={[styles.number, { top: nameTop + NAME_LINE + NUMBER_GAP, left: nameInset }]}
          pointerEvents="none">
          {booth.displayNumber}
        </Text>
        {booth.featured ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>FEATURED</Text>
          </View>
        ) : null}
        {/* Indicator only: the whole banner is the button. */}
        <View style={styles.chevron} pointerEvents="none">
          <Chevron up={expanded} />
        </View>
      </Pressable>
      {expanded ? (
        <Animated.View
          style={styles.expanded}
          entering={FadeIn.duration(FADE_IN_MS)}
          exiting={FadeOut.duration(FADE_OUT_MS)}>
          <BoothDirectory content={booth.directory} onVisitBooth={onVisitBooth} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

// The triangle is drawn in the banner's own point size (not a stretched
// viewBox) so the tip stays round at every width.
function Nameplate({ width, height }: { width: number; height: number }) {
  const tipX = width * TIP_X;
  const tipY = height / 2;
  const r = height * TIP_RADIUS;
  const edge = Math.hypot(tipX, tipY);
  const dx = (tipX / edge) * r;
  const dy = (tipY / edge) * r;
  const d = [
    'M0 0',
    `L${tipX - dx} ${tipY - dy}`,
    `Q${tipX} ${tipY} ${tipX - dx} ${tipY + dy}`,
    `L0 ${height}`,
    'Z',
  ].join(' ');
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="nameplate" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={CB.nameplateLight} />
          <Stop offset="1" stopColor={CB.nameplateDark} />
        </LinearGradient>
      </Defs>
      <Path d={d} fill="url(#nameplate)" />
    </Svg>
  );
}

function Chevron({ up }: { up: boolean }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 14 14">
      <Path
        d={up ? 'M3 9 L7 5 L11 9' : 'M3 5 L7 9 L11 5'}
        stroke={CB.textPrimary}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

// Vertical list of booth banners. Expansion is local UI state only.
export function BoothBannerList({
  booths,
  onVisitBooth,
}: {
  booths: BoothBannerContent[];
  onVisitBooth?: (boothId: string) => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width = windowWidth - CB_GUTTER * 2;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Skip the directory fade when the list itself mounts or unmounts (tab
  // switches); only taps animate.
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
      <View style={styles.list}>
        {booths.map((booth) => (
          <BoothBanner
            key={booth.id}
            booth={booth}
            width={width}
            expanded={expanded.has(booth.id)}
            onToggle={() => toggle(booth.id)}
            onVisitBooth={onVisitBooth ? () => onVisitBooth(booth.id) : undefined}
          />
        ))}
      </View>
    </LayoutAnimationConfig>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: CB_GUTTER,
    gap: BANNER_GAP,
  },
  frame: {
    borderRadius: BANNER_RADIUS,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: CB.bannerBorder,
    backgroundColor: CB.bannerFill,
    overflow: 'hidden',
  },
  name: {
    position: 'absolute',
    color: CB.onNameplate,
    fontSize: 24,
    lineHeight: NAME_LINE,
    ...NAME_FONT,
  },
  number: {
    position: 'absolute',
    color: CB.onNameplate,
    fontSize: 15,
    ...NUMBER_FONT,
  },
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: CB.bannerControl,
  },
  badgeText: {
    color: CB.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  chevron: {
    position: 'absolute',
    right: 12,
    bottom: 10,
    width: CHEVRON_SIZE,
    height: CHEVRON_SIZE,
    borderRadius: CHEVRON_SIZE / 2,
    backgroundColor: CB.bannerControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.9,
  },
  expanded: {
    marginTop: DIRECTORY_GAP,
  },
});

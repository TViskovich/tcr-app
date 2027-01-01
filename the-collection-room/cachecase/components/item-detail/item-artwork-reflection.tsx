import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';

// Apple Music–style backdrops for Item Detail, made from the hero image:
// mirrored, heavily blurred, under a dark veil that fades into the page
// colour. One sits behind the information panel (ItemArtworkReflection),
// one behind the header and collector row above the hero
// (ItemArtworkHeaderReflection).
//
// Both reuse the hero's own signed uri + stable cacheKey. expo-image looks
// up the original bytes in its memory/disk cache before blurring, so this
// never starts a second download, and the blurred result is cached
// alongside. The image is drawn as a small view (decoded at that small size
// via enforceEarlyResizing, so the blur is cheap and strong) and scaled up
// on the GPU, which leaves only soft colour, no detail. It is decoded and
// blurred once per image, not per frame: scrolling only moves the layer.

// The image is drawn this many times smaller than the area it covers, then
// scaled back up.
const DOWNSCALE = 8;
// expo-image blurRadius at that small size (iOS applies half of it, in
// pixels of the small decoded image). The header band blurs everything into
// one soft wash; the panel blurs less, so the artwork's broad colour areas
// stay distinct (still far too soft for any object to be recognisable).
const HEADER_BLUR_RADIUS = 90;
const PANEL_BLUR_RADIUS = 66;
// The hero's width / height (components/item-detail/item-image-carousel.tsx).
const HERO_ASPECT_RATIO = 5 / 7;

type Source = { uri?: string; cacheKey?: string };

// The blurred artwork filling a box (in the parent's coordinates), flipped
// vertically about the box's centre. Renders nothing until there is a uri,
// and nothing again if it fails to load (the veil above it stays).
function BlurredArtwork({
  uri,
  cacheKey,
  box,
  blurRadius,
}: Source & { box: { left: number; top: number; width: number; height: number }; blurRadius: number }) {
  const [failedKey, setFailedKey] = useState<string | undefined>(undefined);
  const sourceKey = cacheKey ?? uri;
  if (!uri || failedKey === sourceKey) return null;

  const smallW = Math.ceil(box.width / DOWNSCALE) + 2;
  const smallH = Math.ceil(box.height / DOWNSCALE) + 2;
  return (
    <Image
      source={{ uri, cacheKey }}
      cachePolicy="memory-disk"
      contentFit="cover"
      blurRadius={blurRadius}
      enforceEarlyResizing
      // Cross-fades when the artwork changes (e.g. swiping to another
      // photo); the previous image stays until the next is ready.
      transition={{ duration: 400, effect: 'cross-dissolve' }}
      onError={() => setFailedKey(sourceKey)}
      accessible={false}
      style={{
        position: 'absolute',
        width: smallW,
        height: smallH,
        left: box.left + (box.width - smallW) / 2,
        top: box.top + (box.height - smallH) / 2,
        transform: [
          { scaleX: (box.width / smallW) * 1.0 },
          { scaleY: -(box.height / smallH) },
        ],
      }}
    />
  );
}

// ── Information panel ───────────────────────────────────────────────────

// How tall the panel reflection is (pt from the panel top) before it has
// fully faded into the page colour.
export const ARTWORK_REFLECTION_HEIGHT = 640;

// Page colour #0a0a0f (PV2.bg) at increasing opacity: a light dark veil at
// the top, so the artwork shows through around the title and cells (which
// carry their own dark interiors), ending fully opaque so the page below
// continues seamlessly.
const PANEL_FADE_COLORS = [
  'rgba(10,10,15,0.46)',
  'rgba(10,10,15,0.50)',
  'rgba(10,10,15,0.74)',
  'rgba(10,10,15,1)',
] as const;
const PANEL_FADE_LOCATIONS = [0, 0.32, 0.66, 0.95] as const;

type PanelProps = Source & { width: number; radius: number };

// Mirrored so the colours along the panel's top edge continue the bottom
// edge of the artwork just above it. Clipped to the panel's rounded top.
export function ItemArtworkReflection({ uri, cacheKey, width, radius }: PanelProps) {
  // Slightly oversized so the blur's soft outer edge stays out of view.
  const boxW = width * 1.15;
  const boxH = ARTWORK_REFLECTION_HEIGHT * 1.15;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.clip,
        { height: ARTWORK_REFLECTION_HEIGHT, borderTopLeftRadius: radius, borderTopRightRadius: radius },
      ]}>
      <BlurredArtwork
        blurRadius={PANEL_BLUR_RADIUS}
        uri={uri}
        cacheKey={cacheKey}
        box={{
          left: (width - boxW) / 2,
          top: (ARTWORK_REFLECTION_HEIGHT - boxH) / 2,
          width: boxW,
          height: boxH,
        }}
      />
      <LinearGradient
        colors={PANEL_FADE_COLORS}
        locations={PANEL_FADE_LOCATIONS}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

// ── Header and collector row ────────────────────────────────────────────

// How far the band reaches above the page top, so pulling down past the
// top still shows it rather than a black gap.
const HEADER_OVERSCROLL = 420;
// How far the band runs on below the hero's top edge, hidden behind the
// hero, so the blur's soft outer edge never shows at the seam.
const HEADER_SEAM_BLEED = 40;

type HeaderProps = Source & {
  width: number;
  // Distance from the page top to the hero's top edge: the floating header
  // plus the collector row.
  heroTop: number;
  // Where the header's own row ends (safe area + header row), for the veil.
  headerBottom: number;
  // The artwork's width / height as shown below the band (default: the
  // Item Detail hero's 5:7).
  artworkAspectRatio?: number;
};

/**
 * The band above the hero: drawn at the top of the scrolling page, behind
 * the floating header (see ItemDetailHeaderBackdrop, transparent at rest)
 * and the collector row. The artwork is mirrored about the hero's top edge,
 * so the colour at the seam continues the image, as a reflection would.
 * Darker and more subdued than the panel's: a heavier veil behind the
 * header controls, lightening towards the hero. Render it before the hero
 * so the hero covers its bleed.
 */
export function ItemArtworkHeaderReflection({
  uri,
  cacheKey,
  width,
  heroTop,
  headerBottom,
  artworkAspectRatio = HERO_ASPECT_RATIO,
}: HeaderProps) {
  const height = HEADER_OVERSCROLL + heroTop + HEADER_SEAM_BLEED;
  const seam = HEADER_OVERSCROLL + heroTop;
  // The full mirrored artwork at the hero's size, its top edge on the seam
  // (+ bleed). Slightly wider than the page so the blurred sides stay out
  // of view.
  const boxW = width * 1.15;
  const boxH = (width / artworkAspectRatio) * 1.05;
  const at = (y: number) => Math.min(1, Math.max(0, y / height));
  return (
    <View pointerEvents="none" style={[styles.clip, { top: -HEADER_OVERSCROLL, height }]}>
      <BlurredArtwork
        blurRadius={HEADER_BLUR_RADIUS}
        uri={uri}
        cacheKey={cacheKey}
        box={{ left: (width - boxW) / 2, top: height - boxH, width: boxW, height: boxH }}
      />
      <LinearGradient
        colors={[
          'rgba(10,10,15,1)',
          'rgba(10,10,15,0.88)',
          'rgba(10,10,15,0.80)',
          'rgba(10,10,15,0.78)',
          'rgba(10,10,15,0.64)',
          'rgba(10,10,15,0.64)',
        ]}
        locations={[
          0,
          at(HEADER_OVERSCROLL * 0.5),
          at(HEADER_OVERSCROLL),
          at(HEADER_OVERSCROLL + headerBottom),
          at(seam),
          1,
        ]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

// ── Below an image (Collection Detail's cover) ─────────────────────────

// How far the band starts above the image's bottom edge, hidden behind the
// image, so the blur's soft outer edge never shows at the seam.
const BELOW_SEAM_BLEED = 40;

type BelowProps = Source & {
  width: number;
  // Where the image's bottom edge is, in the parent's coordinates.
  top: number;
  // How far below that edge the band reaches before it has faded out.
  height: number;
  // The artwork's width / height as shown above the band.
  artworkAspectRatio: number;
  // Drawn OVER the image instead, rising this far above its bottom edge
  // with rounded top corners (a panel laid over the image, like Item
  // Detail's information panel). Omit for the plain band behind the image.
  overlap?: number;
  radius?: number;
};

/**
 * The image's colours continuing below it: the artwork mirrored about its
 * bottom edge, blurred, under a veil that starts dark (matching the bottom
 * shade usually laid over such a cover) and fades into the page colour.
 * Render it BEFORE the image, so the image covers its bleed — or, with
 * `overlap`, after it, as a rounded panel over the image's bottom edge.
 */
export function ArtworkReflectionBelow({
  uri,
  cacheKey,
  width,
  top,
  height,
  artworkAspectRatio,
  overlap,
  radius = 0,
}: BelowProps) {
  const bleed = overlap ?? BELOW_SEAM_BLEED;
  const total = bleed + height;
  const boxW = width * 1.15;
  const boxH = (width / artworkAspectRatio) * 1.05;
  const at = (y: number) => Math.min(1, Math.max(0, y / total));
  return (
    <View
      pointerEvents="none"
      style={[
        styles.clip,
        { top: top - bleed, height: total, borderTopLeftRadius: radius, borderTopRightRadius: radius },
      ]}>
      {/* The full mirrored artwork, its bottom edge on the seam. */}
      <BlurredArtwork
        blurRadius={PANEL_BLUR_RADIUS}
        uri={uri}
        cacheKey={cacheKey}
        box={{ left: (width - boxW) / 2, top: 0, width: boxW, height: boxH }}
      />
      <LinearGradient
        colors={[
          'rgba(10,10,15,0.82)',
          'rgba(10,10,15,0.82)',
          'rgba(10,10,15,0.6)',
          'rgba(10,10,15,0.8)',
          'rgba(10,10,15,1)',
        ]}
        locations={[0, at(bleed), at(bleed + height * 0.3), at(bleed + height * 0.7), 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
});

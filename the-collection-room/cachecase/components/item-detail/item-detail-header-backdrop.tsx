import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';

import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';

// How far (pt) the page scrolls before the header is fully see-through.
// Below 0 (and at rest) the header is the solid page colour, exactly as before.
export const HEADER_BLUR_FADE_DISTANCE = 36;

// Dark tint over the live blur so the header controls stay legible on bright
// images.
const BLUR_TINT = 'rgba(8,9,12,0.34)';
// Used where a live backdrop blur isn't available (Android, iOS before 26).
// It's dark and mostly opaque, so content behind reads as a dim shadow.
const FALLBACK_FILL = 'rgba(11,12,15,0.92)';

function canUseLiveBlur() {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
}

function useReduceTransparency() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((value) => {
        if (mounted) setEnabled(value);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setEnabled);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  return enabled;
}

/**
 * The Item Detail header's background. The header floats over the
 * ScrollView, so the page passes under it.
 * - At rest it's either the solid page colour, or (transparentAtRest)
 *   clear, so the artwork reflection band drawn at the top of the page
 *   shows behind the controls.
 * - Once the page scrolls under it, a live system backdrop blur
 *   (UIGlassEffect via expo-glass-effect) of whatever is underneath shows,
 *   with a dark tint. The solid layer fades out (or the tint fades in) over
 *   HEADER_BLUR_FADE_DISTANCE on the UI thread. In transparentAtRest mode
 *   the glass itself is switched on with UIKit's own animation.
 * - The blur is the OS compositor's, so there's no second copy of the image.
 * - With Reduce Transparency on there's no blur, only a solid fill. Where
 *   live blur isn't available it uses a dark, mostly opaque fill instead.
 */
export function ItemDetailHeaderBackdrop({
  scrollY,
  transparentAtRest = false,
}: {
  scrollY: SharedValue<number>;
  // At rest, show what's behind the header (Item Detail's artwork
  // reflection band) instead of the solid page colour. The live blur then
  // materialises once the page starts to scroll, and goes again at the top.
  transparentAtRest?: boolean;
}) {
  const reduceTransparency = useReduceTransparency();
  const [liveBlur] = useState(canUseLiveBlur);

  // Whether the page has left the top. Drives the glass on/off (animated
  // natively by UIKit): fading a glass view with opacity doesn't render
  // reliably, so it's switched between 'none' and 'regular' instead.
  const [scrolled, setScrolled] = useState(false);
  useAnimatedReaction(
    () => scrollY.value > HEADER_SCROLLED_THRESHOLD,
    (now, before) => {
      if (now !== before) runOnJS(setScrolled)(now);
    },
  );

  // Fades in (transparentAtRest) or out (solid at rest) over the first
  // HEADER_BLUR_FADE_DISTANCE of scrolling.
  const fadeInStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, HEADER_BLUR_FADE_DISTANCE], [0, 1], Extrapolation.CLAMP),
  }));
  const fadeOutStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, HEADER_BLUR_FADE_DISTANCE], [1, 0], Extrapolation.CLAMP),
  }));

  if (reduceTransparency) {
    // No blur: solid, though still clear at rest over the artwork band.
    return (
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.solid, transparentAtRest ? fadeInStyle : null]}
      />
    );
  }

  if (!liveBlur) {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: FALLBACK_FILL },
            transparentAtRest ? fadeInStyle : null,
          ]}
        />
        {transparentAtRest ? null : (
          <Animated.View style={[StyleSheet.absoluteFill, styles.solid, fadeOutStyle]} />
        )}
      </View>
    );
  }

  const glassOn = !transparentAtRest || scrolled;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* The glass bends light at its own edges (Liquid Glass lensing and
          a rim highlight); it runs past the header on every side and is
          clipped, so only the evenly frosted middle shows. */}
      <View style={[StyleSheet.absoluteFill, styles.clip]}>
        <GlassView
          style={styles.glass}
          glassEffectStyle={{
            style: glassOn ? 'regular' : 'none',
            animate: true,
            animationDuration: GLASS_ANIMATION_SECONDS,
          }}
          colorScheme="dark"
        />
      </View>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: BLUR_TINT },
          transparentAtRest ? fadeInStyle : null,
        ]}
      />
      {transparentAtRest ? null : (
        <Animated.View style={[StyleSheet.absoluteFill, styles.solid, fadeOutStyle]} />
      )}
    </View>
  );
}

// Past this (pt) the page counts as scrolled and the glass comes on.
const HEADER_SCROLLED_THRESHOLD = 2;
const GLASS_ANIMATION_SECONDS = 0.3;
// How far the glass runs past the header's edges (pt) before being clipped.
const GLASS_BLEED = 40;

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  glass: {
    position: 'absolute',
    top: -GLASS_BLEED,
    left: -GLASS_BLEED,
    right: -GLASS_BLEED,
    bottom: -GLASS_BLEED,
  },
  solid: {
    backgroundColor: PV2.bg,
  },
});

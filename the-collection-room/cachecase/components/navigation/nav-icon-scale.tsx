import { type ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

// Bottom-bar icon sizing, shared by the tabs bar (app/(tabs)/_layout.tsx)
// and the floating bar on pushed screens (global-floating-tab-bar.tsx).
//
// Each icon is drawn at its SELECTED size and scaled down while unselected,
// so the selected state is always crisp. The scale is a transform inside a
// fixed layout box (the same box the bar always had), so growing never
// moves an icon's center, the bar's layout or a badge.

// Layout boxes — unchanged from the original bar.
export const NAV_ICON_BOX = 28;
export const NAV_GRID_ICON_BOX = 35;

// Optical sizes: ~30pt selected, ~26pt unselected.
export const NAV_ICON_SIZE = 30;
const UNSELECTED_SCALE = 26 / 30;
// The SF Symbol person reads heavier than the house and the Messages
// bubble at the same point size; drawn ~10% smaller to match them.
export const NAV_PERSON_ICON_SIZE = 27;
// The hollow CacheCase grid keeps its original proportion to the other
// icons (35 : 28).
export const NAV_GRID_ICON_SIZE = (NAV_GRID_ICON_BOX * NAV_ICON_SIZE) / NAV_ICON_BOX;

// Short ease-out, no overshoot. With the system's Reduce Motion setting on,
// the size changes at once.
const SELECT_TIMING = {
  duration: 170,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.System,
};

export function NavIconScale({
  focused,
  box = NAV_ICON_BOX,
  children,
}: {
  focused: boolean;
  box?: number;
  children: ReactNode;
}) {
  const target = focused ? 1 : UNSELECTED_SCALE;
  // First render: already at its size (no animation on mount).
  const scale = useSharedValue(target);
  useEffect(() => {
    scale.set(withTiming(target, SELECT_TIMING));
  }, [scale, target]);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <View style={[styles.box, { width: box, height: box }]}>
      <Animated.View style={animatedStyle}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Centered, and the icon may overhang the box slightly when selected
  // (30 in 28): it grows evenly around the same center.
  box: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
});

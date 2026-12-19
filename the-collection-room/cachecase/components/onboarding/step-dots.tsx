// The design's `StepDots`: 5px dots, the current one a 24px signal-blue bar;
// width and colour ease over 500ms (Tailwind `transition-all duration-500`).
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { MOTION, OB } from './onboarding-theme';

// 0 = upcoming (white/15), 1 = done (white/45), 2 = current (signal).
const COLORS = ['rgba(255,255,255,0.15)', 'rgba(255,255,255,0.45)', OB.signal];

function Dot({ state }: { state: 0 | 1 | 2 }) {
  const reduced = useReducedMotion();
  const value = useSharedValue(state);
  useEffect(() => {
    value.set(reduced ? state : withTiming(state, { duration: 500, easing: MOTION.standard }));
  }, [reduced, state, value]);
  const style = useAnimatedStyle(() => ({
    width: value.get() <= 1 ? 5 : 5 + (value.get() - 1) * 19,
    backgroundColor: interpolateColor(value.get(), [0, 1, 2], COLORS),
  }));
  return <Animated.View style={[styles.dot, style]} />;
}

export function StepDots({ total, current }: { total: number; current: number }) {
  return (
    <View
      style={styles.row}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: total, now: current + 1 }}
      accessibilityLabel={`Step ${current + 1} of ${total}`}
    >
      {Array.from({ length: total }, (_, i) => (
        <Dot key={i} state={i === current ? 2 : i < current ? 1 : 0} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 5, borderRadius: 999 },
});

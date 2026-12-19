// The design's motion, rebuilt for React Native:
//   * Rise        — `animate-rise` (fade in while moving up 14px, 520ms).
//   * RevealRoot / useReveal — IntersectionObserver against the step's
//     scroll viewport: fires once when enough of an element is visible.
//   * TypedText   — the "types itself out" values, started by useReveal.
// Every effect is skipped when the system's Reduce Motion setting is on, as
// the design's `prefers-reduced-motion` rules do.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { visibleRatio } from '@/lib/onboarding/geometry';

import { MOTION } from './onboarding-theme';

export function Rise({ delay = 0, style, children }: { delay?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (!reduced) progress.set(withDelay(delay, withTiming(1, { duration: MOTION.riseMs, easing: MOTION.rise })));
  }, [delay, progress, reduced]);
  const animated = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: (1 - progress.get()) * MOTION.riseOffset }],
  }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

type RevealEntry = { view: View | null; threshold: number; fire: () => void; y?: number; h?: number };
type RevealContextValue = { register: (entry: RevealEntry) => () => void; measure: (entry: RevealEntry) => void };
const RevealContext = createContext<RevealContextValue | null>(null);

/**
 * Wire into the step's ScrollView: pass `onScroll`/`onLayout` to it and wrap
 * its content in <RevealProvider value={…}><View ref={contentRef}>…</View>.
 */
export function useRevealRoot() {
  const entries = useRef(new Set<RevealEntry>());
  const viewport = useRef({ y: 0, h: 0 });
  const contentRef = useRef<View>(null);

  const check = useCallback(() => {
    for (const entry of entries.current) {
      if (entry.y === undefined || entry.h === undefined) continue;
      const ratio = visibleRatio({ y: entry.y, h: entry.h }, viewport.current);
      if (ratio > 0 && ratio >= entry.threshold) {
        entries.current.delete(entry);
        entry.fire();
      }
    }
  }, []);

  const value = useMemo<RevealContextValue>(() => {
    const measure = (entry: RevealEntry) => {
      const content = contentRef.current;
      if (!entry.view || !content) return;
      entry.view.measureLayout(
        content,
        (_x, y, _w, h) => {
          entry.y = y;
          entry.h = h;
          check();
        },
        () => {},
      );
    };
    return {
      measure,
      register(entry) {
        entries.current.add(entry);
        measure(entry);
        return () => {
          entries.current.delete(entry);
        };
      },
    };
  }, [check]);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      viewport.current = { y: e.nativeEvent.contentOffset.y, h: e.nativeEvent.layoutMeasurement.height };
      check();
    },
    [check],
  );
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      viewport.current = { ...viewport.current, h: e.nativeEvent.layout.height };
      check();
    },
    [check],
  );

  return { value, contentRef, onScroll, onLayout };
}

export const RevealProvider = RevealContext.Provider;

/** Becomes true once `threshold` of the element has been visible (then stays true). */
export function useReveal(threshold: number) {
  const reduced = useReducedMotion();
  const root = useContext(RevealContext);
  const [revealed, setRevealed] = useState(reduced || !root);
  const entry = useRef<RevealEntry>({ view: null, threshold, fire: () => setRevealed(true) });

  useEffect(() => {
    if (revealed || !root) return;
    return root.register(entry.current);
  }, [revealed, root]);

  const ref = useCallback((view: View | null) => {
    entry.current.view = view;
  }, []);
  const onLayout = useCallback(() => {
    if (root) root.measure(entry.current);
  }, [root]);

  return { ref, onLayout, revealed, reduced };
}

/**
 * Text that types itself out (55ms a character, after 80ms + delay) once 65%
 * of it is visible. The untyped rest is laid out but transparent, so the line
 * keeps its final width and alignment while typing — as the design's
 * invisible-copy technique does. Screen readers get the whole text at once.
 */
export function TypedText({
  text,
  delay = 0,
  style,
  containerStyle,
}: {
  text: string;
  delay?: number;
  style: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const { ref, onLayout, revealed, reduced } = useReveal(0.65);
  const [count, setCount] = useState(reduced ? text.length : 0);

  useEffect(() => {
    if (!revealed || reduced) return;
    let typed = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      typed += 1;
      setCount(typed);
      if (typed < text.length) timer = setTimeout(tick, 55);
    };
    timer = setTimeout(tick, 80 + delay);
    return () => clearTimeout(timer);
  }, [delay, reduced, revealed, text]);

  return (
    <View ref={ref} onLayout={onLayout} collapsable={false} style={containerStyle}>
      <Text style={style} accessibilityLabel={text}>
        {text.slice(0, count)}
        <Text style={{ color: 'transparent' }}>{text.slice(count)}</Text>
      </Text>
    </View>
  );
}

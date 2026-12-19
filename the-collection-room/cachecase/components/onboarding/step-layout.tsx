// The design's `StepLayout` (heroAfterCopy variant, the only one the four
// walkthrough screens use): a scrolling column of title + subtitle followed
// by the hero, above a fixed footer with a hairline top border. Every step
// opens at the top: see lib/onboarding/scroll-reset.ts.
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { shouldUndoInheritedScroll } from '@/lib/onboarding/scroll-reset';

import { RevealProvider, Rise, useRevealRoot } from './onboarding-motion';
import { FONT, OB } from './onboarding-theme';

export function StepLayout({
  title,
  subtitle,
  hero,
  footer,
  devScrollY,
}: {
  title: ReactNode;
  subtitle: string;
  hero: ReactNode;
  footer: ReactNode;
  /** Development only: open already scrolled (visual comparison captures). */
  devScrollY?: number | 'max';
}) {
  const insets = useSafeAreaInsets();
  const { value: revealValue, contentRef, onScroll, onLayout } = useRevealRoot();
  const scroll = useRef<ScrollView>(null);
  // null until the step has mounted (= "just opened").
  const openedAt = useRef<number | null>(null);
  const userDragged = useRef(false);

  useLayoutEffect(() => {
    openedAt.current = Date.now();
  }, []);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      const msSinceOpen = openedAt.current === null ? 0 : Date.now() - openedAt.current;
      if (shouldUndoInheritedScroll({ y, userDragged: userDragged.current, msSinceOpen, devCapture: devScrollY !== undefined })) {
        // Not animated: also stops the scroll animation the recycled native view carried over.
        scroll.current?.scrollTo({ x: 0, y: 0, animated: false });
        return;
      }
      onScroll(e);
    },
    [devScrollY, onScroll],
  );

  useEffect(() => {
    if (devScrollY === undefined) return;
    // After the hero has laid out.
    const t = setTimeout(() => {
      if (devScrollY === 'max') scroll.current?.scrollToEnd({ animated: false });
      else scroll.current?.scrollTo({ y: devScrollY, animated: false });
    }, 300);
    return () => clearTimeout(t);
  }, [devScrollY]);

  return (
    <View style={styles.fill}>
      <ScrollView
        ref={scroll}
        style={styles.fill}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onScrollBeginDrag={() => {
          userDragged.current = true;
        }}
        onLayout={onLayout}
        testID="onboarding-scroll"
      >
        <RevealProvider value={revealValue}>
          <View ref={contentRef} collapsable={false}>
            <View style={styles.copy} testID="onboarding-step-copy">
              <Rise>{title}</Rise>
              <Rise delay={60}>
                <Text style={styles.subtitle}>{subtitle}</Text>
              </Rise>
            </View>
            {hero}
          </View>
        </RevealProvider>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(20, insets.bottom) }]}>{footer}</View>
    </View>
  );
}

/** h1: 28px black uppercase, leading 1.02, tracking 0.005em. */
export const titleStyle = {
  fontFamily: FONT.black,
  fontSize: 28,
  lineHeight: 28.56,
  letterSpacing: 0.14,
  textTransform: 'uppercase',
} as const;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // px-6 pt-2 pb-6
  copy: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 24 },
  // mt-1 text-[24px] leading-tight font-normal text-white/95
  subtitle: { marginTop: 4, fontFamily: FONT.regular, fontSize: 24, lineHeight: 30, color: OB.white95 },
  // border-t border-white/[0.06] bg-ink px-6 pt-4
  footer: {
    borderTopWidth: 1,
    borderTopColor: OB.footerLine,
    backgroundColor: OB.ink,
    paddingHorizontal: 24,
    paddingTop: 16,
  },
});

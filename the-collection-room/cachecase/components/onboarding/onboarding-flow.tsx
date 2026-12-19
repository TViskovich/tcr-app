// The walkthrough controller (the design's src/onboarding/Onboarding.tsx):
// Welcome, then three steps under a header with a back chevron and progress
// dots. Each step slides in 28px from the side it comes from while fading in
// (420ms); Android's back button steps back before leaving.
import { useEffect, useState, type ReactNode } from "react";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ChevronLeftIcon } from "./onboarding-icons";
import {
  CollectionsStep,
  ShowcaseStep,
  UploadStep,
  WelcomeStep,
} from "./onboarding-steps";
import { MOTION, OB } from "./onboarding-theme";
import { StepDots } from "./step-dots";

const STEP_COUNT = 4;
// The header starts at the top safe-area inset, like the design's frame
// (which puts it directly under its status bar). No extra offset: on a
// 402×874pt iPhone the Upload step's heading, owner row, square carousel,
// photo dots and action row only just fit above the footer (≈646 of 649pt),
// as they do in the design; an extra 44pt pushed the action row under it.

function StepIn({ dir, children }: { dir: 1 | -1; children: ReactNode }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (!reduced)
      progress.set(
        withTiming(1, { duration: MOTION.stepInMs, easing: MOTION.rise }),
      );
  }, [progress, reduced]);
  const style = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [
      { translateX: (1 - progress.get()) * dir * MOTION.stepInOffset },
    ],
  }));
  return <Animated.View style={[styles.fill, style]}>{children}</Animated.View>;
}

/** Welcome's upper-right chip: Skip (first run) or Close (App Guide replay). */
export type OnboardingExit = { label: string; hint: string; onPress: () => void };

export function OnboardingFlow({
  exit,
  onFinish,
  initialStep = 0,
  devScrollY,
}: {
  exit: OnboardingExit;
  /** The last step's button. */
  onFinish: () => void;
  /** Development only (visual comparison captures). */
  initialStep?: number;
  devScrollY?: number | "max";
}) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(
    Math.max(0, Math.min(STEP_COUNT - 1, initialStep)),
  );
  const [dir, setDir] = useState<1 | -1>(1);
  const [devScrollPending, setDevScrollPending] = useState(
    devScrollY !== undefined,
  );

  const go = (to: number) => {
    setDevScrollPending(false);
    setDir(to > index ? 1 : -1);
    setIndex(Math.max(0, Math.min(STEP_COUNT - 1, to)));
  };

  useEffect(() => {
    if (index === 0) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      go(index - 1);
      return true;
    });
    return () => sub.remove();
  });

  const next = () => go(index + 1);
  const scrollY = devScrollPending ? devScrollY : undefined;

  return (
    <View
      style={[styles.fill, styles.screen, { paddingTop: insets.top }]}
      testID={`onboarding-step-${index}`}
    >
      {index > 0 ? (
        // grid h-14 grid-cols-[48px_1fr_48px] items-center px-2
        <View style={styles.header}>
          <View style={styles.headerSide}>
            <Pressable
              onPress={() => go(index - 1)}
              accessibilityRole="button"
              accessibilityLabel="Back"
              testID="onboarding-back"
              style={({ pressed }) => [
                styles.back,
                pressed && { backgroundColor: "rgba(255,255,255,0.05)" },
              ]}
            >
              <ChevronLeftIcon size={28} color={OB.white90} />
            </Pressable>
          </View>
          <View style={styles.headerCenter}>
            <StepDots total={STEP_COUNT - 1} current={index - 1} />
          </View>
          <View style={styles.headerSide} />
        </View>
      ) : null}

      <StepIn key={index} dir={dir}>
        {index === 0 ? <WelcomeStep next={next} exit={exit} /> : null}
        {index === 1 ? <UploadStep next={next} devScrollY={scrollY} /> : null}
        {index === 2 ? (
          <CollectionsStep next={next} devScrollY={scrollY} />
        ) : null}
        {index === 3 ? (
          <ShowcaseStep onFinish={onFinish} devScrollY={scrollY} />
        ) : null}
      </StepIn>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { backgroundColor: OB.ink },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    zIndex: 10,
  },
  headerSide: { width: 48 },
  headerCenter: { flex: 1, alignItems: "center" },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});

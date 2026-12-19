// The design's `CowgirlCarousel`: a square, looping, swipeable photo strip
// with a row of photo dots beneath it (independent of the header's step
// dots). VoiceOver users step through the photos with the adjustable
// increment/decrement actions. Same mechanics as the web original — the track is
// [last, …photos, first]; a drag follows the finger (capped at 90% of the
// width), a release past min(48px, 15% of the width) moves one photo with a
// 300ms ease-out slide, and landing on a clone snaps back to its real photo.
import { Image } from "expo-image";
import { useCallback, useEffect, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { swipeTarget, wrapPhoto } from "@/lib/onboarding/geometry";

import { ARTWORK } from "./onboarding-artwork";
import { MOTION, OB } from "./onboarding-theme";

const PHOTOS = [
  { source: ARTWORK.minifigHero, alt: "Full-length Cowgirl minifigure" },
  { source: ARTWORK.cowgirlLasso, alt: "Cowgirl minifigure holding a lasso" },
  {
    source: ARTWORK.cowgirlCloseup,
    alt: "Close-up of the Cowgirl’s face and hat",
  },
];
const COUNT = PHOTOS.length;
const TRACK = [PHOTOS[COUNT - 1], ...PHOTOS, PHOTOS[0]];

export function CowgirlCarousel() {
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [active, setActive] = useState(1);
  const position = useSharedValue(1);
  const drag = useSharedValue(0);
  const settled = useSharedValue(true);

  const showPhoto = useCallback(
    (target: number) => {
      "worklet";
      drag.set(0);
      const wrapped = wrapPhoto(target, COUNT);
      runOnJS(setActive)(wrapped);
      if (reduced) {
        position.set(wrapped);
        return;
      }
      settled.set(false);
      position.set(
        withTiming(
          target,
          { duration: 300, easing: MOTION.easeOut },
          (finished) => {
            if (!finished) return;
            position.set(wrapped);
            settled.set(true);
          },
        ),
      );
    },
    [drag, position, reduced, settled],
  );

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .failOffsetY([-10, 10])
    .onUpdate((e) => {
      if (!settled.get()) return;
      const limit = width * 0.9;
      drag.set(Math.max(-limit, Math.min(limit, e.translationX)));
    })
    .onEnd((e) => {
      if (!settled.get()) return;
      const from = position.get();
      const target = swipeTarget({
        position: from,
        dx: e.translationX,
        dy: e.translationY,
        width,
      });
      // Fold the drag into the position so the slide starts where the track
      // visibly is, not where it was before the finger moved it.
      position.set(from - drag.get() / width);
      drag.set(0);
      showPhoto(target);
    })
    .onFinalize(() => {
      // Cancelled mid-drag (e.g. the page scroll took over): drop the offset.
      if (settled.get()) drag.set(0);
    });

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -position.get() * width + drag.get() }],
  }));

  // Keeps the track aligned if the window width changes (rotation, iPad split view).
  useEffect(() => {
    position.set(active);
  }, [width]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Cowgirl photos"
        accessibilityValue={{
          text: `Photo ${active} of ${COUNT}: ${PHOTOS[active - 1].alt}`,
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          if (!settled.get()) return;
          showPhoto(
            position.get() +
              (e.nativeEvent.actionName === "increment" ? 1 : -1),
          );
        }}
      >
        <GestureDetector gesture={pan}>
          <View style={[styles.viewport, { width, height: width }]} testID="onboarding-carousel">
            <Animated.View
              style={[
                styles.track,
                { width: width * TRACK.length },
                trackStyle,
              ]}
            >
              {TRACK.map(({ source }, i) => (
                <View key={i} style={[styles.slide, { width, height: width }]}>
                  <Text style={styles.unavailable}>Photo unavailable</Text>
                  <Image
                    source={source}
                    contentFit="contain"
                    style={styles.photo}
                    accessible={false}
                  />
                </View>
              ))}
            </Animated.View>
          </View>
        </GestureDetector>
      </View>
      {/* flex justify-center: size-11 buttons, each a h-[5px] dot — w-6 signal when current, else w-[5px] white/30 */}
      <View style={styles.dots} testID="onboarding-photo-dots">
        {PHOTOS.map(({ alt }, i) => {
          const current = i + 1 === active;
          return (
            <Pressable
              key={alt}
              onPress={() => {
                if (settled.get()) showPhoto(i + 1);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Show photo ${i + 1}: ${alt}`}
              accessibilityState={{ selected: current }}
              testID={`onboarding-photo-dot-${i + 1}`}
              style={styles.dotButton}
            >
              <View
                style={[
                  styles.dot,
                  current ? styles.dotCurrent : styles.dotIdle,
                ]}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: { overflow: "hidden", backgroundColor: "#000" },
  track: { flexDirection: "row", height: "100%" },
  slide: { alignItems: "center", justifyContent: "center" },
  unavailable: { position: "absolute", fontSize: 14, color: OB.mute },
  photo: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#000",
  },
  dots: { flexDirection: "row", justifyContent: "center" },
  dotButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { height: 5, borderRadius: 999 },
  dotCurrent: { width: 24, backgroundColor: OB.signal },
  dotIdle: { width: 5, backgroundColor: "rgba(255,255,255,0.3)" },
});

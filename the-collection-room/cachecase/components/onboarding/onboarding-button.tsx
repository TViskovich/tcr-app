// The design's `OnboardingButton`: a dark pill (radial highlight over a
// vertical gradient) inside a 2px iridescent conic-gradient border, with a
// 1px inner light ring and a soft drop shadow. React Native has no conic
// gradients, so the whole face is drawn in one SVG at the button's measured
// size; the conic border is ~180 thin wedges clipped to the pill.
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { ClipPath, Defs, LinearGradient, Polygon, RadialGradient, Rect, Stop, G } from 'react-native-svg';

import { conicWedges, farthestCornerEllipse } from '@/lib/onboarding/geometry';

import { BUTTON_CONIC, FONT, OB } from './onboarding-theme';

const BORDER = 2;

const ButtonFace = memo(function ButtonFace({ width, height }: { width: number; height: number }) {
  const r = height / 2;
  const inner = { x: BORDER, y: BORDER, w: width - 2 * BORDER, h: height - 2 * BORDER, r: r - BORDER };
  const wedges = useMemo(
    () => conicWedges(width / 2, height / 2, Math.hypot(width, height), 18, BUTTON_CONIC, 180),
    [width, height],
  );
  // radial-gradient(ellipse at 24% 0%, #38444e, transparent 65%) on the padding box.
  const radialCx = inner.x + inner.w * 0.24;
  const { rx, ry } = farthestCornerEllipse(inner.w * 0.24, 0, inner.w, inner.h);

  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <ClipPath id="outer">
          <Rect x={0} y={0} width={width} height={height} rx={r} ry={r} />
        </ClipPath>
        <LinearGradient id="body" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#282e35" />
          <Stop offset="0.76" stopColor="#14171d" />
          <Stop offset="1" stopColor="#262a31" />
        </LinearGradient>
        <RadialGradient id="glow" gradientUnits="userSpaceOnUse" cx={radialCx} cy={inner.y} fx={radialCx} fy={inner.y} rx={rx} ry={ry}>
          <Stop offset="0" stopColor="#38444e" stopOpacity={1} />
          <Stop offset="0.65" stopColor="#38444e" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <G clipPath="url(#outer)">
        {wedges.map((w, i) => (
          <Polygon key={i} points={w.points} fill={w.color} />
        ))}
      </G>
      <Rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} rx={inner.r} ry={inner.r} fill="url(#body)" />
      <Rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} rx={inner.r} ry={inner.r} fill="url(#glow)" />
      {/* box-shadow: inset 0 0 0 1px #ffffff2e */}
      <Rect
        x={inner.x + 0.5}
        y={inner.y + 0.5}
        width={inner.w - 1}
        height={inner.h - 1}
        rx={inner.r - 0.5}
        ry={inner.r - 0.5}
        fill="none"
        stroke="rgba(255,255,255,0.18)"
        strokeWidth={1}
      />
    </Svg>
  );
});

export function OnboardingButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!size || size.width !== width || size.height !== height) setSize({ width, height });
  };

  return (
    <Pressable
      onPress={onPress}
      onLayout={onLayout}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={styles.button}
    >
      {({ pressed }) => (
        <>
          {size ? <ButtonFace width={size.width} height={size.height} /> : null}
          <Text style={styles.label}>{label}</Text>
          {/* active:brightness-95 */}
          {pressed ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pressed]} /> : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // mx-auto min-h-14 w-3/4 rounded-full border-2 px-4 py-2.5, shadow 0 4px 14px #0008
  button: {
    alignSelf: 'center',
    width: '75%',
    minHeight: 56,
    borderRadius: 999,
    paddingHorizontal: 16 + BORDER,
    paddingVertical: 10 + BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 4px 14px rgba(0,0,0,0.533)',
  },
  label: {
    fontFamily: FONT.extrabold,
    fontSize: 17,
    lineHeight: 25.5,
    color: OB.white,
    textAlign: 'center',
  },
  pressed: { borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.05)' },
});

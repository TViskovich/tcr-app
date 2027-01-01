import { StyleSheet } from 'react-native';
import Svg, { Defs, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';

import {
  GLOW_BORDER_LINE_WIDTH,
  GLOW_BORDER_PAD,
  GLOW_BORDER_STROKES,
  GLOW_BORDER_STOPS,
} from '@/components/ui/glow-border';

// An illuminated-glass outline along the Item Detail information panel's
// rounded top: cyan at the upper-left, blue across the top, violet at the
// upper-right, fading out down both sides. Same colours and glow layers as
// the bottom navigation bars (components/ui/glow-border.tsx). Static (no
// animation), drawn once; it scrolls with the panel like any view.

// How far down the sides the outline reaches before it has faded out.
const SIDE_FADE_HEIGHT = 150;
// Room above the panel for the outer glow to spill into (over the hero's
// bottom edge, which the panel already overlaps).
const GLOW_PAD = GLOW_BORDER_PAD;

type Props = {
  width: number;
  // The panel's top corner radius.
  radius: number;
  // How far down the sides the outline reaches (a short panel, such as
  // Collection Detail's filter row, fades out within its own height).
  sideFadeHeight?: number;
};

export function ItemPanelGlowBorder({ width, radius, sideFadeHeight = SIDE_FADE_HEIGHT }: Props) {
  if (width <= 0) return null;
  const height = sideFadeHeight + GLOW_PAD;
  // The sharp line's centre sits half its width inside the panel's outer
  // boundary, so the line itself is flush with the edge and the rounded
  // corners match the panel's own 30pt radius.
  const inset = GLOW_BORDER_LINE_WIDTH / 2;
  const top = GLOW_PAD + inset;
  const left = inset;
  const right = width - inset;
  const r = radius - inset;
  const d = [
    `M ${left} ${height}`,
    `L ${left} ${top + r}`,
    `A ${r} ${r} 0 0 1 ${left + r} ${top}`,
    `L ${right - r} ${top}`,
    `A ${r} ${r} 0 0 1 ${right} ${top + r}`,
    `L ${right} ${height}`,
  ].join(' ');

  return (
    <Svg
      pointerEvents="none"
      width={width}
      height={height}
      style={[styles.svg, { top: -GLOW_PAD }]}>
      <Defs>
        <LinearGradient id="panelGlowStroke" x1="0" y1="0" x2={width} y2="0" gradientUnits="userSpaceOnUse">
          {GLOW_BORDER_STOPS.map((stop) => (
            <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
          ))}
        </LinearGradient>
        {/* Full strength along the top and corners, fading to nothing down
            the sides. */}
        <LinearGradient id="panelGlowFade" x1="0" y1="0" x2="0" y2={height} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
          <Stop offset={String(Math.min(1, (GLOW_PAD + radius) / height))} stopColor="#FFFFFF" stopOpacity="1" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
        <Mask id="panelGlowMask" maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
          <Rect x="0" y="0" width={width} height={height} fill="url(#panelGlowFade)" />
        </Mask>
      </Defs>
      <G mask="url(#panelGlowMask)">
        {GLOW_BORDER_STROKES.map((s) => (
          <Path
            key={s.width}
            d={d}
            fill="none"
            stroke="url(#panelGlowStroke)"
            strokeWidth={s.width}
            strokeOpacity={s.opacity}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </G>
    </Svg>
  );
}

const styles = StyleSheet.create({
  svg: {
    position: 'absolute',
    left: 0,
  },
});

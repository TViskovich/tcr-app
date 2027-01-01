import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// CacheCase's illuminated-glass outline: cyan on the left, blue in the
// middle, violet on the right, as a sharp ~1.25pt line with two wider,
// fainter copies of the same shape behind it for the glow. Static, never
// animated. Shared by the Item Detail information panel
// (components/item-detail/item-panel-glow-border.tsx) and both floating
// bottom navigation bars, so they can't drift apart.

export const GLOW_BORDER_COLORS = {
  cyan: '#6FE3F2',
  blue: '#5B8CFF',
  violet: '#A880FF',
} as const;

// Back to front: wide faint glow, narrower glow, the sharp line.
export const GLOW_BORDER_STROKES = [
  { width: 7, opacity: 0.09 },
  { width: 3.5, opacity: 0.18 },
  { width: 1.25, opacity: 0.78 },
] as const;

// The sharp line's width. Its centre sits half of this inside the shape's
// outer boundary, so the line itself is flush with the edge.
export const GLOW_BORDER_LINE_WIDTH = GLOW_BORDER_STROKES[GLOW_BORDER_STROKES.length - 1].width;

// Room outside the shape for the outer glow.
export const GLOW_BORDER_PAD = 6;

// The cyan → blue → violet gradient stops, for a horizontal <LinearGradient>.
// Data, not a component: react-native-svg reads a gradient's stops from its
// direct <Stop> children only, so callers map these to <Stop> inline.
export const GLOW_BORDER_STOPS = [
  { offset: '0', color: GLOW_BORDER_COLORS.cyan },
  { offset: '0.5', color: GLOW_BORDER_COLORS.blue },
  { offset: '1', color: GLOW_BORDER_COLORS.violet },
] as const;

/**
 * The glow outline around a fully rounded (pill) shape. Lay it over the
 * shape as an absolutely positioned sibling filling the same box; it
 * measures itself and draws the outline (plus its outer glow) around that
 * box's edge. Decorative: never takes touches, never affects layout.
 */
export function GlowPillBorder({ radius }: { radius: number }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const inset = GLOW_BORDER_LINE_WIDTH / 2;
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
      }}>
      {size && size.width > 0 && size.height > 0 ? (
        <Svg
          width={size.width + GLOW_BORDER_PAD * 2}
          height={size.height + GLOW_BORDER_PAD * 2}
          style={styles.svg}>
          <Defs>
            <LinearGradient
              id="glowPillStroke"
              x1={GLOW_BORDER_PAD}
              y1="0"
              x2={GLOW_BORDER_PAD + size.width}
              y2="0"
              gradientUnits="userSpaceOnUse">
              {GLOW_BORDER_STOPS.map((stop) => (
                <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
              ))}
            </LinearGradient>
          </Defs>
          {GLOW_BORDER_STROKES.map((s) => (
            <Rect
              key={s.width}
              x={GLOW_BORDER_PAD + inset}
              y={GLOW_BORDER_PAD + inset}
              width={size.width - inset * 2}
              height={size.height - inset * 2}
              rx={Math.max(0, radius - inset)}
              ry={Math.max(0, radius - inset)}
              fill="none"
              stroke="url(#glowPillStroke)"
              strokeWidth={s.width}
              strokeOpacity={s.opacity}
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  svg: {
    position: 'absolute',
    top: -GLOW_BORDER_PAD,
    left: -GLOW_BORDER_PAD,
  },
});

import type { ColorValue } from 'react-native';
import Svg, { Path } from 'react-native-svg';

// TEMPORARY CacheBooth tab icon (Community Expansion): an angular, asymmetric
// outline that reads as an abstract flag / forward arrow. Swap it for the final artwork by
// replacing PATH (and VIEWBOX if the new art uses a different box), or by
// pointing the tab's tabBarIcon at a different component. The props match
// what a tab bar's tabBarIcon receives, so callers need no changes.
//
// Colors are never hardcoded here: the floating tab bar passes `color`
// (its muted inactive gray, or the tab's accent when focused) and wraps the
// icon in its own selection glow, exactly as it does for the other icons.
const VIEWBOX = 64;
const PATH = 'M9 51 L25 12 L57 22 L54 27 L40 31 L50 36 L48 41 Z';
const STROKE_WIDTH = 2.4;

type Props = {
  color: ColorValue;
  // Same default as the bar's ICON_SIZE, so it matches the neighboring
  // icons' footprint when the caller passes nothing.
  size?: number;
};

export function PlaceholderNavIcon({ color, size = 28 }: Props) {
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}>
      <Path
        d={PATH}
        fill="none"
        stroke={color}
        strokeWidth={STROKE_WIDTH}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
}

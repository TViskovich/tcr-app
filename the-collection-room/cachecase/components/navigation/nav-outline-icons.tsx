import Svg, { Line, Path } from 'react-native-svg';

// Outline bottom-bar icon drawn with react-native-svg (already a dependency,
// as for CacheCaseGridIcon): Messages. 24-unit grid with round caps/joins, at
// the bar's ICON_SIZE, so it sits at the same optical size as the SF Symbol
// Home and Dashboard icons beside it. Stroke only, no
// fill; `color` is the bar's active accent or inactive gray.

const VIEWBOX = '0 0 24 24';
const STROKE_WIDTH = 1.4;

type Props = { color: string; size?: number };

// Rounded speech bubble with a small tail at the bottom-left and three short
// lines inside.
export function MessagesNavIcon({ color, size = 28 }: Props) {
  return (
    <Svg width={size} height={size} viewBox={VIEWBOX} fill="none">
      <Path
        d="M5.6 3.75H18.4A3.1 3.1 0 0 1 21.5 6.85V13.9A3.1 3.1 0 0 1 18.4 17H11.2L7.4 20.25V17H5.6A3.1 3.1 0 0 1 2.5 13.9V6.85A3.1 3.1 0 0 1 5.6 3.75Z"
        stroke={color}
        strokeWidth={STROKE_WIDTH}
        strokeLinejoin="round"
      />
      {[7.75, 10.4, 13.05].map((y) => (
        <Line
          key={y}
          x1={6.6}
          y1={y}
          x2={17.4}
          y2={y}
          stroke={color}
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
        />
      ))}
    </Svg>
  );
}

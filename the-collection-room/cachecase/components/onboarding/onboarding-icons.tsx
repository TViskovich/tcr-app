// The design export's own line icons (src/components/icons.tsx), unchanged:
// 24-unit viewBox, 1.6 stroke, round caps and joins.
import Svg, { Circle, Path } from 'react-native-svg';

type IconProps = { size: number; color: string };

function Icon({ size, color, children }: IconProps & { children: React.ReactNode }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </Svg>
  );
}

export const ChevronLeftIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M15 5l-7 7 7 7" strokeWidth={2} />
  </Icon>
);

export const UserIcon = (p: IconProps) => (
  <Icon {...p}>
    <Circle cx="12" cy="8" r="4" />
    <Path d="M4 20.5c0-3.6 3.6-6 8-6s8 2.4 8 6" />
  </Icon>
);

export const TagIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M3.5 12.6V4.5a1 1 0 011-1h8.1l8 8a1.4 1.4 0 010 2l-7.1 7.1a1.4 1.4 0 01-2 0z" />
    <Circle cx="8" cy="8" r="1.4" />
  </Icon>
);

export const ChatIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 4c4.7 0 8.5 3.1 8.5 7s-3.8 7-8.5 7c-1 0-2-.1-2.9-.4L4.5 19.5l1.3-3.6C4.4 14.6 3.5 12.9 3.5 11c0-3.9 3.8-7 8.5-7z" />
  </Icon>
);

export const HeartIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0112 7.3a4.3 4.3 0 017.5 2.5C19.5 15.4 12 20 12 20z" />
  </Icon>
);

export const ShareIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 3.5v11M8 7.5l4-4 4 4M7 10.5H5.5v10h13v-10H17" />
  </Icon>
);

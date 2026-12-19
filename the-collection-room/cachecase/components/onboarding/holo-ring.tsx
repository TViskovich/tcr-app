// The design's `.holo-ring`: a 1px border painted with
// linear-gradient(110deg, #ff6ad5, #ffc46b 30%, #6ef3ff 62%, #a98bff) around a
// solid fill. The 110deg direction depends on the box's aspect ratio, so the
// gradient end points are computed from the measured size.
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { cssLinearGradientPoints } from '@/lib/onboarding/geometry';

import { HOLO_RING } from './onboarding-theme';

export function HoloRing({
  fill,
  radius,
  style,
  innerStyle,
  children,
}: {
  fill: string;
  radius: number;
  style?: StyleProp<ViewStyle>;
  innerStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const [size, setSize] = useState({ w: 1, h: 1 });
  const { start, end } = cssLinearGradientPoints(HOLO_RING.angle, size.w, size.h);
  return (
    <LinearGradient
      colors={HOLO_RING.colors}
      locations={HOLO_RING.locations}
      start={start}
      end={end}
      style={[{ borderRadius: radius, padding: 1 }, style]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.w || height !== size.h) setSize({ w: width, h: height });
      }}
    >
      <View style={[{ flex: 1, borderRadius: radius - 1, backgroundColor: fill }, innerStyle]}>{children}</View>
    </LinearGradient>
  );
}

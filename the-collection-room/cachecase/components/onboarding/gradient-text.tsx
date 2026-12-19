// CSS `bg-clip-text` with the design's collector gradient: the text masks a
// horizontal LinearGradient. `inline` sizes the gradient to the text (the
// design's `inline-block` titles); otherwise it spans the full width and the
// text sits inside it (the Welcome tagline, a block-level paragraph).
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import {
  Platform,
  Text,
  View,
  type AccessibilityRole,
  type StyleProp,
  type TextStyle,
} from "react-native";

import { COLLECTOR_GRADIENT, OB } from "./onboarding-theme";

// The titles' line box (leading 1.02) is shorter than Nunito's glyphs: round
// letters (O, D, G, P, U) overshoot the cap height and rise above it. The mask
// and the gradient only paint inside their own bounds, so on iOS those tops
// were sliced flat. Both get this much transparent room above and below the
// text, and the negative margin gives it back, so layout is unchanged.
const BLEED = 8;

export function GradientText({
  children,
  style,
  inline = false,
  accessibilityRole,
  numberOfLines,
}: {
  children: string;
  style: StyleProp<TextStyle>;
  inline?: boolean;
  accessibilityRole?: AccessibilityRole;
  numberOfLines?: number;
}) {
  const wrapper = inline
    ? { alignSelf: "flex-start" as const, maxWidth: "100%" as const }
    : { width: "100%" as const };

  // Web (used only by the UI test harness) has no masked view: plain text.
  if (Platform.OS === "web") {
    return (
      <View style={wrapper}>
        <Text
          style={[style, { color: OB.white }]}
          accessibilityRole={accessibilityRole}
          numberOfLines={numberOfLines}
        >
          {children}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={wrapper}
      accessible
      accessibilityRole={accessibilityRole}
      accessibilityLabel={children}
    >
      <MaskedView
        style={{ marginVertical: -BLEED }}
        maskElement={
          <Text
            style={[style, { paddingVertical: BLEED }]}
            numberOfLines={numberOfLines}
          >
            {children}
          </Text>
        }
      >
        <LinearGradient
          colors={COLLECTOR_GRADIENT.colors}
          locations={COLLECTOR_GRADIENT.locations}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
        >
          {/* Invisible copy that gives the gradient the text's exact size. */}
          <Text
            style={[style, { opacity: 0, paddingVertical: BLEED }]}
            numberOfLines={numberOfLines}
            importantForAccessibility="no"
          >
            {children}
          </Text>
        </LinearGradient>
      </MaskedView>
    </View>
  );
}

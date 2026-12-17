import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { BoothDirectoryAction, BoothDirectoryContent } from './cachebooth-content';
import { CB, CB_FONT } from './cachebooth-theme';

const PANEL_RADIUS = 3;
const PANEL_PADDING = 15;
const BUTTON_HEIGHT = 36;
const BUTTON_MIN_WIDTH = 96;
const BUTTON_RADIUS = 10;
const BUTTON_BORDER = 1.5;

type Props = {
  content: BoothDirectoryContent;
  // Wires up the Visit Booth button. Without it, Visit Booth is a placeholder.
  onVisitBooth?: () => void;
};

// A booth's directory: heading, columns of sections with entries, and
// (when the content has actions) a divider and centered buttons. The entries
// and the Message button are visual placeholders with no press handlers;
// Visit Booth is the only control that can do anything, and only when
// onVisitBooth is given.
export function BoothDirectory({ content, onVisitBooth }: Props) {
  return (
    <View style={styles.panel}>
      <Text style={styles.heading} accessibilityRole="header">
        {content.heading}
      </Text>
      <View style={styles.columns}>
        {content.columns.map((column, ci) => (
          <View key={ci} style={[styles.column, { flex: column.flex ?? 1 }]}>
            {column.sections.map((section) => (
              <View key={section.title} style={styles.section}>
                <Text style={styles.sectionTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {section.title}
                </Text>
                {section.entries.map((entry) => (
                  <Text
                    key={entry}
                    style={styles.entry}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}>
                    {`› ${entry}`}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        ))}
      </View>
      {content.actions.length > 0 ? (
        <>
          <View style={styles.divider} />
          <View style={styles.actions}>
            {content.actions.map((action) => (
              <DirectoryButton
                key={action.kind}
                action={action}
                onPress={action.kind === 'visit-booth' ? onVisitBooth : undefined}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

// Brand-foil outline around a dark interior (same treatment as the selected
// CacheBooth section tab). Without onPress it isn't pressable and is
// announced as an unavailable button.
function DirectoryButton({ action, onPress }: { action: BoothDirectoryAction; onPress?: () => void }) {
  const face = (
    <LinearGradient colors={[...CB.foil]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.buttonBorder}>
      <View style={styles.buttonFill}>
        <Text style={styles.buttonLabel} numberOfLines={1}>
          {action.label}
        </Text>
      </View>
    </LinearGradient>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => pressed && styles.pressed}
        accessibilityRole="button"
        accessibilityLabel={action.label}>
        {face}
      </Pressable>
    );
  }
  return (
    <View accessible accessibilityRole="button" accessibilityLabel={action.label} accessibilityState={{ disabled: true }}>
      {face}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderRadius: PANEL_RADIUS,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: CB.bannerBorder,
    backgroundColor: CB.directoryFill,
    paddingHorizontal: PANEL_PADDING,
    paddingTop: 18,
    paddingBottom: PANEL_PADDING,
  },
  heading: {
    color: CB.textPrimary,
    fontSize: 25,
    ...CB_FONT.condensedBold,
  },
  columns: {
    flexDirection: 'row',
    marginTop: 14,
    gap: 8,
  },
  column: {
    minWidth: 0,
    gap: 14,
  },
  section: {
    gap: 4,
  },
  sectionTitle: {
    color: CB.textSecondary,
    fontSize: 17,
    lineHeight: 22,
    marginBottom: 2,
    ...CB_FONT.condensedDemi,
  },
  entry: {
    color: CB.directoryEntry,
    fontSize: 16,
    lineHeight: 21,
    ...CB_FONT.condensedMedium,
  },
  divider: {
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: CB.bannerBorder,
    marginTop: 24,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 11,
    marginTop: 14,
  },
  buttonBorder: {
    height: BUTTON_HEIGHT,
    minWidth: BUTTON_MIN_WIDTH,
    borderRadius: BUTTON_RADIUS,
    padding: BUTTON_BORDER,
  },
  buttonFill: {
    flex: 1,
    borderRadius: BUTTON_RADIUS - BUTTON_BORDER,
    backgroundColor: CB.bg,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: {
    color: CB.textPrimary,
    fontSize: 17,
    ...CB_FONT.condensedBold,
  },
  pressed: {
    opacity: 0.75,
  },
});

import { LinearGradient } from 'expo-linear-gradient';
import { Platform, StyleSheet, Text, View } from 'react-native';

import type { BoothDirectoryContent } from './cachebooth-content';
import { CB } from './cachebooth-theme';

// Relative column widths (official CacheCase booth reference): the middle
// column carries the longest entry names.
const COLUMN_FLEX = [1, 1.35, 1.1];
const PANEL_RADIUS = 3;
const PANEL_PADDING = 15;
const BUTTON_HEIGHT = 36;
const BUTTON_MIN_WIDTH = 96;
const BUTTON_RADIUS = 10;
const BUTTON_BORDER = 1.5;

// Condensed lettering to match the booth banner nameplate. Avenir Next
// Condensed ships with iOS; other platforms fall back to the system font.
const HEADING_FONT = Platform.select({
  ios: { fontFamily: 'AvenirNextCondensed-Bold' },
  default: { fontWeight: '800' as const },
});
const SECTION_FONT = Platform.select({
  ios: { fontFamily: 'AvenirNextCondensed-DemiBold' },
  default: { fontWeight: '700' as const },
});
const ENTRY_FONT = Platform.select({
  ios: { fontFamily: 'AvenirNextCondensed-Medium' },
  default: { fontWeight: '500' as const },
});

// A booth's expanded directory: heading, columns of sections with entries,
// a divider and centered action buttons. Everything is display only — the
// entries and buttons are visual placeholders with no press handlers, so
// nothing here can navigate, message or open anything.
export function BoothDirectory({ content }: { content: BoothDirectoryContent }) {
  return (
    <View style={styles.panel}>
      <Text style={styles.heading} accessibilityRole="header">
        {content.heading}
      </Text>
      <View style={styles.columns}>
        {content.columns.map((column, ci) => (
          <View key={ci} style={[styles.column, { flex: COLUMN_FLEX[ci] ?? 1 }]}>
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
            {content.actions.map((label) => (
              <PlaceholderButton key={label} label={label} />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

// Brand-foil outline around a dark interior (same treatment as the selected
// CacheBooth section tab). Not pressable: announced as an unavailable button.
function PlaceholderButton({ label }: { label: string }) {
  return (
    <LinearGradient
      colors={[...CB.foil]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.buttonBorder}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: true }}>
      <View style={styles.buttonFill}>
        <Text style={styles.buttonLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </LinearGradient>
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
    ...HEADING_FONT,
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
    ...SECTION_FONT,
  },
  entry: {
    color: CB.directoryEntry,
    fontSize: 16,
    lineHeight: 21,
    ...ENTRY_FONT,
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
    ...HEADING_FONT,
  },
});

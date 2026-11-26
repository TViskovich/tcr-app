import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { type Href, Stack } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { BackButton } from '@/components/ui/back-button';
import type { LegalDocument, PolicyBlock } from '@/lib/legal-documents';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';

// Native reader for a bundled legal document (lib/legal-documents). The full
// text ships with the app, so it reads the same with or without a network
// connection. Used signed out from Create Account (app/(auth)/policy) and
// signed in from Legal & Policies (app/account/policy).
//
// Text uses the system font size (Dynamic Type) with no fixed heights, and
// section headings are announced as headings, so VoiceOver's rotor can jump
// between sections. Body text and list items scale without limit; titles and
// headings stop at 2× (HEADING_MAX_SCALE), because at the largest
// accessibility sizes an uncapped 26-pt title breaks words mid-letter
// ("CacheC/ase") — they still grow to well above the body's default size.
const HEADING_MAX_SCALE = 2;
// Changing the system text size while this screen is open grows the text
// but leaves already-measured lines at their old height, clipping them
// (seen in the iOS simulator; React Native's own LogBox clips the same way).
// Keying the content on the font scale lays it out again when it changes.

type Props = {
  document: LegalDocument | null;
  // Where Back goes when there's no screen to return to (e.g. opened cold).
  fallbackHref: Href;
  // Signed-in screens sit above the floating tab bar.
  reserveTabBar?: boolean;
};

export function PolicyReader({ document, fallbackHref, reserveTabBar = false }: Props) {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const bottomPad = (reserveTabBar ? TAB_BAR_HEIGHT : 0) + insets.bottom + 32;
  const shortTitle = document ? document.title.replace(/^CacheCase /, '') : 'Policy';

  return (
    <SafeAreaView key={fontScale} style={styles.container} edges={['top']}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <BackButton fallbackHref={fallbackHref} />
        <Text style={styles.headerTitle} numberOfLines={1} maxFontSizeMultiplier={HEADING_MAX_SCALE} accessibilityRole="header">
          {shortTitle}
        </Text>
        <View style={styles.headerSpacer} />
      </View>
      {document ? (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
          accessibilityLabel={document.title}>
          <Text style={styles.title} maxFontSizeMultiplier={HEADING_MAX_SCALE} accessibilityRole="header">
            {document.title}
          </Text>
          {document.dateLines.map((line) => (
            <Text key={line} style={styles.dateLine}>
              {line}
            </Text>
          ))}
          {document.status === 'draft' ? (
            <View style={styles.draftBanner} accessibilityRole="alert">
              <Text style={styles.draftText}>
                Draft — this document hasn’t been finalized or published yet.
              </Text>
            </View>
          ) : null}
          {document.blocks.map((block, i) => (
            <Block key={i} block={block} />
          ))}
          <Text style={styles.footer} selectable>
            Also published at {document.url}
          </Text>
        </ScrollView>
      ) : (
        <View style={styles.missing}>
          <Text style={styles.paragraph}>This document isn’t available.</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

function Block({ block }: { block: PolicyBlock }) {
  switch (block.kind) {
    case 'heading':
      return (
        <Text style={styles.heading} maxFontSizeMultiplier={HEADING_MAX_SCALE} accessibilityRole="header">
          {block.text}
        </Text>
      );
    case 'subheading':
      return (
        <Text style={styles.subheading} maxFontSizeMultiplier={HEADING_MAX_SCALE} accessibilityRole="header">
          {block.text}
        </Text>
      );
    case 'list':
      return (
        <View style={styles.list}>
          {block.items.map((item) => (
            <View key={item} style={styles.listItem}>
              {/* Decorative bullet: a character, so it scales and lines up with
                  the first line at every text size, hidden from VoiceOver. */}
              <Text style={styles.bullet} accessibilityElementsHidden importantForAccessibility="no">
                •
              </Text>
              <Text style={styles.listText} selectable>
                {item}
              </Text>
            </View>
          ))}
        </View>
      );
    case 'paragraph':
      return (
        <Text style={[styles.paragraph, block.strong && styles.strong]} selectable>
          {block.lead ? <Text style={styles.strong}>{block.lead} </Text> : null}
          {block.text}
        </Text>
      );
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PV2.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  headerTitle: { flex: 1, textAlign: 'center', color: PV2.textPrimary, fontSize: 17, fontWeight: '700' },
  headerSpacer: { width: 36 },
  content: { paddingHorizontal: 20, paddingTop: 8 },
  title: { color: PV2.textPrimary, fontSize: 26, fontWeight: '700', lineHeight: 32, marginBottom: 8 },
  dateLine: { color: PV2.textSecondary, fontSize: 14, lineHeight: 20 },
  draftBanner: {
    marginTop: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PV2.collectorPanelBorder,
    backgroundColor: PV2.collectorPanelBg,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  draftText: { color: PV2.textPrimary, fontSize: 14, lineHeight: 20 },
  heading: { color: PV2.textPrimary, fontSize: 20, fontWeight: '700', lineHeight: 26, marginTop: 28, marginBottom: 4 },
  subheading: { color: PV2.textPrimary, fontSize: 16, fontWeight: '700', lineHeight: 22, marginTop: 18 },
  paragraph: { color: PV2.textSecondary, fontSize: 16, lineHeight: 24, marginTop: 10 },
  strong: { color: PV2.textPrimary, fontWeight: '700' },
  list: { marginTop: 8, gap: 6 },
  listItem: { flexDirection: 'row', gap: 10, paddingLeft: 4 },
  bullet: { color: PV2.textTertiary, fontSize: 16, lineHeight: 24 },
  listText: { flex: 1, color: PV2.textSecondary, fontSize: 16, lineHeight: 24 },
  footer: { color: PV2.textTertiary, fontSize: 13, lineHeight: 18, marginTop: 32 },
  missing: { padding: 20 },
});

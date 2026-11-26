import { type ComponentProps } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { type Href, Stack, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { BackButton } from '@/components/ui/back-button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { CACHECASE_CONTACT_URL } from '@/lib/cachecase-website';
import { type LegalDocumentId } from '@/lib/legal-documents';
import { openWebPage } from '@/lib/open-web-page';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';

// Dashboard → Legal & Policies. The Privacy Policy, Terms of Service and
// Community Guidelines open in the in-app policy reader from copies bundled
// with the app (lib/legal-documents), so they read offline. Contact &
// Support opens the website's contact page in the in-app browser.

type IconName = ComponentProps<typeof IconSymbol>['name'];

type Row = { key: string; title: string; detail: string; icon: IconName } & (
  | { document: LegalDocumentId }
  | { url: string }
);

const ROWS: Row[] = [
  { key: 'privacy', title: 'Privacy Policy', detail: 'How CacheCase handles your information', icon: 'lock.fill', document: 'privacy-policy' },
  { key: 'terms', title: 'Terms of Service', detail: 'The terms for using CacheCase', icon: 'doc.text', document: 'terms-of-service' },
  {
    key: 'guidelines',
    title: 'Community Guidelines',
    detail: 'What’s allowed on CacheCase',
    icon: 'person.2.fill',
    document: 'community-guidelines',
  },
  { key: 'contact', title: 'Contact & Support', detail: 'Get in touch with the CacheCase team', icon: 'paperplane.fill', url: CACHECASE_CONTACT_URL },
];

export default function LegalPoliciesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  function open(row: Row) {
    if ('document' in row) {
      router.push({ pathname: '/account/policy/[document]', params: { document: row.document } } as Href);
    } else {
      void openWebPage(row.url);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <BackButton fallbackHref="/(tabs)/dashboard" />
        <Text style={styles.headerTitle} accessibilityRole="header">
          Legal & Policies
        </Text>
        <View style={styles.headerSpacer} />
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_HEIGHT + insets.bottom + 24 }]}>
        <Text style={styles.body}>CacheCase’s policies are stored in the app, so you can read them without a connection.</Text>
        <View style={styles.card}>
          {ROWS.map((link, i) => (
            <Pressable
              key={link.key}
              onPress={() => open(link)}
              style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && styles.pressed]}
              accessibilityRole={'document' in link ? 'button' : 'link'}
              accessibilityLabel={link.title}
              accessibilityHint={'document' in link ? `Opens the ${link.title}` : 'Opens cachecase.com in the in-app browser'}>
              <View style={styles.iconTile}>
                <IconSymbol name={link.icon} size={16} color={PV2.textPrimary} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{link.title}</Text>
                <Text style={styles.rowDetail}>{link.detail}</Text>
              </View>
              <IconSymbol name="chevron.right" size={13} color={PV2.textTertiary} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PV2.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  headerTitle: { flex: 1, textAlign: 'center', color: PV2.textPrimary, fontSize: 17, fontWeight: '700' },
  headerSpacer: { width: 36 },
  content: { padding: 20, gap: 12 },
  body: { color: PV2.textSecondary, fontSize: 14, lineHeight: 20 },
  card: {
    borderRadius: 14,
    backgroundColor: PV2.collectorPanelBg,
    borderWidth: 1,
    borderColor: PV2.collectorPanelBorder,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 44 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: PV2.collectorPanelBorder },
  iconTile: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PV2.collectorPanelBorder,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { color: PV2.textPrimary, fontSize: 16, fontWeight: '500' },
  rowDetail: { color: PV2.textSecondary, fontSize: 13 },
  pressed: { opacity: 0.75 },
});

import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { type Href, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DataExportPanel } from '@/components/account/data-export-panel';
import { SupportEmailLine } from '@/components/account/support-email-line';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAccountLifecycle } from '@/lib/account-lifecycle';
import { useAuth } from '@/lib/auth';
import { type LegalDocumentId } from '@/lib/legal-documents';
import { MINIMUM_AGE } from '@/lib/legal-policies';
import { acknowledgePolicies, appHasRequiredVersions } from '@/lib/policy-acknowledgment';

// The only screen (with the policy readers and Delete Account) an existing
// collector sees while updated policies are in effect and not yet
// acknowledged — app/_layout.tsx redirects here, and back to the app once
// the server records the acknowledgment. The server is what enforces it
// (20261205113000_policy_acknowledgment.sql); this screen is how to resolve it.

const DOCUMENTS: { id: LegalDocumentId; title: string }[] = [
  { id: 'terms-of-service', title: 'Terms of Service' },
  { id: 'privacy-policy', title: 'Privacy Policy' },
  { id: 'community-guidelines', title: 'Community Guidelines' },
];

const FAILURE_COPY = {
  outdated: 'These policies have been updated again. Update CacheCase to continue.',
  age_confirmation_required: `Confirm that you are at least ${MINIMUM_AGE} years old to continue.`,
  account_unavailable: 'This account can’t accept the policies right now.',
  not_authenticated: 'Your session has ended. Sign in again to continue.',
  network: 'We couldn’t save your acceptance. Check your connection and try again.',
} as const;

export function PolicyAcknowledgmentScreen() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  const { policy, refresh } = useAccountLifecycle();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // This build can only record agreement to the documents it carries.
  const canAgree = !!policy && appHasRequiredVersions(policy);
  const canSubmit = canAgree && ageConfirmed && agreed && !saving;

  async function accept() {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    const result = await acknowledgePolicies();
    if (!result.ok) {
      setSaving(false);
      setError(FAILURE_COPY[result.reason]);
      return;
    }
    await refresh();
    setSaving(false);
  }

  function handleSignOut() {
    Alert.alert('Sign out', 'You can sign in again at any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ]);
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} testID="policy-acknowledgment-screen">
        <View style={styles.iconWrap}>
          <IconSymbol name="doc.text" size={24} color={PV2.textPrimary} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          Updated policies
        </Text>
        {session?.user?.email ? <Text style={styles.email}>{session.user.email}</Text> : null}
        <Text style={styles.body}>
          To keep using CacheCase, review and accept the current Terms of Service, Privacy Policy and Community
          Guidelines. Nothing in your account has changed.
        </Text>

        <View style={styles.card}>
          {DOCUMENTS.map((doc, i) => (
            <Pressable
              key={doc.id}
              onPress={() => router.push({ pathname: '/account/policy/[document]', params: { document: doc.id } } as Href)}
              style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={doc.title}
              accessibilityHint={`Opens the ${doc.title}`}>
              <Text style={styles.rowTitle}>{doc.title}</Text>
              <IconSymbol name="chevron.right" size={13} color={PV2.textTertiary} />
            </Pressable>
          ))}
        </View>

        {canAgree ? (
          <>
            <Checkbox
              checked={ageConfirmed}
              onToggle={() => setAgeConfirmed((v) => !v)}
              label={`I confirm I am at least ${MINIMUM_AGE} years old.`}
            />
            <Checkbox
              checked={agreed}
              onToggle={() => setAgreed((v) => !v)}
              label="I agree to the Terms of Service and Community Guidelines and acknowledge the Privacy Policy."
            />
            {error ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
            <Pressable
              style={({ pressed }) => [styles.primary, (!canSubmit || pressed) && styles.dimmed]}
              onPress={accept}
              disabled={!canSubmit}
              accessibilityRole="button"
              accessibilityLabel="Accept and continue"
              accessibilityState={{ disabled: !canSubmit, busy: saving }}
              testID="policy-acknowledgment-accept">
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Accept and Continue</Text>}
            </Pressable>
          </>
        ) : (
          <View style={[styles.card, styles.notice]} accessibilityRole="alert">
            <Text style={styles.body}>
              This version of CacheCase doesn’t include the current policies. Update CacheCase to review and accept them.
            </Text>
          </View>
        )}

        <SupportEmailLine prefix="Questions? Contact" subject="CacheCase policies" style={styles.support} />
        <Pressable
          style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          onPress={handleSignOut}
          accessibilityRole="button"
          accessibilityLabel="Sign out">
          <Text style={styles.signOutText}>Sign Out</Text>
        </Pressable>
        <DataExportPanel compact />
        <Pressable
          style={({ pressed }) => [styles.danger, pressed && styles.pressed]}
          onPress={() => router.push('/account/delete')}
          accessibilityRole="button"
          accessibilityLabel="Delete account">
          <Text style={styles.dangerText}>Delete Account</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Checkbox({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  return (
    <Pressable
      onPress={onToggle}
      style={styles.checkRow}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={{ top: 6, bottom: 6 }}>
      <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
        {checked ? <IconSymbol name="checkmark" size={14} color="#fff" /> : null}
      </View>
      <Text style={styles.checkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: PV2.bg },
  content: { padding: 20, paddingTop: 32, gap: 14 },
  iconWrap: {
    width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center',
    backgroundColor: PV2.collectorPanelBg, borderWidth: 1, borderColor: PV2.collectorPanelBorder,
  },
  title: { color: PV2.textPrimary, fontSize: 26, fontWeight: '700' },
  email: { color: PV2.textSecondary, fontSize: 14, marginTop: -6 },
  body: { color: PV2.textSecondary, fontSize: 15, lineHeight: 21 },
  card: {
    borderRadius: 14, backgroundColor: PV2.collectorPanelBg, borderWidth: 1, borderColor: PV2.collectorPanelBorder,
    overflow: 'hidden', padding: 0,
  },
  // The update-required notice holds text, unlike the document list's rows.
  notice: { padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, minHeight: 44 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: PV2.collectorPanelBorder },
  rowTitle: { flex: 1, color: PV2.textPrimary, fontSize: 16, fontWeight: '500' },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  checkbox: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: PV2.textSecondary,
    alignItems: 'center', justifyContent: 'center', marginTop: 1,
  },
  checkboxChecked: { backgroundColor: PV2.actionPrimaryFill, borderColor: PV2.actionPrimaryFill },
  checkText: { flex: 1, color: PV2.textPrimary, fontSize: 15, lineHeight: 21 },
  error: { color: PV2.textPrimary, fontSize: 14 },
  primary: { backgroundColor: PV2.actionPrimaryFill, borderRadius: 12, paddingVertical: 15, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  dimmed: { opacity: 0.6 },
  support: { color: PV2.textSecondary, fontSize: 14, lineHeight: 20 },
  secondary: { borderRadius: 12, borderWidth: 1, borderColor: PV2.border, paddingVertical: 14, alignItems: 'center' },
  signOutText: { color: PV2.textSecondary, fontSize: 16, fontWeight: '600' },
  danger: { borderRadius: 12, borderWidth: 1, borderColor: PV2.statusNegative, paddingVertical: 14, alignItems: 'center' },
  dangerText: { color: PV2.statusNegative, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});

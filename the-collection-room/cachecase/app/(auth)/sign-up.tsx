import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { Link, Redirect, useRouter } from 'expo-router';

import { CacheCaseLogo } from '@/components/brand/cachecase-logo';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { type LegalDocumentId } from '@/lib/legal-documents';
import { ageConfirmation, currentPolicyConsent, MINIMUM_AGE } from '@/lib/legal-policies';
import { usePendingInvite } from '@/lib/pending-invite';
import { supabase } from '@/lib/supabase';
import { passwordProblem, PASSWORD_HINT } from '@/lib/password-policy';
import { redeemInvite, type RedeemResult } from '@/lib/waitlist-invite';

type FailReason = Extract<RedeemResult, { kind: 'failed' }>['reason'];

// Copy never reveals the invited email or any database detail.
const REDEEM_ERROR_COPY: Record<FailReason, string> = {
  invalid: 'That invite code isn’t valid.',
  expired: 'This invite has expired.',
  used: 'This invite has already been used.',
  email_mismatch: 'This invite can’t be used with that email.',
  username_taken: 'That username is taken. Try another.',
  username_mismatch: 'This invite reserves a different username.',
  account_exists: 'An account already exists for this email. Sign in instead.',
  invalid_email: 'Enter a valid email address.',
  invalid_username: 'Usernames are 3–15 letters, numbers, or underscores.',
  invalid_password: 'Use a password of at least 8 characters.',
  consent_required: 'Agree to the Terms of Service and Community Guidelines and acknowledge the Privacy Policy to continue.',
  consent_outdated: 'Our Terms or Privacy Policy have changed. Update CacheCase to create your account.',
  age_confirmation_required: `Confirm that you are at least ${MINIMUM_AGE} years old to continue.`,
  policies_unpublished: 'Account creation isn’t available yet while CacheCase’s policies are being finalized.',
  retry: 'We couldn’t create your account. Try again.',
  signup_failed: 'Something went wrong creating your account. Try again.',
};

// Invite reasons that make the entered code unusable — the user needs a
// different code, not a different form entry.
const CODE_DEAD: FailReason[] = ['invalid', 'expired', 'used'];

// Step 2 of new-account creation. The account is created server-side by
// redeem-waitlist-invite (which re-checks and atomically consumes the
// invite); public supabase.auth.signUp() is no longer used by the app.
export default function SignUpScreen() {
  const router = useRouter();
  const { invite, setInvite } = usePendingInvite();
  const reserved = invite?.reservedUsername ?? null;
  const [username, setUsername] = useState(reserved ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codeDead, setCodeDead] = useState(false);
  // Terms / Privacy agreement — always starts unchecked. The server refuses
  // sign-up without it (redeem-waitlist-invite, policy_consent).
  const [agreed, setAgreed] = useState(false);
  // 18+ confirmation — also always starts unchecked, and is separate from the
  // agreement: an invitation doesn't imply eligibility. The server refuses
  // sign-up without it (redeem-waitlist-invite, age_confirmation).
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const canSubmit = agreed && ageConfirmed;

  // No code in memory (cold deep link, or the stack was rebuilt) — the
  // invite step comes first.
  if (!invite) return <Redirect href="/(auth)/invite" />;
  const pendingInvite = invite;

  async function createAccount() {
    if (loading) return;
    const trimmedUsername = username.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (!trimmedUsername || !normalizedEmail || !password) {
      setError('Please fill in all fields.');
      return;
    }
    if (!/^[A-Za-z0-9_]{3,15}$/.test(trimmedUsername)) {
      setError(REDEEM_ERROR_COPY.invalid_username);
      return;
    }
    const passwordIssue = passwordProblem(password);
    if (passwordIssue) {
      setError(passwordIssue);
      return;
    }
    if (!ageConfirmed) {
      setError(REDEEM_ERROR_COPY.age_confirmation_required);
      return;
    }
    if (!agreed) {
      setError(REDEEM_ERROR_COPY.consent_required);
      return;
    }

    setLoading(true);
    setError(null);
    const result = await redeemInvite({
      code: pendingInvite.code,
      email: normalizedEmail,
      password,
      username: trimmedUsername,
      policyConsent: currentPolicyConsent(),
      ageConfirmation: ageConfirmation(),
    });

    if (result.kind === 'failed') {
      setLoading(false);
      setError(REDEEM_ERROR_COPY[result.reason]);
      setCodeDead(CODE_DEAD.includes(result.reason));
      return;
    }

    // Account exists and the invite is consumed. Signing in hands the
    // session to AuthProvider; the root layout then leaves (auth).
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    setLoading(false);
    setInvite(null);
    if (signInError) {
      Alert.alert('Your account is ready', 'Sign in to continue.');
      router.replace('/(auth)/login');
    }
  }

  // The Terms / Privacy links open the bundled documents in the in-app
  // reader (app/(auth)/policy), pushed on top of this screen — Back returns
  // here with the form and the agreement box exactly as they were.
  function readPolicy(document: LegalDocumentId) {
    router.push({ pathname: '/(auth)/policy/[document]', params: { document } });
  }

  function enterDifferentCode() {
    setInvite(null);
    router.replace('/(auth)/invite');
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? undefined : 'height'}>
      <ScrollView
        contentContainerStyle={styles.inner}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}>
        <CacheCaseLogo variant="light" size="md" style={styles.logo} />
        <Text style={styles.title}>Create Account</Text>
        <Text style={styles.subtitle}>
          {pendingInvite.name ? `Welcome, ${pendingInvite.name}.` : 'Your invite is ready.'} Use the email your
          invite was sent to.
        </Text>

        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor={PV2.textTertiary}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
        />
        <TextInput
          style={[styles.input, reserved ? styles.inputLocked : null]}
          placeholder="Username"
          placeholderTextColor={PV2.textTertiary}
          value={username}
          onChangeText={setUsername}
          editable={!reserved}
          maxLength={15}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="username"
          returnKeyType="next"
        />
        {reserved ? <Text style={styles.hint}>This username is reserved for your invite.</Text> : null}
        <TextInput
          style={styles.input}
          placeholder={`Password (${PASSWORD_HINT.toLowerCase()})`}
          placeholderTextColor={PV2.textTertiary}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={createAccount}
        />

        <Pressable
          onPress={() => setAgeConfirmed((v) => !v)}
          style={styles.agreementRow}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: ageConfirmed }}
          accessibilityLabel={`I confirm I am at least ${MINIMUM_AGE} years old`}
          hitSlop={{ top: 6, bottom: 6 }}>
          <View style={[styles.checkbox, ageConfirmed && styles.checkboxChecked]}>
            {ageConfirmed ? <IconSymbol name="checkmark" size={14} color="#fff" /> : null}
          </View>
          <Text style={styles.agreementText}>I confirm I am at least {MINIMUM_AGE} years old.</Text>
        </Pressable>
        <Pressable
          onPress={() => setAgreed((v) => !v)}
          style={styles.agreementRow}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: agreed }}
          accessibilityLabel="I agree to the Terms of Service and Community Guidelines and acknowledge the Privacy Policy"
          hitSlop={{ top: 6, bottom: 6 }}>
          <View style={[styles.checkbox, agreed && styles.checkboxChecked]}>
            {agreed ? <IconSymbol name="checkmark" size={14} color="#fff" /> : null}
          </View>
          <Text style={styles.agreementText}>
            I agree to the Terms of Service and Community Guidelines and acknowledge the Privacy Policy.
          </Text>
        </Pressable>
        <View style={styles.policyLinks}>
          <Pressable
            onPress={() => readPolicy('terms-of-service')}
            accessibilityRole="button"
            accessibilityHint="Opens the Terms of Service"
            hitSlop={8}>
            <Text style={styles.policyLink}>Terms of Service</Text>
          </Pressable>
          <Text style={styles.policyDot} importantForAccessibility="no" accessibilityElementsHidden>
            ·
          </Text>
          <Pressable
            onPress={() => readPolicy('privacy-policy')}
            accessibilityRole="button"
            accessibilityHint="Opens the Privacy Policy"
            hitSlop={8}>
            <Text style={styles.policyLink}>Privacy Policy</Text>
          </Pressable>
          <Text style={styles.policyDot} importantForAccessibility="no" accessibilityElementsHidden>
            ·
          </Text>
          <Pressable
            onPress={() => readPolicy('community-guidelines')}
            accessibilityRole="button"
            accessibilityHint="Opens the Community Guidelines"
            hitSlop={8}>
            <Text style={styles.policyLink}>Community Guidelines</Text>
          </Pressable>
        </View>

        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        {codeDead ? (
          <TouchableOpacity style={styles.button} onPress={enterDifferentCode} accessibilityRole="button">
            <Text style={styles.buttonText}>Enter a Different Code</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.button, (loading || !canSubmit) && styles.buttonBusy]}
            onPress={createAccount}
            disabled={loading || !canSubmit}
            accessibilityRole="button"
            accessibilityState={{ busy: loading, disabled: loading || !canSubmit }}
            accessibilityHint={
              canSubmit ? undefined : `Confirm you are at least ${MINIMUM_AGE} and agree to the Terms of Service and Privacy Policy first`
            }>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Create Account</Text>}
          </TouchableOpacity>
        )}

        <Link href="/(auth)/login" style={styles.link}>
          Already have an account? Sign in
        </Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PV2.bg,
  },
  inner: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
    gap: 12,
  },
  logo: {
    alignSelf: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
    color: PV2.textPrimary,
  },
  subtitle: {
    fontSize: 16,
    color: PV2.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: PV2.border,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    backgroundColor: PV2.collectorPanelBg,
    color: PV2.textPrimary,
  },
  inputLocked: {
    opacity: 0.6,
  },
  hint: {
    fontSize: 13,
    color: PV2.textSecondary,
    marginTop: -6,
  },
  agreementRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 4,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: PV2.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: PV2.actionPrimaryFill,
    borderColor: PV2.actionPrimaryFill,
  },
  agreementText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: PV2.textPrimary,
  },
  policyLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginLeft: 34,
    marginTop: -4,
  },
  policyLink: {
    fontSize: 14,
    color: PV2.link,
    textDecorationLine: 'underline',
  },
  policyDot: {
    fontSize: 14,
    color: PV2.textTertiary,
  },
  error: {
    fontSize: 14,
    color: PV2.textPrimary,
    textAlign: 'center',
  },
  button: {
    backgroundColor: PV2.actionPrimaryFill,
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonBusy: {
    opacity: 0.7,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  link: {
    textAlign: 'center',
    color: PV2.link,
    marginTop: 8,
    fontSize: 15,
  },
});

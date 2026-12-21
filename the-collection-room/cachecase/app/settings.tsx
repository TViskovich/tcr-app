import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { Stack, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { useScrollResponsiveNavbar } from '@/hooks/use-scroll-responsive-navbar';
import { useAuth } from '@/lib/auth';

type Row = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
};

export default function SettingsScreen() {
  const { session } = useAuth();
  const router = useRouter();
  // Not scrollable — no scroll-hide effect, but still resets the shared
  // navbar to visible on focus.
  useScrollResponsiveNavbar({ enabled: false });

  // Activity = likes, comments, follows, messages, Grail ratings — exactly
  // what the Notifications screen already shows (also reachable via the
  // feed's bell icon), so this reuses it rather than a separate screen.
  function handleActivity() {
    router.push('/(tabs)/notifications');
  }

  // Sign Out lives only in the Dashboard (and on the account-restriction
  // screens, which have no way to reach it).
  const rows: Row[] = [{ label: 'Activity', onPress: handleActivity }];

  return (
    <>
      <Stack.Screen options={{ title: 'Settings', headerBackTitle: '' }} />
      <SafeAreaView style={styles.container} edges={['bottom']}>
        {session?.user?.email ? (
          <Text style={styles.email}>{session.user.email}</Text>
        ) : null}

        <View style={styles.list}>
          {rows.map((row, i) => (
            <TouchableOpacity
              key={row.label}
              style={[styles.row, i > 0 && styles.rowBorder]}
              onPress={row.onPress}>
              <Text style={[styles.rowLabel, row.destructive && styles.rowLabelDestructive]}>
                {row.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PV2.bg,
  },
  email: {
    fontSize: 13,
    color: PV2.textSecondary,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 8,
  },
  list: {
    marginTop: 8,
    marginHorizontal: 16,
    borderRadius: 12,
    backgroundColor: PV2.panel,
    overflow: 'hidden',
  },
  row: {
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PV2.dividerColor,
  },
  rowLabel: {
    fontSize: 16,
    color: PV2.textPrimary,
  },
  rowLabelDestructive: {
    color: PV2.accent,
  },
});

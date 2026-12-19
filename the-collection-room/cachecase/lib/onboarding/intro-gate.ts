// Whether the signed-in collector should see the introduction now (rules:
// lib/onboarding/intro-record.ts). The root layout (app/_layout.tsx) asks
// only once every account check has passed, and routes to /onboarding while
// this says 'show'.
//
// Decided once per account per launch and kept in memory, so navigation,
// session refreshes (a new session object for the same account) and the
// USER_UPDATED event from recording completion never re-open it. Finishing
// or skipping flips it to 'done' at once, before the write lands.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from '@supabase/supabase-js';
import { useEffect, useSyncExternalStore } from 'react';

import { supabase } from '@/lib/supabase';

import { ONBOARDING_AVAILABLE } from './available';
import { decideIntro, INTRO_METADATA_KEY, introDeviceKey, makeIntroRecord, type IntroOutcome } from './intro-record';

export type IntroGateStatus = 'checking' | 'show' | 'done';

const SERVER_CHECK_MS = 4000;

let current: { userId: string; status: IntroGateStatus } | null = null;
const listeners = new Set<() => void>();

function set(userId: string, status: IntroGateStatus) {
  if (current?.userId === userId && current.status === status) return;
  current = { userId, status };
  listeners.forEach((listener) => listener());
}

async function writeServer(record: unknown) {
  const { error } = await supabase.auth.updateUser({ data: { [INTRO_METADATA_KEY]: record } });
  if (error) throw error;
}

async function evaluate(user: User) {
  const userId = user.id;
  const decide = (server: unknown, device: unknown) =>
    decideIntro({ available: ONBOARDING_AVAILABLE, accountCreatedAt: user.created_at, server, device });

  // Usually settled from the session alone: no storage or network.
  const fromSession = decide(user.user_metadata?.[INTRO_METADATA_KEY], null);
  if (!fromSession.show) return set(userId, 'done');

  let device: string | null = null;
  try {
    device = await AsyncStorage.getItem(introDeviceKey(userId));
  } catch {
    // Unreadable: decide without it.
  }
  const withDevice = decide(user.user_metadata?.[INTRO_METADATA_KEY], device);
  if (!withDevice.show) {
    set(userId, 'done');
    // Completed here while the server couldn't be reached: record it now.
    if (withDevice.syncDeviceRecord && device) writeServer(JSON.parse(device)).catch(() => {});
    return;
  }

  // The session's copy of the metadata can predate a completion on another
  // device; ask the server before showing it.
  try {
    // Capped, so a poor connection can't hold the app on the black frame.
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), SERVER_CHECK_MS));
    const { data, error } = await Promise.race([supabase.auth.getUser(), timeout]);
    if (!error && data.user?.id === userId) {
      const fresh = decide(data.user.user_metadata?.[INTRO_METADATA_KEY], device);
      if (!fresh.show) return set(userId, 'done');
    }
  } catch {
    // Offline: go by what is known.
  }
  if (current?.userId === userId && current.status !== 'checking') return; // settled meanwhile
  set(userId, 'show');
}

/**
 * 'checking' until known for this account. Pass `enabled` only once the
 * account checks have passed (introAllowed); nothing is read before that.
 */
export function useIntroGate(user: User | null | undefined, enabled: boolean): IntroGateStatus {
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!enabled || !user || current?.userId === user.id) return;
    set(user.id, 'checking');
    evaluate(user).catch(() => set(user.id, 'done'));
    // Evaluated once per account: later session objects for the same user are ignored.
  }, [enabled, userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const snapshot = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => current,
  );
  if (!enabled || !userId || snapshot?.userId !== userId) return 'checking';
  return snapshot.status;
}

/**
 * Finishing or skipping the automatic introduction. Records completion for
 * the account (device copy first, then the server); a no-op unless it is
 * currently being shown to this account, so it can never overwrite an
 * existing record. Replays never call this.
 */
export function markIntroComplete(userId: string, outcome: IntroOutcome, now = new Date()) {
  if (current?.userId !== userId || current.status !== 'show') return;
  set(userId, 'done');
  const record = makeIntroRecord(outcome, now);
  AsyncStorage.setItem(introDeviceKey(userId), JSON.stringify(record)).catch(() => {});
  // Not reached the server (offline)? The device copy is synced on a later launch.
  writeServer(record).catch(() => {});
}

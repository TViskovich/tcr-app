import AsyncStorage from '@react-native-async-storage/async-storage';

import { createAccountRecents } from '@/lib/account-recents';

// Recently visited OTHER collectors, per signed-in account — the Find User
// dropdown's "Recent" list (long-press the Feed's CacheCase logo).
//
// Minimal, public-only metadata: id, username, display name and avatar.
// Avatars are public storage URLs (lib/storage.ts uses getPublicUrl for the
// avatars bucket) — never a signed URL. A visit is recorded only once a
// profile has actually loaded (ProfileV2Screen), most recent first,
// deduplicated by id, capped at MAX_RECENTS, never the viewer themselves.
//
// Account-scoped storage (lib/account-recents.ts): one AsyncStorage key per
// viewer id, so one account never reads another's history. The in-memory
// mirror is cleared on every account change (lib/auth.tsx); the persisted
// list stays with its own account, so signing back into it restores that
// account's recents.
export type RecentProfile = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

const MAX_RECENTS = 5;
const STORAGE_KEY_PREFIX = 'cachecase:recent-profiles:v1';

function isRecentProfile(value: unknown): value is RecentProfile {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.username === 'string' &&
    (v.displayName === null || typeof v.displayName === 'string') &&
    (v.avatarUrl === null || typeof v.avatarUrl === 'string')
  );
}

const store = createAccountRecents<RecentProfile>({
  prefix: STORAGE_KEY_PREFIX,
  max: MAX_RECENTS,
  isEntry: isRecentProfile,
  keyOf: (profile) => profile.id,
  storage: AsyncStorage,
});

// The viewer's recents, loading them from storage the first time this
// session. Never throws (a read failure is an empty list).
export function loadRecentProfiles(viewerId: string): Promise<RecentProfile[]> {
  return store.load(viewerId);
}

// Records a successfully opened profile at the top (moving it if already
// present). The viewer's own profile is never recorded.
export async function recordRecentProfile(viewerId: string, profile: RecentProfile): Promise<void> {
  if (!viewerId || profile.id === viewerId) return;
  await store.record(viewerId, {
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
  });
}

// Drops one entry — a recent whose profile no longer exists.
export function removeRecentProfile(viewerId: string, profileId: string): Promise<void> {
  return store.remove(viewerId, profileId);
}

export function subscribeRecentProfiles(listener: () => void): () => void {
  return store.subscribe(listener);
}

// Account change / sign-out (lib/auth.tsx): forget every account's
// in-memory list. Persisted lists stay keyed to their own account.
export function clearRecentProfilesMemory() {
  store.clearMemory();
}

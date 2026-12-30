import AsyncStorage from '@react-native-async-storage/async-storage';

import { createAccountRecents } from '@/lib/account-recents';

// Search's "Recent" list (Home → Search, focused, empty field): collectors,
// items and collections the signed-in account opened from Search results.
// Same per-account device storage as Find User's recents
// (lib/account-recents.ts): never synced, never sent to analytics, cleared
// from memory on account change (lib/auth.tsx).
//
// Entries hold display data only — ids, names and the image references the
// app signs again when showing them (never a signed URL). Before the list is
// shown, and again before an entry is opened, every entry is re-checked
// through the viewer's own RLS (lib/discover-search.ts
// revalidateRecentSearches): anything no longer visible — made private,
// moderated, blocked, deleted — is dropped.
export type RecentSearch =
  | { kind: 'collector'; id: string; username: string; displayName: string | null; avatarUrl: string | null }
  | { kind: 'item'; id: string; title: string; ownerUsername: string | null; imageId: string | null }
  | {
      kind: 'collection';
      id: string;
      name: string;
      ownerUsername: string | null;
      cover_source: string;
      cover_storage_path: string | null;
      cover_item_id: string | null;
    };

const MAX_RECENT_SEARCHES = 20;
const STORAGE_KEY_PREFIX = 'cachecase:recent-searches:v1';

const str = (v: unknown) => typeof v === 'string';
const strOrNull = (v: unknown) => v === null || typeof v === 'string';

function isRecentSearch(value: unknown): value is RecentSearch {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (!str(v.id)) return false;
  switch (v.kind) {
    case 'collector':
      return str(v.username) && strOrNull(v.displayName) && strOrNull(v.avatarUrl);
    case 'item':
      return str(v.title) && strOrNull(v.ownerUsername) && strOrNull(v.imageId);
    case 'collection':
      return (
        str(v.name) && strOrNull(v.ownerUsername) && str(v.cover_source) && strOrNull(v.cover_storage_path) && strOrNull(v.cover_item_id)
      );
    default:
      return false;
  }
}

export const recentSearchKey = (entry: Pick<RecentSearch, 'kind' | 'id'>) => `${entry.kind}:${entry.id}`;

export const recentSearches = createAccountRecents<RecentSearch>({
  prefix: STORAGE_KEY_PREFIX,
  max: MAX_RECENT_SEARCHES,
  isEntry: isRecentSearch,
  keyOf: recentSearchKey,
  storage: AsyncStorage,
});

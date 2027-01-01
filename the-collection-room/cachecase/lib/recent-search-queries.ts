import { type AccountRecents, createAccountRecents, type RecentsStorage } from './account-recents.ts';

// Typed search queries: the bubbles on Home → Search's landing page
// (components/discover/discover-search.tsx). Kept apart from Search's Recent
// list (lib/recent-searches.ts: collectors, items and collections opened from
// results, each re-checked through RLS). A query is only text the viewer
// typed, never a visited profile or an opened result.
//
// Same per-account device storage as the Recent list (lib/account-recents.ts):
// one key per signed-in account, never synced, cleared from memory on account
// change (lib/auth.tsx), cleared with the Recent list's "Clear all".
// Pure (storage is passed in), so it is unit tested:
//   node --test lib/recent-search-queries.test.ts

// Same cap as the Recent list.
export const MAX_RECENT_QUERIES = 20;
const STORAGE_KEY_PREFIX = 'cachecase:recent-search-queries:v1';

// Trimmed, with runs of whitespace collapsed to one space.
export function normalizeSearchQuery(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

// Equivalent phrases share one bubble: the same words, whatever the case or
// spacing. The most recently typed spelling is the one kept.
export function recentQueryKey(query: string): string {
  return normalizeSearchQuery(query).toLocaleLowerCase();
}

function isRecentQuery(value: unknown): value is string {
  return typeof value === 'string' && normalizeSearchQuery(value).length > 0;
}

export function createRecentSearchQueries(storage: RecentsStorage): AccountRecents<string> {
  return createAccountRecents<string>({
    prefix: STORAGE_KEY_PREFIX,
    max: MAX_RECENT_QUERIES,
    isEntry: isRecentQuery,
    keyOf: recentQueryKey,
    storage,
  });
}

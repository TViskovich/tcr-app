import { supabase } from '@/lib/supabase';

// The app's one collector search, used by Home → Search.
//
// Public profile fields only, through the same world-readable profiles
// table (profiles_select_public) the rest of the app reads; RLS already
// hides hidden/removed accounts and anyone who blocked the viewer.
// Collectors the viewer blocked are left out here (user_blocks: the
// viewer's own rows). Two plain .ilike() filters — values encoded by the
// client, never assembled into a filter string — run in parallel and
// merged: username or display name, case-insensitive, partial. Prefix
// matches on the username first.

export type CollectorProfileRow = {
  id: string;
  username: string;
  display_name: string | null;
  hero_display_name: string | null;
  avatar_url: string | null;
};

export const COLLECTOR_PROFILE_COLUMNS = 'id, username, display_name, hero_display_name, avatar_url';

// A search result: public fields only, with the display name resolved.
export type CollectorProfile = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

export function toCollectorProfile(row: CollectorProfileRow): CollectorProfile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.hero_display_name || row.display_name || null,
    avatarUrl: row.avatar_url ?? null,
  };
}

// ilike patterns: the user's text is matched literally — its own % and _
// (and the escape character) are escaped, never treated as wildcards.
export function likePattern(term: string) {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

// Ids of collectors the viewer blocked.
export async function fetchBlockedIds(signal?: AbortSignal): Promise<Set<string>> {
  let query = supabase.from('user_blocks').select('blocked_id');
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw error;
  return new Set((data ?? []).map((b: { blocked_id: string }) => b.blocked_id));
}

export async function searchCollectorProfiles(
  term: string,
  excludeId: string | undefined,
  limit = 10,
  signal?: AbortSignal,
): Promise<CollectorProfile[]> {
  const pattern = likePattern(term);
  // A little extra per query so leaving out blocked collectors rarely
  // leaves the list short.
  const perQuery = limit + 10;
  const byColumn = (column: 'username' | 'display_name') => {
    let query = supabase.from('profiles').select(COLLECTOR_PROFILE_COLUMNS).ilike(column, pattern).order('username').limit(perQuery);
    if (signal) query = query.abortSignal(signal);
    return query;
  };
  const [byUsername, byDisplayName, blocked] = await Promise.all([
    byColumn('username'),
    byColumn('display_name'),
    fetchBlockedIds(signal),
  ]);
  if (byUsername.error) throw byUsername.error;
  if (byDisplayName.error) throw byDisplayName.error;
  const seen = new Map<string, CollectorProfileRow>();
  for (const row of [...(byUsername.data ?? []), ...(byDisplayName.data ?? [])] as CollectorProfileRow[]) {
    if (row.id !== excludeId && !blocked.has(row.id) && !seen.has(row.id)) seen.set(row.id, row);
  }
  const lower = term.toLowerCase();
  return [...seen.values()]
    .sort((a, b) => {
      const aPrefix = a.username.toLowerCase().startsWith(lower) ? 0 : 1;
      const bPrefix = b.username.toLowerCase().startsWith(lower) ? 0 : 1;
      return aPrefix - bPrefix || a.username.localeCompare(b.username);
    })
    .slice(0, limit)
    .map(toCollectorProfile);
}

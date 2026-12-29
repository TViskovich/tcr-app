// Pure helpers for Discover's Search & Explore (lib/discover-search.ts runs
// the queries). No React Native or Supabase imports, so they are unit tested:
//   node --test lib/discover-query.test.ts

export type SearchFilter = 'all' | 'items' | 'collectors' | 'collections';

export const SEARCH_FILTERS: readonly { key: SearchFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'items', label: 'Items' },
  { key: 'collectors', label: 'Collectors' },
  { key: 'collections', label: 'Collections' },
];

export const SEARCH_MAX_LENGTH = 80;

// What's typed, made safe to put inside a PostgREST `or=(…)` / ilike filter:
// characters that are filter syntax there (, ( ) " \ :) or LIKE wildcards
// (% _ *) become spaces, so "a,b" can never add a filter and "100%" never
// matches everything. Whitespace collapses; '' means "nothing to search".
export function sanitizeSearchTerm(raw: string): string {
  return raw
    .replace(/[%_*,()"\\:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SEARCH_MAX_LENGTH)
    .trim();
}

// `col.ilike.%term%` for each column, joined for .or(). `term` must already
// be sanitized.
export function ilikeAnyFilter(columns: readonly string[], term: string): string {
  return columns.map((c) => `${c}.ilike.%${term}%`).join(',');
}

// A typed year ("1986") also matches items from that year.
export function yearFromTerm(term: string): number | null {
  if (!/^\d{4}$/.test(term)) return null;
  const year = Number(term);
  return year >= 1800 && year <= 2200 ? year : null;
}

// ── Explore: a stable shuffle, server-side ───────────────────────────────
// Item ids are random UUIDs, so ordering by id is already an unbiased
// shuffle of every visible item. A random seed picks where in that order the
// grid starts: first every id after the seed (ascending), then wrap around
// to the ids up to and including it. Each page is keyset-paged by id, so the
// order never changes while scrolling, no item can appear twice, and the
// two passes together cover every item exactly once. A new seed (pull to
// refresh) starts somewhere else. Visibility is decided by the database's
// own RLS on every page, never by this cursor.

export type ExploreCursor = {
  seed: string;
  // 'after': ids > seed; 'wrapped': ids <= seed.
  pass: 'after' | 'wrapped';
  // Last id returned in the current pass (keyset), null at its start.
  lastId: string | null;
  done: boolean;
};

export function startExploreCursor(seed: string): ExploreCursor {
  return { seed: seed.toLowerCase(), pass: 'after', lastId: null, done: false };
}

// The id bounds for the next page: id > gt, and (wrapped pass) id <= lte.
export function exploreBounds(cursor: ExploreCursor): { gt: string | null; lte: string | null } {
  if (cursor.pass === 'after') return { gt: cursor.lastId ?? cursor.seed, lte: null };
  return { gt: cursor.lastId, lte: cursor.seed };
}

// After a page of `pageIds` (ascending, as returned) with `pageSize` asked
// for: where the next page starts. A short page ends its pass.
export function advanceExploreCursor(cursor: ExploreCursor, pageIds: readonly string[], pageSize: number): ExploreCursor {
  const full = pageIds.length >= pageSize;
  if (full) return { ...cursor, lastId: pageIds[pageIds.length - 1] };
  if (cursor.pass === 'after') return { ...cursor, pass: 'wrapped', lastId: null };
  return { ...cursor, done: true };
}

// Appends `incoming` rows whose id isn't already in `existing`, in order.
export function appendUniqueById<T extends { id: string }>(existing: readonly T[], incoming: readonly T[]): T[] {
  const seen = new Set(existing.map((r) => r.id));
  const out = existing.slice();
  for (const row of incoming) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out;
}

import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

// The number of comments a comment sheet would show — the same table and
// filter as hooks/use-item-comments.ts / use-folder-comments.ts /
// use-gallery-comments.ts (which show every row RLS returns), counted with
// a head-only request (no rows transferred). null while loading, after a
// failure, or with no target: the rail then shows no number rather than a
// guess. refresh() re-counts, e.g. after the sheet closes.
export function useCommentCount(
  table: 'item_comments' | 'folder_comments' | 'gallery_comments',
  filter: Record<string, string> | null,
) {
  const filterKey = filter ? JSON.stringify(filter) : null;
  const [result, setResult] = useState<{ key: string; count: number } | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!filterKey) return;
    let cancelled = false;
    const key = `${table}|${filterKey}`;
    Promise.resolve(
      supabase
        .from(table)
        .select('id', { count: 'exact', head: true })
        .match(JSON.parse(filterKey) as Record<string, string>),
    ).then(({ count, error }) => {
      if (cancelled) return;
      if (error || typeof count !== 'number') {
        if (error) console.warn('[useCommentCount] count failed:', error.message);
        setResult(null);
        return;
      }
      setResult({ key, count });
    });
    return () => {
      cancelled = true;
    };
  }, [table, filterKey, nonce]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  const count = result && filterKey && result.key === `${table}|${filterKey}` ? result.count : null;
  return { count, refresh };
}

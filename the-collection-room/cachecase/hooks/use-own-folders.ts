import { useCallback, useEffect, useRef, useState } from 'react';

import { resolveCovers } from '@/hooks/use-collection';
import { supabase } from '@/lib/supabase';
import type { Folder } from '@/types';

// Flat, all-levels list of the caller's own folders + active item counts —
// deliberately a local, purpose-built hook rather than reusing
// hooks/use-collection.ts's useFolders (top-level-only, with a separate,
// more expensive child-folder preview shape a picker doesn't need).
// Mirrors app/grail-slot/pick-collection.tsx's useOwnFoldersForPicker: same
// "no parent_folder_id filter" (a destination can be any folder the owner
// has, category or leaf — this schema has no rule against items living in
// either), same one-batched-count-query shape, same requestId staleness
// guard. Shared by MoveItemModal (moving an item) and ChooseCollectionModal
// (choosing where a new item goes). Pass undefined to stay idle.
export function useOwnFolders(userId: string | undefined) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;

    if (!userId) {
      setFolders([]);
      setItemCounts({});
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data, error: queryError } = await supabase
        .from('folders')
        .select('*')
        .eq('user_id', userId)
        .order('name', { ascending: true });
      if (queryError) throw queryError;

      const resolved = await resolveCovers((data ?? []) as Folder[]);

      let counts: Record<string, number> = {};
      const folderIds = resolved.map((f) => f.id);
      if (folderIds.length) {
        const { data: rows, error: countError } = await supabase
          .from('collection_items')
          .select('folder_id')
          .eq('collection_status', 'active')
          .in('folder_id', folderIds);
        if (countError) throw countError;
        counts = {};
        for (const row of (rows ?? []) as { folder_id: string }[]) {
          counts[row.folder_id] = (counts[row.folder_id] ?? 0) + 1;
        }
      }

      if (requestIdRef.current !== requestId) return; // superseded — discard
      setFolders(resolved);
      setItemCounts(counts);
    } catch (e) {
      console.error('[useOwnFolders] folder load failed:', e);
      if (requestIdRef.current !== requestId) return;
      setError(e instanceof Error ? e.message : 'Failed to load your folders.');
      setFolders([]);
      setItemCounts({});
    } finally {
      if (requestIdRef.current === requestId) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  return { folders, itemCounts, loading, error, refresh: load };
}

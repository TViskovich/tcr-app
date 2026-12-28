// Profile's Collection tab after Reorder Collections saves: the order the
// server just confirmed, kept on screen until the folder list it was based
// on is replaced by a newer load (which, after a successful save, comes back
// in that same order). Without it, leaving Edit Mode re-renders the list in
// the order loaded before the drag, and it only jumps into place when the
// refresh returns.

export type SavedFolderOrder<T> = { ids: readonly string[]; from: readonly T[] };

/** `loaded` arranged by `saved.ids`, while `saved` still describes this exact list. */
export function withSavedFolderOrder<T extends { id: string }>(loaded: T[], saved: SavedFolderOrder<T> | null): T[] {
  if (!saved || saved.from !== loaded) return loaded;
  const rank = new Map(saved.ids.map((id, index) => [id, index]));
  const ranked = loaded.filter((f) => rank.has(f.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  // Anything the save didn't list (not expected: the RPC requires the whole
  // group) keeps its loaded position, after the ranked ones.
  const rest = loaded.filter((f) => !rank.has(f.id));
  return rest.length ? [...ranked, ...rest] : ranked;
}

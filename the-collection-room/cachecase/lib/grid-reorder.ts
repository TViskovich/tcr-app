// Pure geometry and order helpers for the Collection Items drag-to-reorder
// grid (components/collection/collection-reorder-grid.tsx) and the folder
// screen that saves its result (app/collection/[folderId].tsx).
//
// The 'worklet' functions run on the UI thread while a card is dragged (the
// Reanimated Babel plugin workletizes them) and as ordinary JS everywhere
// else, which is how they're unit tested:
//   node --test lib/grid-reorder.test.ts

export type GridGeometry = {
  cellWidth: number;
  cellHeight: number;
  // Horizontal space between columns and vertical space between rows.
  columnGap: number;
  rowGap: number;
  columns: number;
};

// Top-left corner of the cell at `position` (0-based, row-major).
export function gridCellOrigin(position: number, g: GridGeometry): { x: number; y: number } {
  'worklet';
  return {
    x: (position % g.columns) * (g.cellWidth + g.columnGap),
    y: Math.floor(position / g.columns) * (g.cellHeight + g.rowGap),
  };
}

// Height of a grid holding `count` cells (no trailing row gap).
export function gridHeight(count: number, g: GridGeometry): number {
  'worklet';
  const rows = Math.max(1, Math.ceil(count / g.columns));
  return rows * g.cellHeight + (rows - 1) * g.rowGap;
}

// The position a dragged card belongs at, from its top-left corner (x, y):
// the cell its CENTRE is over, clamped into the grid. Past the last card of
// a partial last row means the last position.
export function gridTargetPosition(x: number, y: number, g: GridGeometry, count: number): number {
  'worklet';
  if (count <= 0) return 0;
  const rows = Math.max(1, Math.ceil(count / g.columns));
  const col = Math.min(
    g.columns - 1,
    Math.max(0, Math.floor((x + g.cellWidth / 2) / (g.cellWidth + g.columnGap))),
  );
  const row = Math.min(rows - 1, Math.max(0, Math.floor((y + g.cellHeight / 2) / (g.cellHeight + g.rowGap))));
  return Math.min(count - 1, row * g.columns + col);
}

// `order` with `id` moved to index `to` (everything between shifts by one).
// Returns the SAME array when nothing changes, so callers can skip work.
export function moveOrderId(order: string[], id: string, to: number): string[] {
  'worklet';
  const from = order.indexOf(id);
  if (from < 0) return order;
  const target = Math.min(order.length - 1, Math.max(0, to));
  if (target === from) return order;
  const next = order.slice();
  next.splice(from, 1);
  next.splice(target, 0, id);
  return next;
}

export function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  'worklet';
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// -1 near the top edge, 1 near the bottom edge, 0 otherwise — which way an
// edge auto-scroll should run for a finger at window y `absoluteY`.
export function edgeAutoScrollDirection(absoluteY: number, top: number, bottom: number, zone: number): -1 | 0 | 1 {
  'worklet';
  if (absoluteY > bottom - zone) return 1;
  if (absoluteY < top + zone) return -1;
  return 0;
}

// A draft order kept in step with the folder's live item list while the
// owner is still arranging: ids that left the folder are dropped, ids that
// joined it are appended (in their live order). The save RPC
// (reorder_collection_items) rejects any list that isn't EXACTLY the
// folder's current items, so the draft must never carry a stale id.
export function reconcileOrder(draft: readonly string[], liveIds: readonly string[]): string[] {
  const live = new Set(liveIds);
  const kept = draft.filter((id) => live.has(id));
  const inDraft = new Set(kept);
  const next = [...kept, ...liveIds.filter((id) => !inDraft.has(id))];
  return sameOrder(next, draft as string[]) ? (draft as string[]) : next;
}

// The items rewritten into a just-saved order, with the dense 0-based
// sort_order reorder_collection_items itself writes — so the grid (which
// sorts by sort_order) shows the saved order at once, before (and even
// without) the refetch. Items missing from `order` keep their relative
// order after it; ids in `order` that aren't items are ignored.
export function applySavedOrder<T extends { id: string; sort_order: number }>(items: readonly T[], order: readonly string[]): T[] {
  const rank = new Map(order.map((id, index) => [id, index]));
  const ranked = items.filter((item) => rank.has(item.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  const rest = items.filter((item) => !rank.has(item.id));
  return [...ranked, ...rest].map((item, index) => (item.sort_order === index ? item : { ...item, sort_order: index }));
}

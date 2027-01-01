// Item Detail's metadata cells: which of a category's rows show, and how
// they pair into the two-column grid (components/item-detail/
// item-metadata-section.tsx). Pure (no React Native imports) so it is
// unit-tested with Node (lib/metadata-grid.test.ts).
//
// The rows themselves come from each category's own builder (sports card,
// Pokémon, comic, trading card, every Other category) — only fields that
// type supports, in that type's own order. This adds no fields.

// `badge`: a short tag drawn as a pill beside the value (sports cards'
// "#23" player number) — never a cell of its own.
export type GridRow = { label: string; value: string | null | undefined; badge?: string | null };

export type GridCell = {
  label: string;
  value: string;
  missing: boolean;
  wide: boolean;
  badge: string | null;
  /** Muted gold for a real year or value, coral for a sports card's team
   *  (the same color whatever the team); never on "Not specified". */
  accent: 'gold' | 'coral' | null;
};

/** Every builder leads with its type's key identity fields (Player / Team /
 *  Year / Set, Pokémon / Set / Card # / Rarity, …): these always show,
 *  with "Not specified" when empty. Later rows show only when filled. */
export const CORE_ROW_COUNT = 4;
/** Always shown when the type has it — beside Featured In, not in the grid. */
export const ESTIMATED_VALUE_LABEL = 'Estimated Value';
/** Cells before "Additional Details", not counting Estimated Value. */
export const PRIMARY_CELL_COUNT = 6;
/** Longer values get a full-width cell instead of wrapping in a half. */
export const WIDE_VALUE_LENGTH = 26;
export const NOT_SPECIFIED = 'Not specified';
/** Only sports cards have a Team field. */
const TEAM_LABEL = 'Team';

// Year-type fields across categories: Year, Release Year, Publication
// Year, Year Created, Year Published.
function isYearLabel(label: string): boolean {
  return label === 'Year' || label.startsWith('Year ') || label.endsWith(' Year');
}

function toCell(row: GridRow, core: boolean): GridCell | null {
  const value = row.value?.trim() ?? '';
  if (!value && !core) return null;
  const isValue = row.label === ESTIMATED_VALUE_LABEL;
  const badge = row.badge?.trim() || null;
  return {
    label: row.label,
    value: value || NOT_SPECIFIED,
    missing: !value,
    // A pill takes about as much room as four characters.
    wide: value.length + (badge ? 4 : 0) > WIDE_VALUE_LENGTH,
    badge,
    accent: !value ? null : isValue || isYearLabel(row.label) ? 'gold' : row.label === TEAM_LABEL ? 'coral' : null,
  };
}

export function metadataCells(rows: GridRow[]): {
  primary: GridCell[];
  additional: GridCell[];
  estimatedValue: GridCell | null;
} {
  const cells: GridCell[] = [];
  let estimatedValue: GridCell | null = null;
  rows.forEach((row, index) => {
    if (row.label === ESTIMATED_VALUE_LABEL) {
      estimatedValue = toCell(row, true);
      return;
    }
    const cell = toCell(row, index < CORE_ROW_COUNT);
    if (cell) cells.push(cell);
  });
  return {
    primary: cells.slice(0, PRIMARY_CELL_COUNT),
    additional: cells.slice(PRIMARY_CELL_COUNT),
    estimatedValue,
  };
}

/** Grid lines: two half cells side by side, a wide cell on its own; a half
 *  cell left without a partner widens rather than leaving a gap. */
export function pairCells(cells: GridCell[]): GridCell[][] {
  const lines: GridCell[][] = [];
  let pending: GridCell | null = null;
  for (const cell of cells) {
    if (cell.wide) {
      if (pending) lines.push([pending]);
      pending = null;
      lines.push([cell]);
    } else if (pending) {
      lines.push([pending, cell]);
      pending = null;
    } else {
      pending = cell;
    }
  }
  if (pending) lines.push([pending]);
  return lines;
}

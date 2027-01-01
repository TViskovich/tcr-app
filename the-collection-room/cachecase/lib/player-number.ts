// Sports-card Player Number (collection_items.player_number, 0–99; NULL =
// not specified — supabase/migrations/20261231120000_add_collection_item_
// player_number.sql). The Add/Edit forms hold it as a string option ('' =
// not specified) for SelectField; these convert at the edges. Pure (no
// React Native imports) so it is unit-tested with Node
// (lib/player-number.test.ts).

export const PLAYER_NUMBER_MIN = 0;
export const PLAYER_NUMBER_MAX = 99;
export const PLAYER_NUMBER_NONE = 'Not specified';

/** The compact selector's trigger width and its menu's list cap (pt). */
export const PLAYER_NUMBER_FIELD_WIDTH = 130;
export const PLAYER_NUMBER_MENU_HEIGHT = 264;

/** The selector's options: "Not specified" (clears), then 0–99. */
export const PLAYER_NUMBER_OPTIONS: string[] = [
  PLAYER_NUMBER_NONE,
  ...Array.from({ length: PLAYER_NUMBER_MAX - PLAYER_NUMBER_MIN + 1 }, (_, i) => String(PLAYER_NUMBER_MIN + i)),
];

/** A whole number 0–99 (0 is a real number), else null. */
export function parsePlayerNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const n = Number(text);
  return n >= PLAYER_NUMBER_MIN && n <= PLAYER_NUMBER_MAX ? n : null;
}

/** Form state for a stored number: '' when not specified. */
export function playerNumberToForm(value: number | null | undefined): string {
  const n = parsePlayerNumber(value);
  return n === null ? '' : String(n);
}

/** The selector's choice as form state: "Not specified" clears. */
export function playerNumberFromOption(option: string): string {
  return playerNumberToForm(parsePlayerNumber(option));
}

/** Item Detail's pill text ("#23", "#0"), or null for no pill. */
export function formatPlayerNumber(value: number | null | undefined): string | null {
  const n = parsePlayerNumber(value);
  return n === null ? null : `#${n}`;
}

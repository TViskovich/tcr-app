-- Optional sports-card Player Number (feature/next-update).
--
-- A player's jersey number, 0–99, chosen in the sports-card Add/Edit form
-- and shown on Item Detail as a "#23" pill beside the player's name. Stored
-- on its own, never folded into player or title. NULL = not specified; 0 is
-- a real number.
--
-- Additive and backward compatible: a nullable column with no default, so
-- adding it rewrites no rows and every existing item reads NULL. Older app
-- builds never select or write it by name (they read items with '*', and
-- their inserts/updates leave it out), so they keep working unchanged.
--
-- Deploy this BEFORE an app build that writes player_number: that build's
-- sports-card insert and update include the column and would fail without
-- it.

ALTER TABLE public.collection_items
  ADD COLUMN IF NOT EXISTS player_number smallint;

-- Whole numbers 0–99 only (smallint already rules out decimals).
ALTER TABLE public.collection_items
  DROP CONSTRAINT IF EXISTS collection_items_player_number_range,
  ADD CONSTRAINT collection_items_player_number_range
    CHECK (player_number IS NULL OR player_number BETWEEN 0 AND 99);

-- Sports cards only.
ALTER TABLE public.collection_items
  DROP CONSTRAINT IF EXISTS collection_items_player_number_sports_card,
  ADD CONSTRAINT collection_items_player_number_sports_card
    CHECK (player_number IS NULL OR item_type = 'sports_card');

-- Clients update collection_items through per-column UPDATE grants (the
-- baseline grants a fixed list; folder_id was added the same way in
-- 20260911170000). INSERT and SELECT are table-wide, so they already cover
-- the new column; RLS still decides whose rows a collector may change.
GRANT UPDATE (player_number) ON public.collection_items TO authenticated;

COMMENT ON COLUMN public.collection_items.player_number IS
  'Optional sports-card player (jersey) number, 0-99. NULL = not specified.';

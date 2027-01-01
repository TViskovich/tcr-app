-- Item Favorites (feature/next-update).
--
-- The owner can star an item as a Favorite from its Item Detail page.
-- Collection Detail's Favorites filter then shows it in every collection it
-- is placed in (home and linked): the flag belongs to the item, not to a
-- collection membership. Distinct from Likes (anyone's), Tags (saved by
-- other collectors) and Grails (the owner's nine showcase slots).
--
-- Additive and backward compatible: a NOT NULL boolean with a constant
-- default, so every existing item reads false and adding it rewrites no
-- rows (Postgres stores a constant default in the catalog). Older app
-- builds never name the column (they read items with '*' and leave it out
-- of inserts and updates), so they keep working unchanged.
--
-- Deploy this BEFORE an app build that reads or writes is_favorite.

ALTER TABLE public.collection_items
  ADD COLUMN IF NOT EXISTS is_favorite boolean NOT NULL DEFAULT false;

-- Clients update collection_items through per-column UPDATE grants (the
-- baseline grants a fixed list; folder_id and player_number were added the
-- same way). The existing items_update_own policy (auth.uid() = user_id)
-- keeps it owner-only: anyone else's UPDATE matches no rows. SELECT is
-- table-wide, so whoever may see the item also sees whether it is a
-- Favorite (the Favorites filter works for visitors too).
GRANT UPDATE (is_favorite) ON public.collection_items TO authenticated;

COMMENT ON COLUMN public.collection_items.is_favorite IS
  'Owner-set Favorite flag, shown in every collection the item is placed in. Default false.';

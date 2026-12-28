-- Multiple collections per item — membership table (feature/next-update).
--
-- An item can now appear in several of its owner's collections without being
-- duplicated. Design (approved 2026-12-28):
--
--   * public.collection_item_memberships holds one row per (collection, item)
--     placement, with that collection's own position for the item. The
--     primary key makes a duplicate placement impossible.
--   * collection_items.folder_id stays, unchanged in meaning for every
--     existing reader, as the item's HOME collection. Every item always has
--     a membership row for its home (kept in step by triggers below), so an
--     item is never in zero collections and older app builds — which read
--     items by folder_id — keep working exactly as before.
--   * Visibility, moderation and privacy stay anchored to the home
--     collection (decision 1). Nothing here changes who can read an item.
--   * Deleting a collection keeps items that are also in another collection
--     (they are re-homed there); items only in the deleted collection are
--     deleted with it, as before (decision 2).
--   * An item's last membership cannot be removed (decision 3).
--
-- Existing data: every existing item gets exactly one membership — its
-- current folder_id, with its current sort_order — and nothing else. No item
-- row, image, detail, post, like or comment is modified.

-- One explicit transaction: LOCK TABLE is only valid inside one, and the
-- lock is held until COMMIT. Writers are blocked for the duration so the
-- backfill below and the triggers that keep memberships in step afterwards
-- see one consistent set.
BEGIN;

LOCK TABLE public.folders, public.collection_items IN SHARE ROW EXCLUSIVE MODE;

-- ── Pre-flight: every item's folder belongs to the item's owner ───────────
-- The composite foreign keys below enforce this from now on; existing data
-- must already satisfy it or the migration stops here with nothing changed.
DO $$
DECLARE
  v_mismatched bigint;
BEGIN
  SELECT count(*) INTO v_mismatched
  FROM public.collection_items ci
  JOIN public.folders f ON f.id = ci.folder_id
  WHERE f.user_id IS DISTINCT FROM ci.user_id;

  IF v_mismatched > 0 THEN
    RAISE EXCEPTION 'collection_item_memberships: % item(s) live in a folder owned by someone else; resolve before migrating', v_mismatched;
  END IF;
END;
$$;

-- ── Table ──────────────────────────────────────────────────────────────────
-- (id, user_id) keys let the memberships table reference "this item AND its
-- owner" / "this folder AND its owner" with the SAME user_id column, so a
-- membership can only ever join an item to a collection of the same owner —
-- enforced by the database itself, whatever any function does.
ALTER TABLE public.collection_items
  ADD CONSTRAINT collection_items_id_user_id_key UNIQUE (id, user_id);
ALTER TABLE public.folders
  ADD CONSTRAINT folders_id_user_id_key UNIQUE (id, user_id);

CREATE TABLE public.collection_item_memberships (
  folder_id  uuid        NOT NULL,
  item_id    uuid        NOT NULL,
  user_id    uuid        NOT NULL,
  -- This collection's own position for the item (ascending). Independent of
  -- the item's position in any other collection.
  sort_order integer     NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT collection_item_memberships_pkey PRIMARY KEY (folder_id, item_id),
  CONSTRAINT collection_item_memberships_item_fkey
    FOREIGN KEY (item_id, user_id) REFERENCES public.collection_items (id, user_id) ON DELETE CASCADE,
  CONSTRAINT collection_item_memberships_folder_fkey
    FOREIGN KEY (folder_id, user_id) REFERENCES public.folders (id, user_id) ON DELETE CASCADE
);

COMMENT ON TABLE public.collection_item_memberships IS
  'Placements of collection items in collections (many-to-many, same owner). The row matching collection_items.folder_id is the item''s home. Writes only through SECURITY DEFINER functions.';

CREATE INDEX collection_item_memberships_item_id_idx ON public.collection_item_memberships (item_id);
CREATE INDEX collection_item_memberships_folder_sort_order_idx ON public.collection_item_memberships (folder_id, sort_order);

-- ── Backfill: one membership per existing item, its current home ─────────
INSERT INTO public.collection_item_memberships (folder_id, item_id, user_id, sort_order, created_at)
SELECT ci.folder_id, ci.id, ci.user_id, ci.sort_order, COALESCE(ci.created_at, now())
FROM public.collection_items ci;

DO $$
DECLARE
  v_items bigint;
  v_memberships bigint;
  v_unmatched bigint;
BEGIN
  SELECT count(*) INTO v_items FROM public.collection_items;
  SELECT count(*) INTO v_memberships FROM public.collection_item_memberships;
  SELECT count(*) INTO v_unmatched
  FROM public.collection_items ci
  WHERE NOT EXISTS (
    SELECT 1 FROM public.collection_item_memberships m
    WHERE m.item_id = ci.id AND m.folder_id = ci.folder_id
      AND m.user_id = ci.user_id AND m.sort_order = ci.sort_order
  );
  IF v_items <> v_memberships OR v_unmatched <> 0 THEN
    RAISE EXCEPTION 'collection_item_memberships backfill mismatch: % items, % memberships, % unmatched',
      v_items, v_memberships, v_unmatched;
  END IF;
END;
$$;

-- ── Access ────────────────────────────────────────────────────────────────
-- Read: a placement is visible exactly when the caller can already see BOTH
-- the collection row and the item row under those tables' own RLS (privacy,
-- hierarchy, blocks, account lifecycle, moderation). No new access rule.
-- Write: none for clients; only the SECURITY DEFINER functions below.
ALTER TABLE public.collection_item_memberships ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.collection_item_memberships FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.collection_item_memberships TO anon, authenticated;

CREATE POLICY memberships_select_visible ON public.collection_item_memberships
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (SELECT 1 FROM public.folders f WHERE f.id = collection_item_memberships.folder_id)
    AND EXISTS (SELECT 1 FROM public.collection_items ci WHERE ci.id = collection_item_memberships.item_id)
  );

-- The same restrictive guards every public table carries (account lifecycle,
-- blocks, moderation). Already implied by the policy above; stated here so
-- the catalog-wide guard audits hold and nothing depends on that implication.
CREATE POLICY account_lifecycle_read_guard ON public.collection_item_memberships
  AS RESTRICTIVE FOR SELECT TO public
  USING (
    (NOT (SELECT private.caller_is_hidden()))
    AND (NOT COALESCE((user_id = ANY ((SELECT private.hidden_account_ids())::uuid[])), false))
  );

CREATE POLICY user_block_read_guard ON public.collection_item_memberships
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT COALESCE((user_id = ANY ((SELECT private.block_related_ids())::uuid[])), false));

CREATE POLICY moderation_read_guard ON public.collection_item_memberships
  AS RESTRICTIVE FOR SELECT TO public
  USING (
    (NOT COALESCE((item_id = ANY ((SELECT private.moderated_ids_for_caller('collection_item'))::uuid[])), false))
    AND (NOT COALESCE((folder_id = ANY ((SELECT private.moderated_folder_tree_for_caller())::uuid[])), false))
  );

-- Suspended / deleting / policy-pending accounts can't write, same guard as
-- collection_items and folders.
CREATE TRIGGER account_write_guard
  BEFORE INSERT OR DELETE OR UPDATE ON public.collection_item_memberships
  FOR EACH STATEMENT EXECUTE FUNCTION private.guard_account_write();

-- ── Keep the home membership in step with collection_items.folder_id ─────
-- New item: its home membership, at the position the insert trigger
-- assigned (the front of the collection, as before).
CREATE FUNCTION private.collection_item_home_membership_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.collection_item_memberships (folder_id, item_id, user_id, sort_order)
  VALUES (NEW.folder_id, NEW.id, NEW.user_id, NEW.sort_order);
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_collection_item_home_membership_insert
  AFTER INSERT ON public.collection_items
  FOR EACH ROW EXECUTE FUNCTION private.collection_item_home_membership_insert();

-- Home change (any path: move_collection_items, an older build's direct
-- folder_id update, re-homing on remove or collection delete) = leave the
-- old home, join the new one. If the item is already in the new home it
-- keeps that position; otherwise it goes to the end. sort_order mirrors the
-- home position so older builds see the same order. Runs after the existing
-- ownership and moderation guards (trigger names sort after theirs).
CREATE FUNCTION private.collection_item_home_membership_move()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order integer;
BEGIN
  IF NEW.folder_id IS NOT DISTINCT FROM OLD.folder_id THEN
    RETURN NEW;
  END IF;

  SELECT m.sort_order INTO v_order
  FROM public.collection_item_memberships m
  WHERE m.folder_id = NEW.folder_id AND m.item_id = NEW.id;

  IF NOT FOUND THEN
    SELECT COALESCE(MAX(m.sort_order), -1) + 1 INTO v_order
    FROM public.collection_item_memberships m
    WHERE m.folder_id = NEW.folder_id;

    INSERT INTO public.collection_item_memberships (folder_id, item_id, user_id, sort_order)
    VALUES (NEW.folder_id, NEW.id, NEW.user_id, v_order);
  END IF;

  DELETE FROM public.collection_item_memberships m
  WHERE m.folder_id = OLD.folder_id AND m.item_id = OLD.id;

  NEW.sort_order := v_order;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_collection_item_home_membership
  BEFORE UPDATE OF folder_id ON public.collection_items
  FOR EACH ROW EXECUTE FUNCTION private.collection_item_home_membership_move();

-- New items still go to the FRONT of their collection — now measured
-- against everything shown there, linked items included.
CREATE OR REPLACE FUNCTION public.assign_collection_item_sort_order()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_min integer;
BEGIN
  SELECT MIN(m.sort_order) INTO v_min
  FROM public.collection_item_memberships m
  WHERE m.folder_id = NEW.folder_id;
  NEW.sort_order := COALESCE(v_min, 0) - 1;
  RETURN NEW;
END;
$$;

-- ── Collection delete keeps items that live elsewhere too ─────────────────
-- Owner deletes only (auth.uid() = owner): items homed here that also belong
-- to another existing collection are re-homed to the one they joined first,
-- so the folder_id cascade only deletes items that were in this collection
-- alone. Skipped for a collection in a moderated tree (items there can't
-- leave it — same rule as moving them out) and for non-owner deletes such
-- as account deletion, where everything goes anyway.
CREATE FUNCTION private.folder_delete_rehome_shared_items()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS DISTINCT FROM OLD.user_id OR private.folder_tree_moderated(OLD.id) THEN
    RETURN OLD;
  END IF;

  UPDATE public.collection_items ci
  SET folder_id = nh.folder_id
  FROM (
    SELECT DISTINCT ON (m.item_id) m.item_id, m.folder_id
    FROM public.collection_item_memberships m
    JOIN public.collection_items c ON c.id = m.item_id AND c.folder_id = OLD.id
    JOIN public.folders f ON f.id = m.folder_id
    WHERE m.folder_id <> OLD.id
    ORDER BY m.item_id, m.created_at, m.folder_id
  ) nh
  WHERE ci.id = nh.item_id AND ci.folder_id = OLD.id;

  RETURN OLD;
END;
$$;

CREATE TRIGGER trg_folder_delete_rehome_shared_items
  BEFORE DELETE ON public.folders
  FOR EACH ROW EXECUTE FUNCTION private.folder_delete_rehome_shared_items();

REVOKE ALL ON FUNCTION private.collection_item_home_membership_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.collection_item_home_membership_move() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.folder_delete_rehome_shared_items() FROM PUBLIC, anon, authenticated;

-- ── add_items_to_collections ──────────────────────────────────────────────
-- Adds each item to each collection (all the caller's own), appended in the
-- order given. Already-present placements are left exactly as they are.
-- Never removes anything. All-or-nothing. Returns placements created.
CREATE FUNCTION public.add_items_to_collections(p_item_ids uuid[], p_folder_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_items uuid[];
  v_folders uuid[];
  v_item_count integer;
  v_folder_count integer;
  v_matched integer;
  v_folder uuid;
  v_base integer;
  v_added integer;
  v_total integer := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_item_ids IS NULL OR p_folder_ids IS NULL
     OR array_position(p_item_ids, NULL) IS NOT NULL OR array_position(p_folder_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Items and collections are required';
  END IF;

  -- First occurrence of each id, in the caller's order.
  SELECT array_agg(id ORDER BY first_ord) INTO v_items
  FROM (SELECT id, MIN(ord) AS first_ord FROM unnest(p_item_ids) WITH ORDINALITY AS t(id, ord) GROUP BY id) s;
  SELECT array_agg(id ORDER BY first_ord) INTO v_folders
  FROM (SELECT id, MIN(ord) AS first_ord FROM unnest(p_folder_ids) WITH ORDINALITY AS t(id, ord) GROUP BY id) s;

  v_item_count := COALESCE(array_length(v_items, 1), 0);
  v_folder_count := COALESCE(array_length(v_folders, 1), 0);
  IF v_item_count = 0 OR v_folder_count = 0 THEN
    RAISE EXCEPTION 'No items or collections supplied';
  END IF;
  IF v_item_count > 500 OR v_folder_count > 50 THEN
    RAISE EXCEPTION 'Too many items or collections in one request';
  END IF;

  -- Serialises appends per collection (also taken by move/reorder/remove).
  PERFORM 1 FROM public.folders f
  WHERE f.id = ANY (v_folders) AND f.user_id = v_caller
  ORDER BY f.id
  FOR NO KEY UPDATE;

  SELECT count(*) INTO v_matched
  FROM public.folders f
  WHERE f.id = ANY (v_folders) AND f.user_id = v_caller;
  IF v_matched <> v_folder_count THEN
    RAISE EXCEPTION 'One or more collections are invalid or not yours';
  END IF;

  PERFORM 1 FROM public.collection_items ci
  WHERE ci.id = ANY (v_items)
  ORDER BY ci.id
  FOR SHARE;

  SELECT count(*) INTO v_matched
  FROM public.collection_items ci
  WHERE ci.id = ANY (v_items) AND ci.user_id = v_caller AND ci.collection_status = 'active';
  IF v_matched <> v_item_count THEN
    RAISE EXCEPTION 'One or more items are invalid or not yours';
  END IF;

  -- Moderated content can't be spread into more collections, and nothing
  -- can be added into a collection under moderation.
  IF EXISTS (SELECT 1 FROM unnest(v_folders) AS f(id) WHERE private.folder_tree_moderated(f.id))
     OR EXISTS (SELECT 1 FROM unnest(v_items) AS i(id) WHERE private.item_hidden(i.id)) THEN
    RAISE EXCEPTION 'content_unavailable' USING ERRCODE = '42501';
  END IF;

  FOREACH v_folder IN ARRAY v_folders LOOP
    SELECT COALESCE(MAX(m.sort_order), -1) + 1 INTO v_base
    FROM public.collection_item_memberships m
    WHERE m.folder_id = v_folder;

    INSERT INTO public.collection_item_memberships (folder_id, item_id, user_id, sort_order)
    SELECT v_folder, n.id, v_caller, v_base + (ROW_NUMBER() OVER (ORDER BY n.ord))::integer - 1
    FROM unnest(v_items) WITH ORDINALITY AS n(id, ord)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.collection_item_memberships m
      WHERE m.folder_id = v_folder AND m.item_id = n.id
    );

    GET DIAGNOSTICS v_added = ROW_COUNT;
    v_total := v_total + v_added;
  END LOOP;

  RETURN v_total;
END;
$$;

-- ── remove_items_from_collection ──────────────────────────────────────────
-- Takes items out of one collection without deleting them. An item whose
-- home this is moves its home to the collection it joined first among the
-- rest. Refuses (whole call) if any item would be left in no collection.
-- Returns placements removed.
CREATE FUNCTION public.remove_items_from_collection(p_folder_id uuid, p_item_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_ids uuid[];
  v_expected integer;
  v_matched integer;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_folder_id IS NULL OR p_item_ids IS NULL OR array_position(p_item_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Collection and items are required';
  END IF;

  SELECT array_agg(DISTINCT id) INTO v_ids FROM unnest(p_item_ids) AS id;
  v_expected := COALESCE(array_length(v_ids, 1), 0);
  IF v_expected = 0 THEN
    RAISE EXCEPTION 'No items supplied';
  END IF;
  IF v_expected > 500 THEN
    RAISE EXCEPTION 'Too many items in one request';
  END IF;

  IF NOT public.folder_owned_by(p_folder_id, v_caller) THEN
    RAISE EXCEPTION 'Folder not found or not owned by caller';
  END IF;

  PERFORM 1 FROM public.folders f WHERE f.id = p_folder_id FOR NO KEY UPDATE;
  PERFORM 1 FROM public.collection_items ci WHERE ci.id = ANY (v_ids) ORDER BY ci.id FOR UPDATE;

  SELECT count(*) INTO v_matched
  FROM public.collection_item_memberships m
  JOIN public.collection_items ci ON ci.id = m.item_id
  WHERE m.folder_id = p_folder_id
    AND m.item_id = ANY (v_ids)
    AND ci.user_id = v_caller
    AND ci.collection_status = 'active';
  IF v_matched <> v_expected THEN
    RAISE EXCEPTION 'One or more items are invalid, not yours, or not in this folder';
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(v_ids) AS t(id)
    WHERE (SELECT count(*) FROM public.collection_item_memberships m WHERE m.item_id = t.id) < 2
  ) THEN
    RAISE EXCEPTION 'last_collection'
      USING ERRCODE = 'P0001', HINT = 'An item must stay in at least one collection. Move or delete it instead.';
  END IF;

  -- Home leaves this collection (the existing guards still apply: an item
  -- can't leave a moderated collection tree).
  UPDATE public.collection_items ci
  SET folder_id = nh.folder_id
  FROM (
    SELECT DISTINCT ON (m.item_id) m.item_id, m.folder_id
    FROM public.collection_item_memberships m
    WHERE m.item_id = ANY (v_ids) AND m.folder_id <> p_folder_id
    ORDER BY m.item_id, m.created_at, m.folder_id
  ) nh
  WHERE ci.id = nh.item_id AND ci.folder_id = p_folder_id;

  DELETE FROM public.collection_item_memberships m
  WHERE m.folder_id = p_folder_id AND m.item_id = ANY (v_ids);

  RETURN v_expected;
END;
$$;

REVOKE ALL ON FUNCTION public.add_items_to_collections(uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_items_to_collections(uuid[], uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.remove_items_from_collection(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_items_from_collection(uuid, uuid[]) TO authenticated;

-- ── move_collection_items (same signature, membership-aware) ──────────────
-- Move = leave the source collection, join the destination (appended in the
-- caller's order; an item already there keeps its place there). Other
-- collections the items are in are untouched. Moving an item out of its
-- home makes the destination its home. Older builds only ever pass items
-- whose home is the source, which behaves exactly as before.
CREATE OR REPLACE FUNCTION public.move_collection_items(p_item_ids uuid[], p_source_folder_id uuid, p_destination_folder_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_ids uuid[];
  v_expected_count integer;
  v_matched_count integer;
  v_base_order integer;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT array_agg(DISTINCT id) INTO v_ids FROM unnest(p_item_ids) AS id;
  v_expected_count := coalesce(array_length(v_ids, 1), 0);

  IF v_expected_count = 0 THEN
    RAISE EXCEPTION 'No items supplied';
  END IF;

  IF p_source_folder_id IS NULL OR p_destination_folder_id IS NULL THEN
    RAISE EXCEPTION 'Source and destination folder are required';
  END IF;

  IF p_destination_folder_id = p_source_folder_id THEN
    RAISE EXCEPTION 'Destination folder must be different from the source folder';
  END IF;

  IF NOT public.folder_owned_by(p_destination_folder_id, v_caller) THEN
    RAISE EXCEPTION 'Destination folder not found or not owned by caller';
  END IF;

  -- Serialise against other appends/reorders of either collection, then
  -- lock the items themselves.
  PERFORM 1 FROM public.folders f
  WHERE f.id IN (p_source_folder_id, p_destination_folder_id) AND f.user_id = v_caller
  ORDER BY f.id
  FOR NO KEY UPDATE;

  PERFORM 1
  FROM public.collection_items
  WHERE id = ANY(v_ids)
  ORDER BY id
  FOR UPDATE;

  SELECT count(*) INTO v_matched_count
  FROM public.collection_items ci
  JOIN public.collection_item_memberships m
    ON m.item_id = ci.id AND m.folder_id = p_source_folder_id
  WHERE ci.id = ANY(v_ids)
    AND ci.user_id = v_caller
    AND ci.collection_status = 'active';

  IF v_matched_count IS DISTINCT FROM v_expected_count THEN
    RAISE EXCEPTION 'One or more selected items are invalid, not yours, or no longer in the expected folder';
  END IF;

  SELECT COALESCE(MAX(m.sort_order), -1) + 1 INTO v_base_order
  FROM public.collection_item_memberships m
  WHERE m.folder_id = p_destination_folder_id;

  -- Join the destination, appended in exactly the order the CALLER supplied
  -- p_item_ids (first occurrence of each id).
  INSERT INTO public.collection_item_memberships (folder_id, item_id, user_id, sort_order)
  SELECT p_destination_folder_id, s.id, v_caller, v_base_order + (ROW_NUMBER() OVER (ORDER BY s.first_ord))::integer - 1
  FROM (
    SELECT id, MIN(ord) AS first_ord
    FROM unnest(p_item_ids) WITH ORDINALITY AS t(id, ord)
    GROUP BY id
  ) s
  WHERE NOT EXISTS (
    SELECT 1 FROM public.collection_item_memberships m
    WHERE m.folder_id = p_destination_folder_id AND m.item_id = s.id
  );

  -- Items whose home is the source: the destination becomes their home (the
  -- home-sync trigger drops the source membership and mirrors sort_order;
  -- the existing ownership and moderation guards run first).
  UPDATE public.collection_items ci
  SET folder_id = p_destination_folder_id
  WHERE ci.id = ANY(v_ids) AND ci.folder_id = p_source_folder_id;

  -- Everything else just leaves the source.
  DELETE FROM public.collection_item_memberships m
  WHERE m.folder_id = p_source_folder_id AND m.item_id = ANY(v_ids);

  RETURN v_expected_count;
END;
$$;

-- ── reorder_collection_items (same signature, per-collection order) ───────
-- Full list (every active item shown in the collection): positions 0..n-1.
-- Older builds only see items whose home is this collection; when exactly
-- that set is supplied, those items are rearranged among their own slots
-- and every linked item keeps its place. The home position is mirrored to
-- collection_items.sort_order so older builds see the same order.
CREATE OR REPLACE FUNCTION public.reorder_collection_items(p_folder_id uuid, p_item_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_expected_count integer;
  v_distinct_count integer;
  v_current_count integer;
  v_matched_count integer;
  v_home_count integer;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT public.folder_owned_by(p_folder_id, v_caller) THEN
    RAISE EXCEPTION 'Folder not found or not owned by caller';
  END IF;

  v_expected_count := COALESCE(array_length(p_item_ids, 1), 0);
  IF v_expected_count = 0 THEN
    RAISE EXCEPTION 'No items supplied';
  END IF;

  SELECT COUNT(DISTINCT id) INTO v_distinct_count FROM unnest(p_item_ids) AS id;
  IF v_distinct_count <> v_expected_count THEN
    RAISE EXCEPTION 'Duplicate item ids are not allowed';
  END IF;

  -- Serialises against adds/moves/removes for this collection and locks its
  -- current placements, so a stale client list fails the checks below
  -- atomically rather than silently reordering a partial set.
  PERFORM 1 FROM public.folders f WHERE f.id = p_folder_id FOR NO KEY UPDATE;
  PERFORM 1 FROM public.collection_item_memberships m WHERE m.folder_id = p_folder_id FOR UPDATE;

  SELECT COUNT(*) INTO v_current_count
  FROM public.collection_item_memberships m
  JOIN public.collection_items ci ON ci.id = m.item_id
  WHERE m.folder_id = p_folder_id AND ci.collection_status = 'active';

  SELECT COUNT(*) INTO v_matched_count
  FROM public.collection_item_memberships m
  JOIN public.collection_items ci ON ci.id = m.item_id
  WHERE m.folder_id = p_folder_id
    AND m.item_id = ANY(p_item_ids)
    AND ci.user_id = v_caller
    AND ci.collection_status = 'active';

  IF v_matched_count <> v_expected_count THEN
    IF v_current_count <> v_expected_count THEN
      RAISE EXCEPTION 'Item list does not match the folder''s current items';
    END IF;
    RAISE EXCEPTION 'One or more items are invalid, not yours, or not in this folder';
  END IF;

  IF v_current_count = v_expected_count THEN
    UPDATE public.collection_item_memberships m
    SET sort_order = ordered.new_order
    FROM (
      SELECT id, (ord - 1)::integer AS new_order
      FROM unnest(p_item_ids) WITH ORDINALITY AS t(id, ord)
    ) ordered
    WHERE m.folder_id = p_folder_id AND m.item_id = ordered.id;
  ELSE
    SELECT COUNT(*) INTO v_home_count
    FROM public.collection_items ci
    WHERE ci.folder_id = p_folder_id AND ci.collection_status = 'active';

    IF v_home_count <> v_expected_count OR EXISTS (
      SELECT 1 FROM public.collection_items ci
      WHERE ci.id = ANY(p_item_ids) AND ci.folder_id IS DISTINCT FROM p_folder_id
    ) THEN
      RAISE EXCEPTION 'Item list does not match the folder''s current items';
    END IF;

    WITH cur AS (
      SELECT m.item_id,
             (ROW_NUMBER() OVER (ORDER BY m.sort_order, m.created_at, m.item_id))::integer AS pos,
             (m.item_id = ANY(p_item_ids)) AS supplied
      FROM public.collection_item_memberships m
      JOIN public.collection_items ci ON ci.id = m.item_id
      WHERE m.folder_id = p_folder_id AND ci.collection_status = 'active'
    ), supplied_slots AS (
      SELECT pos, ROW_NUMBER() OVER (ORDER BY pos) AS k FROM cur WHERE supplied
    ), wanted AS (
      SELECT id, ord FROM unnest(p_item_ids) WITH ORDINALITY AS t(id, ord)
    ), final AS (
      SELECT c.item_id, c.pos FROM cur c WHERE NOT c.supplied
      UNION ALL
      SELECT w.id, s.pos FROM wanted w JOIN supplied_slots s ON s.k = w.ord
    )
    UPDATE public.collection_item_memberships m
    SET sort_order = final.pos - 1
    FROM final
    WHERE m.folder_id = p_folder_id AND m.item_id = final.item_id;
  END IF;

  UPDATE public.collection_items ci
  SET sort_order = m.sort_order
  FROM public.collection_item_memberships m
  WHERE m.folder_id = p_folder_id
    AND m.item_id = ci.id
    AND ci.folder_id = p_folder_id
    AND ci.sort_order IS DISTINCT FROM m.sort_order;
END;
$$;

-- ── Counts and search read placements ─────────────────────────────────────
-- total_items still counts each item once, even if it sits in several
-- collections of the same tree. SECURITY INVOKER as before (RLS applies).
CREATE OR REPLACE FUNCTION public.folder_tally(p_folder_id uuid)
RETURNS TABLE(total_items bigint, child_collections bigint)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH RECURSIVE tree(id) AS (
    SELECT f.id FROM public.folders f WHERE f.id = p_folder_id
    UNION
    SELECT c.id FROM public.folders c JOIN tree t ON c.parent_folder_id = t.id
  )
  SELECT
    (
      SELECT count(DISTINCT ci.id)
      FROM public.collection_item_memberships m
      JOIN tree t ON m.folder_id = t.id
      JOIN public.collection_items ci ON ci.id = m.item_id
      WHERE ci.collection_status = 'active'
    ) AS total_items,
    (
      SELECT count(*)
      FROM public.folders c
      WHERE c.parent_folder_id = p_folder_id
    ) AS child_collections;
$$;

CREATE OR REPLACE FUNCTION public.search_collection_items(p_folder_id uuid, p_query text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
RETURNS TABLE(item_id uuid)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT d.item_id
  FROM public.collection_item_memberships m
  JOIN public.collection_item_search_documents d ON d.item_id = m.item_id
  CROSS JOIN (SELECT public.search_query_terms(p_query) AS terms) q
  WHERE m.folder_id = p_folder_id
    AND d.collection_status = 'active'
    AND public.search_document_matches(d.document, q.terms)
  ORDER BY m.sort_order ASC NULLS LAST, d.item_id ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 200)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

-- ── Cover moderation also covers linked items ─────────────────────────────
-- Unchanged except that restricted_item_ids now:
--   * includes items placed in the collection by membership, not only items
--     whose home it is — otherwise a moderated linked item could surface in
--     the collection's previews;
--   * for anyone but the owner, also lists any linked item (or picked cover
--     item) whose HOME collection the caller can't see — private, under a
--     private parent, moderated, or blocked. Visibility stays anchored to
--     the home: putting a private-home item in a public collection never
--     exposes it as that collection's cover.
CREATE OR REPLACE FUNCTION public.folder_cover_eligibility(p_folder_ids uuid[], p_caller uuid)
 RETURNS TABLE(folder_id uuid, authorized boolean, cover_item_owned boolean, cover_path_restricted boolean, restricted_item_ids uuid[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  WITH f AS (
    SELECT f.id, f.user_id, f.cover_item_id, f.cover_storage_path,
           (p_caller IS NOT NULL AND p_caller = f.user_id) AS is_owner
    FROM public.folders f
    WHERE f.id = ANY (p_folder_ids) AND cardinality(p_folder_ids) <= 50
  ), a AS (
    SELECT f.*,
           (NOT private.account_is_hidden(f.user_id) AND NOT private.account_is_hidden(p_caller) AND (
              f.is_owner OR (
                NOT private.users_blocked(p_caller, f.user_id)
                AND NOT private.folder_tree_moderated(f.id)
                AND (public._folder_is_effectively_visible_for(f.id, p_caller)
                     OR EXISTS (SELECT 1 FROM public.profile_grail_slots g
                                WHERE g.entry_type = 'collection' AND g.collection_id = f.id AND g.user_id = f.user_id))))
           ) AS authorized
    FROM f
  )
  SELECT a.id,
         a.authorized,
         (a.cover_item_id IS NULL OR EXISTS (SELECT 1 FROM public.collection_items ci
                                              WHERE ci.id = a.cover_item_id AND ci.user_id = a.user_id)),
         (a.authorized AND ((NOT a.is_owner AND private.image_path_moderated(a.cover_storage_path))
                            OR private.media_child_safety_held('item-images', a.cover_storage_path))),
         CASE WHEN a.authorized THEN ARRAY(
           SELECT m.target_id FROM public.moderated_content m
             JOIN public.collection_items ci ON ci.id = m.target_id
            WHERE NOT a.is_owner AND m.target_type = 'collection_item' AND m.lifted_at IS NULL
              AND (ci.folder_id = a.id OR ci.id = a.cover_item_id
                   OR EXISTS (SELECT 1 FROM public.collection_item_memberships cm WHERE cm.folder_id = a.id AND cm.item_id = ci.id))
           UNION
           SELECT i.item_id FROM public.moderated_content m
             JOIN public.collection_item_images i ON i.id = m.target_id
             JOIN public.collection_items ci ON ci.id = i.item_id
            WHERE NOT a.is_owner AND m.target_type = 'item_image' AND m.lifted_at IS NULL AND i.is_primary
              AND (ci.folder_id = a.id OR ci.id = a.cover_item_id
                   OR EXISTS (SELECT 1 FROM public.collection_item_memberships cm WHERE cm.folder_id = a.id AND cm.item_id = ci.id))
           UNION
           SELECT a.cover_item_id WHERE NOT a.is_owner AND a.cover_item_id IS NOT NULL AND private.item_hidden(a.cover_item_id)
           UNION -- 20261119120000: child-safety-held primary images, for every caller
           SELECT i.item_id FROM private.media_quarantine q
             JOIN public.collection_item_images i ON i.storage_path = q.source_path AND i.is_primary
             JOIN public.collection_items ci ON ci.id = i.item_id
            WHERE q.source_bucket = 'item-images' AND q.child_safety AND q.state NOT IN ('restored', 'cancelled')
              AND (ci.folder_id = a.id OR ci.id = a.cover_item_id
                   OR EXISTS (SELECT 1 FROM public.collection_item_memberships cm WHERE cm.folder_id = a.id AND cm.item_id = ci.id))
           UNION -- linked / picked items whose home the caller can't see
           SELECT ci.id FROM public.collection_items ci
            WHERE NOT a.is_owner AND ci.folder_id <> a.id
              AND (ci.id = a.cover_item_id
                   OR EXISTS (SELECT 1 FROM public.collection_item_memberships cm WHERE cm.folder_id = a.id AND cm.item_id = ci.id))
              AND NOT public._folder_is_effectively_visible_for(ci.folder_id, p_caller)
         ) ELSE '{}'::uuid[] END
  FROM a;
$function$;

COMMIT;

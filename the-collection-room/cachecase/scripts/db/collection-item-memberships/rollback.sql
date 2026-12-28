-- Rollback for 20261228120000_add_collection_item_memberships.sql.
--
-- Returns the schema to exactly its pre-migration shape: the six functions
-- the migration replaced are restored verbatim (taken from a pg_dump of the
-- database just before it), and the triggers, new functions, table and the
-- two (id, user_id) keys are dropped.
--
-- Nothing an item owns is lost: every item keeps its home collection
-- (collection_items.folder_id, which the migration never stopped
-- maintaining) and that collection's order (mirrored into sort_order). Only
-- the extra placements ("links" — memberships that are not an item's home)
-- disappear from the app, so they are first copied into
-- private.collection_item_memberships_rollback_links for a later restore.
--
-- Does NOT touch supabase_migrations.schema_migrations. Locally, delete that
-- row yourself to re-apply; for a hosted project, ship this as a new forward
-- migration instead of editing history.

\set ON_ERROR_STOP on

BEGIN;

LOCK TABLE public.folders, public.collection_items, public.collection_item_memberships IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS private.collection_item_memberships_rollback_links (
  folder_id   uuid        NOT NULL,
  item_id     uuid        NOT NULL,
  user_id     uuid        NOT NULL,
  sort_order  integer     NOT NULL,
  created_at  timestamptz NOT NULL,
  exported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (folder_id, item_id, exported_at)
);
REVOKE ALL ON TABLE private.collection_item_memberships_rollback_links FROM PUBLIC, anon, authenticated;

INSERT INTO private.collection_item_memberships_rollback_links (folder_id, item_id, user_id, sort_order, created_at)
SELECT m.folder_id, m.item_id, m.user_id, m.sort_order, m.created_at
FROM public.collection_item_memberships m
JOIN public.collection_items ci ON ci.id = m.item_id
WHERE m.folder_id <> ci.folder_id;

DROP TRIGGER trg_folder_delete_rehome_shared_items ON public.folders;
DROP TRIGGER trg_sync_collection_item_home_membership ON public.collection_items;
DROP TRIGGER trg_collection_item_home_membership_insert ON public.collection_items;

-- ── Original definitions, verbatim ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.move_collection_items(p_item_ids uuid[], p_source_folder_id uuid, p_destination_folder_id uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_ids uuid[];
  v_expected_count integer;
  v_matched_count integer;
  v_moved_count integer;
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

  -- Lock candidates AND every row already in the destination folder before
  -- computing the append base offset below — a second, concurrent move (or
  -- reorder) into the same destination can't observe or produce a
  -- colliding base while this transaction is still open.
  PERFORM 1
  FROM public.collection_items
  WHERE id = ANY(v_ids)
  FOR UPDATE;

  PERFORM 1
  FROM public.collection_items
  WHERE folder_id = p_destination_folder_id
  FOR UPDATE;

  SELECT count(*) INTO v_matched_count
  FROM public.collection_items
  WHERE id = ANY(v_ids)
    AND user_id = v_caller
    AND folder_id = p_source_folder_id
    AND collection_status = 'active';

  IF v_matched_count IS DISTINCT FROM v_expected_count THEN
    RAISE EXCEPTION 'One or more selected items are invalid, not yours, or no longer in the expected folder';
  END IF;

  SELECT COALESCE(MAX(sort_order), -1) + 1 INTO v_base_order
  FROM public.collection_items
  WHERE folder_id = p_destination_folder_id;

  -- Appended in exactly the order the CALLER supplied p_item_ids (its
  -- first occurrence of each id — duplicates collapse to their earliest
  -- position, matching v_ids' own dedup above), not v_ids' unspecified
  -- array_agg(DISTINCT ...) order, which test case "bulk move appended in
  -- deterministic order" depends on.
  UPDATE public.collection_items ci
  SET folder_id = p_destination_folder_id,
      sort_order = v_base_order + seq.rn - 1
  FROM (
    SELECT id, ROW_NUMBER() OVER (ORDER BY first_ord) AS rn
    FROM (
      SELECT id, MIN(ord) AS first_ord
      FROM unnest(p_item_ids) WITH ORDINALITY AS t(id, ord)
      GROUP BY id
    ) firsts
  ) seq
  WHERE ci.id = seq.id;

  GET DIAGNOSTICS v_moved_count = ROW_COUNT;
  RETURN v_moved_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.reorder_collection_items(p_folder_id uuid, p_item_ids uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_expected_count integer;
  v_distinct_count integer;
  v_current_count integer;
  v_matched_count integer;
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

  -- Locks the folder's whole current active-item set before validating
  -- "exactly the current eligible items" below, so a concurrent add/move/
  -- delete can't be invisibly reconciled away between this check and the
  -- UPDATE — a stale client-supplied list fails the count/membership
  -- checks atomically rather than silently reordering a partial set.
  PERFORM 1 FROM public.collection_items
  WHERE folder_id = p_folder_id AND collection_status = 'active'
  FOR UPDATE;

  SELECT COUNT(*) INTO v_current_count
  FROM public.collection_items
  WHERE folder_id = p_folder_id AND collection_status = 'active';

  IF v_current_count <> v_expected_count THEN
    RAISE EXCEPTION 'Item list does not match the folder''s current items';
  END IF;

  SELECT COUNT(*) INTO v_matched_count
  FROM public.collection_items
  WHERE id = ANY(p_item_ids)
    AND folder_id = p_folder_id
    AND user_id = v_caller
    AND collection_status = 'active';

  IF v_matched_count <> v_expected_count THEN
    RAISE EXCEPTION 'One or more items are invalid, not yours, or not in this folder';
  END IF;

  UPDATE public.collection_items ci
  SET sort_order = ordered.new_order
  FROM (
    SELECT id, ord - 1 AS new_order
    FROM unnest(p_item_ids) WITH ORDINALITY AS t(id, ord)
  ) ordered
  WHERE ci.id = ordered.id AND ci.folder_id = p_folder_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.folder_tally(p_folder_id uuid) RETURNS TABLE(total_items bigint, child_collections bigint)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  WITH RECURSIVE tree(id) AS (
    SELECT f.id FROM public.folders f WHERE f.id = p_folder_id
    UNION
    SELECT c.id FROM public.folders c JOIN tree t ON c.parent_folder_id = t.id
  )
  SELECT
    (
      SELECT count(DISTINCT ci.id)
      FROM public.collection_items ci
      JOIN tree t ON ci.folder_id = t.id
      WHERE ci.collection_status = 'active'
    ) AS total_items,
    (
      SELECT count(*)
      FROM public.folders c
      WHERE c.parent_folder_id = p_folder_id
    ) AS child_collections;
$$;

CREATE OR REPLACE FUNCTION public.search_collection_items(p_folder_id uuid, p_query text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0) RETURNS TABLE(item_id uuid)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  SELECT d.item_id
  FROM public.collection_item_search_documents d
  CROSS JOIN (SELECT public.search_query_terms(p_query) AS terms) q
  WHERE d.folder_id = p_folder_id
    AND d.collection_status = 'active'
    AND public.search_document_matches(d.document, q.terms)
  ORDER BY d.sort_order ASC NULLS LAST, d.item_id ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 200)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

CREATE OR REPLACE FUNCTION public.assign_collection_item_sort_order() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
  v_min integer;
BEGIN
  SELECT MIN(sort_order) INTO v_min FROM public.collection_items WHERE folder_id = NEW.folder_id;
  NEW.sort_order := COALESCE(v_min, 0) - 1;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.folder_cover_eligibility(p_folder_ids uuid[], p_caller uuid) RETURNS TABLE(folder_id uuid, authorized boolean, cover_item_owned boolean, cover_path_restricted boolean, restricted_item_ids uuid[])
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
              AND (ci.folder_id = a.id OR ci.id = a.cover_item_id)
           UNION
           SELECT i.item_id FROM public.moderated_content m
             JOIN public.collection_item_images i ON i.id = m.target_id
             JOIN public.collection_items ci ON ci.id = i.item_id
            WHERE NOT a.is_owner AND m.target_type = 'item_image' AND m.lifted_at IS NULL AND i.is_primary
              AND (ci.folder_id = a.id OR ci.id = a.cover_item_id)
           UNION
           SELECT a.cover_item_id WHERE NOT a.is_owner AND a.cover_item_id IS NOT NULL AND private.item_hidden(a.cover_item_id)
           UNION -- 20261119120000: child-safety-held primary images, for every caller
           SELECT i.item_id FROM private.media_quarantine q
             JOIN public.collection_item_images i ON i.storage_path = q.source_path AND i.is_primary
             JOIN public.collection_items ci ON ci.id = i.item_id
            WHERE q.source_bucket = 'item-images' AND q.child_safety AND q.state NOT IN ('restored', 'cancelled')
              AND (ci.folder_id = a.id OR ci.id = a.cover_item_id)
         ) ELSE '{}'::uuid[] END
  FROM a;
$$;

DROP FUNCTION public.add_items_to_collections(uuid[], uuid[]);
DROP FUNCTION public.remove_items_from_collection(uuid, uuid[]);
DROP FUNCTION private.folder_delete_rehome_shared_items();
DROP FUNCTION private.collection_item_home_membership_move();
DROP FUNCTION private.collection_item_home_membership_insert();

DROP TABLE public.collection_item_memberships;

ALTER TABLE public.collection_items DROP CONSTRAINT collection_items_id_user_id_key;
ALTER TABLE public.folders DROP CONSTRAINT folders_id_user_id_key;

COMMIT;

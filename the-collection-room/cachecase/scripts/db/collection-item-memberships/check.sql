-- Read-only integrity check for 20261228120000_add_collection_item_memberships.sql.
-- Run after applying the migration (and any time after); changes nothing and
-- exits non-zero on the first violated invariant:
--   docker exec -i <db container> psql -v ON_ERROR_STOP=1 -U postgres -d postgres < check.sql

\set ON_ERROR_STOP on

BEGIN READ ONLY;

DO $$
DECLARE
  v_items bigint;
  v_no_home bigint;
  v_owner_mismatch bigint;
  v_order_mismatch bigint;
  v_links bigint;
BEGIN
  SELECT count(*) INTO v_items FROM public.collection_items;

  -- Every item has a membership for its home collection.
  SELECT count(*) INTO v_no_home FROM public.collection_items ci
  WHERE NOT EXISTS (SELECT 1 FROM public.collection_item_memberships m WHERE m.item_id = ci.id AND m.folder_id = ci.folder_id);

  -- Every membership joins an item and a collection of the same owner.
  SELECT count(*) INTO v_owner_mismatch FROM public.collection_item_memberships m
  JOIN public.collection_items ci ON ci.id = m.item_id JOIN public.folders f ON f.id = m.folder_id
  WHERE m.user_id <> ci.user_id OR m.user_id <> f.user_id;

  -- Older builds read collection_items.sort_order: it must equal the home position.
  SELECT count(*) INTO v_order_mismatch FROM public.collection_items ci
  JOIN public.collection_item_memberships m ON m.item_id = ci.id AND m.folder_id = ci.folder_id
  WHERE m.sort_order <> ci.sort_order;

  SELECT count(*) INTO v_links FROM public.collection_item_memberships m
  JOIN public.collection_items ci ON ci.id = m.item_id WHERE m.folder_id <> ci.folder_id;

  RAISE NOTICE 'items=%, items without home membership=%, owner mismatches=%, home order mismatches=%, extra placements (links)=%',
    v_items, v_no_home, v_owner_mismatch, v_order_mismatch, v_links;

  IF v_no_home <> 0 OR v_owner_mismatch <> 0 OR v_order_mismatch <> 0 THEN
    RAISE EXCEPTION 'collection_item_memberships integrity check FAILED';
  END IF;
END;
$$;

ROLLBACK;

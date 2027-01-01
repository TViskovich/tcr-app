-- pgTAP test for 20261231140000_add_collection_item_favorite.sql
-- (owner-set item Favorites).
-- Run against the LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back.

BEGIN;
SELECT plan(15);

CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;

CREATE FUNCTION pg_temp.fav(p_item uuid) RETURNS boolean LANGUAGE sql AS $$
  SELECT is_favorite FROM public.collection_items WHERE id = p_item
$$;

-- Owner (o) with two public collections; the item lives in A and is also
-- linked into B. Visitor (v) is another collector.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-00000fa70001', 'fav-o@example.invalid', '{"username":"fav_test_o"}'),
  ('00000000-0000-4000-8000-00000fa70002', 'fav-v@example.invalid', '{"username":"fav_test_v"}');
INSERT INTO public.folders (id, user_id, name, is_public, parent_folder_id) VALUES
  ('00000000-0000-4000-8000-00000fa7f001', '00000000-0000-4000-8000-00000fa70001', 'fav folder a', true, NULL),
  ('00000000-0000-4000-8000-00000fa7f002', '00000000-0000-4000-8000-00000fa70001', 'fav folder b', true, NULL);
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES
  ('00000000-0000-4000-8000-00000fa7e001', '00000000-0000-4000-8000-00000fa7f001', '00000000-0000-4000-8000-00000fa70001', 'fav card');
INSERT INTO public.collection_item_memberships (folder_id, item_id, user_id, sort_order) VALUES
  ('00000000-0000-4000-8000-00000fa7f002', '00000000-0000-4000-8000-00000fa7e001', '00000000-0000-4000-8000-00000fa70001', 5);

CREATE TEMP TABLE placements_before AS
  SELECT folder_id, sort_order, created_at FROM public.collection_item_memberships
  WHERE item_id = '00000000-0000-4000-8000-00000fa7e001';
GRANT SELECT ON placements_before TO authenticated;

-- ── Shape ───────────────────────────────────────────────────────────────
SELECT has_column('public', 'collection_items', 'is_favorite', 'is_favorite column exists');
SELECT col_type_is('public', 'collection_items', 'is_favorite', 'boolean', 'is_favorite is a boolean');
SELECT col_not_null('public', 'collection_items', 'is_favorite', 'is_favorite is never NULL');
SELECT col_default_is('public', 'collection_items', 'is_favorite', 'false', 'is_favorite defaults to false');
SELECT is((SELECT count(*) FROM public.collection_items WHERE is_favorite IS NULL), 0::bigint,
  'no existing item reads NULL');
SELECT is(pg_temp.fav('00000000-0000-4000-8000-00000fa7e001'), false, 'a new item is not a Favorite');
SELECT ok(has_column_privilege('authenticated', 'public.collection_items', 'is_favorite', 'UPDATE'),
  'collectors may update the column (RLS decides whose rows)');

-- ── A visitor cannot set or clear it ────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-00000fa70002');
UPDATE public.collection_items SET is_favorite = true WHERE id = '00000000-0000-4000-8000-00000fa7e001';
SELECT is(pg_temp.fav('00000000-0000-4000-8000-00000fa7e001'), false,
  'another collector''s update changes nothing');

-- ── The owner sets and clears it ────────────────────────────────────────
SELECT pg_temp.login('00000000-0000-4000-8000-00000fa70001');
UPDATE public.collection_items SET is_favorite = true WHERE id = '00000000-0000-4000-8000-00000fa7e001';
SELECT is(pg_temp.fav('00000000-0000-4000-8000-00000fa7e001'), true, 'the owner marks it a Favorite');

-- One flag for the item, so it reads as a Favorite in every collection it
-- is placed in.
SELECT is(
  (SELECT count(*) FROM public.collection_item_memberships m
     JOIN public.collection_items i ON i.id = m.item_id
    WHERE m.item_id = '00000000-0000-4000-8000-00000fa7e001' AND i.is_favorite),
  2::bigint,
  'a Favorite shows as one in both its home and linked collection');

-- Setting it leaves every placement's saved order and date untouched.
SELECT is(
  (SELECT count(*) FROM public.collection_item_memberships m
     JOIN placements_before b USING (folder_id)
    WHERE m.item_id = '00000000-0000-4000-8000-00000fa7e001'
      AND m.sort_order = b.sort_order AND m.created_at = b.created_at),
  2::bigint,
  'favoriting does not touch sort_order or the placement dates');

-- ── A visitor sees it (public item) but the flag is still theirs to read only
SELECT pg_temp.login('00000000-0000-4000-8000-00000fa70002');
SELECT is(pg_temp.fav('00000000-0000-4000-8000-00000fa7e001'), true, 'a visitor reads the owner''s Favorite');
UPDATE public.collection_items SET is_favorite = false WHERE id = '00000000-0000-4000-8000-00000fa7e001';
SELECT is(pg_temp.fav('00000000-0000-4000-8000-00000fa7e001'), true, 'a visitor cannot clear it');

SELECT pg_temp.login('00000000-0000-4000-8000-00000fa70001');
UPDATE public.collection_items SET is_favorite = false WHERE id = '00000000-0000-4000-8000-00000fa7e001';
SELECT is(pg_temp.fav('00000000-0000-4000-8000-00000fa7e001'), false, 'the owner clears it');

-- ── Signed-out callers cannot write it (no user, so the owner-only
-- policy matches no rows) ─────────────────────────────────────────────────
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT set_config('request.jwt.claim.sub', '', true);
SET LOCAL ROLE anon;
UPDATE public.collection_items SET is_favorite = true WHERE id = '00000000-0000-4000-8000-00000fa7e001';
RESET ROLE;
SELECT is(pg_temp.fav('00000000-0000-4000-8000-00000fa7e001'), false, 'a signed-out update changes nothing');

SELECT * FROM finish();
ROLLBACK;

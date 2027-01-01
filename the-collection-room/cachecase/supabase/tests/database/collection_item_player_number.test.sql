-- pgTAP test for 20261231120000_add_collection_item_player_number.sql
-- (optional sports-card Player Number).
-- Run against the LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back.

BEGIN;
SELECT plan(13);

CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-00000b7a0001', 'pn-o@example.invalid', '{"username":"pn_test_o"}');
INSERT INTO public.folders (id, user_id, name, is_public, parent_folder_id) VALUES
  ('00000000-0000-4000-8000-00000b7af001', '00000000-0000-4000-8000-00000b7a0001', 'pn folder', true, NULL);
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES
  ('00000000-0000-4000-8000-00000b7ae001', '00000000-0000-4000-8000-00000b7af001', '00000000-0000-4000-8000-00000b7a0001', 'pn card');
INSERT INTO public.collection_items (id, folder_id, user_id, title, item_type) VALUES
  ('00000000-0000-4000-8000-00000b7ae002', '00000000-0000-4000-8000-00000b7af001', '00000000-0000-4000-8000-00000b7a0001', 'pn comic', 'comic_book');

-- ── Shape ───────────────────────────────────────────────────────────────
SELECT has_column('public', 'collection_items', 'player_number', 'player_number column exists');
SELECT col_type_is('public', 'collection_items', 'player_number', 'smallint', 'player_number is a smallint');
SELECT col_is_null('public', 'collection_items', 'player_number', 'player_number is optional');
SELECT col_hasnt_default('public', 'collection_items', 'player_number', 'player_number has no default');
SELECT is((SELECT player_number FROM public.collection_items WHERE id = '00000000-0000-4000-8000-00000b7ae001'), NULL::smallint,
  'a new item without a number reads NULL');

-- ── The owner sets, changes and clears it through ordinary RLS ──────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-00000b7a0001');

UPDATE public.collection_items SET player_number = 0 WHERE id = '00000000-0000-4000-8000-00000b7ae001';
SELECT is((SELECT player_number FROM public.collection_items WHERE id = '00000000-0000-4000-8000-00000b7ae001'), 0::smallint,
  '0 is stored as a real number, not empty');
UPDATE public.collection_items SET player_number = 99 WHERE id = '00000000-0000-4000-8000-00000b7ae001';
SELECT is((SELECT player_number FROM public.collection_items WHERE id = '00000000-0000-4000-8000-00000b7ae001'), 99::smallint,
  '99 is allowed');
UPDATE public.collection_items SET player_number = NULL WHERE id = '00000000-0000-4000-8000-00000b7ae001';
SELECT is((SELECT player_number FROM public.collection_items WHERE id = '00000000-0000-4000-8000-00000b7ae001'), NULL::smallint,
  'a number can be cleared');

-- A new sports card can be created with a number (the Add Item insert).
INSERT INTO public.collection_items (id, folder_id, user_id, title, player, player_number) VALUES
  ('00000000-0000-4000-8000-00000b7ae003', '00000000-0000-4000-8000-00000b7af001', '00000000-0000-4000-8000-00000b7a0001',
   'pn new card', 'pn player', 23);
SELECT is((SELECT player_number FROM public.collection_items WHERE id = '00000000-0000-4000-8000-00000b7ae003'), 23::smallint,
  'a new sports card is created with its number');

-- ── Invalid values are rejected ─────────────────────────────────────────
SELECT throws_ok($$ UPDATE public.collection_items SET player_number = 100 WHERE id = '00000000-0000-4000-8000-00000b7ae001' $$,
  '23514', NULL, '100 is rejected');
SELECT throws_ok($$ UPDATE public.collection_items SET player_number = -1 WHERE id = '00000000-0000-4000-8000-00000b7ae001' $$,
  '23514', NULL, 'negative numbers are rejected');
SELECT throws_ok($$ UPDATE public.collection_items SET player_number = 23 WHERE id = '00000000-0000-4000-8000-00000b7ae002' $$,
  '23514', NULL, 'only sports cards can have a player number');
SELECT is((SELECT player_number FROM public.collection_items WHERE id = '00000000-0000-4000-8000-00000b7ae001'), NULL::smallint,
  'a rejected write leaves the stored value unchanged');

SELECT * FROM finish();
ROLLBACK;

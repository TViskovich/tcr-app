-- pgTAP test for 20261228120000_add_collection_item_memberships.sql
-- (multiple collections per item).
-- Run against the LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back.

BEGIN;
SELECT plan(115);

CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;
CREATE FUNCTION pg_temp.logout() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
END;
$$;

-- Named fixture ids. Folder ids sort FA < FB < FC (the re-home tie-break).
CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid NOT NULL);
INSERT INTO ids VALUES
  ('O',  '00000000-0000-4000-8000-0000c1a00001'), ('V',  '00000000-0000-4000-8000-0000c1a00002'),
  ('X',  '00000000-0000-4000-8000-0000c1a00003'), ('K',  '00000000-0000-4000-8000-0000c1a00004'),
  ('FA', '00000000-0000-4000-8000-0000c1af0001'), ('FB', '00000000-0000-4000-8000-0000c1af0002'),
  ('FC', '00000000-0000-4000-8000-0000c1af0003'), ('FP', '00000000-0000-4000-8000-0000c1af0004'),
  ('FN', '00000000-0000-4000-8000-0000c1af0005'), ('FM', '00000000-0000-4000-8000-0000c1af0006'),
  ('FD', '00000000-0000-4000-8000-0000c1af0007'), ('FE', '00000000-0000-4000-8000-0000c1af0008'),
  ('FX', '00000000-0000-4000-8000-0000c1af0009'),
  ('I1', '00000000-0000-4000-8000-0000c1ae0001'), ('I2', '00000000-0000-4000-8000-0000c1ae0002'),
  ('I3', '00000000-0000-4000-8000-0000c1ae0003'), ('I4', '00000000-0000-4000-8000-0000c1ae0004'),
  ('IT', '00000000-0000-4000-8000-0000c1ae0005'), ('IPH', '00000000-0000-4000-8000-0000c1ae0006'),
  ('IPV', '00000000-0000-4000-8000-0000c1ae0007'), ('IMOD', '00000000-0000-4000-8000-0000c1ae0008'),
  ('IMH', '00000000-0000-4000-8000-0000c1ae0009'), ('SD1', '00000000-0000-4000-8000-0000c1ae000a'),
  ('SD2', '00000000-0000-4000-8000-0000c1ae000b'), ('SE1', '00000000-0000-4000-8000-0000c1ae000c'),
  ('IX', '00000000-0000-4000-8000-0000c1ae000d');
CREATE FUNCTION pg_temp.id(p_k text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM pg_temp.ids WHERE k = p_k $$;
CREATE FUNCTION pg_temp.ids(p_ks text[]) RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT array_agg(i.id ORDER BY t.ord) FROM unnest(p_ks) WITH ORDINALITY AS t(k, ord) JOIN pg_temp.ids i ON i.k = t.k $$;
-- A collection's active items in display order, as the caller can see them.
CREATE FUNCTION pg_temp.ord(p_folder text) RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT COALESCE(array_agg(m.item_id ORDER BY m.sort_order, m.item_id), '{}')
  FROM public.collection_item_memberships m JOIN public.collection_items ci ON ci.id = m.item_id
  WHERE m.folder_id = pg_temp.id(p_folder) AND ci.collection_status = 'active' $$;
-- The collections an item is in (sorted by id), as the caller can see them.
CREATE FUNCTION pg_temp.colls(p_item text) RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT COALESCE(array_agg(m.folder_id ORDER BY m.folder_id), '{}')
  FROM public.collection_item_memberships m WHERE m.item_id = pg_temp.id(p_item) $$;
CREATE FUNCTION pg_temp.pos(p_folder text, p_item text) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT m.sort_order FROM public.collection_item_memberships m
  WHERE m.folder_id = pg_temp.id(p_folder) AND m.item_id = pg_temp.id(p_item) $$;
GRANT SELECT ON pg_temp.ids TO authenticated, anon;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid), pg_temp.logout(), pg_temp.id(text), pg_temp.ids(text[]),
  pg_temp.ord(text), pg_temp.colls(text), pg_temp.pos(text, text) TO authenticated, anon;

-- ── 1. Shape and privileges ─────────────────────────────────────────────
SELECT has_table('public', 'collection_item_memberships', 'membership table exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.collection_item_memberships'::regclass), 'RLS is enabled');
SELECT col_is_pk('public', 'collection_item_memberships', ARRAY['folder_id', 'item_id'], 'one row per (collection, item): duplicates are impossible');
SELECT ok(NOT has_table_privilege('authenticated', 'public.collection_item_memberships', 'INSERT,UPDATE,DELETE,TRUNCATE')
      AND NOT has_table_privilege('anon', 'public.collection_item_memberships', 'INSERT,UPDATE,DELETE,TRUNCATE'),
  'clients cannot write memberships directly');
SELECT ok(has_table_privilege('authenticated', 'public.collection_item_memberships', 'SELECT'), 'clients can read (RLS-filtered)');
SELECT is((SELECT count(*)::int FROM pg_proc WHERE oid IN ('public.add_items_to_collections(uuid[],uuid[])'::regprocedure,
             'public.remove_items_from_collection(uuid,uuid[])'::regprocedure, 'public.move_collection_items(uuid[],uuid,uuid)'::regprocedure,
             'public.reorder_collection_items(uuid,uuid[])'::regprocedure)
             AND prosecdef AND proconfig = ARRAY['search_path=""']), 4,
  'add/remove/move/reorder are SECURITY DEFINER with a pinned search_path');
SELECT ok(has_function_privilege('authenticated', 'public.add_items_to_collections(uuid[],uuid[])', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.remove_items_from_collection(uuid,uuid[])', 'EXECUTE'),
  'signed-in collectors can call add/remove');
SELECT ok(NOT has_function_privilege('anon', 'public.add_items_to_collections(uuid[],uuid[])', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.remove_items_from_collection(uuid,uuid[])', 'EXECUTE'),
  'signed-out callers cannot call add/remove');
SELECT is((SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'private'
             AND p.proname IN ('collection_item_home_membership_insert', 'collection_item_home_membership_move', 'folder_delete_rehome_shared_items')
             AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))), 0,
  'membership trigger functions are not callable by clients');
SELECT is((SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'private'
             AND p.proname IN ('collection_item_home_membership_insert', 'collection_item_home_membership_move', 'folder_delete_rehome_shared_items')
             AND p.prosecdef AND p.proconfig = ARRAY['search_path=""']), 3,
  'membership trigger functions are SECURITY DEFINER with a pinned search_path');

-- ── Fixtures (as the superuser; the insert triggers run as in the app) ───
-- Owner O: FA ─ FN (child), FB, FC, FP (private), FM, FD, FE. Other owner X: FX.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  (pg_temp.id('O'), 'mem-o@example.invalid', '{"username":"mem_test_o"}'),
  (pg_temp.id('V'), 'mem-v@example.invalid', '{"username":"mem_test_v"}'),
  (pg_temp.id('X'), 'mem-x@example.invalid', '{"username":"mem_test_x"}'),
  (pg_temp.id('K'), 'mem-k@example.invalid', '{"username":"mem_test_k"}');
INSERT INTO public.folders (id, user_id, name, is_public, parent_folder_id) VALUES
  (pg_temp.id('FA'), pg_temp.id('O'), 'mem A', true, NULL),
  (pg_temp.id('FB'), pg_temp.id('O'), 'mem B', true, NULL),
  (pg_temp.id('FC'), pg_temp.id('O'), 'mem C', true, NULL),
  (pg_temp.id('FP'), pg_temp.id('O'), 'mem P', false, NULL),
  (pg_temp.id('FM'), pg_temp.id('O'), 'mem M', true, NULL),
  (pg_temp.id('FD'), pg_temp.id('O'), 'mem D', true, NULL),
  (pg_temp.id('FE'), pg_temp.id('O'), 'mem E', true, NULL),
  (pg_temp.id('FX'), pg_temp.id('X'), 'mem X', true, NULL);
INSERT INTO public.folders (id, user_id, name, is_public, parent_folder_id) VALUES
  (pg_temp.id('FN'), pg_temp.id('O'), 'mem A child', true, pg_temp.id('FA'));
-- One row per INSERT so each gets the front-of-collection position in turn.
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('I1'), pg_temp.id('FA'), pg_temp.id('O'), 'zephyr one');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('I2'), pg_temp.id('FA'), pg_temp.id('O'), 'zephyr two');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('I3'), pg_temp.id('FA'), pg_temp.id('O'), 'zephyr three');
INSERT INTO public.collection_items (id, folder_id, user_id, title, collection_status) VALUES (pg_temp.id('IT'), pg_temp.id('FA'), pg_temp.id('O'), 'zephyr gone', 'transferred_out');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('I4'), pg_temp.id('FB'), pg_temp.id('O'), 'zephyr four');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('IPH'), pg_temp.id('FP'), pg_temp.id('O'), 'zephyr private home');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('IPV'), pg_temp.id('FC'), pg_temp.id('O'), 'zephyr private item');
UPDATE public.collection_items SET is_public = false WHERE id = pg_temp.id('IPV');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('IMOD'), pg_temp.id('FC'), pg_temp.id('O'), 'zephyr moderated');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('IMH'), pg_temp.id('FM'), pg_temp.id('O'), 'zephyr moderated home');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('SD1'), pg_temp.id('FD'), pg_temp.id('O'), 'zephyr shared d');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('SD2'), pg_temp.id('FD'), pg_temp.id('O'), 'zephyr only d');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('SE1'), pg_temp.id('FE'), pg_temp.id('O'), 'zephyr only e');
INSERT INTO public.collection_items (id, folder_id, user_id, title) VALUES (pg_temp.id('IX'), pg_temp.id('FX'), pg_temp.id('X'), 'zephyr x');

-- ── 2. Every item has exactly its home membership ───────────────────────
SELECT is((SELECT count(*)::int FROM public.collection_items ci WHERE ci.user_id IN (pg_temp.id('O'), pg_temp.id('X'))
             AND (SELECT count(*) FROM public.collection_item_memberships m WHERE m.item_id = ci.id) <> 1), 0,
  'a new item gets exactly one membership');
SELECT is((SELECT count(*)::int FROM public.collection_items ci
             WHERE NOT EXISTS (SELECT 1 FROM public.collection_item_memberships m
                               WHERE m.item_id = ci.id AND m.folder_id = ci.folder_id AND m.sort_order = ci.sort_order)), 0,
  'every item in the database (existing data included) has its home membership at its saved position');
SELECT is(pg_temp.ord('FA'), pg_temp.ids(ARRAY['I3', 'I2', 'I1']), 'new items still go to the front of their collection');

-- ── 3. add_items_to_collections ─────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.id('O'));
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['I1', 'I2']), pg_temp.ids(ARRAY['FB', 'FC'])), 4,
  'add two items to two collections creates four placements');
SELECT is(pg_temp.colls('I1'), pg_temp.ids(ARRAY['FA', 'FB', 'FC']), 'the item is now in all three collections');
SELECT is((SELECT folder_id FROM public.collection_items WHERE id = pg_temp.id('I1')), pg_temp.id('FA'), 'adding never changes the home');
SELECT is(pg_temp.ord('FB'), pg_temp.ids(ARRAY['I4', 'I1', 'I2']), 'added items are appended in the order given');
SELECT is(pg_temp.ord('FC'), pg_temp.ids(ARRAY['IMOD', 'IPV', 'I1', 'I2']), 'appended in every target collection');
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['I1']), pg_temp.ids(ARRAY['FB'])), 0, 'adding again is a no-op');
SELECT is(pg_temp.ord('FB'), pg_temp.ids(ARRAY['I4', 'I1', 'I2']), '... and leaves the existing position alone');
SELECT throws_ok($$ SELECT public.add_items_to_collections(pg_temp.ids(ARRAY['IX']), pg_temp.ids(ARRAY['FB'])) $$,
  'P0001', 'One or more items are invalid or not yours', 'another collector''s item cannot be added');
SELECT throws_ok($$ SELECT public.add_items_to_collections(pg_temp.ids(ARRAY['I1']), pg_temp.ids(ARRAY['FX'])) $$,
  'P0001', 'One or more collections are invalid or not yours', 'nothing can be added to another collector''s collection');
SELECT throws_ok($$ SELECT public.add_items_to_collections(pg_temp.ids(ARRAY['IT']), pg_temp.ids(ARRAY['FB'])) $$,
  'P0001', 'One or more items are invalid or not yours', 'a transferred-out item cannot be added');
SELECT throws_ok($$ SELECT public.add_items_to_collections('{}'::uuid[], pg_temp.ids(ARRAY['FB'])) $$,
  'P0001', 'No items or collections supplied', 'empty input is refused');
SELECT throws_ok($$ SELECT public.add_items_to_collections(ARRAY[NULL::uuid], pg_temp.ids(ARRAY['FB'])) $$,
  'P0001', 'Items and collections are required', 'null ids are refused');
SELECT is(pg_temp.ord('FB'), pg_temp.ids(ARRAY['I4', 'I1', 'I2']), 'refused calls changed nothing');
SELECT pg_temp.login(pg_temp.id('X'));
SELECT throws_ok($$ SELECT public.add_items_to_collections(pg_temp.ids(ARRAY['I1']), pg_temp.ids(ARRAY['FX'])) $$,
  'P0001', 'One or more items are invalid or not yours', 'X cannot pull O''s item into X''s own collection');
SELECT pg_temp.logout();
SELECT throws_ok($$ SELECT public.add_items_to_collections(pg_temp.ids(ARRAY['I1']), pg_temp.ids(ARRAY['FB'])) $$,
  'P0001', 'Not authenticated', 'signed-out (no user) is refused');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.add_items_to_collections(pg_temp.ids(ARRAY['I1']), pg_temp.ids(ARRAY['FB'])) $$,
  '42501', NULL, 'anon cannot execute it at all');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.id('O'));

-- ── 4. Counts and nested totals ─────────────────────────────────────────
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['I2']), pg_temp.ids(ARRAY['FN'])), 1, 'I2 also goes into A''s child collection');
SELECT results_eq($$ SELECT total_items, child_collections FROM public.folder_tally(pg_temp.id('FA')) $$,
  $$ VALUES (3::bigint, 1::bigint) $$, 'nested total counts an item in parent and child once; transferred-out excluded');
SELECT results_eq($$ SELECT total_items, child_collections FROM public.folder_tally(pg_temp.id('FB')) $$,
  $$ VALUES (3::bigint, 0::bigint) $$, 'linked items count in the collection they were added to');
SELECT is(cardinality(pg_temp.ord('FC')), 4, 'collection item count includes linked items');
SELECT is((SELECT count(*)::int FROM public.collection_items WHERE user_id = pg_temp.id('O') AND collection_status = 'active'), 11,
  'the owner still has the same number of distinct items (no duplicates)');

-- ── 5. Independent ordering and reorder compatibility ───────────────────
SELECT lives_ok($$ SELECT public.reorder_collection_items(pg_temp.id('FB'), pg_temp.ids(ARRAY['I2', 'I1', 'I4'])) $$, 'reorder B (full list)');
SELECT is(pg_temp.ord('FB'), pg_temp.ids(ARRAY['I2', 'I1', 'I4']), 'B has the new order');
SELECT is(pg_temp.ord('FA'), pg_temp.ids(ARRAY['I3', 'I2', 'I1']), 'A is unaffected by reordering B');
SELECT lives_ok($$ SELECT public.reorder_collection_items(pg_temp.id('FA'), pg_temp.ids(ARRAY['I1', 'I2', 'I3'])) $$, 'reorder A (full list)');
SELECT ok(pg_temp.ord('FA') = pg_temp.ids(ARRAY['I1', 'I2', 'I3']) AND pg_temp.ord('FB') = pg_temp.ids(ARRAY['I2', 'I1', 'I4']),
  'the same items hold different positions in A and B');
SELECT is((SELECT array_agg(sort_order ORDER BY title) FROM public.collection_items WHERE id = ANY (pg_temp.ids(ARRAY['I1', 'I2', 'I3']))),
  ARRAY[0, 2, 1], 'home positions are mirrored to collection_items.sort_order (zephyr one/three/two)');
SELECT is((SELECT sort_order FROM public.collection_items WHERE id = pg_temp.id('I4')), 2, 'B''s home item mirrors its B position');
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['I4']), pg_temp.ids(ARRAY['FA'])), 1, 'link I4 into A');
-- An older build lists only A's home items (I1, I2, I3) and sends exactly those.
SELECT lives_ok($$ SELECT public.reorder_collection_items(pg_temp.id('FA'), pg_temp.ids(ARRAY['I3', 'I2', 'I1'])) $$,
  'older-build reorder (home items only) is accepted');
SELECT is(pg_temp.ord('FA'), pg_temp.ids(ARRAY['I3', 'I2', 'I1', 'I4']), '... rearranging the home items among their own slots, the linked item keeps its place');
SELECT is((SELECT array_agg(sort_order ORDER BY title) FROM public.collection_items WHERE id = ANY (pg_temp.ids(ARRAY['I1', 'I2', 'I3']))),
  ARRAY[2, 0, 1], '... and mirrored for older builds');
SELECT throws_ok($$ SELECT public.reorder_collection_items(pg_temp.id('FA'), pg_temp.ids(ARRAY['I1', 'I2'])) $$,
  'P0001', 'Item list does not match the folder''s current items', 'a partial list is refused');
SELECT throws_ok($$ SELECT public.reorder_collection_items(pg_temp.id('FA'), pg_temp.ids(ARRAY['I1', 'I2', 'I3', 'IX'])) $$,
  'P0001', 'One or more items are invalid, not yours, or not in this folder', 'a foreign item is refused');
SELECT throws_ok($$ SELECT public.reorder_collection_items(pg_temp.id('FA'), pg_temp.ids(ARRAY['I1', 'I1', 'I2', 'I3'])) $$,
  'P0001', 'Duplicate item ids are not allowed', 'duplicates are refused');
SELECT is(pg_temp.ord('FA'), pg_temp.ids(ARRAY['I3', 'I2', 'I1', 'I4']), 'refused reorders changed nothing');
SELECT pg_temp.login(pg_temp.id('X'));
SELECT throws_ok($$ SELECT public.reorder_collection_items(pg_temp.id('FA'), pg_temp.ids(ARRAY['I3', 'I2', 'I1', 'I4'])) $$,
  'P0001', 'Folder not found or not owned by caller', 'another collector cannot reorder it');
SELECT pg_temp.login(pg_temp.id('O'));

-- ── 6. remove_items_from_collection ─────────────────────────────────────
-- Now: I1 = A(home), B, C · I2 = A(home), B, C, N · I3 = A · I4 = B(home), A
SELECT is(public.remove_items_from_collection(pg_temp.id('FC'), pg_temp.ids(ARRAY['I2'])), 1, 'remove a linked placement');
SELECT is(pg_temp.colls('I2'), pg_temp.ids(ARRAY['FA', 'FB', 'FN']), 'the item stays in its other collections');
SELECT is(public.remove_items_from_collection(pg_temp.id('FA'), pg_temp.ids(ARRAY['I1'])), 1, 'remove an item from its home');
SELECT ok((SELECT folder_id FROM public.collection_items WHERE id = pg_temp.id('I1')) = pg_temp.id('FB')
      AND pg_temp.colls('I1') = pg_temp.ids(ARRAY['FB', 'FC']),
  '... its home moves to the collection it joined first (tie broken by id)');
SELECT is((SELECT sort_order FROM public.collection_items WHERE id = pg_temp.id('I1')), pg_temp.pos('FB', 'I1'),
  '... keeping its position there, mirrored');
SELECT is((SELECT title FROM public.collection_items WHERE id = pg_temp.id('I1')), 'zephyr one', 'the item itself is untouched');
SELECT throws_ok($$ SELECT public.remove_items_from_collection(pg_temp.id('FA'), pg_temp.ids(ARRAY['I3'])) $$,
  'P0001', 'last_collection', 'an item''s last collection cannot be removed');
SELECT throws_ok($$ SELECT public.remove_items_from_collection(pg_temp.id('FA'), pg_temp.ids(ARRAY['I2', 'I3'])) $$,
  'P0001', 'last_collection', 'a batch containing a last membership is refused');
SELECT ok(pg_temp.id('FA') = ANY (pg_temp.colls('I2')), '... as a whole (nothing was removed)');
SELECT throws_ok($$ SELECT public.remove_items_from_collection(pg_temp.id('FC'), pg_temp.ids(ARRAY['I3'])) $$,
  'P0001', 'One or more items are invalid, not yours, or not in this folder', 'an item not in the collection is refused');
SELECT pg_temp.login(pg_temp.id('X'));
SELECT throws_ok($$ SELECT public.remove_items_from_collection(pg_temp.id('FA'), pg_temp.ids(ARRAY['I2'])) $$,
  'P0001', 'Folder not found or not owned by caller', 'another collector cannot remove anything');
SELECT pg_temp.login(pg_temp.id('O'));

-- ── 7. move_collection_items ────────────────────────────────────────────
-- Now: I1 = B(home), C · I2 = A(home), B, N · I3 = A · I4 = B(home), A
SELECT is(public.move_collection_items(pg_temp.ids(ARRAY['I2']), pg_temp.id('FB'), pg_temp.id('FC')), 1, 'move a linked placement B → C');
SELECT ok(pg_temp.colls('I2') = pg_temp.ids(ARRAY['FA', 'FC', 'FN'])
      AND (SELECT folder_id FROM public.collection_items WHERE id = pg_temp.id('I2')) = pg_temp.id('FA'),
  '... it leaves B, joins C, and keeps its home and other collections');
SELECT is(public.move_collection_items(pg_temp.ids(ARRAY['I3']), pg_temp.id('FA'), pg_temp.id('FC')), 1, 'move an item out of its home A → C');
SELECT ok(pg_temp.colls('I3') = pg_temp.ids(ARRAY['FC'])
      AND (SELECT folder_id FROM public.collection_items WHERE id = pg_temp.id('I3')) = pg_temp.id('FC'),
  '... the destination becomes its home');
SELECT is(pg_temp.ord('FC'), pg_temp.ids(ARRAY['IMOD', 'IPV', 'I1', 'I2', 'I3']), 'moved items are appended to the destination');
SELECT is((SELECT sort_order FROM public.collection_items WHERE id = pg_temp.id('I3')), pg_temp.pos('FC', 'I3'), 'home position mirrored after a move');
SELECT is(public.move_collection_items(pg_temp.ids(ARRAY['I4']), pg_temp.id('FA'), pg_temp.id('FB')), 1, 'move into a collection that already has the item');
SELECT ok(pg_temp.colls('I4') = pg_temp.ids(ARRAY['FB']) AND pg_temp.ord('FB') = pg_temp.ids(ARRAY['I1', 'I4']),
  '... it just leaves the source and keeps its place in the destination');
SELECT is(public.move_collection_items(pg_temp.ids(ARRAY['I2', 'I1']), pg_temp.id('FC'), pg_temp.id('FE')), 2, 'bulk move C → E');
SELECT is(pg_temp.ord('FE'), pg_temp.ids(ARRAY['SE1', 'I2', 'I1']), '... appended in the caller''s order');
SELECT throws_ok($$ SELECT public.move_collection_items(pg_temp.ids(ARRAY['I3']), pg_temp.id('FA'), pg_temp.id('FB')) $$,
  'P0001', 'One or more selected items are invalid, not yours, or no longer in the expected folder', 'moving from a collection the item is not in is refused');
SELECT throws_ok($$ SELECT public.move_collection_items(pg_temp.ids(ARRAY['I3']), pg_temp.id('FC'), pg_temp.id('FC')) $$,
  'P0001', 'Destination folder must be different from the source folder', 'same source and destination is refused');
-- An older build moving by updating folder_id directly.
UPDATE public.collection_items SET folder_id = pg_temp.id('FC') WHERE id = pg_temp.id('I4');
SELECT ok(pg_temp.colls('I4') = pg_temp.ids(ARRAY['FC']) AND pg_temp.pos('FC', 'I4') = 3
      AND (SELECT sort_order FROM public.collection_items WHERE id = pg_temp.id('I4')) = 3,
  'a direct folder_id change (older builds) moves the home membership too, appended and mirrored');
SELECT throws_ok($$ UPDATE public.collection_items SET folder_id = pg_temp.id('FX') WHERE id = pg_temp.id('I4') $$,
  'P0001', 'Cannot move item into a folder you do not own', 'a direct move into another collector''s collection is still refused');

-- ── 8. Privacy stays anchored to the home collection ────────────────────
-- Now: FB = I1(home), FE = SE1, I2, I1 · IPH home is private FP · IPV is a private item
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['IPH', 'IPV']), pg_temp.ids(ARRAY['FB'])), 2, 'add a private-home item and a private item to public B');
SELECT is(cardinality(pg_temp.ord('FB')), 3, 'the owner sees all three in B');
SELECT pg_temp.login(pg_temp.id('V'));
SELECT is(pg_temp.ord('FB'), pg_temp.ids(ARRAY['I1']), 'another collector sees only the public item in B');
SELECT is((SELECT count(*)::int FROM public.collection_items WHERE id IN (pg_temp.id('IPH'), pg_temp.id('IPV'))), 0,
  '... and still cannot read either private item');
SELECT is((SELECT count(*)::int FROM public.collection_item_memberships WHERE folder_id = pg_temp.id('FP')), 0, 'nothing in a private collection is visible');
SELECT results_eq($$ SELECT total_items FROM public.folder_tally(pg_temp.id('FB')) $$, $$ VALUES (1::bigint) $$, 'their count of B is 1');
SELECT pg_temp.login(pg_temp.id('O'));
SELECT results_eq($$ SELECT total_items FROM public.folder_tally(pg_temp.id('FB')) $$, $$ VALUES (3::bigint) $$, 'the owner''s count of B is 3');
SELECT set_eq($$ SELECT item_id FROM public.search_collection_items(pg_temp.id('FE'), 'zephyr') $$,
  $$ SELECT unnest(pg_temp.ids(ARRAY['SE1', 'I2', 'I1'])) $$, 'search within a collection finds its linked items');
SELECT pg_temp.logout();
RESET ROLE;
SET LOCAL ROLE anon;
SELECT is(pg_temp.ord('FB'), pg_temp.ids(ARRAY['I1']), 'signed out: only the public item in B');
RESET ROLE;
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.id('O'), pg_temp.id('K'));
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.id('K'));
SELECT is((SELECT count(*)::int FROM public.collection_item_memberships WHERE user_id = pg_temp.id('O')), 0,
  'a blocked collector sees none of the owner''s placements');
SELECT pg_temp.login(pg_temp.id('O'));

-- ── 9. Moderation ────────────────────────────────────────────────────────
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['IMH']), pg_temp.ids(ARRAY['FC'])), 1, 'link IMH (home M) into C');
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['IMOD']), pg_temp.ids(ARRAY['FB'])), 1, 'link IMOD (home C) into B');
RESET ROLE;
SELECT pg_temp.logout();
INSERT INTO public.content_reports (id, reporter_id, target_type, target_id, target_owner_id, reason, evidence) VALUES
  ('00000000-0000-4000-8000-0000c1a10001', pg_temp.id('V'), 'folder', pg_temp.id('FM'), pg_temp.id('O'), 'spam', '{"v":1}'),
  ('00000000-0000-4000-8000-0000c1a10002', pg_temp.id('V'), 'collection_item', pg_temp.id('IMOD'), pg_temp.id('O'), 'spam', '{"v":1}');
INSERT INTO public.moderated_content (target_type, target_id, owner_id, state, reason_code, report_id) VALUES
  ('folder', pg_temp.id('FM'), pg_temp.id('O'), 'hidden', 'spam', '00000000-0000-4000-8000-0000c1a10001'),
  ('collection_item', pg_temp.id('IMOD'), pg_temp.id('O'), 'hidden', 'spam', '00000000-0000-4000-8000-0000c1a10002');
SELECT ok(pg_temp.id('IMOD') = ANY ((SELECT restricted_item_ids FROM public.folder_cover_eligibility(ARRAY[pg_temp.id('FB')], pg_temp.id('V')))::uuid[]),
  'a moderated item LINKED into a collection is in that collection''s restricted cover list');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.id('O'));
SELECT throws_ok($$ SELECT public.add_items_to_collections(pg_temp.ids(ARRAY['I3']), pg_temp.ids(ARRAY['FM'])) $$,
  '42501', 'content_unavailable', 'nothing can be added into a moderated collection');
SELECT throws_ok($$ SELECT public.add_items_to_collections(pg_temp.ids(ARRAY['IMOD']), pg_temp.ids(ARRAY['FA'])) $$,
  '42501', 'content_unavailable', 'a moderated item cannot be spread to more collections');
SELECT throws_ok($$ SELECT public.add_items_to_collections(pg_temp.ids(ARRAY['IMH']), pg_temp.ids(ARRAY['FA'])) $$,
  '42501', 'content_unavailable', 'an item hidden by its moderated home cannot be spread either');
SELECT throws_ok($$ SELECT public.remove_items_from_collection(pg_temp.id('FM'), pg_temp.ids(ARRAY['IMH'])) $$,
  '42501', 'content_unavailable', 'an item cannot leave its moderated home by removal');
SELECT throws_ok($$ SELECT public.move_collection_items(pg_temp.ids(ARRAY['IMH']), pg_temp.id('FM'), pg_temp.id('FA')) $$,
  '42501', 'content_unavailable', '... nor by a move');
SELECT pg_temp.login(pg_temp.id('V'));
SELECT is((SELECT count(*)::int FROM public.collection_item_memberships WHERE item_id = pg_temp.id('IMOD')), 0,
  'others cannot see any placement of a moderated item');
SELECT is((SELECT count(*)::int FROM public.collection_item_memberships WHERE folder_id = pg_temp.id('FM')), 0,
  'others cannot see placements in a moderated collection');
SELECT ok(pg_temp.id('I1') = ANY (pg_temp.ord('FB')), '... while unmoderated items in B stay visible');
SELECT pg_temp.login(pg_temp.id('O'));

-- ── 10. Deleting items and collections ───────────────────────────────────
DELETE FROM public.collection_items WHERE id = pg_temp.id('I4');
SELECT is((SELECT count(*)::int FROM public.collection_item_memberships WHERE item_id = pg_temp.id('I4')), 0,
  'deleting an item removes all its memberships');
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['SD1']), pg_temp.ids(ARRAY['FA'])), 1, 'SD1 (home D) also goes into A');
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['I3']), pg_temp.ids(ARRAY['FD'])), 1, 'I3 (home C) also goes into D');
SELECT lives_ok($$ DELETE FROM public.folders WHERE id = pg_temp.id('FD') $$, 'the owner deletes collection D');
SELECT ok((SELECT folder_id FROM public.collection_items WHERE id = pg_temp.id('SD1')) = pg_temp.id('FA')
      AND pg_temp.colls('SD1') = pg_temp.ids(ARRAY['FA']),
  'an item also in another collection survives, re-homed there');
SELECT is((SELECT count(*)::int FROM public.collection_items WHERE id = pg_temp.id('SD2')), 0, 'an item only in D is deleted with it, as before');
SELECT is(pg_temp.colls('I3'), pg_temp.ids(ARRAY['FC']), 'a linked item loses only its D placement');
SELECT lives_ok($$ DELETE FROM public.folders WHERE id = pg_temp.id('FM') $$, 'the owner deletes moderated collection M');
SELECT is((SELECT count(*)::int FROM public.collection_items WHERE id = pg_temp.id('IMH')), 0,
  'an item homed in a moderated collection is not rescued by re-homing (deleted with it, as before)');
SELECT is(public.add_items_to_collections(pg_temp.ids(ARRAY['SE1']), pg_temp.ids(ARRAY['FA'])), 1, 'SE1 (home E) also goes into A');
RESET ROLE;
SELECT pg_temp.logout();
-- A non-owner delete (as in account deletion) never re-homes.
SELECT lives_ok($$ DELETE FROM public.folders WHERE id = pg_temp.id('FE') $$, 'a system (non-owner) delete of E succeeds');
SELECT is((SELECT count(*)::int FROM public.collection_items WHERE id = pg_temp.id('SE1')), 0, '... and deletes E''s home items without re-homing');
SELECT is((SELECT count(*)::int FROM public.collection_items WHERE id IN (pg_temp.id('I1'), pg_temp.id('I2'))), 2,
  'items only linked into E survive');

-- ── 11. Global invariants after all of the above ─────────────────────────
SELECT is((SELECT count(*)::int FROM public.collection_items ci
             WHERE NOT EXISTS (SELECT 1 FROM public.collection_item_memberships m WHERE m.item_id = ci.id AND m.folder_id = ci.folder_id)), 0,
  'every item still has its home membership');
SELECT is((SELECT count(*)::int FROM public.collection_item_memberships m
             JOIN public.collection_items ci ON ci.id = m.item_id JOIN public.folders f ON f.id = m.folder_id
             WHERE m.user_id <> ci.user_id OR m.user_id <> f.user_id), 0,
  'every membership joins an item and a collection of the same owner');
SELECT is((SELECT count(*)::int FROM public.collection_items ci
             WHERE ci.sort_order IS DISTINCT FROM (SELECT m.sort_order FROM public.collection_item_memberships m
                                                    WHERE m.item_id = ci.id AND m.folder_id = ci.folder_id)), 0,
  'every item''s sort_order equals its home position (older builds see the same order)');

-- ── 12. Account deletion (auth.admin.deleteUser: no user session) ───────
-- O still has linked items across several collections at this point.
SELECT ok((SELECT count(*) FROM public.collection_item_memberships m JOIN public.collection_items ci ON ci.id = m.item_id
           WHERE m.user_id = pg_temp.id('O') AND m.folder_id <> ci.folder_id) > 0, 'the owner has linked placements before deletion');
SELECT lives_ok($$ DELETE FROM auth.users WHERE id = pg_temp.id('O') $$, 'deleting the account cascades without error');
SELECT ok((SELECT count(*) FROM public.collection_items WHERE user_id = pg_temp.id('O')) = 0
      AND (SELECT count(*) FROM public.folders WHERE user_id = pg_temp.id('O')) = 0
      AND (SELECT count(*) FROM public.collection_item_memberships WHERE user_id = pg_temp.id('O')) = 0,
  '... and removes every item, collection and placement of that account');

SELECT * FROM finish();
ROLLBACK;

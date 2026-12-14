-- pgTAP test for 20261214120000_chat_room_message_privacy.sql (CR3.1: the
-- caller-only nonce and moderation columns of list_chat_room_messages,
-- find_my_chat_room_message, and the withdrawn client_nonce column).
-- Run against the LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back.
--
-- Cast: A author · B another member (reporter) · C bystander · M admin.

BEGIN;
SELECT plan(46);

CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;
CREATE FUNCTION pg_temp.u(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c5a000' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.m(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c5a200' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.n(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c5a300' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.room() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '00000000-0000-4000-8000-0000c5a10001'::uuid $$;
CREATE FUNCTION pg_temp.room2() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '00000000-0000-4000-8000-0000c5a10002'::uuid $$;
CREATE FUNCTION pg_temp.try_as(p_user uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF p_user IS NULL THEN
    PERFORM set_config('request.jwt.claims', '', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);
  ELSE
    PERFORM pg_temp.login(p_user);
  END IF;
  EXECUTE p_sql;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ' ' || SQLERRM;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid), pg_temp.u(int), pg_temp.m(int), pg_temp.n(int), pg_temp.room(), pg_temp.room2(),
  pg_temp.try_as(uuid, text) TO authenticated, anon;

-- ── 1. Shape and privileges ─────────────────────────────────────────────
SELECT ok(NOT has_column_privilege('authenticated', 'public.chat_room_messages', 'client_nonce', 'SELECT'),
  'signed-in callers cannot read client_nonce');
SELECT ok(NOT has_column_privilege('authenticated', 'public.chat_room_messages', 'deleted_by', 'SELECT'),
  '…nor deleted_by');
SELECT is((SELECT count(*)::int FROM unnest(ARRAY['id', 'room_id', 'sender_id', 'body', 'created_at', 'deleted_at']) c
           WHERE has_column_privilege('authenticated', 'public.chat_room_messages', c, 'SELECT')), 6,
  'every other column stays readable (subject to RLS)');
SELECT ok(NOT has_table_privilege('authenticated', 'public.chat_room_messages', 'SELECT'),
  'there is no table-wide SELECT left to bypass the column grant');
SELECT is((SELECT count(*)::int FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
           WHERE has_table_privilege('anon', 'public.chat_room_messages', p)
              OR has_column_privilege('anon', 'public.chat_room_messages', 'client_nonce', 'SELECT')), 0,
  'signed-out callers still have nothing');
SELECT ok(has_table_privilege('service_role', 'public.chat_room_messages', 'SELECT'),
  'the service role (account export) is unchanged');
SELECT ok((SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.list_chat_room_messages(uuid,timestamptz,uuid,integer)'::regprocedure),
  'the list still runs as the caller (every RLS policy applies)');
SELECT ok((SELECT prosecdef AND proconfig = ARRAY['search_path=""'] AND pg_get_userbyid(proowner) = 'postgres'
           FROM pg_proc WHERE oid = 'public.find_my_chat_room_message(uuid,uuid)'::regprocedure),
  'the lookup is SECURITY DEFINER, owned by postgres, with a pinned search_path');
SELECT ok(NOT has_function_privilege('anon', 'public.find_my_chat_room_message(uuid,uuid)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.find_my_chat_room_message(uuid,uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.list_chat_room_messages(uuid,timestamptz,uuid,integer)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.list_chat_room_messages(uuid,timestamptz,uuid,integer)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'private.chat_own_message_meta(uuid[])', 'EXECUTE'),
  'signed-in only');
SELECT ok(pg_get_function_result('public.list_chat_room_messages(uuid,timestamptz,uuid,integer)'::regprocedure) !~ 'reason|report|admin_id|created_by|note'
      AND pg_get_function_result('public.find_my_chat_room_message(uuid,uuid)'::regprocedure) !~ 'reason|report|admin_id|created_by|note',
  'no moderation reason, report, reporter or administrator in either result');

-- ── 2. Fixtures ─────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT pg_temp.u(n), 'cr31-' || n || '@example.invalid', json_build_object('username', 'cr31_user_' || n)::jsonb
  FROM generate_series(1, 8) n;
-- 1 A · 2 B · 3 C · 8 M (admin)
INSERT INTO public.admin_users (user_id) VALUES (pg_temp.u(8));
INSERT INTO public.chat_rooms (id, slug, name, access, status, is_listed) VALUES
  (pg_temp.room(), 'cr31-main', 'Main', 'open', 'active', true),
  (pg_temp.room2(), 'cr31-other', 'Other', 'open', 'active', true);
INSERT INTO public.chat_room_messages (id, room_id, sender_id, body, client_nonce) VALUES
  (pg_temp.m(1), pg_temp.room(), pg_temp.u(1), 'A one', pg_temp.n(1)),
  (pg_temp.m(2), pg_temp.room(), pg_temp.u(1), 'A two', pg_temp.n(2)),
  (pg_temp.m(3), pg_temp.room(), pg_temp.u(2), 'B one', pg_temp.n(3)),
  (pg_temp.m(4), pg_temp.room2(), pg_temp.u(1), 'A elsewhere', pg_temp.n(4));
UPDATE private.chat_rooms_config SET enabled = true;
SET LOCAL ROLE authenticated;

-- ── 3. Direct reads cannot reach client_nonce ───────────────────────────
SELECT is(pg_temp.try_as(pg_temp.u(2), 'SELECT client_nonce FROM public.chat_room_messages'), '42501 permission denied for table chat_room_messages',
  'reading client_nonce directly is refused');
SELECT is(pg_temp.try_as(pg_temp.u(2), 'SELECT * FROM public.chat_room_messages'), '42501 permission denied for table chat_room_messages',
  '…so is SELECT *');
SELECT is(pg_temp.try_as(pg_temp.u(2), format('SELECT 1 FROM public.chat_room_messages WHERE client_nonce = %L', pg_temp.n(1))),
  '42501 permission denied for table chat_room_messages', '…and filtering on it (no probing other collectors'' nonces)');
SELECT is(pg_temp.try_as(pg_temp.u(1), format('SELECT 1 FROM public.chat_room_messages WHERE client_nonce = %L', pg_temp.n(1))),
  '42501 permission denied for table chat_room_messages', '…even for one''s own messages (the RPCs are the way)');
SELECT pg_temp.login(pg_temp.u(2));
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE room_id = pg_temp.room()), 3,
  'ordinary column reads still work, with RLS deciding the rows');

-- ── 4. The list's caller-only columns ───────────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
SELECT is((SELECT my_client_nonce FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(1)), pg_temp.n(1),
  'the author gets the nonce of their own message');
SELECT ok((SELECT my_client_nonce IS NULL AND my_moderation_state IS NULL FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(3)),
  '…but nothing on someone else''s');
SELECT pg_temp.login(pg_temp.u(2));
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.room()) WHERE sender_id = pg_temp.u(1) AND my_client_nonce IS NOT NULL), 0,
  'another member never sees A''s nonces');
SELECT is((SELECT my_client_nonce FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(3)), pg_temp.n(3),
  '…and gets only their own');
SELECT is((SELECT count(*)::int FROM private.chat_own_message_meta(ARRAY[pg_temp.m(1), pg_temp.m(2), pg_temp.m(3)])), 1,
  'the helper answers only for the caller''s own messages');
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.room())), 3, 'the page itself is unchanged');
SELECT is((SELECT array_agg(id ORDER BY created_at DESC, id DESC) FROM public.list_chat_room_messages(pg_temp.room(), NULL, NULL, 2)),
          (SELECT array_agg(id) FROM public.list_chat_room_messages(pg_temp.room(), NULL, NULL, 2)),
  'rows still come newest first');

-- ── 5. Author moderation status ─────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(2));
SELECT is(public.submit_report('room_message', pg_temp.m(1), 'spam', NULL) ->> 'status', 'received', 'B reports A''s message');
RESET ROLE;
CREATE TEMP TABLE rep ON COMMIT DROP AS SELECT id FROM public.content_reports WHERE target_id = pg_temp.m(1);
GRANT SELECT ON rep TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(8));
SELECT is(public.admin_hide_content((SELECT id FROM rep), 'pending_review') ->> 'state', 'hidden', 'an admin hides it');

SELECT pg_temp.login(pg_temp.u(1));
SELECT is((SELECT my_moderation_state FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(1)), 'hidden',
  'the author sees their message marked hidden');
SELECT ok((SELECT my_moderation_state IS NULL FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(2)),
  '…and their other messages unmarked');
SELECT is(public.my_moderation_status('room_message', ARRAY[pg_temp.m(1)]) -> 0 ->> 'state', 'hidden',
  'the existing status RPC agrees');
SELECT pg_temp.login(pg_temp.u(2));
SELECT ok(NOT EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(1)),
  'the reporter no longer sees it');
SELECT pg_temp.login(pg_temp.u(3));
SELECT ok(NOT EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(1)),
  '…nor does anyone else');

SELECT pg_temp.login(pg_temp.u(8));
SELECT is(public.admin_remove_content((SELECT id FROM rep), 'spam') ->> 'state', 'removed', 'the admin removes it');
SELECT pg_temp.login(pg_temp.u(1));
SELECT is((SELECT my_moderation_state FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(1)), 'removed',
  'the author sees it marked removed');
RESET ROLE;
SELECT ok((SELECT evidence ->> 'body' = 'A one' FROM public.content_reports WHERE id = (SELECT id FROM rep)),
  'the report keeps its evidence');
CREATE TEMP TABLE modid ON COMMIT DROP AS SELECT moderation_id AS id FROM public.content_reports WHERE id = (SELECT id FROM rep);
GRANT SELECT ON modid TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(8));
SELECT is(public.admin_restore_content((SELECT id FROM modid), 'resolved_in_error', NULL, 'overturn') ->> 'changed', 'true',
  'the admin restores it');
SELECT pg_temp.login(pg_temp.u(1));
SELECT ok((SELECT my_moderation_state IS NULL FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(1)),
  'once restored, the mark is gone');
SELECT pg_temp.login(pg_temp.u(2));
SELECT ok(EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.room()) WHERE id = pg_temp.m(1)),
  '…and everyone sees it again');

-- ── 6. find_my_chat_room_message ─────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
SELECT ok((SELECT id = pg_temp.m(2) AND body = 'A two' AND my_client_nonce = pg_temp.n(2) AND NOT is_deleted AND my_moderation_state IS NULL
           FROM public.find_my_chat_room_message(pg_temp.room(), pg_temp.n(2))),
  'the author finds their own message by nonce');
SELECT is((SELECT count(*)::int FROM public.find_my_chat_room_message(pg_temp.room(), gen_random_uuid())), 0,
  'an unknown nonce finds nothing (the send never arrived)');
SELECT is((SELECT count(*)::int FROM public.find_my_chat_room_message(pg_temp.room2(), pg_temp.n(2))), 0,
  'the lookup is scoped to the room');
SELECT pg_temp.login(pg_temp.u(2));
SELECT is((SELECT count(*)::int FROM public.find_my_chat_room_message(pg_temp.room(), pg_temp.n(1))), 0,
  'another member cannot look up someone else''s nonce');
SELECT pg_temp.login(pg_temp.u(1));
SELECT lives_ok(format('SELECT * FROM public.delete_my_chat_room_message(%L)', pg_temp.m(2)), 'A deletes a message');
SELECT ok((SELECT is_deleted AND body IS NULL FROM public.find_my_chat_room_message(pg_temp.room(), pg_temp.n(2))),
  'the lookup reports it deleted, without a body');
SELECT is(pg_temp.try_as(NULL, format('SELECT * FROM public.find_my_chat_room_message(%L, %L)', pg_temp.room(), pg_temp.n(1))),
  '42501 not_authenticated', 'a caller without a session is refused (anon has no EXECUTE at all, see section 1)');
SELECT is(pg_temp.try_as(pg_temp.u(1), format('SELECT * FROM public.find_my_chat_room_message(%L, NULL)', pg_temp.room())),
  '22023 invalid_argument', 'a nonce is required');
RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = false;
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_as(pg_temp.u(1), format('SELECT * FROM public.find_my_chat_room_message(%L, %L)', pg_temp.room(), pg_temp.n(1))),
  '42501 chat_room_unavailable', 'the launch gate applies to the lookup too');
RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = true;
SET LOCAL ROLE authenticated;

-- ── 7. Retry guarantee unchanged ────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(3));
SELECT is((SELECT id FROM public.send_chat_room_message(pg_temp.room(), 'C says hi', pg_temp.n(9))),
          (SELECT id FROM public.send_chat_room_message(pg_temp.room(), 'C says hi', pg_temp.n(9))),
  'an identical retry returns the same stored message');
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.room()) WHERE my_client_nonce = pg_temp.n(9)), 1,
  '…stored once, and the list ties it to the nonce');

SELECT * FROM finish();
ROLLBACK;

-- pgTAP security test for 20261205120000_group_conversations.sql
-- (Group Messaging M2.1). Run against the LOCAL database only.
-- Everything happens inside one transaction that is rolled back (the server
-- switch is turned on only inside it).
--
-- Cast: A creates a group with B and C (A admin). D and E are added later.
-- N is never a member. X has blocked B. P has a DM with A. F gets suspended,
-- Q goes pending deletion. H blocks / is blocked within the group later.

BEGIN;
SELECT plan(196);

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
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid) TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION pg_temp.logout() TO authenticated, anon, service_role;

-- Ids (as text so they can be used inside $$ … $$ test bodies).
-- A 01, B 02, C 03, D 04, N 05, E 06, X 07, P 08, F 09, Q 0a, H 0b
CREATE FUNCTION pg_temp.u(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-00009a0000' || p)::uuid $$;
GRANT EXECUTE ON FUNCTION pg_temp.u(text) TO authenticated, anon;
-- The current group id, kept in a transaction-local setting.
CREATE FUNCTION pg_temp.g(p text DEFAULT 'g1') RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT current_setting('gm.' || p)::uuid $$;
GRANT EXECUTE ON FUNCTION pg_temp.g(text) TO authenticated, anon;

-- ── Shape ───────────────────────────────────────────────────────────────
SELECT is((SELECT column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'conversations' AND column_name = 'kind'),
  '''direct''::text', 'conversations.kind defaults to direct');
SELECT ok(NOT private.group_messaging_enabled(), 'the server switch is OFF after the migration');
SELECT ok(to_regclass('public.conversation_group_departures') IS NULL AND to_regclass('private.conversation_group_departures') IS NOT NULL,
  'departures live in the private schema (not exposed through the API)');
SELECT ok(NOT has_table_privilege('authenticated', 'private.conversation_group_departures', 'SELECT'), 'clients cannot read departures');
SELECT ok(NOT has_function_privilege('authenticated', 'public.is_conversation_participant(uuid,uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.is_conversation_participant(uuid,uuid)', 'EXECUTE'),
  'SF-1: clients can no longer probe anyone''s membership');
SELECT ok(NOT has_table_privilege('authenticated', 'public.conversations', 'INSERT')
      AND NOT has_table_privilege('authenticated', 'public.conversations', 'UPDATE')
      AND NOT has_table_privilege('authenticated', 'public.conversations', 'DELETE'),
  'clients cannot write conversations');
SELECT ok(NOT has_table_privilege('authenticated', 'public.conversation_participants', 'INSERT')
      AND NOT has_table_privilege('authenticated', 'public.conversation_participants', 'DELETE')
      AND NOT has_column_privilege('authenticated', 'public.conversation_participants', 'role', 'UPDATE')
      AND NOT has_column_privilege('authenticated', 'public.conversation_participants', 'joined_at', 'UPDATE')
      AND NOT has_column_privilege('authenticated', 'public.conversation_participants', 'conversation_id', 'UPDATE')
      AND has_column_privilege('authenticated', 'public.conversation_participants', 'last_read_at', 'UPDATE')
      AND has_column_privilege('authenticated', 'public.conversation_participants', 'hidden_at', 'UPDATE'),
  'clients may only update their read marker / hide flag');
SELECT ok(NOT has_table_privilege('authenticated', 'public.messages', 'UPDATE') AND NOT has_table_privilege('authenticated', 'public.messages', 'DELETE')
      AND has_table_privilege('authenticated', 'public.messages', 'INSERT'),
  'messages are insert-only for clients');
SELECT ok(NOT has_table_privilege('anon', 'public.messages', 'SELECT') AND NOT has_table_privilege('anon', 'public.conversations', 'SELECT')
      AND NOT has_table_privilege('anon', 'public.conversation_participants', 'SELECT'),
  'signed-out clients have no privileges on messaging tables');
SELECT ok((SELECT bool_and(has_function_privilege('authenticated', f, 'EXECUTE') AND NOT has_function_privilege('anon', f, 'EXECUTE'))
           FROM unnest(ARRAY['public.create_group_conversation(uuid[],text)', 'public.add_group_members(uuid,uuid[])',
                             'public.remove_group_member(uuid,uuid)', 'public.leave_group(uuid)', 'public.rename_group(uuid,text)',
                             'public.set_group_member_role(uuid,uuid,text)']) f),
  'group functions: signed-in only');
SELECT ok((SELECT bool_and(prosecdef AND proconfig = ARRAY['search_path=""']) FROM pg_proc
           WHERE oid IN ('public.create_group_conversation(uuid[],text)'::regprocedure, 'public.add_group_members(uuid,uuid[])'::regprocedure,
                         'public.remove_group_member(uuid,uuid)'::regprocedure, 'public.leave_group(uuid)'::regprocedure,
                         'public.rename_group(uuid,text)'::regprocedure, 'public.set_group_member_role(uuid,uuid,text)'::regprocedure,
                         'private.is_my_conversation(uuid)'::regprocedure, 'private.can_read_message(uuid,uuid,timestamptz)'::regprocedure,
                         'private.can_read_dm_attachment(text,uuid)'::regprocedure, 'private._validate_group_additions(uuid,uuid,uuid[])'::regprocedure)),
  'group functions and policy helpers are SECURITY DEFINER with an empty search_path');
SELECT ok((SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.get_my_conversation_activity()'::regprocedure)
      AND has_function_privilege('authenticated', 'public.get_my_conversation_activity()', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.get_my_conversation_activity()', 'EXECUTE'),
  'get_my_conversation_activity runs as the caller (their RLS decides), signed-in only');
SELECT ok((SELECT prosecdef FROM pg_proc WHERE oid = 'public.get_group_members(uuid)'::regprocedure)
      AND NOT has_function_privilege('anon', 'public.get_group_members(uuid)', 'EXECUTE'),
  'get_group_members is a signed-in-only server function');
SELECT ok(NOT has_function_privilege('authenticated', 'private._repair_group_admins(uuid)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'private._group_effective_role(uuid,uuid)', 'EXECUTE'),
  'admin succession helpers are not callable by clients');
SELECT ok(NOT has_function_privilege('authenticated', 'private._validate_group_additions(uuid,uuid,uuid[])', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'private._lock_group_for_caller(uuid,uuid)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'private.group_messaging_enabled()', 'EXECUTE'),
  'internal group helpers are not callable by clients');

-- ── Fixtures ────────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT pg_temp.u(k), 'gm-' || k || '@example.invalid', json_build_object('username', 'gm_user_' || k)::jsonb
FROM unnest(ARRAY['01','02','03','04','05','06','07','08','09','0a','0b']) k;
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.u('07'), pg_temp.u('02'));  -- X blocked B
-- An existing DM between A and P, with history.
INSERT INTO public.conversations (id) VALUES ('00000000-0000-4000-8000-00009ac000a8');
INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES
  ('00000000-0000-4000-8000-00009ac000a8', pg_temp.u('01')), ('00000000-0000-4000-8000-00009ac000a8', pg_temp.u('08'));
INSERT INTO public.messages (id, conversation_id, sender_id, body, created_at) VALUES
  ('00000000-0000-4000-8000-00009ad000a8', '00000000-0000-4000-8000-00009ac000a8', pg_temp.u('08'), 'private DM P→A', now() - interval '3 hours');

-- A DM between A and F (F is suspended later).
INSERT INTO public.conversations (id) VALUES ('00000000-0000-4000-8000-00009ac000f1');
INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES
  ('00000000-0000-4000-8000-00009ac000f1', pg_temp.u('01')), ('00000000-0000-4000-8000-00009ac000f1', pg_temp.u('09'));

SELECT is((SELECT kind FROM public.conversations WHERE id = '00000000-0000-4000-8000-00009ac000a8'), 'direct', 'pre-existing conversations are direct');

-- ── Server switch ──────────────────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('02'), pg_temp.u('03')], 'Off') $$,
  '42501', 'group_messaging_disabled', 'switch off: nobody can create a group');
RESET ROLE;
UPDATE private.group_messaging_config SET enabled = true WHERE id;  -- rolled back with the test

-- ── Creation ───────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('02')], NULL) $$,
  '22023', 'group_invalid_member_count', 'a group needs at least 3 people');
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('02'), pg_temp.u('02')], NULL) $$,
  '22023', 'group_duplicate_member', 'no duplicates');
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('02'), pg_temp.u('01')], NULL) $$,
  '22023', 'group_duplicate_member', 'the caller cannot add themselves');
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('02'), '00000000-0000-4000-8000-00009affffff'::uuid], NULL) $$,
  '22023', 'group_member_not_found', 'unknown people are refused');
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('02'), pg_temp.u('03')], repeat('x', 51)) $$,
  '22023', 'group_invalid_name', 'names are at most 50 characters');
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('02'), pg_temp.u('07')], NULL) $$,
  '42501', 'group_member_unavailable', 'two picked people with a block between them cannot be grouped (X blocked B)');
SELECT set_config('gm.g1', public.create_group_conversation(ARRAY[pg_temp.u('02'), pg_temp.u('03')], '  Card Club  ')::text, true);
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE conversation_id = pg_temp.g()), 1,
  'through the table a group member reads only their own membership row');
SELECT is((SELECT string_agg(role, ',' ORDER BY joined_at) FROM public.get_group_members(pg_temp.g())), 'admin,member,member',
  'the roster (get_group_members) lists all 3, creator first as admin');
RESET ROLE;
SELECT is((SELECT kind || '|' || name || '|' || created_by FROM public.conversations WHERE id = pg_temp.g()),
  'group|Card Club|' || pg_temp.u('01'), 'a group: trimmed name, creator recorded');
SELECT is((SELECT string_agg(role, ',' ORDER BY user_id) FROM public.conversation_participants WHERE conversation_id = pg_temp.g()),
  'admin,member,member', 'creator is admin, the others are members');

SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('02'), pg_temp.u('03')], NULL) $$,
  '42501', NULL, 'signed-out callers cannot create groups');
RESET ROLE;

-- Founders joined 2 h ago (everything in this transaction shares one now()).
SELECT pg_temp.logout();
UPDATE public.conversation_participants SET joined_at = now() - interval '2 hours' WHERE conversation_id = pg_temp.g();
-- m1: a message from 1 h ago, by A, with a photo.
INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES
  ('dm-attachments', pg_temp.g() || '/00000000-0000-4000-8000-00009ad00002/image.jpg', pg_temp.u('01'), pg_temp.u('01'));
INSERT INTO public.messages (id, conversation_id, sender_id, body, created_at) VALUES
  ('00000000-0000-4000-8000-00009ad00001', pg_temp.g(), pg_temp.u('01'), 'm1 before D joins', now() - interval '1 hour');
INSERT INTO public.messages (id, conversation_id, sender_id, attachment_type, attachment_storage_path, created_at) VALUES
  ('00000000-0000-4000-8000-00009ad00002', pg_temp.g(), pg_temp.u('01'), 'image',
   pg_temp.g() || '/00000000-0000-4000-8000-00009ad00002/image.jpg', now() - interval '1 hour');

-- ── Members read, outsiders don't ──────────────────────────────────────
SELECT pg_temp.login(pg_temp.u('02'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.conversations WHERE id = pg_temp.g()), 1, 'B (member) sees the group');
SELECT is((SELECT count(*)::int FROM public.messages WHERE conversation_id = pg_temp.g()), 2, 'B reads the group''s messages');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'dm-attachments' AND name LIKE pg_temp.g() || '/%'), 1,
  'B can read the group photo');
-- B posts; the client's created_at is ignored.
INSERT INTO public.messages (id, conversation_id, sender_id, body, created_at)
VALUES ('00000000-0000-4000-8000-00009ad00003', pg_temp.g(), pg_temp.u('02'), 'm3 from B', '2000-01-01');
SELECT ok((SELECT created_at >= now() AND created_at <= clock_timestamp() FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad00003'),
  'a client cannot forge created_at (server-stamped at insert time)');
SELECT throws_ok($$ INSERT INTO public.messages (conversation_id, sender_id, body) VALUES (pg_temp.g(), pg_temp.u('01'), 'spoof') $$,
  '42501', NULL, 'B cannot post as A');
SELECT is((SELECT count(*)::int FROM public.messages WHERE conversation_id = '00000000-0000-4000-8000-00009ac000a8'), 0,
  'B cannot see A''s private DM with P');
RESET ROLE;

SELECT is((SELECT count(*)::int FROM public.notifications WHERE type = 'message' AND conversation_id = pg_temp.g()
             AND actor_id = pg_temp.u('02')), 2, 'a group message notifies every other member (A and C)');

SELECT pg_temp.login(pg_temp.u('05'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.conversations WHERE id = pg_temp.g()), 0, 'N (outsider) cannot see the group');
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE conversation_id = pg_temp.g()), 0, 'N cannot see its members');
SELECT is((SELECT count(*)::int FROM public.messages WHERE conversation_id = pg_temp.g()), 0, 'N cannot read its messages');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'dm-attachments' AND name LIKE pg_temp.g() || '/%'), 0,
  'N cannot read its photos');
SELECT throws_ok($$ INSERT INTO public.messages (conversation_id, sender_id, body) VALUES (pg_temp.g(), pg_temp.u('05'), 'let me in') $$,
  '42501', NULL, 'N cannot post into the group');
SELECT throws_ok($$ INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES (pg_temp.g(), pg_temp.u('05')) $$,
  '42501', NULL, 'N cannot insert themselves as a member');
SELECT throws_ok($$ INSERT INTO storage.objects (bucket_id, name, owner, owner_id)
                    VALUES ('dm-attachments', pg_temp.g() || '/00000000-0000-4000-8000-00009ad0ffff/image.jpg', pg_temp.u('05'), pg_temp.u('05')) $$,
  '42501', NULL, 'N cannot upload into the group''s photo folder');
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('05')]) $$, '42501', 'not_group_member', 'N cannot add people');
SELECT throws_ok($$ SELECT public.remove_group_member(pg_temp.g(), pg_temp.u('02')) $$, '42501', 'not_group_member', 'N cannot remove people');
SELECT throws_ok($$ SELECT public.rename_group(pg_temp.g(), 'pwned') $$, '42501', 'not_group_member', 'N cannot rename');
SELECT throws_ok($$ SELECT public.leave_group(pg_temp.g()) $$, '42501', 'not_group_member', 'N cannot "leave" a group they are not in');
SELECT throws_ok($$ SELECT public.set_group_member_role(pg_temp.g(), pg_temp.u('05'), 'admin') $$, '42501', 'not_group_member',
  'N cannot grant themselves a role');
SELECT throws_ok($$ SELECT public.submit_report('message', '00000000-0000-4000-8000-00009ad00001', 'spam', NULL) $$,
  'P0002', 'not_found', 'N cannot report (or confirm) a group message');
RESET ROLE;

-- ── Members can't manage, or bypass the functions ──────────────────────
SELECT pg_temp.login(pg_temp.u('02'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('04')]) $$, '42501', 'not_group_admin', 'B (member) cannot add');
SELECT throws_ok($$ SELECT public.remove_group_member(pg_temp.g(), pg_temp.u('03')) $$, '42501', 'not_group_admin', 'B cannot remove');
SELECT throws_ok($$ SELECT public.rename_group(pg_temp.g(), 'mine') $$, '42501', 'not_group_admin', 'B cannot rename');
SELECT throws_ok($$ SELECT public.set_group_member_role(pg_temp.g(), pg_temp.u('02'), 'admin') $$, '42501', 'not_group_admin',
  'B cannot promote themselves');
SELECT throws_ok($$ UPDATE public.conversation_participants SET role = 'admin' WHERE conversation_id = pg_temp.g() AND user_id = pg_temp.u('02') $$,
  '42501', NULL, 'B cannot set their role directly');
SELECT throws_ok($$ UPDATE public.conversation_participants SET joined_at = now() - interval '10 years'
                    WHERE conversation_id = pg_temp.g() AND user_id = pg_temp.u('02') $$,
  '42501', NULL, 'B cannot backdate joined_at to read older history');
SELECT throws_ok($$ UPDATE public.conversation_participants SET conversation_id = '00000000-0000-4000-8000-00009ac000a8'
                    WHERE conversation_id = pg_temp.g() AND user_id = pg_temp.u('02') $$,
  '42501', NULL, 'B cannot move their membership into another conversation');
SELECT throws_ok($$ DELETE FROM public.conversation_participants WHERE conversation_id = pg_temp.g() AND user_id = pg_temp.u('03') $$,
  '42501', NULL, 'B cannot delete C''s membership directly');
SELECT throws_ok($$ INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES (pg_temp.g(), pg_temp.u('04')) $$,
  '42501', NULL, 'B cannot insert members directly');
SELECT throws_ok($$ UPDATE public.conversations SET name = 'direct write' WHERE id = pg_temp.g() $$, '42501', NULL, 'B cannot rename directly');
SELECT throws_ok($$ UPDATE public.conversations SET kind = 'direct' WHERE id = pg_temp.g() $$, '42501', NULL, 'B cannot change the kind');
SELECT throws_ok($$ DELETE FROM public.messages WHERE conversation_id = pg_temp.g() $$, '42501', NULL, 'B cannot delete messages');
SELECT throws_ok($$ UPDATE public.messages SET body = 'edited' WHERE id = '00000000-0000-4000-8000-00009ad00001' $$, '42501', NULL,
  'B cannot edit messages');
SELECT throws_ok($$ SELECT public.is_conversation_participant(pg_temp.g(), pg_temp.u('03')) $$, '42501', NULL,
  'B cannot call the old membership probe');
UPDATE public.conversation_participants SET last_read_at = now() WHERE conversation_id = pg_temp.g() AND user_id = pg_temp.u('02');
UPDATE public.conversation_participants SET last_read_at = now() WHERE conversation_id = pg_temp.g() AND user_id = pg_temp.u('03');
RESET ROLE;
SELECT is((SELECT string_agg(user_id::text || '=' || (last_read_at IS NOT NULL)::text, ',' ORDER BY user_id) FROM public.conversation_participants
           WHERE conversation_id = pg_temp.g() AND user_id IN (pg_temp.u('02'), pg_temp.u('03'))),
  pg_temp.u('02') || '=true,' || pg_temp.u('03') || '=false', 'B can mark their own read position, not C''s');

-- ── Groups are never DMs (and DMs keep working) ───────────────────────
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT set_config('gm.dm_ab', public.get_or_create_conversation(pg_temp.u('02'))::text, true);
SELECT isnt(pg_temp.g('dm_ab'), pg_temp.g(), 'get_or_create_conversation never returns a group as a DM');
SELECT is(public.get_or_create_conversation(pg_temp.u('02')), pg_temp.g('dm_ab'), 'and is still idempotent for the pair');
SELECT is(public.get_or_create_conversation(pg_temp.u('08')), '00000000-0000-4000-8000-00009ac000a8'::uuid, 'the existing A–P DM is found');
SELECT throws_ok($$ SELECT public.add_group_members('00000000-0000-4000-8000-00009ac000a8', ARRAY[pg_temp.u('03')]) $$,
  '42501', 'not_group_member', 'a DM cannot be turned into a group by adding people');
SELECT throws_ok($$ SELECT public.rename_group('00000000-0000-4000-8000-00009ac000a8', 'x') $$, '42501', 'not_group_member', 'a DM cannot be named');
INSERT INTO public.messages (conversation_id, sender_id, body) VALUES ('00000000-0000-4000-8000-00009ac000a8', pg_temp.u('01'), 'DM reply');
SELECT is((SELECT count(*)::int FROM public.messages WHERE conversation_id = '00000000-0000-4000-8000-00009ac000a8'), 2,
  'DM: A reads full history and can reply');
SELECT is((SELECT last_message_at FROM public.conversations WHERE id = '00000000-0000-4000-8000-00009ac000a8'),
          (SELECT max(created_at) FROM public.messages WHERE conversation_id = '00000000-0000-4000-8000-00009ac000a8'),
  'DM regression: conversations.last_message_at still follows the latest message');
SELECT is((SELECT last_message_at || '|' || unread_count FROM public.get_my_conversation_activity()
           WHERE conversation_id = '00000000-0000-4000-8000-00009ac000a8'),
          (SELECT max(created_at) FROM public.messages WHERE conversation_id = '00000000-0000-4000-8000-00009ac000a8') || '|1',
  'DM: the activity RPC agrees (P''s message is unread for A)');
RESET ROLE;
SELECT is((SELECT c.kind || '|' || (SELECT count(*) FROM public.conversation_participants p WHERE p.conversation_id = c.id)
           FROM public.conversations c WHERE c.id = pg_temp.g('dm_ab')),
  'direct|2', 'a new DM is kind direct with exactly two participants');

-- ── Adding: window, blocks, hidden accounts ───────────────────────────
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('07')]) $$,
  '42501', 'group_member_unavailable', 'X (who blocked member B) cannot be added');
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('02')]) $$,
  '22023', 'group_duplicate_member', 'existing members cannot be re-added');
SELECT is(public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('04')]), 1, 'A adds D');
RESET ROLE;
SELECT is((SELECT role || '|' || added_by || '|' || (joined_at > now())::text FROM public.conversation_participants
           WHERE conversation_id = pg_temp.g() AND user_id = pg_temp.u('04')),
  'member|' || pg_temp.u('01') || '|true', 'D is a member added by A, joined at the moment of joining (not the transaction start)');
SELECT ok(EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'messages_group_lock' AND tgrelid = 'public.messages'::regclass),
  'group message inserts serialize with membership changes (share lock trigger)');
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES
  ('00000000-0000-4000-8000-00009ad00004', pg_temp.g(), pg_temp.u('01'), 'm4 after D joined');
RESET ROLE;

SELECT pg_temp.login(pg_temp.u('04'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.messages WHERE id IN ('00000000-0000-4000-8000-00009ad00001', '00000000-0000-4000-8000-00009ad00002')), 0,
  'D cannot read messages sent before they joined');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'dm-attachments' AND name LIKE pg_temp.g() || '/%'), 0,
  'D cannot read photos sent before they joined');
SELECT is((SELECT count(*)::int FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad00003'), 0,
  'D cannot read a message committed before they joined, even moments before');
SELECT is((SELECT count(*)::int FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad00004'), 1,
  'D reads messages from their join time on');
SELECT throws_ok($$ SELECT public.submit_report('message', '00000000-0000-4000-8000-00009ad00001', 'spam', NULL) $$,
  'P0002', 'not_found', 'D cannot report a message from before they joined');
SELECT is(public.submit_report('message', '00000000-0000-4000-8000-00009ad00004', 'spam', NULL) ->> 'status', 'received',
  'D can report a group message they can see');
RESET ROLE;
SELECT pg_temp.logout();
SELECT is((SELECT target_owner_id FROM public.content_reports WHERE reporter_id = pg_temp.u('04') AND target_id = '00000000-0000-4000-8000-00009ad00004'),
  pg_temp.u('01'), 'the group report targets the sender (moderation compatible)');
SELECT ok((SELECT NOT (evidence ? 'conversation_id') FROM public.content_reports WHERE reporter_id = pg_temp.u('04')),
  'the report captures only the message, not the conversation');

-- ── Hidden accounts in groups ─────────────────────────────────────────
INSERT INTO public.account_lifecycle (user_id, state, mode, scheduled_for)
VALUES (pg_temp.u('0a'), 'pending_deletion', 'scheduled', now() + interval '30 days');  -- Q pending
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('0a')]) $$,
  '42501', 'group_member_unavailable', 'a pending-deletion account cannot be added');
SELECT is(public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('09'), pg_temp.u('0b')]), 2, 'A adds F and H');
RESET ROLE;
SELECT pg_temp.logout();
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES
  ('00000000-0000-4000-8000-00009ad00009', pg_temp.g(), pg_temp.u('09'), 'from F before suspension');
INSERT INTO public.account_suspensions (user_id, reason_code) VALUES (pg_temp.u('09'), 'spam');  -- F suspended

SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.conversations WHERE id = pg_temp.g()), 1,
  'a suspended member does not hide the group from everyone else');
SELECT is((SELECT count(*)::int FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad00009'), 0,
  'the suspended member''s messages are hidden');
SELECT is((SELECT count(*)::int FROM public.get_group_members(pg_temp.g()) WHERE user_id = pg_temp.u('09')), 0,
  'the suspended member is left out of the roster');
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES
  ('00000000-0000-4000-8000-00009ad0000a', pg_temp.g(), pg_temp.u('01'), 'A still posts');
SELECT is((SELECT count(*)::int FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad0000a'), 1,
  'others keep posting while a member is suspended');
RESET ROLE;

SELECT pg_temp.login(pg_temp.u('09'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.messages WHERE conversation_id = pg_temp.g()), 0, 'the suspended member reads nothing');
SELECT throws_ok($$ INSERT INTO public.messages (conversation_id, sender_id, body) VALUES (pg_temp.g(), pg_temp.u('09'), 'evade') $$,
  '42501', 'account_suspended', 'the suspended member cannot post');
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('02'), pg_temp.u('03')], NULL) $$,
  '42501', 'account_suspended', 'a suspended account cannot create a group');
SELECT throws_ok($$ SELECT public.leave_group(pg_temp.g()) $$, '42501', 'account_suspended', 'a suspended account cannot change membership');
SELECT throws_ok($$ UPDATE public.conversation_participants SET last_read_at = now() WHERE user_id = pg_temp.u('09') $$,
  '42501', 'account_suspended', 'a suspended account cannot write read markers');
RESET ROLE;

-- DM rule unchanged: a DM with a suspended participant (A–F, made in the
-- fixtures) is hidden whole.
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.conversations WHERE id = '00000000-0000-4000-8000-00009ac000f1'), 0,
  'DM regression: a DM with a suspended participant is still hidden whole');
SELECT throws_ok($$ INSERT INTO public.messages (conversation_id, sender_id, body) VALUES ('00000000-0000-4000-8000-00009ac000f1', pg_temp.u('01'), 'x') $$,
  '42501', 'account_unavailable', 'DM regression: no messages to a suspended participant');
RESET ROLE;

-- ── Blocks made after joining: both stay, each is hidden from the other ─
SELECT pg_temp.logout();
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.u('0b'), pg_temp.u('03'));  -- H blocks C
DELETE FROM public.notifications WHERE conversation_id = pg_temp.g();

SELECT pg_temp.login(pg_temp.u('03'));
SET LOCAL ROLE authenticated;
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES
  ('00000000-0000-4000-8000-00009ad0000c', pg_temp.g(), pg_temp.u('03'), 'C posts after H blocked them');
SELECT pass('a blocked member can still post in the group (no silencing by blocking)');
RESET ROLE;
SELECT pg_temp.login(pg_temp.u('0b'));
SET LOCAL ROLE authenticated;
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES
  ('00000000-0000-4000-8000-00009ad0000b', pg_temp.g(), pg_temp.u('0b'), 'H posts after blocking C');
SELECT is((SELECT count(*)::int FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad0000c'), 0, 'H (blocker) does not see C''s messages');
SELECT is((SELECT count(*)::int FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad0000a'), 1, 'H still sees everyone else');
RESET ROLE;
SELECT pg_temp.login(pg_temp.u('03'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad0000b'), 0, 'C (blocked) does not see H''s messages');
RESET ROLE;
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.messages WHERE id IN ('00000000-0000-4000-8000-00009ad0000b', '00000000-0000-4000-8000-00009ad0000c')), 2,
  'unrelated members see both');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.notifications WHERE type = 'message' AND conversation_id = pg_temp.g()
             AND ((user_id = pg_temp.u('0b') AND actor_id = pg_temp.u('03')) OR (user_id = pg_temp.u('03') AND actor_id = pg_temp.u('0b')))), 0,
  'no message notifications between the blocked pair');
SELECT ok((SELECT count(*) FROM public.notifications WHERE type = 'message' AND conversation_id = pg_temp.g() AND actor_id = pg_temp.u('03')) > 0,
  'other members are still notified of C''s message');
-- Photo hidden across the block too.
SELECT pg_temp.logout();
INSERT INTO storage.objects (bucket_id, name, owner, owner_id) VALUES
  ('dm-attachments', pg_temp.g() || '/00000000-0000-4000-8000-00009ad0000d/image.jpg', pg_temp.u('03'), pg_temp.u('03'));
INSERT INTO public.messages (id, conversation_id, sender_id, attachment_type, attachment_storage_path, created_at) VALUES
  ('00000000-0000-4000-8000-00009ad0000d', pg_temp.g(), pg_temp.u('03'), 'image', pg_temp.g() || '/00000000-0000-4000-8000-00009ad0000d/image.jpg',
   clock_timestamp());
SELECT pg_temp.login(pg_temp.u('0b'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM storage.objects WHERE name = pg_temp.g() || '/00000000-0000-4000-8000-00009ad0000d/image.jpg'), 0,
  'H cannot read C''s photo');
RESET ROLE;
SELECT pg_temp.login(pg_temp.u('04'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM storage.objects WHERE name = pg_temp.g() || '/00000000-0000-4000-8000-00009ad0000d/image.jpg'), 1,
  'D (unrelated, joined before it) can read C''s photo');
RESET ROLE;

-- DM block rule unchanged: history readable, no new messages.
SELECT pg_temp.logout();
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.u('08'), pg_temp.u('01'));  -- P blocks A
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ INSERT INTO public.messages (conversation_id, sender_id, body) VALUES ('00000000-0000-4000-8000-00009ac000a8', pg_temp.u('01'), 'still there?') $$,
  '42501', 'account_unavailable', 'DM regression: no new messages across a block');
SELECT is((SELECT count(*)::int FROM public.messages WHERE conversation_id = '00000000-0000-4000-8000-00009ac000a8'), 2,
  'DM regression: history stays readable after a block');
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('08')]) $$,
  '42501', 'group_member_unavailable', 'A cannot add someone who blocked A');
RESET ROLE;

-- ── Moderation applies in groups ──────────────────────────────────────
SELECT pg_temp.logout();
INSERT INTO public.moderated_content (target_type, target_id, owner_id, state, reason_code, report_id)
SELECT 'message', '00000000-0000-4000-8000-00009ad00003', pg_temp.u('02'), 'hidden', 'spam', r.id
FROM public.content_reports r WHERE r.reporter_id = pg_temp.u('04') LIMIT 1;
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad00003'), 0, 'a moderated group message is hidden from members');
RESET ROLE;
SELECT pg_temp.login(pg_temp.u('02'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.messages WHERE id = '00000000-0000-4000-8000-00009ad00003'), 1, '…but not from its sender');
RESET ROLE;

-- ── Removal ───────────────────────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.remove_group_member(pg_temp.g(), pg_temp.u('01')) $$, '22023', 'cannot_remove_self', 'admins leave, not remove themselves');
SELECT throws_ok($$ SELECT public.remove_group_member(pg_temp.g(), pg_temp.u('05')) $$, '22023', 'group_member_not_found', 'removing a non-member fails');
SELECT lives_ok($$ SELECT public.remove_group_member(pg_temp.g(), pg_temp.u('03')) $$, 'A removes C');
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES
  ('00000000-0000-4000-8000-00009ad0000e', pg_temp.g(), pg_temp.u('01'), 'after C was removed');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.notifications WHERE user_id = pg_temp.u('03') AND conversation_id = pg_temp.g()), 0,
  'the removed member''s group notifications are gone');

SELECT pg_temp.login(pg_temp.u('03'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.conversations WHERE id = pg_temp.g()), 0, 'C (removed) no longer sees the group');
SELECT is((SELECT count(*)::int FROM public.messages WHERE conversation_id = pg_temp.g()), 0, 'C reads no group messages, old or new');
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE conversation_id = pg_temp.g()), 0, 'C cannot see the member list');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'dm-attachments' AND name LIKE pg_temp.g() || '/%' AND owner <> pg_temp.u('03')), 0,
  'C cannot read the group''s photos');
SELECT throws_ok($$ INSERT INTO public.messages (conversation_id, sender_id, body) VALUES (pg_temp.g(), pg_temp.u('03'), 'still here') $$,
  '42501', NULL, 'C cannot post');
SELECT throws_ok($$ SELECT public.submit_report('message', '00000000-0000-4000-8000-00009ad0000e', 'spam', NULL) $$,
  'P0002', 'not_found', 'C cannot report new group activity');
RESET ROLE;

-- Re-added: only from the re-add on (nothing from while they were out).
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('03')]) $$,
  '42501', 'group_member_unavailable', 'C cannot be re-added while member H has a block with C');
RESET ROLE;
SELECT pg_temp.login(pg_temp.u('0b'));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.leave_group(pg_temp.g()) $$, 'H leaves (H was added by A)');
RESET ROLE;
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT is(public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('03')]), 1, 'A re-adds C (removal is not a departure)');
RESET ROLE;
SELECT pg_temp.logout();
-- (One now() per transaction: date what was said before the re-add earlier.)
UPDATE public.messages SET created_at = now() - interval '1 minute'
WHERE id IN ('00000000-0000-4000-8000-00009ad0000e', '00000000-0000-4000-8000-00009ad0000c');
SELECT pg_temp.login(pg_temp.u('03'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.messages WHERE id IN ('00000000-0000-4000-8000-00009ad0000e', '00000000-0000-4000-8000-00009ad0000c')), 0,
  're-added C sees nothing from before the re-add, including their own old messages and what was said while out');
SELECT is((SELECT count(*)::int FROM storage.objects WHERE name = pg_temp.g() || '/00000000-0000-4000-8000-00009ad0000d/image.jpg'), 0,
  're-added C does not regain even their own photo from the earlier membership');
RESET ROLE;

-- ── Roles and succession ──────────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.set_group_member_role(pg_temp.g(), pg_temp.u('01'), 'member') $$, '22023', 'last_group_admin',
  'the last admin cannot demote themselves');
SELECT throws_ok($$ SELECT public.set_group_member_role(pg_temp.g(), pg_temp.u('02'), 'owner') $$, '22023', 'group_invalid_role', 'only admin/member');
SELECT lives_ok($$ SELECT public.rename_group(pg_temp.g(), '   ') $$, 'blank clears the name');
RESET ROLE;
SELECT is((SELECT name FROM public.conversations WHERE id = pg_temp.g()), NULL, 'the name is cleared');

-- A leaves: admin passes to the longest-standing visible member. Founders B
-- (and suspended F joined later) — B joined 2 h ago, so B.
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.leave_group(pg_temp.g()) $$, 'A (last admin) leaves');
SELECT is((SELECT count(*)::int FROM public.messages WHERE conversation_id = pg_temp.g()), 0, 'A, having left, reads nothing');
SELECT throws_ok($$ SELECT public.leave_group(pg_temp.g()) $$, '42501', 'not_group_member', 'leaving twice fails');
RESET ROLE;
SELECT is((SELECT user_id FROM public.conversation_participants WHERE conversation_id = pg_temp.g() AND role = 'admin'), pg_temp.u('02'),
  'admin passed to B, the longest-standing member');
SELECT is((SELECT added_by FROM private.conversation_group_departures WHERE conversation_id = pg_temp.g() AND user_id = pg_temp.u('01')),
  pg_temp.u('01'), 'A''s departure is recorded');

SELECT pg_temp.login(pg_temp.u('02'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g(), ARRAY[pg_temp.u('01')]) $$,
  '42501', 'group_member_unavailable', 'someone who left cannot be re-added to that group');
-- Hand admin to D so the next step can remove the only admin server-side.
SELECT lives_ok($$ SELECT public.set_group_member_role(pg_temp.g(), pg_temp.u('04'), 'admin') $$, 'B promotes D');
SELECT lives_ok($$ SELECT public.set_group_member_role(pg_temp.g(), pg_temp.u('02'), 'member') $$, 'B steps down (another admin exists)');
RESET ROLE;

-- Account deletion path: the only admin's membership vanishes (cascade).
SELECT pg_temp.logout();
DELETE FROM public.conversation_participants WHERE conversation_id = pg_temp.g() AND user_id = pg_temp.u('04');
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE conversation_id = pg_temp.g() AND role = 'admin'), 1,
  'a server-side removal of the last admin still leaves one admin');
SELECT isnt((SELECT user_id FROM public.conversation_participants WHERE conversation_id = pg_temp.g() AND role = 'admin'), pg_temp.u('09'),
  'succession prefers a visible member over the suspended one');

-- 7-day cooldown: whoever added someone can't add them anywhere after they
-- leave (H left above).
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('0b'), pg_temp.u('06')], NULL) $$,
  '42501', 'group_member_unavailable', 'A cannot pull H into a new group within 7 days of H leaving');
SELECT set_config('gm.g2', public.create_group_conversation(ARRAY[pg_temp.u('04'), pg_temp.u('06')], NULL)::text, true);
SELECT ok(pg_temp.g('g2') IS NOT NULL, 'A can still create other groups');
RESET ROLE;

-- Last member out deletes the group.
SELECT pg_temp.login(pg_temp.u('04'));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.leave_group(pg_temp.g('g2')) $$, 'D leaves g2');
RESET ROLE;
SELECT pg_temp.login(pg_temp.u('06'));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.leave_group(pg_temp.g('g2')) $$, 'E leaves g2');
RESET ROLE;
SELECT pg_temp.login(pg_temp.u('01'));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.leave_group(pg_temp.g('g2')) $$, 'A leaves g2 last');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.conversations WHERE id = pg_temp.g('g2')), 0, 'the empty group is deleted');

-- ══ M2.1.1: visibility metadata (unread, order, receipts, inbox, notices) ══
-- g4: R (creator) with S, T, V. V blocks S after joining; T requests
-- deletion (deactivated); later S is suspended and V is removed.
-- c01 R, c02 S, c03 T, c04 V; c05–c08 W1–W4; c09–c0b for deletion cases.
SELECT pg_temp.logout();
CREATE FUNCTION pg_temp.v(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-00009c0000' || p)::uuid $$;
GRANT EXECUTE ON FUNCTION pg_temp.v(text) TO authenticated, anon;
CREATE FUNCTION pg_temp.mid(p text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-00009e0000' || p)::uuid $$;
GRANT EXECUTE ON FUNCTION pg_temp.mid(text) TO authenticated, anon;
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT pg_temp.v(k), 'gm-v' || k || '@example.invalid', json_build_object('username', 'gm_v_' || k)::jsonb
FROM unnest(ARRAY['01','02','03','04','05','06','07','08','09','0a','0b']) k;
UPDATE private.group_messaging_config SET enabled = true WHERE id;

SELECT pg_temp.login(pg_temp.v('01'));
SET LOCAL ROLE authenticated;
SELECT set_config('gm.g4', public.create_group_conversation(ARRAY[pg_temp.v('02'), pg_temp.v('03'), pg_temp.v('04')], 'Meta')::text, true);
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES (pg_temp.mid('01'), pg_temp.g('g4'), pg_temp.v('01'), 'r1');
RESET ROLE;
SELECT pg_temp.login(pg_temp.v('02'));
SET LOCAL ROLE authenticated;
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES (pg_temp.mid('02'), pg_temp.g('g4'), pg_temp.v('02'), 's1');
RESET ROLE;
SELECT pg_temp.logout();
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.v('04'), pg_temp.v('02'));  -- V blocks S
SELECT pg_temp.login(pg_temp.v('04'));
SET LOCAL ROLE authenticated;
UPDATE public.conversation_participants SET hidden_at = clock_timestamp() WHERE conversation_id = pg_temp.g('g4') AND user_id = pg_temp.v('04');
RESET ROLE;
SELECT pg_temp.login(pg_temp.v('02'));
SET LOCAL ROLE authenticated;
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES (pg_temp.mid('03'), pg_temp.g('g4'), pg_temp.v('02'), 's2');
UPDATE public.conversation_participants SET last_read_at = (SELECT created_at FROM public.messages WHERE id = pg_temp.mid('03'))
WHERE conversation_id = pg_temp.g('g4') AND user_id = pg_temp.v('02');
RESET ROLE;
SELECT ok((SELECT hidden_at IS NOT NULL FROM public.conversation_participants WHERE conversation_id = pg_temp.g('g4') AND user_id = pg_temp.v('04')),
  'a message from a blocked member does not bring the group back into the blocker''s inbox');
SELECT pg_temp.login(pg_temp.v('03'));
SET LOCAL ROLE authenticated;
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES (pg_temp.mid('04'), pg_temp.g('g4'), pg_temp.v('03'), 't1');
RESET ROLE;
SELECT pg_temp.logout();
INSERT INTO public.account_lifecycle (user_id, state, mode, scheduled_for)
VALUES (pg_temp.v('03'), 'pending_deletion', 'scheduled', now() + interval '14 days');  -- T deactivated

SELECT is((SELECT last_message_at = created_at FROM public.conversations WHERE id = pg_temp.g('g4')), true,
  'a group''s shared conversations.last_message_at does not move with messages');

SELECT pg_temp.login(pg_temp.v('04'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT last_message_at FROM public.get_my_conversation_activity() WHERE conversation_id = pg_temp.g('g4')),
          (SELECT created_at FROM public.messages WHERE id = pg_temp.mid('01')),
  'blocked and deactivated senders do not move the viewer''s last-message time (ordering)');
SELECT is((SELECT unread_count FROM public.get_my_conversation_activity() WHERE conversation_id = pg_temp.g('g4')), 1,
  '…nor the unread count (only R''s message counts)');
SELECT is((SELECT count(*)::int FROM public.messages WHERE conversation_id = pg_temp.g('g4')), 1,
  '…and previews (the visible messages) show only R''s message');
SELECT is((SELECT read_through FROM public.get_group_members(pg_temp.g('g4')) WHERE user_id = pg_temp.v('02')),
          (SELECT created_at FROM public.messages WHERE id = pg_temp.mid('01')),
  'another member''s read position is clamped to a message the viewer can see (no hidden timestamps)');
SELECT is((SELECT count(*)::int FROM public.get_group_members(pg_temp.g('g4'))), 3,
  'the roster leaves out the deactivated member');
SELECT is((SELECT count(*)::int FROM public.conversation_participants WHERE conversation_id = pg_temp.g('g4') AND user_id <> pg_temp.v('04')), 0,
  'other members'' raw read markers / inbox flags are not readable through the table');
SELECT is((SELECT string_agg(actor_id::text, ',') FROM public.notifications WHERE type = 'message' AND conversation_id = pg_temp.g('g4')),
          pg_temp.v('01')::text,
  'notification count: only the visible sender''s message is counted');
RESET ROLE;

SELECT pg_temp.login(pg_temp.v('01'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT last_message_at || '|' || unread_count FROM public.get_my_conversation_activity() WHERE conversation_id = pg_temp.g('g4')),
          (SELECT created_at FROM public.messages WHERE id = pg_temp.mid('03')) || '|2',
  'R: the deactivated member''s later message is not counted; S''s two are');
RESET ROLE;
SELECT pg_temp.logout();
INSERT INTO public.account_suspensions (user_id, reason_code) VALUES (pg_temp.v('02'), 'spam');  -- S suspended
SELECT pg_temp.login(pg_temp.v('01'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT last_message_at || '|' || unread_count FROM public.get_my_conversation_activity() WHERE conversation_id = pg_temp.g('g4')),
          (SELECT created_at FROM public.messages WHERE id = pg_temp.mid('01')) || '|0',
  'a suspended sender''s messages leave the viewer''s ordering and unread count');
SELECT is((SELECT count(*)::int FROM public.notifications WHERE type = 'message' AND conversation_id = pg_temp.g('g4')), 0,
  'and their message notifications are hidden');
INSERT INTO public.messages (id, conversation_id, sender_id, body) VALUES (pg_temp.mid('05'), pg_temp.g('g4'), pg_temp.v('01'), 'r2');
RESET ROLE;
SELECT ok((SELECT hidden_at IS NULL FROM public.conversation_participants WHERE conversation_id = pg_temp.g('g4') AND user_id = pg_temp.v('04')),
  'a message the member CAN see still brings the group back (normal behaviour)');
SELECT pg_temp.login(pg_temp.v('04'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT unread_count FROM public.get_my_conversation_activity() WHERE conversation_id = pg_temp.g('g4')), 2,
  'normal unread behaviour for visible messages (r1, r2)');
UPDATE public.conversation_participants SET last_read_at = (SELECT created_at FROM public.messages WHERE id = pg_temp.mid('05'))
WHERE conversation_id = pg_temp.g('g4') AND user_id = pg_temp.v('04');
SELECT is((SELECT unread_count FROM public.get_my_conversation_activity() WHERE conversation_id = pg_temp.g('g4')), 0,
  'reading clears it');
RESET ROLE;
SELECT pg_temp.login(pg_temp.v('01'));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.remove_group_member(pg_temp.g('g4'), pg_temp.v('04')) $$, 'R removes V');
INSERT INTO public.messages (conversation_id, sender_id, body) VALUES (pg_temp.g('g4'), pg_temp.v('01'), 'r3 after V left');
RESET ROLE;
SELECT pg_temp.login(pg_temp.v('04'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.get_my_conversation_activity() WHERE conversation_id = pg_temp.g('g4')), 0,
  'a removed member gets no activity (time, unread) for the group');
SELECT throws_ok($$ SELECT * FROM public.get_group_members(pg_temp.g('g4')) $$, '42501', 'not_group_member', 'nor its roster');
SELECT is((SELECT count(*)::int FROM public.notifications WHERE conversation_id = pg_temp.g('g4')), 0, 'nor any notification from it');
RESET ROLE;

-- ══ M2.1.1: admin continuity ═════════════════════════════════════════
-- g5: W1 (creator) with W2, W3, W4, who joined in that order.
SELECT pg_temp.login(pg_temp.v('05'));
SET LOCAL ROLE authenticated;
SELECT set_config('gm.g5', public.create_group_conversation(ARRAY[pg_temp.v('06'), pg_temp.v('07'), pg_temp.v('08')], 'Admins')::text, true);
SELECT lives_ok($$ SELECT public.set_group_member_role(pg_temp.g('g5'), pg_temp.v('06'), 'admin') $$, 'W1 makes W2 a second admin');
RESET ROLE;
CREATE FUNCTION pg_temp.roles5() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(role, ',' ORDER BY joined_at) FROM public.conversation_participants WHERE conversation_id = pg_temp.g('g5') $$;
SELECT pg_temp.logout();
INSERT INTO public.account_suspensions (user_id, reason_code) VALUES (pg_temp.v('06'), 'spam');  -- W2 suspended
SELECT is(pg_temp.roles5(), 'admin,member,member,member',
  'multiple admins: a suspended co-admin is demoted; the other admin keeps it; nobody else is promoted');
INSERT INTO public.account_suspensions (user_id, reason_code) VALUES (pg_temp.v('05'), 'spam');  -- W1 suspended
SELECT is(pg_temp.roles5(), 'member,member,admin,member',
  'sole admin suspended: the longest-standing ELIGIBLE member (W3, skipping suspended W2) succeeds at once');

SELECT pg_temp.login(pg_temp.v('05'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.rename_group(pg_temp.g('g5'), 'mine again') $$, '42501', 'account_suspended',
  'a suspended (former) admin cannot act');
RESET ROLE;
SELECT pg_temp.login(pg_temp.v('08'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.rename_group(pg_temp.g('g5'), 'W4') $$, '42501', 'not_group_admin', 'W4 (member) cannot act');
SELECT throws_ok($$ UPDATE public.conversation_participants SET role = 'admin' WHERE conversation_id = pg_temp.g('g5') AND user_id = pg_temp.v('08') $$,
  '42501', NULL, 'W4 cannot take admin with a direct write');
RESET ROLE;
SELECT pg_temp.login(pg_temp.v('07'));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.rename_group(pg_temp.g('g5'), 'W3 runs it') $$, 'the successor can manage the group');
SELECT throws_ok($$ SELECT public.set_group_member_role(pg_temp.g('g5'), pg_temp.v('06'), 'admin') $$, '42501', 'group_member_unavailable',
  'a suspended member cannot be made admin');
SELECT throws_ok($$ SELECT public.set_group_member_role(pg_temp.g('g5'), pg_temp.v('07'), 'member') $$, '22023', 'last_group_admin',
  'the last ELIGIBLE admin cannot step down');
SELECT is((SELECT string_agg(role, ',' ORDER BY joined_at) FROM public.get_group_members(pg_temp.g('g5'))), 'admin,member',
  'the roster shows only eligible members, with W3 as admin');
RESET ROLE;

-- Backstop: stored roles that missed the eager step (simulated).
SELECT pg_temp.logout();
UPDATE public.conversation_participants SET role = 'member' WHERE conversation_id = pg_temp.g('g5') AND user_id = pg_temp.v('07');
UPDATE public.conversation_participants SET role = 'admin' WHERE conversation_id = pg_temp.g('g5') AND user_id = pg_temp.v('06');
SELECT pg_temp.login(pg_temp.v('08'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.rename_group(pg_temp.g('g5'), 'W4') $$, '42501', 'not_group_admin',
  'backstop: with no eligible admin, only the longest-standing eligible member may act — not W4');
RESET ROLE;
SELECT pg_temp.login(pg_temp.v('07'));
SET LOCAL ROLE authenticated;
SELECT is((SELECT role FROM public.get_group_members(pg_temp.g('g5')) WHERE user_id = pg_temp.v('07')), 'admin',
  'backstop: the roster shows W3 as the effective admin');
SELECT lives_ok($$ SELECT public.rename_group(pg_temp.g('g5'), 'W3 again') $$, 'backstop: W3 can act');
RESET ROLE;
SELECT is(pg_temp.roles5(), 'member,member,admin,member', 'backstop: the first action repairs the stored roles (suspended W2 demoted)');

-- Restoration does not hand admin back.
UPDATE public.account_suspensions SET lifted_at = now(), lift_reason = 'appeal_granted' WHERE user_id = pg_temp.v('05');
SELECT is(pg_temp.roles5(), 'member,member,admin,member', 'lifting W1''s suspension leaves W1 a member');
SELECT pg_temp.login(pg_temp.v('05'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.rename_group(pg_temp.g('g5'), 'W1') $$, '42501', 'not_group_admin',
  'a restored former admin does not get admin back automatically');
SELECT lives_ok($$ SELECT public.leave_group(pg_temp.g('g5')) $$, 'W1 leaves');
RESET ROLE;

-- A deactivated (deletion requested) admin is succeeded the same way.
SELECT pg_temp.logout();
INSERT INTO public.account_lifecycle (user_id, state, mode, scheduled_for)
VALUES (pg_temp.v('07'), 'pending_deletion', 'scheduled', now() + interval '14 days');  -- W3 deactivated
SELECT is((SELECT string_agg(user_id::text, ',') FROM public.conversation_participants WHERE conversation_id = pg_temp.g('g5') AND role = 'admin'),
  pg_temp.v('08')::text, 'a deactivated admin is succeeded by the longest-standing eligible member (W4)');

-- Below three members, then only ineligible members.
SELECT pg_temp.login(pg_temp.v('08'));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.remove_group_member(pg_temp.g('g5'), pg_temp.v('06')) $$, 'W4 removes suspended W2');
INSERT INTO public.messages (conversation_id, sender_id, body) VALUES (pg_temp.g('g5'), pg_temp.v('08'), 'just two of us');
SELECT pass('a group that falls below three members keeps working');
SELECT lives_ok($$ SELECT public.leave_group(pg_temp.g('g5')) $$, 'W4 leaves; only deactivated W3 remains');
RESET ROLE;
SELECT is((SELECT count(*)::int || '|' || count(*) FILTER (WHERE role = 'admin') FROM public.conversation_participants
           WHERE conversation_id = pg_temp.g('g5')), '1|0',
  'with nobody eligible the group stays (W3 is still a member) and nobody holds admin');
-- W3 cancels deletion, then deletes the account outright: the last member's
-- deletion removes the group.
DELETE FROM public.account_lifecycle WHERE user_id = pg_temp.v('07');
DELETE FROM auth.users WHERE id = pg_temp.v('07');
SELECT is((SELECT count(*)::int FROM public.conversations WHERE id = pg_temp.g('g5')) + (SELECT count(*)::int FROM public.messages WHERE conversation_id = pg_temp.g('g5')),
  0, 'deleting the last member''s account deletes the group and its messages');

-- Account deletion of an admin with others left: real cascade.
SELECT pg_temp.login(pg_temp.v('09'));
SET LOCAL ROLE authenticated;
SELECT set_config('gm.g6', public.create_group_conversation(ARRAY[pg_temp.v('0a'), pg_temp.v('0b')], NULL)::text, true);
RESET ROLE;
SELECT pg_temp.logout();
DELETE FROM auth.users WHERE id = pg_temp.v('09');
SELECT is((SELECT user_id FROM public.conversation_participants WHERE conversation_id = pg_temp.g('g6') AND role = 'admin'), pg_temp.v('0a'),
  'deleting the admin''s account hands admin to the longest-standing member');

-- ── Limits ────────────────────────────────────────────────────────────
SELECT pg_temp.logout();
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT ('00000000-0000-4000-8000-00009b0000' || lpad(to_hex(i), 2, '0'))::uuid, 'gm-bulk-' || i || '@example.invalid',
       json_build_object('username', 'gm_bulk_' || i)::jsonb
FROM generate_series(1, 32) i;
SELECT pg_temp.login(pg_temp.u('06'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.create_group_conversation(
                      (SELECT array_agg(('00000000-0000-4000-8000-00009b0000' || lpad(to_hex(i), 2, '0'))::uuid) FROM generate_series(1, 32) i), NULL) $$,
  '22023', 'group_invalid_member_count', 'at most 32 people');
SELECT set_config('gm.g3', public.create_group_conversation(
  (SELECT array_agg(('00000000-0000-4000-8000-00009b0000' || lpad(to_hex(i), 2, '0'))::uuid) FROM generate_series(1, 31) i), NULL)::text, true);
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g('g3'), ARRAY['00000000-0000-4000-8000-00009b000020'::uuid]) $$,
  '54000', 'group_full', 'a full group takes nobody else');
RESET ROLE;
SELECT pg_temp.logout();
INSERT INTO public.conversations (kind, created_by)
SELECT 'group', pg_temp.u('05') FROM generate_series(1, 10);
SELECT pg_temp.login(pg_temp.u('05'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.create_group_conversation(ARRAY[pg_temp.u('04'), pg_temp.u('06')], NULL) $$,
  '54000', 'group_rate_limited', 'at most 10 new groups per day');
RESET ROLE;

-- ── Switch off again: create/add refused, exit still works ────────────
SELECT pg_temp.logout();
UPDATE private.group_messaging_config SET enabled = false WHERE id;
SELECT pg_temp.login(pg_temp.u('06'));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.add_group_members(pg_temp.g('g3'), ARRAY[pg_temp.u('04')]) $$,
  '42501', 'group_messaging_disabled', 'switch off: nobody can add people');
SELECT lives_ok($$ SELECT public.remove_group_member(pg_temp.g('g3'), '00000000-0000-4000-8000-00009b000001') $$,
  'switch off: admins can still remove people');
RESET ROLE;
SELECT pg_temp.login('00000000-0000-4000-8000-00009b000002');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT public.leave_group(pg_temp.g('g3')) $$, 'switch off: members can still leave');
RESET ROLE;
SELECT pg_temp.logout();

SELECT * FROM finish();
ROLLBACK;

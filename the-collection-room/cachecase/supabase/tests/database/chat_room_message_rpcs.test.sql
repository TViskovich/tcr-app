-- pgTAP test for 20261213130000_chat_room_message_rpcs.sql (CR2B: send, list
-- and author-delete RPCs, rate limits, slow mode, retries, badges).
-- Run against the LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back, so every row
-- inserted here shares one created_at (now()). That is the identical-timestamp
-- case for pagination.
-- True concurrency (parallel retries, parallel sends against the rate limit)
-- cannot happen inside one transaction. It is covered by the API test run
-- against PostgREST.
--
-- Deferred to CR2C: reporting and moderating room messages, sanction and
-- role administration, account export.

BEGIN;
SELECT plan(116);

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
CREATE FUNCTION pg_temp.u(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c4b000' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.r(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c4b100' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.n(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c4b2' || lpad(p_n::text, 4, '0'))::uuid;
$$;
-- Send as a user; returns the message id.
CREATE FUNCTION pg_temp.send(p_user uuid, p_room uuid, p_body text, p_nonce uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid;
BEGIN
  PERFORM pg_temp.login(p_user);
  SELECT s.id INTO v FROM public.send_chat_room_message(p_room, p_body, p_nonce) s;
  RETURN v;
END;
$$;
-- Send and return the error, or 'ok'.
CREATE FUNCTION pg_temp.try_send(p_user uuid, p_room uuid, p_body text, p_nonce uuid) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.send(p_user, p_room, p_body, p_nonce);
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ' ' || SQLERRM;
END;
$$;
-- A fixture message's id by its nonce. Signed-in callers cannot read
-- client_nonce (20261214120000), so the lookup runs as the test's owner.
CREATE FUNCTION pg_temp.mid(p_nonce uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT id FROM public.chat_room_messages WHERE client_nonce = p_nonce;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid), pg_temp.logout(), pg_temp.u(int), pg_temp.r(int), pg_temp.n(int),
  pg_temp.send(uuid, uuid, text, uuid), pg_temp.try_send(uuid, uuid, text, uuid), pg_temp.mid(uuid) TO authenticated, anon;

-- ── 1. Shape and privileges ─────────────────────────────────────────────
SELECT ok((SELECT prosecdef AND proconfig = ARRAY['search_path=""'] AND pg_get_userbyid(proowner) = 'postgres'
           FROM pg_proc WHERE oid = 'public.send_chat_room_message(uuid,text,uuid)'::regprocedure),
  'send is SECURITY DEFINER, owned by postgres, with a pinned search_path');
SELECT ok((SELECT prosecdef AND proconfig = ARRAY['search_path=""'] AND pg_get_userbyid(proowner) = 'postgres'
           FROM pg_proc WHERE oid = 'public.delete_my_chat_room_message(uuid)'::regprocedure),
  'delete is SECURITY DEFINER, owned by postgres, with a pinned search_path');
SELECT ok((SELECT NOT prosecdef AND proconfig = ARRAY['search_path=""']
           FROM pg_proc WHERE oid = 'public.list_chat_room_messages(uuid,timestamptz,uuid,integer)'::regprocedure),
  'list runs as the caller (SECURITY INVOKER) with a pinned search_path');
SELECT is((SELECT count(*)::int FROM unnest(ARRAY['public.send_chat_room_message(uuid,text,uuid)',
             'public.list_chat_room_messages(uuid,timestamptz,uuid,integer)', 'public.delete_my_chat_room_message(uuid)',
             'private.chat_room_staff_badges(uuid)', 'private.chat_require_active_caller()']::regprocedure[]) f
           WHERE has_function_privilege('anon', f, 'EXECUTE')), 0, 'signed-out callers can run none of the chat RPCs');
SELECT is((SELECT count(*)::int FROM unnest(ARRAY['public.send_chat_room_message(uuid,text,uuid)',
             'public.list_chat_room_messages(uuid,timestamptz,uuid,integer)', 'public.delete_my_chat_room_message(uuid)']::regprocedure[]) f
           WHERE has_function_privilege('authenticated', f, 'EXECUTE')), 3, 'signed-in collectors can run the three RPCs');
SELECT ok(NOT has_function_privilege('authenticated', 'private.chat_require_active_caller()', 'EXECUTE'),
  'the caller check is server-only');
SELECT ok((SELECT prosecdef AND proconfig = ARRAY['search_path=""'] FROM pg_proc WHERE oid = 'private.chat_room_staff_badges(uuid)'::regprocedure),
  'the badge helper is SECURITY DEFINER with a pinned search_path');
SELECT is((SELECT count(*)::int FROM pg_proc WHERE proname = 'send_chat_room_message'), 1,
  'there is exactly one send signature, and it takes no sender');
SELECT ok(NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname IN ('send_chat_room_message', 'list_chat_room_messages', 'delete_my_chat_room_message')
                      AND pg_get_function_arguments(oid) ILIKE '%sender%'), 'no chat RPC accepts a sender argument');
SELECT ok(NOT has_table_privilege('authenticated', 'public.chat_room_messages', 'INSERT')
      AND NOT has_table_privilege('authenticated', 'public.chat_room_messages', 'UPDATE')
      AND NOT has_table_privilege('authenticated', 'public.chat_room_members', 'INSERT'),
  'CR2A direct-write restrictions are unchanged');

-- ── 2. Fixtures ─────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT pg_temp.u(n), 'cr2b-' || n || '@example.invalid', json_build_object('username', 'cr2b_user_' || n)::jsonb
  FROM generate_series(1, 20) n;
-- 1 A · 2 B (blocked by A) · 3 C · 4 S suspended · 5 D pending deletion · 6 M muted · 7 X banned
-- 8 O room owner · 9 Q room moderator · 10 G global admin, no room role · 11 R members-only member
-- 12 E deletes then hits the limit · 13 H hourly limit · 14 W 30 s window expiry · 15 V slow mode
-- 16 P pagination author · 17 T rate-limit/retry · 18–20 spare
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.u(1), pg_temp.u(2));
CREATE TEMP TABLE official ON COMMIT DROP AS SELECT id FROM public.chat_rooms WHERE slug = 'cachecase';
GRANT SELECT ON official TO authenticated;
INSERT INTO public.admin_users (user_id) VALUES (pg_temp.u(10));

INSERT INTO public.chat_rooms (id, slug, name, access, status, is_listed, slow_mode_seconds) VALUES
  (pg_temp.r(1), 'cr2b-main',     'Main',     'open',    'active',    true, 0),
  (pg_temp.r(2), 'cr2b-members',  'Members',  'members', 'active',    true, 0),
  (pg_temp.r(3), 'cr2b-archived', 'Archived', 'open',    'archived',  true, 0),
  (pg_temp.r(4), 'cr2b-readonly', 'Readonly', 'open',    'read_only', true, 0),
  (pg_temp.r(5), 'cr2b-slow',     'Slow',     'open',    'active',    true, 60),
  (pg_temp.r(6), 'cr2b-second',   'Second',   'open',    'active',    true, 0),
  (pg_temp.r(7), 'cr2b-pages',    'Pages',    'open',    'active',    true, 0);
INSERT INTO public.chat_room_members (room_id, user_id, role) VALUES
  (pg_temp.r(1), pg_temp.u(8), 'owner'),
  (pg_temp.r(1), pg_temp.u(9), 'moderator'),
  (pg_temp.r(2), pg_temp.u(11), 'member');
INSERT INTO public.account_suspensions (user_id, reason_code) VALUES (pg_temp.u(4), 'spam');
INSERT INTO public.account_lifecycle (user_id, state, mode, requested_at, scheduled_for)
  VALUES (pg_temp.u(5), 'pending_deletion', 'scheduled', now(), now() + interval '30 days');
INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES
  (pg_temp.r(1), pg_temp.u(6), 'mute', 'cr2b fixture mute'),
  (pg_temp.r(1), pg_temp.u(7), 'ban',  'cr2b fixture ban');

SET LOCAL ROLE authenticated;

-- ── 3. Launch gate off ──────────────────────────────────────────────────
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), 'hello', pg_temp.n(1)), '42501 chat_room_unavailable',
  'gate off: sending is refused');
SELECT pg_temp.login(pg_temp.u(1));
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L)', pg_temp.r(1)), '42501', 'chat_room_unavailable',
  'gate off: listing is refused');

RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = true;
SET LOCAL ROLE authenticated;

-- ── 4. Successful send and membership ───────────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
CREATE TEMP TABLE sent ON COMMIT DROP AS
  SELECT * FROM public.send_chat_room_message(pg_temp.r(1), 'hello from A', pg_temp.n(1));
SELECT is((SELECT count(*)::int FROM sent), 1, 'send returns exactly one row');
SELECT ok((SELECT sender_id = pg_temp.u(1) AND room_id = pg_temp.r(1) AND body = 'hello from A' AND created_at = now()
                  AND sender_username = 'cr2b_user_1' AND sender_badge IS NULL FROM sent),
  'the row carries the caller as sender, the body, a server timestamp, the profile and no badge');
SELECT results_eq('SELECT role FROM public.chat_room_members WHERE room_id = ' || quote_literal(pg_temp.r(1)),
  ARRAY['member'], 'first send creates an ordinary membership');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE sender_id = pg_temp.u(1)), 1, 'one row is stored');

-- Same columns, same order, from send and list.
SELECT is((SELECT array_agg(a.attname ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid = 'pg_temp.sent'::regclass AND a.attnum > 0),
          ARRAY['id','room_id','sender_id','body','created_at','sender_username','sender_display_name','sender_avatar_url','sender_badge']::name[],
  'send returns the documented response shape');
SELECT results_eq(format('SELECT id, sender_id, body, sender_badge FROM public.list_chat_room_messages(%L)', pg_temp.r(1)),
  'SELECT id, sender_id, body, sender_badge FROM sent', 'list returns the same message in the same shape');

-- ── 5. Retries and nonce conflicts ──────────────────────────────────────
SELECT is(pg_temp.send(pg_temp.u(1), pg_temp.r(1), 'hello from A', pg_temp.n(1)), (SELECT id FROM sent),
  'an identical retry returns the original message');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE sender_id = pg_temp.u(1)), 1, '…without inserting another row');
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), 'something else', pg_temp.n(1)), '23505 chat_nonce_conflict',
  'reusing a nonce with different content is refused');
SELECT isnt(pg_temp.send(pg_temp.u(1), pg_temp.r(6), 'hello from A', pg_temp.n(1)), (SELECT id FROM sent),
  'the same nonce in another room is a new message, never the original');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE sender_id = pg_temp.u(1)), 2, '…stored in that room');

-- ── 6. Invalid input ────────────────────────────────────────────────────
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), NULL, pg_temp.n(2)), '22023 chat_message_empty', 'a NULL body is refused');
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), '', pg_temp.n(3)), '22023 chat_message_empty', 'an empty body is refused');
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), E' \n\t ', pg_temp.n(4)), '22023 chat_message_empty', 'a whitespace body is refused');
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), U&'\00A0\200B\3000', pg_temp.n(5)), '22023 chat_message_empty',
  'a body of Unicode spaces and zero-width characters is refused');
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), repeat('x', 2001), pg_temp.n(6)), '22023 chat_message_too_long',
  'a 2001-character body is refused');
SELECT is(pg_temp.try_send(pg_temp.u(1), NULL, 'x', pg_temp.n(7)), '22023 invalid_argument', 'a missing room is refused');
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), 'x', NULL), '22023 invalid_argument', 'a missing nonce is refused');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE sender_id = pg_temp.u(1)), 2, 'refused sends store nothing');
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), repeat('x', 2000), pg_temp.n(8)), 'ok', 'a 2000-character body is accepted');

SELECT pg_temp.logout();
SELECT throws_ok(format('SELECT * FROM public.send_chat_room_message(%L, %L, %L)', pg_temp.r(1), 'x', pg_temp.n(9)),
  '42501', 'not_authenticated', 'an authenticated role with no user cannot send');
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L)', pg_temp.r(1)),
  '42501', 'not_authenticated', '…or list');
SELECT throws_ok(format('SELECT * FROM public.delete_my_chat_room_message(%L)', (SELECT id FROM sent)),
  '42501', 'not_authenticated', '…or delete');

-- ── 7. Room status and access ───────────────────────────────────────────
SELECT is(pg_temp.try_send(pg_temp.u(3), pg_temp.r(3), 'x', pg_temp.n(10)), '42501 chat_room_unavailable', 'archived rooms refuse sends');
SELECT is(pg_temp.try_send(pg_temp.u(3), pg_temp.r(4), 'x', pg_temp.n(11)), '42501 chat_room_read_only', 'read-only rooms refuse sends');
SELECT is(pg_temp.try_send(pg_temp.u(3), (SELECT id FROM official), 'x', pg_temp.n(12)),
  '42501 chat_room_unavailable', 'the unlisted official room refuses sends');
SELECT is(pg_temp.try_send(pg_temp.u(3), gen_random_uuid(), 'x', pg_temp.n(13)), '42501 chat_room_unavailable', 'an unknown room refuses sends');
SELECT is(pg_temp.try_send(pg_temp.u(3), pg_temp.r(2), 'x', pg_temp.n(14)), '42501 chat_room_unavailable',
  'a non-member cannot send to a members-only room');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.chat_room_members WHERE user_id = pg_temp.u(3)), 0,
  '…and refused sends create no membership');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_send(pg_temp.u(11), pg_temp.r(2), 'members only', pg_temp.n(15)), 'ok', 'a member can send to a members-only room');
SELECT pg_temp.login(pg_temp.u(3));
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L)', pg_temp.r(3)), '42501', 'chat_room_unavailable',
  'archived rooms cannot be listed');
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L)', pg_temp.r(2)), '42501', 'chat_room_unavailable',
  'a non-member cannot list a members-only room');
SELECT lives_ok(format('SELECT * FROM public.list_chat_room_messages(%L)', pg_temp.r(4)), 'read-only rooms can be listed');

-- ── 8. Account restrictions, bans and mutes ─────────────────────────────
SELECT is(pg_temp.try_send(pg_temp.u(4), pg_temp.r(1), 'x', pg_temp.n(16)), '42501 account_suspended', 'a suspended collector cannot send');
SELECT is(pg_temp.try_send(pg_temp.u(5), pg_temp.r(1), 'x', pg_temp.n(17)), '42501 account_inactive', 'a collector pending deletion cannot send');
SELECT is(pg_temp.try_send(pg_temp.u(6), pg_temp.r(1), 'x', pg_temp.n(18)), '42501 chat_muted', 'a muted collector cannot send');
SELECT is(pg_temp.try_send(pg_temp.u(7), pg_temp.r(1), 'x', pg_temp.n(19)), '42501 chat_room_unavailable', 'a banned collector cannot send');
SELECT is(pg_temp.try_send(pg_temp.u(7), pg_temp.r(6), 'elsewhere', pg_temp.n(20)), 'ok', '…but the ban is limited to its room');
SELECT pg_temp.login(pg_temp.u(6));
SELECT lives_ok(format('SELECT * FROM public.list_chat_room_messages(%L)', pg_temp.r(1)), 'a muted collector can still list');
SELECT pg_temp.login(pg_temp.u(7));
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L)', pg_temp.r(1)), '42501', 'chat_room_unavailable',
  'a banned collector cannot list');
SELECT pg_temp.login(pg_temp.u(4));
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L)', pg_temp.r(1)), '42501', 'chat_room_unavailable',
  'a suspended collector cannot list');
SELECT pg_temp.login(pg_temp.u(5));
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L)', pg_temp.r(1)), '42501', 'chat_room_unavailable',
  'a collector pending deletion cannot list');

-- A retry from someone who has since lost access exposes nothing.
SELECT is(pg_temp.try_send(pg_temp.u(18), pg_temp.r(1), 'before the ban', pg_temp.n(21)), 'ok', 'a collector sends');
RESET ROLE;
INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES (pg_temp.r(1), pg_temp.u(18), 'ban', 'cr2b later ban');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_send(pg_temp.u(18), pg_temp.r(1), 'before the ban', pg_temp.n(21)), '42501 chat_room_unavailable',
  'once banned, their identical retry is refused instead of returning the message');
-- A retry from someone since muted returns the original (they can still read it).
SELECT is(pg_temp.try_send(pg_temp.u(19), pg_temp.r(1), 'before the mute', pg_temp.n(22)), 'ok', 'another collector sends');
RESET ROLE;
INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES (pg_temp.r(1), pg_temp.u(19), 'mute', 'cr2b later mute');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_send(pg_temp.u(19), pg_temp.r(1), 'before the mute', pg_temp.n(22)), 'ok',
  'once muted, their identical retry returns the original');
SELECT is(pg_temp.try_send(pg_temp.u(19), pg_temp.r(1), 'after the mute', pg_temp.n(23)), '42501 chat_muted', '…but a new message is refused');

-- ── 9. Blocking ─────────────────────────────────────────────────────────
SELECT is(pg_temp.try_send(pg_temp.u(2), pg_temp.r(1), 'from B', pg_temp.n(24)), 'ok', 'B, blocked by A, can still send');
SELECT pg_temp.login(pg_temp.u(1));
SELECT ok(NOT EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.r(1)) WHERE sender_id = pg_temp.u(2)), 'A does not see B');
SELECT pg_temp.login(pg_temp.u(2));
SELECT ok(NOT EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.r(1)) WHERE sender_id = pg_temp.u(1)), 'B does not see A');
SELECT pg_temp.login(pg_temp.u(3));
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.r(1)) WHERE sender_id IN (pg_temp.u(1), pg_temp.u(2))), 3,
  'C sees both A (two messages) and B');

-- ── 10. Badges ──────────────────────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(8));
SELECT is((SELECT sender_badge FROM public.send_chat_room_message(pg_temp.r(1), 'from the owner', pg_temp.n(25))), 'admin',
  'a room owner''s message carries the admin badge');
SELECT pg_temp.login(pg_temp.u(9));
SELECT is((SELECT sender_badge FROM public.send_chat_room_message(pg_temp.r(1), 'from the moderator', pg_temp.n(26))), 'moderator',
  'a room moderator''s message carries the moderator badge');
SELECT pg_temp.login(pg_temp.u(10));
SELECT is((SELECT sender_badge FROM public.send_chat_room_message(pg_temp.r(1), 'from a global admin', pg_temp.n(27))), NULL,
  'a global admin with no room role gets no badge');
SELECT pg_temp.login(pg_temp.u(3));
SELECT results_eq(format('SELECT sender_badge FROM public.list_chat_room_messages(%L) WHERE sender_id IN (%L, %L, %L) ORDER BY sender_badge NULLS LAST',
                         pg_temp.r(1), pg_temp.u(8), pg_temp.u(9), pg_temp.u(10)),
  $$VALUES ('admin'::text), ('moderator'::text), (NULL::text)$$, 'list derives the same badges from room roles only');
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.r(6)) WHERE sender_badge IS NOT NULL), 0,
  'room roles do not carry over to other rooms');
RESET ROLE;
SELECT results_eq(format('SELECT role FROM public.chat_room_members WHERE room_id = %L AND user_id IN (%L, %L) ORDER BY role', pg_temp.r(1), pg_temp.u(8), pg_temp.u(9)),
  ARRAY['moderator', 'owner'], 'sending never changes an existing role');
SELECT is((SELECT role FROM public.chat_room_members WHERE room_id = pg_temp.r(1) AND user_id = pg_temp.u(10)), 'member',
  'a global admin joins as an ordinary member');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(7));
SELECT is((SELECT count(*)::int FROM private.chat_room_staff_badges(pg_temp.r(1))), 0,
  'the badge helper reveals no roles in a room the caller cannot read');
SELECT pg_temp.login(pg_temp.u(3));
SELECT is((SELECT count(*)::int FROM private.chat_room_staff_badges(pg_temp.r(1))), 2,
  '…and only owners and moderators where they can');

-- ── 11. Rate limits ─────────────────────────────────────────────────────
CREATE FUNCTION pg_temp.send_many(p_user uuid, p_room uuid, p_count int, p_nonce_base int) RETURNS int LANGUAGE plpgsql AS $$
DECLARE ok int := 0;
BEGIN
  FOR i IN 1..p_count LOOP
    IF pg_temp.try_send(p_user, p_room, 'burst ' || i, pg_temp.n(p_nonce_base + i)) = 'ok' THEN ok := ok + 1; END IF;
  END LOOP;
  RETURN ok;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.send_many(uuid, uuid, int, int) TO authenticated;

SELECT is(pg_temp.send_many(pg_temp.u(17), pg_temp.r(6), 8, 1000), 8, 'eight messages in 30 seconds are accepted');
SELECT is(pg_temp.try_send(pg_temp.u(17), pg_temp.r(1), 'ninth', pg_temp.n(1100)), '54000 rate_limited',
  'the ninth within 30 seconds is refused, in any room');
SELECT is(pg_temp.try_send(pg_temp.u(17), pg_temp.r(6), 'burst 1', pg_temp.n(1001)), 'ok',
  'an identical retry still succeeds while rate-limited (it uses no capacity)');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE sender_id = pg_temp.u(17)), 8, '…and stores nothing');
SET LOCAL ROLE authenticated;

-- Deleting messages does not give capacity back.
SELECT is(pg_temp.send_many(pg_temp.u(12), pg_temp.r(6), 8, 1200), 8, 'E sends eight');
SELECT pg_temp.login(pg_temp.u(12));
SELECT is((SELECT count(*)::int FROM public.chat_room_messages m, public.delete_my_chat_room_message(m.id) d
           WHERE m.sender_id = pg_temp.u(12) AND m.id IN (pg_temp.mid(pg_temp.n(1201)), pg_temp.mid(pg_temp.n(1202)), pg_temp.mid(pg_temp.n(1203)))), 3,
  'E deletes three of them');
SELECT is(pg_temp.try_send(pg_temp.u(12), pg_temp.r(6), 'after deleting', pg_temp.n(1300)), '54000 rate_limited',
  'deleted messages still count towards the limit');

-- Rolling windows, with rows placed in the past (the integrity trigger stamps
-- now(), so it is paused for these fixture rows only).
RESET ROLE;
ALTER TABLE public.chat_room_messages DISABLE TRIGGER chat_room_message_integrity;
INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce, created_at)
SELECT pg_temp.r(6), pg_temp.u(14), 'old ' || i, gen_random_uuid(), now() - make_interval(secs => 31 + i) FROM generate_series(1, 8) i;
INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce, created_at)
SELECT pg_temp.r(6), pg_temp.u(13), 'hour ' || i, gen_random_uuid(), now() - make_interval(secs => 40 + i * 25) FROM generate_series(1, 119) i;
INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce, created_at)
SELECT pg_temp.r(6), pg_temp.u(13), 'older ' || i, gen_random_uuid(), now() - interval '61 minutes' - make_interval(secs => i) FROM generate_series(1, 50) i;
ALTER TABLE public.chat_room_messages ENABLE TRIGGER chat_room_message_integrity;
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_send(pg_temp.u(14), pg_temp.r(6), 'window has passed', pg_temp.n(1400)), 'ok',
  'messages older than 30 seconds no longer count towards the burst limit');
SELECT is(pg_temp.try_send(pg_temp.u(13), pg_temp.r(6), 'the 120th this hour', pg_temp.n(1500)), 'ok',
  'the 120th message in an hour is accepted (older ones do not count)');
SELECT is(pg_temp.try_send(pg_temp.u(13), pg_temp.r(6), 'the 121st', pg_temp.n(1501)), '54000 rate_limited',
  'the 121st within an hour is refused');

-- ── 12. Slow mode ───────────────────────────────────────────────────────
SELECT is((SELECT column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'chat_rooms'
             AND column_name = 'slow_mode_seconds'), '0', 'slow mode is off by default');
SELECT is(pg_temp.try_send(pg_temp.u(15), pg_temp.r(5), 'first', pg_temp.n(1600)), 'ok', 'the first message in a slow room is accepted');
SELECT is(pg_temp.try_send(pg_temp.u(15), pg_temp.r(5), 'second', pg_temp.n(1601)), '54000 slow_mode',
  'a second one inside the slow-mode interval is refused');
SELECT is(pg_temp.try_send(pg_temp.u(15), pg_temp.r(5), 'first', pg_temp.n(1600)), 'ok', 'an identical retry is still returned');
SELECT is(pg_temp.try_send(pg_temp.u(15), pg_temp.r(6), 'other room', pg_temp.n(1602)), 'ok', 'slow mode applies to its own room only');
SELECT pg_temp.login(pg_temp.u(15));
SELECT ok((SELECT d.deleted_at IS NOT NULL FROM public.delete_my_chat_room_message(
             pg_temp.mid(pg_temp.n(1600))) d), 'V deletes the first message');
SELECT is(pg_temp.try_send(pg_temp.u(15), pg_temp.r(5), 'second', pg_temp.n(1603)), '54000 slow_mode',
  'deleting it does not lift slow mode');
SELECT is(pg_temp.try_send(pg_temp.u(3), pg_temp.r(5), 'someone else', pg_temp.n(1604)), 'ok', 'slow mode is per collector');

-- ── 13. Pagination ──────────────────────────────────────────────────────
RESET ROLE;
-- Seven messages with one identical timestamp, then three older ones (two of
-- them sharing a timestamp).
INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce)
SELECT pg_temp.r(7), pg_temp.u(16), 'same time ' || i, gen_random_uuid() FROM generate_series(1, 7) i;
ALTER TABLE public.chat_room_messages DISABLE TRIGGER chat_room_message_integrity;
INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce, created_at) VALUES
  (pg_temp.r(7), pg_temp.u(16), 'older a', gen_random_uuid(), now() - interval '1 minute'),
  (pg_temp.r(7), pg_temp.u(16), 'older b', gen_random_uuid(), now() - interval '2 minutes'),
  (pg_temp.r(7), pg_temp.u(16), 'older c', gen_random_uuid(), now() - interval '2 minutes');
ALTER TABLE public.chat_room_messages ENABLE TRIGGER chat_room_message_integrity;
CREATE TEMP TABLE expected_order ON COMMIT DROP AS
  SELECT array_agg(id ORDER BY created_at DESC, id DESC) AS ids FROM public.chat_room_messages WHERE room_id = pg_temp.r(7);
GRANT SELECT ON expected_order TO authenticated;

CREATE FUNCTION pg_temp.page_all(p_room uuid, p_size int) RETURNS TABLE (ids uuid[], pages int) LANGUAGE plpgsql AS $$
DECLARE
  acc uuid[] := '{}';
  page uuid[];
  c_at timestamptz;
  c_id uuid;
  k int := 0;
BEGIN
  LOOP
    SELECT array_agg(l.id ORDER BY l.ordinality) INTO page
      FROM public.list_chat_room_messages(p_room, c_at, c_id, p_size) WITH ORDINALITY l;
    EXIT WHEN page IS NULL;
    k := k + 1;
    acc := acc || page;
    SELECT m.created_at, m.id INTO c_at, c_id FROM public.chat_room_messages m WHERE m.id = page[array_length(page, 1)];
    IF k > 50 THEN RAISE EXCEPTION 'pagination did not terminate'; END IF;
  END LOOP;
  RETURN QUERY SELECT acc, k;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.page_all(uuid, int) TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(3));
SELECT is((SELECT array_agg(l.id ORDER BY l.ordinality) FROM public.list_chat_room_messages(pg_temp.r(7), NULL, NULL, 100) WITH ORDINALITY l), (SELECT ids FROM expected_order),
  'one page lists newest first, ties broken by id');
SELECT is((SELECT ids FROM pg_temp.page_all(pg_temp.r(7), 3)), (SELECT ids FROM expected_order),
  'pages of 3 across identical timestamps return every message once, in order');
SELECT is((SELECT pages FROM pg_temp.page_all(pg_temp.r(7), 3)), 4, '…in four pages (3, 3, 3, 1)');
SELECT is((SELECT ids FROM pg_temp.page_all(pg_temp.r(7), 1)), (SELECT ids FROM expected_order), 'pages of 1 agree');
SELECT is((SELECT ids FROM pg_temp.page_all(pg_temp.r(7), 7)), (SELECT ids FROM expected_order),
  'a page boundary exactly at the end of the identical-timestamp run agrees');
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.r(7), now() - interval '2 minutes',
             (SELECT (array_agg(id ORDER BY id))[1] FROM public.chat_room_messages WHERE room_id = pg_temp.r(7) AND body LIKE 'older%' AND created_at = now() - interval '2 minutes'))), 0,
  'a cursor at the oldest message returns nothing');

RESET ROLE;
INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce)
SELECT pg_temp.r(7), pg_temp.u(16), 'filler ' || i, gen_random_uuid() FROM generate_series(1, 55) i;
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.r(7))), 50, 'the default page size is 50');
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.r(7), NULL, NULL, NULL)), 50, 'a NULL page size means 50');
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.r(7), NULL, NULL, 100)), 65, 'up to 100 can be requested');
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L, NULL, NULL, 101)', pg_temp.r(7)), '22023', 'invalid_argument',
  'more than 100 is refused');
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L, NULL, NULL, 0)', pg_temp.r(7)), '22023', 'invalid_argument',
  'a page size of 0 is refused');
SELECT throws_ok(format('SELECT * FROM public.list_chat_room_messages(%L, now(), NULL)', pg_temp.r(7)), '22023', 'invalid_argument',
  'half a cursor is refused');
SELECT throws_ok('SELECT * FROM public.list_chat_room_messages(NULL)', '22023', 'invalid_argument', 'a missing room is refused');

-- ── 14. Author deletion ─────────────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
CREATE TEMP TABLE deleted ON COMMIT DROP AS SELECT * FROM public.delete_my_chat_room_message((SELECT id FROM sent));
SELECT ok((SELECT id = (SELECT id FROM sent) AND deleted_at = now() FROM deleted), 'A deletes their own message');
RESET ROLE;
SELECT ok((SELECT body IS NULL AND deleted_by = pg_temp.u(1) AND deleted_at IS NOT NULL FROM public.chat_room_messages WHERE id = (SELECT id FROM sent)),
  'the body is cleared, the deletion recorded, and the row kept');
SET LOCAL ROLE authenticated;
SELECT ok(NOT EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.r(1)) WHERE id = (SELECT id FROM sent)),
  'the deleted message is no longer listed, even to its author');
SELECT is((SELECT d.deleted_at FROM public.delete_my_chat_room_message((SELECT id FROM sent)) d), (SELECT deleted_at FROM deleted),
  'deleting again is harmless and keeps the original time');
SELECT is(pg_temp.try_send(pg_temp.u(1), pg_temp.r(1), 'hello from A', pg_temp.n(1)), '23505 chat_nonce_conflict',
  'a retry cannot bring a deleted message back');
SELECT throws_ok(format('UPDATE public.chat_room_messages SET body = %L, deleted_at = NULL WHERE id = %L', 'restored', (SELECT id FROM sent)),
  '42501', NULL, 'nor can a direct update');
SELECT pg_temp.login(pg_temp.u(2));
SELECT throws_ok(format('SELECT * FROM public.delete_my_chat_room_message(%L)',
  pg_temp.mid(pg_temp.n(25))), 'P0002', 'chat_message_not_found',
  'B cannot delete the owner''s message');
SELECT throws_ok(format('SELECT * FROM public.delete_my_chat_room_message(%L)', gen_random_uuid()), 'P0002', 'chat_message_not_found',
  'an unknown message gives the same answer');
SELECT pg_temp.login(pg_temp.u(8));
SELECT throws_ok(format('SELECT * FROM public.delete_my_chat_room_message(%L)',
  pg_temp.mid(pg_temp.n(24))), 'P0002', 'chat_message_not_found',
  'a room owner cannot use author deletion on someone else''s message');
RESET ROLE;
SELECT ok((SELECT deleted_at IS NULL FROM public.chat_room_messages WHERE id = pg_temp.mid(pg_temp.n(24))), '…which stays intact');
INSERT INTO public.chat_room_messages (id, room_id, sender_id, body, client_nonce) VALUES
  ('00000000-0000-4000-8000-0000c4b3000a', pg_temp.r(1), pg_temp.u(7), 'X before the ban', gen_random_uuid()),
  ('00000000-0000-4000-8000-0000c4b3000b', pg_temp.r(1), pg_temp.u(4), 'S before suspension', gen_random_uuid());
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(7));
SELECT lives_ok($$SELECT * FROM public.delete_my_chat_room_message('00000000-0000-4000-8000-0000c4b3000a')$$,
  'a banned author can still delete their own message');
SELECT pg_temp.login(pg_temp.u(4));
SELECT throws_ok($$SELECT * FROM public.delete_my_chat_room_message('00000000-0000-4000-8000-0000c4b3000b')$$, '42501', 'account_suspended',
  'a suspended author cannot');
RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = false;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(9));
SELECT throws_ok(format('SELECT * FROM public.delete_my_chat_room_message(%L)',
  pg_temp.mid(pg_temp.n(26))), '42501', 'chat_room_unavailable',
  'with the gate off, deletion is unavailable too');

SELECT * FROM finish();
ROLLBACK;

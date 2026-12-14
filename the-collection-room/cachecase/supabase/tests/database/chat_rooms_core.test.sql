-- pgTAP test for 20261213120000_chat_rooms_core.sql (CR2A: chat room core
-- schema, access helpers, RLS, grants and shared guards).
-- Run against the LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back.
--
-- Deferred to later phases (they need RPCs that do not exist yet):
--   * sending, retry idempotency under concurrency, rate limits, slow mode,
--     author deletion of their own messages and pagination (CR2B RPCs);
--   * creating and lifting room mutes and bans, granting room roles (admin RPCs);
--   * reporting and moderating room messages (room_message target type);
--   * account export of room messages; Realtime.
-- Mutes and bans are enforced already: fixtures below insert them directly.
--
-- Cast: A ordinary · B blocked by A · C bystander · D pending deletion ·
-- S suspended · M muted · X banned · R member of the members-only room ·
-- E deleted at the end (cascade).

BEGIN;
SELECT plan(123);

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
  SELECT ('00000000-0000-4000-8000-0000c4a000' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.r(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c4a100' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.m(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c4a200' || lpad(p_n::text, 2, '0'))::uuid;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid), pg_temp.logout(), pg_temp.u(int), pg_temp.r(int), pg_temp.m(int)
  TO authenticated, anon, service_role;

-- ── 1. Shape ────────────────────────────────────────────────────────────
CREATE TEMP TABLE cr_tables (t regclass) ON COMMIT DROP;
INSERT INTO cr_tables VALUES ('public.chat_rooms'), ('public.chat_room_members'), ('public.chat_room_messages'),
                             ('public.chat_room_pins'), ('public.chat_room_sanctions');
GRANT SELECT ON cr_tables TO authenticated, anon;

SELECT is((SELECT count(*)::int FROM cr_tables t JOIN pg_class c ON c.oid = t.t WHERE c.relrowsecurity), 5,
  'RLS is enabled on all five chat tables');
SELECT is((SELECT count(*)::int FROM cr_tables t, unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
           WHERE has_table_privilege('anon', t.t, p)), 0, 'signed-out callers have no privilege on any chat table');
SELECT is((SELECT count(*)::int FROM cr_tables t, unnest(ARRAY['INSERT','UPDATE','DELETE','TRUNCATE']) p
           WHERE t.t <> 'public.chat_room_pins'::regclass AND has_table_privilege('authenticated', t.t, p)), 0,
  'signed-in callers cannot write rooms, memberships, messages or sanctions');
SELECT ok(NOT has_table_privilege('authenticated', 'public.chat_room_sanctions', 'SELECT'),
  'signed-in callers cannot read sanctions directly');
SELECT ok(has_column_privilege('authenticated', 'public.chat_room_pins', 'room_id', 'INSERT')
      AND NOT has_column_privilege('authenticated', 'public.chat_room_pins', 'user_id', 'INSERT')
      AND NOT has_column_privilege('authenticated', 'public.chat_room_pins', 'pinned_at', 'INSERT'),
  'a pin can only name its room; owner and time are set by the server');
SELECT ok(NOT has_table_privilege('authenticated', 'public.chat_room_pins', 'UPDATE')
      AND has_table_privilege('authenticated', 'public.chat_room_pins', 'DELETE'),
  'pins can be deleted but not updated');

SELECT is((SELECT count(*)::int FROM unnest(ARRAY['private.chat_rooms_enabled()', 'private.chat_room_readable_ids()',
             'private.can_read_chat_room(uuid)', 'private.can_send_chat_room(uuid)',
             'private.chat_room_has_active_sanction(uuid,uuid,text)']::regprocedure[]) f JOIN pg_proc p ON p.oid = f
           WHERE p.prosecdef AND p.proconfig = ARRAY['search_path=""']), 5,
  'every access helper is SECURITY DEFINER with a pinned search_path');
SELECT is((SELECT count(*)::int FROM unnest(ARRAY['private.chat_rooms_enabled()', 'private.chat_room_readable_ids()',
             'private.can_read_chat_room(uuid)', 'private.can_send_chat_room(uuid)',
             'private.chat_room_has_active_sanction(uuid,uuid,text)']::regprocedure[]) f
           WHERE has_function_privilege('anon', f, 'EXECUTE')), 0, 'signed-out callers cannot run any access helper');
SELECT ok(NOT has_function_privilege('authenticated', 'private.chat_rooms_enabled()', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'private.can_send_chat_room(uuid)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'private.chat_room_has_active_sanction(uuid,uuid,text)', 'EXECUTE'),
  'the gate, send and sanction helpers are server-only');
SELECT ok(has_function_privilege('authenticated', 'private.chat_room_readable_ids()', 'EXECUTE')
      AND has_function_privilege('authenticated', 'private.can_read_chat_room(uuid)', 'EXECUTE'),
  'policies can evaluate the caller-scoped read helpers');

SELECT is((SELECT count(*)::int FROM cr_tables t JOIN pg_trigger g ON g.tgrelid = t.t
           WHERE g.tgname = 'account_write_guard' AND g.tgtype & 1 = 0 AND g.tgtype & 28 = 28), 5,
  'every chat table has the statement-level account write guard (insert, update, delete)');
SELECT is((SELECT count(*)::int FROM cr_tables t JOIN pg_policy p ON p.polrelid = t.t
           WHERE p.polname = 'account_lifecycle_read_guard' AND NOT p.polpermissive AND p.polcmd = 'r'), 5,
  'every chat table has the restrictive lifecycle read guard');
SELECT ok((SELECT qual LIKE '%hidden_account_ids%' FROM pg_policies
           WHERE tablename = 'chat_room_messages' AND policyname = 'account_lifecycle_read_guard'),
  'messages from hidden accounts are filtered by the per-query hidden set');
SELECT ok(EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'chat_room_messages' AND policyname = 'user_block_read_guard'
                    AND permissive = 'RESTRICTIVE' AND roles = '{authenticated}' AND cmd = 'SELECT'),
  'messages carry the restrictive block read guard');
SELECT is((SELECT count(*)::int FROM pg_policy WHERE polrelid = 'public.chat_room_sanctions'::regclass AND polpermissive), 0,
  'sanctions have no permissive policy');
SELECT ok(EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.chat_room_messages'::regclass AND tgname = 'chat_room_message_integrity'),
  'messages have the integrity trigger');
SELECT ok(NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename LIKE 'chat_room%'),
  'no chat table is published to Realtime');

SELECT is((SELECT enabled FROM private.chat_rooms_config), false, 'the launch gate starts disabled');
SELECT is((SELECT count(*)::int FROM public.chat_rooms), 1, 'exactly one room is seeded');
SELECT ok((SELECT slug = 'cachecase' AND name = 'CacheCase' AND kind = 'official' AND access = 'open'
                  AND status = 'active' AND NOT is_listed FROM public.chat_rooms),
  'the seeded room is the official CacheCase room, open, active and unlisted');

-- ── 2. Fixtures ─────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT pg_temp.u(n), 'cr2a-' || n || '@example.invalid', json_build_object('username', 'cr2a_user_' || n)::jsonb
  FROM generate_series(1, 9) n;
-- 1 A · 2 B · 3 C · 4 D · 5 S · 6 M · 7 X · 8 R · 9 E
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.u(1), pg_temp.u(2));

INSERT INTO public.chat_rooms (id, slug, name, access, status, is_listed) VALUES
  (pg_temp.r(1), 'cr2a-listed',   'Listed',   'open',    'active',    true),
  (pg_temp.r(2), 'cr2a-members',  'Members',  'members', 'active',    true),
  (pg_temp.r(3), 'cr2a-archived', 'Archived', 'open',    'archived',  true),
  (pg_temp.r(4), 'cr2a-readonly', 'Readonly', 'open',    'read_only', true);
INSERT INTO public.chat_room_members (room_id, user_id, role) VALUES
  (pg_temp.r(2), pg_temp.u(8), 'member'),
  (pg_temp.r(1), pg_temp.u(2), 'member');

INSERT INTO public.chat_room_messages (id, room_id, sender_id, body, client_nonce) VALUES
  (pg_temp.m(1), pg_temp.r(1), pg_temp.u(1), 'from A', gen_random_uuid()),
  (pg_temp.m(2), pg_temp.r(1), pg_temp.u(2), 'from B', gen_random_uuid()),
  (pg_temp.m(3), pg_temp.r(1), pg_temp.u(3), 'from C', gen_random_uuid()),
  (pg_temp.m(4), pg_temp.r(1), pg_temp.u(4), 'from D', gen_random_uuid()),
  (pg_temp.m(5), pg_temp.r(1), pg_temp.u(5), 'from S', gen_random_uuid()),
  (pg_temp.m(6), pg_temp.r(1), pg_temp.u(3), 'C, then deleted', gen_random_uuid()),
  (pg_temp.m(7), pg_temp.r(1), pg_temp.u(6), 'from M', gen_random_uuid()),
  (pg_temp.m(8), pg_temp.r(1), pg_temp.u(7), 'from X', gen_random_uuid()),
  (pg_temp.m(9), pg_temp.r(2), pg_temp.u(8), 'members only', gen_random_uuid()),
  (pg_temp.m(10), pg_temp.r(1), pg_temp.u(9), 'from E', gen_random_uuid());
UPDATE public.chat_room_messages SET deleted_at = now(), deleted_by = pg_temp.u(3), body = NULL WHERE id = pg_temp.m(6);

INSERT INTO public.account_lifecycle (user_id, state, mode, requested_at, scheduled_for)
  VALUES (pg_temp.u(4), 'pending_deletion', 'scheduled', now(), now() + interval '30 days');
INSERT INTO public.account_suspensions (user_id, reason_code) VALUES (pg_temp.u(5), 'spam');

INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES
  (pg_temp.r(1), pg_temp.u(6), 'mute', 'cr2a fixture mute'),
  (pg_temp.r(1), pg_temp.u(7), 'ban',  'cr2a fixture ban');
-- An expired ban (C) and a lifted ban (A) must not restrict anyone.
INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason, created_at, expires_at) VALUES
  (pg_temp.r(1), pg_temp.u(3), 'ban', 'cr2a expired ban', now() - interval '2 days', now() - interval '1 day');
INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason, lifted_at, lift_reason) VALUES
  (pg_temp.r(1), pg_temp.u(1), 'ban', 'cr2a lifted ban', now(), 'cr2a lifted');

INSERT INTO public.chat_room_pins (user_id, room_id) VALUES (pg_temp.u(2), pg_temp.r(1));

-- ── 3. Signed-out callers ───────────────────────────────────────────────
SET LOCAL ROLE anon;
SELECT pg_temp.logout();
SELECT throws_ok('SELECT 1 FROM public.chat_rooms', '42501', NULL, 'anon cannot read rooms');
SELECT throws_ok('SELECT 1 FROM public.chat_room_messages', '42501', NULL, 'anon cannot read messages');
SELECT throws_ok('SELECT 1 FROM public.chat_room_members', '42501', NULL, 'anon cannot read memberships');
SELECT throws_ok('SELECT 1 FROM public.chat_room_pins', '42501', NULL, 'anon cannot read pins');
SELECT throws_ok('SELECT private.chat_room_readable_ids()', '42501', NULL, 'anon cannot run the read helper');

-- A signed-in role without a user (no sub claim) sees nothing.
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.chat_rooms), 0, 'an authenticated role without a user sees no rooms');
SELECT ok(NOT private.can_read_chat_room(pg_temp.r(1)), '…and cannot read a listed room');

-- ── 4. Launch gate off ──────────────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
SELECT is((SELECT count(*)::int FROM public.chat_rooms), 0, 'gate off: no room is visible, listed or not');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages), 0, 'gate off: no message is visible');
SELECT ok(NOT private.can_read_chat_room(pg_temp.r(1)), 'gate off: a listed open room is not readable');
SELECT throws_ok(format('INSERT INTO public.chat_room_pins (room_id) VALUES (%L)', pg_temp.r(1)), '42501', NULL,
  'gate off: a room cannot be pinned');
SELECT pg_temp.login(pg_temp.u(8));
SELECT is((SELECT count(*)::int FROM public.chat_rooms), 0, 'gate off: membership does not bypass the gate');

RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = true;
SET LOCAL ROLE authenticated;

-- ── 5. Authenticated access, gate on ────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
SELECT results_eq('SELECT slug FROM public.chat_rooms ORDER BY slug', ARRAY['cr2a-listed', 'cr2a-readonly'],
  'A sees the listed open rooms (active and read-only) only');
SELECT ok(NOT private.can_read_chat_room((SELECT id FROM public.chat_rooms WHERE slug = 'cachecase')),
  'A cannot read the unlisted official room');
SELECT ok(NOT private.can_read_chat_room(pg_temp.r(3)), 'archived rooms are not readable');
SELECT ok(NOT private.can_read_chat_room(pg_temp.r(2)), 'a members-only room is not readable by a non-member');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE room_id = pg_temp.r(2)), 0,
  '…nor are its messages');
SELECT ok(private.can_read_chat_room(pg_temp.r(4)), 'a read-only room is readable');
SELECT ok(NOT private.can_read_chat_room(NULL), 'a NULL room is not readable');
SELECT ok(NOT private.can_read_chat_room(gen_random_uuid()), 'an unknown room is not readable');

SELECT pg_temp.login(pg_temp.u(8));
SELECT results_eq('SELECT slug FROM public.chat_rooms ORDER BY slug', ARRAY['cr2a-listed', 'cr2a-members', 'cr2a-readonly'],
  'R, a member, also sees the members-only room');
SELECT results_eq('SELECT id FROM public.chat_room_messages WHERE room_id = ' || quote_literal(pg_temp.r(2)),
  ARRAY[pg_temp.m(9)], '…and its messages');

-- Unlisted rooms: invisible until listed, visible to members, never past the gate.
RESET ROLE;
INSERT INTO public.chat_room_members (room_id, user_id)
  SELECT id, pg_temp.u(3) FROM public.chat_rooms WHERE slug = 'cachecase';
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(3));
SELECT ok(private.can_read_chat_room((SELECT r.id FROM public.chat_rooms r WHERE r.slug = 'cachecase')),
  'gate on: a member can read an unlisted room');
RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = false;
SET LOCAL ROLE authenticated;
SELECT ok(NOT EXISTS (SELECT 1 FROM public.chat_rooms WHERE slug = 'cachecase'),
  'gate off: the same member cannot see the unlisted room');
RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = true;
UPDATE public.chat_rooms SET is_listed = true WHERE slug = 'cachecase';
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(1));
SELECT ok(EXISTS (SELECT 1 FROM public.chat_rooms WHERE slug = 'cachecase'),
  'gate on and listed: the official room becomes visible');
RESET ROLE;
UPDATE public.chat_rooms SET is_listed = false WHERE slug = 'cachecase';
DELETE FROM public.chat_room_members WHERE user_id = pg_temp.u(3);
SET LOCAL ROLE authenticated;

-- ── 6. Messages, blocking and hidden accounts ───────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
SELECT set_eq('SELECT id FROM public.chat_room_messages WHERE room_id = ' || quote_literal(pg_temp.r(1)),
  ARRAY[pg_temp.m(1), pg_temp.m(3), pg_temp.m(7), pg_temp.m(8), pg_temp.m(10)],
  'A sees own, C, M, X and E messages: not B (blocked), D (pending), S (suspended) or the tombstone');
SELECT pg_temp.login(pg_temp.u(2));
SELECT set_eq('SELECT id FROM public.chat_room_messages WHERE room_id = ' || quote_literal(pg_temp.r(1)),
  ARRAY[pg_temp.m(2), pg_temp.m(3), pg_temp.m(7), pg_temp.m(8), pg_temp.m(10)],
  'B, who is blocked, does not see A either (both directions)');
SELECT ok(private.can_read_chat_room(pg_temp.r(1)), 'a block does not stop B reading the shared room');
SELECT pg_temp.login(pg_temp.u(3));
SELECT set_eq('SELECT id FROM public.chat_room_messages WHERE room_id = ' || quote_literal(pg_temp.r(1)),
  ARRAY[pg_temp.m(1), pg_temp.m(2), pg_temp.m(3), pg_temp.m(7), pg_temp.m(8), pg_temp.m(10)],
  'C, a bystander with an expired ban, sees both A and B');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.chat_room_messages WHERE id = pg_temp.m(6)),
  'an author-deleted message is hidden even from its author');

-- Account deletion visibility (pending deletion: D).
SELECT pg_temp.login(pg_temp.u(4));
SELECT is((SELECT count(*)::int FROM public.chat_rooms), 0, 'D (pending deletion) sees no rooms');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages), 0, 'D sees no messages');
SELECT ok(NOT private.can_read_chat_room(pg_temp.r(1)), 'D cannot read the room through the helper');
SELECT throws_ok(format('INSERT INTO public.chat_room_pins (room_id) VALUES (%L)', pg_temp.r(1)), '42501', 'account_inactive',
  'D cannot pin a room');

-- Account suspension (S).
SELECT pg_temp.login(pg_temp.u(5));
SELECT is((SELECT count(*)::int FROM public.chat_rooms), 0, 'S (suspended) sees no rooms');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages), 0, 'S sees no messages');
SELECT throws_ok(format('INSERT INTO public.chat_room_pins (room_id) VALUES (%L)', pg_temp.r(1)), '42501', 'account_suspended',
  'S cannot pin a room');

-- ── 7. Mutes and bans ───────────────────────────────────────────────────
RESET ROLE;
CREATE FUNCTION pg_temp.can_send_as(p_user uuid, p_room uuid) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  IF p_user IS NULL THEN PERFORM pg_temp.logout(); ELSE PERFORM pg_temp.login(p_user); END IF;
  RETURN private.can_send_chat_room(p_room);
END;
$$;
SELECT ok(pg_temp.can_send_as(pg_temp.u(1), pg_temp.r(1)), 'A can send in an active listed room (lifted ban ignored)');
SELECT ok(pg_temp.can_send_as(pg_temp.u(2), pg_temp.r(1)), 'B, though blocked by A, can still send');
SELECT ok(pg_temp.can_send_as(pg_temp.u(3), pg_temp.r(1)), 'C can send (expired ban ignored)');
SELECT ok(NOT pg_temp.can_send_as(pg_temp.u(6), pg_temp.r(1)), 'M (muted) cannot send');
SELECT ok(NOT pg_temp.can_send_as(pg_temp.u(7), pg_temp.r(1)), 'X (banned) cannot send');
SELECT ok(NOT pg_temp.can_send_as(pg_temp.u(5), pg_temp.r(1)), 'S (suspended) cannot send');
SELECT ok(NOT pg_temp.can_send_as(pg_temp.u(4), pg_temp.r(1)), 'D (pending deletion) cannot send');
SELECT ok(NOT pg_temp.can_send_as(pg_temp.u(1), pg_temp.r(4)), 'nobody can send in a read-only room');
SELECT ok(NOT pg_temp.can_send_as(pg_temp.u(1), pg_temp.r(2)), 'a non-member cannot send in a members-only room');
SELECT ok(pg_temp.can_send_as(pg_temp.u(8), pg_temp.r(2)), 'a member can');
SELECT ok(NOT pg_temp.can_send_as(pg_temp.u(1), (SELECT id FROM public.chat_rooms WHERE slug = 'cachecase')),
  'nobody can send in the unlisted official room');
SELECT ok(NOT pg_temp.can_send_as(NULL, pg_temp.r(1)), 'an unauthenticated caller cannot send');
SET LOCAL ROLE authenticated;

SELECT pg_temp.login(pg_temp.u(6));
SELECT ok(private.can_read_chat_room(pg_temp.r(1)), 'M (muted) can still read the room');
SELECT ok((SELECT count(*) FROM public.chat_room_messages WHERE room_id = pg_temp.r(1)) > 0, '…and its messages');

SELECT pg_temp.login(pg_temp.u(7));
SELECT ok(NOT private.can_read_chat_room(pg_temp.r(1)), 'X (banned) cannot read the open room');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.chat_rooms WHERE id = pg_temp.r(1)), '…cannot see it listed');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE room_id = pg_temp.r(1)), 0, '…cannot read its messages');
SELECT ok(private.can_read_chat_room(pg_temp.r(4)), '…but a room ban is limited to its room');
SELECT throws_ok(format('INSERT INTO public.chat_room_pins (room_id) VALUES (%L)', pg_temp.r(1)), '42501', NULL,
  'X cannot pin the room they are banned from');
SELECT throws_ok('SELECT 1 FROM public.chat_room_sanctions', '42501', NULL, 'X cannot read sanctions directly');

-- ── 8. Membership and role escalation ───────────────────────────────────
SELECT pg_temp.login(pg_temp.u(8));
SELECT results_eq('SELECT room_id FROM public.chat_room_members', ARRAY[pg_temp.r(2)], 'R sees only their own membership');
SELECT pg_temp.login(pg_temp.u(1));
SELECT is((SELECT count(*)::int FROM public.chat_room_members), 0, 'A sees no one else''s memberships');
SELECT pg_temp.login(pg_temp.u(8));
SELECT throws_ok(format('UPDATE public.chat_room_members SET role = %L WHERE user_id = %L', 'owner', pg_temp.u(8)), '42501', NULL,
  'R cannot promote themselves');
SELECT throws_ok(format('INSERT INTO public.chat_room_members (room_id, user_id, role) VALUES (%L, %L, %L)', pg_temp.r(1), pg_temp.u(8), 'owner'),
  '42501', NULL, 'R cannot add themselves as an owner');
SELECT throws_ok(format('INSERT INTO public.chat_room_members (room_id, user_id) VALUES (%L, %L)', pg_temp.r(2), pg_temp.u(1)),
  '42501', NULL, 'R cannot add anyone to a members-only room');
SELECT throws_ok(format('DELETE FROM public.chat_room_members WHERE user_id = %L', pg_temp.u(8)), '42501', NULL,
  'memberships cannot be deleted directly');
SELECT throws_ok(format('INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES (%L, %L, %L, %L)',
  pg_temp.r(1), pg_temp.u(1), 'ban', 'self-made'), '42501', NULL, 'sanctions cannot be created directly');
SELECT throws_ok(format('UPDATE public.chat_rooms SET is_listed = true, status = %L', 'active'), '42501', NULL,
  'rooms cannot be changed directly');
SELECT throws_ok('INSERT INTO public.chat_rooms (slug, name) VALUES (''hijack'', ''Hijack'')', '42501', NULL,
  'rooms cannot be created directly');
SELECT throws_ok('UPDATE private.chat_rooms_config SET enabled = true', '42501', NULL, 'clients cannot touch the launch gate');

-- ── 9. Direct message writes ────────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
SELECT throws_ok(format('INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce) VALUES (%L, %L, %L, gen_random_uuid())',
  pg_temp.r(1), pg_temp.u(1), 'direct'), '42501', NULL, 'A cannot insert a message directly, even as themselves');
SELECT throws_ok(format('INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce) VALUES (%L, %L, %L, gen_random_uuid())',
  pg_temp.r(1), pg_temp.u(3), 'impersonation'), '42501', NULL, 'A cannot post as someone else');
SELECT throws_ok(format('UPDATE public.chat_room_messages SET body = %L WHERE id = %L', 'edited', pg_temp.m(1)), '42501', NULL,
  'A cannot edit their message directly');
SELECT throws_ok(format('DELETE FROM public.chat_room_messages WHERE id = %L', pg_temp.m(3)), '42501', NULL,
  'A cannot delete anyone''s message directly');

-- ── 10. Pins ────────────────────────────────────────────────────────────
SELECT lives_ok(format('INSERT INTO public.chat_room_pins (room_id) VALUES (%L)', pg_temp.r(1)), 'A pins a readable room');
SELECT results_eq('SELECT user_id FROM public.chat_room_pins', ARRAY[pg_temp.u(1)], 'A sees only their own pin, owned by A');
SELECT ok((SELECT pinned_at = now() FROM public.chat_room_pins), 'the pin time is set by the server');
SELECT throws_ok(format('INSERT INTO public.chat_room_pins (user_id, room_id) VALUES (%L, %L)', pg_temp.u(3), pg_temp.r(4)), '42501', NULL,
  'A cannot pin for someone else');
SELECT throws_ok(format('INSERT INTO public.chat_room_pins (room_id, pinned_at) VALUES (%L, now() - interval ''1 year'')', pg_temp.r(4)), '42501', NULL,
  'A cannot backdate a pin');
SELECT throws_ok(format('INSERT INTO public.chat_room_pins (room_id) VALUES (%L)', pg_temp.r(2)), '42501', NULL,
  'A cannot pin a members-only room they are not in');
SELECT throws_ok(format('INSERT INTO public.chat_room_pins (room_id) VALUES (%L)', (SELECT id FROM public.chat_rooms WHERE slug = 'cachecase')),
  '42501', NULL, 'A cannot pin the unlisted official room');
SELECT throws_ok(format('UPDATE public.chat_room_pins SET room_id = %L', pg_temp.r(4)), '42501', NULL, 'pins cannot be updated');
DELETE FROM public.chat_room_pins WHERE user_id = pg_temp.u(2);
RESET ROLE;
SELECT ok(EXISTS (SELECT 1 FROM public.chat_room_pins WHERE user_id = pg_temp.u(2)), 'A cannot delete B''s pin');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(1));
DELETE FROM public.chat_room_pins WHERE room_id = pg_temp.r(1);
SELECT is((SELECT count(*)::int FROM public.chat_room_pins), 0, 'A unpins their own room');

-- ── 11. Message integrity (any writer, including the server) ────────────
RESET ROLE;
SELECT pg_temp.logout();
CREATE FUNCTION pg_temp.try_body(p_body text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce)
  VALUES ('00000000-0000-4000-8000-0000c4a10001', '00000000-0000-4000-8000-0000c4a00003', p_body, gen_random_uuid());
  RETURN 'ok';
EXCEPTION WHEN check_violation THEN RETURN 'rejected';
END;
$$;
SELECT is(pg_temp.try_body(NULL), 'rejected', 'a NULL body is rejected');
SELECT is(pg_temp.try_body(''), 'rejected', 'an empty body is rejected');
SELECT is(pg_temp.try_body(E'  \n\t '), 'rejected', 'a whitespace-only body is rejected');
SELECT is(pg_temp.try_body(U&'\00A0\200B\FEFF\3000'), 'rejected', 'a body of Unicode spaces and zero-width characters is rejected');
SELECT is(pg_temp.try_body(repeat('a', 2001)), 'rejected', 'a 2001-character body is rejected');
SELECT is(pg_temp.try_body(repeat('a', 2000)), 'ok', 'a 2000-character body is accepted');
SELECT is(pg_temp.try_body(E' hi\n'), 'ok', 'a body with surrounding whitespace and content is accepted');

INSERT INTO public.chat_room_messages (id, room_id, sender_id, body, client_nonce, created_at)
VALUES (pg_temp.m(20), pg_temp.r(1), pg_temp.u(3), 'backdated?', '00000000-0000-4000-8000-0000c4a3a0a0', now() - interval '1 year');
SELECT ok((SELECT created_at = now() FROM public.chat_room_messages WHERE id = pg_temp.m(20)), 'created_at is always set by the server');
SELECT throws_ok(format('INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce) VALUES (%L, %L, %L, %L)',
  pg_temp.r(1), pg_temp.u(3), 'retry', '00000000-0000-4000-8000-0000c4a3a0a0'), '23505', NULL,
  'a retry key is unique per sender and room');
SELECT lives_ok(format('INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce) VALUES (%L, %L, %L, %L)',
  pg_temp.r(4), pg_temp.u(3), 'other room', '00000000-0000-4000-8000-0000c4a3a0a0'),
  'the same retry key in another room is a separate message, never a match');
SELECT lives_ok(format('INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce) VALUES (%L, %L, %L, %L)',
  pg_temp.r(1), pg_temp.u(1), 'other sender', '00000000-0000-4000-8000-0000c4a3a0a0'),
  'another sender''s identical retry key does not collide');
SELECT throws_ok(format('UPDATE public.chat_room_messages SET body = %L WHERE id = %L', 'edited', pg_temp.m(20)), '42501', NULL,
  'messages cannot be edited');
SELECT throws_ok(format('UPDATE public.chat_room_messages SET sender_id = %L WHERE id = %L', pg_temp.u(1), pg_temp.m(20)), '42501', NULL,
  'the sender cannot be changed');
SELECT throws_ok(format('UPDATE public.chat_room_messages SET room_id = %L WHERE id = %L', pg_temp.r(4), pg_temp.m(20)), '42501', NULL,
  'a message cannot move rooms');
SELECT throws_ok(format('UPDATE public.chat_room_messages SET deleted_at = NULL, deleted_by = NULL, body = %L WHERE id = %L', 'back', pg_temp.m(6)),
  '42501', NULL, 'a deleted message cannot be revived');
SELECT throws_ok(format('UPDATE public.chat_room_messages SET deleted_at = now(), deleted_by = %L WHERE id = %L', pg_temp.u(3), pg_temp.m(20)),
  '23514', NULL, 'a tombstone must clear its body');
SELECT throws_ok(format('INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce, deleted_at) VALUES (%L, %L, NULL, gen_random_uuid(), now())',
  pg_temp.r(1), pg_temp.u(3)), '22023', NULL, 'a message cannot be inserted already deleted');
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE id = pg_temp.m(6)), 1,
  'a tombstone keeps its row (counted towards rate limits in CR2B)');

-- ── 12. Permanent account deletion ──────────────────────────────────────
INSERT INTO public.chat_room_members (room_id, user_id) VALUES (pg_temp.r(1), pg_temp.u(9));
INSERT INTO public.chat_room_pins (user_id, room_id) VALUES (pg_temp.u(9), pg_temp.r(1));
UPDATE public.chat_room_messages SET deleted_at = now(), deleted_by = pg_temp.u(9), body = NULL
 WHERE id = (SELECT id FROM public.chat_room_messages WHERE body = 'other room');
DELETE FROM auth.users WHERE id = pg_temp.u(9);
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE sender_id = pg_temp.u(9)), 0,
  'deleting an account removes its room messages');
SELECT is((SELECT count(*)::int FROM public.chat_room_members WHERE user_id = pg_temp.u(9))
        + (SELECT count(*)::int FROM public.chat_room_pins WHERE user_id = pg_temp.u(9)), 0,
  '…its memberships and pins');
SELECT ok((SELECT deleted_at IS NOT NULL AND deleted_by IS NULL FROM public.chat_room_messages WHERE client_nonce = '00000000-0000-4000-8000-0000c4a3a0a0' AND room_id = pg_temp.r(4)),
  '…and only unlinks it from tombstones it made on others'' messages');
SELECT throws_ok(format('DELETE FROM public.chat_rooms WHERE id = %L', pg_temp.r(1)), '23503', NULL,
  'a room with messages cannot be deleted (archive instead)');

SELECT * FROM finish();
ROLLBACK;

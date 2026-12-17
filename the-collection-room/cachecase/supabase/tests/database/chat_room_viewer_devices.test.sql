-- pgTAP test for 20261217120000_chat_room_viewer_devices.sql (CR5: one viewer
-- lease per device). Run against the LOCAL database only: supabase test db
-- One transaction, rolled back; signals are inspected in realtime.messages.
--
-- Cast: A (1) viewing on two devices · B (2) sender · C (3) another viewer

BEGIN;
SELECT plan(16);

CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;
CREATE FUNCTION pg_temp.u(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c5d000' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.dev(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c5d200' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.room() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '00000000-0000-4000-8000-0000c5d10001'::uuid $$;
-- Signals to this cast since the last call: 'n:kind' per signal, sorted.
CREATE TABLE pg_temp.seen (id uuid PRIMARY KEY);
CREATE FUNCTION pg_temp.signals() RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v text;
BEGIN
  WITH fresh AS (
    SELECT m.id, m.topic, m.payload FROM realtime.messages m
     WHERE m.topic LIKE 'chat_user:00000000-0000-4000-8000-0000c5d0%'
       AND NOT EXISTS (SELECT 1 FROM pg_temp.seen s WHERE s.id = m.id)),
  marked AS (INSERT INTO pg_temp.seen SELECT id FROM fresh RETURNING id)
  SELECT COALESCE(string_agg(ltrim(right(f.topic, 2), '0') || ':' || (f.payload ->> 'kind'), ' '
                             ORDER BY right(f.topic, 2), f.payload ->> 'kind'), '')
    INTO v FROM fresh f, (SELECT count(*) FROM marked) mk;
  RETURN v;
END;
$$;
-- Leases held by a cast member in the fixture room (definer: the table is private).
CREATE FUNCTION pg_temp.leases(p_n int) RETURNS int LANGUAGE sql SECURITY DEFINER AS $$
  SELECT count(*)::int FROM private.chat_room_viewers WHERE room_id = pg_temp.room() AND user_id = pg_temp.u(p_n);
$$;
CREATE FUNCTION pg_temp.devices(p_n int) RETURNS uuid[] LANGUAGE sql SECURITY DEFINER AS $$
  SELECT array_agg(client_id ORDER BY client_id) FROM private.chat_room_viewers
   WHERE room_id = pg_temp.room() AND user_id = pg_temp.u(p_n);
$$;
CREATE FUNCTION pg_temp.watch(p_dev int) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.watch_chat_room(pg_temp.room(), CASE WHEN p_dev IS NULL THEN NULL ELSE pg_temp.dev(p_dev) END);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid), pg_temp.u(int), pg_temp.dev(int), pg_temp.room(), pg_temp.signals(),
  pg_temp.leases(int), pg_temp.devices(int), pg_temp.watch(int) TO authenticated;

-- ── 1. Shape ──────────────────────────────────────────────────────────────
SELECT is((SELECT pg_get_constraintdef(oid) FROM pg_constraint
            WHERE conrelid = 'private.chat_room_viewers'::regclass AND contype = 'p'),
  'PRIMARY KEY (room_id, user_id, client_id)', 'one lease per room, collector and device');
SELECT ok(has_function_privilege('authenticated', 'public.watch_chat_room(uuid,uuid)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.unwatch_chat_room(uuid,uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.watch_chat_room(uuid,uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.unwatch_chat_room(uuid,uuid)', 'EXECUTE'),
  'watch/unwatch (with a client id): signed-in only');
SELECT is((SELECT count(*)::int FROM pg_proc WHERE proname IN ('watch_chat_room', 'unwatch_chat_room')
             AND pronamespace = 'public'::regnamespace), 2, 'no leftover one-argument overloads');

-- ── 2. Fixtures ───────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT pg_temp.u(n), 'cr5-' || n || '@example.invalid', json_build_object('username', 'cr5_user_' || n)::jsonb
  FROM generate_series(1, 3) n;
INSERT INTO public.chat_rooms (id, slug, name, access, status, is_listed) VALUES
  (pg_temp.room(), 'cr5-devices', 'Devices', 'open', 'active', true);
UPDATE private.chat_rooms_config SET enabled = true;
SELECT pg_temp.signals();
SET LOCAL ROLE authenticated;

-- ── 3. Two devices, one account ───────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
SELECT pg_temp.watch(1);
SELECT pg_temp.watch(2);
SELECT is(pg_temp.leases(1), 2, 'each device holds its own lease');
SELECT pg_temp.login(pg_temp.u(3));
SELECT pg_temp.watch(1);  -- the same client id under another account is a different lease
SELECT pg_temp.login(pg_temp.u(2));
SELECT public.send_chat_room_message(pg_temp.room(), 'hello devices', gen_random_uuid());
SELECT is(pg_temp.signals(), '1:message 3:message', 'one signal per collector, not per device');
SELECT pg_temp.login(pg_temp.u(1));
SELECT is(pg_temp.watch(1) ->> 'signals', '1', 'the signal is counted on device 1''s lease…');
SELECT is(pg_temp.watch(2) ->> 'signals', '1', '…and on device 2''s');

-- The defect: device 1 leaving the room took device 2's lease with it.
SELECT public.unwatch_chat_room(pg_temp.room(), pg_temp.dev(1));
SELECT is(pg_temp.leases(1), 1, 'leaving on device 1 releases only device 1''s lease');
SELECT pg_temp.login(pg_temp.u(2));
SELECT public.send_chat_room_message(pg_temp.room(), 'still there?', gen_random_uuid());
SELECT is(pg_temp.signals(), '1:message 3:message', 'device 2, still viewing, is still signalled');
SELECT pg_temp.login(pg_temp.u(1));
SELECT is(pg_temp.watch(2) ->> 'signals', '2', '…and its count keeps going (nothing lost to detect)');
SELECT is(pg_temp.watch(1) ->> 'signals', '0', 'device 1 coming back starts a fresh lease');

-- Unwatch never reaches another collector's lease with the same client id.
SELECT pg_temp.login(pg_temp.u(1));
SELECT public.unwatch_chat_room(pg_temp.room(), pg_temp.dev(1));
SELECT is(pg_temp.leases(3), 1, 'a client id is scoped to its collector');

-- ── 4. Bound on devices ───────────────────────────────────────────────────
SELECT pg_temp.watch(n) FROM generate_series(3, 9) n;
SELECT is(pg_temp.leases(1), 5, 'at most 5 leases per collector and room (random client ids cannot pile up)');
SELECT is(pg_temp.devices(1), ARRAY[pg_temp.dev(5), pg_temp.dev(6), pg_temp.dev(7), pg_temp.dev(8), pg_temp.dev(9)],
  'the longest-idle devices are dropped first; the most recent keep theirs');
SELECT pg_temp.login(pg_temp.u(2));
SELECT public.send_chat_room_message(pg_temp.room(), 'many devices', gen_random_uuid());
SELECT is(pg_temp.signals(), '1:message 3:message', 'extra devices never multiply signals');

-- ── 5. Without a client id: one shared lease, as before ──────────────────
SELECT pg_temp.login(pg_temp.u(3));
SELECT public.unwatch_chat_room(pg_temp.room(), pg_temp.dev(1));
SELECT pg_temp.watch(NULL);
SELECT pg_temp.watch(NULL);
SELECT is(pg_temp.leases(3), 1, 'no client id: one lease per collector (nil client)');

SELECT * FROM finish();
ROLLBACK;

-- pgTAP test for 20261214130000_chat_room_realtime_signals.sql (CR4: private
-- per-account invalidation signals for CacheBooth chat rooms).
-- Run against the LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back; the signal
-- rows realtime.send writes are inspected in realtime.messages and rolled
-- back with everything else (Realtime never broadcasts uncommitted rows).
--
-- Cast: A sender · B viewer · C viewer who blocks A · D viewer (banned later)
--       E not viewing · F viewer (suspended later) · G room member elsewhere
--       M (8) administrator

BEGIN;
SELECT plan(57);

CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;
CREATE FUNCTION pg_temp.u(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c5b000' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.room() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '00000000-0000-4000-8000-0000c5b10001'::uuid $$;
CREATE FUNCTION pg_temp.room2() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '00000000-0000-4000-8000-0000c5b10002'::uuid $$;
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

-- Signals written since the last call: 'n:kind' per recipient (n = cast
-- number), sorted; payload keys are checked separately.
CREATE TABLE pg_temp.seen (id uuid PRIMARY KEY);
CREATE TABLE pg_temp.keys (k text);
CREATE FUNCTION pg_temp.signals() RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v text;
BEGIN
  WITH fresh AS (
    SELECT m.id, m.topic, m.payload
      FROM realtime.messages m
     WHERE m.topic LIKE 'chat_user:00000000-0000-4000-8000-0000c5b0%'
       AND NOT EXISTS (SELECT 1 FROM pg_temp.seen s WHERE s.id = m.id)),
  marked AS (INSERT INTO pg_temp.seen SELECT id FROM fresh RETURNING id),
  keyed AS (INSERT INTO pg_temp.keys SELECT jsonb_object_keys(payload) FROM fresh RETURNING k)
  SELECT COALESCE(string_agg(
           ltrim(right(f.topic, 2), '0') || ':' || (f.payload ->> 'kind')
           || CASE WHEN f.payload ->> 'room_id' = pg_temp.room()::text THEN '' ELSE '@' || (f.payload ->> 'room_id') END,
           ' ' ORDER BY right(f.topic, 2), f.payload ->> 'kind'), '')
    INTO v FROM fresh f, (SELECT count(*) FROM marked) mk, (SELECT count(*) FROM keyed) ky;
  RETURN v;
END;
$$;
-- B's report on A's message, and its moderation (fixture lookups only).
CREATE FUNCTION pg_temp.rep() RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$
  SELECT id FROM public.content_reports WHERE reporter_id = '00000000-0000-4000-8000-0000c5b00002'::uuid;
$$;
CREATE FUNCTION pg_temp.modid() RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$
  SELECT moderation_id FROM public.content_reports WHERE reporter_id = '00000000-0000-4000-8000-0000c5b00002'::uuid;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid), pg_temp.u(int), pg_temp.room(), pg_temp.room2(),
  pg_temp.try_as(uuid, text), pg_temp.signals(), pg_temp.rep(), pg_temp.modid() TO authenticated, anon;

-- ── 1. Shape and privileges ─────────────────────────────────────────────
SELECT is((SELECT count(*)::int FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
           WHERE has_table_privilege('authenticated', 'private.chat_room_viewers', p)
              OR has_table_privilege('anon', 'private.chat_room_viewers', p)), 0,
  'viewer leases are not readable or writable by clients');
SELECT ok(has_function_privilege('authenticated', 'public.watch_chat_room(uuid,uuid)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.unwatch_chat_room(uuid,uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.watch_chat_room(uuid,uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.unwatch_chat_room(uuid,uuid)', 'EXECUTE'),
  'watch/unwatch: signed-in only');
SELECT is((SELECT count(*)::int FROM unnest(ARRAY[
             'private.chat_room_readable_by(uuid,uuid)', 'private.chat_user_policy_pending(uuid)',
             'private.chat_signal_send(uuid,uuid,text)', 'private.chat_signal_room(uuid,text,uuid)',
             'private.chat_signal_user_access(uuid)']) f
           WHERE has_function_privilege('authenticated', f, 'EXECUTE') OR has_function_privilege('anon', f, 'EXECUTE')), 0,
  'clients cannot call the signal or eligibility internals (no client-generated signals)');
SELECT is((SELECT count(*)::int FROM pg_proc p WHERE p.pronamespace IN ('private'::regnamespace, 'public'::regnamespace)
             AND p.proname IN ('watch_chat_room', 'unwatch_chat_room', 'chat_room_readable_by', 'chat_user_policy_pending',
                               'chat_signal_send', 'chat_signal_room', 'chat_signal_user_access', 'chat_messages_signal_insert',
                               'chat_messages_signal_update', 'chat_messages_signal_delete', 'chat_moderation_signal',
                               'chat_sanction_signal', 'chat_block_signal', 'chat_account_signal', 'chat_room_state_signal',
                               'chat_gate_signal', 'chat_member_signal')
             AND p.prosecdef AND p.proconfig = ARRAY['search_path=""'] AND pg_get_userbyid(p.proowner) = 'postgres'), 17,
  'all 17 functions are SECURITY DEFINER, owned by postgres, with a pinned search_path');
SELECT is((SELECT string_agg(polcmd::text, ',') FROM pg_policy
            WHERE polrelid = 'realtime.messages'::regclass AND polname LIKE 'cachecase_chat%'), 'r',
  'Realtime: one read (join) policy for chat topics, and no write policy');

-- ── 2. Fixtures ─────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT pg_temp.u(n), 'cr4-' || n || '@example.invalid', json_build_object('username', 'cr4_user_' || n)::jsonb
  FROM generate_series(1, 8) n;
INSERT INTO public.admin_users (user_id) VALUES (pg_temp.u(8));
INSERT INTO public.chat_rooms (id, slug, name, access, status, is_listed) VALUES
  (pg_temp.room(), 'cr4-main', 'Main', 'open', 'active', true),
  (pg_temp.room2(), 'cr4-members', 'Members', 'members', 'active', false);
INSERT INTO public.chat_room_members (room_id, user_id) VALUES (pg_temp.room2(), pg_temp.u(7));
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.u(3), pg_temp.u(1));
UPDATE private.chat_rooms_config SET enabled = true;
SELECT pg_temp.signals();  -- nothing is being watched yet; clears the slate
SET LOCAL ROLE authenticated;

-- ── 3. Realtime join authorization (the policy Realtime evaluates) ──────
RESET ROLE;
INSERT INTO realtime.messages (topic, extension, event, payload, private)
VALUES ('chat_user:' || pg_temp.u(2), 'broadcast', 'probe', '{}', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(2));
SELECT set_config('realtime.topic', 'chat_user:' || pg_temp.u(2), true);
SELECT is((SELECT count(*)::int FROM realtime.messages WHERE event = 'probe'), 1, 'a collector may read their own topic');
SELECT pg_temp.login(pg_temp.u(1));
SELECT is((SELECT count(*)::int FROM realtime.messages WHERE event = 'probe'), 0, 'another collector may not (join refused)');
SELECT set_config('realtime.topic', 'chat_user:' || pg_temp.u(1), true);
SELECT is((SELECT count(*)::int FROM realtime.messages WHERE event = 'probe'), 0, '…not even by naming their own topic');
SELECT pg_temp.login(pg_temp.u(2));
SELECT set_config('realtime.topic', 'chat_user:' || pg_temp.u(2), true);
SELECT isnt(pg_temp.try_as(pg_temp.u(2), format(
  'INSERT INTO realtime.messages (topic, extension, event, payload, private) VALUES (%L, ''broadcast'', ''chat_sync'', ''{}'', true)',
  'chat_user:' || pg_temp.u(2))), 'ok', 'a collector cannot publish on their own topic');
SELECT isnt(pg_temp.try_as(pg_temp.u(2), format(
  'INSERT INTO realtime.messages (topic, extension, event, payload, private) VALUES (%L, ''presence'', ''presence'', ''{}'', true)',
  'chat_user:' || pg_temp.u(2))), 'ok', '…nor track presence there');
SELECT set_config('realtime.topic', 'room:' || pg_temp.room(), true);
SELECT is((SELECT count(*)::int FROM realtime.messages), 0, 'other topics are not opened by this policy');
SELECT pg_temp.signals();

-- ── 4. readable_by agrees with the caller-side rule ─────────────────────
SELECT pg_temp.login(pg_temp.u(2));
SELECT is(private.can_read_chat_room(pg_temp.room()), true, 'baseline: B can read the room');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM generate_series(1, 8) n, (VALUES (pg_temp.room()), (pg_temp.room2())) r(id)
            WHERE private.chat_room_readable_by(r.id, pg_temp.u(n))
                  IS DISTINCT FROM (SELECT pg_temp.u(n) IS NOT NULL AND (r.id = pg_temp.room() OR n = 7))), 0,
  'readable_by: everyone the open room, only the member the members-only room');

-- ── 5. Leases ───────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_as(NULL, format('SELECT public.watch_chat_room(%L)', pg_temp.room())), '42501 not_authenticated',
  'signed out: no lease');
SELECT is(pg_temp.try_as(pg_temp.u(2), format('SELECT public.watch_chat_room(%L)', pg_temp.room2())), '42501 chat_room_unavailable',
  'no lease on a room the collector cannot read');
SELECT pg_temp.login(pg_temp.u(2));
SELECT is(public.watch_chat_room(pg_temp.room()), '{"lease": 120, "signals": 0}'::jsonb, 'a reader gets a 120 s lease, nothing sent yet');
SELECT pg_temp.login(pg_temp.u(3)); SELECT public.watch_chat_room(pg_temp.room());
SELECT pg_temp.login(pg_temp.u(4)); SELECT public.watch_chat_room(pg_temp.room());
SELECT pg_temp.login(pg_temp.u(6)); SELECT public.watch_chat_room(pg_temp.room());
SELECT is(pg_temp.signals(), '', 'taking a lease signals nothing');

-- ── 6. A new message ────────────────────────────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
SELECT ok((SELECT id IS NOT NULL FROM public.send_chat_room_message(pg_temp.room(), 'hello', gen_random_uuid())), 'A posts');
SELECT is(pg_temp.signals(), '2:message 4:message 6:message',
  'viewers are signalled; not the sender (no lease), not E (not viewing), not C (blocks A)');
SELECT pg_temp.login(pg_temp.u(1));
SELECT public.watch_chat_room(pg_temp.room());
SELECT public.send_chat_room_message(pg_temp.room(), 'again', gen_random_uuid());
SELECT is(pg_temp.signals(), '1:message 2:message 4:message 6:message', 'a viewing sender gets their own signal (other devices)');
RESET ROLE;
SELECT is((SELECT string_agg(DISTINCT k, ',' ORDER BY k) FROM pg_temp.keys), 'id,kind,room_id',
  'payloads hold only id (random, added by realtime.send), kind and room_id: no body, sender, nonce or message id');
SELECT ok((SELECT bool_and(m.private AND m.event = 'chat_sync' AND m.extension = 'broadcast'
                   AND (m.payload ->> 'id')::uuid NOT IN (SELECT id FROM public.chat_room_messages))
             FROM realtime.messages m WHERE m.topic LIKE 'chat_user:00000000-0000-4000-8000-0000c5b0%' AND m.event <> 'probe'),
  'every signal is a private chat_sync broadcast whose id is not a message id');
SET LOCAL ROLE authenticated;

-- ── 7. Author deletion, moderation, restore ─────────────────────────────
SELECT pg_temp.login(pg_temp.u(1));
SELECT public.delete_my_chat_room_message((SELECT id FROM public.list_chat_room_messages(pg_temp.room()) WHERE body = 'again'));
SELECT is(pg_temp.signals(), '1:change 2:change 4:change 6:change', 'author deletion: change to viewers (not C)');
SELECT pg_temp.login(pg_temp.u(2));
SELECT public.submit_report('room_message', (SELECT id FROM public.list_chat_room_messages(pg_temp.room()) WHERE body = 'hello'), 'spam', NULL);
SELECT is(pg_temp.signals(), '', 'a report alone signals nothing (and reveals no reporter)');
SELECT pg_temp.login(pg_temp.u(8));
SELECT public.admin_hide_content(pg_temp.rep(), 'pending_review', NULL, NULL);
SELECT is(pg_temp.signals(), '1:change 2:change 4:change 6:change', 'moderator hide: change to viewers, the author included');
SELECT public.admin_remove_content(pg_temp.rep(), 'spam', NULL, NULL, false);
SELECT is(pg_temp.signals(), '1:change 2:change 4:change 6:change', 'hide → remove: change');
SELECT public.admin_restore_content(pg_temp.modid(),
  'resolved_in_error', NULL, 'overturn', false);
SELECT is(pg_temp.signals(), '1:change 2:change 4:change 6:change', 'restore: change');
-- Renewals report how many signals were sent under the caller's own lease
-- (Realtime may drop some; the client re-reads when it received fewer).
SELECT pg_temp.login(pg_temp.u(2));
SELECT is(public.watch_chat_room(pg_temp.room()) ->> 'signals', '6',
  'a renewal reports the signals sent to this viewer about this room (2 messages, 4 changes)');
SELECT pg_temp.login(pg_temp.u(1));
SELECT is(public.watch_chat_room(pg_temp.room()) ->> 'signals', '5',
  'each viewer sees only their own count (A watched from the second message on)');
RESET ROLE;

-- ── 8. Bans and mutes ───────────────────────────────────────────────────
INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES (pg_temp.room(), pg_temp.u(4), 'ban', 'spam');
SELECT is(pg_temp.signals(), '4:access', 'ban: an access signal to the banned collector only');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(1));
SELECT public.send_chat_room_message(pg_temp.room(), 'after the ban', gen_random_uuid());
SELECT is(pg_temp.signals(), '1:message 2:message 6:message',
  'a banned collector with a live lease gets no further room activity (checked at send time)');
SELECT is(pg_temp.try_as(pg_temp.u(4), format('SELECT public.watch_chat_room(%L)', pg_temp.room())), '42501 chat_room_unavailable',
  'and cannot renew the lease');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM private.chat_room_viewers WHERE user_id = pg_temp.u(4) AND expires_at > now()), 1,
  '…its old lease only lapses, and meanwhile eligibility (checked per signal) keeps it silent');
UPDATE public.chat_room_sanctions SET lifted_at = now() WHERE user_id = pg_temp.u(4) AND kind = 'ban';
SELECT is(pg_temp.signals(), '4:access', 'unban reaches them even without a lease (the "can''t access" screen re-checks)');
INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES (pg_temp.room(), pg_temp.u(2), 'mute', 'spam');
SELECT is(pg_temp.signals(), '2:access', 'mute: access signal to the muted collector only');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(1));
SELECT public.send_chat_room_message(pg_temp.room(), 'muted can read', gen_random_uuid());
SELECT is(pg_temp.signals(), '1:message 2:message 4:message 6:message',
  'a muted collector still receives room activity (and unbanned D, still holding a lease, again)');
RESET ROLE;
UPDATE public.chat_room_sanctions SET lifted_at = now() WHERE user_id = pg_temp.u(2) AND kind = 'mute';
SELECT is(pg_temp.signals(), '2:access', 'unmute: access signal');

-- ── 9. Blocks ───────────────────────────────────────────────────────────
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.u(2), pg_temp.u(1));
SELECT is(pg_temp.signals(), '1:access 2:access', 'block: both collectors re-read the rooms they view');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(1));
SELECT public.send_chat_room_message(pg_temp.room(), 'blocked now', gen_random_uuid());
SELECT is(pg_temp.signals(), '1:message 4:message 6:message', 'B no longer gets A''s activity');
SELECT pg_temp.login(pg_temp.u(6));
SELECT public.send_chat_room_message(pg_temp.room(), 'from F', gen_random_uuid());
SELECT is(pg_temp.signals(), '1:message 2:message 3:message 4:message 6:message', '…but still gets everyone else''s (blocks never stop participation)');
RESET ROLE;
DELETE FROM public.user_blocks WHERE blocker_id = pg_temp.u(2) AND blocked_id = pg_temp.u(1);
SELECT is(pg_temp.signals(), '1:access 2:access', 'unblock: both re-read');

-- ── 10. Account state ───────────────────────────────────────────────────
INSERT INTO public.account_suspensions (user_id, reason_code, child_safety) VALUES (pg_temp.u(6), 'spam', false);
SELECT is(pg_temp.signals(), '1:change 2:change 3:change 4:change 6:access',
  'suspension: access to F; change to eligible viewers (F''s messages disappear); F itself is no longer eligible');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(1));
SELECT public.send_chat_room_message(pg_temp.room(), 'F suspended', gen_random_uuid());
SELECT is(pg_temp.signals(), '1:message 2:message 4:message', 'a suspended collector gets no room activity');
RESET ROLE;
UPDATE public.account_suspensions SET lifted_at = now(), lift_reason = 'resolved_in_error' WHERE user_id = pg_temp.u(6);
SELECT is(pg_temp.signals(), '1:change 2:change 3:change 4:change 6:access 6:change', 'lifting it: access to F, and change to viewers (F included again)');
INSERT INTO private.policy_requirements (singleton, terms_version, privacy_version, guidelines_version, minimum_age, effective_at, updated_at)
VALUES (true, '2099-01-01', '2099-01-01', '2099-01-01', 18, now() - interval '1 minute', now())
ON CONFLICT (singleton) DO UPDATE SET terms_version = '2099-01-01', effective_at = now() - interval '1 minute';
SELECT is((SELECT count(*)::int FROM generate_series(1, 6) n WHERE private.chat_room_readable_by(pg_temp.room(), pg_temp.u(n))), 0,
  'readable_by: a collector with policies to accept is not eligible (same as the caller-side rule)');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(2));
SELECT is(private.can_read_chat_room(pg_temp.room()), false, '…which agrees with can_read_chat_room');
RESET ROLE;
DELETE FROM private.policy_requirements WHERE terms_version = '2099-01-01';

-- ── 11. Room state and the launch gate ──────────────────────────────────
UPDATE public.chat_rooms SET status = 'read_only' WHERE id = pg_temp.room();
SELECT is(pg_temp.signals(), '1:access 2:access 3:access 4:access 6:access', 'read-only: access to every current viewer');
UPDATE public.chat_rooms SET sort_order = sort_order + 1 WHERE id = pg_temp.room();
SELECT is(pg_temp.signals(), '', 'an unrelated room column signals nothing');
UPDATE public.chat_rooms SET status = 'active' WHERE id = pg_temp.room();
SELECT pg_temp.signals();
UPDATE private.chat_rooms_config SET enabled = false;
SELECT is(pg_temp.signals(), '1:access 2:access 3:access 4:access 6:access', 'gate off: access to every current viewer');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_as(pg_temp.u(2), format('SELECT public.watch_chat_room(%L)', pg_temp.room())), '42501 chat_room_unavailable',
  'no lease while the gate is off');
RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = true;
SELECT is(pg_temp.signals(), '1:access 2:access 3:access 4:access 6:access', 'gate on: access to current lease holders (leases still valid)');

-- A viewer whose lease lapsed a few minutes ago (they lost access, or left
-- without releasing it): access signals still reach them, nothing else does.
INSERT INTO private.chat_room_viewers (room_id, user_id, expires_at) VALUES (pg_temp.room(), pg_temp.u(5), now() - interval '5 minutes');
UPDATE public.chat_rooms SET status = 'read_only' WHERE id = pg_temp.room();
SELECT is(pg_temp.signals(), '1:access 2:access 3:access 4:access 5:access 6:access',
  'a recently lapsed viewer still hears about access changes (a reopened room is noticed)');
UPDATE public.chat_rooms SET status = 'active' WHERE id = pg_temp.room();
SELECT pg_temp.signals();
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(1));
SELECT public.send_chat_room_message(pg_temp.room(), 'lapsed viewer', gen_random_uuid());
RESET ROLE;
SELECT is(pg_temp.signals(), '1:message 2:message 4:message 6:message', '…but never room activity (C still blocks A)');
DELETE FROM private.chat_room_viewers WHERE user_id = pg_temp.u(5);

-- ── 12. Roles, hard deletes, and nobody watching ────────────────────────
INSERT INTO public.chat_room_members (room_id, user_id, role) VALUES (pg_temp.room(), pg_temp.u(5), 'moderator');
SELECT is(pg_temp.signals(), '1:change 2:change 3:change 4:change 6:change', 'a new moderator badge: change to viewers');
DELETE FROM public.chat_room_messages WHERE room_id = pg_temp.room() AND body = 'from F';
SELECT is(pg_temp.signals(), '1:change 2:change 3:change 4:change 6:change', 'a hard delete: change to viewers');
DELETE FROM private.chat_room_viewers;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(1));
SELECT public.send_chat_room_message(pg_temp.room(), 'nobody here', gen_random_uuid());
RESET ROLE;
SELECT is(pg_temp.signals(), '', 'nobody viewing: nothing is written to Realtime');
UPDATE public.chat_room_sanctions SET expires_at = now() + interval '1 hour' WHERE user_id = pg_temp.u(4);
SELECT is(pg_temp.signals(), '4:access', 'sanction edits still reach the sanctioned collector');

SELECT * FROM finish();
ROLLBACK;

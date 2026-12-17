-- pgTAP test for 20261213140000_chat_room_moderation.sql (CR2C: reporting
-- and moderating chat room messages, room sanctions and roles, own
-- restrictions, lifecycle).
-- Run against the LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back.
-- Concurrent author deletion against reporting needs two real sessions. It is
-- covered by scripts/integration/chat-room-moderation.ts; here the lock it
-- relies on (FOR SHARE vs FOR UPDATE) is asserted and the sequential orders
-- are tested.
--
-- Cast: A author · B reporter · C bystander, later muted and given a role ·
-- K blocked by B · X banned · O room owner (not an admin) · Q room moderator
-- (not an admin) · M admin · N second admin · D pending deletion ·
-- S suspended · E reports until rate-limited.

BEGIN;
SELECT plan(125);

CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;
CREATE FUNCTION pg_temp.u(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c4e000' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.m(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('00000000-0000-4000-8000-0000c4e200' || lpad(p_n::text, 2, '0'))::uuid;
$$;
CREATE FUNCTION pg_temp.room() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '00000000-0000-4000-8000-0000c4e10001'::uuid $$;
CREATE FUNCTION pg_temp.room2() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '00000000-0000-4000-8000-0000c4e10002'::uuid $$;
-- Run a statement as a user; return 'ok' or 'SQLSTATE message'.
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
CREATE FUNCTION pg_temp.report(p_user uuid, p_target uuid, p_reason text DEFAULT 'spam') RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.login(p_user);
  RETURN public.submit_report('room_message', p_target, p_reason, NULL);
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid), pg_temp.u(int), pg_temp.m(int), pg_temp.room(), pg_temp.room2(),
  pg_temp.try_as(uuid, text), pg_temp.report(uuid, uuid, text) TO authenticated, anon;

-- ── 1. Shape ────────────────────────────────────────────────────────────
SELECT ok((SELECT pg_get_constraintdef(oid) LIKE '%room_message%' FROM pg_constraint WHERE conname = 'content_reports_target_type_check'),
  'reports accept room_message');
SELECT ok((SELECT pg_get_constraintdef(oid) LIKE '%room_message%' FROM pg_constraint WHERE conname = 'moderated_content_target_type_check'),
  'moderation accepts room_message');
SELECT ok((SELECT pg_get_constraintdef(oid) LIKE '%room_message%' FROM pg_constraint WHERE conname = 'moderation_actions_target_type_check'),
  'the audit log accepts room_message');
SELECT ok((SELECT pg_get_constraintdef(oid) ~ 'room_sanction.*room_sanction_lift.*room_role' FROM pg_constraint WHERE conname = 'moderation_actions_action_check'),
  'the audit log has the three room administration actions');
SELECT ok((SELECT pg_get_constraintdef(oid) ~ 'suspend.*lift_suspension.*purge_quarantine_copy' FROM pg_constraint WHERE conname = 'moderation_actions_action_check'),
  '…and keeps every existing action');
SELECT ok(EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'chat_room_messages' AND policyname = 'moderation_read_guard'
                    AND permissive = 'RESTRICTIVE' AND cmd = 'SELECT' AND qual ~ 'moderated_ids_for_caller\(''room_message'''),
  'chat messages carry the shared restrictive moderation read guard');
SELECT ok((SELECT prosrc ~ 'chat_room_messages m WHERE m.id = p_target_id AND m.deleted_at IS NULL FOR SHARE'
           FROM pg_proc WHERE oid = 'private.file_content_report(text,uuid,text,text)'::regprocedure),
  'reporting locks the message (FOR SHARE) against concurrent author deletion');
SELECT ok((SELECT prosrc ~ 'FOR UPDATE' FROM pg_proc WHERE oid = 'public.delete_my_chat_room_message(uuid)'::regprocedure),
  '…which takes FOR UPDATE');
SELECT ok((SELECT prosrc ~ 'escalation' FROM pg_proc WHERE oid = 'private.file_content_report(text,uuid,text,text)'::regprocedure),
  'reporting keeps the escalation rules');
SELECT is((SELECT count(*)::int FROM unnest(ARRAY[
             'public.admin_set_chat_room_sanction(uuid,uuid,text,text,timestamptz,text,uuid)',
             'public.admin_lift_chat_room_sanction(uuid,text,text)', 'public.admin_set_chat_room_role(uuid,uuid,text,text)',
             'public.my_chat_room_restrictions(uuid)']::regprocedure[]) f JOIN pg_proc p ON p.oid = f
           WHERE p.prosecdef AND p.proconfig = ARRAY['search_path=""'] AND pg_get_userbyid(p.proowner) = 'postgres'
             AND NOT has_function_privilege('anon', f, 'EXECUTE') AND has_function_privilege('authenticated', f, 'EXECUTE')), 4,
  'the four new RPCs: SECURITY DEFINER, owned by postgres, pinned search_path, signed-in only');
SELECT is((SELECT count(*)::int FROM unnest(ARRAY['private.chat_room_message_moderated(uuid)', 'private.close_expired_chat_room_sanctions(uuid,uuid)',
             'private.chat_room_sanction_view(public.chat_room_sanctions)']::regprocedure[]) f
           WHERE has_function_privilege('authenticated', f, 'EXECUTE') OR has_function_privilege('anon', f, 'EXECUTE')), 0,
  'the new helpers are server-only');
SELECT ok((SELECT count(*) = 3 FROM pg_proc WHERE proname IN ('admin_set_chat_room_sanction', 'admin_lift_chat_room_sanction', 'admin_set_chat_room_role')
             AND prosrc LIKE '%private.require_admin()%'),
  'every room administration RPC requires a global admin');
SELECT ok(has_function_privilege('authenticated', 'public.submit_report(text,uuid,text,text)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.send_chat_room_message(uuid,text,uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.send_chat_room_message(uuid,text,uuid)', 'EXECUTE'),
  'replaced functions keep their grants');

-- ── 2. Fixtures ─────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT pg_temp.u(n), 'cr2c-' || n || '@example.invalid', json_build_object('username', 'cr2c_user_' || n)::jsonb
  FROM generate_series(1, 14) n;
-- 1 A · 2 B · 3 C · 4 K · 5 X · 6 O · 7 Q · 8 M (admin) · 9 N (admin) · 10 D · 11 S · 12 E · 13–14 spare
INSERT INTO public.admin_users (user_id) VALUES (pg_temp.u(8)), (pg_temp.u(9));
INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (pg_temp.u(2), pg_temp.u(4));
INSERT INTO public.chat_rooms (id, slug, name, access, status, is_listed) VALUES
  (pg_temp.room(), 'cr2c-main', 'Main', 'open', 'active', true),
  (pg_temp.room2(), 'cr2c-other', 'Other', 'open', 'active', true);
INSERT INTO public.chat_room_members (room_id, user_id, role) VALUES
  (pg_temp.room(), pg_temp.u(6), 'owner'), (pg_temp.room(), pg_temp.u(7), 'moderator');
INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES (pg_temp.room(), pg_temp.u(5), 'ban', 'fixture');
INSERT INTO public.chat_room_messages (id, room_id, sender_id, body, client_nonce) VALUES
  (pg_temp.m(1), pg_temp.room(), pg_temp.u(1), 'reportable', '00000000-0000-4000-8000-0000c4e30001'),
  (pg_temp.m(2), pg_temp.room(), pg_temp.u(1), 'deleted before the report', gen_random_uuid()),
  (pg_temp.m(3), pg_temp.room(), pg_temp.u(1), 'to be removed', gen_random_uuid()),
  (pg_temp.m(4), pg_temp.room(), pg_temp.u(1), 'evidence kept', gen_random_uuid()),
  (pg_temp.m(5), pg_temp.room(), pg_temp.u(4), 'from K', gen_random_uuid()),
  (pg_temp.m(6), pg_temp.room(), pg_temp.u(10), 'from D', gen_random_uuid()),
  (pg_temp.m(7), pg_temp.room(), pg_temp.u(3), 'from C', gen_random_uuid());
INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce)
SELECT pg_temp.room(), pg_temp.u(3), 'rate ' || i, gen_random_uuid() FROM generate_series(1, 6) i;
INSERT INTO public.account_lifecycle (user_id, state, mode, requested_at, scheduled_for)
  VALUES (pg_temp.u(10), 'pending_deletion', 'scheduled', now(), now() + interval '30 days');
INSERT INTO public.account_suspensions (user_id, reason_code) VALUES (pg_temp.u(11), 'spam');
UPDATE private.chat_rooms_config SET enabled = true;
SET LOCAL ROLE authenticated;

-- ── 3. Reporting ────────────────────────────────────────────────────────
SELECT is(pg_temp.report(pg_temp.u(2), pg_temp.m(1)), '{"status": "received", "already_reported": false}'::jsonb, 'B reports A''s message');
RESET ROLE;
SELECT ok((SELECT target_type = 'room_message' AND target_owner_id = pg_temp.u(1) AND reporter_id = pg_temp.u(2) AND priority = 'normal'
                  AND evidence ->> 'body' = 'reportable' AND (evidence ->> 'room_id')::uuid = pg_temp.room() AND evidence ? 'created_at'
             FROM public.content_reports WHERE target_id = pg_temp.m(1)),
  'the report stores the type, owner and an evidence snapshot (body, room, time)');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.report(pg_temp.u(2), pg_temp.m(1)), '{"status": "received", "already_reported": true}'::jsonb,
  'reporting again is one open report');
SELECT is(pg_temp.report(pg_temp.u(2), pg_temp.m(1), 'violence') ->> 'already_reported', 'true', 'a more serious reason…');
RESET ROLE;
SELECT ok((SELECT reason = 'violence' AND priority = 'urgent' AND escalated_from_reason = 'spam' FROM public.content_reports WHERE target_id = pg_temp.m(1)),
  '…escalates the same report to urgent (existing rule)');
SELECT is((SELECT count(*)::int FROM public.content_reports WHERE target_id = pg_temp.m(1)), 1, '…still one report');
SET LOCAL ROLE authenticated;

SELECT is(pg_temp.try_as(pg_temp.u(1), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(1), 'spam')),
  '22023 cannot_report_self', 'an author cannot report their own message');
SELECT is(pg_temp.try_as(pg_temp.u(5), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(1), 'spam')),
  'P0002 not_found', 'a collector banned from the room cannot report in it');
SELECT is(pg_temp.try_as(pg_temp.u(2), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(5), 'spam')),
  'P0002 not_found', 'B cannot report K, whom B blocked (hidden from B)');
SELECT is(pg_temp.try_as(pg_temp.u(2), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(6), 'spam')),
  'P0002 not_found', 'a message by an account pending deletion cannot be reported');
SELECT is(pg_temp.try_as(pg_temp.u(2), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', gen_random_uuid(), 'spam')),
  'P0002 not_found', 'an unknown message cannot be reported');
SELECT is(pg_temp.try_as(pg_temp.u(2), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(1), 'not_a_reason')),
  '22023 invalid_reason', 'reasons are the existing ones');
SELECT ok(pg_temp.try_as(pg_temp.u(11), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(7), 'spam')) <> 'ok',
  'a suspended collector cannot report');
SELECT is(pg_temp.try_as(NULL, format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(7), 'spam')),
  '42501 not_authenticated', 'an unauthenticated caller cannot report');

-- Deleted before the report: nothing to report.
SELECT pg_temp.login(pg_temp.u(1));
SELECT lives_ok(format('SELECT public.delete_my_chat_room_message(%L)', pg_temp.m(2)), 'A deletes a message');
SELECT is(pg_temp.try_as(pg_temp.u(2), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(2), 'spam')),
  'P0002 not_found', 'a deleted message cannot be reported');
-- Reported before the deletion: the evidence stays.
SELECT is(pg_temp.report(pg_temp.u(2), pg_temp.m(4)) ->> 'status', 'received', 'B reports another message');
SELECT pg_temp.login(pg_temp.u(1));
SELECT lives_ok(format('SELECT public.delete_my_chat_room_message(%L)', pg_temp.m(4)), 'A then deletes it');
RESET ROLE;
SELECT ok((SELECT evidence ->> 'body' = 'evidence kept' FROM public.content_reports WHERE target_id = pg_temp.m(4)),
  'the report still holds the deleted message''s text');
SELECT ok((SELECT body IS NULL FROM public.chat_room_messages WHERE id = pg_temp.m(4)), '…while the message itself is a tombstone');
SET LOCAL ROLE authenticated;

-- Rate limit: five reports per ten minutes (existing rule).
SELECT is((SELECT count(*)::int FROM (SELECT pg_temp.report(pg_temp.u(12), id) FROM public.chat_room_messages
            WHERE room_id = pg_temp.room() AND body LIKE 'rate %' ORDER BY id LIMIT 5) x), 5, 'E files five reports');
SELECT is(pg_temp.try_as(pg_temp.u(12), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(7), 'spam')),
  '54000 rate_limited', 'the sixth within ten minutes is rate-limited');

-- Gate off: the feature is invisible, so nothing can be reported.
RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = false;
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_as(pg_temp.u(3), format('SELECT public.submit_report(%L, %L, %L)', 'room_message', pg_temp.m(1), 'spam')),
  'P0002 not_found', 'with the gate off, room messages cannot be reported');
RESET ROLE;
UPDATE private.chat_rooms_config SET enabled = true;
SET LOCAL ROLE authenticated;

-- ── 4. Admin queue, hide, remove, restore ───────────────────────────────
RESET ROLE;
CREATE TEMP TABLE rep ON COMMIT DROP AS SELECT id, target_id FROM public.content_reports WHERE target_type = 'room_message';
GRANT SELECT ON rep TO authenticated;
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_as(pg_temp.u(6), format('SELECT public.admin_hide_content(%L, %L)',
  (SELECT id FROM rep WHERE target_id = pg_temp.m(1)), 'pending_review')), '42501 forbidden',
  'a room owner is not an admin');
SELECT is(pg_temp.try_as(pg_temp.u(7), 'SELECT public.admin_report_queue(''open'', ''room_message'')'), '42501 forbidden',
  'a room moderator cannot see the report queue');
SELECT pg_temp.login(pg_temp.u(8));
SELECT lives_ok('SELECT public.admin_report_queue(''open'', ''room_message'')', 'admins can filter the queue by room_message');
SELECT lives_ok('SELECT public.admin_list_reports(ARRAY[''open''], NULL, ''room_message'')', '…and the report list');

SELECT pg_temp.login(pg_temp.u(8));
SELECT is((public.admin_hide_content((SELECT id FROM rep WHERE target_id = pg_temp.m(1)), 'pending_review')) ->> 'state', 'hidden',
  'an admin hides the reported message');
RESET ROLE;
SELECT ok((SELECT state = 'hidden' AND owner_id = pg_temp.u(1) AND created_by = pg_temp.u(8)
           FROM public.moderated_content WHERE target_type = 'room_message' AND target_id = pg_temp.m(1) AND lifted_at IS NULL),
  'the restriction is recorded against the message and its author');
SELECT ok((SELECT action = 'hide' AND admin_id = pg_temp.u(8) AND target_type = 'room_message' AND target_id = pg_temp.m(1)
           FROM public.moderation_actions WHERE target_id = pg_temp.m(1) AND action = 'hide'), 'the hide is in the audit log');
SET LOCAL ROLE authenticated;

SELECT pg_temp.login(pg_temp.u(3));
SELECT ok(NOT EXISTS (SELECT 1 FROM public.chat_room_messages WHERE id = pg_temp.m(1)), 'a hidden message is gone from direct reads');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.room(), NULL, NULL, 100) WHERE id = pg_temp.m(1)),
  '…and from history');
SELECT pg_temp.login(pg_temp.u(2));
SELECT ok(NOT EXISTS (SELECT 1 FROM public.chat_room_messages WHERE id = pg_temp.m(1)), '…including for its reporter');
SELECT pg_temp.login(pg_temp.u(1));
SELECT ok(EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.room(), NULL, NULL, 100) WHERE id = pg_temp.m(1)),
  'its author still sees it (as for all moderated content)…');
SELECT is(public.my_moderation_status('room_message', ARRAY[pg_temp.m(1)]) -> 0 ->> 'state', 'hidden',
  '…and can see that it is hidden');
SELECT is(pg_temp.try_as(pg_temp.u(1), format('SELECT * FROM public.send_chat_room_message(%L, %L, %L)', pg_temp.room(), 'reportable',
  '00000000-0000-4000-8000-0000c4e30001')), '42501 chat_message_unavailable', 'a retry never returns a moderated message');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE client_nonce = '00000000-0000-4000-8000-0000c4e30001'), 1, '…nor inserts one');
SET LOCAL ROLE authenticated;

SELECT pg_temp.login(pg_temp.u(8));
SELECT is((public.admin_remove_content((SELECT id FROM rep WHERE target_id = pg_temp.m(1)), 'violence')) ->> 'state', 'removed',
  'the admin removes it');
RESET ROLE;
SELECT ok((SELECT status = 'actioned' AND resolution = 'content_removed' FROM public.content_reports WHERE target_id = pg_temp.m(1)),
  'the report is actioned');
SELECT ok(EXISTS (SELECT 1 FROM public.moderation_actions WHERE target_id = pg_temp.m(1) AND action = 'remove'), 'the removal is in the audit log');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(3));
SELECT ok(NOT EXISTS (SELECT 1 FROM public.chat_room_messages WHERE id = pg_temp.m(1)), 'a removed message stays filtered');

RESET ROLE;
CREATE TEMP TABLE modid ON COMMIT DROP AS SELECT moderation_id AS id FROM public.content_reports WHERE target_id = pg_temp.m(1);
GRANT SELECT ON modid TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(8));
SELECT is((public.admin_restore_content((SELECT id FROM modid),
            'resolved_in_error', NULL, 'overturn')) ->> 'changed', 'true', 'the admin restores it');
SELECT pg_temp.login(pg_temp.u(3));
SELECT ok(EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.room(), NULL, NULL, 100) WHERE id = pg_temp.m(1)),
  'a restored message is visible again');
RESET ROLE;
SELECT ok(EXISTS (SELECT 1 FROM public.moderation_actions WHERE target_id = pg_temp.m(1) AND action = 'restore'), 'the restore is in the audit log');
SET LOCAL ROLE authenticated;

SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_hide_content(%L, %L)', (SELECT id FROM rep WHERE target_id = pg_temp.m(4)),
  'pending_review')), 'PT409 target_not_found', 'a message its author has since deleted cannot be hidden (close the report instead)');
SELECT pg_temp.login(pg_temp.u(8));
SELECT lives_ok(format('SELECT public.admin_place_legal_hold(%L, %L, %L, %L, now() + interval ''30 days'')', 'report',
  (SELECT id FROM rep WHERE target_id = pg_temp.m(4)), 'litigation', 'cr2c test hold'), 'a legal hold can be placed on a room-message report');
RESET ROLE;
SELECT ok(EXISTS (SELECT 1 FROM public.moderation_actions WHERE action = 'place_legal_hold' AND target_type = 'room_message' AND target_id = pg_temp.m(4)),
  '…and is audited against the room message');
SET LOCAL ROLE authenticated;

-- ── 5. Room sanctions ───────────────────────────────────────────────────
SELECT is(pg_temp.try_as(pg_temp.u(6), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), pg_temp.u(3), 'mute', 'spam')),
  '42501 forbidden', 'a room owner cannot sanction');
SELECT is(pg_temp.try_as(pg_temp.u(7), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), pg_temp.u(3), 'mute', 'spam')),
  '42501 forbidden', 'a room moderator cannot sanction');
SELECT is(pg_temp.try_as(pg_temp.u(3), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), pg_temp.u(2), 'ban', 'spam')),
  '42501 forbidden', 'an ordinary collector cannot sanction');
SELECT throws_ok(format('INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason) VALUES (%L, %L, %L, %L)',
  pg_temp.room(), pg_temp.u(2), 'ban', 'direct'), '42501', NULL, 'nor write sanctions directly');

SELECT pg_temp.login(pg_temp.u(8));
CREATE TEMP TABLE mute_c ON COMMIT DROP AS
  SELECT public.admin_set_chat_room_sanction(pg_temp.room(), pg_temp.u(3), 'mute', 'spam', now() + interval '1 hour', 'first warning') AS v;
SELECT ok((SELECT (v ->> 'active')::boolean AND v ->> 'kind' = 'mute' AND (v ->> 'indefinite')::boolean = false FROM mute_c),
  'an admin mutes C for an hour');
SELECT is(pg_temp.try_as(pg_temp.u(3), format('SELECT * FROM public.send_chat_room_message(%L, %L, gen_random_uuid())', pg_temp.room(), 'muted?')),
  '42501 chat_muted', 'C cannot send');
SELECT pg_temp.login(pg_temp.u(3));
SELECT ok(EXISTS (SELECT 1 FROM public.list_chat_room_messages(pg_temp.room())), '…but can still read');
SELECT results_eq('SELECT room_id, kind, expires_at IS NOT NULL FROM public.my_chat_room_restrictions()',
  format('VALUES (%L::uuid, %L::text, true)', pg_temp.room(), 'mute'), 'C sees their own mute and when it ends');
SELECT is((SELECT array_agg(x ORDER BY x) FROM unnest((SELECT proargnames FROM pg_proc WHERE proname = 'my_chat_room_restrictions')) x),
  ARRAY['expires_at', 'kind', 'p_room_id', 'room_id', 'since'], '…with kind, room and dates only (no reason, note or admin)');
SELECT is((SELECT count(*)::int FROM public.my_chat_room_restrictions(pg_temp.room2())), 0, 'the room filter works');
SELECT pg_temp.login(pg_temp.u(2));
SELECT is((SELECT count(*)::int FROM public.my_chat_room_restrictions()), 0, 'B sees none of C''s restrictions');

SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), pg_temp.u(3), 'mute', 'spam')),
  'PT409 already_sanctioned', 'a second active mute is refused');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L, now() + interval ''1 minute'')', pg_temp.room(), pg_temp.u(2), 'mute', 'spam')),
  '22023 invalid_expiry', 'a sanction shorter than 5 minutes is refused');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L, now() + interval ''400 days'')', pg_temp.room(), pg_temp.u(2), 'mute', 'spam')),
  '22023 invalid_expiry', 'a temporary sanction longer than a year is refused');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), pg_temp.u(2), 'kick', 'spam')),
  '22023 invalid_kind', 'only mute and ban exist');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), pg_temp.u(2), 'mute', 'because')),
  '22023 invalid_reason_code', 'reason codes are validated');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), pg_temp.u(8), 'mute', 'spam')),
  '22023 cannot_sanction_self', 'an admin cannot sanction themselves');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), pg_temp.u(9), 'mute', 'spam')),
  '22023 cannot_sanction_admin', '…or another admin');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), gen_random_uuid(), 'mute', 'spam')),
  'PT404 not_found', 'an unknown collector is refused');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', gen_random_uuid(), pg_temp.u(2), 'mute', 'spam')),
  'PT404 room_not_found', 'an unknown room is refused');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L, NULL, NULL, %L)', pg_temp.room(), pg_temp.u(2), 'mute', 'spam',
  (SELECT id FROM rep WHERE target_id = pg_temp.m(1)))), '22023 report_mismatch', 'a report about someone else cannot back a sanction');

-- Permanent ban, linked to a report about the collector.
SELECT pg_temp.login(pg_temp.u(8));
SELECT ok((SELECT (v ->> 'indefinite')::boolean FROM (SELECT public.admin_set_chat_room_sanction(pg_temp.room(), pg_temp.u(1), 'ban', 'violence',
             NULL, 'linked to report', (SELECT id FROM rep WHERE target_id = pg_temp.m(1))) AS v) x), 'an admin bans A permanently, citing the report');
SELECT pg_temp.login(pg_temp.u(1));
SELECT ok(NOT private.can_read_chat_room(pg_temp.room()), 'A can no longer read the room');
SELECT results_eq('SELECT kind, expires_at IS NULL FROM public.my_chat_room_restrictions()', $$VALUES ('ban'::text, true)$$,
  'A can see they are banned, permanently');
SELECT ok(private.can_read_chat_room(pg_temp.room2()), '…in that room only');

-- Lifting.
SELECT is(pg_temp.try_as(pg_temp.u(6), format('SELECT public.admin_lift_chat_room_sanction(%L, %L)', (SELECT (v ->> 'sanction_id')::uuid FROM mute_c), 'appeal_granted')),
  '42501 forbidden', 'a room owner cannot lift a sanction');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_lift_chat_room_sanction(%L, %L)', (SELECT (v ->> 'sanction_id')::uuid FROM mute_c), 'whatever')),
  '22023 invalid_reason_code', 'lift reasons are validated');
SELECT pg_temp.login(pg_temp.u(8));
SELECT is((public.admin_lift_chat_room_sanction((SELECT (v ->> 'sanction_id')::uuid FROM mute_c), 'appeal_granted', 'ok now')) ->> 'active', 'false',
  'an admin lifts C''s mute');
SELECT is(pg_temp.try_as(pg_temp.u(3), format('SELECT * FROM public.send_chat_room_message(%L, %L, gen_random_uuid())', pg_temp.room(), 'unmuted')),
  'ok', 'C can send again');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_lift_chat_room_sanction(%L, %L)', (SELECT (v ->> 'sanction_id')::uuid FROM mute_c), 'appeal_granted')),
  'PT409 not_active', 'a lifted sanction cannot be lifted again');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_lift_chat_room_sanction(%L, %L)', gen_random_uuid(), 'appeal_granted')),
  'PT404 not_found', 'an unknown sanction is refused');

-- Expiry.
RESET ROLE;
INSERT INTO public.chat_room_sanctions (id, room_id, user_id, kind, reason, created_at, expires_at) VALUES
  ('00000000-0000-4000-8000-0000c4e40001', pg_temp.room(), pg_temp.u(2), 'mute', 'spam', now() - interval '2 days', now() - interval '1 day');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try_as(pg_temp.u(2), format('SELECT * FROM public.send_chat_room_message(%L, %L, gen_random_uuid())', pg_temp.room(), 'expired mute')),
  'ok', 'an expired mute no longer applies');
SELECT pg_temp.login(pg_temp.u(2));
SELECT is((SELECT count(*)::int FROM public.my_chat_room_restrictions()), 0, '…and is not listed as a restriction');
SELECT is(pg_temp.try_as(pg_temp.u(8), $$SELECT public.admin_lift_chat_room_sanction('00000000-0000-4000-8000-0000c4e40001', 'appeal_granted')$$),
  'PT409 not_active', 'an expired sanction cannot be lifted');
SELECT pg_temp.login(pg_temp.u(8));
SELECT lives_ok(format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L, now() + interval ''10 minutes'')', pg_temp.room(), pg_temp.u(2), 'mute', 'spam'),
  'a new mute can be set once the old one has expired');
RESET ROLE;
SELECT ok((SELECT lifted_at = expires_at AND lift_reason = 'expired' AND lifted_by IS NULL FROM public.chat_room_sanctions
            WHERE id = '00000000-0000-4000-8000-0000c4e40001'), '…and the expired one is closed as expired');
SET LOCAL ROLE authenticated;

-- ── 6. Room roles ───────────────────────────────────────────────────────
SELECT is(pg_temp.try_as(pg_temp.u(6), format('SELECT public.admin_set_chat_room_role(%L, %L, %L)', pg_temp.room(), pg_temp.u(6), 'moderator')),
  '42501 forbidden', 'a room owner cannot assign roles');
SELECT is(pg_temp.try_as(pg_temp.u(7), format('SELECT public.admin_set_chat_room_role(%L, %L, %L)', pg_temp.room(), pg_temp.u(7), 'owner')),
  '42501 forbidden', 'a room moderator cannot promote themselves');
SELECT is(pg_temp.try_as(pg_temp.u(3), format('UPDATE public.chat_room_members SET role = %L WHERE user_id = %L', 'owner', pg_temp.u(3))),
  '42501 permission denied for table chat_room_members', 'nor can anyone update roles directly');
SELECT pg_temp.login(pg_temp.u(8));
SELECT ok((SELECT (v ->> 'changed')::boolean AND v ->> 'role' = 'moderator' AND v ->> 'previous_role' = 'member'
           FROM (SELECT public.admin_set_chat_room_role(pg_temp.room(), pg_temp.u(3), 'moderator', 'trusted') AS v) x),
  'an admin makes C a moderator');
SELECT pg_temp.login(pg_temp.u(3));
SELECT is((SELECT DISTINCT sender_badge FROM public.list_chat_room_messages(pg_temp.room(), NULL, NULL, 100) WHERE sender_id = pg_temp.u(3)), 'moderator',
  'C''s messages now carry the moderator badge');
SELECT is(pg_temp.try_as(pg_temp.u(3), format('SELECT public.admin_set_chat_room_sanction(%L, %L, %L, %L)', pg_temp.room(), pg_temp.u(2), 'mute', 'spam')),
  '42501 forbidden', 'the moderator role grants no admin power');
SELECT pg_temp.login(pg_temp.u(8));
SELECT is((public.admin_set_chat_room_role(pg_temp.room(), pg_temp.u(3), 'moderator')) ->> 'changed', 'false', 'setting the same role again changes nothing');
SELECT is((public.admin_set_chat_room_role(pg_temp.room(), pg_temp.u(3), 'member')) ->> 'previous_role', 'moderator', 'an admin demotes C');
SELECT pg_temp.login(pg_temp.u(3));
SELECT is((SELECT count(*)::int FROM public.list_chat_room_messages(pg_temp.room(), NULL, NULL, 100) WHERE sender_badge IS NOT NULL AND sender_id = pg_temp.u(3)), 0,
  'C''s badge is gone');
SELECT pg_temp.login(pg_temp.u(8));
SELECT is((public.admin_set_chat_room_role(pg_temp.room2(), pg_temp.u(13), 'owner')) ->> 'previous_role', NULL, 'an admin can assign a role to a non-member');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_role(%L, %L, %L)', pg_temp.room(), pg_temp.u(2), 'admin')),
  '22023 invalid_role', 'only member, moderator and owner exist');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_role(%L, %L, %L)', pg_temp.room(), pg_temp.u(11), 'moderator')),
  'PT409 account_unavailable', 'a suspended collector cannot be given a staff role');
SELECT is(pg_temp.try_as(pg_temp.u(8), format('SELECT public.admin_set_chat_room_role(%L, %L, %L)', pg_temp.room(), gen_random_uuid(), 'member')),
  'PT404 not_found', 'an unknown collector is refused');

-- ── 7. Audit log ────────────────────────────────────────────────────────
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.moderation_actions WHERE action = 'room_sanction' AND admin_id = pg_temp.u(8)), 3,
  'every sanction is logged (C muted, A banned, B muted)');
SELECT ok((SELECT bool_and(target_type = 'profile' AND target_id = target_owner_id AND metadata ? 'room_id' AND metadata ? 'sanction_id'
                           AND metadata ? 'kind') FROM public.moderation_actions WHERE action = 'room_sanction' AND admin_id = pg_temp.u(8)),
  '…against the collector, with room, sanction and kind');
SELECT ok((SELECT note = 'first warning' AND reason_code = 'spam' FROM public.moderation_actions WHERE action = 'room_sanction' AND target_id = pg_temp.u(3)),
  '…with the reason code and the private note');
SELECT ok((SELECT report_id = (SELECT id FROM rep WHERE target_id = pg_temp.m(1)) FROM public.moderation_actions WHERE action = 'room_sanction' AND target_id = pg_temp.u(1)),
  '…and the report it cites');
SELECT is((SELECT count(*)::int FROM public.moderation_actions WHERE action = 'room_sanction_lift' AND target_id = pg_temp.u(3) AND reason_code = 'appeal_granted'), 1,
  'the lift is logged');
SELECT is((SELECT array_agg(metadata ->> 'role' ORDER BY created_at) FROM public.moderation_actions WHERE action = 'room_role' AND target_id = pg_temp.u(3)),
  ARRAY['moderator', 'member'], 'each role change is logged once (no-op changes are not)');
-- Scoped to this file's own actors (the 14 fixture accounts): audit rows are
-- append-only, so legitimate rows left in a shared local database by earlier
-- manual testing must not count. Every fixture actor but u(8) was refused.
SELECT is((SELECT count(*)::int FROM public.moderation_actions WHERE action IN ('room_sanction', 'room_sanction_lift', 'room_role')
             AND admin_id IN (SELECT pg_temp.u(n) FROM generate_series(1, 14) n)
             AND admin_id <> pg_temp.u(8)), 0, 'refused attempts leave no audit rows');
SELECT throws_ok(format('UPDATE public.moderation_actions SET note = %L WHERE action = %L', 'edited', 'room_role'), '42501', 'moderation_actions_append_only',
  'the audit log stays append-only');

-- ── 8. Account lifecycle ────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(pg_temp.u(11));
SELECT is(pg_temp.try_as(pg_temp.u(11), 'SELECT * FROM public.my_chat_room_restrictions()'), '42501 account_suspended',
  'a suspended collector is refused (as by every chat RPC)');
SELECT pg_temp.login(pg_temp.u(2));
SELECT ok(NOT EXISTS (SELECT 1 FROM public.chat_room_messages WHERE sender_id IN (pg_temp.u(10), pg_temp.u(4))),
  'pending-deletion authors and blocked collectors stay hidden');
RESET ROLE;
INSERT INTO public.chat_room_pins (user_id, room_id) VALUES (pg_temp.u(1), pg_temp.room2());
INSERT INTO public.chat_room_members (room_id, user_id) VALUES (pg_temp.room2(), pg_temp.u(1));
DELETE FROM auth.users WHERE id = pg_temp.u(1);
SELECT is((SELECT count(*)::int FROM public.chat_room_messages WHERE sender_id = pg_temp.u(1)), 0, 'permanent deletion removes the author''s messages');
SELECT is((SELECT count(*)::int FROM public.chat_room_members WHERE user_id = pg_temp.u(1))
        + (SELECT count(*)::int FROM public.chat_room_pins WHERE user_id = pg_temp.u(1))
        + (SELECT count(*)::int FROM public.chat_room_sanctions WHERE user_id = pg_temp.u(1)), 0, '…memberships, pins and sanctions');
SELECT ok((SELECT bool_and(target_owner_id IS NULL AND evidence ->> 'body' IS NOT NULL) FROM public.content_reports
            WHERE target_id IN (pg_temp.m(1), pg_temp.m(4))), 'reports keep their evidence snapshots, unlinked from the account');
SELECT ok(EXISTS (SELECT 1 FROM private.moderation_legal_holds WHERE subject_kind = 'report'
                    AND subject_id = (SELECT id FROM rep WHERE target_id = pg_temp.m(4)) AND released_at IS NULL),
  'the legal hold on a report survives the deletion');
SELECT ok((SELECT owner_id IS NULL FROM public.moderated_content WHERE target_type = 'room_message' AND target_id = pg_temp.m(1)),
  'the moderation record stays, unlinked from the account');
SELECT ok((SELECT count(*) > 0 FROM public.moderation_actions WHERE target_id = pg_temp.m(1)), 'the audit log stays');

SELECT * FROM finish();
ROLLBACK;

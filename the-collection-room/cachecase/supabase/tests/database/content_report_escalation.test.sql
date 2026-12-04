-- pgTAP test for 20261206120000_content_report_escalation.sql: a more serious
-- re-report escalates the reporter's open report (never downgrades it, never
-- duplicates it), enforced by the database.
-- Run against a LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back.

BEGIN;
SELECT plan(53);

CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid) TO authenticated;

-- One report row of reporter p_reporter on target p_target, as text.
CREATE FUNCTION pg_temp.rep(p_reporter uuid, p_target uuid) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  SELECT string_agg(reason || '|' || priority || '|' || status || '|' || COALESCE(escalated_from_reason, '-')
                    || '|' || (escalated_at IS NOT NULL)::text, ';'
                    -- closed reports first: created_at alone ties inside one test transaction
                    ORDER BY created_at, status IN ('open', 'reviewing'), reason)
    FROM public.content_reports WHERE reporter_id = p_reporter AND target_id = p_target;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.rep(uuid, uuid) TO authenticated;

-- ── 1. Shape ────────────────────────────────────────────────────────────
SELECT has_column('public', 'content_reports', 'escalated_from_reason', 'escalated_from_reason column');
SELECT has_column('public', 'content_reports', 'escalated_at', 'escalated_at column');
SELECT has_column('public', 'content_reports', 'escalation_details', 'escalation_details column');
SELECT is(ARRAY[private.report_reason_severity('child_safety'), private.report_reason_severity('self_harm'),
                private.report_reason_severity('violence'), private.report_reason_severity('spam'), private.report_reason_severity('other')],
          ARRAY[3, 2, 2, 1, 1], 'severity: child_safety 3; self_harm, violence 2; others 1');
SELECT ok(NOT has_function_privilege('authenticated', 'private.report_reason_severity(text)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'private.content_report_escalation_allowed(public.content_reports, public.content_reports)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'private.content_report_escalation_allowed(public.content_reports, public.content_reports)', 'EXECUTE'),
  'the new helpers are not executable by clients');
SELECT ok((SELECT prosecdef AND proconfig = ARRAY['search_path=""'] FROM pg_proc WHERE oid = 'private.file_content_report(text,uuid,text,text)'::regprocedure)
      AND (SELECT prosecdef AND proconfig = ARRAY['search_path=""'] FROM pg_proc WHERE oid = 'private.content_reports_guard_update()'::regprocedure),
  'filing helper and guard keep SECURITY DEFINER with an empty search_path');
SELECT ok(has_function_privilege('authenticated', 'private.file_content_report(text,uuid,text,text)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'private.file_content_report(text,uuid,text,text)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.submit_report(text,uuid,text,text)', 'EXECUTE'),
  'grants unchanged: signed-in callers only');

-- ── Fixtures: A, S report; B owns posts; M is an admin ─────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000e5000001', 'esc-a@example.invalid', '{"username":"esc_a"}'),
  ('00000000-0000-4000-8000-0000e5000002', 'esc-b@example.invalid', '{"username":"esc_b"}'),
  ('00000000-0000-4000-8000-0000e5000003', 'esc-s@example.invalid', '{"username":"esc_s"}'),
  ('00000000-0000-4000-8000-0000e5000004', 'esc-m@example.invalid', '{"username":"esc_m"}');
INSERT INTO public.admin_users (user_id) VALUES ('00000000-0000-4000-8000-0000e5000004');
INSERT INTO public.posts (id, user_id, content, post_type) VALUES
  ('00000000-0000-4000-8000-0000e5d00001', '00000000-0000-4000-8000-0000e5000002', 'esc p1', 'text'),
  ('00000000-0000-4000-8000-0000e5d00002', '00000000-0000-4000-8000-0000e5000002', 'esc p2', 'text'),
  ('00000000-0000-4000-8000-0000e5d00003', '00000000-0000-4000-8000-0000e5000002', 'esc p3', 'text'),
  ('00000000-0000-4000-8000-0000e5d00004', '00000000-0000-4000-8000-0000e5000002', 'esc p4', 'text'),
  ('00000000-0000-4000-8000-0000e5d00005', '00000000-0000-4000-8000-0000e5000002', 'esc p5', 'text'),
  ('00000000-0000-4000-8000-0000e5d00006', '00000000-0000-4000-8000-0000e5000002', 'esc p6', 'text'),
  ('00000000-0000-4000-8000-0000e5d00007', '00000000-0000-4000-8000-0000e5000002', 'esc p7', 'text');
CREATE TEMP TABLE mq_before AS SELECT count(*) AS n FROM private.media_quarantine;
GRANT SELECT ON mq_before TO authenticated;
CREATE TEMP TABLE ev AS SELECT NULL::jsonb AS evidence, NULL::text AS version, NULL::text AS rid;
GRANT ALL ON ev TO authenticated;

-- ── 2. Ordinary → child safety (1) ──────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000e5000001');
SELECT is(public.submit_report('post', '00000000-0000-4000-8000-0000e5d00001', 'spam', 'first look'),
  '{"status": "received", "already_reported": false}'::jsonb, 'A reports p1 as spam');
RESET ROLE;
-- Backdate it (test-only time travel; created_at is immutable, so triggers off).
SET LOCAL session_replication_role = replica;
UPDATE public.content_reports SET created_at = created_at - interval '2 hours', updated_at = updated_at - interval '2 hours'
 WHERE target_id = '00000000-0000-4000-8000-0000e5d00001';
SET LOCAL session_replication_role = DEFAULT;
UPDATE ev SET evidence = (SELECT evidence FROM public.content_reports WHERE target_id = '00000000-0000-4000-8000-0000e5d00001'),
              version = (SELECT private.report_review_version(r) FROM public.content_reports r WHERE target_id = '00000000-0000-4000-8000-0000e5d00001'),
              rid = (SELECT id::text FROM public.content_reports WHERE target_id = '00000000-0000-4000-8000-0000e5d00001');
SELECT ok(NOT EXISTS (SELECT 1 FROM private.moderation_monitoring_evaluate() WHERE code = 'urgent_reports_overdue'),
  'monitoring: a 2-hour-old NORMAL report is not an urgent issue');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000e5000001');
SELECT is(public.submit_report('post', '00000000-0000-4000-8000-0000e5d00001', 'child_safety', '  this is a child  '),
  '{"status": "received", "already_reported": true}'::jsonb, 'child-safety re-report: the same neutral answer');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00001'),
  'child_safety|urgent|open|spam|true', '…escalated in place: reason child_safety, urgent, original reason kept');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.content_reports WHERE target_id = '00000000-0000-4000-8000-0000e5d00001'), 1, '…no second report row');
SELECT is((SELECT evidence FROM public.content_reports WHERE target_id = '00000000-0000-4000-8000-0000e5d00001'), (SELECT evidence FROM ev),
  '…evidence unchanged');
SELECT is((SELECT details || ' / ' || escalation_details FROM public.content_reports WHERE target_id = '00000000-0000-4000-8000-0000e5d00001'),
  'first look / this is a child', '…original details kept; the new details stored separately (trimmed)');
SELECT ok(private.report_is_child_safety((SELECT id FROM public.content_reports WHERE target_id = '00000000-0000-4000-8000-0000e5d00001')),
  '…now treated as child safety (evidence retention, enforcement flags)');
SELECT isnt((SELECT private.report_review_version(r) FROM public.content_reports r WHERE target_id = '00000000-0000-4000-8000-0000e5d00001'),
  (SELECT version FROM ev), '…its review version changed (an admin acting on the old view gets report_changed)');
SELECT is((SELECT item_count FROM private.moderation_monitoring_evaluate() WHERE code = 'urgent_reports_overdue'), 1,
  'monitoring: the escalated report is an urgent_reports_overdue issue at once (its age counts from filing)');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000e5000004');
SELECT ok(public.admin_report_queue('open', NULL, NULL, 'urgent', NULL, NULL, 50, NULL)::text LIKE '%' || (SELECT rid FROM ev) || '%',
  'admin queue: it appears under urgent');

-- ── 3. Ordinary → self-harm, ordinary → violence (2) ────────────────────
SELECT pg_temp.login('00000000-0000-4000-8000-0000e5000001');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00002', 'harassment'))->>'already_reported', 'false', 'A reports p2 as harassment');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00002', 'self_harm'))->>'already_reported', 'true', '…then as self-harm');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00002'),
  'self_harm|urgent|open|harassment|true', '…escalated to self_harm, urgent');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00003', 'hate'))->>'already_reported', 'false', 'A reports p3 as hate');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00003', 'violence'))->>'already_reported', 'true', '…then as violence');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00003'),
  'violence|urgent|open|hate|true', '…escalated to violence, urgent');

-- ── 4. Urgent → less (or equally) serious: no change; violence → child safety (3)
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00003', 'spam'))->>'already_reported', 'true', 'violence report re-reported as spam');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00003', 'self_harm'))->>'already_reported', 'true', '…and as self_harm (same severity)');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00003'),
  'violence|urgent|open|hate|true', '…never downgraded, not changed sideways');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00003', 'child_safety'))->>'already_reported', 'true', '…then as child_safety');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00003'),
  'child_safety|urgent|open|hate|true', '…escalated again; the ORIGINAL reason (hate) is kept');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00001', 'violence'))->>'already_reported', 'true', 'child_safety report re-reported as violence');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00001'),
  'child_safety|urgent|open|spam|true', '…unchanged');
RESET ROLE;
-- Backdate A's earlier reports so the per-reporter rate limit (5 / 10 min) doesn't interfere.
SET LOCAL session_replication_role = replica;
UPDATE public.content_reports SET created_at = created_at - interval '11 minutes' WHERE reporter_id = '00000000-0000-4000-8000-0000e5000001' AND created_at > now() - interval '11 minutes';
SET LOCAL session_replication_role = DEFAULT;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000e5000001');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00004', 'child_safety'))->>'already_reported', 'false', 'A reports p4 as child_safety');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00004', 'spam'))->>'already_reported', 'true', '…then as spam');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00004'),
  'child_safety|urgent|open|-|false', '…an urgent report is never downgraded or marked escalated');

-- ── 5. Duplicate ordinary reports (4) ───────────────────────────────────
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00005', 'spam'))->>'already_reported', 'false', 'A reports p5 as spam');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00005', 'hate'))->>'already_reported', 'true', '…then as hate');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00005', 'spam'))->>'already_reported', 'true', '…then as spam again');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00005'),
  'spam|normal|open|-|false', '…one normal report, unchanged (ordinary → ordinary does not escalate)');

-- ── 6. Different reporters (5) ──────────────────────────────────────────
SELECT pg_temp.login('00000000-0000-4000-8000-0000e5000003');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00005', 'child_safety'))->>'already_reported', 'false',
  'S reports p5 as child_safety: a separate report');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000003', '00000000-0000-4000-8000-0000e5d00005'), 'child_safety|urgent|open|-|false', '…S''s report is urgent');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00005'), 'spam|normal|open|-|false', '…A''s report is untouched');

-- ── 7. A closed report: a new report, not an escalation ─────────────────
RESET ROLE;
UPDATE public.content_reports SET status = 'dismissed', reviewed_at = now(), reviewed_by = '00000000-0000-4000-8000-0000e5000004',
       resolution = 'no_violation', resolution_reason = 'within_guidelines', evidence_purge_after = now() + interval '90 days'
 WHERE reporter_id = '00000000-0000-4000-8000-0000e5000003' AND target_id = '00000000-0000-4000-8000-0000e5d00005';
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000e5000001');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00006', 'spam'))->>'already_reported', 'false', 'A reports p6 as spam');
RESET ROLE;
UPDATE public.content_reports SET status = 'dismissed', reviewed_at = now(), reviewed_by = '00000000-0000-4000-8000-0000e5000004',
       resolution = 'no_violation', resolution_reason = 'within_guidelines', evidence_purge_after = now() + interval '90 days'
 WHERE reporter_id = '00000000-0000-4000-8000-0000e5000001' AND target_id = '00000000-0000-4000-8000-0000e5d00006';
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000e5000001');
SELECT is((public.submit_report('post', '00000000-0000-4000-8000-0000e5d00006', 'child_safety'))->>'already_reported', 'false',
  'after dismissal, a child-safety report is a NEW report');
SELECT is(pg_temp.rep('00000000-0000-4000-8000-0000e5000001', '00000000-0000-4000-8000-0000e5d00006'),
  'spam|normal|dismissed|-|false;child_safety|urgent|open|-|false', '…the dismissed one is not altered');

-- ── 8. Unauthorized attempts (6) ────────────────────────────────────────
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.submit_report('post', '00000000-0000-4000-8000-0000e5d00007', 'child_safety') $$, '42501', NULL,
  'signed-out callers cannot report or escalate');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000e5000001');
SELECT throws_ok($$ UPDATE public.content_reports SET priority = 'urgent' WHERE target_id = '00000000-0000-4000-8000-0000e5d00005' $$, '42501', NULL,
  'a collector cannot update a report directly');
SELECT throws_ok($$ SELECT private.content_report_escalation_allowed(r, r) FROM public.content_reports r LIMIT 1 $$, '42501', NULL,
  'a collector cannot call the escalation check');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT throws_ok($$ UPDATE public.content_reports SET priority = 'urgent'
                    WHERE reporter_id = '00000000-0000-4000-8000-0000e5000001' AND target_id = '00000000-0000-4000-8000-0000e5d00005' $$,
  '42501', NULL, 'the service role cannot change priority (no table privilege at all)');
SELECT throws_ok($$ UPDATE public.content_reports SET reason = 'child_safety', priority = 'urgent', escalated_from_reason = 'spam', escalated_at = now()
                    WHERE reporter_id = '00000000-0000-4000-8000-0000e5000001' AND target_id = '00000000-0000-4000-8000-0000e5d00005' $$,
  '42501', NULL, '…nor forge an escalation');
RESET ROLE;
-- The database owner (no API role) is still bound by the guard without the filing path's marker.
SELECT throws_ok($$ UPDATE public.content_reports SET reason = 'child_safety', priority = 'urgent', escalated_from_reason = 'spam', escalated_at = now()
                    WHERE reporter_id = '00000000-0000-4000-8000-0000e5000001' AND target_id = '00000000-0000-4000-8000-0000e5d00005' $$,
  '42501', 'content_report_immutable', 'without the filing path''s marker even a well-formed escalation is refused by the guard');
-- Even with the marker set, only an upward, consistent transition is accepted.
SELECT set_config('cachecase.report_escalation',
  (SELECT id::text FROM public.content_reports WHERE reporter_id = '00000000-0000-4000-8000-0000e5000001' AND target_id = '00000000-0000-4000-8000-0000e5d00001'), true);
SELECT throws_ok($$ UPDATE public.content_reports SET reason = 'spam', priority = 'normal', escalated_at = now()
                    WHERE reporter_id = '00000000-0000-4000-8000-0000e5000001' AND target_id = '00000000-0000-4000-8000-0000e5d00001' $$,
  '42501', 'content_report_immutable', 'with the marker, a downgrade is still refused');
SELECT throws_ok($$ UPDATE public.content_reports SET details = 'rewritten'
                    WHERE reporter_id = '00000000-0000-4000-8000-0000e5000001' AND target_id = '00000000-0000-4000-8000-0000e5d00001' $$,
  '42501', 'content_report_immutable', 'with the marker, original details stay immutable');
SELECT set_config('cachecase.report_escalation', '', true);

-- ── 9. Reports never quarantine (8) ─────────────────────────────────────
SELECT is((SELECT count(*) FROM private.media_quarantine), (SELECT n FROM mq_before),
  'no media quarantine job was queued by any report or escalation');

SELECT * FROM finish();
ROLLBACK;

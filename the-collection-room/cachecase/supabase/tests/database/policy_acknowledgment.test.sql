-- pgTAP test for 20261205113000_policy_acknowledgment.sql (existing accounts
-- must acknowledge the required policies; Guidelines version in every
-- agreement; owner-controlled activation).
-- Run against a LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back.

BEGIN;
SELECT plan(56);

-- ── Helpers ─────────────────────────────────────────────────────────────
CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid) TO authenticated;
CREATE FUNCTION pg_temp.logout() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.logout() TO authenticated;
CREATE FUNCTION pg_temp.h(p text) RETURNS text LANGUAGE sql AS $$ SELECT encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

-- ── 1. Shape and privileges ─────────────────────────────────────────────
SELECT has_table('private', 'policy_requirements', 'private.policy_requirements exists');
SELECT ok(NOT has_table_privilege('anon', 'private.policy_requirements', 'SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege('authenticated', 'private.policy_requirements', 'SELECT,INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege('service_role', 'private.policy_requirements', 'SELECT,INSERT,UPDATE,DELETE'),
  'only the owner can read or set the required versions');
SELECT throws_ok($$ INSERT INTO private.policy_requirements (terms_version, privacy_version, guidelines_version, effective_at)
                    VALUES ('draft', '2027-01-01', '2027-01-01', now()) $$, '23514', NULL, 'a draft can never be a required version');
SELECT throws_ok($$ INSERT INTO private.policy_requirements (terms_version, privacy_version, guidelines_version, minimum_age, effective_at)
                    VALUES ('2027-01-01', '2027-01-01', '2027-01-01', 17, now()) $$, '23514', NULL, 'the minimum age can never be under 18');
SELECT col_not_null('public', 'policy_acceptances', 'guidelines_version', 'every agreement records the Community Guidelines version');
SELECT ok((SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'policy_acceptances_context_check') LIKE '%acknowledgment%',
  'context is signup or acknowledgment');
SELECT ok(has_function_privilege('authenticated', 'public.my_policy_status()', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.my_policy_status()', 'EXECUTE'), 'my_policy_status: signed-in callers only');
SELECT ok(has_function_privilege('authenticated', 'public.acknowledge_policies(text,text,text,integer)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.acknowledge_policies(text,text,text,integer)', 'EXECUTE'), 'acknowledge_policies: signed-in callers only');
SELECT ok((SELECT bool_and(prosecdef AND proconfig = ARRAY['search_path=""']) FROM pg_proc
            WHERE oid IN ('private.caller_policy_pending()'::regprocedure, 'public.my_policy_status()'::regprocedure,
                          'public.acknowledge_policies(text,text,text,integer)'::regprocedure)),
  'the new functions are SECURITY DEFINER with an empty search_path');
SELECT is((SELECT count(*)::int FROM pg_proc WHERE proname = 'redeem_waitlist_invite_with_consent'), 1,
  'one signup function: the 6-argument version (with the Guidelines version)');
SELECT ok(NOT has_function_privilege('authenticated', 'public.redeem_waitlist_invite_with_consent(text,uuid,text,text,text,integer)', 'EXECUTE')
      AND has_function_privilege('service_role', 'public.redeem_waitlist_invite_with_consent(text,uuid,text,text,text,integer)', 'EXECUTE'),
  'signup still runs only through the service role');
SELECT ok(NOT has_function_privilege('authenticated', 'public.signup_policy_requirement_met(text,text,text,integer)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.signup_policy_requirement_met(text,text,text,integer)', 'EXECUTE')
      AND has_function_privilege('service_role', 'public.signup_policy_requirement_met(text,text,text,integer)', 'EXECUTE'),
  'the sign-up pre-check is service role only');
SELECT ok(public.signup_policy_requirement_met('draft', 'draft', 'draft', 18), 'no active requirement: the pre-check passes');

-- ── 2. Fixtures ─────────────────────────────────────────────────────────
-- A: an existing account (no agreement). B: signed up agreeing to V1.
-- D: another collector. E: pending deletion. W: a new signup.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000ac000001', 'pa-a@example.invalid', '{"username":"pa_a"}'),
  ('00000000-0000-4000-8000-0000ac000002', 'pa-b@example.invalid', '{"username":"pa_b"}'),
  ('00000000-0000-4000-8000-0000ac000004', 'pa-d@example.invalid', '{"username":"pa_d"}'),
  ('00000000-0000-4000-8000-0000ac000005', 'pa-e@example.invalid', '{"username":"pa_e"}'),
  ('00000000-0000-4000-8000-0000ac000006', 'pa-w@example.invalid', '{"username":"pa_w"}');
INSERT INTO public.posts (id, user_id, post_type, caption) VALUES
  ('00000000-0000-4000-8000-0000ac00f001', '00000000-0000-4000-8000-0000ac000001', 'text', 'A’s post');
INSERT INTO public.policy_acceptances (user_id, terms_version, privacy_version, guidelines_version, age_confirmed_minimum, context) VALUES
  ('00000000-0000-4000-8000-0000ac000002', '2027-01-01', '2027-01-01', '2027-01-01', 18, 'signup');
INSERT INTO public.account_lifecycle (user_id, state, mode, scheduled_for) VALUES
  ('00000000-0000-4000-8000-0000ac000005', 'pending_deletion', 'scheduled', now() + interval '14 days');
INSERT INTO public.waitlist_signups (name, email, status, access_code, access_granted_at, access_code_expires_at) VALUES
  ('W', 'pa-w@example.invalid', 'access_granted', pg_temp.h('PA-CODE-W'), now(), now() + interval '1 day');

-- ── 3. No requirement: nothing changes for anyone ──────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000001');
SELECT is(public.my_policy_status(), '{"active": false, "pending": false, "configured": false}'::jsonb, 'no requirement: not pending');
SELECT is((SELECT count(*)::int FROM public.posts WHERE user_id = '00000000-0000-4000-8000-0000ac000001'), 1, '…A reads normally');
SELECT lives_ok($$ INSERT INTO public.follows (follower_id, following_id) VALUES ('00000000-0000-4000-8000-0000ac000001', '00000000-0000-4000-8000-0000ac000004') $$,
  '…and writes normally');
SELECT is(public.acknowledge_policies('2027-01-01', '2027-01-01', '2027-01-01', 18), 'not_required', '…and there is nothing to acknowledge');
SELECT pg_temp.logout();
RESET ROLE;

-- ── 4. Scheduled, not yet effective: still nothing changes ──────────────
INSERT INTO private.policy_requirements (terms_version, privacy_version, guidelines_version, minimum_age, effective_at)
VALUES ('2027-01-01', '2027-01-01', '2027-01-01', 18, now() + interval '1 day');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000001');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, false, 'before effective_at: A is not pending');
SELECT is((public.my_policy_status() ->> 'active')::boolean, false, '…and the status says it isn’t active yet');
SELECT is((SELECT count(*)::int FROM public.posts WHERE user_id = '00000000-0000-4000-8000-0000ac000001'), 1, '…A still reads normally');
SELECT pg_temp.logout();
RESET ROLE;

-- ── 5. Effective: existing accounts without an agreement are held ──────
UPDATE private.policy_requirements SET effective_at = now() - interval '1 second';
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000001');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, true, 'effective: A (no agreement) is pending');
SELECT is(public.my_policy_status() ->> 'terms_version', '2027-01-01', '…and the status names the required versions');
SELECT is((SELECT count(*)::int FROM public.posts), 0, '…A reads nothing (server-side read guard), even an already-open session');
SELECT is((SELECT count(*)::int FROM public.profiles), 0, '…not even profiles');
SELECT throws_ok($$ INSERT INTO public.follows (follower_id, following_id) VALUES ('00000000-0000-4000-8000-0000ac000001', '00000000-0000-4000-8000-0000ac000002') $$,
  '42501', 'policy_acknowledgment_required', '…and every write is refused with its own error');
SELECT throws_ok($$ INSERT INTO public.policy_acceptances (user_id, terms_version, privacy_version, guidelines_version, age_confirmed_minimum, context)
                    VALUES ('00000000-0000-4000-8000-0000ac000001', '2027-01-01', '2027-01-01', '2027-01-01', 18, 'acknowledgment') $$,
  '42501', NULL, '…and cannot write an agreement directly');
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000004');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, true, 'D is pending too (no agreement)');
SELECT pg_temp.logout();
RESET ROLE;
-- Others still see A's content: what others can see is unchanged.
SELECT ok(NOT private.account_is_hidden('00000000-0000-4000-8000-0000ac000001'), 'A is not hidden from others while pending');
SELECT ok(NOT private.caller_policy_pending(), 'the service role / internal jobs are never pending');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000002');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, false, 'B (agreed to exactly these versions at sign-up) is not pending');
SELECT is((SELECT count(*)::int FROM public.posts WHERE user_id = '00000000-0000-4000-8000-0000ac000001'), 1, '…and B still sees A’s post');
SELECT pg_temp.logout();
RESET ROLE;

-- ── 6. Acknowledging ────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000001');
SELECT is(public.acknowledge_policies('2026-01-01', '2027-01-01', '2027-01-01', 18), 'outdated', 'other Terms version → outdated');
SELECT is(public.acknowledge_policies('2027-01-01', '2027-01-01', 'draft', 18), 'outdated', 'a draft Guidelines version → outdated');
SELECT is(public.acknowledge_policies('2027-01-01', '2027-01-01', '2027-01-01', 17), 'age_confirmation_required', 'age under 18 → age_confirmation_required');
SELECT is(public.acknowledge_policies('2027-01-01', '2027-01-01', '2027-01-01', NULL), 'age_confirmation_required', 'no age → age_confirmation_required');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, true, '…none of those released A');
SELECT is(public.acknowledge_policies('2027-01-01', '2027-01-01', '2027-01-01', 18), 'acknowledged', 'the required versions + 18 → acknowledged');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, false, '…A is no longer pending');
SELECT is((SELECT count(*)::int FROM public.posts WHERE user_id = '00000000-0000-4000-8000-0000ac000001'), 1, '…reads work again');
SELECT lives_ok($$ INSERT INTO public.follows (follower_id, following_id) VALUES ('00000000-0000-4000-8000-0000ac000001', '00000000-0000-4000-8000-0000ac000002') $$,
  '…and so do writes');
SELECT is((SELECT row(terms_version, privacy_version, guidelines_version, age_confirmed_minimum, context)::text
             FROM public.policy_acceptances WHERE user_id = '00000000-0000-4000-8000-0000ac000001'),
  '(2027-01-01,2027-01-01,2027-01-01,18,acknowledgment)', '…recorded with all three versions, the age and context acknowledgment');
SELECT is(public.acknowledge_policies('2027-01-01', '2027-01-01', '2027-01-01', 18), 'already_acknowledged', 'acknowledging again adds nothing');
SELECT throws_ok($$ UPDATE public.policy_acceptances SET terms_version = 'forged' $$, '42501', NULL, 'the collector cannot change the record');
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000005');
SELECT is(public.acknowledge_policies('2027-01-01', '2027-01-01', '2027-01-01', 18), 'account_unavailable', 'an account pending deletion cannot acknowledge');
SELECT pg_temp.logout();
RESET ROLE;

-- ── 7. New versions: everyone acknowledges again ────────────────────────
UPDATE private.policy_requirements SET terms_version = '2027-06-01', effective_at = now() - interval '1 second';
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000001');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, true, 'a new Terms version: A is pending again');
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000002');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, true, '…and so is B');
SELECT pg_temp.logout();
RESET ROLE;

-- ── 8. Sign-up must match the active requirement ───────────────────────
SELECT ok(NOT public.signup_policy_requirement_met('2027-01-01', '2027-01-01', '2027-01-01', 18), 'pre-check: superseded Terms version → not met');
SELECT ok(NOT public.signup_policy_requirement_met('2027-06-01', '2027-01-01', '2027-01-01', 17), 'pre-check: age under the minimum → not met');
SELECT ok(public.signup_policy_requirement_met('2027-06-01', '2027-01-01', '2027-01-01', 18), 'pre-check: the required versions and 18 → met');
SELECT is((SELECT outcome FROM public.redeem_waitlist_invite_with_consent(pg_temp.h('PA-CODE-W'), '00000000-0000-4000-8000-0000ac000006',
            '2027-01-01', '2027-01-01', '2027-01-01', 18)), 'consent_outdated', 'signup with superseded versions → consent_outdated');
SELECT ok((SELECT status = 'access_granted' FROM public.waitlist_signups WHERE email = 'pa-w@example.invalid'), '…the invite is not consumed');
SELECT is((SELECT outcome FROM public.redeem_waitlist_invite_with_consent(pg_temp.h('PA-CODE-W'), '00000000-0000-4000-8000-0000ac000006',
            '2027-06-01', '2027-01-01', '2027-01-01', 18)), 'redeemed', 'signup with the required versions → redeemed');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000006');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, false, '…and the new account is not pending');
SELECT pg_temp.logout();
RESET ROLE;

-- ── 9. Deactivating (rollback) releases everyone immediately ───────────
DELETE FROM private.policy_requirements;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000ac000004');
SELECT is((public.my_policy_status() ->> 'pending')::boolean, false, 'requirement removed: D is no longer pending');
SELECT is((SELECT count(*)::int FROM public.posts WHERE user_id = '00000000-0000-4000-8000-0000ac000001'), 1, '…and reads normally');
SELECT pg_temp.logout();
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.my_policy_status() $$, '42501', NULL, 'signed-out callers cannot call my_policy_status');
SELECT pg_temp.logout();
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;

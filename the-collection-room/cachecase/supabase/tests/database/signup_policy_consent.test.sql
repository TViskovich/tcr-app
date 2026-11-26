-- pgTAP test for 20261205110000_signup_policy_consent.sql (Terms of Service /
-- Privacy Policy agreement and 18+ age confirmation recorded at sign-up), as
-- extended by 20261205113000_policy_acknowledgment.sql (Community Guidelines
-- version; see also policy_acknowledgment.test.sql).
-- Run against the LOCAL database only:  supabase test db
-- Everything happens inside one transaction that is rolled back.

BEGIN;
SELECT plan(44);

-- ── Helpers ─────────────────────────────────────────────────────────────
CREATE FUNCTION pg_temp.login(p_user uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(uuid) TO authenticated;

CREATE FUNCTION pg_temp.h(p text) RETURNS text LANGUAGE sql AS $$ SELECT encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;
CREATE FUNCTION pg_temp.redeem(p_code text, p_user uuid, p_terms text, p_privacy text, p_age integer DEFAULT 18, p_guidelines text DEFAULT 'cg-v1') RETURNS text LANGUAGE sql AS $$
  SELECT outcome FROM public.redeem_waitlist_invite_with_consent(pg_temp.h(p_code), p_user, p_terms, p_privacy, p_guidelines, p_age)
$$;
CREATE FUNCTION pg_temp.accepted(p_user uuid) RETURNS int LANGUAGE sql AS $$
  SELECT count(*)::int FROM public.policy_acceptances WHERE user_id = p_user
$$;

-- ── 1. Shape and privileges ─────────────────────────────────────────────
SELECT has_table('public', 'policy_acceptances', 'policy_acceptances exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.policy_acceptances'::regclass), 'RLS is on');
SELECT ok(NOT has_table_privilege('anon', 'public.policy_acceptances', 'SELECT,INSERT,UPDATE,DELETE'), 'anon has no access');
SELECT ok(has_table_privilege('authenticated', 'public.policy_acceptances', 'SELECT')
      AND NOT has_table_privilege('authenticated', 'public.policy_acceptances', 'INSERT')
      AND NOT has_table_privilege('authenticated', 'public.policy_acceptances', 'UPDATE')
      AND NOT has_table_privilege('authenticated', 'public.policy_acceptances', 'DELETE'),
  'signed-in clients can only read (their own rows, via RLS) — no client write path');
SELECT is((SELECT confdeltype::text FROM pg_constraint WHERE conrelid = 'public.policy_acceptances'::regclass AND contype = 'f'), 'c',
  'rows are deleted with the auth user (ON DELETE CASCADE)');
SELECT ok(EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'policy_acceptances_once' AND contype = 'u'), 'one row per account, versions and context');
SELECT ok(EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.policy_acceptances'::regclass AND polname = 'account_lifecycle_read_guard' AND NOT polpermissive),
  'carries the lifecycle read guard');
SELECT ok(EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.policy_acceptances'::regclass AND tgname = 'account_write_guard'),
  'carries the lifecycle write guard');
SELECT ok(EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.policy_acceptances'::regclass AND tgname = 'policy_acceptances_immutable'),
  'carries the immutability trigger');
SELECT ok((SELECT prosecdef AND proconfig = ARRAY['search_path=""'] FROM pg_proc
            WHERE oid = 'public.redeem_waitlist_invite_with_consent(text,uuid,text,text,text,integer)'::regprocedure),
  'redeem_waitlist_invite_with_consent is SECURITY DEFINER with an empty search_path');
SELECT ok(NOT has_function_privilege('anon', 'public.redeem_waitlist_invite_with_consent(text,uuid,text,text,text,integer)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'public.redeem_waitlist_invite_with_consent(text,uuid,text,text,text,integer)', 'EXECUTE')
      AND has_function_privilege('service_role', 'public.redeem_waitlist_invite_with_consent(text,uuid,text,text,text,integer)', 'EXECUTE'),
  'only the service role can redeem with consent');
SELECT is((SELECT count(*)::int FROM pg_proc WHERE proname = 'redeem_waitlist_invite_with_consent'), 1,
  'exactly one redeem-with-consent function (no overload without the age argument)');
SELECT col_not_null('public', 'policy_acceptances', 'age_confirmed_minimum', 'the confirmed minimum age is always recorded');
SELECT throws_ok($$ INSERT INTO public.policy_acceptances (user_id, terms_version, privacy_version, guidelines_version, age_confirmed_minimum)
                    VALUES (gen_random_uuid(), 'x', 'y', 'z', 17) $$,
  '23514', NULL, 'the table itself refuses an age under 18');
SELECT ok(NOT has_function_privilege('anon', 'public.redeem_waitlist_invite(text,uuid)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'public.redeem_waitlist_invite(text,uuid)', 'EXECUTE')
      AND has_function_privilege('service_role', 'public.redeem_waitlist_invite(text,uuid)', 'EXECUTE'),
  'the existing redeem function is unchanged: still service role only');

-- ── 2. Fixtures ─────────────────────────────────────────────────────────
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000c0a50001', 'pc-a@example.invalid', '{"username":"pc_a"}'),
  ('00000000-0000-4000-8000-0000c0a50002', 'pc-b@example.invalid', '{"username":"pc_b"}'),
  ('00000000-0000-4000-8000-0000c0a50003', 'pc-c@example.invalid', '{"username":"pc_c"}');
INSERT INTO public.waitlist_signups (name, email, status, access_code, access_granted_at, access_code_expires_at) VALUES
  ('A', 'pc-a@example.invalid', 'access_granted', pg_temp.h('PCCODE-A'), now(), now() + interval '1 day'),
  ('B', 'pc-b@example.invalid', 'access_granted', pg_temp.h('PCCODE-B'), now() - interval '2 days', now() - interval '1 day'),
  ('C', 'pc-c@example.invalid', 'access_granted', pg_temp.h('PCCODE-C'), now(), now() + interval '1 day');

-- ── 3. Consent is required; nothing is consumed without it ──────────────
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', NULL, '2026-11-11'), 'consent_required', 'no Terms version → consent_required');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', '2026-11-11', NULL), 'consent_required', 'no Privacy version → consent_required');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', '   ', '2026-11-11'), 'consent_required', 'blank version → consent_required');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', repeat('x', 65), '2026-11-11'), 'consent_required', 'over-long version → consent_required');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', 'tos-v1', '2026-11-11', 18, NULL), 'consent_required', 'no Guidelines version → consent_required');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', 'tos-v1', '2026-11-11', 18, '  '), 'consent_required', 'blank Guidelines version → consent_required');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', 'tos-v1', '2026-11-11', NULL), 'age_confirmation_required',
  'no age confirmation → age_confirmation_required');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', 'tos-v1', '2026-11-11', 17), 'age_confirmation_required',
  'a confirmed age under 18 → age_confirmation_required');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', 'tos-v1', '2026-11-11', 13), 'age_confirmation_required',
  'the old 13+ threshold → age_confirmation_required');
SELECT ok((SELECT status = 'access_granted' AND onboarded_user_id IS NULL AND onboarded_at IS NULL FROM public.waitlist_signups WHERE email = 'pc-a@example.invalid')
      AND pg_temp.accepted('00000000-0000-4000-8000-0000c0a50001') = 0,
  '…the invite is untouched and nothing is recorded');

-- ── 4. Redeeming records the agreement in the same transaction ──────────
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', 'tos-v1', '2026-11-11'), 'redeemed', 'valid invite with consent → redeemed');
SELECT ok((SELECT status = 'onboarded' AND onboarded_user_id = '00000000-0000-4000-8000-0000c0a50001' FROM public.waitlist_signups WHERE email = 'pc-a@example.invalid'),
  '…the invite is consumed and bound to the account');
SELECT is((SELECT row(terms_version, privacy_version, guidelines_version, age_confirmed_minimum, context)::text FROM public.policy_acceptances WHERE user_id = '00000000-0000-4000-8000-0000c0a50001'),
  '(tos-v1,2026-11-11,cg-v1,18,signup)', '…and exactly the agreed versions (incl. the Guidelines) and the confirmed age (18) are recorded for it');
SELECT ok((SELECT accepted_at = now() FROM public.policy_acceptances WHERE user_id = '00000000-0000-4000-8000-0000c0a50001'),
  '…timestamped by the database at redemption');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50001', 'tos-v1', '2026-11-11'), 'already_redeemed', 'retry → already_redeemed');
SELECT is(pg_temp.accepted('00000000-0000-4000-8000-0000c0a50001'), 1, '…and the retry adds no second row (idempotent)');

-- ── 5. Failed redemptions record nothing ────────────────────────────────
SELECT is(pg_temp.redeem('PCCODE-B', '00000000-0000-4000-8000-0000c0a50002', 'tos-v1', '2026-11-11'), 'expired', 'expired invite → expired');
SELECT is(pg_temp.redeem('PCCODE-C', '00000000-0000-4000-8000-0000c0a50002', 'tos-v1', '2026-11-11'), 'email_mismatch', 'another account''s invite → email_mismatch');
SELECT is(pg_temp.redeem('PCCODE-A', '00000000-0000-4000-8000-0000c0a50003', 'tos-v1', '2026-11-11'), 'used', 'a consumed invite → used');
SELECT is(pg_temp.redeem('NOT-A-CODE', '00000000-0000-4000-8000-0000c0a50003', 'tos-v1', '2026-11-11'), 'invalid', 'unknown code → invalid');
SELECT ok(pg_temp.accepted('00000000-0000-4000-8000-0000c0a50002') = 0 AND pg_temp.accepted('00000000-0000-4000-8000-0000c0a50003') = 0,
  '…none of them recorded an agreement');

-- ── 6. Clients can read only their own rows, and never write ───────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.login('00000000-0000-4000-8000-0000c0a50001');
SELECT is((SELECT count(*)::int FROM public.policy_acceptances), 1, 'a collector sees their own agreement');
SELECT pg_temp.login('00000000-0000-4000-8000-0000c0a50002');
SELECT is((SELECT count(*)::int FROM public.policy_acceptances), 0, 'another collector sees none of it');
SELECT throws_ok($$ INSERT INTO public.policy_acceptances (user_id, terms_version, privacy_version, guidelines_version, age_confirmed_minimum)
                    VALUES ('00000000-0000-4000-8000-0000c0a50002', 'tos-v1', '2026-11-11', 'cg-v1', 18) $$,
  '42501', NULL, 'a client cannot record an agreement itself');
SELECT throws_ok($$ DELETE FROM public.policy_acceptances $$, '42501', NULL, 'a client cannot delete agreements');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT count(*) FROM public.policy_acceptances $$, '42501', NULL, 'signed-out callers cannot read agreements');
RESET ROLE;

-- ── 7. Immutable; removed with the account ──────────────────────────────
SELECT throws_ok($$ UPDATE public.policy_acceptances SET terms_version = 'forged' $$,
  '42501', 'policy_acceptances rows are immutable', 'rows cannot be changed, even by the owner role');
SELECT throws_ok($$ UPDATE public.policy_acceptances SET age_confirmed_minimum = 21 $$,
  '42501', 'policy_acceptances rows are immutable', 'the recorded age confirmation cannot be changed either');
DELETE FROM auth.users WHERE id = '00000000-0000-4000-8000-0000c0a50001';
SELECT is(pg_temp.accepted('00000000-0000-4000-8000-0000c0a50001'), 0, 'deleting the account deletes its agreements');

SELECT * FROM finish();
ROLLBACK;

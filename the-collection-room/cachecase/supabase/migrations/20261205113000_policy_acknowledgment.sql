-- Policy acknowledgment for existing accounts, and the Community Guidelines
-- version in every agreement. Builds on 20261205110000_signup_policy_consent.sql.
--
-- 1. Every agreement records the Terms of Service, Privacy Policy AND
--    Community Guidelines versions (the Terms incorporate the Guidelines),
--    with the confirmed minimum age, its context and a database timestamp.
--
-- 2. The required versions live in private.policy_requirements: a single row,
--    written only by the project owner (SQL editor / migration) once the
--    approved documents are published. Versions must be dates, so a draft can
--    never be required. With no row, or before its effective_at, nothing
--    changes for anyone: the gate is OFF until the owners activate it.
--
-- 3. Once active, a signed-in collector without an agreement to exactly the
--    required versions (and age ≥ the required minimum) is "pending". The
--    existing account guards already key off private.caller_is_hidden() —
--    the restrictive read guard on every public table, the write guard
--    trigger, Storage, and RPC checks — so pending is added there:
--      * the collector can read and change nothing until they acknowledge
--        (writes fail with 'policy_acknowledgment_required');
--      * their content stays visible to others (private.account_is_hidden,
--        which decides that, is unchanged) — no one's collection disappears
--        when the policies take effect;
--      * sign-in, password recovery, Delete Account and Download My Data are
--        unaffected (Auth, and Edge Functions that authenticate without the
--        hidden-caller refusal — the same paths a pending-deletion or
--        suspended account uses);
--      * it applies to every request from the moment it's active, including
--        sessions that were already open.
--    public.acknowledge_policies records the acknowledgment (context
--    'acknowledgment'); public.my_policy_status tells the app.
--
-- 4. Sign-up (redeem_waitlist_invite_with_consent) also takes the Guidelines
--    version, and once requirements are active refuses versions other than
--    the required ones ('consent_outdated'), so a new account is never
--    created already pending.
--
-- Deployment: apply together with (or after) 20261205110000. Adding this
-- changes nothing until a requirements row exists. The 5-argument signup
-- function is replaced by a 6-argument one, so deploy the matching
-- redeem-waitlist-invite in the same window (see
-- docs/launch/legal-policy-publication-runbook.md).

-- ── 1. Guidelines version and acknowledgment context ───────────────────────
-- The table is new and empty wherever this applies (deployed together with
-- 20261205110000), so the column can be NOT NULL straight away.
ALTER TABLE public.policy_acceptances
  ADD COLUMN guidelines_version text NOT NULL
    CHECK (char_length(btrim(guidelines_version)) BETWEEN 1 AND 64);

ALTER TABLE public.policy_acceptances DROP CONSTRAINT policy_acceptances_context_check;
ALTER TABLE public.policy_acceptances
  ADD CONSTRAINT policy_acceptances_context_check CHECK (context IN ('signup', 'acknowledgment'));

ALTER TABLE public.policy_acceptances DROP CONSTRAINT policy_acceptances_once;
ALTER TABLE public.policy_acceptances
  ADD CONSTRAINT policy_acceptances_once UNIQUE (user_id, terms_version, privacy_version, guidelines_version, context);

COMMENT ON TABLE public.policy_acceptances IS
  'Terms of Service / Privacy Policy / Community Guidelines agreements and the 18+ age confirmation, given at sign-up or when acknowledging updated policies. Written only by redeem_waitlist_invite_with_consent (service role) and acknowledge_policies (the collector, for the required versions). Immutable; deleted with the account.';

-- ── 2. Required versions (owner-controlled activation) ─────────────────────
CREATE TABLE private.policy_requirements (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  terms_version text NOT NULL CHECK (terms_version ~ '^\d{4}-\d{2}-\d{2}$'),
  privacy_version text NOT NULL CHECK (privacy_version ~ '^\d{4}-\d{2}-\d{2}$'),
  guidelines_version text NOT NULL CHECK (guidelines_version ~ '^\d{4}-\d{2}-\d{2}$'),
  minimum_age smallint NOT NULL DEFAULT 18 CHECK (minimum_age >= 18),
  effective_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE private.policy_requirements IS
  'The policy versions every account must have agreed to, from effective_at. One row at most; no row = no requirement. Versions are approved Effective Dates (YYYY-MM-DD) — never drafts. Owner-only.';
REVOKE ALL ON TABLE private.policy_requirements FROM PUBLIC, anon, authenticated, service_role;

-- Is the signed-in caller required to acknowledge before using CacheCase?
-- False for the service role, internal jobs and signed-out callers.
CREATE FUNCTION private.caller_policy_pending()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM private.policy_requirements r
    WHERE r.effective_at <= now()
      AND NOT EXISTS (
        SELECT 1 FROM public.policy_acceptances a
        WHERE a.user_id = auth.uid()
          AND a.terms_version = r.terms_version
          AND a.privacy_version = r.privacy_version
          AND a.guidelines_version = r.guidelines_version
          AND a.age_confirmed_minimum >= r.minimum_age));
$$;
REVOKE ALL ON FUNCTION private.caller_policy_pending() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.caller_policy_pending() TO anon, authenticated, service_role;

-- ── 3. The existing account guards include "pending" for the caller ────────
-- Only the CALLER's own access changes; private.account_is_hidden (what
-- others can see) is untouched.
CREATE OR REPLACE FUNCTION private.caller_is_hidden()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.account_is_hidden(auth.uid()) OR private.caller_policy_pending(); -- 20261205113000
$$;

-- Writes by a pending caller fail with their own error. The agreement itself
-- is exempt: policy_acceptances has no client write path at all, and its
-- only writers (the two functions below) check what may be recorded.
CREATE OR REPLACE FUNCTION private.guard_account_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF private.account_is_hidden(auth.uid()) THEN
    IF private.account_is_suspended(auth.uid())
       AND NOT EXISTS (SELECT 1 FROM public.account_lifecycle l WHERE l.user_id = auth.uid()) THEN
      RAISE EXCEPTION 'account_suspended' -- 20261122120000
        USING ERRCODE = '42501', HINT = 'This account is suspended.';
    END IF;
    RAISE EXCEPTION 'account_inactive'
      USING ERRCODE = '42501', HINT = 'This account is scheduled for deletion.';
  END IF;
  IF private.caller_policy_pending()
     AND NOT (TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'policy_acceptances') THEN
    RAISE EXCEPTION 'policy_acknowledgment_required' -- 20261205113000
      USING ERRCODE = '42501', HINT = 'Accept the current CacheCase policies to continue.';
  END IF;
  RETURN NULL;
END;
$function$;

-- ── 4. What the app asks, and how a collector acknowledges ─────────────────
-- { configured, active, effective_at, terms_version, privacy_version,
--   guidelines_version, minimum_age, pending } — or NULL when signed out.
-- Readable even while pending (it's how the app knows to ask).
CREATE FUNCTION public.my_policy_status()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE COALESCE(
    (SELECT jsonb_build_object(
       'configured', true,
       'active', r.effective_at <= now(),
       'effective_at', r.effective_at,
       'terms_version', r.terms_version,
       'privacy_version', r.privacy_version,
       'guidelines_version', r.guidelines_version,
       'minimum_age', r.minimum_age,
       'pending', private.caller_policy_pending())
     FROM private.policy_requirements r),
    jsonb_build_object('configured', false, 'active', false, 'pending', false)) END;
$$;
REVOKE ALL ON FUNCTION public.my_policy_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_policy_status() TO authenticated;

-- Records the caller's agreement to the REQUIRED versions (the app sends the
-- versions it showed; anything else is refused, so a stale app can't record
-- an agreement to documents it didn't display).
-- Outcomes: acknowledged | already_acknowledged | not_required | outdated |
--           age_confirmation_required | account_unavailable | not_authenticated
CREATE FUNCTION public.acknowledge_policies(
  p_terms_version text,
  p_privacy_version text,
  p_guidelines_version text,
  p_age_confirmed_minimum integer
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  r private.policy_requirements;
BEGIN
  IF v_user IS NULL THEN RETURN 'not_authenticated'; END IF;
  -- Pending deletion or suspended: nothing to acknowledge until that ends.
  IF private.account_is_hidden(v_user) THEN RETURN 'account_unavailable'; END IF;
  SELECT * INTO r FROM private.policy_requirements;
  IF NOT FOUND OR r.effective_at > now() THEN RETURN 'not_required'; END IF;
  IF p_age_confirmed_minimum IS NULL OR p_age_confirmed_minimum < r.minimum_age THEN
    RETURN 'age_confirmation_required';
  END IF;
  IF p_terms_version IS DISTINCT FROM r.terms_version
     OR p_privacy_version IS DISTINCT FROM r.privacy_version
     OR p_guidelines_version IS DISTINCT FROM r.guidelines_version THEN
    RETURN 'outdated';
  END IF;
  IF NOT private.caller_policy_pending() THEN RETURN 'already_acknowledged'; END IF;
  INSERT INTO public.policy_acceptances
    (user_id, terms_version, privacy_version, guidelines_version, age_confirmed_minimum, context)
  VALUES (v_user, r.terms_version, r.privacy_version, r.guidelines_version, p_age_confirmed_minimum, 'acknowledgment')
  ON CONFLICT ON CONSTRAINT policy_acceptances_once DO NOTHING;
  RETURN 'acknowledged';
END;
$$;
REVOKE ALL ON FUNCTION public.acknowledge_policies(text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_policies(text, text, text, integer) TO authenticated;

-- ── 5. Sign-up records the Guidelines version too ──────────────────────────
-- Pre-check for redeem-waitlist-invite, BEFORE it creates the auth user: do
-- these versions and age meet the active requirement (true when none is
-- active)? Refusing here means a mismatch never creates — and then has to
-- roll back — an account (rolling one back also removes the invite's
-- waitlist row; see 20261106120000 finalize_account_deletion).
CREATE FUNCTION public.signup_policy_requirement_met(
  p_terms_version text,
  p_privacy_version text,
  p_guidelines_version text,
  p_age_confirmed_minimum integer
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM private.policy_requirements r
    WHERE r.effective_at <= now()
      AND (p_terms_version IS DISTINCT FROM r.terms_version
           OR p_privacy_version IS DISTINCT FROM r.privacy_version
           OR p_guidelines_version IS DISTINCT FROM r.guidelines_version
           OR p_age_confirmed_minimum IS NULL OR p_age_confirmed_minimum < r.minimum_age));
$$;
REVOKE ALL ON FUNCTION public.signup_policy_requirement_met(text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.signup_policy_requirement_met(text, text, text, integer) TO service_role;

DROP FUNCTION public.redeem_waitlist_invite_with_consent(text, uuid, text, text, integer);

-- Same as before, plus p_guidelines_version; and once requirements are
-- active, the agreed versions and age must meet them ('consent_outdated' /
-- 'age_confirmation_required' — nothing is consumed then).
CREATE FUNCTION public.redeem_waitlist_invite_with_consent(
  p_code_hash text,
  p_user_id uuid,
  p_terms_version text,
  p_privacy_version text,
  p_guidelines_version text,
  p_age_confirmed_minimum integer
)
RETURNS TABLE (
  outcome text  -- redeemed | already_redeemed | invalid | expired | used | email_mismatch | no_user
                -- | consent_required | consent_outdated | age_confirmation_required
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_outcome text;
  r private.policy_requirements;
BEGIN
  IF p_terms_version IS NULL OR p_privacy_version IS NULL OR p_guidelines_version IS NULL
     OR char_length(btrim(p_terms_version)) NOT BETWEEN 1 AND 64
     OR char_length(btrim(p_privacy_version)) NOT BETWEEN 1 AND 64
     OR char_length(btrim(p_guidelines_version)) NOT BETWEEN 1 AND 64 THEN
    outcome := 'consent_required'; RETURN NEXT; RETURN;
  END IF;
  IF p_age_confirmed_minimum IS NULL OR p_age_confirmed_minimum < 18 THEN
    outcome := 'age_confirmation_required'; RETURN NEXT; RETURN;
  END IF;
  SELECT * INTO r FROM private.policy_requirements WHERE effective_at <= now();
  IF FOUND THEN
    IF p_terms_version <> r.terms_version OR p_privacy_version <> r.privacy_version
       OR p_guidelines_version <> r.guidelines_version THEN
      outcome := 'consent_outdated'; RETURN NEXT; RETURN;
    END IF;
    IF p_age_confirmed_minimum < r.minimum_age THEN
      outcome := 'age_confirmation_required'; RETURN NEXT; RETURN;
    END IF;
  END IF;

  SELECT x.outcome INTO v_outcome FROM public.redeem_waitlist_invite(p_code_hash, p_user_id) x;

  IF v_outcome IN ('redeemed', 'already_redeemed') THEN
    INSERT INTO public.policy_acceptances
      (user_id, terms_version, privacy_version, guidelines_version, age_confirmed_minimum, context)
    VALUES (p_user_id, p_terms_version, p_privacy_version, p_guidelines_version, p_age_confirmed_minimum, 'signup')
    ON CONFLICT ON CONSTRAINT policy_acceptances_once DO NOTHING;
  END IF;

  outcome := v_outcome;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_waitlist_invite_with_consent(text, uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_waitlist_invite_with_consent(text, uuid, text, text, text, integer) TO service_role;

NOTIFY pgrst, 'reload schema';

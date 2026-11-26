-- Sign-up agreement to the Terms of Service and Privacy Policy, and the
-- collector's confirmation that they are at least 18 (CacheCase is 18+; an
-- invitation doesn't imply eligibility, and no date of birth is collected —
-- the confirmed minimum age is recorded with the agreement).
--
-- A new collector agrees on Create Account; redeem-waitlist-invite (the only
-- path that creates an account) refuses a request without the current
-- versions before any account exists, then calls
-- redeem_waitlist_invite_with_consent, which consumes the invite AND records
-- the agreement in one transaction. So an account is never bound to an
-- invite without a recorded agreement and age confirmation, and the record can't be written,
-- changed or skipped from the app or the public API:
--   * policy_acceptances has no client write path (no INSERT/UPDATE/DELETE
--     grant or policy for anon/authenticated) and rows are immutable;
--   * the redeem functions are executable by service_role only.
--
-- Additive and backward compatible: redeem_waitlist_invite(text, uuid) is
-- unchanged (the new function calls it), so the currently deployed Edge
-- Function keeps working until the new one is deployed. Revoking the old
-- function from service_role is a later, separate step (see the rollout
-- notes) — doing it here would break sign-up between this migration and the
-- Edge Function deploy.
--
-- Retention: rows go with the account (ON DELETE CASCADE from auth.users),
-- like the account's waitlist rows under the approved deletion policy
-- (20261106120000_account_permanent_deletion.sql).

-- ── 1. Table ────────────────────────────────────────────────────────────────
CREATE TABLE public.policy_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  terms_version text NOT NULL CHECK (char_length(btrim(terms_version)) BETWEEN 1 AND 64),
  privacy_version text NOT NULL CHECK (char_length(btrim(privacy_version)) BETWEEN 1 AND 64),
  -- The minimum age the collector confirmed meeting (CacheCase: 18).
  age_confirmed_minimum smallint NOT NULL CHECK (age_confirmed_minimum >= 18),
  context text NOT NULL DEFAULT 'signup' CHECK (context IN ('signup')),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT policy_acceptances_once UNIQUE (user_id, terms_version, privacy_version, context)
);

COMMENT ON TABLE public.policy_acceptances IS
  'Terms of Service / Privacy Policy agreements and the 18+ age confirmation given at sign-up. Written only by redeem_waitlist_invite_with_consent (service role) in the transaction that consumes the invite. Immutable; deleted with the account.';

CREATE INDEX policy_acceptances_user_idx ON public.policy_acceptances (user_id, accepted_at DESC);

ALTER TABLE public.policy_acceptances ENABLE ROW LEVEL SECURITY;

-- The standard account-lifecycle guards every public table carries
-- (supabase/tests/database/account_lifecycle.test.sql catalog audits).
CREATE POLICY account_lifecycle_read_guard ON public.policy_acceptances AS RESTRICTIVE FOR SELECT TO public
  USING (NOT (SELECT private.caller_is_hidden()));
CREATE TRIGGER account_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.policy_acceptances
  FOR EACH STATEMENT EXECUTE FUNCTION private.guard_account_write();

-- A collector can read their own agreements; nobody else's, and no writes.
CREATE POLICY policy_acceptances_select_own ON public.policy_acceptances
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.policy_acceptances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.policy_acceptances TO authenticated;
GRANT ALL ON TABLE public.policy_acceptances TO service_role;

-- Immutable once written (deletion only, with the account).
CREATE FUNCTION private.policy_acceptances_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'policy_acceptances rows are immutable' USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION private.policy_acceptances_immutable() FROM PUBLIC;

CREATE TRIGGER policy_acceptances_immutable BEFORE UPDATE ON public.policy_acceptances
  FOR EACH ROW EXECUTE FUNCTION private.policy_acceptances_immutable();

-- ── 2. Redeem with consent ─────────────────────────────────────────────────
-- Same outcomes as redeem_waitlist_invite, plus 'consent_required' when the
-- versions are missing/blank/too long and 'age_confirmation_required' when
-- the confirmed minimum age is missing or under 18 (nothing is consumed
-- then). On 'redeemed' or 'already_redeemed' the agreement and age are
-- recorded for that account (idempotent: a retry with the same versions adds
-- nothing). Any other outcome records nothing.
CREATE FUNCTION public.redeem_waitlist_invite_with_consent(
  p_code_hash text,
  p_user_id uuid,
  p_terms_version text,
  p_privacy_version text,
  p_age_confirmed_minimum integer
)
RETURNS TABLE (
  outcome text  -- redeemed | already_redeemed | invalid | expired | used | email_mismatch | no_user
                -- | consent_required | age_confirmation_required
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_outcome text;
BEGIN
  IF p_terms_version IS NULL OR p_privacy_version IS NULL
     OR char_length(btrim(p_terms_version)) NOT BETWEEN 1 AND 64
     OR char_length(btrim(p_privacy_version)) NOT BETWEEN 1 AND 64 THEN
    outcome := 'consent_required'; RETURN NEXT; RETURN;
  END IF;
  IF p_age_confirmed_minimum IS NULL OR p_age_confirmed_minimum < 18 THEN
    outcome := 'age_confirmation_required'; RETURN NEXT; RETURN;
  END IF;

  SELECT r.outcome INTO v_outcome FROM public.redeem_waitlist_invite(p_code_hash, p_user_id) r;

  IF v_outcome IN ('redeemed', 'already_redeemed') THEN
    INSERT INTO public.policy_acceptances (user_id, terms_version, privacy_version, age_confirmed_minimum, context)
    VALUES (p_user_id, p_terms_version, p_privacy_version, p_age_confirmed_minimum, 'signup')
    ON CONFLICT ON CONSTRAINT policy_acceptances_once DO NOTHING;
  END IF;

  outcome := v_outcome;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_waitlist_invite_with_consent(text, uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_waitlist_invite_with_consent(text, uuid, text, text, integer) TO service_role;

NOTIFY pgrst, 'reload schema';

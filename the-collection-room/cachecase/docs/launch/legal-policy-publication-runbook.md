# Legal policy publication and sign-up consent rollout

**Status:** prepared, not executed. Nothing here has been published, deployed or applied to staging or production.

This covers publishing the CacheCase Privacy Policy, Terms of Service and Community Guidelines, and activating the sign-up agreement and 18+ confirmation in production. It applies to the code committed in `09bc32e feat(legal): embed policies and enforce signup age and consent`.

## Where things stand

- **The app bundles all three documents** (`lib/legal-documents/`), word for word from the revised review drafts (`*_Revised_FOR_REVIEW.pdf`). All three are marked `draft`:
  - Terms and Guidelines: their dates read "To be assigned upon publication".
  - Privacy Policy: still dated November 11, 2026, but materially revised since then.
- **The consent versions are `draft`** in both the app (`lib/legal-policies.ts`) and the server (`supabase/functions/_shared/legal-policies.ts`). The server refuses every sign-up on a hosted project while either agreed version is `draft` (`409 policies_unpublished`).
- **cachecase.com still shows the previous versions.** It is built in Framer, not in this repository.
- **Production** runs `redeem-waitlist-invite` v11, which records no consent or age. The consent migration is not applied there.

## 1. Decisions needed before publication

### Owner decisions

1. **Effective dates.** One date per document, written in each document's first line as `Effective Date: Month D, YYYY`. The Privacy Policy needs a new date, because the revision changes eligibility, contacts and the Registry wording.
2. **"Last Updated" lines.** Terms and Guidelines carry one; the Privacy Policy doesn't. Keep or drop them consistently.
3. **Public contact.** Confirm that `info@cachecase.com` receives mail and is monitored. It is now the only address in all three documents and in the app.
4. **Existing accounts.** Accounts created before the agreement existed have no record of agreeing or confirming their age. Decide whether they must confirm on their next sign-in. There's no in-app flow for that yet.
5. **Community Guidelines version.** The Terms incorporate the Guidelines, but sign-up records only the Terms and Privacy versions. Decide whether to record the Guidelines version too (a small schema change before the migration is applied).
6. **App Store age rating** consistent with 18+.

### Professional legal review

| Where | Current revised text | What to resolve |
|---|---|---|
| Terms 11, copyright | "We will review copyright complaints and provide any applicable notice, counter-notification, or other procedures required by law." | Whether to rely on the DMCA safe harbor. If so: a designated agent registered with the US Copyright Office, published agent contact details, and the notice and counter-notice requirements stated in the Terms. |
| Terms 15, liability | Excludes indirect and consequential damages. No cap on direct damages. The two closing sentences overlap. | Whether a cap is wanted. Whether "officers, employees" fits operators who are two individuals with no entity. |
| Terms 17, governing law | "The laws and courts applicable to any dispute will be determined under applicable law… do not designate an exclusive court or require arbitration." | Whether to name governing law and venue, or deliberately leave them open. |
| Terms intro and 18, operator | "Operated by Emilio Gonzales and Thomas Viskovich". No entity, no address (the mailing-address line was removed). | Personal-liability implications, and whether a postal address is required (consumer law, DMCA agent, data-protection contact). |
| Terms 10, deletion | "These exceptions, their purposes, and applicable retention periods must be accurately described in the published Privacy Policy." | This reads as a drafting instruction. Either remove it, or make the Privacy Policy actually describe them (see the Privacy items below). |
| Privacy 6 and 8, retention | General statements only. | Terms 10 lists retained records: moderation evidence, legal holds, child-safety information, audit records, deletion-processing records, backups. The repository documents concrete periods: report evidence and quarantine copies 90 days after resolution or release; username reservation 90 days; deletion records 30 days; backups up to 7 days; data-export archives 7 days; legal holds up to 1 year. Proposed wording already exists in `docs/launch/privacy-policy-draft-account-deletion.md` (DRAFT, with its own legal-review notes). |
| Privacy 1, consent and age records | Not mentioned. | Sign-up now records the Terms and Privacy versions agreed to, the confirmed minimum age (18) and a timestamp, kept until the account is deleted. |
| Privacy 1, waitlist | Not mentioned. | The waitlist stores name, email and an optional reserved username, submitted through the Framer website form. |
| Privacy 1, viewing activity | "User interactions" only. | Item views are recorded per viewer (viewer, item, time) to count views for item owners. |
| Privacy 4, service providers | Names only Supabase. | Resend sends waitlist and invite emails (and internal alerts). Framer hosts the website and its form. Confirm the provider that sends password-reset emails. |
| Privacy 7, rights | Access and deletion. | Download My Data exists in the app. Decide whether to name it, as the Terms already mention data export. |

### Editorial notes (no legal effect; change only with owner approval)

- Privacy 8 says deletion options are in "account settings". In the app they are under **Dashboard → Account & Security**.
- Terms 17 has two near-identical consecutive sentences about applicable law; Terms 15 likewise.
- The Guidelines don't restate 18+. Not required, because the Terms make them part of the agreement.
- Registry wording is now conditional ("if and when … available") in both places. The Terms don't mention the Registry.

Nothing in this list is applied in the bundled documents. They match the review drafts exactly.

## 2. Publication plan

Do these in order. Nothing goes live until every step before it passes.

1. **Approve** the final text of all three documents, with dates, and resolve every item in section 1.
2. **Replace the bundled documents** (`lib/legal-documents/{privacy-policy,terms-of-service,community-guidelines}.ts`) with the approved text, word for word. Keep the structure (headings, subheadings, paragraphs, lists). In each, set `status: 'published'` and `version: 'YYYY-MM-DD'`, equal to its Effective Date.
3. **Set the consent versions** in both `lib/legal-policies.ts` and `supabase/functions/_shared/legal-policies.ts`: `termsOfService` and `privacyPolicy` to the same dates.
4. **Update the tests** that pin the draft state, in `lib/legal-documents/legal-documents.test.ts`:
   - the word counts;
   - "the drafts' outstanding placeholders are exactly the known ones";
   - "the revised Privacy Policy keeps its source date line…";
   - turn the TODO release gates into ordinary tests.

   In `lib/legal-policies.test.ts`, turn its TODO release gate into an ordinary test too.
5. **Run the checks** in section 5. `node scripts/deploy/check-policy-release.ts` must print `READY`.
6. **Generate the website copy:** `node scripts/legal/export-policies.ts dist/legal`. `dist/` is gitignored.
7. **Publish in Framer.** Replace the text of the existing pages `/privacy-policy`, `/terms-of-service` and `/community-guidelines` with `dist/legal/<id>.html`, or the `.md` versions. Keep the same page paths so the public URLs don't change. Use Framer's staging preview before publishing.
8. **Verify the live site:** `node scripts/legal/check-published-policies.ts` must show ✓ for all three.
9. **Commit** steps 2–4 (one commit), then continue with the rollout in section 4.

If the website and the app ever disagree, the check in step 8 fails. Fix the website, not the bundled text, unless the approved text itself changed.

## 3. Versioning rules

- A version is the document's approved Effective Date (`YYYY-MM-DD`), or `draft`. Nothing else.
- The Terms and Privacy versions must be identical in the bundled documents, `lib/legal-policies.ts` and `supabase/functions/_shared/legal-policies.ts`. Unit tests and `check-policy-release.ts` enforce this.
- A sign-up records exactly the versions the app sent, and only if they equal the server's.
- **Changing a version later forces an app update.** Builds that send the previous version are refused with `consent_outdated`. Ship the new build and the new edge function together, and expire older TestFlight builds.

## 4. Production rollout: migration and edge function

### Why the order matters

- **The migration** (`20261205110000_signup_policy_consent.sql`) only adds things: a table, a trigger and a new function. The existing `redeem_waitlist_invite(text, uuid)` is unchanged, so the deployed v11 function keeps working once the migration is applied.
- **The new edge function** requires the agreement and the age confirmation. It also turns sign-up off while either version is `draft`.
- **Build 23 and earlier** don't send the agreement or the age confirmation. Against the new function they get `consent_required`, which those builds show as "We couldn't create your account. Try again."
- **A build with the agreement screens, against the old v11 function**, creates accounts without recording the agreement, because v11 ignores the new fields.

**To make sure no account is created without a recorded agreement, and that no tester hits an unexplained failure, pause invitations for the switchover.**

### Sequence

0. **Preconditions.**
   - The publication plan (section 2) is complete and committed.
   - `node scripts/deploy/check-policy-release.ts` prints READY, and `check-published-policies.ts` shows ✓ for all three.
   - Group messaging is not merged.
1. **Pause invitations.** Grant no new invites. Note any invites already granted but not yet redeemed, in Admin → Waitlist Management: they can still be redeemed with the old build until step 5.
2. **Check what will be applied.** `supabase migration list --linked`: production must end at `20261204120000`, with only `20261205110000` pending. Then `supabase db push --dry-run` must list only `20261205110000_signup_policy_consent.sql`. If anything else is listed, stop.
3. **Apply the migration:** `supabase db push`. Sign-up keeps working unchanged (v11). Verify read-only in the SQL editor:
   - `public.policy_acceptances` exists, with RLS and the lifecycle guards;
   - `redeem_waitlist_invite_with_consent(text, uuid, text, text, integer)` exists;
   - EXECUTE on that function is granted to `service_role` only.
4. **Build and distribute the matching app** (build 24 or later) from the commit with the dated versions. Distribute it to the testers who will sign up.
5. **Deploy the edge function:** `supabase functions deploy redeem-waitlist-invite`. Its `verify_jwt = false` comes from `supabase/config.toml`. Deploy this function only, and **never add `--prune`** (it would delete the production-only `testflight-feedback-webhook`).
6. **Smoke test** with an invite the owners issue for that purpose:
   - Sign up on the new build with both boxes ticked: the account is created, and `policy_acceptances` has one row with the dated versions, `age_confirmed_minimum = 18` and `context = 'signup'`.
   - On an old build, sign-up is refused: confirms enforcement.
   - Remove the test account afterwards through the normal account-deletion flow, if wanted.
7. **Expire older TestFlight builds** (23 and earlier), then **resume invitations**.

### Rollback

- **Edge function:** redeploy the previous version from Git (`supabase/functions/redeem-waitlist-invite` at `7c30c18`). Sign-up then works again without recording consent, as before.
- **Migration:** additive, so there's nothing to roll back. The table and function can stay unused.

## 5. Closing the legacy path

After the new function is live and at least one production sign-up has recorded an agreement (step 6), nothing calls the legacy `public.redeem_waitlist_invite(text, uuid)` any more:

- the app never calls it (service role only);
- v11 was its only caller;
- the new function calls only `redeem_waitlist_invite_with_consent`, which is `SECURITY DEFINER` and calls the legacy function as its owner.

Then add **one new migration**, timestamped after every migration on `main` and on `feature/group-messaging` (currently `20261205120000_group_conversations.sql`):

```sql
-- Close the pre-consent redemption path: only redeem_waitlist_invite_with_consent
-- (which records the agreement and age) can bind an invite to an account.
REVOKE EXECUTE ON FUNCTION public.redeem_waitlist_invite(text, uuid) FROM service_role;
```

Update the assertion "the existing redeem function is unchanged: still service role only" in `supabase/tests/database/signup_policy_consent.test.sql` in the same change.

**Do not create this file before step 5 has happened in production.** Applied any earlier, the deployed v11 function would fail every redemption.

## 6. Checks

| Command | When |
|---|---|
| `node --test lib/*.test.ts lib/legal-documents/*.test.ts` | Every change |
| `deno test --no-lock supabase/functions/_shared/` | Every change |
| `npx tsc --noEmit -p .` | Every change |
| `supabase test db supabase/tests/database/signup_policy_consent.test.sql` | Local stack only |
| `node scripts/integration/invite-password.ts` | Local stack, with functions served using `CACHECASE_LOCAL_ALLOW_DRAFT_POLICIES=1` while the versions are drafts |
| `node scripts/deploy/check-policy-release.ts` | Before the edge-function deploy and before a release build; must print READY |
| `node scripts/legal/check-published-policies.ts` | After publishing in Framer; must show ✓ ×3 |

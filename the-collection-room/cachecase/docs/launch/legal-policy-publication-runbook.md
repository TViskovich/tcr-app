# Legal policy publication and sign-up consent rollout

**Status:** prepared, not executed. Nothing here has been published, deployed or applied to staging or production.

This covers publishing the CacheCase Privacy Policy, Terms of Service and Community Guidelines, activating the sign-up agreement and 18+ confirmation in production, and requiring existing accounts to acknowledge the published policies. It applies to `09bc32e feat(legal): embed policies and enforce signup age and consent` and the existing-account acknowledgment change (`20261205113000_policy_acknowledgment.sql`).

Proposed policy text changes, for approval, are in `legal-policy-proposed-revisions.md`.

## Where things stand

- **The app bundles all three documents** (`lib/legal-documents/`), word for word from the revised review drafts (`*_Revised_FOR_REVIEW.pdf`). All three are marked `draft`:
  - Terms and Guidelines: their dates read "To be assigned upon publication".
  - Privacy Policy: still dated November 11, 2026, but materially revised since then.
- **The consent versions are `draft`** for the Terms, Privacy Policy and Community Guidelines, in both the app (`lib/legal-policies.ts`) and the server (`supabase/functions/_shared/legal-policies.ts`). The server refuses every sign-up on a hosted project while any of them is `draft` (`409 policies_unpublished`).
- **The existing-account gate is built but OFF.** It only applies once the owners add a row to `private.policy_requirements` (section 4, step 8). Without that row nothing changes for anyone.
- **cachecase.com still shows the previous versions.** It is built in Framer, not in this repository.
- **Production** runs `redeem-waitlist-invite` v11, which records no consent or age. The consent migration is not applied there.

## 1. Decisions needed before publication

### Owner decisions

Approved:

- 18+ minimum age.
- Effective dates are the actual publication dates.
- Effective Date and Last Updated lines in all three documents.
- Existing accounts must acknowledge (implemented, off until activated).
- The Guidelines version is recorded (implemented).
- Agreements appear in Download My Data (implemented).
- `info@cachecase.com` is the contact, subject to a delivery check.
- The App Store age rating follows actual app functionality.

Still open:

1. **Publication dates.** Set them on the day each document is published, and write them as `Effective Date: Month D, YYYY`.
2. **Mailbox check.** Send a test message to `info@cachecase.com` from an outside account. Confirm it arrives and is monitored.
3. **Retention after deletion.** Should agreement records outlive the account? Today they are deleted with it.
4. **Retention for unredeemed waitlist signups and per-viewer item views.** No period is defined for either.
5. **App Store Connect age rating.** Complete the questionnaire from what the app actually does (user-generated content, messaging, and so on). Don't infer the rating from the 18+ account age.

### Professional legal review

| Where | Current revised text | What to resolve |
|---|---|---|
| Terms 11, copyright | "We will review copyright complaints and provide any applicable notice, counter-notification, or other procedures required by law." | Whether to rely on the DMCA safe harbor. If so: a designated agent registered with the US Copyright Office, published agent contact details, and the notice and counter-notice requirements stated in the Terms. |
| Terms 15, liability | Excludes indirect and consequential damages. No cap on direct damages. The two closing sentences overlap. | Whether a cap is wanted. Whether "officers, employees" fits operators who are two individuals with no entity. |
| Terms 17, governing law | "The laws and courts applicable to any dispute will be determined under applicable law… do not designate an exclusive court or require arbitration." | Whether to name governing law and venue, or deliberately leave them open. |
| Terms intro and 18, operator | "Operated by Emilio Gonzales and Thomas Viskovich". No entity, no address (the mailing-address line was removed). | Personal-liability implications, and whether a postal address is required (consumer law, DMCA agent, data-protection contact). |
| Terms 10, deletion | "These exceptions, their purposes, and applicable retention periods must be accurately described in the published Privacy Policy." | This reads as a drafting instruction. Either remove it, or make the Privacy Policy actually describe them (see the Privacy items below). |
| Privacy 6 and 8, retention | General statements only. | Terms 10 lists retained records: moderation evidence, legal holds, child-safety information, audit records, deletion-processing records, backups. The repository documents concrete periods: report evidence and quarantine copies 90 days after resolution or release; username reservation 90 days; deletion records 30 days; provider backups for a limited period; operator recovery copies with no enforced expiry (owner-verified 2026-11-27); data-export archives 7 days; legal holds up to 1 year. Proposed wording already exists in `docs/launch/privacy-policy-draft-account-deletion.md` (DRAFT, with its own legal-review notes). |
| Privacy 1, consent and age records | Not mentioned. | Sign-up now records the Terms and Privacy versions agreed to, the confirmed minimum age (18) and a timestamp, kept until the account is deleted. |
| Privacy 1, waitlist | Not mentioned. | The waitlist stores name, email and an optional reserved username, submitted through the Framer website form. |
| Privacy 1, viewing activity | "User interactions" only. | Item views are recorded per viewer (viewer, item, time) to count views for item owners. |
| Privacy 4, service providers | Names only Supabase. | Resend sends waitlist and invite emails (and internal alerts), and delivers Supabase Auth emails (password reset) through Supabase custom SMTP, from no-reply@cachecase.com (owner-verified 2026-11-27). Framer hosts the website and its form, and its built-in analytics are active. Addressed in the current draft; see `legal-policy-review-items.md` §3. |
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
3. **Set the consent versions** in both `lib/legal-policies.ts` and `supabase/functions/_shared/legal-policies.ts`: `termsOfService`, `privacyPolicy` and `communityGuidelines`, each to its document's date.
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
- The Terms, Privacy and Guidelines versions must be identical in the bundled documents, `lib/legal-policies.ts`, `supabase/functions/_shared/legal-policies.ts` and, once activated, `private.policy_requirements`. Unit tests and `check-policy-release.ts` enforce the first three; the activation SQL that `check-policy-release.ts` prints uses the same values.
- A sign-up records exactly the versions the app sent, and only if they equal the server's and any active requirement.
- An existing account acknowledges exactly the required versions. The app sends the versions it bundles; if they don't match, it asks the person to update the app first.
- **Changing a version later forces an app update.** Builds that send the previous version are refused with `consent_outdated`. Follow the order in section 4: migrations (if any), then the matching TestFlight build, then the edge function, a sign-up smoke test, expiry of older builds, and only then a new activation row.

## 4. Production rollout: migrations, edge function and activation

### What each piece does when it arrives

- **`20261205110000_signup_policy_consent.sql`** only adds things: the agreement table, guards and the five-argument signup function.
- **`20261205113000_policy_acknowledgment.sql`** adds:
  - the Guidelines version column;
  - `private.policy_requirements`, empty, so the gate is off;
  - the existing-account gate inside `private.caller_is_hidden()`, inactive while that table is empty;
  - `my_policy_status`, `acknowledge_policies` and `signup_policy_requirement_met`;
  - the six-argument signup function, which replaces the five-argument one.

  Neither migration touches the legacy `redeem_waitlist_invite(text, uuid)`, so **the deployed v11 function keeps sign-up working after both are applied.**
- **The new edge function:**
  - requires the agreement to all three documents and the 18+ confirmation;
  - refuses sign-up while any version is `draft`;
  - checks any active requirement **before** creating an account, so a mismatch never creates and then rolls back an account. A rollback would also delete the invite's waitlist row.
- **Activation** (a row in `private.policy_requirements`) is the only step that affects existing accounts. Until then, nobody is gated.

### How older app builds behave (all recoverable, no lasting damage)

| Build | Against the new function | Once activated |
|---|---|---|
| 23 and earlier (no agreement screens) | Sign-up refused (`consent_required`); shown as "We couldn't create your account. Try again." Nothing is created. | Signed-in users see an empty app, and writes fail. Updating the app and accepting resolves it. Sign-in, password recovery and deletion are unaffected. |
| Built with the draft versions | Sign-up refused (`consent_outdated` or `policies_unpublished`). Nothing is created. | Shows the acknowledgment screen, but asks the person to update CacheCase, because it doesn't carry the required documents. |
| Built with the published versions | Works. | Shows the acknowledgment screen until accepted, then the app. |

### Sequence

0. **Preconditions.**
   - Section 2 is complete and committed.
   - `node scripts/deploy/check-policy-release.ts` prints READY, and `node scripts/legal/check-published-policies.ts` shows ✓ for all three.
   - Group messaging is not merged.
1. **Pause invitations.** Grant no new invites. Note any granted but unredeemed ones in Admin → Waitlist Management.
2. **Check what will be applied.** `supabase migration list --linked`: production must end at `20261204120000`, with exactly `20261205110000` and `20261205113000` pending. Then `supabase db push --dry-run` must list only those two. If anything else is listed, stop.
3. **Apply both migrations:** `supabase db push`. Sign-up keeps working (v11), and nobody is gated (no requirement). Verify read-only in the SQL editor:
   - `public.policy_acceptances` has a `guidelines_version` column;
   - `private.policy_requirements` is empty;
   - `redeem_waitlist_invite_with_consent(text, uuid, text, text, text, integer)` and `signup_policy_requirement_met` are executable by `service_role` only.
4. **Release the matching app** (build 24 or later, from the commit with the dated versions) to all testers.
5. **Deploy the edge function:** `supabase functions deploy redeem-waitlist-invite`. Deploy this function only, and **never add `--prune`**.
6. **Smoke-test sign-up** with an owner-issued invite on the new build. Expect one `policy_acceptances` row: the three dated versions, `age_confirmed_minimum = 18`, `context = 'signup'`.
7. **Expire older TestFlight builds** (23 and earlier), then resume invitations.
8. **Activate the existing-account requirement**, after the documents are live and step 7 is done. Run the SQL that `check-policy-release.ts` prints:
   ```sql
   INSERT INTO private.policy_requirements (terms_version, privacy_version, guidelines_version, minimum_age, effective_at)
   VALUES ('<terms date>', '<privacy date>', '<guidelines date>', 18, now());
   ```
   - To give notice first, use a future `effective_at` instead of `now()`. Open apps re-check at that moment.
   - From `effective_at`, every account without a matching agreement is held server-side on every request, including sessions already open. The app shows **Updated policies**.
   - New sign-ups already match, so they are never held.
9. **Verify** with a test account that existed before activation:
   - it sees Updated policies;
   - it can open the three documents, Download My Data, Delete Account and Sign Out;
   - accepting returns it to the app and records `context = 'acknowledgment'`.

### Rollback

- **Gate (step 8):** `DELETE FROM private.policy_requirements;` releases every account immediately. Alternatively, set `effective_at` in the future. No data is lost; recorded agreements stay.
- **Edge function (step 5):** redeploy `supabase/functions/redeem-waitlist-invite` from `7c30c18`, the version deployed as v11. Sign-up then works again without recording consent. It calls only the legacy function, which neither migration changes.
- **Migrations (step 3):** both only add things or replace functions. Rolling back the code (above) and removing the requirement row is enough; the new objects can stay.

**Never delete agreement rows to "reset" someone.** They are immutable by design. Change the requirement instead.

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

**Do not create this file before step 5 has happened in production.** Applied any earlier, the deployed v11 function would fail every redemption. If the edge function is ever rolled back to v11 (section 4, Rollback), this revoke must be reverted first.

## 6. Checks

| Command | When |
|---|---|
| `node --test lib/*.test.ts lib/legal-documents/*.test.ts` | Every change |
| `deno test --no-lock supabase/functions/_shared/ supabase/functions/account-export/collect.test.ts` | Every change |
| `npx tsc --noEmit -p .` | Every change |
| `supabase test db supabase/tests/database/{signup_policy_consent,policy_acknowledgment}.test.sql` | Local stack (transactional) |
| `CACHECASE_STACK_WORKDIR=<isolated> node scripts/integration/invite-password.ts` | Isolated local stack, with functions served using `CACHECASE_LOCAL_ALLOW_DRAFT_POLICIES=1` while the versions are drafts |
| `CACHECASE_STACK_WORKDIR=<isolated> node scripts/integration/policy-acknowledgment.ts` | Isolated local stack only (refuses anything else); same functions env |
| `node scripts/deploy/check-policy-release.ts` | Before the edge-function deploy and before a release build; must print READY |
| `node scripts/legal/check-published-policies.ts` | After publishing in Framer; must show ✓ ×3 |

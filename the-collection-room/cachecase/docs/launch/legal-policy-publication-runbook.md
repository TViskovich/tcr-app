# Legal policy publication and sign-up consent rollout

**Status (updated 2026-12-03):** prepared, not executed. Nothing here has been published, deployed or applied to staging or production. The sequence in sections 2–6 is unchanged.

This covers publishing the CacheCase Privacy Policy, Terms of Service and Community Guidelines, activating the sign-up agreement and 18+ confirmation in production, and requiring existing accounts to acknowledge the published policies. It applies to `09bc32e feat(legal): embed policies and enforce signup age and consent` and the existing-account acknowledgment change (`20261205113000_policy_acknowledgment.sql`).

The owners' approval checklist is `legal-owner-approval-checklist.md`. The working list of review items is `legal-policy-review-items.md`, and the unresolved legal questions, with the complete drafts, are recorded in `legal-attorney-review-package.md`.

## Where things stand (2026-12-03)

- **The app bundles all three documents** (`lib/legal-documents/`) as revised **drafts**: `status: 'draft'`, `version: 'draft'`, and both date lines read "To be assigned upon publication". They have not yet been approved by the owners. There is no external attorney review (owner decision, December 2026).
  - The revisions are in `77e4820` and `7e3d97d`. The Privacy Policy also discloses that TestFlight feedback is forwarded to the team's Slack workspace.
  - The text in `legal-attorney-review-package.md` is generated from the bundled text, and its appendices match it exactly.
- **The consent versions are `draft`** for the Terms, Privacy Policy and Community Guidelines, in both the app (`lib/legal-policies.ts`) and the server (`supabase/functions/_shared/legal-policies.ts`). The server refuses every sign-up on a hosted project while any of them is `draft` (`409 policies_unpublished`). `check-policy-release.ts` reports NOT READY.
- **The existing-account gate is built but OFF.** It only applies once the owners add a row to `private.policy_requirements` (section 4, step 8). Without that row nothing changes for anyone.
- **cachecase.com still shows the previous versions.** It is built in Framer, not in this repository.
- **Production** (checked 2026-12-03, read-only):
  - It runs the pre-consent `redeem-waitlist-invite` (code of `7c30c18`, deployed 2026-11-15 as v11; now shown as v14 only because setting function secrets redeploys every function), which records no consent or age.
  - Its database is at **144 migrations**: both consent migrations were applied on 2026-12-04 05:16 UTC with the moderation fix (`moderation-alerts-activation.md`, Part 0). `private.policy_requirements` is empty and `policy_acceptances` has 0 rows, so nothing is enforced. Section 4, steps 2–3 are therefore "confirm already applied".

## 1. Decisions needed before publication

### Owner decisions

Approved:

- 18+ minimum age, for the invite-only TestFlight beta. No under-18 or parental-consent features.
- Effective dates are the actual publication dates.
- Effective Date and Last Updated lines in all three documents.
- Existing accounts must acknowledge (implemented, off until activated).
- The Guidelines version is recorded (implemented).
- Agreements appear in Download My Data (implemented).
- `info@cachecase.com` is the contact, subject to a delivery check.
- The App Store age rating follows actual app functionality.
- TestFlight feedback keeps being forwarded to Slack, and the Privacy Policy discloses it.

Still open:

1. **Publication dates.** Set them on the day each document is published, and write them as `Effective Date: Month D, YYYY`.
2. **Mailbox check.** Send a test message to `info@cachecase.com` from an outside account. Confirm it arrives and is monitored.
3. **App Store Connect age rating.** Complete the questionnaire from what the app actually does (user-generated content, messaging, and so on). Don't infer the rating from the 18+ account age.
4. Retention items that don't block publication (unredeemed waitlist signups, moderation notes): see `legal-policy-review-items.md` §§3–4.

### Legal review: owner-managed (decided December 2026)

The owners decided not to obtain external attorney review for the initial beta. Attorney review is **not** a release gate. The owners approve the documents with `legal-owner-approval-checklist.md`, which also lists the unresolved legal risks they accept. The documents must never be described as legally certified or compliant.

The open legal questions, with the facts behind them, stay recorded in `legal-attorney-review-package.md` (§4 and §6). Its appendices are generated from the bundled text.

For section 2, step 1, "resolve every item in section 1" means: the owner decisions above are made, and the owners have signed off the checklist, including the accepted risks.

## 2. Publication plan

Do these in order. Nothing goes live until every step before it passes.

1. **Approve** the final text of all three documents, with dates, and resolve every item in section 1.
   Steps 2–4 are scripted: on the publication day, `node scripts/legal/prepare-publication.ts YYYY-MM-DD` shows the plan, and `--apply` makes the edits. It accepts only today's date and refuses unless all three documents are drafts. Text changes from step 1 are made first, by hand.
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

## 2a. Publication day: December 4, 2026 (version `2026-12-04`)

Owner decisions D1–D10 are recorded in `legal-owner-approval-checklist.md`. Start only when the checklist is complete and signed, the `info@` test (D9) has passed, and Framer can be published **the same day** (D10). The script accepts only the machine's local date, so run steps 1–6 and the Framer publication between 00:00 and 23:59 Pacific on December 4. If Framer can't go live that day, stop before step 1 and pick a new date.

Run from `the-collection-room/cachecase`, on `main` with a clean tree:

1. **Preview:** `node scripts/legal/prepare-publication.ts 2026-12-04`. It must list exactly these 8 files and write nothing:
   - `lib/legal-documents/privacy-policy.ts`, `terms-of-service.ts`, `community-guidelines.ts`;
   - `lib/legal-policies.ts`, `supabase/functions/_shared/legal-policies.ts`;
   - `lib/legal-documents/legal-documents.test.ts`, `lib/legal-policies.test.ts`, `supabase/functions/_shared/legal-policies.test.ts`.
2. **Apply:** `node scripts/legal/prepare-publication.ts 2026-12-04 --apply`. This also turns the test release gates into ordinary tests (section 2, step 4 needs no hand edits).
3. **Checks** (section 6):
   ```
   node --test lib/*.test.ts lib/legal-documents/*.test.ts                    # 0 fail, 0 todo
   deno test --no-lock --allow-env supabase/functions/_shared/ supabase/functions/account-export/collect.test.ts
   npx tsc --noEmit -p .
   node scripts/deploy/check-policy-release.ts                                # must print READY … 2026-12-04
   ```
   A rehearsal at `d1b61e1` (dated 2026-12-03, discarded) gave: 184/184 unit tests, 80/80 Deno tests, READY.
4. **Commit** the 8 files: `docs(legal): publish policies effective 2026-12-04`.
5. **Export for Framer:** `node scripts/legal/export-policies.ts dist/legal`. It writes `privacy-policy`, `terms-of-service` and `community-guidelines` as `.html` and `.md`, with no `DRAFT-PREVIEW` in the names. **Use only these files.** Text staged in Framer from the earlier draft previews still says "To be assigned upon publication", so it must be replaced.
6. **Publish in Framer** (same day): replace the text of `/privacy-policy`, `/terms-of-service` and `/community-guidelines` with the exported files, keeping the page paths. Check the staging preview, then publish.
7. **Verify the live site:** `node scripts/legal/check-published-policies.ts` must show ✓ for all three. If any page differs, fix the website, not the bundled text.
8. **Then** section 4: build 24 from the step 4 commit, external review, and only after approval the function deploy and activation (`INSERT … VALUES ('2026-12-04', '2026-12-04', '2026-12-04', 18, …)`, printed by `check-policy-release.ts`).

**If anything fails before step 6,** reset the 8 files (`git checkout -- <files>`, or revert the step 4 commit) and nothing public has changed. After step 6 the website and app must match; re-run step 7 until they do.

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
2. **Check what will be applied.** *(If the moderation fix `20261206120000` was pushed first — `moderation-alerts-activation.md` Part 0 — both consent migrations are already applied: confirm that with `supabase migration list --linked` and the step 3 checks, and skip the push.)* `supabase migration list --linked`: production must end at `20261204120000`, with exactly `20261205110000` and `20261205113000` pending. Then `supabase db push --dry-run` must list only those two. If anything else is listed, stop.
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
| `deno test --no-lock --allow-env supabase/functions/_shared/ supabase/functions/account-export/collect.test.ts` | Every change. `--allow-env` is required: `_shared/recent-auth.test.ts` reads `ACCOUNT_RECENT_AUTH_SECONDS` and fails without it |
| `npx tsc --noEmit -p .` | Every change |
| `supabase test db supabase/tests/database/{signup_policy_consent,policy_acknowledgment}.test.sql` | Local stack (transactional) |
| `CACHECASE_STACK_WORKDIR=<isolated> node scripts/integration/invite-password.ts` | Isolated local stack, with functions served using `CACHECASE_LOCAL_ALLOW_DRAFT_POLICIES=1` while the versions are drafts |
| `CACHECASE_STACK_WORKDIR=<isolated> node scripts/integration/policy-acknowledgment.ts` | Isolated local stack only (refuses anything else); same functions env |
| `node scripts/deploy/check-policy-release.ts` | Before the edge-function deploy and before a release build; must print READY |
| `node scripts/legal/check-published-policies.ts` | After publishing in Framer; must show ✓ ×3 |

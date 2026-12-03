# Legal policies: review items before publication

**Status:** All three bundled documents (`lib/legal-documents/*.ts`) are revised **drafts**: status `draft`, version `draft`, both date lines "To be assigned upon publication". They have **not** yet been approved by the owners. **Owner decision (December 2026):** no external attorney review for the initial beta; the questions marked for counsel below are recorded as unresolved risks the owners accept, not release gates (see `legal-owner-approval-checklist.md`). Nothing here is legal advice, and the documents are not legally certified.

This document replaces `legal-policy-proposed-revisions.md` as the working list. The editorial proposals in that file have now been applied to the drafts.

## 1. What changed

| Document | Before | Now |
|---|---|---|
| Privacy Policy | 12 sections, ~1,240 words; no retention periods; only an "Effective Date: November 11, 2026" line; Resend, Framer, the waitlist, item views and policy agreements not disclosed | 13 sections, ~2,750 words. Adds: waitlist and invitations, policy agreements and age confirmation, item views, photo metadata, reports/blocks/moderation records, website visits (Framer analytics), "What Others Can See" (including the Grails exception and public image files), named providers (Supabase, Resend, Framer; Apple separately), the auth email sender, US storage, a retention section with the real periods (recovery copies: no automatic expiry), Download My Data contents, the 14-day and delete-now deletion paths and what remains afterwards (including backups). Both date lines, unassigned. |
| Terms of Service | 18 sections; §10 contained a note to the drafter; §11 had no notice procedure; §15 mentioned "officers, employees" and had no clear structure; §17 named no law | 19 sections. Intro defines "you" and states that the operators are individuals with no incorporated company. §1 states invite-only beta, Registry unavailable. §2 adds single-use, email-bound invitations and the 18+ confirmation. §6 says reported messages are kept with the report. §7 describes human, multi-administrator moderation and makes no review-time promise. §10 describes the real deletion options and replaces the drafting note. §11 adds notice and counter-notice procedures (no agent is claimed). §15 is a no-cap liability exclusion with mandatory carve-outs. §16 describes in-app re-acceptance. §17 Nevada law, informal resolution first, courts and small claims, no arbitration. New §18 General Terms. §19 Contact. |
| Community Guidelines | 17 sections; no age rule; §13 contained "must comply with … approved operating procedures" (a drafting note) | 17 sections. Intro names the operators, says the beta is invite-only, makes the Guidelines part of the Terms, and states the 18+ rule. Impersonation of other collectors and fake payment requests are added. §3 points to the copyright procedure in Terms §11. §10 makes no review-time or outcome promise. §13 states the reporting duty plainly. §15 covers under-18 accounts. §16 covers in-app re-acceptance. |

The required sentences are kept word for word: the Terms 18+ sentence, Privacy §10, "zero tolerance for child sexual exploitation and abuse", and the final sentences of the Terms and the Guidelines.

## 2. Facts verified against the code

| Statement in the drafts | Source |
|---|---|
| Accounts require a single-use invitation bound to the email address it was sent to; invitation codes are stored hashed | waitlist/invite migrations, `grant-waitlist-access` |
| Policy versions, the 18+ confirmation and a timestamp are recorded; no date of birth is collected | `20261205110000`, `20261205113000` (`policy_acceptances`) |
| Policy agreements are deleted with the account | `finalize_account_deletion` cascade |
| Item views: per-viewer rows are used for 30 minutes and removed lazily; owners see totals only | `20261101120000_add_item_view_tracking.sql` |
| Download My Data archives expire after 7 days, or earlier on a new request or deletion | `account-export` |
| Report evidence and restricted images become eligible for deletion ≥90 days after resolution or release, by manual two-administrator purge (no automatic schedule) | `20261123120000_moderation_retention_foundation.sql`, moderation-retention runbook |
| Reports and moderation records are kept after account deletion with the account link set to NULL; the evidence snapshot can still contain the reported content | report/moderation FKs (`ON DELETE SET NULL`) |
| 14-day pending deletion, cancellable; delete-now where offered; deleted usernames kept 90 days as a keyed fingerprint; deletion job records 30 days | `20261106120000_account_permanent_deletion.sql` |
| Timed and indefinite suspensions | `20261122120000_account_suspension.sql` |
| Reportable content: profiles, posts, comments, messages, collection items, folders | `20261114120000_add_content_reports.sql` |
| Grails showcase items appear on the profile even when private; avatars and post images are in public buckets | Grails RLS, storage bucket config |
| Supabase (us-east-1), Resend for waitlist and invitation emails, Framer for cachecase.com | project config, `_shared/resend.ts`, `server: Framer` header |
| No third-party analytics or crash SDKs **in the app** | `package.json` |

### Facts verified by the owners (2026-11-27, outside the repository)

| Statement in the Privacy Policy draft | Verified fact |
|---|---|
| §4: Supabase provides authentication; Resend delivers account emails such as password-reset codes | Supabase Auth handles authentication; Resend delivers authentication and password-reset emails through Supabase's custom SMTP configuration |
| §4: account emails come from no-reply@cachecase.com, which takes no replies | The authentication sender is no-reply@cachecase.com |
| §1 "Website Visits", §2, §4: Framer hosts cachecase.com and its built-in analytics report pageviews, visitor counts, referrals, device categories and approximate geography; no other tracking scripts | Framer hosts cachecase.com; its built-in analytics are active and report those categories; no custom tracking scripts are installed |
| §1: the app (not the website) uses no third-party analytics | As above, plus `package.json` |
| §6: recovery copies do not expire or get deleted automatically; no fixed period set | Operator recovery copies have no enforced automatic expiration. Daily retention monitoring runs in **report-only** mode (it deletes nothing). The three legitimate recovery points pass integrity-seal verification. |
| §6, §9: deletion does not immediately remove information from existing backups and recovery copies | Account deletion does not purge existing backup copies |
| **Terms §10** (same facts): recovery copies may hold pre-deletion information, have no fixed or automatically enforced expiration, and are not immediately cleared by deletion; the Privacy Policy gives details | As above. Replaces "until they expire or are replaced". |

The draft deliberately makes **no** claim that cookies or IP addresses are not collected: it says Framer processes IP addresses to deliver and analyze the site, and points to Framer's own policy for cookies. It does not claim a 30-day backup deletion. If automatic 30-day deletion is activated later, §6 can be changed then (with a new policy version).
| Registry and transfers are off in the beta | `lib/beta-features.ts` |
| Direct messages are not end-to-end encrypted | message schema (plain rows) |

## 3. Disclosures that could not be verified from the repository

The owners must confirm each of these, or change the code or the text, before publication.

1. ~~**Password-reset email sender.**~~ **Resolved 2026-11-27:** Resend via Supabase custom SMTP, from no-reply@cachecase.com. Privacy §4 updated.
2. **Backup retention.** *Partly resolved 2026-11-27:* §6 now states that recovery copies have no automatic expiry and no fixed period, and §9 that deletion does not immediately remove information from them. Still open: confirm the Supabase plan's backup window (the text says only "a limited period"), and decide whether to approve automatic deletion of recovery copies; an indefinite period is hard to defend. **Counsel:** is "kept until we delete them" acceptable, or must a period be set before publication?
3. ~~**TestFlight feedback.**~~ **Resolved 2026-12-03:** the deployed `testflight-feedback-webhook` (v10; its source is not in this repository) stores nothing in CacheCase's database. It forwards each screenshot or crash feedback submission to the team's Slack workspace: the tester's name or email, submission time, device model and iOS version, app version and build number, the written comment, screenshot links, and Apple's feedback ID. The owners decided to keep it, and Privacy §1, §2, §4 and §6 now disclose it. **Counsel:** retention and access questions are in the attorney package §6.5.
4. **Photo metadata.** Avatars and new post photos may keep EXIF data, including GPS. The text tells users this. Stripping metadata on upload would be the better fix, and the sentence can then be simplified.
5. ~~**Framer analytics.**~~ **Resolved 2026-11-27:** built-in analytics active, no custom scripts; disclosed in Privacy §1 ("Website Visits"), §2 and §4. Still open: whether Framer sets any cookies or needs a cookie notice. The draft makes no claim either way and refers to Framer's policy. **Counsel:** confirm that's enough for the US-only beta audience.
6. **info@cachecase.com delivery.** Send a test message from an outside account and confirm that it arrives and that someone monitors the inbox.
7. **Unredeemed waitlist signups.** These are kept with no fixed period. Decide a period (for example 12 months), or keep the current "until deleted on request" wording.

## 4. Owner decisions still open

- **Moderation notes and child-safety evidence:** no approved retention period exists. The drafts say "no fixed period" and "as long as legally needed".
- **Consent records after account deletion:** they are currently deleted (the owners' decision). Counsel should confirm that no proof-of-agreement record needs to survive deletion.
- **Liability cap:** see §15 below.

## 5. Clauses with unresolved legal questions (no attorney review; owner-accepted risks)

### Terms §10: Account Deletion and Data Export
Proposed: the drafting note is removed. The section now describes the two deletion paths and the categories of records that remain afterwards, and points to the Privacy Policy for periods.
*Questions:* Is cross-referencing the Privacy Policy for retention periods enough? Should the child-safety preservation language name the statute (18 U.S.C. §2258A) or stay general?

### Terms §11: Intellectual-Property Complaints
Proposed: notice and counter-notice procedures by email to info@cachecase.com, using subject lines; the elements follow 17 U.S.C. §512(c)(3) and (g)(3); a repeat-infringer policy is included. No designated agent is claimed.
*Questions:* (a) Should CacheCase register a DMCA agent with the US Copyright Office before launch? Safe-harbor protection depends on registration, and registration requires a postal address. Neither exists today. (b) If an agent is registered, what address should be used, given that there is no entity or business address? (c) Is the counter-notice jurisdiction wording appropriate for individual operators?

### Terms §15: Limitation of Liability
Proposed: it states that the Service is free during the beta; excludes indirect, incidental, special, consequential and punitive damages and lost profits, data or goodwill; and carves out fraud, gross negligence, willful misconduct, and death or personal injury caused by negligence. The "officers, employees" wording is removed. **There is no monetary cap.**
*Owner decision:* add a cap, or not. Suggested wording if one is wanted: "To the fullest extent permitted by applicable law, our total liability for all claims relating to the Service will not exceed one hundred US dollars (US$100)."
*Questions:* Is an exclusion without a cap enforceable and enough for a free beta? Do the carve-outs cover what Nevada and the users' home states require? What personal liability do the two individual operators carry without an entity, and should an LLC be formed before public launch?

### Terms §17: Governing Law and Disputes
Proposed: Nevada law without regard to conflict-of-law rules; non-waivable home-state protections are preserved; informal resolution by email first; state or federal courts in Nevada unless home-state law gives the user the right to sue locally; small claims allowed; no arbitration and no class-action waiver.
*Questions:* (a) Is Nevada appropriate? Should a county be named (for example Clark County)? (b) Should informal resolution be a mandatory step with a time period (for example 30 days)? (c) Do the owners want arbitration or a class waiver? Neither is proposed. (d) Is the home-state carve-out wording sound?

### Terms §18: General Terms
Proposed: entire agreement, severability, no waiver, no assignment by the user.
*Questions:* Should CacheCase be allowed to assign the Terms (for example to a future LLC)? Should there be a survival clause and a notices clause?

### Operator identity (all three documents)
The operators are named as two individuals. "CacheCase is not a separately incorporated company." No address is given.
*Questions:* Does any applicable consumer-protection law, privacy law (for example a state privacy law, if its thresholds are ever met) or the DMCA require a postal address? Is the wording right?

### Privacy §6: Data Retention
The periods match the implementation (see §2). "No fixed period" is stated where none exists.
*Questions:* Are the "no fixed period" disclosures acceptable, or must periods be set before publication? Is "legal holds up to one year at a time" acceptable wording?

### Privacy §4: Business transfer
"In connection with a merger, acquisition, business restructuring, or transfer of assets" is kept from the review draft.
*Question:* Is this appropriate with no entity?

## 6. Publishing on Framer

Follow `legal-policy-publication-runbook.md`. In summary:

1. The owners approve the final text of all three documents (`legal-owner-approval-checklist.md`).
2. Pick the publication date. In each `lib/legal-documents/*.ts`, set both date lines to it (`Effective Date: Month D, YYYY`, `Last Updated: Month D, YYYY`), set `status: 'published'`, and set `version` to the ISO date.
3. Set the same versions in `lib/legal-policies.ts` and `supabase/functions/_shared/legal-policies.ts`.
4. Update `lib/legal-documents/legal-documents.test.ts`: the word counts (if the text changed), the date-line test, the placeholder test, and the three TODO release gates.
5. Run `node scripts/deploy/check-policy-release.ts`. It must print READY.
6. Run `node scripts/legal/export-policies.ts dist/legal` to produce the HTML and Markdown for each document.
7. In Framer, replace the content of `/privacy-policy`, `/terms-of-service` and `/community-guidelines` with the exported text. Keep the same paths, because App Store Connect and the app link to them. Check the staging preview, then publish the site.
8. Run `node scripts/legal/check-published-policies.ts`. All three must match.
9. Commit. Then follow the runbook's rollout sequence (section 4), in this order: apply the migrations, release the matching TestFlight build to all testers, deploy the `redeem-waitlist-invite` edge function (never with `--prune`), smoke-test sign-up, expire older TestFlight builds, and only then activate existing-account acknowledgment with the SQL that `check-policy-release.ts` prints.

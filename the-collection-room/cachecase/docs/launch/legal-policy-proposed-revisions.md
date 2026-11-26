# Proposed revisions to the review drafts (for owner and legal approval)

**Status:** PROPOSED, not applied. The app still bundles the review drafts (`*_Revised_FOR_REVIEW.pdf`) word for word, all three marked `draft`. Nothing here is approved, published, or legal advice.

Each change is tagged:

- **[EDITORIAL]** — wording that makes the text match what the app and code actually do. Needs owner sign-off only.
- **[OWNER]** — follows a decision the owners have already approved, or needs one.
- **[LEGAL REVIEW]** — needs a qualified lawyer before publication.

The facts behind each change are taken from the repository. Sources are given in brackets.

How to use this: the owners approve, edit or reject each change. The approved text goes into the source documents. The documents are then published, and the bundled copies replaced, by following `legal-policy-publication-runbook.md`. Publication dates are never filled in here.

## All three documents: headers [OWNER: approved decision 3]

Every document starts with both lines, filled in at publication:

```
Effective Date: <the date it is published>
Last Updated: <the date it is published>
```

- The Privacy Policy draft currently has only "Effective Date: November 11, 2026". It needs both lines, with the new publication date, because the revision is material.
- The Terms and Guidelines drafts read "To be assigned upon publication". Replace that at publication.
- The app checks that the first line reads `Effective Date: Month D, YYYY` and matches the version it records.

## Privacy Policy

### 1. Information We Collect: new subsection after "Account and Profile Information" [OWNER: decisions 1, 4, 5] [LEGAL REVIEW: retention]

> **Policy Agreements and Age Confirmation**
>
> When you create an account, and when you accept updated policies, we record which versions of our Terms of Service, Privacy Policy and Community Guidelines you agreed to, when you agreed, and that you confirmed you are at least 18 years old. We do not ask for or store your date of birth.

*Source:* `public.policy_acceptances`, which holds the three versions, the confirmed minimum age, the context and a timestamp (`20261205110000`, `20261205113000`).

*Retention to decide:* these records are currently deleted together with the account. Counsel should decide whether proof of agreement must be kept after deletion. If so, the code must change before publication.

### 1. Information We Collect: new subsection "Waitlist and Invitations" [EDITORIAL]

> If you join the CacheCase waitlist, we collect the name and email address you provide, and any username reserved for you. We use them to manage the waitlist and to send your invitation. When you create your account with an invitation, the waitlist record is linked to your account; it is deleted if you delete your account.

*Source:* `waitlist_signups` holds name, email, an optional reserved username and dates. It is submitted through the website form (`join-waitlist`) and deleted on account deletion (`finalize_account_deletion`). Data export includes the linked record.

*[OWNER]* There is no defined retention for waitlist signups that are never redeemed. Decide one, or state that they are kept until deleted on request.

### 1. Social Interactions: viewing activity [EDITORIAL] [LEGAL REVIEW: whether this needs more prominence]

Add to the "To operate these features" list:

> - Which signed-in collectors viewed an item, to count views for the item's owner

*Source:* `collection_item_view_dedupe` stores viewer, item and time, and `collection_item_view_counts` stores the totals. The Dashboard shows owners their item view counts. No retention period is defined for the per-viewer rows.

### 2. How We Use Information [EDITORIAL]

Add:

> - Record your agreement to our policies and your confirmation that you meet the minimum age

### 4. Third-Party Services and Information Sharing [EDITORIAL] [OWNER: one fact to confirm]

After the Supabase list, add:

> CacheCase also uses:
> - **Resend**, to send emails such as waitlist confirmations and invitations;
> - **Framer**, which hosts the CacheCase website, including the waitlist form.

*Source:* `join-waitlist` and `grant-waitlist-access` send through Resend (`_shared/resend.ts`). cachecase.com is served by Framer (`server: Framer`).

*[OWNER]* Confirm which provider sends account emails such as password-reset codes (the configured Supabase Auth email service), and name it here.

### 6. Data Retention [LEGAL REVIEW] [OWNER: decision 6 context]

The draft gives no periods, yet Terms section 10 requires them to be "accurately described in the published Privacy Policy". These are the periods the system actually implements:

| Record | Period | Source |
|---|---|---|
| Account pending deletion | 14 days, then permanently deleted (or at once with Delete Now) | account deletion migrations |
| Download My Data archive | 7 days, or until a new one is requested or the account is deleted | `account-export` |
| Report evidence | 90 days after the report is resolved | moderation-retention-runbook (enforced) |
| Quarantined media copies | 90 days after release | moderation-retention-runbook (enforced) |
| Original values of moderated profile fields | 90 days after the restriction ends | moderation-retention-runbook (provisional) |
| Moderation notes | 1 year | moderation-retention-runbook (**proposed: legal review**) |
| Ordinary legal holds | up to 1 year | moderation-retention-runbook (provisional) |
| Username reservation after deletion | 90 days, as a keyed fingerprint, not the username | `20261106120000` |
| Deletion job records (no email or username) | 30 days after completion | `20261106120000` |
| Database backups | up to 7 days | **[CONFIRM the production setting]** |

`docs/launch/privacy-policy-draft-account-deletion.md` already has reviewed-for-accuracy wording for most of these, with its own legal-review notes. Counsel should choose between a table like this and that wording.

### 7. Your Privacy Rights and Choices [EDITORIAL] [OWNER: decision 6]

Replace "Access personal information associated with your account" with:

> - Access and download a copy of your data, using Download My Data in the app (Dashboard → Account & Security → Download My Data). The download includes your profile, collections, items, photos, posts, comments, messages you sent, and your policy agreements.

*Source:* `account-export`. `account/policy_acceptances.json` was added in this change.

### 8. Account and Data Deletion [EDITORIAL]

Replace "Users may access the available deletion options through their account settings." with:

> You can delete your account in the app under Dashboard → Account & Security → Delete Account. You can choose to have it deleted after a 14-day period during which you can cancel, or deleted permanently right away.

*Source:* `app/(tabs)/dashboard.tsx` and `app/account/delete.tsx`. Delete Account is also offered on the Suspended and Updated Policies screens.

### 9. Children's Privacy [no change]

Already 18+ in the review draft, consistent with decision 1.

### Registry [no change]

Already conditional ("if and when registry functionality is made available") in sections 1 and 2. The Registry is off in the beta (`lib/beta-features.ts`).

## Terms of Service

### 2. Eligibility [no change]

Already "You must be at least 18 … even if you receive an invitation", consistent with decision 1. Sign-up now requires an explicit 18+ confirmation, and existing accounts confirm when they accept updated policies.

### 16. Changes to These Terms [EDITORIAL] [OWNER: decision 4]

After "…seek renewed agreement when required by law or when changes are sufficiently material.", add:

> When we ask for renewed agreement, you will need to review and accept the updated Terms, Privacy Policy and Community Guidelines in the app, and confirm that you meet the minimum age, before you can continue using CacheCase. You can still download your data or delete your account without accepting.

*Source:* the existing-account acknowledgment flow (`20261205113000`, `app/account/acknowledge.tsx`).

### 10. Account Deletion and Data Export [LEGAL REVIEW]

"These exceptions, their purposes, and applicable retention periods must be accurately described in the published Privacy Policy." reads as a note to the drafter. Either remove it once the Privacy Policy has the retention section above, or confirm it is intended.

### 11. Intellectual-Property Complaints [LEGAL REVIEW]

The draft names no designated agent and gives no notice or counter-notice procedure. If CacheCase is to rely on the DMCA safe harbor (17 U.S.C. §512), counsel should advise on:

- registering an agent with the US Copyright Office and publishing that agent's contact details;
- the required notice elements;
- the counter-notification process;
- the repeat-infringer policy wording.

### 15. Limitation of Liability [LEGAL REVIEW]

- No cap on direct damages.
- "Officers, employees" doesn't fit two individual operators with no entity.
- Two overlapping closing sentences.

### 17. Governing Law and Disputes [LEGAL REVIEW]

No governing law or venue. Counsel decides whether to name them or deliberately leave them open. If left open, consider merging the two consecutive "applicable law" sentences [EDITORIAL].

### Operator identity (intro and 18) [LEGAL REVIEW]

The operators are named as two individuals, with no entity and no postal address (the address line was removed). Counsel should advise on personal liability, and on whether consumer-protection law, the DMCA agent or a data-protection contact requires an address. Do not add an entity or address until one exists and is approved.

### Contact [OWNER: decision 7]

`info@cachecase.com` is used throughout. Confirm delivery before publication: send a test message from an outside account and confirm it arrives and is monitored.

## Community Guidelines

- **Headers:** see the top of this document.
- **[EDITORIAL]** Section 12 or 15: optionally say that accounts of people under 18 may be restricted or removed, to match Terms section 2 and Privacy section 9. Not required, because the Terms already make eligibility part of the agreement.
- **Contact:** `info@cachecase.com` throughout. No other changes proposed.

## Consistency check after approval

Before publishing, confirm in the approved text that:

- all three use the same operator wording and the same contact address;
- the minimum age is 18 everywhere it appears;
- the Registry is never described as available;
- the retention periods in the Privacy Policy match the table above, or the code is changed to match the policy;
- both header lines are present in all three.

`node scripts/deploy/check-policy-release.ts` and `node scripts/legal/check-published-policies.ts` then check the published result against the app.

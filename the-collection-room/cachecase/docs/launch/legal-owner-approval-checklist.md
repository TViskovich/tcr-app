# Legal policies: owner approval checklist

**For:** Emilio Gonzales and Thomas Viskovich · **Prepared:** December 3, 2026

The owners decided (December 2026) to publish the Privacy Policy, Terms of Service and Community Guidelines for the initial invite-only, 18+ TestFlight beta **without external attorney review**. This checklist is how the owners approve them. It is not legal advice. Approving it does not make the documents legally certified or confirm that they comply with any law.

Tick each item only after reading the text it refers to. The complete text is what the app bundles (`lib/legal-documents/*.ts`). The same text is in Appendices A–C of `legal-attorney-review-package.md`, and the app shows it under Dashboard → Legal & Policies.

## 1. Complete final text

- [ ] I have read the complete Privacy Policy (13 sections), Terms of Service (19 sections) and Community Guidelines (17 sections).
- [ ] Each statement of fact is true today. The facts were checked against the code and against the owners' confirmations in `legal-policy-review-items.md` §2.
- [ ] Any change I want is made in `lib/legal-documents/*.ts` before publication, and the tests pass after it. The website copy is generated from that text, so the app and the website stay identical.

## 2. Operator identification

- [ ] The documents say CacheCase is operated by Emilio Gonzales and Thomas Viskovich as individuals, and is not a separately incorporated company.
- [ ] No LLC, company, postal address or registered agent is stated. The only contact is info@cachecase.com.
- [ ] **Accepted risk:** without an entity, the two operators may be personally liable for claims relating to CacheCase. Naming them together may also make them jointly liable.

## 3. Copyright complaints (Terms §11)

- [ ] Notice and counter-notice go by email to info@cachecase.com, with the elements of 17 U.S.C. §512(c)(3) and (g)(3), and a repeat-infringer policy.
- [ ] The Terms do **not** claim a designated DMCA agent, and none is registered.
- [ ] **Accepted risk:** the DMCA safe harbor depends on a designated agent registered with the US Copyright Office, and registering one needs an address. Until an agent is registered, CacheCase may not have safe-harbor protection for user uploads.

## 4. Liability and disputes (Terms §15, §17, §18)

- [ ] §15 excludes indirect, incidental, special, consequential and punitive damages, and lost profits, data and goodwill. It keeps liability for fraud, gross negligence, willful misconduct, and death or personal injury caused by negligence. **There is no monetary cap.**
- [ ] §17 applies Nevada law and keeps the user's non-waivable home-state protections. Informal resolution by email comes first. Disputes go to Nevada state or federal courts, unless home-state law lets the user sue locally. Small claims are allowed. There is no arbitration and no class-action waiver.
- [ ] §18 covers the entire agreement, severability and no waiver, and bars the user from assigning the agreement.
- [ ] **Accepted risks:**
  - An exclusion with no cap may give less protection than expected.
  - No county is named.
  - §18 doesn't let CacheCase assign the Terms to a future company, and has no survival or notices clause. Forming an LLC later would mean new documents and fresh acceptance.

## 5. Data collection, retention and deletion (Privacy §§1, 4–6, 8–9, 11; Terms §10)

- [ ] **Collection.** What is collected:
  - account and sign-in details, invitations and the waitlist;
  - policy agreements and the 18+ confirmation (no date of birth);
  - profile, collections, items and photos (which can keep location metadata);
  - posts and comments, direct messages, item views;
  - reports, blocks and moderation records;
  - technical information, TestFlight feedback, Framer website analytics, and support email.
- [ ] **Storage.** App data is stored with Supabase in the United States. The other providers (Resend, Framer, Slack, and Apple separately) process information on their own systems, which may be elsewhere.
- [ ] **Retention periods.** The fixed periods in Privacy §6 match the system:
  - Download My Data archives: 7 days.
  - Report evidence and restricted images: at least 90 days.
  - Deleted usernames: 90 days.
  - Deletion records: 30 days.
  - Legal holds: up to one year at a time.
- [ ] **Where no period is set, the text says so:**
  - unredeemed waitlist signups;
  - moderation records;
  - TestFlight feedback in Slack;
  - recovery copies, which "do not currently expire or get deleted automatically … they are kept until we delete them".
- [ ] **Deletion.** The 14-day scheduled deletion and immediate deletion (where offered) are described accurately, along with what remains afterwards. Policy agreements are deleted with the account, and deletion doesn't immediately remove information from backups and recovery copies. The in-app deletion screens say the same.
- [ ] **Accepted risks:**
  - Recovery copies have no expiry, which is hard to defend.
  - Supabase's backup window is given only as "a limited period".
  - Whether Framer sets cookies is not confirmed, and the policy refers to Framer's own policy.
  - Agreement records don't survive account deletion, so there is no proof of agreement for a deleted account.

## 6. TestFlight feedback in Slack (Privacy §§1, 2, 4, 6)

- [ ] Feedback submitted through TestFlight, including feedback with a crash report, is forwarded to a **private Slack channel that only people we authorize can access**. I have checked that the channel is private and who can access it.
- [ ] The listed fields match the deployed `testflight-feedback-webhook`:
  - name, or email if no name is available;
  - submission time;
  - device model and iOS version;
  - app version and build number;
  - written feedback;
  - screenshot links;
  - Apple's reference number.
- [ ] Its use is to review beta feedback, troubleshoot problems, and improve CacheCase.
- [ ] No retention period is set, and how long Slack keeps the feedback depends on the workspace's settings. Deleting a CacheCase account doesn't delete it.
- [ ] **Accepted risks:**
  - Slack may keep its own copies of screenshot images.
  - The workspace's retention settings are not documented.
  - The webhook's source code isn't in the repository, only in the deployed function. Any change to what it forwards must update the policy first.

## 7. Effective dates and versions

- [ ] All three documents are published on the same day. That day is the Effective Date and the Last Updated date (`Effective Date: Month D, YYYY`), and each version is the same date as `YYYY-MM-DD`.
- [ ] Dates are set **only on the publication day**, with `node scripts/legal/prepare-publication.ts YYYY-MM-DD --apply`. It accepts only today's date.
- [ ] Changing a version later forces an app update, and existing accounts must accept again (`legal-policy-publication-runbook.md` §3).

## 8. Before publishing

- [ ] info@cachecase.com receives a test message sent from an outside account, and someone monitors it.
- [ ] The App Store Connect age rating is answered from what the app does (user content, messaging), not from the 18+ account rule.
- [ ] The rollout follows `legal-policy-publication-runbook.md` sections 2 and 4 in order. Production acknowledgment is activated only after older builds are expired.

**Approved by the owners:** __________________ (Emilio Gonzales) · __________________ (Thomas Viskovich) · Date: __________

# Legal policies: owner approval checklist

**For:** Emilio Gonzales and Thomas Viskovich · **Prepared:** December 3, 2026

The owners decided (December 2026) to publish the Privacy Policy, Terms of Service and Community Guidelines for the initial invite-only, 18+ TestFlight beta **without external attorney review**. This checklist is how the owners approve them. It is not legal advice. Approving it does not make the documents legally certified or confirm that they comply with any law.

## Owner decisions (recorded December 3, 2026)

The owners made these decisions after their review. Items below are ticked only where a decision settles them, marked **→ D*n***. Verifications and the "I have read" items are left for the owners, because a decision is not a check.

| # | Decision |
|---|---|
| D1 | Launch under the two named individual operators; form the LLC during invite-only testing. |
| D2 | Defer DMCA designated-agent registration, accepting the added copyright exposure. |
| D3 | Keep the current liability language, with no monetary cap. |
| D4 | Keep the existing Nevada governing-law and venue language. |
| D5 | Keep current backup retention practices, with the accurate disclosures. |
| D6 | Delete policy acceptance records when an account is permanently deleted. |
| D7 | Keep TestFlight feedback in the private Slack channel, restricted to the authorized operators. |
| D8 | Keep Framer's existing analytics; add no tracking. |
| D9 | Verify info@cachecase.com receives mail from an outside account before publication. |
| D10 | Publish all three documents on December 4, 2026 (version `2026-12-04`), provided Framer publication happens that day. |
| D11 | Keep the current Terms (no assignment clause in §18). When the LLC is formed, publish updated documents and collect fresh acceptance from every account. |

**Confirmations by Thomas Viskovich (in writing, deployment session, December 3, 2026, 23:33 PST)**, marked **→ TV 12/03**: he has read and approves all three documents; the collection, storage, deletion and retention disclosures are accurate to his knowledge; the TestFlight Slack channel is private and restricted to the two operators; info@cachecase.com received a test email from an outside account; the 18+ App Store Connect age rating is complete; decisions D1–D11 are settled; he authorizes publication coordinated with the Framer update.

**Approval by Emilio Gonzales (in writing, relayed by Thomas Viskovich in the deployment session, December 3, 2026, 23:37 PST):**
> I have reviewed and approve CacheCase's current Privacy Policy, Terms of Service, and Community Guidelines for the initial 18+ invite-only beta. I understand that we are operating as individuals until the LLC is formed and that the documented legal-risk decisions have been accepted. I authorize publication of the finalized policies.

Tick each item only after reading the text it refers to. The complete text is what the app bundles (`lib/legal-documents/*.ts`). The same text is in Appendices A–C of `legal-attorney-review-package.md`, and the app shows it under Dashboard → Legal & Policies.

## 1. Complete final text

- [x] I have read the complete Privacy Policy (13 sections), Terms of Service (19 sections) and Community Guidelines (17 sections). **→ TV 12/03**
- [x] Each statement of fact is true today. The facts were checked against the code and against the owners' confirmations in `legal-policy-review-items.md` §2. **→ TV 12/03** (to his knowledge)
- [x] Any change I want is made in `lib/legal-documents/*.ts` before publication, and the tests pass after it. The website copy is generated from that text, so the app and the website stay identical. **→ TV 12/03**: no text changes requested.

## 2. Operator identification

- [x] The documents say CacheCase is operated by Emilio Gonzales and Thomas Viskovich as individuals, and is not a separately incorporated company. **→ D1**
- [x] No LLC, company, postal address or registered agent is stated. The only contact is info@cachecase.com. **→ D1**
- [x] **Accepted risk:** without an entity, the two operators may be personally liable for claims relating to CacheCase. Naming them together may also make them jointly liable. **→ D1** (an LLC is to be formed during testing; see §4 for what that requires)

## 3. Copyright complaints (Terms §11)

- [x] Notice and counter-notice go by email to info@cachecase.com, with the elements of 17 U.S.C. §512(c)(3) and (g)(3), and a repeat-infringer policy. **→ D2** (Terms §11 kept as drafted)
- [x] The Terms do **not** claim a designated DMCA agent, and none is registered. **→ D2**
- [x] **Accepted risk:** the DMCA safe harbor depends on a designated agent registered with the US Copyright Office, and registering one needs an address. Until an agent is registered, CacheCase may not have safe-harbor protection for user uploads. **→ D2**

## 4. Liability and disputes (Terms §15, §17, §18)

- [x] §15 excludes indirect, incidental, special, consequential and punitive damages, and lost profits, data and goodwill. It keeps liability for fraud, gross negligence, willful misconduct, and death or personal injury caused by negligence. **There is no monetary cap.** **→ D3**
- [x] §17 applies Nevada law and keeps the user's non-waivable home-state protections. Informal resolution by email comes first. Disputes go to Nevada state or federal courts, unless home-state law lets the user sue locally. Small claims are allowed. There is no arbitration and no class-action waiver. **→ D4**
- [x] §18 covers the entire agreement, severability and no waiver, and bars the user from assigning the agreement. **→ D11**
- [x] **Accepted risks:** **→ D3, D4, D11**
  - An exclusion with no cap may give less protection than expected.
  - No county is named.
  - §18 doesn't let CacheCase assign the Terms to a future company, and has no survival or notices clause. Forming an LLC later would mean new documents and fresh acceptance.

  *Settled by D11: the Terms stay as drafted, and forming the LLC will mean updated documents and fresh acceptance from every account. (Previously open: Forming the LLC during testing means replacing all three documents (new operator, new versions), shipping an app update, and every tester accepting again, because §18 lets nothing carry over to the company. Either accept that, or decide now to add an assignment clause to §18 before publication (a text change, made before the publication-day script runs).)*

## 5. Data collection, retention and deletion (Privacy §§1, 4–6, 8–9, 11; Terms §10)

- [x] **Collection.** **→ TV 12/03** What is collected:
  - account and sign-in details, invitations and the waitlist;
  - policy agreements and the 18+ confirmation (no date of birth);
  - profile, collections, items and photos (which can keep location metadata);
  - posts and comments, direct messages, item views;
  - reports, blocks and moderation records;
  - technical information, TestFlight feedback, Framer website analytics, and support email.
- [x] **Storage.** **→ TV 12/03** App data is stored with Supabase in the United States. The other providers (Resend, Framer, Slack, and Apple separately) process information on their own systems, which may be elsewhere.
- [x] **Retention periods.** **→ TV 12/03** The fixed periods in Privacy §6 match the system:
  - Download My Data archives: 7 days.
  - Report evidence and restricted images: at least 90 days.
  - Deleted usernames: 90 days.
  - Deletion records: 30 days.
  - Legal holds: up to one year at a time.
- [x] **Where no period is set, the text says so:** **→ TV 12/03**
  - unredeemed waitlist signups;
  - moderation records;
  - TestFlight feedback in Slack;
  - recovery copies, which "do not currently expire or get deleted automatically … they are kept until we delete them".
- [x] **Deletion.** **→ TV 12/03** The 14-day scheduled deletion and immediate deletion (where offered) are described accurately, along with what remains afterwards. Policy agreements are deleted with the account, and deletion doesn't immediately remove information from backups and recovery copies. The in-app deletion screens say the same.
- [x] **Accepted risks:** **→ D5, D6, D8**
  - Recovery copies have no expiry, which is hard to defend.
  - Supabase's backup window is given only as "a limited period".
  - Whether Framer sets cookies is not confirmed, and the policy refers to Framer's own policy.
  - Agreement records don't survive account deletion, so there is no proof of agreement for a deleted account.

## 6. TestFlight feedback in Slack (Privacy §§1, 2, 4, 6)

- [x] Feedback submitted through TestFlight, including feedback with a crash report, is forwarded to a **private Slack channel that only people we authorize can access**. I have checked that the channel is private and who can access it. **→ TV 12/03**: private, restricted to the two operators.
- [x] The listed fields match the deployed `testflight-feedback-webhook`: **→ code review** (Claude, December 2026: the deployed function's source forwards exactly these fields; its bundle hash `f9262aee…` is unchanged since)
  - name, or email if no name is available;
  - submission time;
  - device model and iOS version;
  - app version and build number;
  - written feedback;
  - screenshot links;
  - Apple's reference number.
- [x] Its use is to review beta feedback, troubleshoot problems, and improve CacheCase. **→ D7**
- [x] No retention period is set, and how long Slack keeps the feedback depends on the workspace's settings. Deleting a CacheCase account doesn't delete it. **→ D7**
- [x] **Accepted risks:** **→ D7**
  - Slack may keep its own copies of screenshot images.
  - The workspace's retention settings are not documented.
  - The webhook's source code isn't in the repository, only in the deployed function. Any change to what it forwards must update the policy first.

## 7. Effective dates and versions

- [x] All three documents are published on the same day. That day is the Effective Date and the Last Updated date (`Effective Date: Month D, YYYY`), and each version is the same date as `YYYY-MM-DD`. **→ D10:** December 4, 2026, version `2026-12-04`.
- [x] Dates are set **only on the publication day**, with `node scripts/legal/prepare-publication.ts YYYY-MM-DD --apply`. It accepts only today's date. **→ D10** (sequence: `legal-policy-publication-runbook.md` §2a)
- [x] Changing a version later forces an app update, and existing accounts must accept again (`legal-policy-publication-runbook.md` §3). **→ D11**

## 8. Before publishing

- [x] info@cachecase.com receives a test message sent from an outside account, and someone monitors it. **→ D9**, **→ TV 12/03**
- [x] The App Store Connect age rating is answered from what the app does (user content, messaging), not from the 18+ account rule. **→ TV 12/03**: 18+ rating complete, and its questionnaire answers describe the app's functions (confirmed in writing, December 3, 2026).
- [x] The rollout follows `legal-policy-publication-runbook.md` sections 2 and 4 in order. Production acknowledgment is activated only after older builds are expired. **→ TV 12/03** (authorized; to be followed)

**Approved by the owners:** Emilio Gonzales, in writing (relayed December 3, 2026, 23:37 PST) · Thomas Viskovich, confirmed in writing in the deployment session (December 3, 2026, 23:33 PST) · Date: December 3, 2026

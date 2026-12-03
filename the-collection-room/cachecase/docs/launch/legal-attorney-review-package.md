# CacheCase: legal approval package for attorney review

**Prepared:** November 29, 2026 · **Updated:** December 3, 2026 · **Status:** all three documents are unapproved **drafts**

> **Owner decision (December 2026): no external attorney review for the initial beta.** The owners will approve and publish the documents themselves. This package is kept as the record of the legal questions that remain **unresolved**; they are risks the owners accept for the beta, not release gates. The documents are not legally certified, and nothing here says they comply with any law. The owners' approval checklist is `legal-owner-approval-checklist.md`.

**Text basis:** Terms of Service and Community Guidelines: Git commit `7e3d97d` ("docs(legal): align privacy and terms with verified operations"). Privacy Policy: the same text plus the TestFlight feedback disclosure in section 6.5 (commit `e22dddc`), and the December 3 clarifications: app data is stored with Supabase while other providers may process information elsewhere (§§5 and 11), and the Slack channel is private and access-restricted (§1). The full documents in Appendices A–C, and the Terms excerpts in section 3, were generated from the text bundled in the app (`lib/legal-documents/*.ts`). If counsel requests changes, the app text is edited and this package is regenerated, so the reviewed text and the shipped text stay the same.

Nothing in this package is legal advice. It sets out the drafts, the facts behind them, and the decisions we need from you.

## Contents
1. What we are asking for
2. The beta, and the operators
3. Terms of Service sections 10, 11, 15, 17 and 18 (exact text)
4. Decisions requested
5. Not proposed: arbitration and class-action waiver
6. Privacy Policy questions
7. Changes that follow from each decision
8. Other open items

Appendix A: Privacy Policy (complete) · Appendix B: Terms of Service (complete) · Appendix C: Community Guidelines (complete)

## 1. What we are asking for

Approval, or specific revisions, of the Privacy Policy, Terms of Service and Community Guidelines for the **initial beta: invite-only, 18 and older, distributed through Apple TestFlight, free of charge**. We are not asking for a general audit of the product.

Every decision we need is listed in sections 4 and 6. Each one names the clause it affects.

## 2. The beta, and the operators

**Proposed operator identity**, used consistently in all three documents:

> CacheCase is operated by Emilio Gonzales and Thomas Viskovich (collectively, "CacheCase," "we," "our," or "us"). CacheCase is not a separately incorporated company; it is operated by them as individuals.

- **No entity exists.** There is no LLC or corporation, and no business or postal address. The documents give no address. The only public contact is info@cachecase.com.
- **Who can use it.** Accounts require an invitation, which is single-use and tied to the email address it was sent to. Users must confirm they are at least 18; no date of birth is collected.
- **What it is.** A free beta. It has no payments, no marketplace, and no Registry or ownership transfers.
- **Consent.** At sign-up the app records which versions of the three documents the user agreed to or acknowledged, and their 18+ confirmation. When a material update takes effect, existing users must accept again in the app before they continue.
- **Where data is held.** Supabase, in the United States (us-east-1).

## 3. Terms of Service sections 10, 11, 15, 17 and 18 (exact text)

The complete Terms are in Appendix B.

### 10. Account Deletion and Data Export

You can download a copy of your data, and delete your account, in the app under Dashboard → Account & Security.

When you delete your account, you can choose to have it hidden immediately and deleted after 14 days, during which you can cancel the deletion, or, where offered in the app, to delete it permanently right away. Once permanent deletion begins, it cannot be cancelled or undone.

Deleting your account removes your account information and the User Content you created, as described in our Privacy Policy.

**Deletion does not necessarily mean that every associated record is immediately or permanently erased.**

Certain records may be kept after deletion when legally required or reasonably necessary, including:

- Reports and moderation records, with the link to your account removed.
- Records subject to legal holds.
- Information relevant to child-safety investigations.
- A record that your account deletion was carried out.
- Information in backups and recovery copies made before your account was deleted. Our recovery copies currently have no fixed or automatically enforced expiration period, and deleting your account does not immediately remove information from them.
- Messages that other collectors sent in conversations with you, which remain with them.

Our Privacy Policy describes these records and how long they are kept.

Account deletion does not automatically cancel legal obligations or authorize the destruction of evidence subject to lawful preservation requirements.

### 11. Intellectual-Property Complaints

CacheCase respects intellectual-property rights and expects users to do the same.

If you believe content on CacheCase infringes your copyright, send a written notice to info@cachecase.com with the subject line "Copyright Notice". Your notice should include:

- Your physical or electronic signature.
- Identification of the copyrighted work you believe has been infringed.
- Identification of the material you believe is infringing and where it appears on CacheCase, with enough detail for us to find it.
- Your name, mailing address, telephone number, and email address.
- A statement that you have a good-faith belief that the use of the material is not authorized by the copyright owner, its agent, or the law.
- A statement that the information in your notice is accurate and, under penalty of perjury, that you are the copyright owner or are authorized to act on the owner’s behalf.

We may remove or restrict access to the material while we review a notice, and we will make reasonable efforts to tell the user who posted it.

If your content was removed because of a copyright notice and you believe this was a mistake or misidentification, you may send a counter-notice to info@cachecase.com with the subject line "Copyright Counter-Notice". Your counter-notice should include:

- Your physical or electronic signature.
- Identification of the material that was removed and where it appeared before it was removed.
- A statement, under penalty of perjury, that you have a good-faith belief that the material was removed as a result of mistake or misidentification.
- Your name, address, and telephone number.
- A statement that you consent to the jurisdiction of the federal court for the judicial district in which your address is located (or, if your address is outside the United States, any judicial district in which CacheCase may be found), and that you will accept service of process from the person who submitted the original notice or that person’s agent.

After we receive a valid counter-notice, we may restore the material unless the person who submitted the original notice tells us that they have filed a court action to stop the alleged infringement.

Submitting a notice or counter-notice that you know is false may make you liable for damages.

We may restrict or terminate the accounts of users who repeatedly infringe intellectual-property rights.

For other intellectual-property concerns, such as trademark issues, contact info@cachecase.com with a description of the issue.

### 15. Limitation of Liability

CacheCase is provided free of charge during the beta.

To the fullest extent permitted by applicable law, we will not be liable for any indirect, incidental, special, consequential, or punitive damages, or for any loss of profits, data, or goodwill, arising out of or related to your use of, or inability to use, the Service.

Nothing in these Terms excludes or limits liability that cannot be excluded or limited under applicable law, including liability for fraud, gross negligence, willful misconduct, or death or personal injury caused by negligence.

### 17. Governing Law and Disputes

These Terms are governed by the laws of the State of Nevada, United States, without regard to its conflict-of-law rules. If you live outside Nevada, you keep any protections that the law of your place of residence gives you and that cannot be waived by agreement.

If you have a dispute with CacheCase, please contact us first at info@cachecase.com so that we can try to resolve it informally.

A dispute that cannot be resolved informally may be brought in the state or federal courts located in Nevada, unless the law of your place of residence gives you the right to bring it in the courts where you live. Either party may bring an individual claim in small-claims court if it qualifies.

These Terms do not require arbitration and do not include a class-action waiver.

### 18. General Terms

These Terms, including the Community Guidelines, are the entire agreement between you and CacheCase about the Service.

If any part of these Terms is found to be unenforceable, the rest remains in effect.

If we do not enforce a provision of these Terms, that is not a waiver of our right to enforce it later.

You may not transfer your account or your rights under these Terms to anyone else.

## 4. Decisions requested

### 4.1 DMCA designated agent (Terms §11)
**Current draft:** notice and counter-notice by email, with elements following 17 U.S.C. §512(c)(3) and (g)(3), and a repeat-infringer policy. **No designated agent is claimed**, and the tests check that the text never says one exists.
- Should we register a designated agent with the US Copyright Office before the beta, or only before a public launch?
- If we do not register, is §11 still appropriate, given that safe-harbor protection depends on registration? Should any wording change?

### 4.2 Physical address
Registering an agent requires an address, and none exists today.
- Does the DMCA, consumer-protection law, a privacy law, or Apple's requirements oblige us to publish a postal address?
- If so, is a commercial mail-receiving agency or a registered-agent address acceptable, rather than a home address?

### 4.3 Individual liability (operator identity, all three documents)
- Is the identity wording above accurate and appropriate?
- Without an entity, what personal exposure do the two operators carry? Does naming them both, with "collectively, 'CacheCase'", create joint liability that a different structure would avoid?

### 4.4 Limitation of liability (Terms §15)
**Current draft:** excludes indirect, incidental, special, consequential and punitive damages, and lost profits, data or goodwill. It carves out liability that cannot lawfully be excluded: fraud, gross negligence, willful misconduct, and death or personal injury caused by negligence. **There is no monetary cap.**
- Is an exclusion without a cap enforceable, and enough for a free beta?
- Should we add a cap? If a cap is wanted, the owners' suggested wording is: "To the fullest extent permitted by applicable law, our total liability for all claims relating to the Service will not exceed one hundred US dollars (US$100)."
- Do the carve-outs cover what Nevada, and the states where users live, require?

### 4.5 Governing law: Nevada (Terms §17)
- Is Nevada law appropriate for two individual operators?
- Is the carve-out that preserves home-state protections correctly worded?

### 4.6 Venue (Terms §17)
**Current draft:** state or federal courts in Nevada, unless the user's home-state law lets them sue locally; small claims allowed for either party.
- Should we name a county, for example Clark County?
- Should informal resolution be a required first step with a time limit, for example 30 days?

### 4.7 Future LLC formation (Terms §18; all documents)
- Should an LLC be formed before the beta, or before public launch?
- Should §18 allow CacheCase to assign the Terms to a successor entity? It currently restricts only the user's transfers.
- When an LLC is formed, must existing users accept new documents again, or is notice enough?
- Should §18 add a survival clause and a notices clause?

## 5. Not proposed: arbitration and class-action waiver

**Mandatory arbitration and class-action waivers are not proposed for this beta.** Terms §17 says so expressly: "These Terms do not require arbitration and do not include a class-action waiver." No arbitration or class-waiver language appears in the Privacy Policy or the Community Guidelines.

## 6. Privacy Policy questions

The facts below were verified by the owners on November 26–27, 2026. The relevant policy text is in Privacy §§1, 4, 6 and 9 (Appendix A) and Terms §10.

### 6.1 Operator-controlled recovery copies, which have no automatic expiration
**Facts:**
- Before significant updates, the operators make encrypted copies of the production database and stored files, so they can recover from errors. These are held on operator-controlled storage.
- The copies **do not currently expire or get deleted automatically**. A daily monitoring job checks their integrity and reports their age, but it deletes nothing; automatic deletion has not been activated.
- **Current text (Privacy §6):** "Our recovery copies do not currently expire or get deleted automatically, and we have not yet set a fixed retention period for them; they are kept until we delete them."

**Questions:**
- Is "kept until we delete them" acceptable for publication, or must a fixed period be set first?
- If a period is required, is a maximum of 30 days with manual deletion acceptable until automatic deletion is activated?
- If a copy is ever restored, should the policy commit to re-applying account deletions completed after that copy was made?

### 6.2 Supabase backups
**Facts:** Supabase's published documentation for the Pro plan provides access to seven days of daily database backups. That describes the backups we can restore from. It does **not** guarantee that every copy Supabase holds is deleted after seven days, and we have not confirmed Supabase's internal retention or deletion schedule. During the retention review, the project dashboard listed eight daily backups. Point-in-time recovery is not enabled.

**Current text (Privacy §6):** "our hosting provider keeps automated backups of our database for a limited period."

**Questions:**
- Is "for a limited period" sufficient?
- Should the policy state the seven-day access window? If it does, how should it avoid implying that every provider-held copy is deleted after seven days? One option: "We can restore from daily backups taken over the previous seven days; our hosting provider's own retention of backup copies is governed by its policies."

### 6.3 Framer website analytics
**Facts:**
- Framer hosts cachecase.com, including the waitlist form.
- Framer's built-in analytics are active. They report pageviews, visitor counts, referring websites, device categories and approximate geography.
- No custom tracking scripts are installed.
- We have **not** confirmed whether Framer sets cookies or how it stores IP addresses.

**Current text (Privacy §1, "Website Visits"; also §§2 and 4):** discloses the analytics and what they report, and says Framer processes IP addresses as needed to deliver and analyze the site. It refers to Framer's own privacy policy for cookies. It deliberately does **not** claim that no cookies are used or that IP addresses are not collected.

**Questions:**
- Is that disclosure enough?
- Is a cookie banner or notice needed for the US-only beta audience, or for any state law?
- Should Framer be described as a service provider (as now) or as a third party?

### 6.4 Account deletion
**Current text (Privacy §§6 and 9; Terms §10):**
- Deletion can be scheduled for 14 days later, with the option to cancel, or done immediately where the app offers it.
- Deletion removes the account and the user's content.
- Some records remain afterwards. These are moderation records, with the account link removed; legal holds; child-safety information; a username fingerprint, kept for 90 days; and a deletion record, kept for 30 days.
- Policy-agreement records are deleted with the account.
- Messages the user received from other collectors stay with those collectors.
- Information in existing backups and recovery copies is not removed immediately.

**Questions:**
- Is that description adequate, including the statement that deletion does not immediately remove information from backups?
- Must proof of agreement (consent records) survive account deletion? Today it is deleted. If it must survive, the code and Privacy §6 both change.
- Should the child-safety preservation language cite 18 U.S.C. §2258A, or stay general?

### 6.5 TestFlight feedback forwarded to Slack
**Facts** (from the deployed `testflight-feedback-webhook`, reviewed December 2026):
- When a tester submits feedback in TestFlight (a screenshot submission, or a crash report with a comment), Apple notifies a CacheCase server function. The function fetches the submission from App Store Connect and posts it to a channel in the CacheCase team's Slack workspace.
- The Slack message contains: the tester's name as shown in TestFlight, or their email address if no name is available; the submission time; device model and iOS version; app version and build number; the written comment; the attached screenshots, displayed in Slack from links Apple provides; and Apple's feedback ID. Crash logs themselves are not forwarded.
- Nothing is stored in CacheCase's database. The feedback is not linked to the tester's CacheCase account, so account deletion does not remove it from Slack.
- **Owner-confirmed (December 2026):** the feedback goes to a private channel that only people the owners authorize can access. Privacy §1 says so.
- **Not confirmed:** the Slack workspace's plan and message-retention settings, and whether Slack keeps its own copy of the screenshot images (Slack displays images from the links in the message).

**Current text:** Privacy §1 ("Technical and Security Information", final paragraph), §2 (a use: reviewing beta feedback), §4 (Slack listed as a service provider) and §6 ("TestFlight feedback": no fixed retention period; depends on the workspace's settings; not deleted with the account).

**Questions:**
- Is the disclosure sufficient, and is it right to describe Slack as a service provider in §4?
- Must a retention period be set for feedback in Slack before publication, or is "no fixed period" acceptable, as for the recovery copies (6.1)?
- Is the screenshot description ("shown in Slack through links provided by Apple") accurate enough, given that Slack may keep its own copies of images it displays?
- Should testers be told how to ask for their feedback to be removed from Slack, given that account deletion does not reach it?

## 7. Changes that follow from each decision

Every text change is made in `lib/legal-documents/*.ts`. The tests (`node --test lib/legal-documents/legal-documents.test.ts`) pin word counts and key wording, so they are updated in the same change. Regenerate this package afterwards.

| Decision | If approved as drafted | If revised |
|---|---|---|
| 4.1 DMCA agent | No text change. | Register the agent. Add the agent's name, address, phone and email to §11. Remove the "no designated agent" test assertion. Possibly add a contact line to Community Guidelines §3. |
| 4.2 Address | No change. | Add the approved address to the Terms intro and §19, the Privacy §13 contact block and the Guidelines contact line. Update the test that allows only info@cachecase.com, if a new address is added. |
| 4.3 Individual liability | No change. | Reword the operator sentence in all three documents (the tests check the operators' names everywhere). |
| 4.4 Limitation of liability | No change. | Add the cap sentence, or revise the carve-outs, in §15. |
| 4.5 / 4.6 Law and venue | No change. | Edit §17: state, county, informal-resolution period. The test on the Nevada governing-law sentence changes with it. |
| 4.7 LLC | No change. | Add successor-assignment, survival or notices sentences to §18. On formation, change the operator identity in all three documents (the tests reject "LLC" today), issue new versions, and require existing users to accept again. |
| 5 Arbitration | No change. | Not proposed. Adding it would mean a new §17 with opt-out terms and fresh consent from every user. |
| 6.1 Recovery copies | No change. | State the approved period in Privacy §6, §9 and Terms §10. Activate and document deletion that matches the stated period. |
| 6.2 Supabase | No change. | Edit the backup sentence in Privacy §6. |
| 6.3 Framer | No change. | Add cookie wording, or a site notice, in Privacy §1. Any banner is configured in Framer. |
| 6.4 Deletion and consent records | No change. | If consent records must survive, change the deletion code, then Privacy §§6 and 9 and Terms §10. |
| 6.5 TestFlight feedback in Slack | No change. | Edit Privacy §1, §4 or §6. A retention period or access restriction is set in Slack first, then stated; a change to what is forwarded is made in the webhook first. |

**For every outcome, publishing then follows the same steps:**
1. Set the publication date in each document's date lines, set its status to `published`, and set its version to the ISO date. Do the same in both consent-version files.
2. Run `node scripts/deploy/check-policy-release.ts`. It must print READY.
3. Export the documents, publish them on cachecase.com, and verify the published pages.
4. Follow the rollout order in `legal-policy-publication-runbook.md`.

## 8. Other open items

These are tracked in `docs/launch/legal-policy-review-items.md`. Your view is welcome on any of them, but none of them blocks the decisions above.

- **Moderation notes and child-safety evidence:** no approved retention period. The drafts say "no fixed period" and "as long as legally needed".
- **Unredeemed waitlist signups:** kept until deleted on request; no fixed period.
- **Photo metadata:** uploaded images may keep EXIF data, including GPS. Privacy §1 warns users about this.
- **Business-transfer clause (Privacy §4):** "In connection with a merger, acquisition, business restructuring, or transfer of assets". Is this appropriate with no entity?
- **Legal holds:** is "up to one year at a time" (Privacy §6) acceptable wording?

---


## Appendix A: CacheCase Privacy Policy (complete draft)

### CacheCase Privacy Policy

Effective Date: To be assigned upon publication

Last Updated: To be assigned upon publication

CacheCase ("CacheCase," "we," "us," or "our") is a digital platform that allows collectors to organize, showcase, and share their collections and connect with other collectors.

CacheCase is operated by Emilio Gonzales and Thomas Viskovich, as individuals. CacheCase is not a separately incorporated company.

This Privacy Policy describes how we collect, use, store, share, and protect information when you use the CacheCase mobile application, website, and related services (collectively, the "Services"). CacheCase is currently available as an invite-only beta.

#### 1. Information We Collect

##### Account and Sign-In Information

When you create an account, we collect your email address, the username and display name you choose, and your password. Your password is handled by our authentication provider, Supabase, and is stored only in a protected (hashed) form. We also keep account identifiers and sign-in information, such as when your account was created and when you last signed in.

##### Invitations and the Waitlist

CacheCase accounts can be created only with an invitation. If you join the waitlist through our website, we collect the name and email address you provide and any username reserved for you. We use this information to manage the waitlist, to confirm that you joined it, and to send your invitation. Invitation codes are stored only in a protected form that cannot be read back.

When you create an account with an invitation, your waitlist record is linked to your account.

##### Policy Agreements and Age Confirmation

When you create an account, and when you accept updated policies, we record which versions of our Terms of Service, Privacy Policy, and Community Guidelines you agreed to or acknowledged, when you did so, and that you confirmed you are at least 18 years old. We do not ask for or store your date of birth.

##### Profile Information

Your profile can include a profile photo, banner and showcase images, a biography, a website, your collecting interests, and other details you choose to add.

##### Optional Profile Location

You may choose to enter a general location, such as a city or region, in your profile. Providing a location is entirely optional. CacheCase does not request access to your device’s location and does not determine your precise location.

If you add a location to your profile, it is visible to anyone who can see your profile.

Photos can contain information added by your device or camera, such as when or where a photo was taken. CacheCase does not read or use this information, but depending on how a photo was taken and processed, it may remain in the file you upload. If you do not want to share it, remove it before uploading.

##### Collections, Items, and Photographs

We store the collections, folders, and items you add, the details you enter about them (such as grading, condition, and descriptions), the photographs you upload, and the privacy settings you choose for them.

Registry and ownership-transfer features are not available during the beta. If and when registry functionality is made available, we will update this Privacy Policy before collecting information for it.

##### Posts, Comments, and Other Activity

We store the activity you create on CacheCase, including:

- Posts, comments, replies, quotes, and reposts
- Likes, saved content, follows, and ratings of other collectors’ Grails
- Tags you add to, or receive on, items and collections
- Your Grails showcase
- Notifications about activity involving you

##### Direct Messages

We store the messages you send and receive, photos attached to them, the participants in each conversation, when messages were sent and read, and conversations you hide. Direct messages are not displayed publicly, and they are not end-to-end encrypted.

##### Item Views

When a signed-in collector views another collector’s item, we count the view so that the item’s owner can see how many views their items have received. To avoid counting repeat views, we briefly keep a record of which signed-in collector viewed which item. Owners see view totals only, not who viewed their items.

##### Reports, Blocks, and Moderation

If you report content or an account, we record the report, the reason and any details you provide, and a copy of the reported content as it appeared when you reported it ("report evidence"). If you block another collector, we record the block.

When we take moderation action, we record what was done and why, including any content restriction, account restriction, or suspension. We may keep a copy of images that we restrict while we review them.

##### Technical and Security Information

To operate and protect CacheCase, we and our service providers may process technical information, including:

- IP addresses
- Device and operating system information
- App version
- Authentication and security events
- Error logs and diagnostic information

The CacheCase app does not currently use third-party analytics or crash-reporting platforms such as Firebase Analytics, Sentry, or PostHog.

If you test CacheCase through Apple’s TestFlight, Apple may provide us with crash reports and any feedback, including screenshots, that you choose to submit.

When you submit feedback through TestFlight, including feedback sent with a crash report, it is automatically forwarded to a private channel in the CacheCase team’s workspace in Slack, a team messaging service. Only people we authorize can access that channel. The forwarded message includes your name as shown in TestFlight (or, if no name is available, your email address), when you submitted the feedback, your device model and iOS version, the CacheCase app version and build number, your written feedback, any screenshots you attached, shown in Slack through links provided by Apple, and Apple’s reference number for the feedback. We use this information to review beta feedback, troubleshoot problems, and improve CacheCase.

##### Website Visits

Our website, cachecase.com, is hosted by Framer. When you visit it, Framer’s built-in website analytics provide us with information about how the website is used, including pages viewed, visitor counts, the websites that referred visitors, device categories (such as mobile or desktop), and approximate geographic location. Framer also processes technical information, such as IP addresses, as needed to deliver and analyze the website. We have not added any other tracking scripts to the website. Framer’s handling of this information, including any use of cookies or similar technologies, is also described in Framer’s own privacy policy.

##### Support Communications

When you contact CacheCase, we collect the information you provide, including your contact information, message contents, and any attachments submitted.

#### 2. How We Use Information

We use collected information to:

- Create, authenticate, and manage accounts, and run the invite-only waitlist
- Confirm eligibility and record your agreement to our policies
- Store and display your collections, items, profile, posts, and other content
- Enable social interactions and direct messaging
- Show item owners how many views their items have received
- Understand how our website is used
- Send account and service emails, such as waitlist confirmations, invitations, and password-reset codes
- Provide customer support
- Review TestFlight beta feedback, troubleshoot problems, and improve CacheCase
- Investigate reports and enforce our Terms of Service and Community Guidelines
- Detect fraud, abuse, and unauthorized access
- Provide Download My Data and process account deletion
- Maintain and improve the security and reliability of CacheCase
- Comply with applicable legal requirements

We do not use personal information for third-party advertising or cross-app advertising tracking, and we do not sell personal information.

#### 3. What Others Can See

Your username, display name, profile photo, banner, biography, and other profile details, and your posts and comments, are public: other collectors, and people who are not signed in, can see them.

Collections and items you mark as private are visible only to you, with one exception: an item you place in your Grails showcase is shown on your profile even if it, or its collection, is private.

Profile images and images included in posts you share are stored as publicly accessible files, so anyone with a link to one of those images can view it.

Direct messages are visible only to the participants in the conversation, and to us as described in this Privacy Policy, for example when a message is reported.

Avoid publishing sensitive personal information through public parts of CacheCase.

#### 4. Service Providers and Sharing

We use the following service providers to operate CacheCase:

- Supabase, which provides account authentication, our database, file storage, and server functions
- Resend, which delivers our emails: account emails from our authentication system, such as password-reset codes, and emails such as waitlist confirmations and invitations
- Framer, which hosts the CacheCase website, including the waitlist form, and provides its built-in website analytics
- Slack, a team messaging service, where our team receives and reviews feedback submitted through TestFlight

Account emails, such as password-reset codes, are sent from no-reply@cachecase.com. That address does not receive replies; please contact info@cachecase.com instead.

These providers process information on our behalf, as needed to provide their services to us.

Apple distributes the CacheCase app through the App Store and TestFlight. Apple’s handling of your information is governed by Apple’s own privacy policy.

We may also share or disclose information:

- With other users, when you choose to share content or communicate with them
- When required by applicable law or valid legal process
- To investigate fraud, abuse, security incidents, or violations of our policies
- In connection with a merger, acquisition, business restructuring, or transfer of assets, subject to applicable law

We do not sell personal information to data brokers or advertisers.

#### 5. Data Storage and Security

CacheCase stores its app data, including accounts, content, messages, and files, with Supabase in the United States. The other service providers described in section 4 process the information they handle on their own systems, which may be located elsewhere. We use technical and organizational safeguards designed to protect personal information, including:

- Authentication and authorization controls
- Database access rules that limit each account to the information it is allowed to see
- Private storage for collection photos, message attachments, and data exports, opened through short-lived links
- Encrypted network connections
- Restricted administrative access
- Security monitoring and operational safeguards

No electronic storage or transmission method is completely secure, and we cannot guarantee absolute security.

#### 6. Data Retention

We keep personal information while your account is active and as needed to provide the Services, and as described below. Some periods are fixed by our systems. Where no fixed period has been set yet, we say so.

**Your account and content:** kept until you delete them or delete your account (see section 9).

**Policy agreements and age confirmations:** kept while your account exists, and deleted with your account.

**Waitlist information:** a waitlist record linked to your account is deleted when you delete your account. Waitlist signups that are never used to create an account are currently kept until they are deleted on request; we have not yet set a fixed retention period for them.

**Item views:** a record of which collector viewed which item is needed for only 30 minutes and is removed after that, usually the next time views are recorded. View totals contain no information about who viewed an item and are deleted with the item.

**Download My Data archives:** deleted 7 days after they are created, or earlier if you request a new archive or delete your account.

**TestFlight feedback:** feedback forwarded to our Slack workspace is kept there; we have not yet set a fixed retention period for it, and how long Slack keeps it also depends on our Slack workspace’s settings. This feedback is not linked to your CacheCase account, so deleting your account does not delete it.

**Report evidence:** kept while a report is open and for at least 90 days after it is resolved. After that it becomes eligible for deletion, which our administrators carry out through a manual review process, so it may be kept longer.

**Restricted images:** copies of images we restrict are kept for at least 90 days after they are no longer needed for review, and then become eligible for deletion in the same way.

**Moderation records:** records of reports, moderation actions, and account restrictions are kept to enforce our policies and prevent repeated abuse. We have not yet set a fixed deletion period for them. If an account is deleted, these records are kept with the link to that account removed, although report evidence may still contain the content that was reported.

**Legal holds and child safety:** when we must preserve information for a legal reason, we keep it for the duration of the hold, which is set for up to one year at a time. Information relating to suspected child sexual exploitation may be kept for as long as needed to meet our legal obligations.

**Deleted usernames:** after an account is deleted, its username cannot be registered by anyone for 90 days. To enforce this we keep a protected fingerprint of the username, not the username itself, and delete it after 90 days.

**Deletion records:** a technical record that an account deletion was carried out is kept for 30 days after it completes. It does not include your email address or username.

**Backups:** our hosting provider keeps automated backups of our database for a limited period. We also keep encrypted recovery copies of our database and stored files, made before significant updates so that we can recover from errors. Our recovery copies do not currently expire or get deleted automatically, and we have not yet set a fixed retention period for them; they are kept until we delete them. Backups and recovery copies can contain information that was changed or deleted after they were made, including information from accounts that have since been deleted.

#### 7. Your Privacy Rights and Choices

Depending on your location and applicable law, you may have rights to access, correct, or delete personal information. In CacheCase you can:

- Download a copy of your data (see section 8)
- Correct or update your profile, collections, and items
- Delete content you have posted
- Make collections and items private
- Block other collectors
- Choose whether to provide an optional profile location
- Delete your account (see section 9)

You can contact info@cachecase.com with questions or requests concerning your personal information, including requests to exercise rights available to you under applicable law.

We may verify your identity before completing certain requests to protect your account and information.

#### 8. Downloading Your Data

You can download a copy of your data in the app under Dashboard → Account & Security → Download My Data.

The download includes your account and profile details, your collections, items, and their photos, your Grails, posts, and comments, the messages you sent and photos you attached to them, a list of your conversations, your notifications, your followers and the collectors you follow, your likes, saved content, ratings, and tags, any waitlist record linked to your account, and your policy agreements.

Messages that other collectors sent you, and other collectors’ content, are not included. A download is available for 7 days.

#### 9. Deleting Your Account

You can delete your account in the app under Dashboard → Account & Security → Delete Account. You can choose to have your account hidden immediately and deleted after 14 days, during which you can cancel by signing in, or, where offered in the app, to delete it permanently right away. Once permanent deletion begins, it cannot be cancelled or undone.

Permanent deletion removes your account and sign-in details; your profile; your collections, items, and the photos you uploaded; your Grails, posts, comments, likes, saved content, follows, tags, and notifications; the messages you sent and their attachments; your policy agreement records; any waitlist record linked to your account; and any Download My Data archives. Copies of your items’ photos and details included in other collectors’ posts are also removed.

Some information remains after deletion, as described in section 6:

- Messages other collectors sent in conversations with you remain with them
- Reports and moderation records, with the link to your account removed (report evidence may still contain reported content)
- Information under a legal hold, or relating to child-safety matters
- A protected fingerprint of your username, for 90 days
- A technical record of the deletion, for 30 days
- Information in backups and recovery copies made before your account was deleted, until those copies are deleted

Deleting your account does not immediately remove your information from existing backups and recovery copies.

Permanent deletion usually finishes within minutes but can take longer. Your account stays hidden until it is finished.

Users may also contact info@cachecase.com with questions or concerns regarding account or data deletion.

#### 10. Children's Privacy

CacheCase is intended for users age 18 and older and is not directed toward minors.

We do not knowingly permit users under 18 to register for CacheCase or knowingly collect their personal information through an account.

If we learn that an account belongs to someone under 18, we will take steps to restrict or remove the account and handle the associated information in accordance with applicable law.

Parents or guardians may contact info@cachecase.com regarding concerns about a minor's information.

#### 11. International Data Processing

CacheCase is operated from the United States.

CacheCase app data is stored in the United States. Information may also be processed in other locations where our service providers maintain infrastructure.

Where required by applicable law, we will use appropriate safeguards for international transfers of personal information.

#### 12. Changes to This Privacy Policy

We may update this Privacy Policy as our Services, technology, or legal obligations change.

When changes occur, we will update the dates at the beginning of this policy and provide additional notice when required by applicable law. When the changes are significant, we may ask you to review and acknowledge the updated policy in the app before you continue using CacheCase.

Continued use of the Services following an update does not eliminate any rights or consent requirements provided by applicable law.

#### 13. Contact Information

For questions about this Privacy Policy, personal information, or privacy-related requests, please contact:

**CacheCase**

Operated by Emilio Gonzales and Thomas Viskovich

Email: info@cachecase.com

Website: https://cachecase.com

Support: https://cachecase.com/contact

---

## Appendix B: CacheCase Terms of Service (complete draft)

### CacheCase Terms of Service

Effective Date: To be assigned upon publication

Last Updated: To be assigned upon publication

Welcome to CacheCase.

These Terms of Service ("Terms") govern your access to and use of CacheCase, including the CacheCase mobile application, related websites, and associated services (collectively, the "Service"). In these Terms, "you" means the person using the Service.

CacheCase is operated by Emilio Gonzales and Thomas Viskovich (collectively, "CacheCase," "we," "our," or "us"). CacheCase is not a separately incorporated company; it is operated by them as individuals.

By creating an account or using CacheCase, you agree to these Terms and to our Community Guidelines, which are part of these Terms, and you acknowledge our Privacy Policy, which explains how we handle your information.

If you do not agree, you may not use the Service.

#### 1. About CacheCase

CacheCase is a social platform and digital collection-management service designed for collectors.

The Service allows users to:

- Organize collectibles into personal collections and folders.
- Upload photographs and descriptions of collectibles.
- Share collections, posts, comments, and other content.
- Follow and interact with other collectors.
- Send direct messages to other users.
- Save content and identify favorite collectibles.
- Report inappropriate content and block other users.
- Manage account information, request data exports, and delete accounts.

CacheCase is currently an invite-only beta. Features may be incomplete, may change, and may not always work as expected. Registry and ownership-transfer features are not available during the beta.

CacheCase may add, change, restrict, or discontinue functionality as the Service develops.

Features not currently made available in the application are not guaranteed to become available.

#### 2. Eligibility and Account Registration

You must be at least 18 years old to create an account or use CacheCase. This eligibility requirement applies even if you receive an invitation.

You must also be able to form a binding agreement with us and must not be prohibited from using the Service under applicable law.

Accounts can be created only with a valid invitation. Each invitation is tied to the email address it was sent to and can be used only once.

When you create an account, and when we ask you to accept updated policies, you must confirm that you are at least 18 years old.

You agree to:

- Provide accurate account information.
- Maintain the confidentiality of your login credentials.
- Use only accounts you are authorized to access.
- Notify CacheCase of suspected unauthorized account access.
- Avoid impersonating another person, business, or organization.
- Comply with all applicable laws.

You are responsible for activity occurring through your account, except where responsibility rests with CacheCase or another party under applicable law.

We may restrict or terminate accounts that violate these Terms or the Community Guidelines, including accounts that belong to someone under 18.

#### 3. Acceptable Use

CacheCase is intended to be a respectful community for collectors.

You may not use the Service to:

- Harass, threaten, intimidate, stalk, or bully others.
- Promote hatred, discrimination, or violence against individuals or protected groups.
- Upload sexually explicit, exploitative, or otherwise prohibited material.
- Exploit, endanger, groom, or sexually abuse minors.
- Share another person's private information without authorization.
- Commit fraud, impersonation, deception, or scams.
- Misrepresent the authenticity, ownership, grading, provenance, or condition of collectibles.
- Infringe copyrights, trademarks, privacy rights, or other intellectual-property rights.
- Distribute malware, spam, phishing messages, or malicious links.
- Circumvent account blocks, suspensions, moderation decisions, or security protections.
- Access another user's private information without authorization.
- Abuse, scrape, interfere with, or attempt to compromise CacheCase systems.
- Engage in illegal activity or facilitate prohibited transactions.

Our Community Guidelines provide further details about prohibited behavior.

**CacheCase maintains a zero-tolerance policy toward child sexual exploitation, credible threats of violence, and other serious unlawful or abusive conduct.**

Violations may result in content restrictions, account suspension, termination, or referral to appropriate authorities where required or appropriate under applicable law.

#### 4. Your Content and Ownership

You retain ownership of the photographs, descriptions, posts, comments, messages, and other content you lawfully create and upload to CacheCase ("User Content").

Uploading User Content does not transfer its ownership to CacheCase.

However, you grant CacheCase a non-exclusive, worldwide, royalty-free license, for the duration necessary to provide the Service and subject to applicable law, to host, store, reproduce, display, format, transmit, and technically process your User Content for the following purposes:

- Operating CacheCase.
- Displaying content to the audiences you select through available features.
- Providing social and collection-management functionality.
- Delivering messages and content to intended recipients.
- Maintaining security, preventing abuse, and enforcing these Terms.
- Performing backups, technical maintenance, and lawful recordkeeping.

This license permits CacheCase to use service providers when necessary to perform these functions.

The license is not an unrestricted right to sell your content or use private content in unrelated advertising.

When you delete content or your account, we will stop using that content as described in our Privacy Policy, subject to the exceptions described there and in section 10.

You represent that you own or have the necessary rights and permissions to upload and share your User Content and to grant the license described above.

You may not upload copyrighted images, photographs, artwork, or materials in ways that violate the rights of their owners.

#### 5. Collectible Images, Trademarks, and Authenticity

CacheCase supports collectors of sports cards, trading cards, Pokémon cards, comics, sneakers, memorabilia, and other collectibles.

Images or descriptions of collectibles may contain third-party artwork, logos, trademarks, characters, and product designs.

The presence of a collectible on CacheCase does not imply that CacheCase owns, licenses, endorses, authenticates, or is affiliated with that collectible's manufacturer, publisher, intellectual-property owner, or grading company.

Unless CacheCase expressly states otherwise:

- Collection listings are user-submitted information.
- CacheCase does not independently verify authenticity, condition, grading, market value, or ownership.
- Displaying an item in a collection is not proof that the user owns that item.
- Users are responsible for the accuracy of their collectible descriptions.
- CacheCase is not responsible for representations made by other users.

Users must not falsely advertise an item as authentic, graded, rare, certified, or officially endorsed.

#### 6. Social Features and Direct Messages

CacheCase includes social functionality, including public posts, comments, profiles, following, and private direct messages.

You understand that information you publish publicly may be viewed, copied, or shared by other users, and by people who are not signed in, even after you remove it.

Direct messages are intended for their participants, but they remain subject to applicable Service security measures, reporting mechanisms, moderation investigations, lawful requests, and our Privacy Policy. If a message is reported, a copy of it is kept with the report and may be reviewed by CacheCase.

**Do not assume CacheCase direct messages are end-to-end encrypted.**

You must not use direct messages to harass users, send unwanted sexual content, solicit prohibited transactions, or evade moderation.

CacheCase may limit messaging functionality when necessary to protect users or maintain Service integrity.

#### 7. Reporting, Blocking, and Moderation

Users may report content, accounts, or conduct that violates these Terms or our Community Guidelines.

Users may also block other collectors through available Service controls.

CacheCase may investigate reports and take action including:

- Restricting or hiding content.
- Removing content from public access.
- Limiting account functionality.
- Temporarily or indefinitely suspending accounts.
- Restricting abusive profile information.
- Preserving evidence where necessary and legally permitted.
- Terminating access for serious or repeated violations.

Moderation decisions may consider the reported material, its context, prior violations, severity, and potential risks to other users.

Moderation decisions are made by CacheCase administrators. Some actions, such as restoring certain restricted content or permanently deleting retained evidence, require approval by more than one administrator.

We may act without advance notice when necessary to address significant safety, security, legal, or operational risks.

We do not guarantee that every violation will be detected or reviewed within a particular time, or that all objectionable content will be prevented from appearing.

#### 8. Child Safety and Serious Violations

CacheCase prohibits all sexual exploitation or abuse involving minors, including child sexual abuse material, grooming, trafficking, sexual solicitation of minors, and attempts to facilitate such behavior.

CacheCase may immediately restrict access to suspected prohibited material, preserve relevant information where lawful, and take appropriate additional protective measures.

Where legally required, CacheCase will make reports to appropriate authorities or designated reporting organizations.

Sensitive evidence may be subject to special preservation requirements and restrictions.

Preservation periods, reporting obligations, and evidence-handling procedures are governed by applicable law and are described in our Privacy Policy.

#### 9. Content Removal and Appeals

If you believe CacheCase incorrectly restricted your content or account, you may request a review by contacting:

**info@cachecase.com**

Include sufficient information to identify the affected account or decision, but do not send unlawful or exploitative material as part of your request.

CacheCase may reconsider decisions based on additional information, applicable rules, and legal obligations.

An appeal does not guarantee restoration.

Some decisions, particularly those involving child safety, legal holds, or serious unlawful conduct, may require additional review before they can be reversed.

#### 10. Account Deletion and Data Export

You can download a copy of your data, and delete your account, in the app under Dashboard → Account & Security.

When you delete your account, you can choose to have it hidden immediately and deleted after 14 days, during which you can cancel the deletion, or, where offered in the app, to delete it permanently right away. Once permanent deletion begins, it cannot be cancelled or undone.

Deleting your account removes your account information and the User Content you created, as described in our Privacy Policy.

**Deletion does not necessarily mean that every associated record is immediately or permanently erased.**

Certain records may be kept after deletion when legally required or reasonably necessary, including:

- Reports and moderation records, with the link to your account removed.
- Records subject to legal holds.
- Information relevant to child-safety investigations.
- A record that your account deletion was carried out.
- Information in backups and recovery copies made before your account was deleted. Our recovery copies currently have no fixed or automatically enforced expiration period, and deleting your account does not immediately remove information from them.
- Messages that other collectors sent in conversations with you, which remain with them.

Our Privacy Policy describes these records and how long they are kept.

Account deletion does not automatically cancel legal obligations or authorize the destruction of evidence subject to lawful preservation requirements.

#### 11. Intellectual-Property Complaints

CacheCase respects intellectual-property rights and expects users to do the same.

If you believe content on CacheCase infringes your copyright, send a written notice to info@cachecase.com with the subject line "Copyright Notice". Your notice should include:

- Your physical or electronic signature.
- Identification of the copyrighted work you believe has been infringed.
- Identification of the material you believe is infringing and where it appears on CacheCase, with enough detail for us to find it.
- Your name, mailing address, telephone number, and email address.
- A statement that you have a good-faith belief that the use of the material is not authorized by the copyright owner, its agent, or the law.
- A statement that the information in your notice is accurate and, under penalty of perjury, that you are the copyright owner or are authorized to act on the owner’s behalf.

We may remove or restrict access to the material while we review a notice, and we will make reasonable efforts to tell the user who posted it.

If your content was removed because of a copyright notice and you believe this was a mistake or misidentification, you may send a counter-notice to info@cachecase.com with the subject line "Copyright Counter-Notice". Your counter-notice should include:

- Your physical or electronic signature.
- Identification of the material that was removed and where it appeared before it was removed.
- A statement, under penalty of perjury, that you have a good-faith belief that the material was removed as a result of mistake or misidentification.
- Your name, address, and telephone number.
- A statement that you consent to the jurisdiction of the federal court for the judicial district in which your address is located (or, if your address is outside the United States, any judicial district in which CacheCase may be found), and that you will accept service of process from the person who submitted the original notice or that person’s agent.

After we receive a valid counter-notice, we may restore the material unless the person who submitted the original notice tells us that they have filed a court action to stop the alleged infringement.

Submitting a notice or counter-notice that you know is false may make you liable for damages.

We may restrict or terminate the accounts of users who repeatedly infringe intellectual-property rights.

For other intellectual-property concerns, such as trademark issues, contact info@cachecase.com with a description of the issue.

#### 12. Service Availability and Changes

CacheCase is provided as a developing digital platform.

We may modify, suspend, or discontinue features for maintenance, technical reasons, security, legal compliance, or product development.

We will provide notice where required by law.

We do not guarantee uninterrupted availability, permanent availability of individual features, or that User Content will always remain accessible.

You are encouraged to retain your own copies of important collectible photographs and records.

#### 13. No Marketplace or Authentication Guarantee

Unless separately and expressly introduced under additional applicable terms, CacheCase is not acting as a marketplace, payment processor, escrow provider, collectible insurer, grading company, or independent authentication service.

CacheCase does not guarantee transactions, trades, sales, purchases, or arrangements between users.

Users should exercise caution when communicating about collectibles or engaging in transactions outside the Service.

#### 14. Disclaimers

To the extent permitted by applicable law, the Service is provided on an "as is" and "as available" basis.

CacheCase does not warrant that the Service will be uninterrupted, error-free, or free from all security risks.

CacheCase does not guarantee the accuracy, authenticity, ownership, valuation, or legality of User Content submitted by collectors.

Nothing in these Terms excludes warranties, protections, or other rights that cannot lawfully be excluded.

#### 15. Limitation of Liability

CacheCase is provided free of charge during the beta.

To the fullest extent permitted by applicable law, we will not be liable for any indirect, incidental, special, consequential, or punitive damages, or for any loss of profits, data, or goodwill, arising out of or related to your use of, or inability to use, the Service.

Nothing in these Terms excludes or limits liability that cannot be excluded or limited under applicable law, including liability for fraud, gross negligence, willful misconduct, or death or personal injury caused by negligence.

#### 16. Changes to These Terms

CacheCase may update these Terms to reflect changes in the Service, legal requirements, or operating practices.

We will update the dates at the beginning of these Terms and provide additional notice or seek renewed agreement when required by law or when changes are sufficiently material.

When we ask for renewed agreement, you will need to review and accept the updated Terms and Community Guidelines, acknowledge the updated Privacy Policy, and confirm that you are at least 18 years old in the app before you can continue using CacheCase. Until you do, you can still download your data or delete your account.

Continued use after legally effective changes may constitute acceptance where permitted.

#### 17. Governing Law and Disputes

These Terms are governed by the laws of the State of Nevada, United States, without regard to its conflict-of-law rules. If you live outside Nevada, you keep any protections that the law of your place of residence gives you and that cannot be waived by agreement.

If you have a dispute with CacheCase, please contact us first at info@cachecase.com so that we can try to resolve it informally.

A dispute that cannot be resolved informally may be brought in the state or federal courts located in Nevada, unless the law of your place of residence gives you the right to bring it in the courts where you live. Either party may bring an individual claim in small-claims court if it qualifies.

These Terms do not require arbitration and do not include a class-action waiver.

#### 18. General Terms

These Terms, including the Community Guidelines, are the entire agreement between you and CacheCase about the Service.

If any part of these Terms is found to be unenforceable, the rest remains in effect.

If we do not enforce a provision of these Terms, that is not a waiver of our right to enforce it later.

You may not transfer your account or your rights under these Terms to anyone else.

#### 19. Contact

For questions about these Terms, moderation decisions, or the Service:

**CacheCase**

Operated by: Emilio Gonzales and Thomas Viskovich

Email: info@cachecase.com

Website: https://cachecase.com

By creating a CacheCase account and accepting these Terms, you acknowledge that you have read and agree to these Terms and the incorporated Community Guidelines, subject to applicable law.

---

## Appendix C: CacheCase Community Guidelines (complete draft)

### CacheCase Community Guidelines

Effective Date: To be assigned upon publication

Last Updated: To be assigned upon publication

#### Welcome to CacheCase

CacheCase was created to give collectors a place to organize, showcase, and share the items they're passionate about.

Whether you collect sports cards, Pokémon cards, trading cards, comics, sneakers, memorabilia, or other collectibles, CacheCase is a place to enjoy collecting and connect with people who share your interests.

We want CacheCase to be a community built around three principles:

**Respect the collector. Respect the collection. Respect the community.**

These Community Guidelines apply to all CacheCase users and all content and activity on the platform, including profiles, collections, photographs, posts, comments, and direct messages.

CacheCase is operated by Emilio Gonzales and Thomas Viskovich and is currently an invite-only beta. These Guidelines are part of our Terms of Service. By using CacheCase, you agree to follow these Guidelines and our Terms of Service.

**You must be at least 18 years old to use CacheCase, even if you receive an invitation.**

#### 1. Treat Other Collectors With Respect

Collecting is personal. Different collectors have different interests, budgets, preferences, and opinions.

Healthy debates about card values, grading companies, collectible rarity, and collecting strategies are welcome.

Personal attacks are not.

The following behavior is prohibited:

- Harassment, bullying, or intimidation.
- Threats of physical harm.
- Hate speech or attacks targeting protected characteristics.
- Repeated unwanted contact.
- Stalking or targeted harassment.
- Encouraging others to harass a collector.
- Mocking, humiliating, or deliberately targeting another user.
- Evading blocks or suspensions to continue contacting someone.

Disagree about the collectible, not the person collecting it.

#### 2. Be Honest About Your Collectibles

CacheCase is built around the excitement of collecting and sharing.

Collectors must represent their items truthfully.

You may not:

- Deliberately present counterfeit items as authentic.
- Misrepresent a card's grade, condition, certification, or provenance.
- Falsely claim ownership of collectibles.
- Use stolen photographs to falsely represent items as your own.
- Fabricate transactions or collector endorsements.
- Impersonate grading companies, manufacturers, or established collectors.
- Falsely suggest that CacheCase has authenticated or certified an item.

You may share photographs of items you admire or discuss items you do not own, provided you have appropriate rights to the content and do not misrepresent ownership.

**A collectible appearing on CacheCase is not proof of authenticity or ownership.**

#### 3. Respect Intellectual-Property Rights

Collectors often share products that feature artwork, trademarks, photographs, and licensed characters.

Please respect the rights of creators, manufacturers, artists, photographers, and other rights holders.

Do not upload content you do not have the right or permission to use.

Prohibited behavior includes:

- Uploading another collector's photographs without authorization.
- Claiming another person's work as your own.
- Selling or distributing unauthorized reproductions through the platform.
- Using another organization's identity or branding to impersonate it.
- Repeatedly uploading material after receiving an infringement notice.

When discussing or displaying collectibles containing third-party intellectual property, do not falsely imply endorsement or affiliation.

Rights holders can report infringement by emailing info@cachecase.com. Section 11 of our Terms of Service explains what a copyright notice should include and how a counter-notice works.

#### 4. Keep CacheCase Safe for Everyone

CacheCase does not permit content or conduct involving:

- Child sexual abuse or exploitation.
- Grooming, sexual solicitation, or exploitation of minors.
- Nonconsensual intimate images.
- Pornographic or explicitly sexual content.
- Credible threats of violence.
- Graphic violence intended to shock or intimidate.
- Promotion of terrorism or violent extremism.
- Human trafficking or exploitation.
- Instructions encouraging serious illegal harm.

**CacheCase has zero tolerance for child sexual exploitation and abuse.**

Serious violations may result in immediate content restrictions, permanent loss of account access, preservation of relevant evidence where lawful, and reports to appropriate authorities as required by law.

Do not share suspected child sexual abuse material with other users or send it as an attachment to CacheCase support. Use the in-app reporting function or contact the appropriate authorities.

#### 5. No Scams, Fraud, or Deceptive Activity

Trust matters in the collecting community.

You may not use CacheCase to deceive or exploit other collectors.

Prohibited behavior includes:

- Fake giveaways or prize claims.
- Fraudulent collectible listings or misrepresentations.
- Phishing and requests for login credentials.
- Impersonating customer support, platform administrators, or other collectors.
- Promoting known counterfeit goods as authentic.
- Deceptive payment requests, or requests for payment for items you do not have or do not intend to send.
- Attempts to obtain private information through fraud.
- Using CacheCase messages to coordinate scams.

CacheCase does not currently provide a guaranteed marketplace, escrow service, payment protection service, or independent authentication service.

Any transactions arranged outside CacheCase are undertaken independently, and users should use appropriate precautions.

#### 6. Respect Privacy and Personal Boundaries

Do not publish or share another person's personal information without appropriate authorization.

This includes:

- Home addresses.
- Private phone numbers or email addresses.
- Financial information.
- Identification documents.
- Private conversations or screenshots shared without authorization.
- Personal details intended to expose or endanger another person.

Do not pressure another user to share private information, photographs, or contact details.

If someone blocks you, respect that decision.

Creating additional accounts to contact someone who has blocked you is prohibited.

#### 7. Use Direct Messages Responsibly

Direct messaging is intended to help collectors communicate appropriately.

Direct messages are subject to the same Community Guidelines as public posts.

You may not use messages to:

- Harass or threaten other users.
- Send unsolicited explicit images.
- Repeatedly contact someone after they ask you to stop.
- Send scams, phishing links, or fraudulent offers.
- Promote illegal activities.
- Bypass a content restriction or account suspension.
- Pressure other collectors into transactions or sharing personal information.

Users should report abusive messages and block accounts engaging in unwanted behavior.

#### 8. No Spam or Platform Manipulation

CacheCase is for genuine collecting activity.

Do not:

- Post the same unwanted content repeatedly.
- Send mass unsolicited messages.
- Operate automated spam accounts.
- Artificially manipulate engagement metrics.
- Coordinate fake likes, follows, or comments.
- Abuse reporting tools to target another collector.
- Attempt to overload, disrupt, or exploit CacheCase infrastructure.
- Create replacement accounts to circumvent moderation actions.

Legitimate collector discussions, recommendations, and collection showcases are welcome.

Excessive, deceptive, or unsolicited promotion may be restricted.

#### 9. Keep Collections and Posts Appropriate

Your profile, collection images, item descriptions, posts, comments, and other shared content must follow these Guidelines.

This applies even when the content appears in a collection rather than a traditional social post.

Examples of violations include:

- Hiding prohibited material inside a collection image.
- Posting hateful messages as collectible descriptions.
- Using profile images or bios to harass someone.
- Uploading unrelated explicit or violent material.
- Using collection folders to distribute spam or malicious links.

CacheCase may restrict an individual image, post, comment, profile field, or other piece of content without necessarily removing an entire collection or account.

#### 10. Reporting Violations

If you encounter content or behavior that violates these Guidelines, use CacheCase's available reporting controls.

You can report supported content types, including posts, comments, messages, profiles, collection items, and folders.

When submitting a report:

- Select the most appropriate reporting reason.
- Explain the issue accurately.
- Provide relevant context when available.
- Do not submit knowingly false or malicious reports.

Reports are reviewed by CacheCase administrators.

A report does not automatically mean the reported user violated a rule.

We cannot promise that every report will be reviewed within a particular time, or that we will be able to tell you the outcome of a report.

For safety concerns or additional help, contact:

**info@cachecase.com**

If someone is in immediate danger, contact local emergency services rather than relying solely on an in-app report.

#### 11. Blocking Other Collectors

You can use CacheCase's blocking controls to limit interactions with another collector.

Blocking is appropriate when you want to stop unwanted interactions, even when the other person's behavior does not necessarily violate these Guidelines.

Do not evade another user's block using another account.

Blocking someone does not itself establish that they violated a rule.

#### 12. Moderation Actions

CacheCase may take action when content or behavior violates these Guidelines.

Depending on the circumstances, actions may include:

**Content restriction:** A specific post, comment, image, collection item, or profile field may be hidden, cleared, or removed from normal access.

**Account restrictions:** An account may lose access to certain functionality.

**Temporary suspension:** An account may be suspended for a defined period.

**Indefinite suspension:** Serious or repeated misconduct may result in suspension without a predetermined end date.

**Additional review:** Sensitive or serious cases may require review by more than one administrator.

Moderation decisions may consider severity, context, prior conduct, recurrence, and risk to others.

CacheCase may take immediate protective action when a credible safety concern exists.

We may preserve relevant evidence and audit records where legally permitted or required.

#### 13. Child-Safety Enforcement

Child-safety reports receive heightened protection and review.

CacheCase may restrict access to reported material while authorized administrators assess it.

Restoring certain child-safety-restricted content or lifting associated restrictions may require review by a separate administrator.

Relevant evidence may be preserved under applicable legal-hold and retention requirements.

Where the law requires it, CacheCase will report child sexual exploitation to the appropriate authorities or designated reporting organizations.

#### 14. Appeals and Incorrect Decisions

We understand that context matters and moderation decisions can be disputed.

If you believe your content was restricted or your account was suspended incorrectly, email:

**info@cachecase.com**

Use the subject line Moderation Appeal.

Include your CacheCase username, a description of the decision, and why you believe it should be reconsidered.

Do not include passwords, sensitive identity documents, or prohibited media.

An authorized administrator may review the available information and determine whether a restriction should remain, be modified, or be reversed.

Some actions require additional review or cannot be reversed immediately because of legal or safety obligations.

Submitting an appeal does not guarantee that a decision will be changed.

#### 15. Serious and Repeated Violations

Serious or repeated violations may result in longer restrictions or indefinite suspension.

Accounts that belong to someone under 18 may be restricted or removed, because CacheCase is only for adults.

Particularly serious behavior—including child exploitation, credible threats, serious fraud, and deliberate attempts to evade security controls—may warrant immediate action.

CacheCase may cooperate with lawful requests and make required reports to appropriate authorities.

#### 16. Changes to These Guidelines

As CacheCase grows, these Guidelines may be updated to address new features, safety concerns, and community needs.

The latest version will be available at:

**https://cachecase.com/community-guidelines**

When appropriate or legally required, we will provide notice of material changes.

We may ask you to review and accept updated Guidelines in the app before you continue using CacheCase.

#### 17. Contact CacheCase

For community concerns, moderation questions, or appeals:

**info@cachecase.com**

Website: https://cachecase.com

**Our goal is simple: make CacheCase a place where collectors can proudly share their collections, discover new interests, and enjoy the hobby without harassment, fraud, or abuse.**

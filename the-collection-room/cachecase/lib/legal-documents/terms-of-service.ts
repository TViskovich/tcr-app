import { CACHECASE_TERMS_OF_SERVICE_URL } from '../cachecase-website.ts';
import type { LegalDocument } from './types.ts';

// CacheCase Terms of Service — published, effective December 4, 2026 (approved by the owners; not reviewed by an attorney).
//
// Revised from the review draft ("CacheCase_Terms_of_Service_Revised_FOR_REVIEW.pdf").
// Sections 10, 11, 15, 17 and 18 contain legal language drafted without
// attorney review. The owners decided (2026-12) to publish without external
// legal review; the unresolved risks are recorded in
// docs/launch/legal-policy-review-items.md. Not legally certified.
//
// STATUS: DRAFT. Its dates are assigned on the day it is published. Until the
// owners approve it for publication: status 'draft', version 'draft'. On
// publication: replace the date lines with the real dates, set status
// 'published' and version to the Effective Date (YYYY-MM-DD) — together with
// the consent versions in lib/legal-policies.ts and
// supabase/functions/_shared/legal-policies.ts.

export const TERMS_OF_SERVICE: LegalDocument = {
  id: 'terms-of-service',
  title: 'CacheCase Terms of Service',
  status: 'published',
  version: '2026-12-04',
  url: CACHECASE_TERMS_OF_SERVICE_URL,
  dateLines: ['Effective Date: December 4, 2026', 'Last Updated: December 4, 2026'],
  blocks: [
    { kind: 'paragraph', text: 'Welcome to CacheCase.' },
    {
      kind: 'paragraph',
      text: 'These Terms of Service ("Terms") govern your access to and use of CacheCase, including the CacheCase mobile application, related websites, and associated services (collectively, the "Service"). In these Terms, "you" means the person using the Service.',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase is operated by Emilio Gonzales and Thomas Viskovich (collectively, "CacheCase," "we," "our," or "us"). CacheCase is not a separately incorporated company; it is operated by them as individuals.',
    },
    {
      kind: 'paragraph',
      text: 'By creating an account or using CacheCase, you agree to these Terms and to our Community Guidelines, which are part of these Terms, and you acknowledge our Privacy Policy, which explains how we handle your information.',
    },
    { kind: 'paragraph', text: 'If you do not agree, you may not use the Service.' },

    { kind: 'heading', text: '1. About CacheCase' },
    { kind: 'paragraph', text: 'CacheCase is a social platform and digital collection-management service designed for collectors.' },
    { kind: 'paragraph', text: 'The Service allows users to:' },
    {
      kind: 'list',
      items: [
        'Organize collectibles into personal collections and folders.',
        'Upload photographs and descriptions of collectibles.',
        'Share collections, posts, comments, and other content.',
        'Follow and interact with other collectors.',
        'Send direct messages to other users.',
        'Save content and identify favorite collectibles.',
        'Report inappropriate content and block other users.',
        'Manage account information, request data exports, and delete accounts.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'CacheCase is currently an invite-only beta. Features may be incomplete, may change, and may not always work as expected. Registry and ownership-transfer features are not available during the beta.',
    },
    { kind: 'paragraph', text: 'CacheCase may add, change, restrict, or discontinue functionality as the Service develops.' },
    { kind: 'paragraph', text: 'Features not currently made available in the application are not guaranteed to become available.' },

    { kind: 'heading', text: '2. Eligibility and Account Registration' },
    {
      kind: 'paragraph',
      text: 'You must be at least 18 years old to create an account or use CacheCase. This eligibility requirement applies even if you receive an invitation.',
    },
    {
      kind: 'paragraph',
      text: 'You must also be able to form a binding agreement with us and must not be prohibited from using the Service under applicable law.',
    },
    {
      kind: 'paragraph',
      text: 'Accounts can be created only with a valid invitation. Each invitation is tied to the email address it was sent to and can be used only once.',
    },
    {
      kind: 'paragraph',
      text: 'When you create an account, and when we ask you to accept updated policies, you must confirm that you are at least 18 years old.',
    },
    { kind: 'paragraph', text: 'You agree to:' },
    {
      kind: 'list',
      items: [
        'Provide accurate account information.',
        'Maintain the confidentiality of your login credentials.',
        'Use only accounts you are authorized to access.',
        'Notify CacheCase of suspected unauthorized account access.',
        'Avoid impersonating another person, business, or organization.',
        'Comply with all applicable laws.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'You are responsible for activity occurring through your account, except where responsibility rests with CacheCase or another party under applicable law.',
    },
    {
      kind: 'paragraph',
      text: 'We may restrict or terminate accounts that violate these Terms or the Community Guidelines, including accounts that belong to someone under 18.',
    },

    { kind: 'heading', text: '3. Acceptable Use' },
    { kind: 'paragraph', text: 'CacheCase is intended to be a respectful community for collectors.' },
    { kind: 'paragraph', text: 'You may not use the Service to:' },
    {
      kind: 'list',
      items: [
        'Harass, threaten, intimidate, stalk, or bully others.',
        'Promote hatred, discrimination, or violence against individuals or protected groups.',
        'Upload sexually explicit, exploitative, or otherwise prohibited material.',
        'Exploit, endanger, groom, or sexually abuse minors.',
        "Share another person's private information without authorization.",
        'Commit fraud, impersonation, deception, or scams.',
        'Misrepresent the authenticity, ownership, grading, provenance, or condition of collectibles.',
        'Infringe copyrights, trademarks, privacy rights, or other intellectual-property rights.',
        'Distribute malware, spam, phishing messages, or malicious links.',
        'Circumvent account blocks, suspensions, moderation decisions, or security protections.',
        "Access another user's private information without authorization.",
        'Abuse, scrape, interfere with, or attempt to compromise CacheCase systems.',
        'Engage in illegal activity or facilitate prohibited transactions.',
      ],
    },
    { kind: 'paragraph', text: 'Our Community Guidelines provide further details about prohibited behavior.' },
    {
      kind: 'paragraph',
      strong: true,
      text: 'CacheCase maintains a zero-tolerance policy toward child sexual exploitation, credible threats of violence, and other serious unlawful or abusive conduct.',
    },
    {
      kind: 'paragraph',
      text: 'Violations may result in content restrictions, account suspension, termination, or referral to appropriate authorities where required or appropriate under applicable law.',
    },

    { kind: 'heading', text: '4. Your Content and Ownership' },
    {
      kind: 'paragraph',
      text: 'You retain ownership of the photographs, descriptions, posts, comments, messages, and other content you lawfully create and upload to CacheCase ("User Content").',
    },
    { kind: 'paragraph', text: 'Uploading User Content does not transfer its ownership to CacheCase.' },
    {
      kind: 'paragraph',
      text: 'However, you grant CacheCase a non-exclusive, worldwide, royalty-free license, for the duration necessary to provide the Service and subject to applicable law, to host, store, reproduce, display, format, transmit, and technically process your User Content for the following purposes:',
    },
    {
      kind: 'list',
      items: [
        'Operating CacheCase.',
        'Displaying content to the audiences you select through available features.',
        'Providing social and collection-management functionality.',
        'Delivering messages and content to intended recipients.',
        'Maintaining security, preventing abuse, and enforcing these Terms.',
        'Performing backups, technical maintenance, and lawful recordkeeping.',
      ],
    },
    { kind: 'paragraph', text: 'This license permits CacheCase to use service providers when necessary to perform these functions.' },
    {
      kind: 'paragraph',
      text: 'The license is not an unrestricted right to sell your content or use private content in unrelated advertising.',
    },
    {
      kind: 'paragraph',
      text: 'When you delete content or your account, we will stop using that content as described in our Privacy Policy, subject to the exceptions described there and in section 10.',
    },
    {
      kind: 'paragraph',
      text: 'You represent that you own or have the necessary rights and permissions to upload and share your User Content and to grant the license described above.',
    },
    {
      kind: 'paragraph',
      text: 'You may not upload copyrighted images, photographs, artwork, or materials in ways that violate the rights of their owners.',
    },

    { kind: 'heading', text: '5. Collectible Images, Trademarks, and Authenticity' },
    {
      kind: 'paragraph',
      text: 'CacheCase supports collectors of sports cards, trading cards, Pokémon cards, comics, sneakers, memorabilia, and other collectibles.',
    },
    {
      kind: 'paragraph',
      text: 'Images or descriptions of collectibles may contain third-party artwork, logos, trademarks, characters, and product designs.',
    },
    {
      kind: 'paragraph',
      text: "The presence of a collectible on CacheCase does not imply that CacheCase owns, licenses, endorses, authenticates, or is affiliated with that collectible's manufacturer, publisher, intellectual-property owner, or grading company.",
    },
    { kind: 'paragraph', text: 'Unless CacheCase expressly states otherwise:' },
    {
      kind: 'list',
      items: [
        'Collection listings are user-submitted information.',
        'CacheCase does not independently verify authenticity, condition, grading, market value, or ownership.',
        'Displaying an item in a collection is not proof that the user owns that item.',
        'Users are responsible for the accuracy of their collectible descriptions.',
        'CacheCase is not responsible for representations made by other users.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'Users must not falsely advertise an item as authentic, graded, rare, certified, or officially endorsed.',
    },

    { kind: 'heading', text: '6. Social Features and Direct Messages' },
    {
      kind: 'paragraph',
      text: 'CacheCase includes social functionality, including public posts, comments, profiles, following, and private direct messages.',
    },
    {
      kind: 'paragraph',
      text: 'You understand that information you publish publicly may be viewed, copied, or shared by other users, and by people who are not signed in, even after you remove it.',
    },
    {
      kind: 'paragraph',
      text: 'Direct messages are intended for their participants, but they remain subject to applicable Service security measures, reporting mechanisms, moderation investigations, lawful requests, and our Privacy Policy. If a message is reported, a copy of it is kept with the report and may be reviewed by CacheCase.',
    },
    { kind: 'paragraph', strong: true, text: 'Do not assume CacheCase direct messages are end-to-end encrypted.' },
    {
      kind: 'paragraph',
      text: 'You must not use direct messages to harass users, send unwanted sexual content, solicit prohibited transactions, or evade moderation.',
    },
    { kind: 'paragraph', text: 'CacheCase may limit messaging functionality when necessary to protect users or maintain Service integrity.' },

    { kind: 'heading', text: '7. Reporting, Blocking, and Moderation' },
    {
      kind: 'paragraph',
      text: 'Users may report content, accounts, or conduct that violates these Terms or our Community Guidelines.',
    },
    { kind: 'paragraph', text: 'Users may also block other collectors through available Service controls.' },
    { kind: 'paragraph', text: 'CacheCase may investigate reports and take action including:' },
    {
      kind: 'list',
      items: [
        'Restricting or hiding content.',
        'Removing content from public access.',
        'Limiting account functionality.',
        'Temporarily or indefinitely suspending accounts.',
        'Restricting abusive profile information.',
        'Preserving evidence where necessary and legally permitted.',
        'Terminating access for serious or repeated violations.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'Moderation decisions may consider the reported material, its context, prior violations, severity, and potential risks to other users.',
    },
    {
      kind: 'paragraph',
      text: 'Moderation decisions are made by CacheCase administrators. Some actions, such as restoring certain restricted content or permanently deleting retained evidence, require approval by more than one administrator.',
    },
    {
      kind: 'paragraph',
      text: 'We may act without advance notice when necessary to address significant safety, security, legal, or operational risks.',
    },
    {
      kind: 'paragraph',
      text: 'We do not guarantee that every violation will be detected or reviewed within a particular time, or that all objectionable content will be prevented from appearing.',
    },

    { kind: 'heading', text: '8. Child Safety and Serious Violations' },
    {
      kind: 'paragraph',
      text: 'CacheCase prohibits all sexual exploitation or abuse involving minors, including child sexual abuse material, grooming, trafficking, sexual solicitation of minors, and attempts to facilitate such behavior.',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase may immediately restrict access to suspected prohibited material, preserve relevant information where lawful, and take appropriate additional protective measures.',
    },
    {
      kind: 'paragraph',
      text: 'Where legally required, CacheCase will make reports to appropriate authorities or designated reporting organizations.',
    },
    { kind: 'paragraph', text: 'Sensitive evidence may be subject to special preservation requirements and restrictions.' },
    {
      kind: 'paragraph',
      text: 'Preservation periods, reporting obligations, and evidence-handling procedures are governed by applicable law and are described in our Privacy Policy.',
    },

    { kind: 'heading', text: '9. Content Removal and Appeals' },
    {
      kind: 'paragraph',
      text: 'If you believe CacheCase incorrectly restricted your content or account, you may request a review by contacting:',
    },
    { kind: 'paragraph', strong: true, text: 'info@cachecase.com' },
    {
      kind: 'paragraph',
      text: 'Include sufficient information to identify the affected account or decision, but do not send unlawful or exploitative material as part of your request.',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase may reconsider decisions based on additional information, applicable rules, and legal obligations.',
    },
    { kind: 'paragraph', text: 'An appeal does not guarantee restoration.' },
    {
      kind: 'paragraph',
      text: 'Some decisions, particularly those involving child safety, legal holds, or serious unlawful conduct, may require additional review before they can be reversed.',
    },

    { kind: 'heading', text: '10. Account Deletion and Data Export' },
    {
      kind: 'paragraph',
      text: 'You can download a copy of your data, and delete your account, in the app under Dashboard → Account & Security.',
    },
    {
      kind: 'paragraph',
      text: 'When you delete your account, you can choose to have it hidden immediately and deleted after 14 days, during which you can cancel the deletion, or, where offered in the app, to delete it permanently right away. Once permanent deletion begins, it cannot be cancelled or undone.',
    },
    {
      kind: 'paragraph',
      text: 'Deleting your account removes your account information and the User Content you created, as described in our Privacy Policy.',
    },
    {
      kind: 'paragraph',
      strong: true,
      text: 'Deletion does not necessarily mean that every associated record is immediately or permanently erased.',
    },
    {
      kind: 'paragraph',
      text: 'Certain records may be kept after deletion when legally required or reasonably necessary, including:',
    },
    {
      kind: 'list',
      items: [
        'Reports and moderation records, with the link to your account removed.',
        'Records subject to legal holds.',
        'Information relevant to child-safety investigations.',
        'A record that your account deletion was carried out.',
        'Information in backups and recovery copies made before your account was deleted. Our recovery copies currently have no fixed or automatically enforced expiration period, and deleting your account does not immediately remove information from them.',
        'Messages that other collectors sent in conversations with you, which remain with them.',
      ],
    },
    { kind: 'paragraph', text: 'Our Privacy Policy describes these records and how long they are kept.' },
    {
      kind: 'paragraph',
      text: 'Account deletion does not automatically cancel legal obligations or authorize the destruction of evidence subject to lawful preservation requirements.',
    },

    { kind: 'heading', text: '11. Intellectual-Property Complaints' },
    { kind: 'paragraph', text: 'CacheCase respects intellectual-property rights and expects users to do the same.' },
    {
      kind: 'paragraph',
      text: 'If you believe content on CacheCase infringes your copyright, send a written notice to info@cachecase.com with the subject line "Copyright Notice". Your notice should include:',
    },
    {
      kind: 'list',
      items: [
        'Your physical or electronic signature.',
        'Identification of the copyrighted work you believe has been infringed.',
        'Identification of the material you believe is infringing and where it appears on CacheCase, with enough detail for us to find it.',
        'Your name, mailing address, telephone number, and email address.',
        'A statement that you have a good-faith belief that the use of the material is not authorized by the copyright owner, its agent, or the law.',
        'A statement that the information in your notice is accurate and, under penalty of perjury, that you are the copyright owner or are authorized to act on the owner’s behalf.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'We may remove or restrict access to the material while we review a notice, and we will make reasonable efforts to tell the user who posted it.',
    },
    {
      kind: 'paragraph',
      text: 'If your content was removed because of a copyright notice and you believe this was a mistake or misidentification, you may send a counter-notice to info@cachecase.com with the subject line "Copyright Counter-Notice". Your counter-notice should include:',
    },
    {
      kind: 'list',
      items: [
        'Your physical or electronic signature.',
        'Identification of the material that was removed and where it appeared before it was removed.',
        'A statement, under penalty of perjury, that you have a good-faith belief that the material was removed as a result of mistake or misidentification.',
        'Your name, address, and telephone number.',
        'A statement that you consent to the jurisdiction of the federal court for the judicial district in which your address is located (or, if your address is outside the United States, any judicial district in which CacheCase may be found), and that you will accept service of process from the person who submitted the original notice or that person’s agent.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'After we receive a valid counter-notice, we may restore the material unless the person who submitted the original notice tells us that they have filed a court action to stop the alleged infringement.',
    },
    { kind: 'paragraph', text: 'Submitting a notice or counter-notice that you know is false may make you liable for damages.' },
    {
      kind: 'paragraph',
      text: 'We may restrict or terminate the accounts of users who repeatedly infringe intellectual-property rights.',
    },
    {
      kind: 'paragraph',
      text: 'For other intellectual-property concerns, such as trademark issues, contact info@cachecase.com with a description of the issue.',
    },

    { kind: 'heading', text: '12. Service Availability and Changes' },
    { kind: 'paragraph', text: 'CacheCase is provided as a developing digital platform.' },
    {
      kind: 'paragraph',
      text: 'We may modify, suspend, or discontinue features for maintenance, technical reasons, security, legal compliance, or product development.',
    },
    { kind: 'paragraph', text: 'We will provide notice where required by law.' },
    {
      kind: 'paragraph',
      text: 'We do not guarantee uninterrupted availability, permanent availability of individual features, or that User Content will always remain accessible.',
    },
    {
      kind: 'paragraph',
      text: 'You are encouraged to retain your own copies of important collectible photographs and records.',
    },

    { kind: 'heading', text: '13. No Marketplace or Authentication Guarantee' },
    {
      kind: 'paragraph',
      text: 'Unless separately and expressly introduced under additional applicable terms, CacheCase is not acting as a marketplace, payment processor, escrow provider, collectible insurer, grading company, or independent authentication service.',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase does not guarantee transactions, trades, sales, purchases, or arrangements between users.',
    },
    {
      kind: 'paragraph',
      text: 'Users should exercise caution when communicating about collectibles or engaging in transactions outside the Service.',
    },

    { kind: 'heading', text: '14. Disclaimers' },
    {
      kind: 'paragraph',
      text: 'To the extent permitted by applicable law, the Service is provided on an "as is" and "as available" basis.',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase does not warrant that the Service will be uninterrupted, error-free, or free from all security risks.',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase does not guarantee the accuracy, authenticity, ownership, valuation, or legality of User Content submitted by collectors.',
    },
    {
      kind: 'paragraph',
      text: 'Nothing in these Terms excludes warranties, protections, or other rights that cannot lawfully be excluded.',
    },

    { kind: 'heading', text: '15. Limitation of Liability' },
    {
      kind: 'paragraph',
      text: 'CacheCase is provided free of charge during the beta.',
    },
    {
      kind: 'paragraph',
      text: 'To the fullest extent permitted by applicable law, we will not be liable for any indirect, incidental, special, consequential, or punitive damages, or for any loss of profits, data, or goodwill, arising out of or related to your use of, or inability to use, the Service.',
    },
    {
      kind: 'paragraph',
      text: 'Nothing in these Terms excludes or limits liability that cannot be excluded or limited under applicable law, including liability for fraud, gross negligence, willful misconduct, or death or personal injury caused by negligence.',
    },

    { kind: 'heading', text: '16. Changes to These Terms' },
    {
      kind: 'paragraph',
      text: 'CacheCase may update these Terms to reflect changes in the Service, legal requirements, or operating practices.',
    },
    {
      kind: 'paragraph',
      text: 'We will update the dates at the beginning of these Terms and provide additional notice or seek renewed agreement when required by law or when changes are sufficiently material.',
    },
    {
      kind: 'paragraph',
      text: 'When we ask for renewed agreement, you will need to review and accept the updated Terms and Community Guidelines, acknowledge the updated Privacy Policy, and confirm that you are at least 18 years old in the app before you can continue using CacheCase. Until you do, you can still download your data or delete your account.',
    },
    { kind: 'paragraph', text: 'Continued use after legally effective changes may constitute acceptance where permitted.' },

    { kind: 'heading', text: '17. Governing Law and Disputes' },
    {
      kind: 'paragraph',
      text: 'These Terms are governed by the laws of the State of Nevada, United States, without regard to its conflict-of-law rules. If you live outside Nevada, you keep any protections that the law of your place of residence gives you and that cannot be waived by agreement.',
    },
    {
      kind: 'paragraph',
      text: 'If you have a dispute with CacheCase, please contact us first at info@cachecase.com so that we can try to resolve it informally.',
    },
    {
      kind: 'paragraph',
      text: 'A dispute that cannot be resolved informally may be brought in the state or federal courts located in Nevada, unless the law of your place of residence gives you the right to bring it in the courts where you live. Either party may bring an individual claim in small-claims court if it qualifies.',
    },
    { kind: 'paragraph', text: 'These Terms do not require arbitration and do not include a class-action waiver.' },

    { kind: 'heading', text: '18. General Terms' },
    {
      kind: 'paragraph',
      text: 'These Terms, including the Community Guidelines, are the entire agreement between you and CacheCase about the Service.',
    },
    { kind: 'paragraph', text: 'If any part of these Terms is found to be unenforceable, the rest remains in effect.' },
    {
      kind: 'paragraph',
      text: 'If we do not enforce a provision of these Terms, that is not a waiver of our right to enforce it later.',
    },
    { kind: 'paragraph', text: 'You may not transfer your account or your rights under these Terms to anyone else.' },

    { kind: 'heading', text: '19. Contact' },
    { kind: 'paragraph', text: 'For questions about these Terms, moderation decisions, or the Service:' },
    { kind: 'paragraph', strong: true, text: 'CacheCase' },
    { kind: 'paragraph', text: 'Operated by: Emilio Gonzales and Thomas Viskovich' },
    { kind: 'paragraph', text: 'Email: info@cachecase.com' },
    { kind: 'paragraph', text: 'Website: https://cachecase.com' },
    {
      kind: 'paragraph',
      text: 'By creating a CacheCase account and accepting these Terms, you acknowledge that you have read and agree to these Terms and the incorporated Community Guidelines, subject to applicable law.',
    },
  ],
};

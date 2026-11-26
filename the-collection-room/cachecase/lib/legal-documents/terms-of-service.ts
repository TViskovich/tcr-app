import { CACHECASE_TERMS_OF_SERVICE_URL } from '../cachecase-website.ts';
import type { LegalDocument } from './types.ts';

// CacheCase Terms of Service — verbatim from the revised review draft
// ("CacheCase_Terms_of_Service_Revised_FOR_REVIEW.pdf"). Do not edit the
// wording here; replace the whole document from the approved source.
//
// STATUS: DRAFT. Its Effective Date and Last Updated lines still read "To be
// assigned upon publication", and the revised sections 11 (copyright
// complaints), 15 (limitation of liability) and 17 (governing law) have not
// been through legal review. On publication: set status 'published' and
// version to the approved Effective Date (YYYY-MM-DD), together with the
// consent version in lib/legal-policies.ts and
// supabase/functions/_shared/legal-policies.ts.

export const TERMS_OF_SERVICE: LegalDocument = {
  id: 'terms-of-service',
  title: 'CacheCase Terms of Service',
  status: 'draft',
  version: 'draft',
  url: CACHECASE_TERMS_OF_SERVICE_URL,
  dateLines: ['Effective Date: To be assigned upon publication', 'Last Updated: To be assigned upon publication'],
  blocks: [
    { kind: 'paragraph', text: 'Welcome to CacheCase.' },
    {
      kind: 'paragraph',
      text: 'These Terms of Service ("Terms") govern your access to and use of CacheCase, including the CacheCase mobile application, related websites, and associated services (collectively, the "Service").',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase is operated by Emilio Gonzales and Thomas Viskovich (collectively, "CacheCase," "we," "our," or "us").',
    },
    {
      kind: 'paragraph',
      text: 'By creating an account or using CacheCase, you agree to these Terms, our Privacy Policy, and our Community Guidelines.',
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
    { kind: 'paragraph', text: 'CacheCase may add, change, restrict, or discontinue functionality as the Service develops.' },
    { kind: 'paragraph', text: 'Features not currently made available in the application are not guaranteed to become available.' },

    { kind: 'heading', text: '2. Eligibility and Account Registration' },
    {
      kind: 'paragraph',
      text: 'You must be at least 18 years old to create an account or use CacheCase. This eligibility requirement applies even if you receive an invitation.',
    },
    {
      kind: 'paragraph',
      text: 'You must meet the minimum eligibility requirements applicable to the Service and have the legal capacity to agree to these Terms.',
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
    { kind: 'paragraph', text: 'We may restrict or terminate accounts that violate these Terms or the Community Guidelines.' },
    { kind: 'paragraph', text: 'Invitations or access approvals do not override these requirements.' },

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
      text: 'When you delete content or your account, CacheCase will cease using the content as provided in our Privacy Policy, subject to lawful retention, moderation evidence, technical backups, and other applicable exceptions.',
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
      text: 'You understand that information you publish publicly may be viewed, copied, or shared by other users, even after you remove it.',
    },
    {
      kind: 'paragraph',
      text: 'Direct messages are intended for their participants, but they remain subject to applicable Service security measures, reporting mechanisms, moderation investigations, lawful requests, and our Privacy Policy.',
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
      text: 'CacheCase may use automated technical processes to assist with enforcement, but decisions requiring administrator approval will follow the applicable review controls.',
    },
    {
      kind: 'paragraph',
      text: 'We may act without advance notice when necessary to address significant safety, security, legal, or operational risks.',
    },
    {
      kind: 'paragraph',
      text: 'We do not guarantee that every violation will be detected immediately or that all objectionable content will be prevented from appearing.',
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
      text: "Specific preservation periods, reporting obligations, and evidence-handling procedures will be governed by applicable law and CacheCase's approved retention policies.",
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
      text: 'CacheCase provides in-app mechanisms to request an export of eligible account data and request account deletion.',
    },
    {
      kind: 'paragraph',
      text: 'Under the currently implemented account-deletion process, a deletion request may enter a pending period before permanent deletion. An immediate-deletion option may be available when the necessary backend service is operational.',
    },
    {
      kind: 'paragraph',
      text: 'Deleting an account removes or de-identifies applicable account information and User Content according to our Privacy Policy and operational retention rules.',
    },
    {
      kind: 'paragraph',
      strong: true,
      text: 'Deletion does not necessarily mean that every associated record is immediately or permanently erased.',
    },
    {
      kind: 'paragraph',
      text: 'Certain records may be retained when legally required or reasonably necessary for permitted purposes, including:',
    },
    {
      kind: 'list',
      items: [
        'Reports and moderation evidence.',
        'Records subject to legal holds.',
        'Information relevant to child-safety investigations.',
        'Security and audit records.',
        'Records needed to establish that an account-deletion request was processed.',
        'Technical backups during their applicable retention periods.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'These exceptions, their purposes, and applicable retention periods must be accurately described in the published Privacy Policy.',
    },
    {
      kind: 'paragraph',
      text: 'Account deletion does not automatically cancel legal obligations or authorize the destruction of evidence subject to lawful preservation requirements.',
    },

    { kind: 'heading', text: '11. Intellectual-Property Complaints' },
    { kind: 'paragraph', text: 'CacheCase respects intellectual-property rights.' },
    {
      kind: 'paragraph',
      text: 'If you believe content available through CacheCase infringes your copyright or other intellectual-property rights, contact:',
    },
    { kind: 'paragraph', strong: true, text: 'info@cachecase.com' },
    { kind: 'paragraph', text: 'Include:' },
    {
      kind: 'list',
      items: [
        'Identification of the material at issue.',
        'The location of the allegedly infringing content.',
        'An explanation of your ownership or authorization.',
        'Contact information through which we may respond.',
        'Any additional statements required under applicable law.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'CacheCase may remove or restrict allegedly infringing material while reviewing an appropriate complaint.',
    },
    { kind: 'paragraph', text: 'Repeat infringement may result in account restrictions or termination.' },
    {
      kind: 'paragraph',
      text: 'We will review copyright complaints and provide any applicable notice, counter-notification, or other procedures required by law. Please include the information reasonably necessary for us to identify the material and evaluate the complaint.',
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
      text: 'To the maximum extent permitted by applicable law, CacheCase and its applicable officers, employees, and service providers will not be liable for indirect, incidental, special, consequential, or punitive damages arising from use of the Service.',
    },
    {
      kind: 'paragraph',
      text: 'Nothing in this section excludes or limits liability where exclusion or limitation is prohibited by applicable law.',
    },
    { kind: 'paragraph', text: 'Nothing in these Terms limits liability where doing so would be unlawful.' },

    { kind: 'heading', text: '16. Changes to These Terms' },
    {
      kind: 'paragraph',
      text: 'CacheCase may update these Terms to reflect changes in the Service, legal requirements, or operating practices.',
    },
    {
      kind: 'paragraph',
      text: 'We will update the effective or revision date and provide additional notice or seek renewed agreement when required by law or when changes are sufficiently material.',
    },
    { kind: 'paragraph', text: 'Continued use after legally effective changes may constitute acceptance where permitted.' },

    { kind: 'heading', text: '17. Governing Law and Disputes' },
    {
      kind: 'paragraph',
      text: 'The laws and courts applicable to any dispute will be determined under applicable law, including any mandatory consumer-protection rules. These Terms do not designate an exclusive court or require arbitration.',
    },
    {
      kind: 'paragraph',
      text: 'These Terms are subject to applicable law, including mandatory consumer protections that cannot be waived by agreement.',
    },
    { kind: 'paragraph', text: 'These Terms contain no mandatory arbitration agreement or class-action waiver.' },

    { kind: 'heading', text: '18. Contact' },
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

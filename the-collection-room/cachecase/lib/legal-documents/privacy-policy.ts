import { CACHECASE_PRIVACY_POLICY_URL } from '../cachecase-website.ts';
import type { LegalDocument } from './types.ts';

// CacheCase Privacy Policy — published, effective December 4, 2026 (approved by the owners; not reviewed by an attorney).
//
// Revised from the review draft ("CacheCase_Privacy_Policy_Revised_FOR_REVIEW.pdf")
// to describe what CacheCase actually does, verified against the code (see
// docs/launch/legal-policy-review-items.md for the sources, the claims that
// still need confirming, and the items that need owner or legal approval).
//
// STATUS: DRAFT. Its dates are assigned on the day it is published. Until the
// owners approve it for publication: status 'draft', version 'draft'. On
// publication: replace the date lines with the real dates, set status
// 'published' and version to the Effective Date (YYYY-MM-DD) — together with
// the consent versions in lib/legal-policies.ts and
// supabase/functions/_shared/legal-policies.ts.

export const PRIVACY_POLICY: LegalDocument = {
  id: 'privacy-policy',
  title: 'CacheCase Privacy Policy',
  status: 'published',
  version: '2026-12-04',
  url: CACHECASE_PRIVACY_POLICY_URL,
  dateLines: ['Effective Date: December 4, 2026', 'Last Updated: December 4, 2026'],
  blocks: [
    {
      kind: 'paragraph',
      text: 'CacheCase ("CacheCase," "we," "us," or "our") is a digital platform that allows collectors to organize, showcase, and share their collections and connect with other collectors.',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase is operated by Emilio Gonzales and Thomas Viskovich, as individuals. CacheCase is not a separately incorporated company.',
    },
    {
      kind: 'paragraph',
      text: 'This Privacy Policy describes how we collect, use, store, share, and protect information when you use the CacheCase mobile application, website, and related services (collectively, the "Services"). CacheCase is currently available as an invite-only beta.',
    },

    { kind: 'heading', text: '1. Information We Collect' },
    { kind: 'subheading', text: 'Account and Sign-In Information' },
    {
      kind: 'paragraph',
      text: 'When you create an account, we collect your email address, the username and display name you choose, and your password. Your password is handled by our authentication provider, Supabase, and is stored only in a protected (hashed) form. We also keep account identifiers and sign-in information, such as when your account was created and when you last signed in.',
    },
    { kind: 'subheading', text: 'Invitations and the Waitlist' },
    {
      kind: 'paragraph',
      text: 'CacheCase accounts can be created only with an invitation. If you join the waitlist through our website, we collect the name and email address you provide and any username reserved for you. We use this information to manage the waitlist, to confirm that you joined it, and to send your invitation. Invitation codes are stored only in a protected form that cannot be read back.',
    },
    { kind: 'paragraph', text: 'When you create an account with an invitation, your waitlist record is linked to your account.' },
    { kind: 'subheading', text: 'Policy Agreements and Age Confirmation' },
    {
      kind: 'paragraph',
      text: 'When you create an account, and when you accept updated policies, we record which versions of our Terms of Service, Privacy Policy, and Community Guidelines you agreed to or acknowledged, when you did so, and that you confirmed you are at least 18 years old. We do not ask for or store your date of birth.',
    },
    { kind: 'subheading', text: 'Profile Information' },
    {
      kind: 'paragraph',
      text: 'Your profile can include a profile photo, banner and showcase images, a biography, a website, your collecting interests, and other details you choose to add.',
    },
    { kind: 'subheading', text: 'Optional Profile Location' },
    {
      kind: 'paragraph',
      text: 'You may choose to enter a general location, such as a city or region, in your profile. Providing a location is entirely optional. CacheCase does not request access to your device’s location and does not determine your precise location.',
    },
    { kind: 'paragraph', text: 'If you add a location to your profile, it is visible to anyone who can see your profile.' },
    {
      kind: 'paragraph',
      text: 'Photos can contain information added by your device or camera, such as when or where a photo was taken. CacheCase does not read or use this information, but depending on how a photo was taken and processed, it may remain in the file you upload. If you do not want to share it, remove it before uploading.',
    },
    { kind: 'subheading', text: 'Collections, Items, and Photographs' },
    {
      kind: 'paragraph',
      text: 'We store the collections, folders, and items you add, the details you enter about them (such as grading, condition, and descriptions), the photographs you upload, and the privacy settings you choose for them.',
    },
    {
      kind: 'paragraph',
      text: 'Registry and ownership-transfer features are not available during the beta. If and when registry functionality is made available, we will update this Privacy Policy before collecting information for it.',
    },
    { kind: 'subheading', text: 'Posts, Comments, and Other Activity' },
    { kind: 'paragraph', text: 'We store the activity you create on CacheCase, including:' },
    {
      kind: 'list',
      items: [
        'Posts, comments, replies, quotes, and reposts',
        'Likes, saved content, follows, and ratings of other collectors’ Grails',
        'Tags you add to, or receive on, items and collections',
        'Your Grails showcase',
        'Notifications about activity involving you',
      ],
    },
    { kind: 'subheading', text: 'Direct Messages' },
    {
      kind: 'paragraph',
      text: 'We store the messages you send and receive, photos attached to them, the participants in each conversation, when messages were sent and read, and conversations you hide. Direct messages are not displayed publicly, and they are not end-to-end encrypted.',
    },
    { kind: 'subheading', text: 'Item Views' },
    {
      kind: 'paragraph',
      text: 'When a signed-in collector views another collector’s item, we count the view so that the item’s owner can see how many views their items have received. To avoid counting repeat views, we briefly keep a record of which signed-in collector viewed which item. Owners see view totals only, not who viewed their items.',
    },
    { kind: 'subheading', text: 'Reports, Blocks, and Moderation' },
    {
      kind: 'paragraph',
      text: 'If you report content or an account, we record the report, the reason and any details you provide, and a copy of the reported content as it appeared when you reported it ("report evidence"). If you block another collector, we record the block.',
    },
    {
      kind: 'paragraph',
      text: 'When we take moderation action, we record what was done and why, including any content restriction, account restriction, or suspension. We may keep a copy of images that we restrict while we review them.',
    },
    { kind: 'subheading', text: 'Technical and Security Information' },
    {
      kind: 'paragraph',
      text: 'To operate and protect CacheCase, we and our service providers may process technical information, including:',
    },
    {
      kind: 'list',
      items: [
        'IP addresses',
        'Device and operating system information',
        'App version',
        'Authentication and security events',
        'Error logs and diagnostic information',
      ],
    },
    {
      kind: 'paragraph',
      text: 'The CacheCase app does not currently use third-party analytics or crash-reporting platforms such as Firebase Analytics, Sentry, or PostHog.',
    },
    {
      kind: 'paragraph',
      text: 'If you test CacheCase through Apple’s TestFlight, Apple may provide us with crash reports and any feedback, including screenshots, that you choose to submit.',
    },
    {
      kind: 'paragraph',
      text: 'When you submit feedback through TestFlight, including feedback sent with a crash report, it is automatically forwarded to a private channel in the CacheCase team’s workspace in Slack, a team messaging service. Only people we authorize can access that channel. The forwarded message includes your name as shown in TestFlight (or, if no name is available, your email address), when you submitted the feedback, your device model and iOS version, the CacheCase app version and build number, your written feedback, any screenshots you attached, shown in Slack through links provided by Apple, and Apple’s reference number for the feedback. We use this information to review beta feedback, troubleshoot problems, and improve CacheCase.',
    },
    { kind: 'subheading', text: 'Website Visits' },
    {
      kind: 'paragraph',
      text: 'Our website, cachecase.com, is hosted by Framer. When you visit it, Framer’s built-in website analytics provide us with information about how the website is used, including pages viewed, visitor counts, the websites that referred visitors, device categories (such as mobile or desktop), and approximate geographic location. Framer also processes technical information, such as IP addresses, as needed to deliver and analyze the website. We have not added any other tracking scripts to the website. Framer’s handling of this information, including any use of cookies or similar technologies, is also described in Framer’s own privacy policy.',
    },
    { kind: 'subheading', text: 'Support Communications' },
    {
      kind: 'paragraph',
      text: 'When you contact CacheCase, we collect the information you provide, including your contact information, message contents, and any attachments submitted.',
    },

    { kind: 'heading', text: '2. How We Use Information' },
    { kind: 'paragraph', text: 'We use collected information to:' },
    {
      kind: 'list',
      items: [
        'Create, authenticate, and manage accounts, and run the invite-only waitlist',
        'Confirm eligibility and record your agreement to our policies',
        'Store and display your collections, items, profile, posts, and other content',
        'Enable social interactions and direct messaging',
        'Show item owners how many views their items have received',
        'Understand how our website is used',
        'Send account and service emails, such as waitlist confirmations, invitations, and password-reset codes',
        'Provide customer support',
        'Review TestFlight beta feedback, troubleshoot problems, and improve CacheCase',
        'Investigate reports and enforce our Terms of Service and Community Guidelines',
        'Detect fraud, abuse, and unauthorized access',
        'Provide Download My Data and process account deletion',
        'Maintain and improve the security and reliability of CacheCase',
        'Comply with applicable legal requirements',
      ],
    },
    {
      kind: 'paragraph',
      text: 'We do not use personal information for third-party advertising or cross-app advertising tracking, and we do not sell personal information.',
    },

    { kind: 'heading', text: '3. What Others Can See' },
    {
      kind: 'paragraph',
      text: 'Your username, display name, profile photo, banner, biography, and other profile details, and your posts and comments, are public: other collectors, and people who are not signed in, can see them.',
    },
    {
      kind: 'paragraph',
      text: 'Collections and items you mark as private are visible only to you, with one exception: an item you place in your Grails showcase is shown on your profile even if it, or its collection, is private.',
    },
    {
      kind: 'paragraph',
      text: 'Profile images and images included in posts you share are stored as publicly accessible files, so anyone with a link to one of those images can view it.',
    },
    {
      kind: 'paragraph',
      text: 'Direct messages are visible only to the participants in the conversation, and to us as described in this Privacy Policy, for example when a message is reported.',
    },
    { kind: 'paragraph', text: 'Avoid publishing sensitive personal information through public parts of CacheCase.' },

    { kind: 'heading', text: '4. Service Providers and Sharing' },
    { kind: 'paragraph', text: 'We use the following service providers to operate CacheCase:' },
    {
      kind: 'list',
      items: [
        'Supabase, which provides account authentication, our database, file storage, and server functions',
        'Resend, which delivers our emails: account emails from our authentication system, such as password-reset codes, and emails such as waitlist confirmations and invitations',
        'Framer, which hosts the CacheCase website, including the waitlist form, and provides its built-in website analytics',
        'Slack, a team messaging service, where our team receives and reviews feedback submitted through TestFlight',
      ],
    },
    {
      kind: 'paragraph',
      text: 'Account emails, such as password-reset codes, are sent from no-reply@cachecase.com. That address does not receive replies; please contact info@cachecase.com instead.',
    },
    { kind: 'paragraph', text: 'These providers process information on our behalf, as needed to provide their services to us.' },
    {
      kind: 'paragraph',
      text: 'Apple distributes the CacheCase app through the App Store and TestFlight. Apple’s handling of your information is governed by Apple’s own privacy policy.',
    },
    { kind: 'paragraph', text: 'We may also share or disclose information:' },
    {
      kind: 'list',
      items: [
        'With other users, when you choose to share content or communicate with them',
        'When required by applicable law or valid legal process',
        'To investigate fraud, abuse, security incidents, or violations of our policies',
        'In connection with a merger, acquisition, business restructuring, or transfer of assets, subject to applicable law',
      ],
    },
    { kind: 'paragraph', text: 'We do not sell personal information to data brokers or advertisers.' },

    { kind: 'heading', text: '5. Data Storage and Security' },
    {
      kind: 'paragraph',
      text: 'CacheCase stores its app data, including accounts, content, messages, and files, with Supabase in the United States. The other service providers described in section 4 process the information they handle on their own systems, which may be located elsewhere. We use technical and organizational safeguards designed to protect personal information, including:',
    },
    {
      kind: 'list',
      items: [
        'Authentication and authorization controls',
        'Database access rules that limit each account to the information it is allowed to see',
        'Private storage for collection photos, message attachments, and data exports, opened through short-lived links',
        'Encrypted network connections',
        'Restricted administrative access',
        'Security monitoring and operational safeguards',
      ],
    },
    {
      kind: 'paragraph',
      text: 'No electronic storage or transmission method is completely secure, and we cannot guarantee absolute security.',
    },

    { kind: 'heading', text: '6. Data Retention' },
    {
      kind: 'paragraph',
      text: 'We keep personal information while your account is active and as needed to provide the Services, and as described below. Some periods are fixed by our systems. Where no fixed period has been set yet, we say so.',
    },
    {
      kind: 'paragraph',
      lead: 'Your account and content:',
      text: 'kept until you delete them or delete your account (see section 9).',
    },
    {
      kind: 'paragraph',
      lead: 'Policy agreements and age confirmations:',
      text: 'kept while your account exists, and deleted with your account.',
    },
    {
      kind: 'paragraph',
      lead: 'Waitlist information:',
      text: 'a waitlist record linked to your account is deleted when you delete your account. Waitlist signups that are never used to create an account are currently kept until they are deleted on request; we have not yet set a fixed retention period for them.',
    },
    {
      kind: 'paragraph',
      lead: 'Item views:',
      text: 'a record of which collector viewed which item is needed for only 30 minutes and is removed after that, usually the next time views are recorded. View totals contain no information about who viewed an item and are deleted with the item.',
    },
    {
      kind: 'paragraph',
      lead: 'Download My Data archives:',
      text: 'deleted 7 days after they are created, or earlier if you request a new archive or delete your account.',
    },
    {
      kind: 'paragraph',
      lead: 'TestFlight feedback:',
      text: 'feedback forwarded to our Slack workspace is kept there; we have not yet set a fixed retention period for it, and how long Slack keeps it also depends on our Slack workspace’s settings. This feedback is not linked to your CacheCase account, so deleting your account does not delete it.',
    },
    {
      kind: 'paragraph',
      lead: 'Report evidence:',
      text: 'kept while a report is open and for at least 90 days after it is resolved. After that it becomes eligible for deletion, which our administrators carry out through a manual review process, so it may be kept longer.',
    },
    {
      kind: 'paragraph',
      lead: 'Restricted images:',
      text: 'copies of images we restrict are kept for at least 90 days after they are no longer needed for review, and then become eligible for deletion in the same way.',
    },
    {
      kind: 'paragraph',
      lead: 'Moderation records:',
      text: 'records of reports, moderation actions, and account restrictions are kept to enforce our policies and prevent repeated abuse. We have not yet set a fixed deletion period for them. If an account is deleted, these records are kept with the link to that account removed, although report evidence may still contain the content that was reported.',
    },
    {
      kind: 'paragraph',
      lead: 'Legal holds and child safety:',
      text: 'when we must preserve information for a legal reason, we keep it for the duration of the hold, which is set for up to one year at a time. Information relating to suspected child sexual exploitation may be kept for as long as needed to meet our legal obligations.',
    },
    {
      kind: 'paragraph',
      lead: 'Deleted usernames:',
      text: 'after an account is deleted, its username cannot be registered by anyone for 90 days. To enforce this we keep a protected fingerprint of the username, not the username itself, and delete it after 90 days.',
    },
    {
      kind: 'paragraph',
      lead: 'Deletion records:',
      text: 'a technical record that an account deletion was carried out is kept for 30 days after it completes. It does not include your email address or username.',
    },
    {
      kind: 'paragraph',
      lead: 'Backups:',
      text: 'our hosting provider keeps automated backups of our database for a limited period. We also keep encrypted recovery copies of our database and stored files, made before significant updates so that we can recover from errors. Our recovery copies do not currently expire or get deleted automatically, and we have not yet set a fixed retention period for them; they are kept until we delete them. Backups and recovery copies can contain information that was changed or deleted after they were made, including information from accounts that have since been deleted.',
    },

    { kind: 'heading', text: '7. Your Privacy Rights and Choices' },
    { kind: 'paragraph', text: 'Depending on your location and applicable law, you may have rights to access, correct, or delete personal information. In CacheCase you can:' },
    {
      kind: 'list',
      items: [
        'Download a copy of your data (see section 8)',
        'Correct or update your profile, collections, and items',
        'Delete content you have posted',
        'Make collections and items private',
        'Block other collectors',
        'Choose whether to provide an optional profile location',
        'Delete your account (see section 9)',
      ],
    },
    {
      kind: 'paragraph',
      text: 'You can contact info@cachecase.com with questions or requests concerning your personal information, including requests to exercise rights available to you under applicable law.',
    },
    {
      kind: 'paragraph',
      text: 'We may verify your identity before completing certain requests to protect your account and information.',
    },

    { kind: 'heading', text: '8. Downloading Your Data' },
    {
      kind: 'paragraph',
      text: 'You can download a copy of your data in the app under Dashboard → Account & Security → Download My Data.',
    },
    {
      kind: 'paragraph',
      text: 'The download includes your account and profile details, your collections, items, and their photos, your Grails, posts, and comments, the messages you sent and photos you attached to them, a list of your conversations, your notifications, your followers and the collectors you follow, your likes, saved content, ratings, and tags, any waitlist record linked to your account, and your policy agreements.',
    },
    {
      kind: 'paragraph',
      text: 'Messages that other collectors sent you, and other collectors’ content, are not included. A download is available for 7 days.',
    },

    { kind: 'heading', text: '9. Deleting Your Account' },
    {
      kind: 'paragraph',
      text: 'You can delete your account in the app under Dashboard → Account & Security → Delete Account. You can choose to have your account hidden immediately and deleted after 14 days, during which you can cancel by signing in, or, where offered in the app, to delete it permanently right away. Once permanent deletion begins, it cannot be cancelled or undone.',
    },
    {
      kind: 'paragraph',
      text: 'Permanent deletion removes your account and sign-in details; your profile; your collections, items, and the photos you uploaded; your Grails, posts, comments, likes, saved content, follows, tags, and notifications; the messages you sent and their attachments; your policy agreement records; any waitlist record linked to your account; and any Download My Data archives. Copies of your items’ photos and details included in other collectors’ posts are also removed.',
    },
    { kind: 'paragraph', text: 'Some information remains after deletion, as described in section 6:' },
    {
      kind: 'list',
      items: [
        'Messages other collectors sent in conversations with you remain with them',
        'Reports and moderation records, with the link to your account removed (report evidence may still contain reported content)',
        'Information under a legal hold, or relating to child-safety matters',
        'A protected fingerprint of your username, for 90 days',
        'A technical record of the deletion, for 30 days',
        'Information in backups and recovery copies made before your account was deleted, until those copies are deleted',
      ],
    },
    {
      kind: 'paragraph',
      text: 'Deleting your account does not immediately remove your information from existing backups and recovery copies.',
    },
    {
      kind: 'paragraph',
      text: 'Permanent deletion usually finishes within minutes but can take longer. Your account stays hidden until it is finished.',
    },
    {
      kind: 'paragraph',
      text: 'Users may also contact info@cachecase.com with questions or concerns regarding account or data deletion.',
    },

    { kind: 'heading', text: "10. Children's Privacy" },
    { kind: 'paragraph', text: 'CacheCase is intended for users age 18 and older and is not directed toward minors.' },
    {
      kind: 'paragraph',
      text: 'We do not knowingly permit users under 18 to register for CacheCase or knowingly collect their personal information through an account.',
    },
    {
      kind: 'paragraph',
      text: 'If we learn that an account belongs to someone under 18, we will take steps to restrict or remove the account and handle the associated information in accordance with applicable law.',
    },
    {
      kind: 'paragraph',
      text: "Parents or guardians may contact info@cachecase.com regarding concerns about a minor's information.",
    },

    { kind: 'heading', text: '11. International Data Processing' },
    { kind: 'paragraph', text: 'CacheCase is operated from the United States.' },
    {
      kind: 'paragraph',
      text: 'CacheCase app data is stored in the United States. Information may also be processed in other locations where our service providers maintain infrastructure.',
    },
    {
      kind: 'paragraph',
      text: 'Where required by applicable law, we will use appropriate safeguards for international transfers of personal information.',
    },

    { kind: 'heading', text: '12. Changes to This Privacy Policy' },
    { kind: 'paragraph', text: 'We may update this Privacy Policy as our Services, technology, or legal obligations change.' },
    {
      kind: 'paragraph',
      text: 'When changes occur, we will update the dates at the beginning of this policy and provide additional notice when required by applicable law. When the changes are significant, we may ask you to review and acknowledge the updated policy in the app before you continue using CacheCase.',
    },
    {
      kind: 'paragraph',
      text: 'Continued use of the Services following an update does not eliminate any rights or consent requirements provided by applicable law.',
    },

    { kind: 'heading', text: '13. Contact Information' },
    {
      kind: 'paragraph',
      text: 'For questions about this Privacy Policy, personal information, or privacy-related requests, please contact:',
    },
    { kind: 'paragraph', text: 'CacheCase', strong: true },
    { kind: 'paragraph', text: 'Operated by Emilio Gonzales and Thomas Viskovich' },
    { kind: 'paragraph', text: 'Email: info@cachecase.com' },
    { kind: 'paragraph', text: 'Website: https://cachecase.com' },
    { kind: 'paragraph', text: 'Support: https://cachecase.com/contact' },
  ],
};

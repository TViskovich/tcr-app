import { CACHECASE_PRIVACY_POLICY_URL } from '../cachecase-website.ts';
import type { LegalDocument } from './types.ts';

// CacheCase Privacy Policy — verbatim from the revised review draft
// ("CacheCase_Privacy_Policy_Revised_FOR_REVIEW.pdf"). Do not edit the
// wording here; replace the whole document from the approved source.
//
// STATUS: DRAFT. This revision materially changes the policy published on
// November 11, 2026 (18+ eligibility in section 9, info@cachecase.com as the
// contact, Registry described as not yet available), but its header still
// reads "Effective Date: November 11, 2026". That date is reproduced exactly
// as written; it is NOT treated as this revision's effective date until the
// owners approve one. On publication: set status 'published' and version to
// the approved Effective Date (YYYY-MM-DD), together with the consent version
// in lib/legal-policies.ts and supabase/functions/_shared/legal-policies.ts.

export const PRIVACY_POLICY: LegalDocument = {
  id: 'privacy-policy',
  title: 'CacheCase Privacy Policy',
  status: 'draft',
  version: 'draft',
  url: CACHECASE_PRIVACY_POLICY_URL,
  dateLines: ['Effective Date: November 11, 2026'],
  blocks: [
    {
      kind: 'paragraph',
      text: 'CacheCase ("CacheCase," "we," "us," or "our") is a digital platform that allows collectors to organize, showcase, and share their collections and connect with other collectors.',
    },
    { kind: 'paragraph', text: 'CacheCase is operated by Emilio Gonzales and Thomas Viskovich.' },
    {
      kind: 'paragraph',
      text: 'This Privacy Policy describes how we collect, use, store, share, and protect information when you use the CacheCase mobile application, website, and related services (collectively, the "Services").',
    },

    { kind: 'heading', text: '1. Information We Collect' },
    { kind: 'subheading', text: 'Account and Profile Information' },
    { kind: 'paragraph', text: 'When you register for or use CacheCase, we may collect:' },
    {
      kind: 'list',
      items: [
        'Email address and authentication information',
        'Username and display name',
        'Profile pictures and biographies',
        'Website information you voluntarily provide',
        'Optional profile location',
        'Account identifiers and preferences',
      ],
    },
    { kind: 'paragraph', text: 'Authentication is managed through our authentication provider, Supabase.' },
    { kind: 'subheading', text: 'Optional Profile Location' },
    { kind: 'paragraph', text: 'Users may voluntarily enter a general location, such as a city or region, in their profile.' },
    {
      kind: 'paragraph',
      text: "Providing location information is entirely optional. CacheCase does not request GPS coordinates or automatically determine a user's precise geographic location through this feature.",
    },
    {
      kind: 'paragraph',
      text: "If provided, your profile location may be visible to other users according to your profile's visibility settings.",
    },
    { kind: 'subheading', text: 'Collections and User-Generated Content' },
    { kind: 'paragraph', text: 'We collect content that users choose to create, upload, or share through CacheCase, including:' },
    {
      kind: 'list',
      items: [
        'Collectible item information and photographs',
        'Collection names, descriptions, and organizational details',
        'Posts, comments, and replies',
        'Grails showcases and saved content',
        'Card registry information and associated records, if and when registry functionality is made available',
        'Other content users voluntarily submit',
      ],
    },
    { kind: 'paragraph', text: 'Content shared through public features may be visible to other CacheCase users or visitors.' },
    { kind: 'subheading', text: 'Social Interactions and Direct Messages' },
    {
      kind: 'paragraph',
      text: 'CacheCase provides social features, including user profiles, following, feeds, comments, and direct messaging.',
    },
    { kind: 'paragraph', text: 'To operate these features, we process information such as:' },
    {
      kind: 'list',
      items: [
        'User interactions and follows',
        'Posts, replies, and comments',
        'Direct message content',
        'Message participants and timestamps',
        'Related notifications',
      ],
    },
    {
      kind: 'paragraph',
      text: 'Direct messages are not displayed publicly. Authorized service providers or personnel may access information when reasonably necessary for service operation, security, troubleshooting, or enforcement of our policies, subject to appropriate access controls.',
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
      text: 'We do not currently use separate third-party analytics or crash-reporting platforms such as Firebase Analytics, Sentry, or PostHog.',
    },
    {
      kind: 'paragraph',
      text: 'Technical information processed automatically by our infrastructure providers may still be collected for service operation and security.',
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
        'Register, authenticate, and manage user accounts',
        'Store and organize collections and collectible items',
        'Display profiles, posts, showcases, and other content',
        'Enable social interactions and direct messaging',
        'Maintain card registry information if and when registry functionality is available',
        'Provide customer support',
        'Investigate reports and enforce community standards',
        'Detect fraud, abuse, and unauthorized access',
        'Maintain and improve application security and reliability',
        'Comply with applicable legal requirements',
      ],
    },
    {
      kind: 'paragraph',
      text: 'We do not currently use collected personal information for third-party advertising or cross-app advertising tracking.',
    },

    { kind: 'heading', text: '3. Public Content and Profile Visibility' },
    {
      kind: 'paragraph',
      text: 'Certain information shared through CacheCase may be publicly accessible, including usernames, profile information, posts, comments, and collections made available through public features.',
    },
    { kind: 'paragraph', text: 'Users should avoid publishing sensitive personal information through public portions of the Services.' },
    {
      kind: 'paragraph',
      text: 'Information entered into an optional public profile field, including general location information, may be visible to others.',
    },
    { kind: 'paragraph', text: 'The availability of privacy controls depends on the features implemented in the current version of CacheCase.' },

    { kind: 'heading', text: '4. Third-Party Services and Information Sharing' },
    { kind: 'paragraph', text: 'CacheCase uses Supabase to support core application functionality, including:' },
    { kind: 'list', items: ['Account authentication', 'Database storage', 'Image and file storage', 'Application backend services'] },
    { kind: 'paragraph', text: 'Supabase processes information as necessary to provide these services.' },
    { kind: 'paragraph', text: 'We may share or disclose information:' },
    {
      kind: 'list',
      items: [
        'With service providers operating on our behalf',
        'With other users when you choose to share content or communicate with them',
        'When required by applicable law or valid legal process',
        'To investigate fraud, abuse, security incidents, or violations of our policies',
        'In connection with a merger, acquisition, business restructuring, or transfer of assets, subject to applicable law',
      ],
    },
    { kind: 'paragraph', text: 'We do not sell personal information to data brokers or advertisers.' },

    { kind: 'heading', text: '5. Data Storage and Security' },
    { kind: 'paragraph', text: 'CacheCase uses technical and organizational safeguards designed to protect personal information.' },
    { kind: 'paragraph', text: 'These may include:' },
    {
      kind: 'list',
      items: [
        'Authentication and authorization controls',
        'Restricted access to stored information',
        'Secure network communications',
        'Database access policies',
        'Controlled access to stored images and files',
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
      text: 'We retain personal information and user-generated content for as long as reasonably necessary to provide our Services and fulfill legitimate operational and legal purposes.',
    },
    { kind: 'paragraph', text: 'When information is deleted, we take reasonable steps to remove applicable records from active systems.' },
    {
      kind: 'paragraph',
      text: 'Some information may remain temporarily in backups or be retained when necessary to meet legal obligations, investigate security incidents, resolve disputes, or enforce agreements.',
    },
    {
      kind: 'paragraph',
      text: 'Retention periods may vary depending on the type of information and the circumstances of deletion.',
    },

    { kind: 'heading', text: '7. Your Privacy Rights and Choices' },
    { kind: 'paragraph', text: 'Depending on your location and applicable law, you may have rights to:' },
    {
      kind: 'list',
      items: [
        'Access personal information associated with your account',
        'Correct or update account information',
        'Delete certain content and personal information',
        'Request deletion of your account',
        'Manage information included in your profile',
        'Choose whether to provide an optional profile location',
        'Exercise other privacy rights available under applicable law',
      ],
    },
    {
      kind: 'paragraph',
      text: 'You can contact info@cachecase.com with questions or requests concerning your personal information.',
    },
    {
      kind: 'paragraph',
      text: 'We may verify your identity before completing certain requests to protect your account and information.',
    },

    { kind: 'heading', text: '8. Account and Data Deletion' },
    { kind: 'paragraph', text: 'CacheCase provides in-app options for users to delete their accounts and associated data.' },
    { kind: 'paragraph', text: 'Users may access the available deletion options through their account settings.' },
    {
      kind: 'paragraph',
      text: 'When a user requests account or data deletion, CacheCase processes the request according to the selected option. Applicable information is removed from active systems, subject to technical limitations and legal retention requirements.',
    },
    {
      kind: 'paragraph',
      text: 'Certain information may remain temporarily in backups or be retained where required or permitted by law.',
    },
    {
      kind: 'paragraph',
      text: 'Users may also contact info@cachecase.com with questions or concerns regarding account or data deletion.',
    },

    { kind: 'heading', text: "9. Children's Privacy" },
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

    { kind: 'heading', text: '10. International Data Processing' },
    { kind: 'paragraph', text: 'CacheCase is operated from the United States.' },
    {
      kind: 'paragraph',
      text: 'Information may be stored or processed in the United States or other locations where our service providers maintain infrastructure.',
    },
    {
      kind: 'paragraph',
      text: 'Where required by applicable law, we will use appropriate safeguards for international transfers of personal information.',
    },

    { kind: 'heading', text: '11. Changes to This Privacy Policy' },
    { kind: 'paragraph', text: 'We may update this Privacy Policy as our Services, technology, or legal obligations change.' },
    {
      kind: 'paragraph',
      text: 'When changes occur, we will update the effective date displayed at the beginning of this policy and provide additional notice when required by applicable law.',
    },
    {
      kind: 'paragraph',
      text: 'Continued use of the Services following an update does not eliminate any rights or consent requirements provided by applicable law.',
    },

    { kind: 'heading', text: '12. Contact Information' },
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

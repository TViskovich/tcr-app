import { CACHECASE_COMMUNITY_GUIDELINES_URL } from '../cachecase-website.ts';
import type { LegalDocument } from './types.ts';

// CacheCase Community Guidelines — published, effective December 4, 2026 (approved by the owners; not reviewed by an attorney).
//
// Revised from the review draft ("CacheCase_Community_Guidelines_Revised_FOR_REVIEW.pdf").
// Open items for the owners are in docs/launch/legal-policy-review-items.md.
//
// STATUS: DRAFT. Its dates are assigned on the day it is published. Until the
// owners approve it: status 'draft', version 'draft'. On publication: replace
// the date lines with the real dates, set status 'published' and version to
// the Effective Date (YYYY-MM-DD) — together with the consent versions in
// lib/legal-policies.ts and supabase/functions/_shared/legal-policies.ts.

export const COMMUNITY_GUIDELINES: LegalDocument = {
  id: 'community-guidelines',
  title: 'CacheCase Community Guidelines',
  status: 'published',
  version: '2026-12-04',
  url: CACHECASE_COMMUNITY_GUIDELINES_URL,
  dateLines: ['Effective Date: December 4, 2026', 'Last Updated: December 4, 2026'],
  blocks: [
    { kind: 'heading', text: 'Welcome to CacheCase' },
    {
      kind: 'paragraph',
      text: "CacheCase was created to give collectors a place to organize, showcase, and share the items they're passionate about.",
    },
    {
      kind: 'paragraph',
      text: 'Whether you collect sports cards, Pokémon cards, trading cards, comics, sneakers, memorabilia, or other collectibles, CacheCase is a place to enjoy collecting and connect with people who share your interests.',
    },
    { kind: 'paragraph', text: 'We want CacheCase to be a community built around three principles:' },
    { kind: 'paragraph', strong: true, text: 'Respect the collector. Respect the collection. Respect the community.' },
    {
      kind: 'paragraph',
      text: 'These Community Guidelines apply to all CacheCase users and all content and activity on the platform, including profiles, collections, photographs, posts, comments, and direct messages.',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase is operated by Emilio Gonzales and Thomas Viskovich and is currently an invite-only beta. These Guidelines are part of our Terms of Service. By using CacheCase, you agree to follow these Guidelines and our Terms of Service.',
    },
    {
      kind: 'paragraph',
      strong: true,
      text: 'You must be at least 18 years old to use CacheCase, even if you receive an invitation.',
    },

    { kind: 'heading', text: '1. Treat Other Collectors With Respect' },
    {
      kind: 'paragraph',
      text: 'Collecting is personal. Different collectors have different interests, budgets, preferences, and opinions.',
    },
    {
      kind: 'paragraph',
      text: 'Healthy debates about card values, grading companies, collectible rarity, and collecting strategies are welcome.',
    },
    { kind: 'paragraph', text: 'Personal attacks are not.' },
    { kind: 'paragraph', text: 'The following behavior is prohibited:' },
    {
      kind: 'list',
      items: [
        'Harassment, bullying, or intimidation.',
        'Threats of physical harm.',
        'Hate speech or attacks targeting protected characteristics.',
        'Repeated unwanted contact.',
        'Stalking or targeted harassment.',
        'Encouraging others to harass a collector.',
        'Mocking, humiliating, or deliberately targeting another user.',
        'Evading blocks or suspensions to continue contacting someone.',
      ],
    },
    { kind: 'paragraph', text: 'Disagree about the collectible, not the person collecting it.' },

    { kind: 'heading', text: '2. Be Honest About Your Collectibles' },
    { kind: 'paragraph', text: 'CacheCase is built around the excitement of collecting and sharing.' },
    { kind: 'paragraph', text: 'Collectors must represent their items truthfully.' },
    { kind: 'paragraph', text: 'You may not:' },
    {
      kind: 'list',
      items: [
        'Deliberately present counterfeit items as authentic.',
        "Misrepresent a card's grade, condition, certification, or provenance.",
        'Falsely claim ownership of collectibles.',
        'Use stolen photographs to falsely represent items as your own.',
        'Fabricate transactions or collector endorsements.',
        'Impersonate grading companies, manufacturers, or established collectors.',
        'Falsely suggest that CacheCase has authenticated or certified an item.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'You may share photographs of items you admire or discuss items you do not own, provided you have appropriate rights to the content and do not misrepresent ownership.',
    },
    { kind: 'paragraph', strong: true, text: 'A collectible appearing on CacheCase is not proof of authenticity or ownership.' },

    { kind: 'heading', text: '3. Respect Intellectual-Property Rights' },
    {
      kind: 'paragraph',
      text: 'Collectors often share products that feature artwork, trademarks, photographs, and licensed characters.',
    },
    {
      kind: 'paragraph',
      text: 'Please respect the rights of creators, manufacturers, artists, photographers, and other rights holders.',
    },
    { kind: 'paragraph', text: 'Do not upload content you do not have the right or permission to use.' },
    { kind: 'paragraph', text: 'Prohibited behavior includes:' },
    {
      kind: 'list',
      items: [
        "Uploading another collector's photographs without authorization.",
        "Claiming another person's work as your own.",
        'Selling or distributing unauthorized reproductions through the platform.',
        "Using another organization's identity or branding to impersonate it.",
        'Repeatedly uploading material after receiving an infringement notice.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'When discussing or displaying collectibles containing third-party intellectual property, do not falsely imply endorsement or affiliation.',
    },
    {
      kind: 'paragraph',
      text: 'Rights holders can report infringement by emailing info@cachecase.com. Section 11 of our Terms of Service explains what a copyright notice should include and how a counter-notice works.',
    },

    { kind: 'heading', text: '4. Keep CacheCase Safe for Everyone' },
    { kind: 'paragraph', text: 'CacheCase does not permit content or conduct involving:' },
    {
      kind: 'list',
      items: [
        'Child sexual abuse or exploitation.',
        'Grooming, sexual solicitation, or exploitation of minors.',
        'Nonconsensual intimate images.',
        'Pornographic or explicitly sexual content.',
        'Credible threats of violence.',
        'Graphic violence intended to shock or intimidate.',
        'Promotion of terrorism or violent extremism.',
        'Human trafficking or exploitation.',
        'Instructions encouraging serious illegal harm.',
      ],
    },
    { kind: 'paragraph', strong: true, text: 'CacheCase has zero tolerance for child sexual exploitation and abuse.' },
    {
      kind: 'paragraph',
      text: 'Serious violations may result in immediate content restrictions, permanent loss of account access, preservation of relevant evidence where lawful, and reports to appropriate authorities as required by law.',
    },
    {
      kind: 'paragraph',
      text: 'Do not share suspected child sexual abuse material with other users or send it as an attachment to CacheCase support. Use the in-app reporting function or contact the appropriate authorities.',
    },

    { kind: 'heading', text: '5. No Scams, Fraud, or Deceptive Activity' },
    { kind: 'paragraph', text: 'Trust matters in the collecting community.' },
    { kind: 'paragraph', text: 'You may not use CacheCase to deceive or exploit other collectors.' },
    { kind: 'paragraph', text: 'Prohibited behavior includes:' },
    {
      kind: 'list',
      items: [
        'Fake giveaways or prize claims.',
        'Fraudulent collectible listings or misrepresentations.',
        'Phishing and requests for login credentials.',
        'Impersonating customer support, platform administrators, or other collectors.',
        'Promoting known counterfeit goods as authentic.',
        'Deceptive payment requests, or requests for payment for items you do not have or do not intend to send.',
        'Attempts to obtain private information through fraud.',
        'Using CacheCase messages to coordinate scams.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'CacheCase does not currently provide a guaranteed marketplace, escrow service, payment protection service, or independent authentication service.',
    },
    {
      kind: 'paragraph',
      text: 'Any transactions arranged outside CacheCase are undertaken independently, and users should use appropriate precautions.',
    },

    { kind: 'heading', text: '6. Respect Privacy and Personal Boundaries' },
    { kind: 'paragraph', text: "Do not publish or share another person's personal information without appropriate authorization." },
    { kind: 'paragraph', text: 'This includes:' },
    {
      kind: 'list',
      items: [
        'Home addresses.',
        'Private phone numbers or email addresses.',
        'Financial information.',
        'Identification documents.',
        'Private conversations or screenshots shared without authorization.',
        'Personal details intended to expose or endanger another person.',
      ],
    },
    { kind: 'paragraph', text: 'Do not pressure another user to share private information, photographs, or contact details.' },
    { kind: 'paragraph', text: 'If someone blocks you, respect that decision.' },
    { kind: 'paragraph', text: 'Creating additional accounts to contact someone who has blocked you is prohibited.' },

    { kind: 'heading', text: '7. Use Direct Messages Responsibly' },
    { kind: 'paragraph', text: 'Direct messaging is intended to help collectors communicate appropriately.' },
    { kind: 'paragraph', text: 'Direct messages are subject to the same Community Guidelines as public posts.' },
    { kind: 'paragraph', text: 'You may not use messages to:' },
    {
      kind: 'list',
      items: [
        'Harass or threaten other users.',
        'Send unsolicited explicit images.',
        'Repeatedly contact someone after they ask you to stop.',
        'Send scams, phishing links, or fraudulent offers.',
        'Promote illegal activities.',
        'Bypass a content restriction or account suspension.',
        'Pressure other collectors into transactions or sharing personal information.',
      ],
    },
    { kind: 'paragraph', text: 'Users should report abusive messages and block accounts engaging in unwanted behavior.' },

    { kind: 'heading', text: '8. No Spam or Platform Manipulation' },
    { kind: 'paragraph', text: 'CacheCase is for genuine collecting activity.' },
    { kind: 'paragraph', text: 'Do not:' },
    {
      kind: 'list',
      items: [
        'Post the same unwanted content repeatedly.',
        'Send mass unsolicited messages.',
        'Operate automated spam accounts.',
        'Artificially manipulate engagement metrics.',
        'Coordinate fake likes, follows, or comments.',
        'Abuse reporting tools to target another collector.',
        'Attempt to overload, disrupt, or exploit CacheCase infrastructure.',
        'Create replacement accounts to circumvent moderation actions.',
      ],
    },
    { kind: 'paragraph', text: 'Legitimate collector discussions, recommendations, and collection showcases are welcome.' },
    { kind: 'paragraph', text: 'Excessive, deceptive, or unsolicited promotion may be restricted.' },

    { kind: 'heading', text: '9. Keep Collections and Posts Appropriate' },
    {
      kind: 'paragraph',
      text: 'Your profile, collection images, item descriptions, posts, comments, and other shared content must follow these Guidelines.',
    },
    { kind: 'paragraph', text: 'This applies even when the content appears in a collection rather than a traditional social post.' },
    { kind: 'paragraph', text: 'Examples of violations include:' },
    {
      kind: 'list',
      items: [
        'Hiding prohibited material inside a collection image.',
        'Posting hateful messages as collectible descriptions.',
        'Using profile images or bios to harass someone.',
        'Uploading unrelated explicit or violent material.',
        'Using collection folders to distribute spam or malicious links.',
      ],
    },
    {
      kind: 'paragraph',
      text: 'CacheCase may restrict an individual image, post, comment, profile field, or other piece of content without necessarily removing an entire collection or account.',
    },

    { kind: 'heading', text: '10. Reporting Violations' },
    {
      kind: 'paragraph',
      text: "If you encounter content or behavior that violates these Guidelines, use CacheCase's available reporting controls.",
    },
    {
      kind: 'paragraph',
      text: 'You can report supported content types, including posts, comments, messages, profiles, collection items, and folders.',
    },
    { kind: 'paragraph', text: 'When submitting a report:' },
    {
      kind: 'list',
      items: [
        'Select the most appropriate reporting reason.',
        'Explain the issue accurately.',
        'Provide relevant context when available.',
        'Do not submit knowingly false or malicious reports.',
      ],
    },
    { kind: 'paragraph', text: 'Reports are reviewed by CacheCase administrators.' },
    { kind: 'paragraph', text: 'A report does not automatically mean the reported user violated a rule.' },
    {
      kind: 'paragraph',
      text: 'We cannot promise that every report will be reviewed within a particular time, or that we will be able to tell you the outcome of a report.',
    },
    { kind: 'paragraph', text: 'For safety concerns or additional help, contact:' },
    { kind: 'paragraph', strong: true, text: 'info@cachecase.com' },
    {
      kind: 'paragraph',
      text: 'If someone is in immediate danger, contact local emergency services rather than relying solely on an in-app report.',
    },

    { kind: 'heading', text: '11. Blocking Other Collectors' },
    { kind: 'paragraph', text: "You can use CacheCase's blocking controls to limit interactions with another collector." },
    {
      kind: 'paragraph',
      text: "Blocking is appropriate when you want to stop unwanted interactions, even when the other person's behavior does not necessarily violate these Guidelines.",
    },
    { kind: 'paragraph', text: "Do not evade another user's block using another account." },
    { kind: 'paragraph', text: 'Blocking someone does not itself establish that they violated a rule.' },

    { kind: 'heading', text: '12. Moderation Actions' },
    { kind: 'paragraph', text: 'CacheCase may take action when content or behavior violates these Guidelines.' },
    { kind: 'paragraph', text: 'Depending on the circumstances, actions may include:' },
    {
      kind: 'paragraph',
      lead: 'Content restriction:',
      text: 'A specific post, comment, image, collection item, or profile field may be hidden, cleared, or removed from normal access.',
    },
    { kind: 'paragraph', lead: 'Account restrictions:', text: 'An account may lose access to certain functionality.' },
    { kind: 'paragraph', lead: 'Temporary suspension:', text: 'An account may be suspended for a defined period.' },
    {
      kind: 'paragraph',
      lead: 'Indefinite suspension:',
      text: 'Serious or repeated misconduct may result in suspension without a predetermined end date.',
    },
    {
      kind: 'paragraph',
      lead: 'Additional review:',
      text: 'Sensitive or serious cases may require review by more than one administrator.',
    },
    {
      kind: 'paragraph',
      text: 'Moderation decisions may consider severity, context, prior conduct, recurrence, and risk to others.',
    },
    { kind: 'paragraph', text: 'CacheCase may take immediate protective action when a credible safety concern exists.' },
    { kind: 'paragraph', text: 'We may preserve relevant evidence and audit records where legally permitted or required.' },

    { kind: 'heading', text: '13. Child-Safety Enforcement' },
    { kind: 'paragraph', text: 'Child-safety reports receive heightened protection and review.' },
    { kind: 'paragraph', text: 'CacheCase may restrict access to reported material while authorized administrators assess it.' },
    {
      kind: 'paragraph',
      text: 'Restoring certain child-safety-restricted content or lifting associated restrictions may require review by a separate administrator.',
    },
    { kind: 'paragraph', text: 'Relevant evidence may be preserved under applicable legal-hold and retention requirements.' },
    {
      kind: 'paragraph',
      text: 'Where the law requires it, CacheCase will report child sexual exploitation to the appropriate authorities or designated reporting organizations.',
    },

    { kind: 'heading', text: '14. Appeals and Incorrect Decisions' },
    { kind: 'paragraph', text: 'We understand that context matters and moderation decisions can be disputed.' },
    {
      kind: 'paragraph',
      text: 'If you believe your content was restricted or your account was suspended incorrectly, email:',
    },
    { kind: 'paragraph', strong: true, text: 'info@cachecase.com' },
    { kind: 'paragraph', text: 'Use the subject line Moderation Appeal.' },
    {
      kind: 'paragraph',
      text: 'Include your CacheCase username, a description of the decision, and why you believe it should be reconsidered.',
    },
    { kind: 'paragraph', text: 'Do not include passwords, sensitive identity documents, or prohibited media.' },
    {
      kind: 'paragraph',
      text: 'An authorized administrator may review the available information and determine whether a restriction should remain, be modified, or be reversed.',
    },
    {
      kind: 'paragraph',
      text: 'Some actions require additional review or cannot be reversed immediately because of legal or safety obligations.',
    },
    { kind: 'paragraph', text: 'Submitting an appeal does not guarantee that a decision will be changed.' },

    { kind: 'heading', text: '15. Serious and Repeated Violations' },
    { kind: 'paragraph', text: 'Serious or repeated violations may result in longer restrictions or indefinite suspension.' },
    {
      kind: 'paragraph',
      text: 'Accounts that belong to someone under 18 may be restricted or removed, because CacheCase is only for adults.',
    },
    {
      kind: 'paragraph',
      text: 'Particularly serious behavior—including child exploitation, credible threats, serious fraud, and deliberate attempts to evade security controls—may warrant immediate action.',
    },
    {
      kind: 'paragraph',
      text: 'CacheCase may cooperate with lawful requests and make required reports to appropriate authorities.',
    },

    { kind: 'heading', text: '16. Changes to These Guidelines' },
    {
      kind: 'paragraph',
      text: 'As CacheCase grows, these Guidelines may be updated to address new features, safety concerns, and community needs.',
    },
    { kind: 'paragraph', text: 'The latest version will be available at:' },
    { kind: 'paragraph', strong: true, text: 'https://cachecase.com/community-guidelines' },
    { kind: 'paragraph', text: 'When appropriate or legally required, we will provide notice of material changes.' },
    {
      kind: 'paragraph',
      text: 'We may ask you to review and accept updated Guidelines in the app before you continue using CacheCase.',
    },

    { kind: 'heading', text: '17. Contact CacheCase' },
    { kind: 'paragraph', text: 'For community concerns, moderation questions, or appeals:' },
    { kind: 'paragraph', strong: true, text: 'info@cachecase.com' },
    { kind: 'paragraph', text: 'Website: https://cachecase.com' },
    {
      kind: 'paragraph',
      strong: true,
      text: 'Our goal is simple: make CacheCase a place where collectors can proudly share their collections, discover new interests, and enjoy the hobby without harassment, fraud, or abuse.',
    },
  ],
};

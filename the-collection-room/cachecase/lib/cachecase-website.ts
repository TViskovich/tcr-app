// CacheCase's public website pages that the app links to. One place for
// every cachecase.com page URL, so a link is never duplicated across
// screens. Pure (no React Native imports) so it is unit tested:
//   node --test lib/cachecase-website.test.ts
//
// Pages open in the in-app browser (expo-web-browser), the same convention
// as the Dashboard's Support links: the collector stays signed in to the
// app, and the browser's Done button returns them to the screen they left.
// (The support email address lives in lib/support-contact.ts.)

export const CACHECASE_WEBSITE_ORIGIN = 'https://cachecase.com';

// Dashboard → How CacheCase Works.
export const CACHECASE_FEATURES_URL = `${CACHECASE_WEBSITE_ORIGIN}/features`;

// Dashboard → Legal & Policies (app/account/legal.tsx), and the Terms /
// Privacy links on Create Account (app/(auth)/sign-up.tsx). The documents
// live only on the website; the app links to them and never copies them.
export const CACHECASE_PRIVACY_POLICY_URL = `${CACHECASE_WEBSITE_ORIGIN}/privacy-policy`;
export const CACHECASE_TERMS_OF_SERVICE_URL = `${CACHECASE_WEBSITE_ORIGIN}/terms-of-service`;
export const CACHECASE_COMMUNITY_GUIDELINES_URL = `${CACHECASE_WEBSITE_ORIGIN}/community-guidelines`;
export const CACHECASE_CONTACT_URL = `${CACHECASE_WEBSITE_ORIGIN}/contact`;

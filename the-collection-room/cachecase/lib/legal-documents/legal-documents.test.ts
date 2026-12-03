/// <reference types="node" />
// Unit tests for the bundled legal documents (lib/legal-documents) and the
// in-app policy reader. Run: node --test lib/legal-documents/legal-documents.test.ts
//
// That the bundled text matches the published cachecase.com pages word for
// word is checked against the live site by
//   node scripts/legal/check-published-policies.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CACHECASE_COMMUNITY_GUIDELINES_URL,
  CACHECASE_PRIVACY_POLICY_URL,
  CACHECASE_TERMS_OF_SERVICE_URL,
} from '../cachecase-website.ts';
import { POLICY_VERSIONS } from '../legal-policies.ts';
import {
  COMMUNITY_GUIDELINES,
  documentPlaceholders,
  documentText,
  LEGAL_DOCUMENTS,
  legalDocument,
  PRIVACY_POLICY,
  TERMS_OF_SERVICE,
} from './index.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const words = (d: typeof PRIVACY_POLICY) => documentText(d).join(' ').split(/\s+/).filter(Boolean).length;
const headings = (d: typeof PRIVACY_POLICY) => d.blocks.filter((b) => b.kind === 'heading').map((b) => b.text);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ── Completeness ───────────────────────────────────────────────────────────
// Word counts of the bundled drafts (revised from *_Revised_FOR_REVIEW.pdf; see
// docs/launch/legal-policy-review-items.md). A change here means the bundled
// text changed: review the change and update these together.
test('each document is complete: the source word count, nothing truncated', () => {
  assert.equal(words(PRIVACY_POLICY), 2967, 'Privacy Policy');
  assert.equal(words(TERMS_OF_SERVICE), 2767, 'Terms of Service');
  assert.equal(words(COMMUNITY_GUIDELINES), 1763, 'Community Guidelines');
});

test('every numbered section is present, in order', () => {
  const numbered = (d: typeof PRIVACY_POLICY) => headings(d).filter((h) => /^\d+\. /.test(h)).map((h) => Number(h.split('.')[0]));
  const seq = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  assert.deepEqual(numbered(PRIVACY_POLICY), seq(13));
  assert.deepEqual(numbered(TERMS_OF_SERVICE), seq(19));
  assert.deepEqual(numbered(COMMUNITY_GUIDELINES), seq(17));
});

test('each document starts and ends with its source text', () => {
  const first = (d: typeof PRIVACY_POLICY) => documentText(d)[0];
  const last = (d: typeof PRIVACY_POLICY) => documentText(d).at(-1);
  assert.equal(first(PRIVACY_POLICY), 'CacheCase Privacy Policy');
  assert.equal(last(PRIVACY_POLICY), 'Support: https://cachecase.com/contact');
  assert.equal(first(TERMS_OF_SERVICE), 'CacheCase Terms of Service');
  assert.match(last(TERMS_OF_SERVICE)!, /^By creating a CacheCase account and accepting these Terms/);
  assert.equal(first(COMMUNITY_GUIDELINES), 'CacheCase Community Guidelines');
  assert.match(last(COMMUNITY_GUIDELINES)!, /without harassment, fraud, or abuse\.$/);
});

test('no block is empty', () => {
  for (const d of Object.values(LEGAL_DOCUMENTS)) {
    for (const b of d.blocks) {
      if (b.kind === 'list') assert.ok(b.items.length > 0 && b.items.every((i) => i.trim()), `${d.id}: empty list item`);
      else assert.ok(b.text.trim(), `${d.id}: empty ${b.kind}`);
    }
  }
});

// ── Versions and publication status ────────────────────────────────────────
test('the consent versions are the bundled documents’ versions', () => {
  assert.equal(POLICY_VERSIONS.privacyPolicy, PRIVACY_POLICY.version);
  assert.equal(POLICY_VERSIONS.termsOfService, TERMS_OF_SERVICE.version);
  assert.equal(POLICY_VERSIONS.communityGuidelines, COMMUNITY_GUIDELINES.version);
});

test('a published document has a real Effective Date that is its version, and no placeholders', () => {
  for (const d of Object.values(LEGAL_DOCUMENTS).filter((x) => x.status === 'published')) {
    assert.deepEqual(documentPlaceholders(d), [], `${d.id} still has placeholders`);
    const m = /^Effective Date: (\w+) (\d{1,2}), (\d{4})$/.exec(d.dateLines[0] ?? '');
    assert.ok(m, `${d.id}: no Effective Date line`);
    const iso = `${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    assert.equal(d.version, iso, `${d.id}: version must be its Effective Date`);
  }
});

test('every draft carries both date lines, unassigned (no invented dates)', () => {
  // The earlier published Privacy Policy was dated November 11, 2026; the
  // revision is material, so it gets a new date on the day it is published.
  for (const d of Object.values(LEGAL_DOCUMENTS)) {
    assert.deepEqual(d.dateLines, ['Effective Date: To be assigned upon publication', 'Last Updated: To be assigned upon publication'], d.id);
    assert.equal(d.status, 'draft', d.id);
    assert.equal(d.version, 'draft', d.id);
  }
  assert.doesNotMatch(documentText(PRIVACY_POLICY).join('\n'), /November 11, 2026/);
});

test('a document with placeholders is marked draft (never presented as final)', () => {
  for (const d of Object.values(LEGAL_DOCUMENTS)) {
    if (documentPlaceholders(d).length > 0) {
      assert.equal(d.status, 'draft', `${d.id} has placeholders but is marked ${d.status}`);
      assert.equal(d.version, 'draft', `${d.id} is a draft but has a dated version`);
    }
  }
});

test('the drafts’ outstanding placeholders are exactly the known ones', () => {
  assert.deepEqual(documentPlaceholders(TERMS_OF_SERVICE), ['To be assigned upon publication']);
  assert.deepEqual(documentPlaceholders(COMMUNITY_GUIDELINES), ['To be assigned upon publication']);
  assert.deepEqual(documentPlaceholders(PRIVACY_POLICY), ['To be assigned upon publication']);
});

test('placeholder detection catches every drafting form used so far', () => {
  const doc = (line: string) => ({ ...TERMS_OF_SERVICE, dateLines: [line], blocks: [] });
  for (const line of ['Effective Date: [DATE OF PUBLICATION]', 'Operated by: [LEGAL ENTITY NAME]', '[LEGAL REVIEW REQUIRED]',
    '[LEGAL REVIEW: confirm X]', 'Effective Date: To be assigned upon publication']) {
    assert.ok(documentPlaceholders(doc(line)).length === 1, line);
  }
  assert.deepEqual(documentPlaceholders(doc('Effective Date: November 11, 2026')), []);
});

test('confirmed policy decisions are reflected in all three documents', () => {
  const text = (d: typeof PRIVACY_POLICY) => documentText(d).join('\n');
  // 18+ eligibility.
  assert.match(text(TERMS_OF_SERVICE), /You must be at least 18 years old to create an account or use CacheCase\. This eligibility requirement applies even if you receive an invitation\./);
  assert.match(text(PRIVACY_POLICY), /CacheCase is intended for users age 18 and older and is not directed toward minors\./);
  assert.doesNotMatch(text(PRIVACY_POLICY), /under 13/);
  assert.doesNotMatch(text(TERMS_OF_SERVICE), /Proposed launch policy/);
  assert.match(text(COMMUNITY_GUIDELINES), /You must be at least 18 years old to use CacheCase/);
  // Drafting instructions and claims we cannot back are gone.
  const all = Object.values(LEGAL_DOCUMENTS).map(text).join('\n');
  assert.doesNotMatch(all, /must be accurately described in the published Privacy Policy/);
  assert.doesNotMatch(all, /approved operating procedures/);
  assert.doesNotMatch(all, /officers|employees/i, 'two individual operators: no officers or employees');
  assert.doesNotMatch(all, /designated agent|registered agent/i, 'no DMCA agent has been registered');
  for (const line of all.split('\n').filter((l) => /end-to-end encrypted/.test(l))) {
    assert.match(line, /not end-to-end encrypted|Do not assume/, `encryption may only be disclaimed: ${line}`);
  }
  assert.match(text(TERMS_OF_SERVICE), /Do not assume CacheCase direct messages are end-to-end encrypted\./);
  // Governing law is the owners' proposal (subject to legal review).
  assert.match(text(TERMS_OF_SERVICE), /governed by the laws of the State of Nevada/);
  // Child-safety protections are kept.
  assert.match(text(TERMS_OF_SERVICE), /8\. Child Safety and Serious Violations/);
  assert.match(text(COMMUNITY_GUIDELINES), /CacheCase has zero tolerance for child sexual exploitation and abuse\./);
  // Operators: the two named individuals, consistently; no invented entity.
  for (const d of [PRIVACY_POLICY, TERMS_OF_SERVICE, COMMUNITY_GUIDELINES]) assert.match(text(d), /Emilio Gonzales and Thomas Viskovich/);
  assert.doesNotMatch(Object.values(LEGAL_DOCUMENTS).map(text).join('\n'), /\bLLC\b|\bInc\.|\[LEGAL (ENTITY )?NAME/);
  // One public contact address everywhere. The Privacy Policy also names the
  // (verified) authentication sender, and says it takes no replies.
  for (const d of Object.values(LEGAL_DOCUMENTS)) {
    const emails = [...new Set(text(d).match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [])].sort();
    assert.deepEqual(emails, d === PRIVACY_POLICY ? ['info@cachecase.com', 'no-reply@cachecase.com'] : ['info@cachecase.com'], d.id);
  }
  assert.match(text(PRIVACY_POLICY), /sent from no-reply@cachecase\.com\. That address does not receive replies; please contact info@cachecase\.com instead\./);
  // Registry is not described as currently available.
  for (const d of Object.values(LEGAL_DOCUMENTS)) {
    for (const line of documentText(d).filter((l) => /registry/i.test(l))) {
      assert.match(line, /not available during the beta|if and when registry functionality is (made )?available/, `${d.id}: ${line}`);
    }
  }
});

// TestFlight feedback: the deployed testflight-feedback-webhook (v10) fetches
// each screenshot or crash feedback submission from App Store Connect and
// posts it to a Slack incoming webhook. It forwards the tester's name (or
// email when no name), submission time, device model, iOS version, app
// version and build number, the written comment, screenshot links, and
// Apple's feedback ID. It stores nothing in CacheCase's database.
test('Privacy Policy discloses TestFlight feedback forwarding to Slack, as the webhook does it', () => {
  const privacy = documentText(PRIVACY_POLICY).join('\n');
  const all = Object.values(LEGAL_DOCUMENTS).map((d) => documentText(d).join('\n')).join('\n');
  const forwarding = privacy.split('\n').find((p) => p.startsWith('When you submit feedback through TestFlight')) ?? '';
  // Owner-confirmed (2026-12): a private channel that only authorized people can access.
  assert.match(forwarding, /automatically forwarded to a private channel in the CacheCase team’s workspace in Slack, a team messaging service\. Only people we authorize can access that channel\./);
  for (const what of [
    'your name as shown in TestFlight (or, if no name is available, your email address)',
    'when you submitted the feedback',
    'your device model and iOS version',
    'the CacheCase app version and build number',
    'your written feedback',
    'any screenshots you attached, shown in Slack through links provided by Apple',
    'Apple’s reference number for the feedback',
  ]) assert.ok(forwarding.includes(what), what);
  assert.match(forwarding, /We use this information to review beta feedback, troubleshoot problems, and improve CacheCase\./);
  assert.match(privacy, /Review TestFlight beta feedback, troubleshoot problems, and improve CacheCase\n/);
  assert.match(privacy, /Slack, a team messaging service, where our team receives and reviews feedback submitted through TestFlight\n/);
  // Retention: no period or deletion is claimed for Slack, and account deletion doesn't reach it.
  assert.match(privacy, /TestFlight feedback: feedback forwarded to our Slack workspace is kept there; we have not yet set a fixed retention period for it/);
  assert.match(privacy, /deleting your account does not delete it\./);
  assert.doesNotMatch(all, /Slack[^.\n]*(deleted|removed|expires?)[^.\n]*(after|within) \d+/i, 'no unverified Slack deletion period');
  assert.doesNotMatch(all, /Slack[^.\n]*(does not|doesn’t|never) (store|keep|retain)/i, 'no claim that Slack stores nothing');
  assert.doesNotMatch(all, /Slack[^.\n]*(encrypt|end-to-end)/i, 'no unconfirmed Slack security claim');
});

test('Privacy Policy: app data is stored with Supabase in the US; other providers may process elsewhere', () => {
  const privacy = documentText(PRIVACY_POLICY).join('\n');
  assert.match(privacy, /CacheCase stores its app data, including accounts, content, messages, and files, with Supabase in the United States\. The other service providers described in section 4 process the information they handle on their own systems, which may be located elsewhere\./);
  assert.match(privacy, /CacheCase app data is stored in the United States\. Information may also be processed in other locations where our service providers maintain infrastructure\./);
  assert.doesNotMatch(privacy, /CacheCase stores its data with Supabase/, 'no claim that all data is with Supabase');
  assert.doesNotMatch(privacy, /Information is stored and processed in the United States/, 'not all processing is in the US');
});

// Operational facts verified by the owners (2026-11-27; see
// docs/launch/legal-policy-review-items.md §3): auth emails go through Resend
// via Supabase custom SMTP; Framer analytics are on, with no custom scripts;
// recovery copies have no enforced expiry; deletion doesn't purge backups.
test('Privacy Policy discloses email delivery, website analytics and backup retention accurately', () => {
  const privacy = documentText(PRIVACY_POLICY).join('\n');
  const all = Object.values(LEGAL_DOCUMENTS).map((d) => documentText(d).join('\n')).join('\n');
  // Email: Resend delivers authentication emails; Supabase is not said to send them.
  assert.match(privacy, /Resend, which delivers our emails: account emails from our authentication system, such as password-reset codes/);
  assert.match(privacy, /Supabase, which provides account authentication, our database, file storage, and server functions\n/);
  assert.doesNotMatch(privacy, /Supabase[^\n]*sends account emails/);
  // Website analytics: Framer's built-in analytics disclosed, with what they report.
  assert.match(privacy, /Website Visits\n/);
  for (const what of ['pages viewed', 'visitor counts', 'referred', 'device categories', 'approximate geographic location']) {
    assert.match(privacy, new RegExp(`Framer’s built-in website analytics[^\\n]*${what}`), what);
  }
  assert.match(privacy, /We have not added any other tracking scripts to the website\./);
  assert.match(privacy, /The CacheCase app does not currently use third-party analytics/);
  assert.doesNotMatch(privacy, /We do not currently use separate third-party analytics/, 'the website does use analytics');
  // No unsupported claims that cookies or IP addresses are not collected.
  assert.doesNotMatch(all, /\b(no|not use|never use|without)( any)? cookies\b|cookie-?less|cookieless/i);
  assert.doesNotMatch(all, /(do not|don’t|don't|never) (collect|store|log|record)[^.\n]*IP address/i);
  assert.doesNotMatch(all, /IP addresses? (are|is) (not|never)/i);
  // Backups: no automatic expiry is claimed, and deletion does not purge them.
  assert.match(privacy, /Our recovery copies do not currently expire or get deleted automatically, and we have not yet set a fixed retention period for them/);
  assert.match(privacy, /Deleting your account does not immediately remove your information from existing backups and recovery copies\./);
  assert.doesNotMatch(all, /(backups?|recovery cop(y|ies))[^\n]*until they expire/i, 'recovery copies have no enforced expiry');
  // Terms §10 says the same as Privacy §§6 and 9, and points there for details.
  const terms = documentText(TERMS_OF_SERVICE).join('\n');
  assert.match(terms, /Information in backups and recovery copies made before your account was deleted\. Our recovery copies currently have no fixed or automatically enforced expiration period, and deleting your account does not immediately remove information from them\./);
  assert.match(terms, /Our Privacy Policy describes these records and how long they are kept\./);
  assert.doesNotMatch(all, /(backups?|recovery cop(y|ies))[^.\n]*(deleted|expire|kept)[^.\n]*(after|for|within) (30|thirty) days/i, 'no 30-day backup deletion is enforced');
});

// Release gates, reported as TODO until the documents are finalized.
test('the Privacy Policy revision is published (approved Effective Date)',
  { todo: 'approve and publish the revised Privacy Policy, then set its version to the approved Effective Date' }, () => {
    assert.equal(PRIVACY_POLICY.status, 'published');
  });
test('the Terms of Service is published (dated, no placeholders)',
  { todo: 'finalize and publish the Terms, then replace the bundled copy and set its version' }, () => {
    assert.equal(TERMS_OF_SERVICE.status, 'published');
  });
test('the Community Guidelines are published (dated, no placeholders)',
  { todo: 'finalize and publish the Guidelines, then replace the bundled copy and set its version' }, () => {
    assert.equal(COMMUNITY_GUIDELINES.status, 'published');
  });

// ── Lookup and public URLs ─────────────────────────────────────────────────
test('documents are looked up only by their own ids', () => {
  assert.equal(legalDocument('privacy-policy'), PRIVACY_POLICY);
  assert.equal(legalDocument(['terms-of-service']), TERMS_OF_SERVICE);
  assert.equal(legalDocument('community-guidelines'), COMMUNITY_GUIDELINES);
  for (const bad of [undefined, '', 'contact', 'toString', '__proto__', 'constructor', '../privacy-policy']) {
    assert.equal(legalDocument(bad), null, String(bad));
  }
});

test('each document keeps its public cachecase.com URL (App Store Connect, sharing)', () => {
  assert.equal(PRIVACY_POLICY.url, CACHECASE_PRIVACY_POLICY_URL);
  assert.equal(TERMS_OF_SERVICE.url, CACHECASE_TERMS_OF_SERVICE_URL);
  assert.equal(COMMUNITY_GUIDELINES.url, CACHECASE_COMMUNITY_GUIDELINES_URL);
});

// ── Reader (works offline: bundled text, no network) ───────────────────────
test('the reader renders bundled text only — no fetching, no web view', () => {
  const reader = src('components/legal/policy-reader.tsx');
  assert.doesNotMatch(reader, /fetch\(|WebBrowser|WebView|openWebPage|Linking|supabase/);
  for (const kind of ['heading', 'subheading', 'list', 'paragraph']) assert.match(reader, new RegExp(`case '${kind}':`));
  assert.match(reader, /<ScrollView/);
  // The list bullet is decorative: hidden from VoiceOver, scales with the text.
  assert.match(reader, /<Text style=\{styles\.bullet\} accessibilityElementsHidden importantForAccessibility="no">/);
  assert.doesNotMatch(reader, /numberOfLines=\{(?!1\})/, 'no document text is clipped to a line count');
  // Dynamic Type: body text and list items are never capped; only titles and
  // headings stop at 2× (so the largest sizes don't break words mid-letter).
  assert.doesNotMatch(reader, /allowFontScaling=\{false\}/);
  assert.match(reader, /const HEADING_MAX_SCALE = 2;/);
  const capped = reader.match(/<Text style=\{styles\.(\w+)\}[^>]*maxFontSizeMultiplier/g)?.map((m) => /styles\.(\w+)/.exec(m)![1]).sort();
  assert.deepEqual(capped, ['headerTitle', 'heading', 'subheading', 'title']);
  for (const body of ['paragraph', 'listText']) {
    assert.doesNotMatch(reader, new RegExp(`styles\\.${body}[^>]*maxFontSizeMultiplier`), `${body} must scale freely`);
  }
  assert.match(reader, /style=\{styles\.heading\} maxFontSizeMultiplier=\{HEADING_MAX_SCALE\} accessibilityRole="header"/);
  assert.match(reader, /edges=\{\['top'\]\}/);
  // Re-laid out when the system text size changes while the reader is open.
  assert.match(reader, /const \{ fontScale \} = useWindowDimensions\(\);/);
  assert.match(reader, /<SafeAreaView key=\{fontScale\}/);
  assert.match(reader, /insets\.bottom/);
});

test('both reader routes use the shared reader with the right back destination', () => {
  const authRoute = src('app/(auth)/policy/[document].tsx');
  const accountRoute = src('app/account/policy/[document].tsx');
  assert.match(authRoute, /<PolicyReader document=\{legalDocument\(document\)\} fallbackHref="\/\(auth\)\/login" \/>/);
  assert.match(accountRoute, /<PolicyReader document=\{legalDocument\(document\)\} fallbackHref="\/account\/legal" reserveTabBar \/>/);
  assert.match(src('app/_layout.tsx'), /<Stack\.Screen name="account\/policy\/\[document\]" options=\{\{ headerShown: false \}\} \/>/);
});

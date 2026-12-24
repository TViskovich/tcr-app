// The early-access invitation email sent by grant-waitlist-access: subject,
// plain-text and HTML bodies. Pure (no I/O) so it can be tested without
// sending anything. The approved copy lives in COPY once; both bodies are
// rendered from it so they cannot drift apart. Only the recipient's name and
// the access code are dynamic, and both are HTML-escaped in the HTML body.
// Below the code: Apple's official "Download on the App Store" badge, sent as
// an inline (cid:) PNG attachment and linked to the listing over plain HTTPS
// (no app deep link), a visible text link for clients that block images, and
// a one-line instruction. The plain text carries the full URL.

import { APP_STORE_BADGE_PNG_BASE64 } from './app-store-badge.ts';

// Display only — the database function grant_waitlist_access sets the real
// expiry (access_granted_at + interval '14 days', migration 20261005140000).
export const INVITE_LIFETIME_DAYS = 14;

export const INVITE_SUBJECT = "You're in! Welcome to cachecase";

// The copy asks recipients to "hit reply": replies go to the monitored
// inbox. The sender is unchanged — WAITLIST_FROM_EMAIL (waitlist@cachecase.com
// in production), applied by sendResendEmail.
export const INVITE_REPLY_TO = 'info@cachecase.com';

const NAME_FALLBACK = 'there'; // "Hi there,"

// CacheCase's public App Store listing (app ID 6806149938, bundle
// app.cachecase — the ascAppId in eas.json). Constant: never built from the
// code or any other input.
export const APP_STORE_URL = 'https://apps.apple.com/app/id6806149938';
const APP_STORE_LABEL = 'Download on the App Store'; // plain text, and the badge's alt text
const BADGE_FALLBACK = "Can't see the badge? Open the App Store listing";
// Inline attachment the HTML references as cid:app-store-badge. Field names are
// Resend's REST attachment fields.
export const APP_STORE_BADGE_CID = 'app-store-badge';
const BADGE_ATTACHMENT = {
  filename: 'app-store-badge.png',
  content: APP_STORE_BADGE_PNG_BASE64,
  content_type: 'image/png',
  content_id: APP_STORE_BADGE_CID,
};
const DOWNLOAD_INSTRUCTION = 'To get started, download cachecase, create your account, and enter your access code.';

// **…** marks bold. {name}, {access_code} and {days} are filled in at render
// time; the access code is its own block below, not part of a paragraph.
const INTRO = [
  'Hi {name},',
  "After months of building, we're finally ready to hand you the keys. You're in the first wave of early access to cachecase — the first app built for the collector, built for the showcase.",
  "Collecting isn't just about buying and selling; it's about the passion behind the pieces. Right now, you can jump in, organize your **Collection**, and curate **The Top 9** to put your absolute grails on stage.",
];
const CODE_LABEL = '**Your invite-only access code:**';
const OUTRO = [
  'Enter this code when you create your cachecase account (it expires in {days} days).',
  "We've got a massive roadmap rolling out every quarter to build the home collectors have been missing, and as part of this first group, you have a front row seat. Take a look around, break things, and hit reply to let us know what you think. All feedback goes straight to us.",
  'Welcome to the showcase.',
  '— The cachecase team',
];

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// The waitlist name as typed (join-waitlist trims it and caps it at 100
// characters). Whitespace runs, including line breaks, collapse to one space;
// a missing or blank name falls back to "there".
export function greetingName(name: string | null | undefined): string {
  const cleaned = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  return cleaned || NAME_FALLBACK;
}

function fill(line: string, name: string): string {
  return line.replace('{name}', name).replace('{days}', String(INVITE_LIFETIME_DAYS));
}

const plain = (line: string) => line.replace(/\*\*(.+?)\*\*/g, '$1');
// Escape first, then turn the **…** markers (which contain no HTML-special
// characters) into <strong>.
const rich = (line: string) => escapeHtml(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono','Courier New',monospace";
const P = 'margin:0 0 16px 0;';

export function inviteEmail(name: string | null | undefined, code: string) {
  const who = greetingName(name);
  const intro = INTRO.map((l) => fill(l, who));
  const outro = OUTRO.map((l) => fill(l, who));

  const text = [
    ...intro.map(plain),
    plain(CODE_LABEL),
    code,
    `${APP_STORE_LABEL}: ${APP_STORE_URL}`,
    DOWNLOAD_INSTRUCTION,
    ...outro.map(plain),
  ].join('\n\n');

  const para = (l: string) => `<p style="${P}">${rich(l)}</p>`;
  const html =
    `<!DOCTYPE html>` +
    `<html lang="en" dir="ltr">` +
    `<head>` +
    `<meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="color-scheme" content="light">` +
    `<meta name="supported-color-schemes" content="light">` +
    // Stop iOS Mail turning an all-digit code group into a phone/date link.
    `<meta name="format-detection" content="telephone=no, date=no, address=no, email=no">` +
    `<title>${escapeHtml(INVITE_SUBJECT)}</title>` +
    `<style>` +
    `a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;}` +
    // Narrow phones: tighter padding so the code fits on one line. Clients
    // that ignore media queries wrap it at a hyphen instead.
    `@media (max-width:420px){.cc-card{padding:24px 16px!important}.cc-code{letter-spacing:0!important;padding:14px 4px!important}}` +
    `@media (max-width:340px){.cc-code{font-size:18px!important}}` +
    `</style>` +
    `</head>` +
    `<body style="margin:0;padding:0;background-color:#f4f4f5;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f5;">` +
    `<tr><td align="center" style="padding:16px 8px;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border-radius:12px;">` +
    `<tr><td class="cc-card" style="padding:28px 20px;font-family:${FONT};font-size:16px;line-height:1.6;color:#111111;text-align:left;">` +
    intro.map(para).join('') +
    `<p style="margin:24px 0 8px 0;">${rich(CODE_LABEL)}</p>` +
    // The code: its own centered, bordered block. Large bold monospace, never
    // truncated; on very narrow screens it wraps only at its hyphens, and
    // copying still yields the whole code. user-select:all (where supported)
    // selects it in one tap.
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;">` +
    `<tr><td class="cc-code" align="center" style="padding:14px 8px;background-color:#f4f4f5;border:1px solid #e4e4e7;border-radius:8px;` +
    `font-family:${MONO};font-size:20px;line-height:1.4;font-weight:700;letter-spacing:0.5px;color:#111111;text-align:center;">` +
    `<span style="-webkit-user-select:all;user-select:all;">${escapeHtml(code)}</span>` +
    `</td></tr></table>` +
    // Apple's badge, centered under the code: 170 px wide (57 px tall; Apple's
    // onscreen minimum is 40 px), shrinking with the card on narrow screens.
    // The 16 px gap above and 14 px below keep Apple's clear space (1/4 of the
    // badge height). The PNG is 3x for sharp rendering.
    `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 14px auto;">` +
    `<tr><td align="center">` +
    `<a href="${escapeHtml(APP_STORE_URL)}" target="_blank" rel="noopener" style="display:inline-block;text-decoration:none;">` +
    `<img src="cid:${APP_STORE_BADGE_CID}" width="170" height="57" alt="${escapeHtml(APP_STORE_LABEL)}" ` +
    `style="display:block;width:170px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;">` +
    `</a>` +
    `</td></tr></table>` +
    // Always visible, so the listing is one tap away even with images blocked.
    `<p style="margin:0 0 8px 0;font-size:13px;line-height:1.5;color:#52525b;text-align:center;">` +
    `<a href="${escapeHtml(APP_STORE_URL)}" target="_blank" rel="noopener" style="color:#111111;text-decoration:underline;">${escapeHtml(BADGE_FALLBACK)}</a>` +
    `</p>` +
    `<p style="margin:0 0 24px 0;font-size:14px;line-height:1.5;color:#52525b;text-align:center;">${rich(DOWNLOAD_INSTRUCTION)}</p>` +
    outro.map(para).join('') +
    `</td></tr></table>` +
    `</td></tr></table>` +
    `</body></html>`;

  return { subject: INVITE_SUBJECT, text, html, reply_to: INVITE_REPLY_TO, attachments: [BADGE_ATTACHMENT] };
}

// Unit tests for the early-access invitation email (grant-waitlist-access).
// Pure rendering only: nothing is sent. Codes are fixed placeholders or
// freshly generated values that are never printed; no real code (one whose
// hash is stored) and no recipient address appears here (example.test only).
// The Resend request test stubs fetch and uses fake credentials.
// Run: deno test --no-lock --allow-env supabase/functions/_shared/invite-email.test.ts
import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import { generateInviteCode, normalizeInviteCode } from './invite-code.ts';
import { APP_STORE_BADGE_PNG_BASE64, APP_STORE_BADGE_PNG_SHA256, APP_STORE_BADGE_PNG_SIZE } from './app-store-badge.ts';
import {
  APP_STORE_BADGE_CID,
  APP_STORE_URL,
  INVITE_LIFETIME_DAYS,
  INVITE_REPLY_TO,
  INVITE_SUBJECT,
  greetingName,
  inviteEmail,
} from './invite-email.ts';
import { sendResendEmail } from './resend.ts';

const CODE = 'ABCDE-FGHJK-MNPQR-STVWX'; // placeholder in the display shape

const LISTING = 'https://apps.apple.com/app/id6806149938'; // public listing, app ID 6806149938

// The new download section, in plain text: the full URL, then the instruction.
const DOWNLOAD_BLOCK = `Download on the App Store: ${LISTING}

To get started, download cachecase, create your account, and enter your access code.

`;

// The approved copy, verbatim (bold markers dropped in plain text), as it was
// before the download section was added.
const approvedText = (name: string, code: string) =>
  `Hi ${name},

After months of building, we're finally ready to hand you the keys. You're in the first wave of early access to cachecase — the first app built for the collector, built for the showcase.

Collecting isn't just about buying and selling; it's about the passion behind the pieces. Right now, you can jump in, organize your Collection, and curate The Top 9 to put your absolute grails on stage.

Your invite-only access code:

${code}

Enter this code when you create your cachecase account (it expires in 14 days).

We've got a massive roadmap rolling out every quarter to build the home collectors have been missing, and as part of this first group, you have a front row seat. Take a look around, break things, and hit reply to let us know what you think. All feedback goes straight to us.

Welcome to the showcase.

— The cachecase team`;

// The approved copy with the download section inserted right after the code.
const expectedText = (name: string, code: string) =>
  approvedText(name, code).replace(`\n\n${code}\n\n`, `\n\n${code}\n\n${DOWNLOAD_BLOCK}`);

const visibleText = (html: string) =>
  html
    .replace(/<head>[\s\S]*<\/head>/, '')
    .replace(/<\/p>|<\/td>/g, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n\n');

Deno.test('subject is the approved subject', () => {
  assertEquals(INVITE_SUBJECT, "You're in! Welcome to cachecase");
  assertEquals(inviteEmail('Sam', CODE).subject, "You're in! Welcome to cachecase");
});

Deno.test('the stated expiry is the configured 14 days', () => {
  // Migration 20261005140000 (and prod) sets now() + interval '14 days'.
  assertEquals(INVITE_LIFETIME_DAYS, 14);
});

Deno.test('plain text is the approved copy plus the download section, exactly', () => {
  assertEquals(inviteEmail('Sam', CODE).text, expectedText('Sam', CODE));
});

Deno.test('apart from the download section, the approved copy is unchanged', () => {
  const { text } = inviteEmail('Sam', CODE);
  assertEquals(text.split(DOWNLOAD_BLOCK).length, 2, 'download section appears exactly once');
  assertEquals(text.replace(DOWNLOAD_BLOCK, ''), approvedText('Sam', CODE));
});

Deno.test('HTML shows the same copy as the plain text', () => {
  const { html, text } = inviteEmail('Sam', CODE);
  // In HTML the plain-text download line is the badge (an image) plus the
  // visible text link; the URL is their href.
  assertEquals(visibleText(html), text.replace(`Download on the App Store: ${LISTING}`, "Can't see the badge? Open the App Store listing"));
});

Deno.test('HTML bolds Collection, The Top 9 and the code label', () => {
  const { html } = inviteEmail('Sam', CODE);
  assertStringIncludes(html, 'organize your <strong>Collection</strong>, and curate <strong>The Top 9</strong> to put');
  assertStringIncludes(html, '<strong>Your invite-only access code:</strong>');
  assert(!html.includes('**'), 'no markdown markers leak into HTML');
});

Deno.test('name substitution and fallback', () => {
  assert(inviteEmail('Jordan Lee', CODE).text.startsWith('Hi Jordan Lee,\n\n'));
  for (const missing of [null, undefined, '', '   ', '\n\t']) {
    const { text, html } = inviteEmail(missing, CODE);
    assert(text.startsWith('Hi there,\n\n'), `fallback for ${JSON.stringify(missing)}`);
    assertStringIncludes(html, '>Hi there,</p>');
  }
  assertEquals(greetingName('  Ana \r\n  María  '), 'Ana María');
});

Deno.test('personalized fields are HTML-escaped', () => {
  const hostile = `<script>alert("x")</script> & O'Neil`;
  const { html, text } = inviteEmail(hostile, CODE);
  assert(!html.includes('<script>'), 'raw tag not present');
  assertStringIncludes(html, 'Hi &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; O&#39;Neil,');
  assert(text.startsWith(`Hi ${hostile},`), 'plain text keeps the name as typed');
  // The code is escaped too (defense in depth; real codes are Crockford only).
  assertStringIncludes(inviteEmail('Sam', 'A<B').html, 'A&lt;B</span>');
});

Deno.test('access code is inserted whole, prominent and centered', () => {
  const { html, text } = inviteEmail('Sam', CODE);
  assert(text.includes(`\n\n${CODE}\n\n`), 'code on its own line in plain text');
  const block = html.match(/<td class="cc-code" align="center" style="([^"]*)"><span[^>]*>([^<]*)<\/span><\/td>/);
  assert(block, 'code block present');
  assertEquals(block[2], CODE);
  for (const rule of ['font-weight:700', 'font-size:20px', 'text-align:center', 'monospace']) {
    assertStringIncludes(block[1], rule);
  }
});

Deno.test('generated codes are never truncated or reformatted', () => {
  for (let i = 0; i < 200; i++) {
    const code = generateInviteCode();
    assertEquals(code.length, 23); // 20 characters + 3 hyphens
    const { text, html } = inviteEmail('Sam', code);
    assert(text.includes(`\n\n${code}\n\n`));
    assert(html.includes(`>${code}</span>`));
    assertEquals(normalizeInviteCode(code)?.length, 20);
  }
});

Deno.test('HTML is a complete, accessible email document', () => {
  const { html } = inviteEmail('Sam', CODE);
  assert(html.startsWith('<!DOCTYPE html><html lang="en"'));
  assertStringIncludes(html, '<meta charset="utf-8">');
  assertStringIncludes(html, '<meta name="viewport" content="width=device-width, initial-scale=1">');
  assertStringIncludes(html, '<title>You&#39;re in! Welcome to cachecase</title>');
  assertStringIncludes(html, 'max-width:560px');
  // Every layout table is marked presentational for screen readers.
  assertEquals(html.match(/<table /g)?.length, html.match(/<table role="presentation"/g)?.length);
  assertEquals(html.match(/<img\b[^>]*>/g)?.length, 1, 'one image: the badge');
  assert(!/<img[^>]+src="https?:/i.test(html), 'no remote images');
  assertEquals(html.match(/https?:\/\/[^"\s<]+/g), [LISTING, LISTING], 'only the App Store listing is linked (badge and text link)');
});

Deno.test('Resend request: sender is WAITLIST_FROM_EMAIL, Reply-To is info@cachecase.com', async () => {
  assertEquals(INVITE_REPLY_TO, 'info@cachecase.com');
  const saved = Object.fromEntries(
    ['RESEND_API_KEY', 'WAITLIST_FROM_EMAIL', 'RESEND_API_URL'].map((k) => [k, Deno.env.get(k)]),
  );
  const realFetch = globalThis.fetch;
  let sent: Record<string, unknown> | null = null;
  try {
    Deno.env.set('RESEND_API_KEY', 'test-key-not-real');
    Deno.env.set('WAITLIST_FROM_EMAIL', 'waitlist@cachecase.com'); // the production sender
    Deno.env.delete('RESEND_API_URL');
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ id: 'stub' }), { status: 200 });
    }) as typeof fetch;

    // Exactly how grant-waitlist-access builds the request.
    const result = await sendResendEmail({ to: 'recipient@example.test', ...inviteEmail('Sam', CODE) });

    assertEquals(result.sent, true);
    assert(sent, 'request captured');
    const body = sent as Record<string, unknown>;
    assertEquals(body.from, 'waitlist@cachecase.com');
    assertEquals(body.reply_to, 'info@cachecase.com');
    assertEquals(body.subject, "You're in! Welcome to cachecase");
    assertEquals(body.to, 'recipient@example.test');
    assertEquals(Object.keys(body).sort(), ['attachments', 'from', 'html', 'reply_to', 'subject', 'text', 'to']);
    assertEquals(body.attachments, [
      { filename: 'app-store-badge.png', content: APP_STORE_BADGE_PNG_BASE64, content_type: 'image/png', content_id: 'app-store-badge' },
    ]);
  } finally {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(saved)) v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v);
  }
});

Deno.test('App Store link: the public HTTPS listing, never an app deep link', () => {
  assertEquals(APP_STORE_URL, LISTING);
  const { html, text } = inviteEmail('Sam', CODE);
  assertEquals(html.split(`<a href="${LISTING}" target="_blank" rel="noopener"`).length, 3, 'badge link and text link');
  assert(text.includes(`\n\nDownload on the App Store: ${LISTING}\n\n`), 'full URL in plain text');
  for (const body of [html, text]) {
    assert(!/cachecase:\/\/|itms(-apps)?:|exp:\/\//.test(body), 'no custom-scheme links');
  }
});

Deno.test('the badge sits directly below the code, then the text link, instruction and expiry line', () => {
  const { html } = inviteEmail('Sam', CODE);
  const at = (s: string) => {
    const i = html.indexOf(s);
    assert(i >= 0, `missing: ${s}`);
    return i;
  };
  const code = at(`>${CODE}</span>`);
  const badge = at(`<img src="cid:${APP_STORE_BADGE_CID}"`);
  const fallback = at("Can&#39;t see the badge? Open the App Store listing</a>");
  const instruction = at('To get started, download cachecase, create your account, and enter your access code.');
  const expiry = at('Enter this code when you create your cachecase account (it expires in 14 days).');
  assert(code < badge && badge < fallback && fallback < instruction && instruction < expiry, 'order');
  // Nothing but the closing of the code block comes between the code and the badge table.
  const badgeTable = at('<table role="presentation" align="center"');
  assert(badgeTable < badge, 'badge is inside its centered table');
  assertEquals(html.slice(code, badgeTable).replace(/<\/?(span|td|tr|table)\b[^>]*>/g, ''), `>${CODE}`);
});

Deno.test('the badge: linked, centered, 170 px, responsive, with alt text', () => {
  const { html } = inviteEmail('Sam', CODE);
  const m = html.match(/<td align="center"><a href="([^"]*)" target="_blank" rel="noopener"[^>]*>(<img [^>]*>)<\/a><\/td>/);
  assert(m, 'badge image wrapped in a link, in a centered cell');
  assertEquals(m[1], LISTING);
  const img = m[2];
  for (const attr of [`src="cid:${APP_STORE_BADGE_CID}"`, 'width="170"', 'height="57"', 'alt="Download on the App Store"']) {
    assertStringIncludes(img, attr);
  }
  for (const rule of ['display:block', 'width:170px', 'max-width:100%', 'height:auto', 'border:0']) assertStringIncludes(img, rule);
  // Apple: at least 40 px tall onscreen; 170 px wide keeps the badge's 2.99:1 shape at ~57 px.
  const shownHeight = (170 * APP_STORE_BADGE_PNG_SIZE.height) / APP_STORE_BADGE_PNG_SIZE.width;
  assert(shownHeight >= 40 && Math.abs(shownHeight - 57) < 0.5, `height ${shownHeight}`);
});

Deno.test('the badge is Apple\'s artwork, attached inline and referenced by cid', async () => {
  const { html, attachments } = inviteEmail('Sam', CODE);
  assertEquals(attachments.length, 1);
  const [a] = attachments;
  assertEquals([a.filename, a.content_type, a.content_id], ['app-store-badge.png', 'image/png', APP_STORE_BADGE_CID]);
  assertEquals(html.split(`cid:${a.content_id}`).length, 2, 'the HTML references the attachment once');
  const png = Uint8Array.from(atob(a.content), (c) => c.charCodeAt(0));
  assertEquals([...png.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'PNG signature');
  const view = new DataView(png.buffer);
  assertEquals({ width: view.getUint32(16), height: view.getUint32(20) }, APP_STORE_BADGE_PNG_SIZE);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', png));
  assertEquals([...digest].map((b) => b.toString(16).padStart(2, '0')).join(''), APP_STORE_BADGE_PNG_SHA256, 'the recorded artwork');
  assert(png.length < 20_000, 'small enough to inline');
});

Deno.test('the code and the link are independent', () => {
  const linkSection = (html: string) => html.slice(html.indexOf('<table role="presentation" align="center"'), html.indexOf('To get started'));
  const a = inviteEmail('Sam', CODE);
  const other = generateInviteCode();
  const b = inviteEmail('Sam', other);
  assertEquals(linkSection(a.html), linkSection(b.html), 'the link section does not depend on the code');
  assert(!linkSection(a.html).includes(CODE) && !linkSection(b.html).includes(other), 'no code in the link');
  for (const [m, code] of [[a, CODE], [b, other]] as const) {
    assertEquals(m.html.split(code).length, 2, 'code appears once in HTML');
    assertEquals(m.text.split(code).length, 2, 'code appears once in plain text');
    assert(!m.html.includes(`${code}</a>`) && !m.html.includes(`href="${code}`), 'the code is not a link');
  }
});

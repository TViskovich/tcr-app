// Unit tests for the early-access invitation email (grant-waitlist-access).
// Pure rendering only: nothing is sent. Codes are fixed placeholders or
// freshly generated values that are never printed; no real code (one whose
// hash is stored) and no recipient address appears here (example.test only).
// The Resend request test stubs fetch and uses fake credentials.
// Run: deno test --no-lock --allow-env supabase/functions/_shared/invite-email.test.ts
import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import { generateInviteCode, normalizeInviteCode } from './invite-code.ts';
import { INVITE_LIFETIME_DAYS, INVITE_REPLY_TO, INVITE_SUBJECT, greetingName, inviteEmail } from './invite-email.ts';
import { sendResendEmail } from './resend.ts';

const CODE = 'ABCDE-FGHJK-MNPQR-STVWX'; // placeholder in the display shape

// The approved copy, verbatim (bold markers dropped in plain text).
const expectedText = (name: string, code: string) =>
  `Hi ${name},

After months of building, we're finally ready to hand you the keys. You're in the first wave of early access to cachecase — the first app built for the collector, built for the showcase.

Collecting isn't just about buying and selling; it's about the passion behind the pieces. Right now, you can jump in, organize your Collection, and curate The Top 9 to put your absolute grails on stage.

Your invite-only access code:

${code}

Enter this code when you create your cachecase account (it expires in 14 days).

We've got a massive roadmap rolling out every quarter to build the home collectors have been missing, and as part of this first group, you have a front row seat. Take a look around, break things, and hit reply to let us know what you think. All feedback goes straight to us.

Welcome to the showcase.

— The cachecase team`;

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

Deno.test('plain text is the approved copy exactly', () => {
  assertEquals(inviteEmail('Sam', CODE).text, expectedText('Sam', CODE));
});

Deno.test('HTML shows the same copy as the plain text', () => {
  const { html, text } = inviteEmail('Sam', CODE);
  assertEquals(visibleText(html), text);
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
  assert(!/<img|https?:\/\//.test(html), 'no images or external links');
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
    assertEquals(Object.keys(body).sort(), ['from', 'html', 'reply_to', 'subject', 'text', 'to']);
  } finally {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(saved)) v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v);
  }
});

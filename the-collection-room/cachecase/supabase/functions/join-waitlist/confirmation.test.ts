// Regression tests for join-waitlist's confirmation email. fetch is stubbed
// and the credentials are fake: nothing is sent, and no network permission is
// needed. --allow-read is for the source and config checks at the end.
// Run: deno test --no-lock --allow-env --allow-read supabase/functions/join-waitlist/
import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import { waitlistConfirmationEmail } from '../_shared/waitlist-confirmation-email.ts';
import { sendWaitlistConfirmationEmail } from './confirmation.ts';

type Call = { url: string; body: Record<string, unknown> };

async function withStub(
  env: Record<string, string | undefined>,
  fn: (calls: Call[], logs: unknown[][]) => Promise<void>,
  respond: () => Response | Promise<Response> = () => new Response(JSON.stringify({ id: 'stub-id' }), { status: 200 }),
) {
  const keys = ['SUPABASE_URL', 'RESEND_API_KEY', 'WAITLIST_FROM_EMAIL', 'RESEND_API_URL'];
  const saved = Object.fromEntries(keys.map((k) => [k, Deno.env.get(k)]));
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const calls: Call[] = [];
  const logs: unknown[][] = [];
  try {
    for (const k of keys) env[k] === undefined ? Deno.env.delete(k) : Deno.env.set(k, env[k]!);
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return await respond();
    }) as typeof fetch;
    console.error = (...args: unknown[]) => void logs.push(args);
    await fn(calls, logs);
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
    for (const [k, v] of Object.entries(saved)) v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v);
  }
}

// The production configuration: a hosted SUPABASE_URL, the bare sender, no
// override.
const PRODUCTION = {
  SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
  RESEND_API_KEY: 'test-key-not-real',
  WAITLIST_FROM_EMAIL: 'waitlist@cachecase.com',
  RESEND_API_URL: undefined,
};
const SINK = 'http://host.docker.internal:54398/emails';
// What `supabase functions serve` gives a local function, plus the sink.
const LOCAL = { ...PRODUCTION, SUPABASE_URL: 'http://kong:8000', RESEND_API_URL: SINK };

Deno.test('the request is exactly what the inline sender sent before', async () => {
  await withStub(PRODUCTION, async (calls, logs) => {
    const result = await sendWaitlistConfirmationEmail('Jordan', 'jordan@example.test');
    assertEquals(result.sent, true);
    assertEquals(calls.length, 1);
    assertEquals(calls[0].url, 'https://api.resend.com/emails');
    // The previous inline body: { from, to, ...waitlistConfirmationEmail(name) }.
    assertEquals(calls[0].body, {
      from: 'waitlist@cachecase.com',
      to: 'jordan@example.test',
      ...waitlistConfirmationEmail('Jordan'),
    });
    // Plain text only, no Reply-To, nothing extra.
    assertEquals(Object.keys(calls[0].body).sort(), ['from', 'subject', 'text', 'to']);
    assertEquals(calls[0].body.subject, "You're on the cachecase waitlist");
    assertEquals(logs, []);
  });
});

Deno.test('local stack with the sink configured: the same email goes to the sink, never to Resend', async () => {
  await withStub(LOCAL, async (calls, logs) => {
    const result = await sendWaitlistConfirmationEmail('Jordan', 'jordan@example.test');
    assertEquals(result.sent, true);
    assertEquals(calls.map((c) => c.url), [SINK]);
    assertEquals(calls[0].body, { from: 'waitlist@cachecase.com', to: 'jordan@example.test', ...waitlistConfirmationEmail('Jordan') });
    assertEquals(logs, []);
  });
});

Deno.test('local stack without a usable sink: not sent, Resend never contacted, clear log', async () => {
  for (const override of [undefined, 'https://api.resend.com/emails', 'http://10.0.0.5:54398/emails', 'nonsense']) {
    await withStub({ ...LOCAL, RESEND_API_URL: override }, async (calls, logs) => {
      const result = await sendWaitlistConfirmationEmail('Jordan', 'jordan@example.test');
      assertEquals(result, { sent: false, reason: 'local_sink_not_configured' });
      assertEquals(calls.length, 0);
      assertEquals(logs, [['[join-waitlist] local stack without a local email sink (RESEND_API_URL); confirmation email not sent']]);
      assert(!JSON.stringify(logs).includes('jordan@example.test'));
    });
  }
});

Deno.test('missing secrets: skipped with the existing log line, nothing sent', async () => {
  await withStub({ ...PRODUCTION, RESEND_API_KEY: undefined }, async (calls, logs) => {
    const result = await sendWaitlistConfirmationEmail('Jordan', 'jordan@example.test');
    assertEquals(result, { sent: false, reason: 'email_not_configured' });
    assertEquals(calls.length, 0);
    assertEquals(logs, [['[join-waitlist] RESEND_API_KEY or WAITLIST_FROM_EMAIL not set; skipping confirmation email']]);
  });
});

Deno.test('a Resend rejection is logged with status and error name, never the recipient', async () => {
  await withStub(
    PRODUCTION,
    async (_calls, logs) => {
      const result = await sendWaitlistConfirmationEmail('Jordan', 'jordan@example.test');
      assertEquals(result.sent, false);
      assertEquals(logs, [['[join-waitlist] Resend send failed:', 422, 'validation_error']]);
      assert(!JSON.stringify(logs).includes('jordan@example.test'));
    },
    () =>
      new Response(JSON.stringify({ name: 'validation_error', message: 'Invalid `to`: jordan@example.test' }), {
        status: 422,
      }),
  );
});

Deno.test('a network failure is logged and never thrown', async () => {
  await withStub(
    PRODUCTION,
    async (_calls, logs) => {
      const result = await sendWaitlistConfirmationEmail('Jordan', 'jordan@example.test');
      assertEquals(result, { sent: false, reason: 'resend_unreachable' });
      assertEquals(logs, [['[join-waitlist] Resend request threw: resend_unreachable']]);
    },
    () => Promise.reject(new TypeError('connection refused')),
  );
});

// Source and config guards: index.ts can't be imported in a test (it starts
// Deno.serve), so these read the files.
const functionsDir = new URL('../', import.meta.url);

Deno.test('join-waitlist sends through the shared sender, never directly', async () => {
  const src = await Deno.readTextFile(new URL('join-waitlist/index.ts', functionsDir));
  assertStringIncludes(src, "from './confirmation.ts'");
  assertStringIncludes(src, 'await sendWaitlistConfirmationEmail(name, email);');
  assert(!src.includes('api.resend.com'), 'no hard-coded Resend endpoint');
  assert(!/\bfetch\(/.test(src), 'no direct fetch');
});

Deno.test('no Edge Function names a Resend address except the shared sender', async () => {
  const offenders: string[] = [];
  for await (const dir of Deno.readDir(functionsDir)) {
    if (!dir.isDirectory) continue;
    for await (const file of Deno.readDir(new URL(`${dir.name}/`, functionsDir))) {
      if (!file.isFile || !file.name.endsWith('.ts') || file.name.endsWith('.test.ts')) continue;
      const path = `${dir.name}/${file.name}`;
      if (path === '_shared/resend.ts') continue;
      if (/resend\.com/i.test(await Deno.readTextFile(new URL(path, functionsDir)))) offenders.push(path);
    }
  }
  assertEquals(offenders, []);
});

Deno.test('join-waitlist stays publicly callable (gateway JWT verification off)', async () => {
  const config = await Deno.readTextFile(new URL('../config.toml', functionsDir));
  const section = config.split(/^\[/m).find((s) => s.startsWith('functions.join-waitlist]'));
  assert(section, '[functions.join-waitlist] section exists');
  assert(/^verify_jwt\s*=\s*false\s*$/m.test(section), 'verify_jwt = false');
});

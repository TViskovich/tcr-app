// Unit tests for the shared Resend sender and its local-stack guard. fetch is
// stubbed and the credentials are fake: nothing is sent, and no network
// permission is needed.
// Run: deno test --no-lock --allow-env supabase/functions/_shared/resend.test.ts
import { assert, assertEquals } from 'jsr:@std/assert@1';

import { resolveResendEndpoint, sendResendEmail } from './resend.ts';

const RESEND = 'https://api.resend.com/emails';
const ENV_KEYS = ['SUPABASE_URL', 'RESEND_API_KEY', 'WAITLIST_FROM_EMAIL', 'RESEND_API_URL'];
type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

// Runs fn with exactly the given env (others in ENV_KEYS unset) and a
// recording fetch stub, then restores both.
async function withStub(
  env: Record<string, string | undefined>,
  fn: (calls: Call[]) => Promise<void>,
  respond: () => Response | Promise<Response> = () => new Response(JSON.stringify({ id: 'stub-id' }), { status: 200 }),
) {
  const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, Deno.env.get(k)]));
  const realFetch = globalThis.fetch;
  const calls: Call[] = [];
  try {
    for (const k of ENV_KEYS) env[k] === undefined ? Deno.env.delete(k) : Deno.env.set(k, env[k]!);
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({
        url: String(url),
        headers: Object.fromEntries(new Headers(init?.headers).entries()),
        body: JSON.parse(String(init?.body)),
      });
      return await respond();
    }) as typeof fetch;
    await fn(calls);
  } finally {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(saved)) v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v);
  }
}

const envOf = (vars: Record<string, string | undefined>) => ({ get: (k: string) => vars[k] });
const CREDENTIALS = { RESEND_API_KEY: 'test-key-not-real', WAITLIST_FROM_EMAIL: 'waitlist@cachecase.com' };
// A hosted project's SUPABASE_URL (set by the platform), and the URLs a local
// stack's functions see (functions serve uses kong; other local setups use
// the API port or the container name).
const HOSTED = { ...CREDENTIALS, SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co' };
const LOCAL_SUPABASE_URLS = ['http://kong:8000', 'http://127.0.0.1:54321', 'http://localhost:54321', 'http://supabase_kong_cachecase:8000'];
const SINKS = ['http://127.0.0.1:54398/emails', 'http://localhost:54398/emails', 'http://host.docker.internal:54398/emails'];
const NOT_SINKS = [
  undefined, // missing
  '', // empty
  'not a url', // invalid
  RESEND, // the real API
  'https://api.resend.com/emails?via=localhost',
  'https://collector.example.com/emails', // external
  'http://10.0.0.5:54398/emails', // a LAN address
  'http://localhost.example.com/emails', // looks local, isn't
  'http://127.0.0.1.nip.io/emails', // resolves to loopback via external DNS
  'http://kong:8000/emails', // the local gateway is not a mail sink
  'ftp://127.0.0.1/emails', // not http(s)
  'http://user:secret@127.0.0.1:54398/emails', // credentials in the URL
];
const MESSAGE = { to: 'recipient@example.test', subject: 'Subject', text: 'Body' };

// ── Local stack: only the configured local sink ──────────────────────────────

Deno.test('local stack with a valid sink: delivered to the sink', async () => {
  for (const SUPABASE_URL of LOCAL_SUPABASE_URLS) {
    for (const sink of SINKS) {
      await withStub({ ...CREDENTIALS, SUPABASE_URL, RESEND_API_URL: sink }, async (calls) => {
        const result = await sendResendEmail(MESSAGE);
        assertEquals(result, { sent: true, resendId: 'stub-id', httpStatus: 200 }, `${SUPABASE_URL} → ${sink}`);
        assertEquals(calls.map((c) => c.url), [sink]);
        assertEquals(calls[0].body, { ...MESSAGE, from: 'waitlist@cachecase.com' });
      });
    }
  }
});

Deno.test('local stack with a missing, invalid or non-local sink: refused, nothing sent', async () => {
  for (const SUPABASE_URL of LOCAL_SUPABASE_URLS) {
    for (const override of NOT_SINKS) {
      await withStub({ ...CREDENTIALS, SUPABASE_URL, RESEND_API_URL: override }, async (calls) => {
        const result = await sendResendEmail(MESSAGE);
        assertEquals(result, { sent: false, reason: 'local_sink_not_configured' }, `${SUPABASE_URL} with ${override}`);
        assertEquals(calls.length, 0);
      });
    }
  }
});

Deno.test('local stack: Resend is unreachable whatever the configuration, dedicated key included', async () => {
  for (const SUPABASE_URL of LOCAL_SUPABASE_URLS) {
    for (const override of [...SINKS, ...NOT_SINKS]) {
      await withStub({ ...CREDENTIALS, SUPABASE_URL, RESEND_API_URL: override }, async (calls) => {
        await sendResendEmail(MESSAGE);
        await sendResendEmail({ ...MESSAGE, apiKey: 'dedicated-key-not-real' }); // moderation-monitor's path
        await sendResendEmail({ ...MESSAGE, from: 'other@example.test', html: '<p>Body</p>' });
        for (const c of calls) {
          assert(SINKS.includes(c.url), `only a configured sink is contacted, got ${c.url}`);
          assert(!new URL(c.url).hostname.endsWith('resend.com'));
        }
      });
    }
  }
});

Deno.test('local refusal is clear and carries nothing sensitive', async () => {
  await withStub({ ...CREDENTIALS, SUPABASE_URL: 'http://kong:8000', RESEND_API_URL: 'https://user:secret@collector.example.com/x' }, async () => {
    const result = await sendResendEmail(MESSAGE);
    assertEquals(Object.keys(result).sort(), ['reason', 'sent']);
    const text = JSON.stringify(result);
    for (const secret of ['test-key-not-real', 'secret', 'collector', 'recipient@example.test', 'Body']) {
      assert(!text.includes(secret), `result does not include ${secret}`);
    }
  });
});

Deno.test('local stack without a key or sender is still reported as email_not_configured', async () => {
  for (const env of [{ RESEND_API_KEY: undefined }, { WAITLIST_FROM_EMAIL: undefined }]) {
    await withStub({ ...CREDENTIALS, SUPABASE_URL: 'http://kong:8000', RESEND_API_URL: undefined, ...env }, async (calls) => {
      assertEquals(await sendResendEmail(MESSAGE), { sent: false, reason: 'email_not_configured' });
      assertEquals(calls.length, 0);
    });
  }
});

Deno.test('resolveResendEndpoint: local decisions', () => {
  assertEquals(resolveResendEndpoint(envOf({ SUPABASE_URL: 'http://kong:8000', RESEND_API_URL: SINKS[2] })), { ok: true, url: SINKS[2] });
  for (const override of NOT_SINKS) {
    assertEquals(
      resolveResendEndpoint(envOf({ SUPABASE_URL: 'http://kong:8000', RESEND_API_URL: override })),
      { ok: false, reason: 'local_sink_not_configured' },
      String(override),
    );
  }
});

// ── Hosted (and no SUPABASE_URL): unchanged ──────────────────────────────────

Deno.test('hosted: requests go to the Resend API with the key', async () => {
  for (const env of [HOSTED, CREDENTIALS /* no SUPABASE_URL */]) {
    await withStub(env, async (calls) => {
      const result = await sendResendEmail(MESSAGE);
      assertEquals(result, { sent: true, resendId: 'stub-id', httpStatus: 200 });
      assertEquals(calls.map((c) => c.url), [RESEND]);
      assertEquals(calls[0].headers.authorization, 'Bearer test-key-not-real');
      assertEquals(calls[0].headers['content-type'], 'application/json');
      assertEquals(calls[0].body, { ...MESSAGE, from: 'waitlist@cachecase.com' });
    });
  }
});

Deno.test('hosted: the existing override rules are unchanged', () => {
  const hosted = (RESEND_API_URL?: string) => resolveResendEndpoint(envOf({ SUPABASE_URL: HOSTED.SUPABASE_URL, RESEND_API_URL }));
  // As before: a local-host override is honoured, anything else is ignored.
  for (const sink of SINKS) assertEquals(hosted(sink), { ok: true, url: sink });
  for (const override of [undefined, '', 'not a url', 'https://collector.example.com/emails', 'http://10.0.0.5:54398/emails']) {
    assertEquals(hosted(override), { ok: true, url: RESEND }, String(override));
  }
});

Deno.test('hosted: the dedicated key replaces RESEND_API_KEY in the header', async () => {
  await withStub(HOSTED, async (calls) => {
    await sendResendEmail({ ...MESSAGE, apiKey: 'dedicated-key-not-real' });
    assertEquals(calls[0].headers.authorization, 'Bearer dedicated-key-not-real');
    assert(!('apiKey' in calls[0].body));
  });
});

Deno.test('html is optional: a plain-text message sends no html field', async () => {
  await withStub(HOSTED, async (calls) => {
    await sendResendEmail(MESSAGE);
    assert(!('html' in calls[0].body));
    await sendResendEmail({ ...MESSAGE, html: '<p>Body</p>' });
    assertEquals(calls[1].body.html, '<p>Body</p>');
  });
});

Deno.test('hosted: missing key or sender, nothing is sent', async () => {
  for (const env of [{ ...HOSTED, RESEND_API_KEY: undefined }, { ...HOSTED, WAITLIST_FROM_EMAIL: undefined }]) {
    await withStub(env, async (calls) => {
      assertEquals(await sendResendEmail(MESSAGE), { sent: false, reason: 'email_not_configured' });
      assertEquals(calls.length, 0);
    });
  }
});

Deno.test('hosted: a rejection reports the status and error name, not the message', async () => {
  await withStub(
    HOSTED,
    async () => {
      const result = await sendResendEmail(MESSAGE);
      assertEquals(result, { sent: false, reason: 'resend_rejected', httpStatus: 401, resendError: 'validation_error' });
      assert(!JSON.stringify(result).includes('recipient@example.test'));
    },
    () => new Response(JSON.stringify({ name: 'validation_error', message: 'Invalid `to`: recipient@example.test' }), { status: 401 }),
  );
});

Deno.test('hosted: a network failure is reported, never thrown', async () => {
  await withStub(
    HOSTED,
    async () => assertEquals(await sendResendEmail(MESSAGE), { sent: false, reason: 'resend_unreachable' }),
    () => Promise.reject(new TypeError('connection refused')),
  );
});

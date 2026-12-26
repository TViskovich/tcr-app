// Minimal Resend sender for all server-side email: the waitlist
// confirmation (join-waitlist), waitlist access (grant-waitlist-access),
// account deletion monitoring alerts (account-monitor) and moderation alerts
// (moderation-monitor, with its own dedicated key). No function calls the
// Resend API directly, so the local guard below covers every email.
//
// Never throws, never logs: returns a result the caller reports and logs
// with its own context. RESEND_API_KEY / WAITLIST_FROM_EMAIL are Edge
// Function secrets and never leave this module (a caller may pass its own
// verified sender as `from`). Message content (which can
// carry an invite code) is never logged; neither is Resend's error message,
// which can echo the recipient address.

import { isLocal } from './service-key.ts';

export type EmailResult =
  | { sent: true; resendId: string | null; httpStatus: number }
  | {
      sent: false;
      reason: 'email_not_configured' | 'local_sink_not_configured' | 'resend_rejected' | 'resend_unreachable';
      httpStatus?: number;
      resendError?: string; // Resend's error `name`, e.g. "validation_error"
    };

// Where a message goes depends on where the function runs.
//
// Local stack (SUPABASE_URL is a local stack, per isLocal; hosted projects
// get their SUPABASE_URL from the platform, which reserves the SUPABASE_
// prefix): only the sink named by RESEND_API_URL, an http(s) URL on
// localhost, 127.0.0.1 or host.docker.internal with no credentials. If it is
// missing, invalid or points anywhere else, delivery is refused with
// 'local_sink_not_configured'. Resend's real API is never used locally.
//
// Anywhere else (hosted, or no SUPABASE_URL): unchanged. Resend's API,
// unless RESEND_API_URL names a local host, and any other value is ignored,
// so the API key is never sent anywhere but Resend.
const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const SINK_HOSTS = ['localhost', '127.0.0.1', 'host.docker.internal'];

type Env = { get(name: string): string | undefined };

export type ResendEndpoint = { ok: true; url: string } | { ok: false; reason: 'local_sink_not_configured' };

function hostedEndpoint(override: string | undefined): string {
  if (!override) return RESEND_ENDPOINT;
  try {
    const url = new URL(override);
    if (SINK_HOSTS.includes(url.hostname)) return url.toString();
  } catch {}
  return RESEND_ENDPOINT;
}

function localSink(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (!SINK_HOSTS.includes(url.hostname) || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function resolveResendEndpoint(env: Env = Deno.env): ResendEndpoint {
  if (isLocal(env.get('SUPABASE_URL'))) {
    const sink = localSink(env.get('RESEND_API_URL'));
    return sink ? { ok: true, url: sink } : { ok: false, reason: 'local_sink_not_configured' };
  }
  return { ok: true, url: hostedEndpoint(env.get('RESEND_API_URL')) };
}

export async function sendResendEmail(message: {
  to: string | string[];
  subject: string;
  text: string;
  // Optional: the waitlist confirmation is plain text only. An omitted html
  // is left out of the request entirely (JSON.stringify drops undefined).
  html?: string;
  from?: string;
  // Resend's Reply-To field (grant-waitlist-access sets it); omitted otherwise.
  reply_to?: string | string[];
  // Resend's attachments (grant-waitlist-access sends its App Store badge as
  // an inline image: content_id is referenced from the HTML as cid:<id>).
  attachments?: { filename: string; content: string; content_type?: string; content_id?: string }[];
  // A caller with its own dedicated key (moderation-monitor) passes it here;
  // everyone else uses RESEND_API_KEY. Never sent anywhere but the header.
  apiKey?: string;
}): Promise<EmailResult> {
  const { apiKey: dedicatedKey, ...content } = message;
  const apiKey = dedicatedKey ?? Deno.env.get('RESEND_API_KEY');
  const from = content.from || Deno.env.get('WAITLIST_FROM_EMAIL');
  if (!apiKey || !from) return { sent: false, reason: 'email_not_configured' };

  // Decided on every send, so no caller can skip it.
  const endpoint = resolveResendEndpoint();
  if (!endpoint.ok) return { sent: false, reason: endpoint.reason };

  let res: Response;
  try {
    res = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...content, from }),
    });
  } catch {
    return { sent: false, reason: 'resend_unreachable' };
  }

  let payload: { id?: unknown; name?: unknown } = {};
  try {
    payload = await res.json();
  } catch {
    // Non-JSON body — status code alone decides.
  }

  if (!res.ok) {
    return {
      sent: false,
      reason: 'resend_rejected',
      httpStatus: res.status,
      resendError: typeof payload.name === 'string' ? payload.name : undefined,
    };
  }
  return {
    sent: true,
    resendId: typeof payload.id === 'string' ? payload.id : null,
    httpStatus: res.status,
  };
}

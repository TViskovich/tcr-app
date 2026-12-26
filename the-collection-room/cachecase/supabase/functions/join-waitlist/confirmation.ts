// join-waitlist's confirmation email, sent through the shared Resend sender
// (_shared/resend.ts) like every other server-side email. It lives in its own
// module, apart from index.ts (which starts Deno.serve when imported), so the
// exact request can be tested without sending anything.
//
// Best-effort by design: never throws, and the caller ignores the result
// apart from these logs, so a failed email never fails the signup.
//
// Sender: WAITLIST_FROM_EMAIL (no `from` override, no Reply-To).
// Recipient: the normalized address join-waitlist validated. Content: the
// subject and plain-text body from waitlistConfirmationEmail, with no HTML.
// Resend's error message is not logged because it can echo the recipient;
// only the HTTP status and Resend's error name are.

import { type EmailResult, sendResendEmail } from '../_shared/resend.ts';
import { waitlistConfirmationEmail } from '../_shared/waitlist-confirmation-email.ts';

export async function sendWaitlistConfirmationEmail(
  name: string,
  email: string,
  send: typeof sendResendEmail = sendResendEmail,
): Promise<EmailResult> {
  const result = await send({ to: email, ...waitlistConfirmationEmail(name) });
  if (!result.sent) {
    switch (result.reason) {
      case 'email_not_configured':
        console.error('[join-waitlist] RESEND_API_KEY or WAITLIST_FROM_EMAIL not set; skipping confirmation email');
        break;
      case 'local_sink_not_configured':
        console.error('[join-waitlist] local stack without a local email sink (RESEND_API_URL); confirmation email not sent');
        break;
      case 'resend_rejected':
        console.error('[join-waitlist] Resend send failed:', result.httpStatus, result.resendError ?? 'unknown_error');
        break;
      case 'resend_unreachable':
        console.error('[join-waitlist] Resend request threw: resend_unreachable');
        break;
    }
  }
  return result;
}

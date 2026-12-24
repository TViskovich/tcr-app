// Unit tests for the waitlist confirmation email (join-waitlist). Pure
// rendering only: nothing is sent.
// Run: deno test --no-lock supabase/functions/_shared/waitlist-confirmation-email.test.ts
import { assert, assertEquals } from 'jsr:@std/assert@1';

import { waitlistConfirmationEmail } from './waitlist-confirmation-email.ts';

Deno.test('subject and body: the existing invite-only wording, brand in lowercase', () => {
  const { subject, text } = waitlistConfirmationEmail('Jordan');
  assertEquals(subject, "You're on the cachecase waitlist");
  assertEquals(
    text,
    `Hi Jordan,

You're officially on the cachecase waitlist. cachecase is currently invite-only, and we're sending invitations in waves — we'll email you again as soon as your access is granted.

Thanks for your patience,
The cachecase team`,
  );
});

Deno.test('no uppercase variant of the brand anywhere in the rendered email', () => {
  const { subject, text } = waitlistConfirmationEmail('Jordan');
  for (const part of [subject, text]) {
    const brands = part.match(/cachecases?/gi) ?? [];
    assert(brands.length > 0, 'the brand appears');
    for (const b of brands) assert(b === 'cachecase' || b === 'cachecases', `uppercase variant: ${b}`);
  }
  assertEquals(text.match(/cachecase/g)?.length, 3, 'body, invite-only sentence and signature');
});

Deno.test('the greeting uses the name as given', () => {
  assert(waitlistConfirmationEmail('Ana María').text.startsWith('Hi Ana María,\n\n'));
});

Deno.test('only subject and text are produced (sender and recipient stay with join-waitlist)', () => {
  assertEquals(Object.keys(waitlistConfirmationEmail('Jordan')).sort(), ['subject', 'text']);
});

// The waitlist confirmation email sent by join-waitlist after a new signup:
// subject and plain-text body (this email has no HTML version). Pure, so it
// can be tested without sending anything. The brand is written in lowercase,
// "cachecase", throughout, matching the invitation email.

export function waitlistConfirmationEmail(name: string) {
  return {
    subject: "You're on the cachecase waitlist",
    text:
      `Hi ${name},\n\n` +
      `You're officially on the cachecase waitlist. cachecase is currently invite-only, ` +
      `and we're sending invitations in waves — we'll email you again as soon as your access is granted.\n\n` +
      `Thanks for your patience,\nThe cachecase team`,
  };
}

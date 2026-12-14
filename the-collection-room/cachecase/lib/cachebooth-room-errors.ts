// CacheBooth chat rooms: the server's error tokens, classified, and the words
// shown for them. The database decides everything (supabase/migrations/
// 20261213130000_chat_room_message_rpcs.sql, 20261213140000_chat_room_
// moderation.sql); this only reads what it said.
//
// No React Native or path-alias imports, so it is unit-tested directly
// (lib/cachebooth-room-errors.test.ts).

export type ChatRoomErrorKind =
  // Not committed; the room is gone for this collector (launch gate off,
  // room archived or unlisted, membership or ban).
  | 'unavailable'
  | 'read_only'
  | 'muted'
  // 54000 with retry_after_seconds in the detail.
  | 'rate_limited'
  | 'slow_mode'
  | 'empty'
  | 'too_long'
  // The nonce was already used for a different or deleted message.
  | 'nonce_conflict'
  // A retry whose message is under moderation (CR2C).
  | 'message_unavailable'
  // delete_my_chat_room_message: not this collector's, or gone.
  | 'message_not_found'
  | 'account_inactive'
  | 'account_suspended'
  | 'policy'
  | 'session_expired'
  // The request may or may not have reached the server.
  | 'network'
  | 'unknown';

export type ChatRoomError = {
  kind: ChatRoomErrorKind;
  // Seconds to wait, for rate_limited and slow_mode.
  retryAfterSeconds: number | null;
};

type MaybeError = { message?: unknown; code?: unknown; details?: unknown } | null | undefined;

// "retry_after_seconds=12" (the RPC's DETAIL) → 12.
export function retryAfterSecondsOf(details: unknown): number | null {
  if (typeof details !== 'string') return null;
  const match = /retry_after_seconds=(\d+)/.exec(details);
  if (!match) return null;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

export function classifyChatRoomError(error: MaybeError): ChatRoomError {
  const message = typeof error?.message === 'string' ? error.message : '';
  const code = typeof error?.code === 'string' ? error.code : '';
  const of = (kind: ChatRoomErrorKind, retryAfterSeconds: number | null = null): ChatRoomError => ({
    kind,
    retryAfterSeconds,
  });
  switch (message) {
    case 'chat_room_unavailable':
      return of('unavailable');
    case 'chat_room_read_only':
      return of('read_only');
    case 'chat_muted':
      return of('muted');
    case 'rate_limited':
      return of('rate_limited', retryAfterSecondsOf(error?.details));
    case 'slow_mode':
      return of('slow_mode', retryAfterSecondsOf(error?.details));
    case 'chat_message_empty':
      return of('empty');
    case 'chat_message_too_long':
      return of('too_long');
    case 'chat_nonce_conflict':
      return of('nonce_conflict');
    case 'chat_message_unavailable':
      return of('message_unavailable');
    case 'chat_message_not_found':
      return of('message_not_found');
    case 'account_inactive':
      return of('account_inactive');
    case 'account_suspended':
      return of('account_suspended');
    case 'policy_acknowledgment_required':
      return of('policy');
    case 'not_authenticated':
      return of('session_expired');
  }
  if (code === 'PGRST301' || /jwt expired|invalid jwt/i.test(message)) return of('session_expired');
  if (/failed to fetch|network request failed|load failed|fetch failed|aborted|timeout/i.test(message)) {
    return of('network');
  }
  return of('unknown');
}

// What a refused or failed send means for the message:
//   'refused'   the server definitely did not store it: the text goes back to
//               the composer and a later send uses a new nonce;
//   'stored'    a retry found it already stored (under moderation, so the
//               RPC will not return it): it is not resent, and a refresh shows
//               the author's copy;
//   'uncertain' it may have been stored (network or unknown failure): it stays
//               as a failed send, retried only with the same nonce.
export function sendOutcomeOf(kind: ChatRoomErrorKind): 'refused' | 'stored' | 'uncertain' {
  if (kind === 'network' || kind === 'unknown') return 'uncertain';
  if (kind === 'message_unavailable') return 'stored';
  return 'refused';
}

function waitPhrase(seconds: number | null): string {
  if (!seconds) return 'in a moment';
  if (seconds < 60) return `in ${seconds} second${seconds === 1 ? '' : 's'}`;
  const minutes = Math.ceil(seconds / 60);
  return `in ${minutes} minute${minutes === 1 ? '' : 's'}`;
}

// Words for a refused or failed send.
export function sendErrorMessage(error: ChatRoomError): string {
  switch (error.kind) {
    case 'rate_limited':
      return `You’re sending messages quickly. You can send again ${waitPhrase(error.retryAfterSeconds)}.`;
    case 'slow_mode':
      return `Slow mode is on in this room. You can send again ${waitPhrase(error.retryAfterSeconds)}.`;
    case 'muted':
      return 'You’re muted in this room, so you can read messages but not send them.';
    case 'read_only':
      return 'This room is read-only right now.';
    case 'unavailable':
      return 'This chat room isn’t available.';
    case 'empty':
      return 'Write a message first.';
    case 'too_long':
      return 'Messages can be up to 2000 characters.';
    case 'nonce_conflict':
    case 'message_unavailable':
      return 'This message can’t be sent again.';
    case 'account_inactive':
      return 'Your account is scheduled for deletion, so this isn’t available. Cancel the deletion to use CacheCase again.';
    case 'account_suspended':
      return 'Your account is suspended, so this isn’t available.';
    case 'policy':
      return 'Review and accept CacheCase’s updated policies to continue.';
    case 'session_expired':
      return 'Your session has ended. Sign in again to send messages.';
    case 'network':
      return 'Not sent. Check your connection and tap to try again.';
    default:
      return 'Not sent. Tap to try again.';
  }
}

// "until Dec 14 at 4:30 PM" / "" for an indefinite restriction.
export function restrictionUntilPhrase(expiresAt: string | null, format: (date: Date) => string): string {
  if (!expiresAt) return '';
  const date = new Date(expiresAt);
  return Number.isNaN(date.getTime()) ? '' : ` until ${format(date)}`;
}

// The server token for an account-state error, for lib/account-errors.ts
// (which also asks the app to re-check the account), or '' for anything else.
export function accountErrorTokenOf(kind: ChatRoomErrorKind): string {
  if (kind === 'account_inactive') return 'account_inactive';
  if (kind === 'account_suspended') return 'account_suspended';
  if (kind === 'policy') return 'policy_acknowledgment_required';
  return '';
}

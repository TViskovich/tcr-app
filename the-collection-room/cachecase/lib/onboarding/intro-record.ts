// The introduction (the four onboarding screens) is shown once per ACCOUNT,
// after sign-in, once every account check has passed. These are the pure
// rules; lib/onboarding/intro-gate.ts applies them in the app.
//
// Completion record: the account's own Supabase Auth user_metadata, key
// INTRO_METADATA_KEY — readable and writable only by the signed-in collector
// (and the service role), so it follows the account to every device and
// survives sign-out and reinstalls. It is versioned: raising INTRO_VERSION
// offers a new introduction to accounts that completed an older one. A copy
// on the device (per account) covers a write that couldn't reach the server.
// Replays from the Dashboard (App Guide) never touch the record.
//
// Eligibility depends on the record alone (product decision, 2026-12-21):
// every account without a valid record — new or existing, whenever it was
// created — sees the introduction once.

export const INTRO_METADATA_KEY = 'cachecase_intro';
export const INTRO_VERSION = 1;

export type IntroOutcome = 'finished' | 'skipped';
export type IntroRecord = { version: number; completedAt: string; outcome: IntroOutcome };

/** A stored record, or null when absent or malformed. */
export function parseIntroRecord(value: unknown): IntroRecord | null {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  if (typeof r.version !== 'number' || !Number.isInteger(r.version) || r.version < 1) return null;
  if (typeof r.completedAt !== 'string' || Number.isNaN(Date.parse(r.completedAt))) return null;
  if (r.outcome !== 'finished' && r.outcome !== 'skipped') return null;
  return { version: r.version, completedAt: r.completedAt, outcome: r.outcome };
}

export function introComplete(record: IntroRecord | null, version = INTRO_VERSION): boolean {
  return !!record && record.version >= version;
}

export function makeIntroRecord(outcome: IntroOutcome, now: Date, version = INTRO_VERSION): IntroRecord {
  return { version, completedAt: now.toISOString(), outcome };
}

/**
 * Whether the introduction may be considered at all: signed in, not held on
 * password recovery, and the account confirmed active — not checking or
 * unknown, pending deletion, being deleted, suspended, or waiting on a policy
 * acknowledgment. Those screens always win.
 */
export function introAllowed(a: { signedIn: boolean; recoveryHold: boolean; lifecycle: string }): boolean {
  return a.signedIn && !a.recoveryHold && a.lifecycle === 'active';
}

export type IntroReason = 'unavailable' | 'completed' | 'completed_on_device' | 'first_run';
export type IntroDecision = { show: boolean; reason: IntroReason; syncDeviceRecord: boolean };

export function decideIntro(input: {
  /** The release gate: false in a build whose onboarding artwork isn't approved. */
  available: boolean;
  /** user_metadata[INTRO_METADATA_KEY] as the session (or server) has it. */
  server: unknown;
  /** This device's copy for the account. */
  device: unknown;
  version?: number;
}): IntroDecision {
  const version = input.version ?? INTRO_VERSION;
  if (!input.available) return { show: false, reason: 'unavailable', syncDeviceRecord: false };
  if (introComplete(parseIntroRecord(input.server), version)) return { show: false, reason: 'completed', syncDeviceRecord: false };
  if (introComplete(parseIntroRecord(input.device), version)) {
    return { show: false, reason: 'completed_on_device', syncDeviceRecord: true };
  }
  // No valid record anywhere: shown once, whenever the account was created.
  return { show: true, reason: 'first_run', syncDeviceRecord: false };
}

export const introDeviceKey = (userId: string) => `cachecase.intro.${userId}`;

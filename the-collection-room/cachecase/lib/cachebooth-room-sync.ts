// CacheBooth chat room synchronization (CR4): pure logic, no React Native.
//
// Realtime only says "this room changed" (see the migration
// 20261214130000_chat_room_realtime_signals.sql); content is always re-read
// through the secured RPCs. This module turns signals into re-reads:
//
//   parseChatSignal   a broadcast payload → what to re-read (or nothing);
//   SyncScheduler     coalesces bursts into one re-read at a time, so a busy
//                     room cannot start a refresh loop or overlapping reads;
//   reconnectDelayMs  bounded backoff for re-subscribing;
//   LocalLog          the app's own changes (a send returning, a deletion)
//                     made while a re-read was in flight, replayed on top of
//                     its result so a response that started earlier never
//                     undoes them.
import { mergeMessages, removeMessage, type RoomMessage } from './cachebooth-room-messages.ts';

export type ChatSignalKind = 'message' | 'change' | 'access';

// What a re-read covers:
//   newest  the newest page only (a new message);
//   window  the room, the collector's restrictions and every message already
//           loaded, older pages included (changes, access, reconnects).
export type SyncScope = 'newest' | 'window';

const KINDS: readonly ChatSignalKind[] = ['message', 'change', 'access'];

// The signal for this room, or null (another room, or a malformed payload).
// Anything beyond room_id and kind is ignored.
export function parseChatSignal(payload: unknown, roomId: string): ChatSignalKind | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as { room_id?: unknown; kind?: unknown };
  if (p.room_id !== roomId) return null;
  return KINDS.includes(p.kind as ChatSignalKind) ? (p.kind as ChatSignalKind) : null;
}

export function scopeForSignal(kind: ChatSignalKind): SyncScope {
  return kind === 'message' ? 'newest' : 'window';
}

export function widerScope(a: SyncScope | null, b: SyncScope): SyncScope {
  return a === 'window' || b === 'window' ? 'window' : 'newest';
}

type Timers = {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
};
const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

// One re-read at a time. Requests arriving while one runs are merged (the
// wider scope wins) into a single follow-up, started when it ends; requests
// arriving within `debounceMs` of each other start together. `immediate`
// skips the debounce (manual refresh, reconnect).
// A re-read taking longer than this is given up on (and redone, at most
// SYNC_MAX_TIMEOUTS times in a row until a re-read completes).
export const SYNC_RUN_TIMEOUT_MS = 20_000;
export const SYNC_MAX_TIMEOUTS = 3;

export class SyncScheduler {
  private queued: SyncScope | null = null;
  private running = false;
  private timer: unknown = null;
  private stopped = false;
  private readonly run: (scope: SyncScope) => Promise<void>;
  private readonly debounceMs: number;
  private readonly timers: Timers;
  private readonly runTimeoutMs: number;
  // Re-reads in a row that were given up on (see drain).
  private timeouts = 0;

  constructor(
    run: (scope: SyncScope) => Promise<void>,
    debounceMs = 250,
    timers: Timers = realTimers,
    runTimeoutMs = SYNC_RUN_TIMEOUT_MS,
  ) {
    this.run = run;
    this.debounceMs = debounceMs;
    this.timers = timers;
    this.runTimeoutMs = runTimeoutMs;
  }

  request(scope: SyncScope, immediate = false) {
    if (this.stopped) return;
    this.queued = widerScope(this.queued, scope);
    if (this.running) return;
    if (immediate) {
      if (this.timer !== null) this.timers.clearTimeout(this.timer);
      this.timer = null;
      void this.drain();
      return;
    }
    if (this.timer !== null) return;
    this.timer = this.timers.setTimeout(() => {
      this.timer = null;
      void this.drain();
    }, this.debounceMs);
  }

  get busy() {
    return this.running || this.queued !== null;
  }

  stop() {
    this.stopped = true;
    this.queued = null;
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    this.timer = null;
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queued !== null && !this.stopped) {
        const scope = this.queued;
        this.queued = null;
        let timer: unknown = null;
        const outcome = await Promise.race([
          this.run(scope).then(
            () => 'done' as const,
            // A failed re-read is reported by `run` itself; the next signal,
            // refresh or reconnect tries again.
            () => 'done' as const,
          ),
          new Promise<'timeout'>((resolve) => {
            timer = this.timers.setTimeout(() => resolve('timeout'), this.runTimeoutMs);
          }),
        ]);
        if (timer !== null) this.timers.clearTimeout(timer);
        if (outcome === 'timeout') {
          // A request stuck on a dead connection (after the device slept,
          // say) must not hold up every later re-read. `run` discards a
          // result that arrives after a newer re-read started; redo the work
          // as a full re-read, a bounded number of times in a row.
          this.timeouts += 1;
          if (this.timeouts <= SYNC_MAX_TIMEOUTS) this.queued = widerScope(this.queued, 'window');
        } else {
          this.timeouts = 0;
        }
      }
    } finally {
      this.running = false;
    }
  }
}

// Re-subscribe backoff: 1 s, 2 s, 4 s … capped at 30 s; after MAX attempts
// the room stops retrying until the app returns to the foreground or the
// collector refreshes.
export const RECONNECT_MAX_ATTEMPTS = 8;
export function reconnectDelayMs(attempt: number): number | null {
  if (attempt >= RECONNECT_MAX_ATTEMPTS) return null;
  return Math.min(30_000, 1000 * 2 ** Math.max(0, attempt));
}

export type LocalOp = { seq: number } & ({ kind: 'add'; message: RoomMessage } | { kind: 'remove'; id: string });

// The collector's own changes, in order. A re-read notes `mark()` when it
// starts and replays everything after it onto its result.
export class LocalLog {
  private seq = 0;
  private ops: LocalOp[] = [];

  mark(): number {
    return this.seq;
  }

  add(message: RoomMessage) {
    this.push({ seq: ++this.seq, kind: 'add', message });
  }

  remove(id: string) {
    this.push({ seq: ++this.seq, kind: 'remove', id });
  }

  replay(messages: readonly RoomMessage[], since: number): RoomMessage[] {
    let out: RoomMessage[] = [...messages];
    for (const op of this.ops) {
      if (op.seq <= since) continue;
      if (op.kind === 'remove') out = removeMessage(out, op.id);
      // Never replaces a row the server just returned: that copy is at least
      // as new (it may carry moderation state a send response does not).
      else if (!out.some((m) => m.id === op.message.id)) out = mergeMessages(out, [op.message]);
    }
    return out;
  }

  private push(op: LocalOp) {
    this.ops.push(op);
    if (this.ops.length > 100) this.ops = this.ops.slice(-100);
  }
}

// The newest message by someone else (for the new-message indicator).
export function newestFromOthers(messages: readonly RoomMessage[], userId: string | undefined): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].authorId !== userId) return messages[i].id;
  }
  return null;
}

// Detects signals Realtime failed to deliver. Database broadcasts are
// delivered at most once (a replication reconnect skips whatever committed
// meanwhile), so each lease renewal reports how many signals the server sent
// this viewer about the room; fewer received since the previous renewal means
// something was missed, and the caller re-reads everything.
//
// A signal still in flight at renewal time looks like a shortfall (one
// unneeded re-read, never a missed one). When it then arrives, it must not be
// credited to the next interval, or it would mask a signal lost there. So
// after a shortfall, up to that many signals arriving within LATE_SIGNAL_MS
// are taken as those late arrivals (already covered by the re-read) and not
// counted; later arrivals count normally.
export const LATE_SIGNAL_MS = 5_000;

export class SignalLedger {
  private received = 0;
  private baseSent: number | null = null;
  private baseReceived = 0;
  // Late arrivals still expected from the last shortfall, until lateUntil.
  private late = 0;
  private lateUntil = 0;

  // A signal for this room arrived.
  receive(now = Date.now()) {
    if (this.late > 0 && now <= this.lateUntil) {
      this.late -= 1;
      return;
    }
    this.received += 1;
  }

  // The lease was renewed and the server reports `sent` signals under it
  // (null: not reported). True when signals were missed since the previous
  // renewal. `fresh` (a new or lapsed lease, which is re-read anyway) just
  // starts counting again.
  renewed(sent: number | null, fresh = false, now = Date.now()): boolean {
    let shortfall = 0;
    let missed = false;
    if (!fresh && sent !== null && this.baseSent !== null) {
      const sentSince = sent - this.baseSent;
      const arrived = this.received - this.baseReceived;
      missed = sentSince < 0 || sentSince > arrived;
      shortfall = Math.max(0, sentSince - arrived);
    }
    this.baseSent = sent;
    this.baseReceived = this.received;
    this.late = shortfall;
    this.lateUntil = now + LATE_SIGNAL_MS;
    return missed;
  }

  // Forget the baseline (the lease was refused or the channel replaced).
  reset() {
    this.baseSent = null;
    this.late = 0;
  }
}

// The one line shown above the composer. A room notice (moderation, access,
// a refused send) always wins. A generic refresh failure is expected while
// the live connection is being re-established and says less than
// "Reconnecting…", so that yields while a reconnect is under way; any other
// history error (such as an earlier page failing) still shows.
export const REFRESH_ERROR = 'Couldn’t refresh messages. Check your connection and try again.';
export const RECONNECTING_LINE = 'Reconnecting…';
export const PAUSED_LINE = 'Live updates paused. Refresh from the ⋯ menu.';

export function composerNotice(
  notice: string | null | undefined,
  historyError: string | null,
  live: 'connecting' | 'live' | 'reconnecting' | 'paused',
): string | null {
  if (notice) return notice;
  if (live === 'reconnecting' && historyError === REFRESH_ERROR) return RECONNECTING_LINE;
  if (historyError) return historyError;
  if (live === 'reconnecting') return RECONNECTING_LINE;
  if (live === 'paused') return PAUSED_LINE;
  return null;
}

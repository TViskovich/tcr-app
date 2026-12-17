/// <reference types="node" />
// Unit tests for CacheBooth chat room synchronization (CR4).
// Run: node --test lib/cachebooth-room-sync.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RoomMessage } from './cachebooth-room-messages.ts';
import {
  composerNotice,
  LocalLog,
  PAUSED_LINE,
  RECONNECTING_LINE,
  REFRESH_ERROR,
  newestFromOthers,
  parseChatSignal,
  RECONNECT_MAX_ATTEMPTS,
  reconnectDelayMs,
  scopeForSignal,
  LATE_SIGNAL_MS,
  SignalLedger,
  SyncScheduler,
  widerScope,
  type SyncScope,
} from './cachebooth-room-sync.ts';

const ROOM = '6af69737-92e1-4e5c-9d49-f3c5032cc74a';

function msg(id: string, at: string, authorId = 'u1', moderation: RoomMessage['moderation'] = null): RoomMessage {
  return {
    id,
    roomId: ROOM,
    authorId,
    authorName: authorId,
    authorUsername: authorId,
    avatarUrl: null,
    badge: null,
    body: id,
    createdAt: at,
    clientNonce: null,
    moderation,
  } as RoomMessage;
}

// Manual timers: run(ms) fires everything due.
function fakeTimers() {
  let now = 0;
  let next = 1;
  const due = new Map<number, { at: number; fn: () => void }>();
  return {
    timers: {
      setTimeout: (fn: () => void, ms: number) => {
        const id = next++;
        due.set(id, { at: now + ms, fn });
        return id;
      },
      clearTimeout: (h: unknown) => void due.delete(h as number),
    },
    advance(ms: number) {
      now += ms;
      for (const [id, t] of [...due]) {
        if (t.at <= now) {
          due.delete(id);
          t.fn();
        }
      }
    },
  };
}
const tick = () => new Promise((r) => setImmediate(r));

test('parseChatSignal accepts only this room and known kinds', () => {
  assert.equal(parseChatSignal({ room_id: ROOM, kind: 'message', id: 'x' }, ROOM), 'message');
  assert.equal(parseChatSignal({ room_id: ROOM, kind: 'change' }, ROOM), 'change');
  assert.equal(parseChatSignal({ room_id: ROOM, kind: 'access' }, ROOM), 'access');
  assert.equal(parseChatSignal({ room_id: 'other', kind: 'message' }, ROOM), null);
  assert.equal(parseChatSignal({ room_id: ROOM, kind: 'typing' }, ROOM), null);
  assert.equal(parseChatSignal(null, ROOM), null);
  assert.equal(parseChatSignal('message', ROOM), null);
});

test('signals map to scopes; window is the wider scope', () => {
  assert.equal(scopeForSignal('message'), 'newest');
  assert.equal(scopeForSignal('change'), 'window');
  assert.equal(scopeForSignal('access'), 'window');
  assert.equal(widerScope(null, 'newest'), 'newest');
  assert.equal(widerScope('newest', 'window'), 'window');
  assert.equal(widerScope('window', 'newest'), 'window');
});

test('scheduler coalesces a burst into one re-read', async () => {
  const t = fakeTimers();
  const runs: SyncScope[] = [];
  const s = new SyncScheduler(async (scope) => void runs.push(scope), 250, t.timers);
  for (let i = 0; i < 20; i += 1) s.request('newest');
  t.advance(250);
  await tick();
  assert.deepEqual(runs, ['newest']);
});

test('scheduler: requests during a run make exactly one follow-up, widest scope', async () => {
  const t = fakeTimers();
  const runs: SyncScope[] = [];
  let release!: () => void;
  const s = new SyncScheduler(
    (scope) => {
      runs.push(scope);
      return runs.length === 1 ? new Promise<void>((r) => (release = r)) : Promise.resolve();
    },
    250,
    t.timers,
  );
  s.request('newest', true);
  await tick();
  s.request('newest');
  s.request('window');
  s.request('newest');
  assert.equal(runs.length, 1, 'never two at once');
  release();
  await tick();
  await tick();
  assert.deepEqual(runs, ['newest', 'window']);
});

test('scheduler: immediate skips the debounce; a failing run does not stop it', async () => {
  const t = fakeTimers();
  const runs: SyncScope[] = [];
  const s = new SyncScheduler(
    async (scope) => {
      runs.push(scope);
      if (runs.length === 1) throw new Error('network');
    },
    250,
    t.timers,
  );
  s.request('window', true);
  await tick();
  s.request('newest', true);
  await tick();
  assert.deepEqual(runs, ['window', 'newest']);
});

test('scheduler: a hung re-read is given up on and redone in full, a bounded number of times', async () => {
  const t = fakeTimers();
  const runs: SyncScope[] = [];
  const s = new SyncScheduler(
    (scope) => {
      runs.push(scope);
      return new Promise<void>(() => {}); // never settles (dead connection)
    },
    250,
    t.timers,
    1000,
  );
  s.request('newest', true);
  await tick();
  s.request('newest'); // arrives while stuck: waits, does not run alongside
  assert.equal(runs.length, 1);
  for (let i = 0; i < 6; i += 1) {
    t.advance(1000);
    await tick();
    await tick();
  }
  // The stuck run, then the queued request widened to a full re-read, then
  // the retries until three in a row had timed out; then it waits.
  assert.deepEqual(runs, ['newest', 'window', 'window', 'window']);
  assert.equal(s.busy, false);
  s.request('newest', true); // a later signal still gets through
  await tick();
  assert.equal(runs.length, 5);
});

test('scheduler: nothing runs after stop', async () => {
  const t = fakeTimers();
  const runs: SyncScope[] = [];
  const s = new SyncScheduler(async (scope) => void runs.push(scope), 250, t.timers);
  s.request('newest');
  s.stop();
  t.advance(1000);
  s.request('window', true);
  await tick();
  assert.deepEqual(runs, []);
});

test('reconnect backoff is bounded and gives up after the maximum', () => {
  assert.equal(reconnectDelayMs(0), 1000);
  assert.equal(reconnectDelayMs(1), 2000);
  assert.equal(reconnectDelayMs(4), 16000);
  assert.equal(reconnectDelayMs(5), 30000);
  assert.equal(reconnectDelayMs(RECONNECT_MAX_ATTEMPTS - 1), 30000);
  assert.equal(reconnectDelayMs(RECONNECT_MAX_ATTEMPTS), null);
});

test('LocalLog replays only changes made after a re-read started', () => {
  const log = new LocalLog();
  const before = msg('a', '2026-12-14T10:00:00.000001Z');
  log.add(before);
  const start = log.mark();
  const sent = msg('b', '2026-12-14T10:00:01.000001Z');
  log.add(sent);
  log.remove('c');
  const fetched = [msg('c', '2026-12-14T09:00:00.000001Z')];
  const out = log.replay(fetched, start);
  assert.deepEqual(out.map((m) => m.id), ['b'], 'send kept, deletion applied, older op not replayed');
});

test('LocalLog never overwrites a server row with a send response', () => {
  const log = new LocalLog();
  const start = log.mark();
  log.add(msg('a', '2026-12-14T10:00:00.000001Z', 'u1', null));
  const fromServer = [msg('a', '2026-12-14T10:00:00.000001Z', 'u1', 'hidden')];
  assert.equal(log.replay(fromServer, start)[0].moderation, 'hidden');
});

test('newestFromOthers skips own messages', () => {
  const list = [msg('a', '2026-12-14T10:00:00Z', 'ben'), msg('b', '2026-12-14T10:00:01Z', 'ana')];
  assert.equal(newestFromOthers(list, 'ana'), 'a');
  assert.equal(newestFromOthers(list, 'ben'), 'b');
  assert.equal(newestFromOthers([], 'ana'), null);
});

test('SignalLedger: fewer signals received than sent since the last renewal means a miss', () => {
  const l = new SignalLedger();
  assert.equal(l.renewed(5, true), false, 'first lease only sets the baseline');
  l.receive();
  l.receive();
  assert.equal(l.renewed(7), false, 'two sent, two received');
  l.receive();
  assert.equal(l.renewed(9), true, 'two sent, one received: missed');
  assert.equal(l.renewed(9), false, 'counting restarts after a miss');
  l.receive(); // a signal that was still in flight at the last renewal
  assert.equal(l.renewed(9), false, 'extra received is never a miss');
  assert.equal(l.renewed(2), true, 'counter went backwards (lease row recreated): re-read');
  assert.equal(l.renewed(null), false, 'not reported: no conclusion');
  assert.equal(l.renewed(3), false, 'no baseline after an unreported renewal');
  l.reset();
  assert.equal(l.renewed(10), false, 'after reset only the baseline is set');
});

test('SignalLedger: a late arrival cannot mask a signal lost in the next interval', () => {
  const l = new SignalLedger();
  l.renewed(0, true, 0);
  // B is sent just before a renewal and is still in flight: a shortfall, so
  // the client re-reads (which already covers B).
  assert.equal(l.renewed(1, false, 30_000), true);
  // B arrives a moment later; then A is sent but lost. Counted per interval,
  // B's arrival would offset A's loss (1 sent, 1 received); it must not.
  l.receive(30_200);
  assert.equal(l.renewed(2, false, 60_000), true, 'A was lost: re-read');
});

test('SignalLedger: only arrivals right after a shortfall are taken as late; no repeated re-reads', () => {
  const l = new SignalLedger();
  l.renewed(0, true, 0);
  assert.equal(l.renewed(1, false, 30_000), true, 'B lost (or late): re-read');
  l.receive(30_000 + LATE_SIGNAL_MS + 1); // C, well after the renewal: a new signal
  assert.equal(l.renewed(2, false, 60_000), false, 'C counts normally');
  l.receive(70_000);
  assert.equal(l.renewed(3, false, 90_000), false, 'steady traffic never triggers re-reads');
});

test('composerNotice: reconnecting outranks only the generic refresh error', () => {
  const older = 'Couldn’t load earlier messages. Scroll up to try again.';
  // While reconnecting, the generic refresh failure yields.
  assert.equal(composerNotice(null, REFRESH_ERROR, 'reconnecting'), RECONNECTING_LINE);
  // Once live (or not reconnecting), the refresh failure still shows.
  assert.equal(composerNotice(null, REFRESH_ERROR, 'live'), REFRESH_ERROR);
  assert.equal(composerNotice(null, REFRESH_ERROR, 'paused'), REFRESH_ERROR);
  // A specific history error is kept even during a reconnect.
  assert.equal(composerNotice(null, older, 'reconnecting'), older);
  // Room notices (moderation, access, refused sends) always win.
  assert.equal(composerNotice('You’re muted in this room.', REFRESH_ERROR, 'reconnecting'), 'You’re muted in this room.');
  assert.equal(composerNotice('You’re muted in this room.', null, 'paused'), 'You’re muted in this room.');
  // Live-state lines when nothing else is shown.
  assert.equal(composerNotice(null, null, 'reconnecting'), RECONNECTING_LINE);
  assert.equal(composerNotice(undefined, null, 'paused'), PAUSED_LINE);
  assert.equal(composerNotice(null, null, 'live'), null);
  assert.equal(composerNotice(null, null, 'connecting'), null);
});

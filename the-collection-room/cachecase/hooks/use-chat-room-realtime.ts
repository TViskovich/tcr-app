import type { RealtimeChannel } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  parseChatSignal,
  reconnectDelayMs,
  scopeForSignal,
  SignalLedger,
  type SyncScope,
} from '@/lib/cachebooth-room-sync';
import { unwatchChatRoom, watchChatRoom } from '@/lib/cachebooth-rooms-api';
import { supabase } from '@/lib/supabase';

// Live updates for one open chat room (CR4).
//
// The collector's private topic chat_user:<uid> carries only "room X changed"
// signals (20261214130000_chat_room_realtime_signals.sql); this hook turns
// them into re-reads through `requestSync`, which uses the secured RPCs. A
// subscription proves nothing about access: every re-read is authorized by
// the server, and losing access is learned from its answers.
//
// Order, so nothing is missed: subscribe → once subscribed and the room is
// readable, take a viewer lease (watch_chat_room) → then re-read the whole
// loaded window. Anything committed after the lease is signalled; anything
// before is in that re-read. The same sequence runs after every reconnect
// and on return to the foreground. The lease is renewed every 30 s while the
// room is open and not in the background, and released on leaving; if a
// renewal comes after the lease could have lapsed, everything is re-read.
//
// Missed deliveries: Realtime delivers database broadcasts at most once (a
// replication reconnect on the server skips whatever committed meanwhile),
// so each renewal also reports how many signals were sent under the lease;
// if fewer arrived, everything is re-read. A lost signal is thus repaired
// within one renewal interval, without polling.
//
// Reconnects: a channel error, timeout or close is retried with bounded
// backoff (1 s … 30 s, 8 attempts), then paused until the app returns to the
// foreground or the collector refreshes (`resume`). Callbacks from a previous
// account, room or attempt are ignored.

export type LiveState = 'connecting' | 'live' | 'reconnecting' | 'paused';

// The server's lease lasts 120 s: renewing every 30 s tolerates a few late
// timers before it lapses (and a lapse triggers a full re-read).
const LEASE_RENEW_MS = 30_000;

export function useChatRoomRealtime({
  roomId,
  userId,
  ready,
  requestSync,
}: {
  roomId: string | undefined;
  userId: string | undefined;
  // The room loaded and is readable (from the server's last answer).
  ready: boolean;
  requestSync: (scope: SyncScope, immediate?: boolean) => void;
}) {
  const [state, setState] = useState<LiveState>('connecting');
  // Bumped to (re)create the channel.
  const [attempt, setAttempt] = useState(0);
  // 'inactive' (Control Center, a system prompt, a notification banner)
  // still shows the room; only 'background' pauses the lease.
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  const failures = useRef(0);
  // Lease calls run one after another, so a release from a previous effect
  // run can never land after (and undo) the next lease.
  const leaseQueue = useRef<Promise<unknown>>(Promise.resolve());
  const requestRef = useRef(requestSync);
  const readyRef = useRef(ready);
  const [ledger] = useState(() => new SignalLedger());
  // This screen's own lease (20261217120000): the same account viewing the
  // room on another device keeps a separate one, so leaving here never ends
  // the lease there.
  const [clientId] = useState(() => Crypto.randomUUID());

  useEffect(() => {
    requestRef.current = requestSync;
    readyRef.current = ready;
  }, [requestSync, ready]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => setAppActive(next !== 'background'));
    return () => sub.remove();
  }, []);

  // The channel.
  useEffect(() => {
    if (!roomId || !userId) return;
    const topic = `chat_user:${userId}`;
    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;

    const fail = () => {
      if (cancelled || retry) return;
      const dead = channel;
      channel = null;
      if (dead) void supabase.removeChannel(dead);
      // Whatever was missed while down is picked up by a re-read now (and
      // again after re-subscribing).
      requestRef.current('window');
      const delay = reconnectDelayMs(failures.current);
      failures.current += 1;
      if (delay === null) {
        setState('paused');
        return;
      }
      setState('reconnecting');
      retry = setTimeout(() => {
        retry = null;
        if (!cancelled) setAttempt((n) => n + 1);
      }, delay);
    };

    (async () => {
      // supabase.channel(topic) returns an existing channel with the same
      // topic, including one still leaving; wait for it to go first.
      const stale = supabase.getChannels().find((c) => c.topic === `realtime:${topic}`);
      if (stale) await supabase.removeChannel(stale);
      if (cancelled) return;
      const created = supabase.channel(topic, { config: { private: true } });
      channel = created;
      created
        .on('broadcast', { event: 'chat_sync' }, ({ payload }) => {
          if (cancelled || channel !== created) return;
          const kind = parseChatSignal(payload, roomId);
          if (!kind) return;
          ledger.receive();
          requestRef.current(scopeForSignal(kind));
        })
        .subscribe((status) => {
          if (cancelled || channel !== created) return;
          if (status === 'SUBSCRIBED') {
            failures.current = 0;
            setState('live');
            // Not readable (yet): re-check now. Readable: the lease effect
            // takes the lease first, then re-reads.
            if (!readyRef.current) requestRef.current('window', true);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            fail();
          }
        });
    })();

    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
      if (channel) void supabase.removeChannel(channel);
      channel = null;
    };
  }, [roomId, userId, attempt, ledger]);

  // The viewer lease, while live, readable and in the foreground.
  const live = state === 'live';
  useEffect(() => {
    if (!roomId || !userId || !ready || !live || !appActive) return;
    let cancelled = false;
    // When the lease was last confirmed (null: not yet).
    let heldUntil: number | null = null;
    const renew = async () => {
      const before = Date.now();
      const call = leaseQueue.current.then(() => watchChatRoom(roomId, clientId));
      leaseQueue.current = call.catch(() => undefined);
      const result = await call;
      if (cancelled) return;
      if (!result.ok) {
        // Refused: access changed; the re-read finds out how.
        heldUntil = null;
        ledger.reset();
        requestRef.current('window', true);
        return;
      }
      // First lease, or the previous one may have lapsed (timers delayed,
      // JS suspended), or signals were sent that never arrived: re-read
      // everything.
      const fresh = heldUntil === null || before >= heldUntil;
      const missed = ledger.renewed(result.value.signals, fresh);
      if (fresh || missed) requestRef.current('window', true);
      heldUntil = Date.now() + Math.max(0, result.value.seconds * 1000 - 5000);
    };
    void renew();
    const timer = setInterval(() => void renew(), LEASE_RENEW_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
      // Not released here: losing access, a reconnect or the background let
      // it lapse, and a lapsed-but-recent lease still receives access signals
      // (so a reopened room is noticed). Leaving the room releases it below.
    };
  }, [roomId, userId, ready, live, appActive, ledger, clientId]);

  // Leaving the room (or switching account): release the lease.
  useEffect(() => {
    if (!roomId || !userId) return;
    return () => {
      leaseQueue.current = leaseQueue.current.then(() => unwatchChatRoom(roomId, clientId)).catch(() => undefined);
    };
  }, [roomId, userId, clientId]);

  // Back in the foreground after giving up: start again.
  useEffect(() => {
    if (!appActive) return;
    if (failures.current === 0) return;
    failures.current = 0;
    const timer = setTimeout(() => setAttempt((n) => n + 1), 0);
    return () => clearTimeout(timer);
  }, [appActive]);

  // Manual refresh: if live updates are down, try again now.
  const resume = useCallback(() => {
    if (state === 'live' || state === 'connecting') return;
    failures.current = 0;
    setAttempt((n) => n + 1);
  }, [state]);

  return { state, resume };
}

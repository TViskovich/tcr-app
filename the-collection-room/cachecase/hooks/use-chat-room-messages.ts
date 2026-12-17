import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';

import { brandChatRoom, type ChatRoom } from '@/components/cachebooth/chat-rooms';
import { accountErrorMessage } from '@/lib/account-errors';
import {
  accountErrorTokenOf,
  sendErrorMessage,
  sendOutcomeOf,
  type ChatRoomError,
  type ChatRoomErrorKind,
} from '@/lib/cachebooth-room-errors';
import {
  compareMessages,
  mergeMessages,
  mergeNewestPage,
  mergeWindow,
  olderPageCursor,
  prepareMessageBody,
  removeMessage,
  ROOM_PAGE_SIZE,
  pendingInPage,
  type PendingSend,
  type RoomMessage,
} from '@/lib/cachebooth-room-messages';
import { LocalLog, REFRESH_ERROR, SyncScheduler, type SyncScope } from '@/lib/cachebooth-room-sync';
import {
  deleteMyChatRoomMessage,
  fetchChatRoom,
  fetchMyRoomRestrictions,
  findMyChatRoomMessage,
  listChatRoomMessages,
  sendChatRoomMessage,
  type Result,
  type RoomRestriction,
} from '@/lib/cachebooth-rooms-api';

// One chat room's data for the signed-in collector: the room, their own
// restrictions, the message history (newest page first, older pages on
// demand) and their sends. Everything is read from the server; nothing is
// persisted on the device, so a restart, another account or lost access never
// shows stale messages. State is scoped to (account, room): a change of either
// clears it, and responses for a previous scope are dropped.
//
// Re-reads (CR4): entry, refresh, focus, foreground, reconnects and Realtime
// signals all go through one SyncScheduler, so at most one re-read runs at a
// time and bursts coalesce. Two scopes:
//   newest  the newest page (a new message was posted);
//   window  the room, the collector's restrictions and every message already
//           loaded, older pages included (so a deletion, moderation or
//           restore of an older message shows too), within a page budget.
// The collector's own changes made while a re-read is in flight (a send
// returning, a deletion) are replayed onto its result (LocalLog), so an older
// response never undoes them or overwrites newer moderation state.
//
// Sends: each new message gets a fresh client nonce. A send whose outcome is
// uncertain (network or unknown failure) stays as a failed PendingSend and is
// retried only with the SAME nonce and body, which the server answers with the
// stored message instead of a duplicate. Only one send is unresolved at a time.
// A successful send means the server stored the message; it does not mean
// every member can see it (blocks and moderation hide messages from others).

export type RoomAccess =
  | { status: 'loading' }
  | { status: 'ready'; room: ChatRoom }
  // Not readable: gate off, not listed, archived, banned, or account state.
  | { status: 'unavailable'; message: string; ban: RoomRestriction | null }
  | { status: 'error'; message: string };

export type SendNotice = {
  message: string;
  // Epoch ms until which Send stays disabled (rate limit or slow mode).
  until: number | null;
};

export type SendResult = { sent: true } | { sent: false; restoreText: string | null };

const LOAD_ERROR = 'Couldn’t load this chat room. Check your connection and try again.';
const UNAVAILABLE = 'This chat room isn’t available.';
// setTimeout's ceiling; a longer mute or ban is re-checked on the next refresh.
const MAX_TIMER_MS = 2 ** 31 - 1;
// A window re-read pages through what is loaded in pages sized to it (at
// least a normal page, at most the server's maximum of 100), at most 10 pages,
// and nothing older than what was loaded is added (so a re-read never grows
// the list on its own). Anything loaded beyond that budget is dropped rather
// than left unchecked (see mergeWindow); it loads again on scroll.
const WINDOW_PAGE_SIZE = 100;
const WINDOW_MAX_PAGES = 10;

type Cursor = { createdAt: string; id: string };

// The newest messages down to (and including) `boundary`, the oldest message
// already loaded (`loaded` of them); just the newest page when nothing older
// is loaded. `complete`: it reached `boundary` (or the start of the room)
// within the page budget.
async function fetchWindow(
  roomId: string,
  boundary: Cursor | null,
  loaded: number,
): Promise<Result<{ messages: RoomMessage[]; hasOlder: boolean; complete: boolean }>> {
  const pageSize = boundary ? Math.min(WINDOW_PAGE_SIZE, Math.max(ROOM_PAGE_SIZE, loaded)) : ROOM_PAGE_SIZE;
  let cursor: Cursor | null = null;
  let messages: RoomMessage[] = [];
  let full = false;
  let complete = false;
  for (let i = 0; i < WINDOW_MAX_PAGES; i += 1) {
    const page = await listChatRoomMessages(roomId, cursor, pageSize);
    if (!page.ok) return page;
    messages = [...page.value.messages, ...messages];
    full = page.value.full;
    const oldest = page.value.messages[0];
    if (!full || !boundary || !oldest || compareMessages(oldest, boundary) <= 0) {
      complete = true;
      break;
    }
    cursor = { createdAt: oldest.createdAt, id: oldest.id };
  }
  if (boundary) {
    const kept = messages.filter((m) => compareMessages(m, boundary) >= 0);
    if (kept.length < messages.length) return { ok: true, value: { messages: kept, hasOlder: true, complete } };
  }
  return { ok: true, value: { messages, hasOlder: full, complete } };
}

export function useChatRoomMessages(roomId: string | undefined, userId: string | undefined) {
  const [access, setAccess] = useState<RoomAccess>({ status: 'loading' });
  const [mute, setMute] = useState<RoomRestriction | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingSend | null>(null);
  const [lastSentId, setLastSentId] = useState<string | null>(null);
  const [notice, setNotice] = useState<SendNotice | null>(null);
  // Timestamps are labelled relative to the last load.
  const [now, setNow] = useState(() => new Date());

  // False once unmounted: late responses are dropped. The screen remounts
  // this hook for each (account, room), so nothing carries across either.
  const alive = useRef(true);
  // Bumped whenever access is lost, so an older page still in flight is dropped.
  const accessGeneration = useRef(0);
  const loadGeneration = useRef(0);
  const pendingRef = useRef<PendingSend | null>(null);
  const sendingRef = useRef(false);
  const olderRef = useRef(false);
  const messagesRef = useRef<RoomMessage[]>([]);
  const hasOlderRef = useRef(false);
  // Whether the room has loaded at least once (failures then keep what is
  // shown instead of replacing the screen with an error).
  const readyRef = useRef(false);
  const [log] = useState(() => new LocalLog());
  const runRef = useRef<(scope: SyncScope) => Promise<void>>(async () => {});
  const schedulerRef = useRef<SyncScheduler | null>(null);

  useEffect(() => {
    alive.current = true;
    const scheduler = new SyncScheduler((scope) => runRef.current(scope));
    schedulerRef.current = scheduler;
    return () => {
      alive.current = false;
      scheduler.stop();
      schedulerRef.current = null;
    };
  }, []);

  // Ask for a re-read. `immediate` skips the short coalescing delay.
  const requestSync = useCallback((scope: SyncScope, immediate = false) => {
    schedulerRef.current?.request(scope, immediate);
  }, []);

  const updatePending = useCallback((next: PendingSend | null) => {
    pendingRef.current = next;
    setPending(next);
  }, []);
  // Computed from the ref, not inside a state updater, so the new list is
  // known immediately (pagination and hasOlder read it right away).
  const updateMessages = useCallback((next: (prev: RoomMessage[]) => RoomMessage[]) => {
    const value = next(messagesRef.current);
    messagesRef.current = value;
    setMessages(value);
    return value;
  }, []);

  // Access is gone (or never was): drop the history so none of it lingers.
  const loseAccess = useCallback(
    (message: string, ban: RoomRestriction | null) => {
      loadGeneration.current += 1;
      accessGeneration.current += 1;
      readyRef.current = false;
      messagesRef.current = [];
      setMessages([]);
      setHasOlder(false);
      updatePending(null);
      setLastSentId(null);
      setNotice(null);
      setMute(null);
      setAccess({ status: 'unavailable', message, ban });
    },
    [updatePending],
  );

  const accountMessage = (kind: ChatRoomErrorKind) => accountErrorMessage({ message: accountErrorTokenOf(kind) });

  // The pending send turned out to be stored (messageId), or stored and since
  // deleted (null): it is no longer pending, and is never resent.
  const resolvePending = useCallback(
    (nonce: string, messageId: string | null) => {
      if (pendingRef.current?.nonce !== nonce) return;
      updatePending(null);
      if (messageId) setLastSentId(messageId);
    },
    [updatePending],
  );

  // One re-read (run only by the scheduler, never two at once).
  const sync = useCallback(
    async (requested: SyncScope) => {
      if (!roomId || !userId) return;
      // Until the room has loaded, every re-read is a full one.
      const scope: SyncScope = readyRef.current ? requested : 'window';
      const mine = ++loadGeneration.current;
      const current = () => alive.current && mine === loadGeneration.current;
      const since = log.mark();
      const boundary = scope === 'window' && readyRef.current ? olderPageCursor(messagesRef.current) : null;
      // A send left uncertain (failed): ask the server whether it has it,
      // alongside the page, so it never shows twice.
      const unresolved = pendingRef.current?.state === 'failed' ? pendingRef.current : null;

      const [roomResult, restrictions, page, found] = await Promise.all([
        scope === 'window' ? fetchChatRoom(roomId) : Promise.resolve(null),
        scope === 'window' ? fetchMyRoomRestrictions(roomId) : Promise.resolve(null),
        scope === 'window'
          ? fetchWindow(roomId, boundary, messagesRef.current.length)
          : listChatRoomMessages(roomId, null, ROOM_PAGE_SIZE).then((r) =>
              r.ok
                ? { ok: true as const, value: { messages: r.value.messages, hasOlder: r.value.full, complete: true } }
                : r,
            ),
        unresolved ? findMyChatRoomMessage(roomId, unresolved.nonce) : Promise.resolve(null),
      ]);
      if (!current()) return;
      const ban = restrictions?.ok ? (restrictions.value.find((r) => r.kind === 'ban') ?? null) : null;

      // Account state first: the app shows its own screen for these.
      for (const result of [roomResult, restrictions, page]) {
        if (result && !result.ok) {
          const message = accountMessage(result.error.kind);
          if (message) return loseAccess(message, null);
        }
      }
      if ((roomResult?.ok && !roomResult.value) || (!page.ok && page.error.kind === 'unavailable')) {
        return loseAccess(UNAVAILABLE, ban);
      }
      if ((roomResult && (!roomResult.ok || !roomResult.value)) || !page.ok) {
        // Keep what is on screen after a failed re-read; say so.
        if (readyRef.current) {
          setHistoryError(REFRESH_ERROR);
        } else {
          setAccess({ status: 'error', message: LOAD_ERROR });
        }
        return;
      }

      setHistoryError(null);
      if (roomResult?.ok && roomResult.value) setAccess({ status: 'ready', room: brandChatRoom(roomResult.value) });
      if (restrictions?.ok) setMute(restrictions.value.find((r) => r.kind === 'mute') ?? null);
      setNow(new Date());

      // Reconcile the pending send by its nonce (the list returns the
      // caller's own nonces), never by time or text.
      const pending = pendingRef.current;
      const inPage = pendingInPage(pending, page.value.messages);
      let fetched = page.value.messages;
      if (inPage.outcome === 'in_flight') {
        // Its send has not returned yet: show it once, when it does.
        fetched = fetched.filter((m) => m.id !== inPage.messageId);
      } else if (inPage.outcome === 'stored' && pending) {
        resolvePending(pending.nonce, inPage.messageId);
      }
      // Older than what was read (or left out of it): the lookup.
      let extra: RoomMessage[] = [];
      if (unresolved && pendingRef.current?.nonce === unresolved.nonce && found && found.ok && found.value) {
        resolvePending(unresolved.nonce, found.value.message?.id ?? null);
        if (found.value.message) extra = [found.value.message];
      }

      let hasMore = page.value.hasOlder;
      updateMessages((prev) => {
        let next: RoomMessage[];
        if (scope === 'newest' || !readyRef.current) {
          next = mergeNewestPage(prev, fetched, page.value.hasOlder);
          // Older pages kept (the page reached back into them): their answer stands.
          if (next.length > fetched.length) hasMore = hasOlderRef.current;
        } else {
          // The window is authoritative for everything it covers (see
          // mergeWindow for what happens to rows older than it).
          const merged = mergeWindow(prev, fetched, page.value.hasOlder, page.value.complete);
          next = merged.messages;
          if (merged.keptOlder) hasMore = hasOlderRef.current;
        }
        return log.replay(mergeMessages(next, extra), since);
      });
      readyRef.current = true;
      hasOlderRef.current = hasMore;
      setHasOlder(hasMore);
    },
    [roomId, userId, log, loseAccess, updateMessages, resolvePending],
  );

  useEffect(() => {
    runRef.current = sync;
  }, [sync]);

  const refresh = useCallback(() => requestSync('window', true), [requestSync]);
  const initialLoad = useCallback(() => requestSync('window', true), [requestSync]);

  const loadOlder = useCallback(async () => {
    if (!roomId || !hasOlder || olderRef.current) return;
    const cursor = olderPageCursor(messagesRef.current);
    if (!cursor) return;
    olderRef.current = true;
    setLoadingOlder(true);
    const myAccess = accessGeneration.current;
    const syncsBefore = loadGeneration.current;
    const result = await listChatRoomMessages(roomId, cursor, ROOM_PAGE_SIZE);
    if (!alive.current) return;
    olderRef.current = false;
    setLoadingOlder(false);
    if (myAccess !== accessGeneration.current) return;
    if (!result.ok) {
      if (result.error.kind === 'unavailable') return loseAccess(UNAVAILABLE, null);
      const message = accountMessage(result.error.kind);
      if (message) return loseAccess(message, null);
      setHistoryError('Couldn’t load earlier messages. Scroll up to try again.');
      return;
    }
    setHistoryError(null);
    updateMessages((prev) => mergeMessages(result.value.messages, prev));
    hasOlderRef.current = result.value.full;
    setHasOlder(result.value.full);
    // A re-read started while this page was in flight did not cover it (its
    // range was fixed when it started), yet a change it was sent for may be
    // newer than this page: re-read once more, now including it.
    if (loadGeneration.current !== syncsBefore) requestSync('window');
  }, [roomId, hasOlder, loseAccess, updateMessages, requestSync]);

  // A mute with an end time: re-check when it should end.
  useEffect(() => {
    if (!mute?.expiresAt) return;
    const wait = Date.parse(mute.expiresAt) - Date.now() + 1000;
    if (!Number.isFinite(wait) || wait > MAX_TIMER_MS) return;
    const timer = setTimeout(() => requestSync('window', true), Math.max(wait, 1000));
    return () => clearTimeout(timer);
  }, [mute, requestSync]);

  // A ban with an end time: re-check when it should end (no database write
  // happens then, so no signal arrives).
  const banExpiresAt = access.status === 'unavailable' ? (access.ban?.expiresAt ?? null) : null;
  useEffect(() => {
    if (!banExpiresAt) return;
    const wait = Date.parse(banExpiresAt) - Date.now() + 1000;
    if (!Number.isFinite(wait) || wait > MAX_TIMER_MS) return;
    const timer = setTimeout(() => requestSync('window', true), Math.max(wait, 1000));
    return () => clearTimeout(timer);
  }, [banExpiresAt, requestSync]);

  // Clear a send cooldown when it ends.
  useEffect(() => {
    if (!notice?.until) return;
    const timer = setTimeout(() => setNotice(null), Math.max(notice.until - Date.now(), 0));
    return () => clearTimeout(timer);
  }, [notice]);

  const handleSendFailure = useCallback(
    (attempt: PendingSend, error: ChatRoomError): SendResult => {
      const outcome = sendOutcomeOf(error.kind);
      if (outcome === 'uncertain') {
        updatePending({ ...attempt, state: 'failed' });
        return { sent: false, restoreText: null };
      }
      updatePending(null);
      if (outcome === 'stored') {
        // Stored, but held for moderation: refresh shows the author's copy.
        void refresh();
        return { sent: false, restoreText: null };
      }
      const account = accountMessage(error.kind);
      if (account) {
        loseAccess(account, null);
        return { sent: false, restoreText: attempt.body };
      }
      if (error.kind === 'unavailable') {
        loseAccess(UNAVAILABLE, null);
        // Re-check: a ban, the gate, or the room's state.
        void refresh();
        return { sent: false, restoreText: null };
      }
      if (error.kind === 'muted' || error.kind === 'read_only') void refresh();
      const until = error.retryAfterSeconds ? Date.now() + error.retryAfterSeconds * 1000 : null;
      setNotice({ message: sendErrorMessage(error), until });
      return { sent: false, restoreText: attempt.body };
    },
    [refresh, loseAccess, updatePending],
  );

  // One attempt for the pending send (new, or a retry with the same nonce).
  const attemptSend = useCallback(
    async (attempt: PendingSend): Promise<SendResult> => {
      if (!roomId || !userId) return { sent: false, restoreText: null };
      sendingRef.current = true;
      updatePending({ ...attempt, state: 'sending' });
      setNotice(null);
      const result = await sendChatRoomMessage(roomId, attempt.body, attempt.nonce);
      if (!alive.current) return { sent: false, restoreText: null };
      sendingRef.current = false;

      if (result.ok) {
        // Merged by server id: if a refresh already resolved this send, the
        // row it showed is replaced, not duplicated. Send returns no my_*
        // columns; the nonce is this send's own.
        resolvePending(attempt.nonce, result.value.id);
        setLastSentId(result.value.id);
        const stored = { ...result.value, clientNonce: attempt.nonce };
        log.add(stored);
        // A copy already shown (from a re-read) is at least as new: keep it.
        updateMessages((prev) => (prev.some((m) => m.id === stored.id) ? prev : mergeMessages(prev, [stored])));
        return { sent: true };
      }
      // A refresh resolved it meanwhile (it was stored): nothing to report.
      if (pendingRef.current?.nonce !== attempt.nonce) return { sent: false, restoreText: null };
      return handleSendFailure(attempt, result.error);
    },
    [roomId, userId, log, updatePending, updateMessages, handleSendFailure, resolvePending],
  );

  // A new message. Returns whether it was stored; on a definite refusal the
  // text to put back in the composer.
  const send = useCallback(
    async (text: string): Promise<SendResult> => {
      const body = prepareMessageBody(text);
      if (!body || sendingRef.current || pendingRef.current) return { sent: false, restoreText: null };
      if (notice?.until && notice.until > Date.now()) return { sent: false, restoreText: text };
      return attemptSend({ nonce: Crypto.randomUUID(), body, createdAt: new Date().toISOString(), state: 'sending' });
    },
    [attemptSend, notice],
  );

  // Retry the failed send: same nonce, same body.
  const retryPending = useCallback(async () => {
    const failed = pendingRef.current;
    if (!failed || failed.state !== 'failed' || sendingRef.current) return;
    await attemptSend(failed);
  }, [attemptSend]);

  // Give up on the failed send and edit it instead. Only once the server
  // confirms it does NOT have it: if it does, it simply counts as sent.
  // Returns the text for the composer, or null when nothing should change.
  const editPending = useCallback(async (): Promise<
    { kind: 'edit'; text: string } | { kind: 'already_sent' } | { kind: 'unknown' }
  > => {
    const failed = pendingRef.current;
    if (!roomId || !userId || !failed || failed.state !== 'failed') return { kind: 'unknown' };
    const found = await findMyChatRoomMessage(roomId, failed.nonce);
    if (!alive.current || pendingRef.current?.nonce !== failed.nonce) return { kind: 'unknown' };
    if (!found.ok) return { kind: 'unknown' };
    if (found.value) {
      // Stored after all (perhaps since deleted elsewhere): never resend it.
      resolvePending(failed.nonce, found.value.message?.id ?? null);
      const message = found.value.message;
      if (message) {
        log.add(message);
        updateMessages((prev) => mergeMessages(prev, [message]));
      }
      return { kind: 'already_sent' };
    }
    updatePending(null);
    return { kind: 'edit', text: failed.body };
  }, [roomId, userId, log, updatePending, updateMessages, resolvePending]);

  const deleteMessage = useCallback(
    async (messageId: string): Promise<{ ok: true } | { ok: false; message: string }> => {
      const result = await deleteMyChatRoomMessage(messageId);
      if (!alive.current) return { ok: true };
      if (result.ok || result.error.kind === 'message_not_found') {
        log.remove(messageId);
        updateMessages((prev) => removeMessage(prev, messageId));
        return { ok: true };
      }
      const account = accountMessage(result.error.kind);
      if (account) {
        loseAccess(account, null);
        return { ok: false, message: account };
      }
      if (result.error.kind === 'unavailable') {
        loseAccess(UNAVAILABLE, null);
        return { ok: false, message: UNAVAILABLE };
      }
      return {
        ok: false,
        message:
          result.error.kind === 'network'
            ? 'Couldn’t delete this message. Check your connection and try again.'
            : 'Couldn’t delete this message. Please try again.',
      };
    },
    [log, loseAccess, updateMessages],
  );

  return {
    access,
    mute,
    messages,
    hasOlder,
    loadingOlder,
    historyError,
    pending,
    lastSentId,
    notice,
    now,
    initialLoad,
    refresh,
    requestSync,
    loadOlder,
    send,
    retryPending,
    editPending,
    deleteMessage,
  };
}

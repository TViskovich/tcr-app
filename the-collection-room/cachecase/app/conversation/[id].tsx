import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ViewToken,
} from 'react-native';

import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CacheCaseLogo } from '@/components/brand/cachecase-logo';
import { AttachmentSheet } from '@/components/conversation/attachment-sheet';
import { ConversationBlockMenu } from '@/components/conversation/conversation-block-menu';
import { useReportFlow } from '@/components/moderation/report-sheet';
import { ConversationComposer } from '@/components/conversation/conversation-composer';
import { ConversationHeader } from '@/components/conversation/conversation-header';
import { DmImageAttachment } from '@/components/conversation/dm-image-attachment';
import { DmItemAttachmentCard } from '@/components/conversation/dm-item-attachment-card';
import { GroupAvatar } from '@/components/conversation/group-avatar';
import { CHAT } from '@/components/conversation/conversation-theme';
import { MessageBubble } from '@/components/conversation/message-bubble';
import { type PhotoFlowState, type PhotoSource, PhotoConfirmSheet } from '@/components/conversation/photo-confirm-sheet';
import { ShareItemPicker } from '@/components/conversation/share-item-picker';
import { TypingIndicator } from '@/components/conversation/typing-indicator';
import { ItemPhotoViewerModal } from '@/components/item-detail/item-photo-viewer-modal';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { useConversationTyping } from '@/hooks/use-conversation-typing';
import { useScrollResponsiveNavbar } from '@/hooks/use-scroll-responsive-navbar';
import { accountErrorMessage } from '@/lib/account-errors';
import { useAuth } from '@/lib/auth';
import {
  type DmItemPreviewState,
  fetchDmItemPreviews,
  MESSAGE_COLUMNS,
} from '@/lib/dm-attachments';
import { useMessageBadgeRefresh } from '@/lib/message-badge-context';
import { dmImagePath, prepareDmImage, type PreparedDmImage, removeDmImage, uploadDmImage } from '@/lib/dm-images';
import {
  attachmentColumns,
  type DmAttachmentInput,
  type DmMessage,
  stampSenderReadCursor,
  writeDmMessage,
} from '@/lib/dm-send';
import {
  accessLostCopy,
  canSeeConversation,
  type ConversationMeta,
  fetchGroupRoster,
  groupTitle,
  knownConversationKinds,
  loadConversationMeta,
  memberName,
} from '@/lib/group-chat';
import { navigateToProfile } from '@/lib/profile-navigation';
import { supabase } from '@/lib/supabase';
import { BLOCK_COPY, blockCollector, getBlockStatus, subscribeBlockChanges, unblockCollector } from '@/lib/user-blocks';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';
import { BETA_FEATURES } from '@/lib/beta-features';
import { resetSignedImageNegatives } from '@/lib/persisted-signed-url-cache';

// Extra clearance so the composer sits above the globally-rendered floating
// tab bar (components/navigation/global-floating-tab-bar.tsx, rendered as a
// root-level sibling of every screen outside app/(tabs) — it is NOT part of
// this screen's own view tree, so it doesn't get pushed up by
// KeyboardAvoidingView). Without this, the composer sits underneath that
// bar's touch-absorbing surface whenever the keyboard is closed, and taps
// meant for the input/Send button land on the tab bar's inert background
// instead. Applied only while the keyboard is closed; once it's open the
// composer hugs the keyboard exactly as before, with no dead gap. Same
// TAB_BAR_CLEARANCE pattern already used by app/post/[id].tsx for its
// comment input bar.
const TAB_BAR_CLEARANCE = TAB_BAR_HEIGHT + 16;

// Below this distance (px) from the bottom of the message list, a freshness
// refresh (poll/focus) auto-scrolls to a newly-arrived message; beyond it,
// the user is treated as reading older history and left undisturbed.
const NEAR_BOTTOM_THRESHOLD = 90;
// "On screen" for the opening reveal: at least half of the newest row.
const NEWEST_VIEWABILITY = { itemVisiblePercentThreshold: 50 };

type Message = DmMessage;

// 'not_shareable' = the server's item_not_shareable rejection (definitive,
// nothing committed) — reported separately so the picker can say so.
type SendOutcome = 'sent' | 'failed' | 'not_shareable' | 'pending' | 'skipped';

type OtherUser = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

// Bubble timestamps are time-only — the calendar day is carried by the
// centered day separator rendered above the first message of each day.
function formatBubbleTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function isSameDay(a: string, b: string) {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

// Value written to the viewer's own conversation_participants.last_read_at:
// the server-assigned created_at of the newest message actually loaded on
// screen, not the device clock. The peer's "Read" status compares this
// cursor against messages.created_at (also server time), so a skewed phone
// clock can neither hide a real read nor fake one for a message not yet
// seen. The unread badge (hooks/use-unread-messages.ts) compares
// conversations.last_message_at (server time) with a strict >, so an equal
// cursor still clears it.
function readCursorFor(list: Message[]) {
  return list.length ? list[list.length - 1].created_at : new Date().toISOString();
}

function formatDayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : null),
  });
}

export default function ConversationScreen() {
  const {
    id: convId,
    otherUsername: paramUsername,
    otherDisplayName: paramDisplayName,
  } = useLocalSearchParams<{ id: string; otherUsername?: string; otherDisplayName?: string }>();

  const { session } = useAuth();
  const currentUserId = session?.user?.id;
  const insets = useSafeAreaInsets();
  const refreshMessageBadge = useMessageBadgeRefresh();
  // A chat thread, not a browsing list — no scroll-hide effect (would
  // fight the thread's own auto-scroll-to-bottom behavior), but still
  // resets the shared navbar to visible on focus.
  useScrollResponsiveNavbar({ enabled: false });

  const [otherUser, setOtherUser] = useState<OtherUser | null>(null);
  // The other participant's read cursor (their conversation_participants.
  // last_read_at) — drives the Sent/Read status on my newest outgoing
  // message. Refreshed by the initial load and every loadMessages call
  // (focus, 5s poll, foreground, pull-to-refresh). Readable only because
  // the existing participant-gated RLS already exposes the other
  // participant's row (the load below already selects its user_id).
  const [peerReadAt, setPeerReadAt] = useState<string | null>(null);
  // The conversation's kind/name and members (lib/group-chat.ts). For a
  // group, the header, sender names and Group Info come from here; a DM
  // still uses otherUser exactly as before.
  const [meta, setMeta] = useState<ConversationMeta | null>(null);
  const isGroup = meta?.kind === 'group';
  const isGroupRef = useRef(false);
  useEffect(() => {
    isGroupRef.current = isGroup;
  }, [isGroup]);
  // Latest meta for the poll callback (group roster refresh).
  const metaRef = useRef<ConversationMeta | null>(null);
  useEffect(() => {
    metaRef.current = meta;
  }, [meta]);
  // Remember what this conversation was while it is visible, so a later
  // open that finds it gone can still say "group" (no server lookup).
  const metaKind = meta?.kind ?? null;
  useEffect(() => {
    if (currentUserId && convId && metaKind) knownConversationKinds.remember(currentUserId, convId, metaKind);
  }, [currentUserId, convId, metaKind]);
  // Profiles of people who sent messages but are no longer members (left or
  // removed), so their old messages still show who wrote them.
  const [formerSenders, setFormerSenders] = useState<Map<string, OtherUser>>(() => new Map());
  const requestedSenderIdsRef = useRef<Set<string>>(new Set());
  // The signed-in user can no longer see this conversation (removed from a
  // group, left, or it was deleted): the thread and composer give way to an
  // explanation.
  const [accessLost, setAccessLost] = useState(false);
  // A send was refused because the conversation is read-only (the other
  // account was permanently deleted after this screen loaded).
  const [sendClosed, setSendClosed] = useState(false);
  // Collector blocking (lib/user-blocks.ts), direct conversations only.
  // blockedByMe: the viewer blocked the other collector (null = unknown).
  // peerHidden: the other collector's profile isn't visible while this
  // conversation still is — only possible when they blocked the viewer
  // (an unavailable account hides the conversation too). sendUnavailable:
  // a send was refused as unavailable but the history is still readable.
  // Any of these makes the thread read-only; history is never removed.
  const [blockedByMe, setBlockedByMe] = useState<boolean | null>(null);
  const [peerHidden, setPeerHidden] = useState(false);
  const [sendUnavailable, setSendUnavailable] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const blockBusyRef = useRef(false);
  // Content reporting (lib/content-reports.ts).
  const report = useReportFlow(currentUserId);
  // Display-only placeholder for the send currently in flight, so the
  // bubble can show "Sending…" before the INSERT returns. Never written to
  // `messages`/messagesRef — finalizeSentMessage still appends the durable
  // row exactly as before; this is cleared in performSend's finally.
  const [inFlight, setInFlight] = useState<Message | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  // Camera/Photos → shared PhotoConfirmSheet. Null = sheet closed.
  const [photoFlow, setPhotoFlow] = useState<PhotoFlowState | null>(null);
  // Full-screen viewer for a tapped DM photo (already-signed URL).
  const [viewerUri, setViewerUri] = useState<string | null>(null);
  // Live-resolved item attachment previews, keyed by item id. Resolved under
  // this viewer's own RLS (see lib/dm-attachments.ts) — an item they can't
  // see comes back 'unavailable'. Screen-local: a fresh open re-resolves, so
  // a privacy change or deletion shows up on the next visit.
  const [itemPreviews, setItemPreviews] = useState<Map<string, DmItemPreviewState>>(() => new Map());
  const requestedItemIdsRef = useRef<Set<string>>(new Set());
  // Aborted only on unmount — not per `messages` change, so a lookup started
  // by one change is never cancelled by the next (which would strand its
  // cards on "loading").
  const previewsControllerRef = useRef<AbortController | null>(null);
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  // Synchronous re-entry guard for handleSend — sending (React state) alone
  // doesn't take effect until the next render, so two send events arriving
  // before that commit could both pass a state-only check. See handleSend.
  const sendingRef = useRef(false);
  // A logical send whose outcome is unresolved after an ambiguous write
  // (lost response, 5xx, thrown exception) AND an authoritative
  // reconciliation-by-id read also failed to prove it either way. Holds the
  // same sendId + body so an explicit retry reuses them instead of minting a
  // new logical send — see performSend/resolveAmbiguousSend. Session-local
  // only: held in React state, not persisted, so an app kill while a send is
  // in this state loses the token (known beta gap, not solved here).
  const [pendingSend, setPendingSend] = useState<{
    id: string;
    body: string | null;
    attachment: DmAttachmentInput | null;
  } | null>(null);
  // Synchronous, same-runtime exactly-once guard for finalizeSentMessage,
  // keyed by durable messages.id. Needed because setPendingSend(null) is an
  // async state update — a second Retry tap can still read the pre-commit
  // "pendingSend still set" closure and call performSend again before React
  // re-renders, which can reach finalizeSentMessage a second time for the
  // same id (e.g. via a second 23505 -> reconciliation FOUND). This ref is
  // checked/populated synchronously, unlike React state, so it closes that
  // window. This is same-JS-runtime side-effect dedupe only, not a durable
  // database uniqueness guarantee — it resets on remount and provides no
  // protection at all across an app restart (see pendingSend's own comment
  // for that still-open, documented beta gap).
  const finalizedSendIdsRef = useRef<Set<string>>(new Set());
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const flatListRef = useRef<FlatList<Message>>(null);

  // Scrolls to the newest message using the native scroll view's real,
  // laid-out content size. Not FlatList.scrollToEnd: that computes the end
  // from VirtualizedList's per-row metrics, which are still average-height
  // ESTIMATES for rows that have just mounted when onContentSizeChange
  // fires — so with tall newest rows (photos, wrapped text) it landed short
  // of the newest message and nothing corrected it.
  function scrollToNewest(animated: boolean) {
    // FlatList's scroll ref is its ScrollView (typed loosely as View | ScrollView).
    (flatListRef.current?.getNativeScrollRef() as ScrollView | null | undefined)?.scrollToEnd({ animated });
  }

  // Own send: one scroll to the newest message after the new row commits.
  // From older history the row is outside the rendered window, so it can't
  // trigger handleContentSizeChange itself; this scroll brings the tail into
  // the window, and the follow-up content-size changes keep it at the end.
  const [sendScrollRequest, setSendScrollRequest] = useState(0);
  useEffect(() => {
    if (sendScrollRequest) scrollToNewest(true);
  }, [sendScrollRequest]);

  // Mirrors `messages` synchronously for loadMessages' authoritative-compare
  // logic below, which runs from a setInterval/AppState closure that must
  // never read a stale `messages` value captured at effect-setup time.
  const messagesRef = useRef<Message[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Whether the FlatList is currently scrolled near its bottom edge — used
  // to decide whether a freshness refresh (poll/focus) should auto-scroll to
  // a newly-arrived message or leave the user's scroll position (e.g.
  // reading older history) undisturbed. Starts true: the initial load and
  // every send scroll to bottom.
  const isNearBottomRef = useRef(true);

  // Opening position. The list isn't inverted, so it mounts the OLDEST rows
  // first, in batches, and the newest rows are measured last. While opening,
  // every content-size or viewport change re-pins to the true native end
  // (scrollToNewest via handleContentSizeChange/handleListLayout) until the
  // user first drags; and the list stays invisible until the newest row is
  // actually on screen, so the walk down from the top is never seen.
  const pinToBottomRef = useRef(true);
  const listHeightRef = useRef(0);
  const [listRevealed, setListRevealed] = useState(false);
  // True while the user's finger (or the fling it started) is moving the
  // list. Only those scrolls may mark the reader as "away from the bottom":
  // the app's own animated scrolls pass through intermediate offsets that
  // must not be mistaken for the reader leaving, and new content must never
  // be scrolled into view under an active drag.
  const userScrollingRef = useRef(false);
  // The newest row's key — the list is revealed once THAT row is on screen
  // (handleViewableItemsChanged), not merely once the list sits at the end
  // of whatever has rendered so far: rows mount oldest-first in batches, and
  // the end of an early batch is still old history.
  const newestIdRef = useRef<string | null>(null);
  useEffect(() => {
    const pendingOwn = inFlight && !messages.some((m) => m.id === inFlight.id) ? inFlight.id : null;
    newestIdRef.current = pendingOwn ?? messages[messages.length - 1]?.id ?? null;
  }, [messages, inFlight]);
  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<Message>[] }) => {
      if (viewableItems.some((v) => v.key === newestIdRef.current)) setListRevealed(true);
    },
    [],
  );
  // Safety net only — the list is normally revealed by the newest row coming
  // into view (or by short content fitting). This guarantees it can never
  // stay invisible if no qualifying event arrives; it is deliberately longer
  // than a normal settle so it doesn't expose the list mid-way.
  useEffect(() => {
    if (loading || listRevealed) return;
    const timer = setTimeout(() => setListRevealed(true), 2000);
    return () => clearTimeout(timer);
  }, [loading, listRevealed]);

  // Ephemeral typing state over Realtime Broadcast (see the hook) —
  // independent of the polling/read-state logic in this file.
  // Typing broadcasts stay off for groups until Realtime channels are
  // private (the typing topic is public) — a DM only, once its kind is known.
  const { peerTyping, notifyLocalInput, stopLocalTyping } = useConversationTyping({
    convId: meta?.kind === 'direct' ? convId : undefined,
    currentUserId,
    otherUserId: otherUser?.id,
  });

  // The typing indicator renders as the list footer, below the newest
  // message; like any new content it is followed into view by
  // handleContentSizeChange only when the reader is already at the bottom.

  // Resolve any attachment item ids not yet requested — one batched lookup
  // per new set of ids, covering initial load, polled arrivals and own sends
  // alike (they all land in `messages`). Ids whose lookup failed are
  // released so the next change retries them instead of staying "loading".
  useEffect(() => {
    const pending = Array.from(
      new Set(
        messages
          .map((m) => m.attachment_item_id)
          .filter((id): id is string => !!id && !requestedItemIdsRef.current.has(id)),
      ),
    );
    if (!pending.length) return;
    for (const id of pending) requestedItemIdsRef.current.add(id);
    previewsControllerRef.current ??= new AbortController();
    const signal = previewsControllerRef.current.signal;
    fetchDmItemPreviews(pending, signal)
      .catch(() => null)
      .then((result) => {
        if (signal.aborted) return;
        if (!result) {
          for (const id of pending) requestedItemIdsRef.current.delete(id);
          return;
        }
        setItemPreviews((prev) => {
          const next = new Map(prev);
          result.forEach((state, id) => next.set(id, state));
          return next;
        });
      });
  }, [messages]);

  useEffect(() => () => previewsControllerRef.current?.abort(), []);

  // Synchronous overlap guard shared by every authoritative messages fetch
  // (initial mount load, focus-triggered refresh, each 5s poll tick, and
  // manual pull-to-refresh via loadMessages) — prevents two of these firing
  // concurrently, per beta freshness slice's concurrency requirement.
  const fetchInFlightRef = useRef(false);

  // Coalesced "run one more authoritative refresh as soon as the in-flight
  // one releases" request — set only by a foreground-transition refresh
  // (see the AppState listener below) that arrived while fetchInFlightRef
  // was already held (e.g. a poll tick still in flight when the app
  // backgrounds and is quickly foregrounded again). Holds only the
  // requesting call's AbortSignal, never a growing queue: a second request
  // before the first is consumed just overwrites this ref, so at most one
  // extra refresh ever runs. Consumed exactly once, in loadMessages' own
  // `finally`, immediately after it releases fetchInFlightRef.
  const pendingImmediateRefreshRef = useRef<AbortSignal | null>(null);

  // Separate controllers for the mount-effect load and onRefresh — they
  // guard separate flags (loading/refreshing). loadControllerRef belongs to
  // the useEffect below (true unmount when this screen is popped, since
  // it's a stack route, not a tab); refreshControllerRef belongs to
  // pull-to-refresh. Both aborted together on unmount — an in-flight
  // request left running past that point can have its underlying XHR
  // connection torn down by the native networking layer and crash with
  // whatwg-fetch's status-0 RangeError (see hooks/use-profile.ts for the
  // full mechanism writeup).
  const loadControllerRef = useRef<AbortController | null>(null);
  const refreshControllerRef = useRef<AbortController | null>(null);

  // Tracks keyboard state purely to toggle TAB_BAR_CLEARANCE above — see
  // that constant's comment. "Will" events on iOS (available there) avoid a
  // one-frame lag/flash; Android only has "Did" events.
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Shared authoritative messages fetch — called from onRefresh (manual
  // pull-to-refresh), the focus/poll effect below (initial focus, every 5s
  // tick, and app-foreground), each supplying its own controller's signal.
  // Guarded by fetchInFlightRef so overlapping callers skip rather than
  // stack concurrent requests. Always re-fetches the full authoritative,
  // deterministically-ordered list and compares it against messagesRef
  // before touching state — never blind-replaces — so an unchanged poll is
  // a no-op (no re-render, no scroll, no last_read_at write).
  const loadMessages = useCallback(async (
    signal: AbortSignal,
    options?: { coalesceIfBusy?: boolean },
  ) => {
    if (!convId || !currentUserId) return;
    if (fetchInFlightRef.current) {
      // Only a foreground-transition refresh opts into coalescing (see the
      // AppState listener below) — a busy poll tick or manual refresh is
      // left to silently skip exactly as before; they have no "must not
      // wait for the next tick" requirement, so queuing them would just be
      // extra unrequested fetches.
      if (options?.coalesceIfBusy) pendingImmediateRefreshRef.current = signal;
      return;
    }
    fetchInFlightRef.current = true;
    try {
      const [{ data, error }, peerRes] = await Promise.all([
        supabase
          .from('messages')
          .select(MESSAGE_COLUMNS)
          .eq('conversation_id', convId)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .abortSignal(signal),
        // Peer read cursor rides the same poll — no Realtime (see the
        // polling effect below). Checked before the messages "unchanged"
        // early-return, since a read update arrives without any new rows.
        // Groups: the roster (get_group_members) instead — read positions
        // clamped to messages this user can see, effective roles; null when
        // they are no longer a member.
        isGroupRef.current
          ? fetchGroupRoster(convId, signal).then(
              (roster) => ({ data: null, error: null, roster }),
              (error: unknown) => ({ data: null, error: error as { message: string }, roster: undefined }),
            )
          : supabase
              .from('conversation_participants')
              .select('last_read_at')
              .eq('conversation_id', convId)
              .neq('user_id', currentUserId)
              .abortSignal(signal)
              .maybeSingle(),
      ]);

      // Single caller/single controller here, so checking the signal
      // directly (rather than comparing controller identity, as the
      // multi-controller screens in this codebase do) is sufficient to
      // discard a stale result.
      if (signal.aborted) return;

      const roster = 'roster' in peerRes ? peerRes.roster : undefined;
      if (isGroupRef.current && roster === null) {
        // No longer a member (removed, or the group was deleted).
        setAccessLost(true);
        setMessages([]);
        messagesRef.current = [];
        return;
      }
      const current = metaRef.current;
      if (isGroupRef.current && roster && current?.kind === 'group') {
        const sameMembers =
          current.members.length === roster.length && roster.every((r) => current.members.some((m) => m.id === r.userId));
        if (!sameMembers) {
          // Someone joined, left or became hidden: reload names and avatars too.
          loadConversationMeta(convId, signal)
            .then((next) => {
              if (next && !signal.aborted) setMeta(next);
            })
            .catch(() => {});
        }
        setMeta((prev) => {
          if (!prev || prev.kind !== 'group' || !sameMembers) return prev;
          const byId = new Map(roster.map((r) => [r.userId, r]));
          const changed = prev.members.some(
            (m) => byId.get(m.id)?.readThrough !== m.lastReadAt || byId.get(m.id)?.role !== m.role,
          );
          if (!changed) return prev;
          return {
            ...prev,
            members: prev.members.map((m) => {
              const r = byId.get(m.id);
              return r ? { ...m, lastReadAt: r.readThrough, role: r.role } : m;
            }),
          };
        });
      } else if (peerRes.error) {
        if (__DEV__) console.error('[Conversation] peer read refresh failed:', peerRes.error.message);
      } else if (!isGroupRef.current) {
        const nextPeerReadAt = (peerRes.data as { last_read_at: string | null } | null)?.last_read_at ?? null;
        setPeerReadAt((prev) => (prev === nextPeerReadAt ? prev : nextPeerReadAt));
      }

      if (error) {
        // Leave currently-rendered messages untouched on failure — never
        // clear the conversation or surface a noisy alert for a background
        // freshness check. The next poll tick or manual refresh will retry.
        if (__DEV__) console.error('[Conversation] messages refresh failed:', error.message);
        return;
      }

      const fetched = (data ?? []) as Message[];
      const prev = messagesRef.current;
      // In a group, every message vanishing usually means this user lost
      // access (removed, or the group was deleted) — but it can also be that
      // every remaining sender is now hidden from them (a block, a
      // suspension). Confirm with RLS: can they still see the conversation?
      // DMs keep their existing behaviour (no check).
      if (isGroupRef.current && fetched.length === 0 && prev.length > 0) {
        const stillMember = await canSeeConversation(convId);
        if (signal.aborted) return;
        if (stillMember === false) {
          setAccessLost(true);
          setMessages([]);
          messagesRef.current = [];
          return;
        }
      }
      const unchanged =
        fetched.length === prev.length && fetched.every((m, i) => m.id === prev[i].id);
      if (unchanged) return;

      const prevIds = new Set(prev.map((m) => m.id));
      const hasNewIncoming = fetched.some(
        (m) => !prevIds.has(m.id) && m.sender_id !== currentUserId,
      );

      setMessages(fetched);
      // Synchronous mirror, not left to the messages-effect above: this
      // function can be re-entered (once fetchInFlightRef releases in
      // `finally` below) sooner than a passive useEffect is guaranteed to
      // have flushed, which would otherwise let a closely-following fetch
      // compare against a stale `prev` and re-flag an already-applied
      // incoming message as new. Keeping both assignments is intentional:
      // this one is the correctness guarantee, the effect covers callers
      // that update `messages` some other way (e.g. finalizeSentMessage).
      messagesRef.current = fetched;
      // A new arrival is scrolled into view by handleContentSizeChange once
      // its row is laid out — only if the reader is at the bottom.

      // Only advance last_read_at when this fetch actually surfaced a new
      // incoming (not-own) message — never on an unchanged tick, and never
      // unconditionally on every poll. Mirrors the sender-side stamp in
      // finalizeSentMessage, which is untouched by this addition.
      if (hasNewIncoming && currentUserId) {
        const { error: readError } = await supabase
          .from('conversation_participants')
          .update({ last_read_at: readCursorFor(fetched) })
          .eq('conversation_id', convId)
          .eq('user_id', currentUserId);

        if (readError) {
          if (__DEV__) console.error('[Conversation] last_read_at advance failed:', readError.message);
        } else {
          refreshMessageBadge();
        }
      }
    } catch (e) {
      if (!signal.aborted && __DEV__) console.error('[Conversation] messages refresh threw:', e);
    } finally {
      fetchInFlightRef.current = false;

      // Run a coalesced pending refresh, if one was requested while this
      // fetch held the guard — closes the foreground-catch-up race (Test
      // 11) instead of leaving it to wait for the next 5s interval tick.
      // Consumed exactly once and cleared regardless of outcome, so it can
      // never re-fire or accumulate. Only fires if still valid: the
      // requesting signal's own controller is aborted by the same
      // useFocusEffect cleanup that handles blur/unmount/convId-change (see
      // that effect below), and the AppState check here additionally
      // covers "backgrounded again before this could run" — neither
      // condition is guaranteed by signal.aborted alone.
      const pendingSignal = pendingImmediateRefreshRef.current;
      pendingImmediateRefreshRef.current = null;
      if (pendingSignal && !pendingSignal.aborted && AppState.currentState === 'active') {
        loadMessages(pendingSignal, { coalesceIfBusy: true });
      }
    }
  }, [convId, currentUserId, refreshMessageBadge]);

  useEffect(() => {
    if (!convId || !currentUserId) return;

    loadControllerRef.current?.abort();
    const controller = new AbortController();
    loadControllerRef.current = controller;

    async function load() {
      setLoading(true);
      // Claim the shared fetch guard for the initial combined load too, so
      // a focus-triggered immediate refresh that lands in the same tick
      // (the polling effect below also fires on initial focus) finds it
      // already held and skips — this load already fetches fresh messages,
      // so that would otherwise be a redundant simultaneous request.
      fetchInFlightRef.current = true;

      try {
        // Parallel: the conversation (kind, name, members) + its messages
        const [metaRes, messagesRes] = await Promise.all([
          loadConversationMeta(convId, controller.signal).then(
            (value) => ({ ok: true as const, value }),
            (error: unknown) => ({ ok: false as const, error }),
          ),
          supabase
            .from('messages')
            .select(MESSAGE_COLUMNS)
            .eq('conversation_id', convId)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .abortSignal(controller.signal),
        ]);

        if (loadControllerRef.current !== controller || controller.signal.aborted) return;

        if (metaRes.ok && metaRes.value === null) {
          // Not visible to this user (never a member, removed, left, or
          // deleted) — RLS answers all of these the same way.
          setAccessLost(true);
          setMessages([]);
          return;
        }
        if (metaRes.ok && metaRes.value) {
          const loadedMeta = metaRes.value;
          setMeta(loadedMeta);
          if (loadedMeta.kind === 'direct') {
            const other = loadedMeta.members.find((m) => m.id !== currentUserId);
            if (other) {
              setOtherUser({
                id: other.id,
                username: other.username,
                display_name: other.displayName,
                avatar_url: other.avatarUrl,
              });
              setPeerReadAt(other.lastReadAt);
            }
          }
        } else if (!metaRes.ok && __DEV__) {
          // A failed lookup leaves the header on the route params, as
          // before; messages below still load.
          console.error('[Conversation] conversation details failed:', metaRes.error);
        }

        const loadedMessages = (messagesRes.data ?? []) as Message[];
        // Opens at the bottom via handleContentSizeChange/handleListLayout
        // (FlatList's onContentSizeChange/onLayout), not a timed scroll.
        pinToBottomRef.current = true;
        setMessages(loadedMessages);

        // Mark this conversation as read and update the tab badge — tied
        // to the same controller as the load itself: if the user
        // navigates away before this settles, there's no reason to keep
        // it running, and this closes the same crash risk as the rest of
        // this effect.
        supabase
          .from('conversation_participants')
          .update({ last_read_at: readCursorFor(loadedMessages) })
          .eq('conversation_id', convId)
          .eq('user_id', currentUserId)
          .abortSignal(controller.signal)
          .then(({ error: e }) => {
            if (controller.signal.aborted || loadControllerRef.current !== controller) return;
            if (e) console.error('last_read_at stamp failed:', e.message);
            else refreshMessageBadge();
          });
      } catch (e) {
        if (controller.signal.aborted || loadControllerRef.current !== controller) return;
        if (__DEV__) console.error('[Conversation] load failed:', e);
      } finally {
        fetchInFlightRef.current = false;
        if (loadControllerRef.current === controller) {
          loadControllerRef.current = null;
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      controller.abort();
      refreshControllerRef.current?.abort();
    };
  }, [convId, currentUserId, refreshMessageBadge]);

  // Returning to the thread (e.g. from Group Info after renaming, adding or
  // removing people): refresh the name and members. The first focus is the
  // initial load above. A conversation that's gone (left, removed) shows the
  // unavailable state.
  const metaFocusCountRef = useRef(0);
  useFocusEffect(
    useCallback(() => {
      if (metaFocusCountRef.current++ === 0 || !convId) return;
      const controller = new AbortController();
      loadConversationMeta(convId, controller.signal)
        .then((next) => {
          if (controller.signal.aborted) return;
          if (next === null) {
            setAccessLost(true);
            setMessages([]);
            messagesRef.current = [];
            return;
          }
          setMeta(next);
        })
        .catch(() => {});
      return () => controller.abort();
    }, [convId]),
  );

  // Group messages from someone who isn't a member any more (left or
  // removed) still say who wrote them: their profiles (public) are fetched
  // once. An unknown sender may instead be a newly added member, so the
  // member list is refreshed too.
  useEffect(() => {
    if (!convId || !meta || meta.kind !== 'group') return;
    const memberIds = new Set(meta.members.map((m) => m.id));
    const missing = [...new Set(messages.map((m) => m.sender_id))].filter(
      (id): id is string => !!id && !memberIds.has(id) && !requestedSenderIdsRef.current.has(id),
    );
    if (!missing.length) return;
    missing.forEach((id) => requestedSenderIdsRef.current.add(id));
    supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url')
      .in('id', missing)
      .then(({ data }) => {
        if (!data?.length) return;
        setFormerSenders((prev) => {
          const next = new Map(prev);
          for (const profile of data as OtherUser[]) next.set(profile.id, profile);
          return next;
        });
      });
    loadConversationMeta(convId)
      .then((next) => {
        if (next) setMeta(next);
      })
      .catch(() => {});
  }, [convId, meta, messages]);

  const onRefresh = useCallback(async () => {
    resetSignedImageNegatives(); // P2.3 (F3): re-check "unavailable" images now
    refreshControllerRef.current?.abort();
    const controller = new AbortController();
    refreshControllerRef.current = controller;

    setRefreshing(true);
    try {
      await loadMessages(controller.signal);
    } catch (e) {
      if (controller.signal.aborted || refreshControllerRef.current !== controller) return;
      if (__DEV__) console.error('[Conversation] refresh failed:', e);
    } finally {
      if (refreshControllerRef.current === controller) {
        refreshControllerRef.current = null;
        setRefreshing(false);
      }
    }
  }, [loadMessages]);

  // Beta freshness: while this conversation screen is focused AND the app
  // is foregrounded, poll for new messages every 5s via the same
  // loadMessages used above, plus an immediate refresh on focus/foreground
  // rather than waiting for the first tick. useFocusEffect's own cleanup
  // (returned below) runs on blur, unmount, AND whenever this callback's
  // identity changes while still focused (i.e. convId/currentUserId
  // change) — covering every stop condition without extra bookkeeping.
  // Deliberately does not use Realtime/publication changes — polling only.
  useFocusEffect(
    useCallback(() => {
      if (!convId || !currentUserId) return;

      const controller = new AbortController();
      let intervalId: ReturnType<typeof setInterval> | null = null;

      function startInterval() {
        if (intervalId) return;
        intervalId = setInterval(() => {
          loadMessages(controller.signal);
        }, 5000);
      }
      function stopInterval() {
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
      }

      // Only start immediately if the app is actually foregrounded right
      // now — a screen can become focused while the app is backgrounded
      // (e.g. a focus event firing during app-state transitions), and
      // polling must never begin until both focus AND foreground hold. The
      // AppState listener below covers the transition the other way.
      if (AppState.currentState === 'active') {
        loadMessages(controller.signal);
        startInterval();
      }

      // Pause polling while backgrounded (no point spending battery/network
      // on a screen nobody can see) and resume with an immediate refresh —
      // same reasoning as the foreground-entry check above — when
      // foregrounded again, all without leaving the screen's focus state.
      const appStateSub = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          // coalesceIfBusy: true — if a prior fetch (e.g. a poll tick that
          // was still in flight when the app backgrounded) is still
          // holding fetchInFlightRef, don't just drop this refresh and
          // wait for the next 5s tick; loadMessages' own `finally` will run
          // it the moment that fetch releases the guard.
          loadMessages(controller.signal, { coalesceIfBusy: true });
          startInterval();
        } else {
          stopInterval();
        }
      });

      return () => {
        stopInterval();
        appStateSub.remove();
        controller.abort();
      };
    }, [convId, currentUserId, loadMessages]),
  );

  // Shared finalization for a logical send that is now known to durably
  // exist — used by both a clean INSERT success and a reconciliation read
  // that finds the row. One function so the two cases can't drift apart.
  function finalizeSentMessage(message: Message) {
    // Synchronous exactly-once guard — must be the very first thing this
    // function does, before any side effect or state update below. See
    // finalizedSendIdsRef's declaration for why setPendingSend(null) alone
    // (an async state update) isn't enough to prevent a second call for the
    // same id from a rapid second Retry tap.
    if (finalizedSendIdsRef.current.has(message.id)) return;
    finalizedSendIdsRef.current.add(message.id);

    // conversations.last_message_at is maintained server-side by the
    // messages_bump_conversation_last_message_at trigger (AFTER INSERT ON
    // public.messages) — this used to also be set here client-side, but a
    // plain client-clock assignment isn't guaranteed >= the trigger's
    // GREATEST(last_message_at, NEW.created_at) value, so a second client
    // write here could regress it. Removed; the trigger is the sole writer.

    // Keep sender's last_read_at current so their own send doesn't show as
    // unread (shared with Item Detail → Send in DM — see lib/dm-send.ts).
    if (convId && currentUserId) stampSenderReadCursor(convId, currentUserId, message.created_at);

    // Local-render dedupe only — the DB primary key is what actually
    // prevents a duplicate row; this just guards against appending the same
    // durable row twice locally.
    setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));

    // type='message' notifications are created server-side by the
    // messages_create_message_notification trigger (AFTER INSERT ON
    // public.messages) — this used to also be inserted here client-side,
    // but a second writer would produce a duplicate, user-visible
    // notification row on every send. Removed; the trigger is the sole
    // writer.
    // (Kept in view by handleContentSizeChange — performSend already made
    // the reader "at the bottom" for this send.)
  }

  // The actual durable-write attempt for one logical send — callable both
  // for a fresh Send tap (handleSend) and an explicit retry of a still-
  // pending sendId (handleRetryPendingSend). Both callers pass the
  // identical (sendId, body) for a given logical send so a retry that lands
  // on an already-committed row surfaces as a genuine primary-key conflict,
  // not a coincidence. sendingRef/sending always release in `finally`,
  // independent of whether the logical send itself resolved — an
  // unresolved send lives on in pendingSend after this returns.
  //
  // attachment (optional): a live item reference — the server's
  // enforce_message_attachment_visibility trigger rejects it with
  // item_not_shareable if the sender or recipient can't view that item — or
  // an image ALREADY uploaded to this message's deterministic path (see
  // handleSendImage).
  //
  // Resolves to the logical send's outcome — ignored by the text path, used
  // by the Share Item picker to decide whether to close. Ambiguous writes
  // (23505 / status 0 / 5xx / thrown) are reconciled by id inside
  // writeDmMessage.
  async function performSend(
    sendId: string,
    body: string | null,
    attachment: DmAttachmentInput | null = null,
  ): Promise<SendOutcome> {
    if (!currentUserId || !convId || sendingRef.current) return 'skipped';
    sendingRef.current = true;
    setSending(true);
    setInFlight({
      id: sendId,
      sender_id: currentUserId,
      body,
      created_at: new Date().toISOString(),
      ...attachmentColumns(attachment),
    });
    // Sending always brings your own message into view, even from older
    // history (see sendScrollRequest).
    isNearBottomRef.current = true;
    setSendScrollRequest((n) => n + 1);

    try {
      // Insert + ambiguous-outcome reconciliation + error classification
      // live in lib/dm-send.ts (shared with Item Detail → Send in DM).
      const result = await writeDmMessage({
        id: sendId,
        conversationId: convId,
        senderId: currentUserId,
        body,
        attachment,
      });
      switch (result.kind) {
        case 'committed':
          finalizeSentMessage(result.message);
          setPendingSend(null);
          return 'sent';
        case 'unknown':
          // The same sendId/body must survive in pendingSend for an explicit
          // retry rather than being discarded or guessed at.
          setPendingSend({ id: sendId, body, attachment });
          return 'pending';
        case 'account':
          // Account lifecycle: the other collector became unavailable (the
          // conversation is no longer readable either) or this account is
          // pending deletion or suspended — not committed; show the
          // unavailable state (and re-check this account).
          if (result.reason === 'inactive') accountErrorMessage({ message: 'account_inactive' });
          if (result.reason === 'suspended') accountErrorMessage({ message: 'account_suspended' });
          setNewMessage(body ?? '');
          setPendingSend(null);
          // The other account was permanently deleted: still readable,
          // just read-only. Otherwise the conversation is unavailable.
          if (result.reason === 'closed') setSendClosed(true);
          else if (result.reason === 'unavailable' && (await conversationStillReadable())) setSendUnavailable(true);
          else setAccessLost(true);
          return 'failed';
        default:
          // absent / not_shareable / rejected — definitively not committed.
          setNewMessage(body ?? '');
          setPendingSend(null);
          // A group send refused because this user is no longer a member:
          // show that, instead of a send failure they can only retry.
          if (isGroupRef.current && (await canSeeConversation(convId)) === false) {
            setAccessLost(true);
            return 'failed';
          }
          return result.kind === 'not_shareable' ? 'not_shareable' : 'failed';
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
      setInFlight(null);
    }
  }

  // ── Collector blocking ──────────────────────────────────────────────────
  const otherId = meta?.kind === 'direct' ? (otherUser?.id ?? null) : null;

  // After a send is refused as unavailable: is the history still readable?
  // Yes → a block (read-only thread). No → the existing unavailable screen.
  async function conversationStillReadable(): Promise<boolean> {
    const { data, error } = await supabase.from('conversations').select('id').eq('id', convId).maybeSingle();
    return !error && !!data;
  }

  useEffect(() => {
    if (!otherId || !currentUserId) return;
    let cancelled = false;
    getBlockStatus(otherId).then((result) => {
      if (!cancelled && result.ok) setBlockedByMe(result.value.blockedByMe);
    });
    // The other collector's profile row: hidden while this conversation is
    // still readable only when they blocked the viewer.
    supabase
      .from('profiles')
      .select('id')
      .eq('id', otherId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!cancelled && !error) setPeerHidden(!data);
      });
    return () => {
      cancelled = true;
    };
  }, [otherId, currentUserId]);

  useEffect(
    () =>
      subscribeBlockChanges((change) => {
        if (change.userId === otherId) {
          setBlockedByMe(change.blocked);
          if (!change.blocked) setSendUnavailable(false);
        }
      }),
    [otherId],
  );

  // Long-press on the OTHER collector's message in a 1:1 conversation:
  // report THAT message (its own id — never the conversation's). Still
  // available after a block, for the history.
  function openMessageOptions(message: Message) {
    const username = otherUser?.username && !peerHidden ? otherUser.username : null;
    Alert.alert('Message', undefined, [
      {
        text: 'Report Message',
        onPress: () =>
          report.open({
            type: 'message',
            id: message.id,
            label: username ? `Message from @${username}` : 'Message in this conversation',
            ownerId: message.sender_id,
            ownerUsername: username,
          }),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function confirmBlockChange(block: boolean) {
    const username = otherUser?.username && !peerHidden ? otherUser.username : null;
    const title = username
      ? block ? BLOCK_COPY.confirmTitle(username) : BLOCK_COPY.unblockTitle(username)
      : block ? 'Block this collector?' : 'Unblock this collector?';
    Alert.alert(title, block ? BLOCK_COPY.confirmBody : BLOCK_COPY.unblockBody, [
      { text: 'Cancel', style: 'cancel' },
      block
        ? { text: BLOCK_COPY.confirmAction, style: 'destructive', onPress: () => void runBlockChange(true) }
        : { text: BLOCK_COPY.unblockAction, onPress: () => void runBlockChange(false) },
    ]);
  }

  async function runBlockChange(block: boolean) {
    if (!otherId || !currentUserId || blockBusyRef.current) return;
    blockBusyRef.current = true;
    setBlockBusy(true);
    try {
      const result = block ? await blockCollector(currentUserId, otherId) : await unblockCollector(currentUserId, otherId);
      if (!result.ok) {
        Alert.alert(block ? 'Couldn’t block' : 'Couldn’t unblock', result.message);
        return;
      }
      setBlockedByMe(block);
      if (!block) setSendUnavailable(false);
      if (block) setAttachOpen(false);
    } finally {
      blockBusyRef.current = false;
      setBlockBusy(false);
    }
  }

  // A brand-new logical send always gets a brand-new sendId. Blocked while
  // a pendingSend exists so the composer never has two unresolved logical
  // sends in flight at once — the pending one must be resolved via
  // handleRetryPendingSend first (see the pending-send banner in the JSX).
  function handleSend() {
    if (!currentUserId || !newMessage.trim() || !convId || sendingRef.current || pendingSend) return;
    const body = newMessage.trim();
    const sendId = Crypto.randomUUID();
    setNewMessage('');
    performSend(sendId, body);
  }

  // Explicit retry of the one currently-pending ambiguous send — reuses its
  // exact sendId/body so a prior successful commit surfaces as a 23505
  // conflict (reconciled, not duplicated) rather than a second row.
  function handleRetryPendingSend() {
    if (!pendingSend || sendingRef.current) return;
    performSend(pendingSend.id, pendingSend.body, pendingSend.attachment);
  }

  // Item attachment send from the Share Item picker. The composer draft (if
  // any) rides along as the message text. Unlike the text path, the draft
  // is left in the composer until the outcome is known: cleared on success
  // (or when the send is held as pending — it lives in pendingSend then, and
  // leaving it in the composer would invite a duplicate), kept on failure.
  async function handleSendItem(itemId: string): Promise<SendOutcome> {
    if (!currentUserId || !convId || sendingRef.current || pendingSend) return 'skipped';
    const body = newMessage.trim() || null;
    const outcome = await performSend(Crypto.randomUUID(), body, { type: 'item', itemId });
    if (outcome === 'sent' || outcome === 'pending') setNewMessage('');
    return outcome;
  }

  // Photo send (Camera/Photos → PhotoConfirmSheet). `messageId` is owned by
  // the confirm sheet and REUSED across its retries, so every attempt of one
  // logical send targets the same deterministic object
  // (<conversation>/<message>/image.jpg) and the same message row:
  //   1. upload (idempotent — "already exists" from an earlier attempt is OK)
  //   2. insert via performSend → writeDmMessage (reconciles ambiguity by id)
  //   3. definitive failure → best-effort object cleanup
  //      ambiguous ('pending') → never delete; the row may have committed
  // Draft handling matches handleSendItem: cleared only on sent/pending.
  async function handleSendImage(image: PreparedDmImage, messageId: string): Promise<SendOutcome> {
    if (!currentUserId || !convId || sendingRef.current || pendingSend) return 'skipped';
    const storagePath = dmImagePath(convId, messageId);
    try {
      await uploadDmImage(storagePath, image.uri);
    } catch (e) {
      if (__DEV__) console.error('[Conversation] photo upload failed:', e);
      return 'failed';
    }
    const body = newMessage.trim() || null;
    const outcome = await performSend(messageId, body, {
      type: 'image',
      storagePath,
      width: image.width,
      height: image.height,
    });
    if (outcome === 'failed') removeDmImage(storagePath);
    if (outcome === 'sent' || outcome === 'pending') setNewMessage('');
    return outcome;
  }

  function openItemPicker() {
    setAttachOpen(false);
    setItemPickerOpen(true);
  }

  // Launches the native camera or library picker (one still image), then
  // prepares it (JPEG, ≤2048px long edge) for the shared confirm sheet.
  // Cancelling the picker just returns to the conversation — the composer
  // draft is never touched on any of these paths.
  async function launchPhotoSource(source: PhotoSource) {
    setAttachOpen(false);
    let result: ImagePicker.ImagePickerResult;
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPhotoFlow({ status: 'camera_denied' });
          return;
        }
        result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: false,
          quality: 1,
          exif: false,
        });
      }
    } catch (e) {
      if (__DEV__) console.error('[Conversation] photo picker failed:', e);
      setPhotoFlow({ status: 'prepare_failed', source });
      return;
    }
    if (result.canceled || !result.assets.length) return;

    const asset = result.assets[0];
    setPhotoFlow({ status: 'preparing', source });
    try {
      const image = await prepareDmImage(asset.uri, asset.width, asset.height);
      setPhotoFlow({ status: 'ready', source, image });
    } catch (e) {
      if (__DEV__) console.error('[Conversation] photo prepare failed:', e);
      setPhotoFlow({ status: 'prepare_failed', source });
    }
  }

  // Close the confirm sheet first, then relaunch the same source once its
  // dismiss has started (a native picker can't present over a closing sheet).
  function chooseAnotherPhoto(source: PhotoSource) {
    setPhotoFlow(null);
    setTimeout(() => launchPhotoSource(source), 400);
  }

  // Opening the sheet dismisses the keyboard (the composer — and the sheet
  // anchored to it — settles above the nav); the draft in newMessage is
  // never touched by opening or closing it.
  function toggleAttachSheet() {
    if (attachOpen) {
      setAttachOpen(false);
      return;
    }
    Keyboard.dismiss();
    setAttachOpen(true);
  }

  // Updates isNearBottomRef only — a ref write, not state, so this never
  // triggers a render on its own regardless of scroll frequency. Read by
  // handleContentSizeChange/handleListLayout to decide whether new content
  // or a smaller viewport should keep the newest message in view, or leave
  // the user's reading position alone. Only the user's own scrolling can
  // move the reader away from the bottom (see userScrollingRef).
  function handleMessagesScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentSize, layoutMeasurement, contentOffset } = e.nativeEvent;
    const distanceFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
    if (distanceFromBottom <= NEAR_BOTTOM_THRESHOLD) isNearBottomRef.current = true;
    else if (userScrollingRef.current) isNearBottomRef.current = false;
  }

  // While opening (until the user's first drag), keep the list pinned to its
  // true end as rows mount and are measured and attachment cards resolve.
  // Afterwards, follow new content (own sends, arrivals, typing indicator,
  // a resolving card) only while the reader is at the bottom and not
  // dragging. Content that already fits the viewport needs no scroll, so
  // it's revealed directly.
  function handleContentSizeChange(contentHeight: number) {
    if (pinToBottomRef.current) {
      scrollToNewest(false);
      if (!listRevealed && contentHeight <= listHeightRef.current) setListRevealed(true);
    } else if (isNearBottomRef.current && !userScrollingRef.current) {
      scrollToNewest(true);
    }
  }

  // The viewport changed (keyboard, composer growing, pending-send banner):
  // keep the newest message above the composer if the reader was at the
  // bottom, instead of letting it slide under the shrunken edge.
  function handleListLayout(height: number) {
    listHeightRef.current = height;
    if (pinToBottomRef.current) scrollToNewest(false);
    else if (isNearBottomRef.current && !userScrollingRef.current) scrollToNewest(true);
  }

  // A direct conversation whose other participant no longer exists: their
  // account was permanently deleted. Kept for the survivor, read-only.
  const counterpartDeleted = sendClosed || (!!meta && meta.kind === 'direct' && !meta.members.some((m) => m.id !== currentUserId));
  // Collector blocking: read-only, history kept (see the state above).
  const blockReadOnly = !counterpartDeleted && !isGroup && (blockedByMe === true || peerHidden || sendUnavailable);

  const displayTitle = counterpartDeleted
    ? 'Deleted account'
    : peerHidden && !isGroup
    ? 'Unavailable collector'
    : isGroup && meta
    ? groupTitle(meta.name, meta.members, currentUserId)
    : otherUser?.display_name ||
    otherUser?.username ||
    (paramDisplayName ? String(paramDisplayName) : null) ||
    (paramUsername ? String(paramUsername) : null) ||
    'Conversation';

  // Truthful static subtitle — no presence data exists, so never "Active
  // recently". @handle when the title is a distinct display name; otherwise
  // a plain context label.
  const knownUsername = otherUser?.username ?? (paramUsername ? String(paramUsername) : null);
  // What this session already knew the conversation to be (never a server
  // lookup) — only consulted once it's no longer visible.
  const lostKind = accessLost ? (isGroup ? 'group' : knownConversationKinds.lookup(currentUserId, convId)) : null;
  const headerSubtitle = counterpartDeleted
    ? 'This account no longer exists'
    : peerHidden && !isGroup
    ? 'CacheCase collector'
    : isGroup && meta
    ? `${meta.members.length} ${meta.members.length === 1 ? 'member' : 'members'}`
    : lostKind === 'group'
    ? 'Group'
    : knownUsername && displayTitle !== knownUsername
      ? `@${knownUsername}`
      : 'CacheCase collector';

  // A group message's sender: a current member, else a former one, else a
  // neutral placeholder while that profile loads.
  const membersById = new Map((meta?.members ?? []).map((m) => [m.id, m]));
  function senderOf(senderId: string | null): { name: string; avatarUrl: string | null } {
    const member = senderId ? membersById.get(senderId) : undefined;
    if (member) return { name: memberName(member), avatarUrl: member.avatarUrl };
    const former = senderId ? formerSenders.get(senderId) : undefined;
    if (former) return { name: former.display_name?.trim() || former.username, avatarUrl: former.avatar_url };
    return { name: 'Former member', avatarUrl: null };
  }

  // In-flight placeholder appended for display only, and dropped as soon as
  // the durable row with the same id is in `messages`.
  const sendingId = inFlight && !messages.some((m) => m.id === inFlight.id) ? inFlight.id : null;
  const displayMessages = sendingId && inFlight ? [...messages, inFlight] : messages;
  // Status shows on my newest outgoing message only — earlier ones are
  // implied by it (a read cursor covers everything before it).
  let lastOwnId: string | null = null;
  for (let i = displayMessages.length - 1; i >= 0; i--) {
    if (displayMessages[i].sender_id === currentUserId) {
      lastOwnId = displayMessages[i].id;
      break;
    }
  }
  const peerReadMs = peerReadAt ? Date.parse(peerReadAt) : null;
  const groupOthers = isGroup && meta ? meta.members.filter((m) => m.id !== currentUserId) : [];
  const groupReaders = (createdAt: string) => {
    const at = Date.parse(createdAt);
    return groupOthers.filter((m) => m.lastReadAt && Date.parse(m.lastReadAt) >= at).length;
  };
  const groupReadKey = groupOthers.map((m) => m.lastReadAt ?? '').join(',');

  const header = (
    <ConversationHeader
      title={displayTitle}
      subtitle={headerSubtitle}
      avatarUrl={peerHidden ? null : otherUser?.avatar_url}
      topInset={insets.top}
      // Their Profile V2 screen, by stable user id (the shared helper; the
      // username only names the route). Pushed above this thread, which
      // stays mounted — Back returns to it with the composer untouched. Not
      // tappable until their profile row has loaded (missing/deleted
      // profile: plain header).
      // A group's header opens Group Info instead (app/group-info/[id].tsx).
      onProfilePress={
        accessLost
          ? undefined
          : isGroup
            ? // Group Info only while group messaging is in the release
              // scope (lib/beta-features.ts); the thread itself stays usable.
              BETA_FEATURES.groupMessaging
              ? () => router.push({ pathname: '/group-info/[id]', params: { id: convId } })
              : undefined
            : otherUser && !peerHidden
              ? () => navigateToProfile(router, currentUserId, otherUser.id, otherUser.username)
              : undefined
      }
      trailing={
        !isGroup && otherId && !counterpartDeleted && !accessLost ? (
          <ConversationBlockMenu
            blockedByMe={blockedByMe}
            busy={blockBusy}
            onBlock={() => confirmBlockChange(true)}
            onUnblock={() => confirmBlockChange(false)}
            onReport={
              otherUser && !peerHidden
                ? () =>
                    report.open({
                      type: 'profile',
                      id: otherUser.id,
                      label: `@${otherUser.username}`,
                      ownerId: otherUser.id,
                      ownerUsername: otherUser.username,
                    })
                : undefined
            }
          />
        ) : undefined
      }
      avatar={
        isGroup && meta ? (
          <GroupAvatar names={meta.members.filter((m) => m.id !== currentUserId).map(memberName)} size={44} />
        ) : undefined
      }
      pressHint={isGroup ? 'Opens group info' : undefined}
    />
  );

  // Static, non-animated ambient layer — a single gradient, so it costs
  // nothing during scroll and sits well below text contrast.
  const ambient = (
    <LinearGradient
      pointerEvents="none"
      colors={['rgba(154,140,255,0)', 'rgba(154,140,255,0)', 'rgba(154,140,255,0.12)']}
      locations={[0, 0.45, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 0.8, y: 1 }}
      style={StyleSheet.absoluteFill}
    />
  );

  if (loading) {
    return (
      <View style={styles.container}>
        {ambient}
        {header}
        <View style={styles.center}>
          <ActivityIndicator size="large" color={PV2.link} />
        </View>
      </View>
    );
  }

  if (accessLost) {
    // A group they were in (removed, left elsewhere, or deleted) gets its own
    // words and a way back; DMs keep their existing state. meta is kept when
    // access is lost mid-session (the poll), so a group still reads as one.
    // A first load that finds nothing relies only on what this signed-in
    // session was already shown (inbox, an earlier open, Group Info) — never
    // a new server lookup; unknown → the neutral wording.
    const lost = accessLostCopy(lostKind);
    return (
      <View style={styles.container}>
        {ambient}
        {header}
        <View style={styles.center}>
          <Text style={styles.unavailableTitle}>{lost.title}</Text>
          <Text style={styles.unavailableBody}>{lost.body}</Text>
          {lost.backToMessages ? (
            <Pressable
              onPress={() => router.replace('/(tabs)/messages')}
              style={styles.unavailableAction}
              accessibilityRole="button">
              <Text style={styles.unavailableActionText}>Back to Messages</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {ambient}
      {/* Header lives inside the KeyboardAvoidingView, which now starts at
          the very top of the screen (native header hidden) — so no
          keyboardVerticalOffset is needed; the list shrinks, the header
          stays put. */}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}>
        {header}
        <FlatList
          ref={flatListRef}
          style={[styles.flex, !listRevealed && styles.listSettling]}
          data={displayMessages}
          extraData={`${peerReadAt ?? ''}|${groupReadKey}|${sendingId ?? ''}|${itemPreviews.size}|${meta?.members.length ?? 0}|${formerSenders.size}`}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          renderItem={({ item, index }) => {
            // Presentation-only neighbour checks over the already-ordered
            // list — no data/grouping model changes.
            const prev = index > 0 ? displayMessages[index - 1] : undefined;
            const next = index < displayMessages.length - 1 ? displayMessages[index + 1] : undefined;
            const startsDay = !prev || !isSameDay(prev.created_at, item.created_at);
            const continuesRun = !startsDay && prev?.sender_id === item.sender_id;
            const endsRun =
              !next || next.sender_id !== item.sender_id || !isSameDay(next.created_at, item.created_at);
            const isOwn = item.sender_id === currentUserId;
            const sender = isGroup && !isOwn ? senderOf(item.sender_id) : null;
            // Only states the backend can back: no delivery tracking exists,
            // so there is no "Delivered".
            let status: string | undefined;
            let statusRead = false;
            if (isOwn && item.id === lastOwnId) {
              if (item.id === sendingId) {
                status = 'Sending…';
              } else if (!isGroup && peerReadMs !== null && peerReadMs >= Date.parse(item.created_at)) {
                status = 'Read';
                statusRead = true;
              } else if (isGroup && groupReaders(item.created_at) > 0) {
                // Group: how many other visible members have read this far
                // (clamped positions from get_group_members — never a
                // hidden account, never a hidden message's time).
                const readers = groupReaders(item.created_at);
                status = readers === groupOthers.length ? 'Read by everyone' : `Read by ${readers}`;
                statusRead = true;
              } else {
                status = 'Sent';
              }
            }
            return (
              <>
                {startsDay ? (
                  <Text style={styles.daySeparator}>{formatDayLabel(item.created_at)}</Text>
                ) : null}
                <MessageBubble
                  body={item.body}
                  attachment={
                    item.attachment_type === 'image' ? (
                      <DmImageAttachment
                        storagePath={item.attachment_storage_path}
                        width={item.attachment_width}
                        height={item.attachment_height}
                        onOpen={setViewerUri}
                        onLongPress={!isOwn && !isGroup && item.sender_id ? () => openMessageOptions(item) : undefined}
                      />
                    ) : item.attachment_type === 'item' ? (
                      <DmItemAttachmentCard
                        state={
                          item.attachment_item_id
                            ? (itemPreviews.get(item.attachment_item_id) ?? { status: 'loading' })
                            : { status: 'unavailable' }
                        }
                        onOpenItem={(itemId) => router.push({ pathname: '/item/[id]', params: { id: itemId } })}
                        onOpenOwner={(ownerId, username) =>
                          navigateToProfile(router, currentUserId, ownerId, username)
                        }
                      />
                    ) : null
                  }
                  time={formatBubbleTime(item.created_at)}
                  isOwn={isOwn}
                  status={status}
                  statusRead={statusRead}
                  showAvatar={!isOwn && endsRun}
                  continuesRun={continuesRun}
                  avatarUrl={isGroup ? sender?.avatarUrl : otherUser?.avatar_url}
                  avatarName={isGroup ? (sender?.name ?? '') : displayTitle}
                  senderName={isGroup && !isOwn && !continuesRun ? sender?.name : undefined}
                  onLongPress={!isOwn && !isGroup && item.sender_id ? () => openMessageOptions(item) : undefined}
                />
              </>
            );
          }}
          contentContainerStyle={styles.messageList}
          ListFooterComponent={
            peerTyping ? <TypingIndicator avatarUrl={otherUser?.avatar_url} name={displayTitle} /> : null
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <CacheCaseLogo variant="icon" size="lg" placement="emptyState" />
              <Text style={styles.emptyText}>No messages yet. Say hi!</Text>
            </View>
          }
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={PV2.link} />
          }
          onScroll={handleMessagesScroll}
          scrollEventThrottle={100}
          onContentSizeChange={(_, contentHeight) => handleContentSizeChange(contentHeight)}
          onLayout={(e) => handleListLayout(e.nativeEvent.layout.height)}
          viewabilityConfig={NEWEST_VIEWABILITY}
          onViewableItemsChanged={handleViewableItemsChanged}
          onScrollBeginDrag={() => {
            // The user has taken over scrolling — stop pinning.
            pinToBottomRef.current = false;
            userScrollingRef.current = true;
            setListRevealed(true);
          }}
          onScrollEndDrag={(e) => {
            // No fling: the user's scroll ends here; otherwise it ends with
            // the momentum below.
            if (!e.nativeEvent.velocity?.y) userScrollingRef.current = false;
          }}
          onMomentumScrollEnd={() => {
            userScrollingRef.current = false;
          }}
        />

        {/* Pending-send banner — shown only while an ambiguous write's
            outcome is unresolved (see resolveAmbiguousSend's UNKNOWN case).
            The only way to clear this state is Retry (reuses the same
            sendId/body) — the normal composer stays disabled below so the
            user can't accidentally abandon it by starting a new send. */}
        {pendingSend && (
          <View style={styles.pendingBanner}>
            <Text style={styles.pendingBannerText} numberOfLines={1}>
              Message not confirmed as sent
            </Text>
            <TouchableOpacity
              onPress={handleRetryPendingSend}
              disabled={sending}
              style={styles.pendingRetryBtn}>
              {sending ? (
                <ActivityIndicator size="small" color={PV2.link} />
              ) : (
                <Text style={styles.pendingRetryText}>Retry</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* Tap-outside-to-dismiss for the attachment sheet. Rendered before
            the composer wrapper so the composer and sheet stay above it. */}
        {attachOpen ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setAttachOpen(false)}
            accessibilityLabel="Close attachment menu"
          />
        ) : null}

        {/* Composer — extra bottom clearance (TAB_BAR_CLEARANCE) only while
            the keyboard is closed, so it sits above the floating tab bar
            instead of underneath its touch-absorbing surface. See
            TAB_BAR_CLEARANCE's comment. With the keyboard open the home
            indicator is covered, so only a small gap is kept. */}
        <View>
          {attachOpen && !blockReadOnly ? (
            <AttachmentSheet
              onClose={() => setAttachOpen(false)}
              onShareItem={openItemPicker}
              onCamera={() => launchPhotoSource('camera')}
              onPhotos={() => launchPhotoSource('library')}
            />
          ) : null}
          {counterpartDeleted ? (
            <View
              style={[styles.readOnlyNotice, { paddingBottom: Math.max(insets.bottom, 8) + TAB_BAR_CLEARANCE }]}
              accessibilityRole="text">
              <Text style={styles.readOnlyText}>This account has been deleted. You can read your messages, but can’t reply.</Text>
            </View>
          ) : blockReadOnly ? (
            <View
              style={[styles.readOnlyNotice, { paddingBottom: Math.max(insets.bottom, 8) + TAB_BAR_CLEARANCE }]}
              testID="conversation-read-only-notice">
              <Text style={styles.readOnlyText} accessibilityLiveRegion="polite">
                {blockedByMe ? BLOCK_COPY.dmBlockedByMe : BLOCK_COPY.dmUnavailable}
              </Text>
              {blockedByMe ? (
                <Pressable
                  onPress={() => confirmBlockChange(false)}
                  disabled={blockBusy}
                  style={({ pressed }) => [styles.readOnlyAction, (pressed || blockBusy) && { opacity: 0.6 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Unblock Collector"
                  accessibilityState={{ disabled: blockBusy, busy: blockBusy }}>
                  {blockBusy ? <ActivityIndicator size="small" color={PV2.textPrimary} /> : <Text style={styles.readOnlyActionText}>Unblock</Text>}
                </Pressable>
              ) : null}
            </View>
          ) : (
          <ConversationComposer
          value={newMessage}
          onChangeText={(text) => {
            setNewMessage(text);
            notifyLocalInput(text);
          }}
          onSend={() => {
            stopLocalTyping();
            handleSend();
          }}
          sending={sending}
          locked={sending || !!pendingSend}
          bottomPadding={keyboardVisible ? 8 : Math.max(insets.bottom, 8) + TAB_BAR_CLEARANCE}
          onAttachPress={toggleAttachSheet}
          attachActive={attachOpen}
          onInputFocus={() => setAttachOpen(false)}
        />
          )}
        </View>
      </KeyboardAvoidingView>

      <PhotoConfirmSheet
        state={photoFlow}
        onClose={() => setPhotoFlow(null)}
        onChooseAnother={chooseAnotherPhoto}
        recipientUsername={isGroup ? null : (otherUser?.username ?? (paramUsername ? String(paramUsername) : null))}
        draft={newMessage}
        onSend={handleSendImage}
      />

      {report.sheet}
      <ItemPhotoViewerModal visible={!!viewerUri} uri={viewerUri ?? undefined} onClose={() => setViewerUri(null)} />

      <ShareItemPicker
        visible={itemPickerOpen}
        onClose={() => setItemPickerOpen(false)}
        recipientUsername={isGroup ? null : (otherUser?.username ?? (paramUsername ? String(paramUsername) : null))}
        draft={newMessage}
        onSend={handleSendItem}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: CHAT.bg,
  },
  flex: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Invisible (still laid out, so it measures and scrolls normally) only
  // while settling at the bottom on open — see pinToBottomRef.
  listSettling: {
    opacity: 0,
  },
  messageList: {
    flexGrow: 1,
    paddingTop: 4,
    paddingBottom: 12,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
  },
  emptyText: {
    fontSize: 15,
    color: PV2.textSecondary,
  },
  // Shown when the signed-in user can no longer see this conversation.
  readOnlyNotice: {
    paddingTop: 12,
    paddingHorizontal: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PV2.dividerColor,
  },
  readOnlyAction: {
    alignSelf: 'center',
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: PV2.border,
  },
  readOnlyActionText: {
    color: PV2.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  readOnlyText: {
    color: PV2.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  unavailableTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: PV2.textPrimary,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
  unavailableBody: {
    marginTop: 8,
    fontSize: 14,
    color: PV2.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
  unavailableAction: {
    marginTop: 18,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PV2.border,
  },
  unavailableActionText: {
    fontSize: 15,
    fontWeight: '700',
    color: PV2.textPrimary,
  },
  daySeparator: {
    alignSelf: 'center',
    marginTop: 18,
    marginBottom: 2,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.2,
    color: CHAT.separator,
  },
  // Pending-send banner — amber/warning, deliberately distinct from the
  // app's red accent/error color (this isn't a failure, just an
  // unconfirmed send) — same accentSoft-style low-alpha-fill +
  // tinted-border shape as the error banners elsewhere in this dark-theme
  // pass, just amber-hued since no warning token exists in PV2.
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: 'rgba(255,183,3,0.14)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,183,3,0.35)',
    gap: 8,
  },
  pendingBannerText: {
    flex: 1,
    fontSize: 13,
    color: '#FFB703',
  },
  pendingRetryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    minWidth: 48,
    alignItems: 'center',
  },
  pendingRetryText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFB703',
  },
});

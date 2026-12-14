import { useCallback, useEffect, useRef, useState } from 'react';

import { brandChatRoom, type ChatRoom } from '@/components/cachebooth/chat-rooms';
import { accountErrorMessage } from '@/lib/account-errors';
import { accountErrorTokenOf, type ChatRoomErrorKind } from '@/lib/cachebooth-room-errors';
import { setRoomPinned, type PinnedRoomIds } from '@/lib/cachebooth-room-pins';
import { fetchChatRooms, fetchPinnedRoomIds, pinChatRoom, unpinChatRoom } from '@/lib/cachebooth-rooms-api';

// The Chat Rooms hub's data: the rooms this collector may read and their own
// pins, both from the database. State belongs to one signed-in account: the
// hub remounts this hook (keyed by account) when the account changes, so
// nothing from the previous account stays on screen, and responses that
// arrive after unmounting (or for an older load) are dropped.

export type ChatRoomsState =
  | { status: 'loading' }
  // Rooms may be empty: the launch gate is off, or nothing is listed yet.
  | { status: 'ready'; rooms: ChatRoom[] }
  | { status: 'error'; kind: ChatRoomErrorKind; message: string };

const LOAD_ERROR = 'Couldn’t load chat rooms. Check your connection and try again.';

export function useChatRooms(userId: string | undefined) {
  const [state, setState] = useState<ChatRoomsState>({ status: 'loading' });
  const [pinned, setPinned] = useState<PinnedRoomIds>(() => new Set());
  const [pinError, setPinError] = useState<string | null>(null);
  // Only the newest load is applied.
  const loadGeneration = useRef(0);
  // Rooms with a pin change in flight: a second tap waits for the first.
  const pinBusy = useRef(new Set<string>());

  // False once unmounted: late responses are dropped.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(
    async (options?: { quiet?: boolean }) => {
      if (!userId) return;
      const mine = ++loadGeneration.current;
      if (!options?.quiet) setState((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
      const [rooms, pins] = await Promise.all([fetchChatRooms(), fetchPinnedRoomIds()]);
      if (!alive.current || mine !== loadGeneration.current) return;
      if (!rooms.ok) {
        const message = accountErrorMessage({ message: accountErrorTokenOf(rooms.error.kind) }) ?? LOAD_ERROR;
        setState({ status: 'error', kind: rooms.error.kind, message });
        return;
      }
      setState({ status: 'ready', rooms: rooms.value.map(brandChatRoom) });
      // Pins are secondary: if they fail to load, the rooms still show.
      if (pins.ok) setPinned(pins.value);
    },
    [userId],
  );

  const setPin = useCallback(
    async (roomId: string, value: boolean) => {
      if (!userId || pinBusy.current.has(roomId)) return;
      pinBusy.current.add(roomId);
      setPinError(null);
      setPinned((prev) => setRoomPinned(prev, roomId, value));
      const result = value ? await pinChatRoom(roomId) : await unpinChatRoom(roomId);
      if (!alive.current) return;
      pinBusy.current.delete(roomId);
      if (!result.ok) {
        setPinned((prev) => setRoomPinned(prev, roomId, !value));
        setPinError(
          accountErrorMessage({ message: accountErrorTokenOf(result.error.kind) }) ??
            (value ? 'Couldn’t pin this room. Please try again.' : 'Couldn’t unpin this room. Please try again.'),
        );
        // The room may have become unavailable: show what the server says now.
        if (result.error.kind !== 'network') void reload({ quiet: true });
      }
    },
    [userId, reload],
  );

  return { state, pinned, pinError, reload, setPin };
}

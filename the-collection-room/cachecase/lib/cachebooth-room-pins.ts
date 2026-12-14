// CacheBooth Chat Rooms hub: pinning helpers. Pins are stored per account in
// public.chat_room_pins (hooks/use-chat-rooms.ts reads and writes them); these
// are the pure set operations behind the hub's optimistic updates.
// No React Native imports, so they are unit-tested directly
// (lib/cachebooth-room-pins.test.ts).

export type PinnedRoomIds = ReadonlySet<string>;

// A new set with `roomId` pinned if it wasn't, or unpinned if it was.
export function togglePinnedRoom(pinned: PinnedRoomIds, roomId: string): PinnedRoomIds {
  const next = new Set(pinned);
  if (next.has(roomId)) next.delete(roomId);
  else next.add(roomId);
  return next;
}

// A new set with `roomId` pinned or unpinned, as given.
export function setRoomPinned(pinned: PinnedRoomIds, roomId: string, value: boolean): PinnedRoomIds {
  if (pinned.has(roomId) === value) return pinned;
  const next = new Set(pinned);
  if (value) next.add(roomId);
  else next.delete(roomId);
  return next;
}

// The pinned rooms, in the rooms list's own order. Ids of rooms that are not
// (or no longer) listed for this collector are ignored.
export function pinnedRooms<T extends { id: string }>(rooms: readonly T[], pinned: PinnedRoomIds): T[] {
  return rooms.filter((room) => pinned.has(room.id));
}

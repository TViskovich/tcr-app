// CacheBooth Chat Rooms hub: pinning helpers. LOCAL ONLY: pins live in the
// hub screen's state (not saved anywhere) and reset when it closes.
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

// The pinned rooms, in the rooms list's own order. Ids of rooms that no
// longer exist are ignored.
export function pinnedRooms<T extends { id: string }>(rooms: readonly T[], pinned: PinnedRoomIds): T[] {
  return rooms.filter((room) => pinned.has(room.id));
}

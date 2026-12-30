// Per-account "recents" list kept on the device — the storage behind Find
// User's recent collectors (lib/recent-profiles.ts) and Search's recent
// searches (lib/recent-searches.ts).
//
// One storage key per signed-in account, so one account never reads
// another's list. Most recent first, deduplicated by keyOf, capped at max.
// Device-local only: nothing here is sent anywhere. The in-memory mirror is
// cleared on every account change (lib/auth.tsx → clearMemory); each
// account's persisted list stays keyed to that account.
//
// Pure (storage is passed in), so it is unit tested:
//   node --test lib/account-recents.test.ts

export type RecentsStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export type AccountRecents<T> = {
  // The viewer's list, read from storage the first time this session. Never
  // throws (a read failure is an empty list).
  load(viewerId: string): Promise<T[]>;
  // Puts an entry at the top (moving it if already there).
  record(viewerId: string, entry: T): Promise<void>;
  remove(viewerId: string, key: string): Promise<void>;
  // After checking `checkedKeys` against the server: drops those not in
  // `fresh` and refreshes the rest from it. Entries recorded meanwhile are
  // kept as they are.
  reconcile(viewerId: string, checkedKeys: ReadonlySet<string>, fresh: ReadonlyMap<string, T>): Promise<void>;
  clear(viewerId: string): Promise<void>;
  subscribe(listener: () => void): () => void;
  clearMemory(): void;
};

export function createAccountRecents<T>({
  prefix,
  max,
  isEntry,
  keyOf,
  storage,
}: {
  prefix: string;
  max: number;
  isEntry: (value: unknown) => value is T;
  keyOf: (entry: T) => string;
  storage: RecentsStorage;
}): AccountRecents<T> {
  const memory = new Map<string, T[]>();
  const listeners = new Set<() => void>();
  const storageKey = (viewerId: string) => `${prefix}:${viewerId}`;
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  const same = (a: T[], b: T[]) =>
    a.length === b.length && a.every((entry, i) => JSON.stringify(entry) === JSON.stringify(b[i]));

  async function load(viewerId: string): Promise<T[]> {
    const known = memory.get(viewerId);
    if (known) return known;
    let list: T[] = [];
    try {
      const raw = await storage.getItem(storageKey(viewerId));
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) list = parsed.filter(isEntry).slice(0, max);
    } catch {
      list = [];
    }
    // A change made while this read was in flight wins.
    if (!memory.has(viewerId)) memory.set(viewerId, list);
    return memory.get(viewerId) ?? list;
  }

  function save(viewerId: string, current: T[], next: T[]) {
    if (same(current, next)) return;
    memory.set(viewerId, next);
    notify();
    storage.setItem(storageKey(viewerId), JSON.stringify(next)).catch(() => {});
  }

  return {
    load,
    async record(viewerId, entry) {
      if (!viewerId) return;
      const current = await load(viewerId);
      const key = keyOf(entry);
      save(viewerId, current, [entry, ...current.filter((e) => keyOf(e) !== key)].slice(0, max));
    },
    async remove(viewerId, key) {
      const current = await load(viewerId);
      save(
        viewerId,
        current,
        current.filter((e) => keyOf(e) !== key),
      );
    },
    async reconcile(viewerId, checkedKeys, fresh) {
      const current = await load(viewerId);
      const next = current
        .filter((e) => !checkedKeys.has(keyOf(e)) || fresh.has(keyOf(e)))
        .map((e) => fresh.get(keyOf(e)) ?? e);
      save(viewerId, current, next);
    },
    async clear(viewerId) {
      memory.set(viewerId, []);
      notify();
      await storage.removeItem(storageKey(viewerId)).catch(() => {});
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clearMemory() {
      memory.clear();
      notify();
    },
  };
}

// Discover's top sections (Feed | Search | Arrivals) — app/(tabs)/index.tsx,
// the Home bottom tab (house icon). It opens on Search the first time; after
// that it stays on whichever section was last shown (the screen stays
// mounted, like every tab).
//
// Other places can ask it to show a section — Arrivals' "Find collectors"
// and the old /search route both open Search. A mounted screen pages there
// at once; otherwise it opens on the requested section when it mounts.
//
// Pure (no React Native imports) so it is unit tested:
//   node --test lib/discover-section.test.ts

export type DiscoverSection = 'feed' | 'search' | 'arrivals';

// Left-to-right, as shown in Discover's top row and pager.
export const DISCOVER_SECTIONS: readonly { key: DiscoverSection; label: string }[] = [
  { key: 'feed', label: 'Feed' },
  { key: 'search', label: 'Search' },
  { key: 'arrivals', label: 'Arrivals' },
];

// What Discover opens on when nothing asked for a section.
export const DEFAULT_DISCOVER_SECTION: DiscoverSection = 'search';

let pending: DiscoverSection | null = null;
const requestListeners = new Set<(section: DiscoverSection) => void>();

export function requestDiscoverSection(section: DiscoverSection) {
  pending = section;
  requestListeners.forEach((listener) => listener(section));
}

export function onDiscoverSectionRequest(listener: (section: DiscoverSection) => void): () => void {
  requestListeners.add(listener);
  return () => {
    requestListeners.delete(listener);
  };
}

// The section a screen mounting now should open on.
export function initialDiscoverSection(): DiscoverSection {
  return pending ?? DEFAULT_DISCOVER_SECTION;
}

export function clearPendingDiscoverSection() {
  pending = null;
}

// Tests only.
export function resetDiscoverSectionState() {
  pending = null;
  requestListeners.clear();
}

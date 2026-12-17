// CacheBooth content model + STATIC PLACEHOLDER data (UI foundation only).
//
// The components render whatever BoothCardContent they are given, so real
// content can replace the placeholder arrays below without touching the
// screen or the components. Deliberately no live status, viewer counts or
// host handles here: those must come from real data when the feature exists,
// never from placeholders.
import type { ImageSourcePropType } from 'react-native';

export type BoothCardContent = {
  id: string;
  title: string;
  subtitle?: string;
  // Optional card background image (local assets only).
  background?: ImageSourcePropType;
};

export type CategoryOption = {
  key: string;
  label: string;
};

export type CacheBoothSection = 'live' | 'booths' | 'directory';

export const CACHEBOOTH_SECTIONS: { key: CacheBoothSection; label: string }[] = [
  { key: 'live', label: 'Live' },
  { key: 'booths', label: 'Booths' },
  { key: 'directory', label: 'Directory' },
];

const placeholders = (prefix: string, count: number, subtitle: string): BoothCardContent[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}-${i + 1}`, title: 'Coming soon', subtitle }));

export const PLACEHOLDER_TOP_ACTIVITY = placeholders('activity', 6, 'Booth');

export const PLACEHOLDER_CATEGORIES: CategoryOption[] = [
  { key: 'pokemon', label: 'Pokémon' },
  { key: 'comics', label: 'Comics' },
  { key: 'one-piece', label: 'One Piece' },
  { key: 'lego', label: 'Lego' },
];

export const PLACEHOLDER_SELLING = placeholders('selling', 3, 'Selling');
// Chat Room cards come from components/cachebooth/chat-rooms.ts.
// Bulletin shows two cards per page.
export const PLACEHOLDER_BULLETIN = placeholders('bulletin', 6, 'Bulletin');

// Booths section: secondary navigation.
export type BoothsTab = 'following' | 'explore' | 'local';

export const BOOTHS_TABS: { key: BoothsTab; label: string }[] = [
  { key: 'following', label: 'Following' },
  { key: 'explore', label: 'Explore' },
  { key: 'local', label: 'Local' },
];

// Expanded booth directory (shown under a banner). Display text only: entries
// and actions are visual placeholders with no destinations behind them.
export type BoothDirectorySection = {
  title: string;
  entries: string[];
};

// One column holds one or more stacked sections. `flex` is the column's
// relative width (default 1, i.e. equal columns).
export type BoothDirectoryColumn = {
  sections: BoothDirectorySection[];
  flex?: number;
};

// Directory buttons. Only Visit Booth can be wired up (it opens the booth
// page); Message stays a visual placeholder.
export type BoothDirectoryAction = {
  kind: 'message' | 'visit-booth';
  label: string;
};

export type BoothDirectoryContent = {
  heading: string;
  columns: BoothDirectoryColumn[];
  actions: BoothDirectoryAction[];
};

// The community sections every booth directory lists (Chat Rooms, then
// Selling over Bulletin). Shared by the Booths list and the booth page.
export const PLACEHOLDER_COMMUNITY_COLUMNS: BoothDirectoryColumn[] = [
  { sections: [{ title: 'Chat Rooms', entries: ['the-lobby', 'new-releases', 'top-9-showcase'] }] },
  {
    sections: [
      { title: 'Selling', entries: ['open-floor'] },
      { title: 'Bulletin', entries: ['cache-updates'] },
    ],
  },
];

// The directory layout the official CacheCase booth uses; other placeholder
// booths reuse it with their own name heading the first column.
export const placeholderBoothDirectory = (boothName: string): BoothDirectoryContent => ({
  heading: 'Directory',
  // The middle column carries the longest entry names.
  columns: [
    { sections: [{ title: boothName, entries: ['profile', 'collections', 'items'] }], flex: 1 },
    { ...PLACEHOLDER_COMMUNITY_COLUMNS[0], flex: 1.35 },
    { ...PLACEHOLDER_COMMUNITY_COLUMNS[1], flex: 1.1 },
  ],
  actions: [
    { kind: 'message', label: 'Message' },
    { kind: 'visit-booth', label: 'Visit Booth' },
  ],
});

// One booth banner. `displayNumber` is display text only: it is not a booth
// identifier and must not be stored or used to look anything up.
export type BoothBannerContent = {
  id: string;
  name: string;
  displayNumber: string;
  featured?: boolean;
  directory: BoothDirectoryContent;
};

// Following: local visual fixtures. These are not accounts, booth records or
// follow relationships, and the numbers are not reserved booth IDs.
const fixture = (id: string, name: string, displayNumber: string, featured?: boolean): BoothBannerContent => ({
  id,
  name,
  displayNumber,
  featured,
  directory: placeholderBoothDirectory(name.toLowerCase()),
});

export const PLACEHOLDER_FOLLOWING_BOOTHS: BoothBannerContent[] = [
  fixture('fixture-1', 'CACHECASE', '#101', true),
  fixture('fixture-2', 'HITMERIPPERS', '#111'),
  fixture('fixture-3', 'LEGOBANDS', '#151'),
  fixture('fixture-4', 'THEGOAT', '#143'),
  fixture('fixture-5', 'POKEPOKE', '#345'),
  fixture('fixture-6', 'MR.JORDANS', '#352'),
];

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

// One booth banner. `displayNumber` is display text only: it is not a booth
// identifier and must not be stored or used to look anything up.
export type BoothBannerContent = {
  id: string;
  name: string;
  displayNumber: string;
  featured?: boolean;
};

// Following: local visual fixtures. These are not accounts, booth records or
// follow relationships, and the numbers are not reserved booth IDs.
export const PLACEHOLDER_FOLLOWING_BOOTHS: BoothBannerContent[] = [
  { id: 'fixture-1', name: 'CACHECASE', displayNumber: '#101', featured: true },
  { id: 'fixture-2', name: 'HITMERIPPERS', displayNumber: '#111' },
  { id: 'fixture-3', name: 'LEGOBANDS', displayNumber: '#151' },
  { id: 'fixture-4', name: 'THEGOAT', displayNumber: '#143' },
  { id: 'fixture-5', name: 'POKEPOKE', displayNumber: '#345' },
  { id: 'fixture-6', name: 'MR.JORDANS', displayNumber: '#352' },
];

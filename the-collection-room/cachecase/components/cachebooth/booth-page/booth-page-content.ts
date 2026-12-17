// Individual booth page: content model + STATIC FIXTURE data (frontend
// skeleton only).
//
// The page renders whatever BoothPageContent it is given, so real booth data
// can replace these fixtures later without layout changes. Every value here
// is a placeholder: follower counts, timestamps and item counts are display
// text, not account statistics, and nothing is fetched or stored.
import type { ImageSourcePropType } from 'react-native';

import {
  PLACEHOLDER_COMMUNITY_COLUMNS,
  PLACEHOLDER_FOLLOWING_BOOTHS,
  type BoothBannerContent,
  type BoothDirectoryContent,
} from '../cachebooth-content';

// Local images only. A missing image renders a neutral placeholder of the
// same size, so artwork can be added later without layout changes.
type LocalImage = ImageSourcePropType | undefined;

// A round avatar. With `backdrop`, the image is a transparent logo shown
// contained on that color; without it, the image fills the circle.
export type BoothAvatar = {
  source: ImageSourcePropType;
  backdrop?: string;
};

export type BoothIdentity = {
  name: string;
  // Display text such as "#101" — not an identifier.
  displayNumber: string;
  classification: string;
  followersLabel: string;
  description: string;
  cover?: LocalImage;
  avatar?: BoothAvatar;
};

export type FeaturedPost = {
  id: string;
  authorHandle: string;
  authorAvatar?: BoothAvatar;
  timeLabel: string;
  body: string;
  // Shown stacked on the card's right side (one or two images).
  images: LocalImage[];
};

export type ShowcaseEntry = {
  id: string;
  title: string;
  image?: LocalImage;
};

export type CollectionPreview = {
  id: string;
  title: string;
  itemCountLabel: string;
  image?: LocalImage;
};

export type FeatureBanner = {
  key: 'selling' | 'chat-room' | 'bulletin';
  title: string;
  image?: LocalImage;
};

export type BoothPageTab = 'booth' | 'about' | 'reviews';

export const BOOTH_PAGE_TABS: { key: BoothPageTab; label: string }[] = [
  { key: 'booth', label: 'Booth' },
  { key: 'about', label: 'About' },
  { key: 'reviews', label: 'Reviews' },
];

export type BoothPageContent = {
  id: string;
  identity: BoothIdentity;
  featured: FeaturedPost[];
  showcase: ShowcaseEntry[];
  collections: CollectionPreview[];
  banners: FeatureBanner[];
  directory: BoothDirectoryContent;
};

// The CacheCase CC mark on a light gray disc.
const CACHECASE_AVATAR: BoothAvatar = {
  source: require('@/assets/profile-logos/CC-Color-Mono.png'),
  backdrop: '#D3D3D1',
};

// Bottom-of-page directory: the community sections only (no profile column
// and no buttons — the page itself is the booth).
const BOOTH_PAGE_DIRECTORY: BoothDirectoryContent = {
  heading: 'Directory',
  columns: PLACEHOLDER_COMMUNITY_COLUMNS,
  actions: [],
};

const PLACEHOLDER_SHOWCASE: ShowcaseEntry[] = [
  { id: 'showcase-1', title: 'Top pull' },
  { id: 'showcase-2', title: 'Jordan grail' },
  { id: 'showcase-3', title: 'New arrival' },
  { id: 'showcase-4', title: 'Fresh slab' },
];

const PLACEHOLDER_COLLECTIONS: CollectionPreview[] = [
  { id: 'collection-1', title: 'Jordan Tribute', itemCountLabel: '20 items' },
  { id: 'collection-2', title: 'Rookie Cards', itemCountLabel: '18 items' },
  { id: 'collection-3', title: 'Gatorade Gold', itemCountLabel: '20 items' },
  { id: 'collection-4', title: 'Vintage Vault', itemCountLabel: '12 items' },
];

const PLACEHOLDER_BANNERS: FeatureBanner[] = [
  { key: 'selling', title: 'Selling' },
  { key: 'chat-room', title: 'Chat Room' },
  { key: 'bulletin', title: 'Bulletin' },
];

// Shared page body for fixture booths; identity and featured author vary.
function fixturePage(
  booth: BoothBannerContent,
  identity: Partial<BoothIdentity> & Pick<BoothIdentity, 'description' | 'followersLabel'>,
  featuredBody: string,
): BoothPageContent {
  const handle = booth.name.toLowerCase();
  return {
    id: booth.id,
    identity: {
      name: handle,
      displayNumber: booth.displayNumber,
      classification: 'Collector Booth',
      ...identity,
    },
    featured: [
      {
        id: `${booth.id}-featured-1`,
        authorHandle: `@${handle}`,
        authorAvatar: identity.avatar,
        timeLabel: '2 days',
        body: featuredBody,
        images: [undefined, undefined],
      },
    ],
    showcase: PLACEHOLDER_SHOWCASE,
    collections: PLACEHOLDER_COLLECTIONS,
    banners: PLACEHOLDER_BANNERS,
    directory: BOOTH_PAGE_DIRECTORY,
  };
}

// Per-booth fixture overrides, keyed by the Booths list fixture id. Booths
// not listed here get the generic fixture text.
const FIXTURE_IDENTITY: Record<string, { followersLabel: string; description: string; featured: string; avatar?: BoothAvatar }> = {
  'fixture-1': {
    followersLabel: '6K',
    description:
      'A collector-run booth built to showcase grails, share new discoveries, and bring the collecting community together.',
    featured: 'we just discovered the holy grail of Gengar at Booth #112!',
    avatar: CACHECASE_AVATAR,
  },
};

const GENERIC_IDENTITY = {
  followersLabel: '1K',
  description: 'A collector booth on CacheBooth. Booth details will appear here.',
  featured: 'New finds are on the way. Check back soon!',
};

// The booth page for a Booths list fixture, or null for an unknown id.
export function getBoothPage(boothId: string): BoothPageContent | null {
  const booth = PLACEHOLDER_FOLLOWING_BOOTHS.find((b) => b.id === boothId);
  if (!booth) return null;
  const { featured, ...identity } = FIXTURE_IDENTITY[booth.id] ?? GENERIC_IDENTITY;
  return fixturePage(booth, identity, featured);
}

export function boothPageHref(boothId: string) {
  return { pathname: '/cachebooth-booth/[boothId]', params: { boothId } } as const;
}

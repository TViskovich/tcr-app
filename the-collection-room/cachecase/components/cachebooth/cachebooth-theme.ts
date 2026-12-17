// CacheBooth (Community Expansion) — shared layout and color tokens.
// Colors are taken from the existing app palette (PV2) and the CacheCase
// brand foil (IRIDESCENT_STROKE) rather than new hex values, so the screen
// stays in the same dark theme as the rest of the app.
import { Platform } from 'react-native';

import { IRIDESCENT_STROKE } from '@/components/navigation/cachecase-grid-icon';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';

export const CB = {
  bg: PV2.bg,
  card: PV2.panel,
  cardBorder: PV2.panelBorder,
  placeholderFill: PV2.emptyCardBg,
  textPrimary: PV2.textPrimary,
  textSecondary: PV2.textSecondary,
  textTertiary: PV2.textTertiary,
  dotInactive: PV2.textTertiary,
  dotActive: PV2.textSecondary,
  // Selected states (section tab border, category chip fill) use the brand foil.
  foil: IRIDESCENT_STROKE,
  // Dark text on the light foil fill.
  onFoil: PV2.bg,
  // Booth banners: muted frame, dark placeholder where the booth image will go,
  // a light-gray nameplate triangle with dark text, and dark translucent
  // controls (chevron button, Featured badge) over the image area.
  bannerBorder: PV2.border,
  bannerFill: PV2.panel,
  nameplateLight: '#DDE0E5',
  nameplateDark: '#A4A9B1',
  onNameplate: '#121317',
  bannerControl: 'rgba(28,28,32,0.86)',
  // Expanded booth directory: panel a step lighter than the page, entries
  // between the secondary and tertiary text tones.
  directoryFill: PV2.panel,
  directoryEntry: 'rgba(255,255,255,0.52)',
} as const;

// Horizontal page margin and vertical rhythm, matching other tab screens' 16pt gutters.
export const CB_GUTTER = 16;
export const CB_SECTION_GAP = 28;
export const CB_GRID_GAP = 10;
export const CB_CARD_RADIUS = 16;

// Condensed display lettering (booth nameplates, directory, booth page).
// Avenir Next Condensed ships with iOS; other platforms fall back to the
// system font at a matching weight.
export const CB_FONT = {
  condensedBold: Platform.select({
    ios: { fontFamily: 'AvenirNextCondensed-Bold' },
    default: { fontWeight: '800' as const },
  }),
  condensedDemi: Platform.select({
    ios: { fontFamily: 'AvenirNextCondensed-DemiBold' },
    default: { fontWeight: '700' as const },
  }),
  condensedMedium: Platform.select({
    ios: { fontFamily: 'AvenirNextCondensed-Medium' },
    default: { fontWeight: '500' as const },
  }),
};

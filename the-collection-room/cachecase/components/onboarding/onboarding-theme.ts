// Design tokens for the onboarding walkthrough, copied from the design export
// (src/index.css @theme and the Tailwind classes in src/onboarding/steps.tsx).
// Deliberately separate from PV2: the walkthrough reproduces the design's own
// palette and Nunito Sans typography, and nothing else in the app uses them.
import { Easing } from 'react-native-reanimated';

export const OB = {
  ink: '#07070c',
  panel: '#0e0e15',
  line: '#24242e',
  lineStrong: '#3a3a46',
  mute: '#8b8b98',
  signal: '#4da3ff',
  white: '#ffffff',
  white90: 'rgba(255,255,255,0.9)',
  white95: 'rgba(255,255,255,0.95)',
  white30: 'rgba(255,255,255,0.3)',
  white25: 'rgba(255,255,255,0.25)',
  footerLine: 'rgba(255,255,255,0.06)',
} as const;

/** `collectorGradient`: 90deg, used on titles and the Welcome tagline. */
export const COLLECTOR_GRADIENT = {
  colors: ['#9ff3e9', '#f5ee9b', '#e7c8e8', '#a9dff3', '#8ca2ff'] as const,
  locations: [0, 0.27, 0.5, 0.72, 1] as const,
};

/** `.holo-ring` border: linear-gradient(110deg, …). */
export const HOLO_RING = {
  angle: 110,
  colors: ['#ff6ad5', '#ffc46b', '#6ef3ff', '#a98bff'] as const,
  locations: [0, 0.3, 0.62, 1] as const,
};

/** The walkthrough button's conic border stops (`from 18deg`), in percent. */
export const BUTTON_CONIC: readonly (readonly [string, number])[] = [
  ['#d7a5dc', 0], ['#414952', 8], ['#747f8e', 19], ['#a1ecff', 23], ['#44505b', 28],
  ['#eea9d9', 35], ['#5c6874', 43], ['#99d5c1', 50], ['#4b5e78', 60], ['#434951', 67],
  ['#bdedf3', 74], ['#d5a9dc', 79], ['#64727b', 84], ['#bde3ed', 96], ['#d7a5dc', 100],
];

/** Nunito Sans, one static face per weight the four screens use. */
export const FONT = {
  regular: 'NunitoSans_400Regular',
  semibold: 'NunitoSans_600SemiBold',
  bold: 'NunitoSans_700Bold',
  extrabold: 'NunitoSans_800ExtraBold',
  black: 'NunitoSans_900Black',
} as const;

export const FONT_FILES = {
  [FONT.regular]: require('@/assets/fonts/nunito-sans/NunitoSans_400Regular.ttf'),
  [FONT.semibold]: require('@/assets/fonts/nunito-sans/NunitoSans_600SemiBold.ttf'),
  [FONT.bold]: require('@/assets/fonts/nunito-sans/NunitoSans_700Bold.ttf'),
  [FONT.extrabold]: require('@/assets/fonts/nunito-sans/NunitoSans_800ExtraBold.ttf'),
  [FONT.black]: require('@/assets/fonts/nunito-sans/NunitoSans_900Black.ttf'),
};

/** The design's motion curves (index.css keyframes and Tailwind v4 defaults). */
export const MOTION = {
  /** `animate-rise` / `animate-step-in`: cubic-bezier(0.2, 0.8, 0.2, 1). */
  rise: Easing.bezier(0.2, 0.8, 0.2, 1),
  riseMs: 520,
  stepInMs: 420,
  stepInOffset: 28,
  riseOffset: 14,
  /** Tailwind v4 `ease-out`: cubic-bezier(0, 0, 0.2, 1). */
  easeOut: Easing.bezier(0, 0, 0.2, 1),
  /** Tailwind v4 default transition curve: cubic-bezier(0.4, 0, 0.2, 1). */
  standard: Easing.bezier(0.4, 0, 0.2, 1),
} as const;

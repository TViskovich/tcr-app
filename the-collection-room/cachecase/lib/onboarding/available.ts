// Whether this build may show the onboarding screens at all (the artwork
// release gate, lib/onboarding/artwork-status.ts): always in development,
// and in a release build only once every manifest entry is approved.
import manifest from '@/assets/onboarding/artwork-manifest.json';

import { onboardingAvailable, type ArtworkManifest } from './artwork-status';

export const ONBOARDING_AVAILABLE = onboardingAvailable({ dev: __DEV__, manifest: manifest as ArtworkManifest });

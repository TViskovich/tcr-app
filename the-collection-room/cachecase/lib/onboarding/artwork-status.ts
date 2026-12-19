// Release status of the onboarding walkthrough's artwork and wording
// (assets/onboarding/artwork-manifest.json). Pure functions over the manifest,
// so node tests can use them without React Native.
//
// Release builds are refused at config time while anything is unapproved
// (scripts/deploy/onboarding-artwork-gate.cjs). As a second line of defence a
// release binary never shows the walkthrough with unapproved entries: it
// behaves exactly as the app did before onboarding existed (no automatic
// introduction after sign-in, no App Guide on the Dashboard). Development
// builds always show it.

export type ArtworkStatus = 'clear' | 'review' | 'placeholder';

export type ArtworkEntry = {
  id: string;
  file: string;
  status: ArtworkStatus;
  usedOn: string[];
  concern?: string;
};

export type CopyEntry = {
  id: string;
  text: string;
  status: ArtworkStatus;
  usedOn: string[];
  concern?: string;
};

export type ArtworkManifest = {
  artwork: ArtworkEntry[];
  copy: CopyEntry[];
};

/** Entries (artwork and wording) not yet approved for release. */
export function pendingEntries(manifest: ArtworkManifest): (ArtworkEntry | CopyEntry)[] {
  return [...manifest.artwork, ...manifest.copy].filter((entry) => entry.status !== 'clear');
}

/** Whether this build may show the walkthrough at all. */
export function onboardingAvailable({ dev, manifest }: { dev: boolean; manifest: ArtworkManifest }): boolean {
  return dev || pendingEntries(manifest).length === 0;
}

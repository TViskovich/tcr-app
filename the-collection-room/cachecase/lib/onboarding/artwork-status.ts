// Release status of the onboarding walkthrough's artwork and wording
// (assets/onboarding/artwork-manifest.json). Pure functions over the manifest,
// so node tests can use them without React Native.
//
// Releasable: 'clear' (no third-party content identified), or 'approved'
// (third-party content the product owner approved shipping as designed —
// only with its approval record). Anything else — 'review', 'placeholder',
// an unknown status, or 'approved' without a record — is unapproved.
//
// Release builds are refused at config time while anything is unapproved
// (scripts/deploy/onboarding-artwork-gate.cjs). As a second line of defence a
// release binary never shows the walkthrough with unapproved entries: it
// behaves exactly as the app did before onboarding existed (no automatic
// introduction after sign-in, no App Guide on the Dashboard). Development
// builds always show it.

export type ArtworkStatus = 'clear' | 'approved' | 'review' | 'placeholder';

// Who approved an 'approved' entry, when, and the decision.
export type ArtworkApproval = { by: string; on: string; decision: string };

export type ArtworkEntry = {
  id: string;
  file: string;
  status: ArtworkStatus;
  usedOn: string[];
  concern?: string;
  approval?: ArtworkApproval;
};

export type CopyEntry = {
  id: string;
  text: string;
  status: ArtworkStatus;
  usedOn: string[];
  concern?: string;
  approval?: ArtworkApproval;
};

export type ArtworkManifest = {
  artwork: ArtworkEntry[];
  copy: CopyEntry[];
};

/** Whether one entry may ship (see the rule above). */
export function isReleasable(entry: ArtworkEntry | CopyEntry): boolean {
  if (entry.status === 'clear') return true;
  if (entry.status !== 'approved') return false;
  const a = entry.approval;
  return !!a && !!a.by?.trim() && !Number.isNaN(Date.parse(a.on)) && !!a.decision?.trim();
}

/** Entries (artwork and wording) not yet approved for release. */
export function pendingEntries(manifest: ArtworkManifest): (ArtworkEntry | CopyEntry)[] {
  return [...manifest.artwork, ...manifest.copy].filter((entry) => !isReleasable(entry));
}

/** Whether this build may show the walkthrough at all. */
export function onboardingAvailable({ dev, manifest }: { dev: boolean; manifest: ArtworkManifest }): boolean {
  return dev || pendingEntries(manifest).length === 0;
}

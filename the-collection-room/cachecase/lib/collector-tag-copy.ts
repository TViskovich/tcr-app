// Copy for the collector tag sheet (components/tagging/collector-tag-sheet.tsx).
// The Tag button on Item Detail and Collection Detail is shown to every
// viewer, but only the owner can tag. A non-owner used to land on a bare
// "No one is tagged yet" with no action and no explanation, which read as a
// broken tagging screen (TestFlight feedback AD9Jg_400NJgcJBNzqdL8No).

export type TagKind = 'item' | 'collection';

export type TagEmptyState = {
  title: string;
  body: string;
  // The owner gets an in-body "Tag Collectors" button as well as the header's
  // "Add", so the way forward is obvious on an empty sheet.
  showTagButton: boolean;
};

export function tagSheetEmptyState(args: {
  isOwner: boolean;
  kind: TagKind;
  ownerUsername?: string | null;
}): TagEmptyState {
  const { isOwner, kind } = args;
  if (isOwner) {
    return {
      title: 'No one is tagged yet',
      body: `Tag collectors to show this ${kind} on their profile.`,
      showTagButton: true,
    };
  }
  const owner = args.ownerUsername?.trim();
  return {
    title: 'No one is tagged yet',
    body: owner
      ? `Only @${owner} can tag collectors on this ${kind}.`
      : `Only the owner can tag collectors on this ${kind}.`,
    showTagButton: false,
  };
}

// The sheet's subtitle: what the item or collection is called on its own
// screen. An item's raw `title` is empty for sports cards (named by player),
// which used to show the generic fallback "Item".
export function tagSheetSubtitle(displayTitle: string | null | undefined, kind: TagKind): string {
  const t = displayTitle?.trim();
  if (t) return t;
  return kind === 'item' ? 'Untitled Item' : 'Collection';
}

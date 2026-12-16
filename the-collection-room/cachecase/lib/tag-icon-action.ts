// What the Tag icon on Item Detail and Collection Detail does — one rule for
// both screens, so the icon never has two meanings or a second button.
//
// - Signed-in viewer who doesn't own the content: SAVE / UNSAVE it to their
//   private Profile → Tagged (saved_cards / saved_folders). This is the Tag
//   icon's permanent behavior for non-owners, whatever the collectorTagging
//   flag says.
// - Owner: nothing to save (you don't save your own content). Only while
//   collector tagging is switched on (lib/beta-features.ts) AND the database
//   has it does the owner's Tag icon open the original collector Tag sheet.
// - Anyone else (signed out, content not loaded, not saveable): no icon.
//
// Pure module (no React Native imports) so it is unit-tested with Node
// (lib/tag-icon-action.test.ts).

export type TagIconAction = 'save' | 'collectorTags' | null;

export function tagIconAction({
  signedIn,
  isOwner,
  saveable,
  collectorTaggingAvailable,
}: {
  signedIn: boolean;
  /** The signed-in viewer owns this item/collection. */
  isOwner: boolean;
  /** Loaded and eligible to be saved (a collection must be public — Profile
   *  → Tagged lists public collections only). */
  saveable: boolean;
  /** Collector tagging is switched on and this database has it
   *  (hooks/use-tagging-available.ts). */
  collectorTaggingAvailable: boolean;
}): TagIconAction {
  if (!signedIn) return null;
  if (!isOwner) return saveable ? 'save' : null;
  return collectorTaggingAvailable ? 'collectorTags' : null;
}

// Every walkthrough step must open at the top. On iOS (Fabric), React Native
// recycles native scroll views: when Next/Back is pressed while a step is
// still scrolling (momentum or an animated scroll), its UIScrollView is
// recycled with the offset reset to 0 but the scroll animation still
// running, and the next step's ScrollView — built from that recycled view —
// is carried down by it, hiding the heading. A plain scrollTo(0) on mount is
// a no-op there (the offset already reads 0 until the animation moves it),
// so StepLayout instead undoes any scroll the user did not start in the
// first moments after the step opens.

/** A scroll arriving later than this after a step opens is never treated as inherited. */
export const INHERITED_SCROLL_WINDOW_MS = 1500;

export function shouldUndoInheritedScroll({
  y,
  userDragged,
  msSinceOpen,
  devCapture,
}: {
  /** The scroll event's vertical content offset. */
  y: number;
  /** The user has started a drag on this step's ScrollView. */
  userDragged: boolean;
  msSinceOpen: number;
  /** A development capture link asked for this step to open scrolled. */
  devCapture: boolean;
}): boolean {
  return !devCapture && !userDragged && msSinceOpen < INHERITED_SCROLL_WINDOW_MS && Math.abs(y) > 0.5;
}

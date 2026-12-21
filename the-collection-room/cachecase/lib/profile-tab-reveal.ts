// Profile tab reveal — where the Profile screen's one ScrollView should be
// after the collector switches tab, so the selected tab's body is visible.
//
// Why it's needed: the shared showcase above the tab row (identity card +
// the full-width Grails grid) is about a full screen tall on a phone, so on
// an unscrolled profile the tab row sits just above the floating nav and
// every tab's body starts below the fold. Switching tab swaps the body but
// not the scroll offset, so an empty state ("No tagged items yet", "No items
// yet" + Add First Item) or a load error stayed hidden behind the floating
// nav until the collector thought to scroll.
//
// Rule (like scrollIntoView's "nearest"): scroll the least distance that
// shows the whole body between the pinned tab row and the floating nav's
// top edge (less the page's own end clearance), never past the content's
// real scroll range. A body taller than that band (an empty state at a very
// large accessibility text size on a small phone) is aligned by its start,
// so its title is what shows. The screen asks for this only for a tab
// showing its empty state or load error — a tab with content is never
// moved. Pure geometry — no React Native.

export type TabRevealInput = {
  // Current content offset.
  scrollY: number;
  // The ScrollView's own height, and its content's full height (padding
  // included).
  viewportHeight: number;
  contentHeight: number;
  // The active tab body, in content coordinates.
  bodyTop: number;
  bodyHeight: number;
  // Height of the sticky tab row: once it pins, the top of the viewport
  // this tall is covered.
  pinnedTop: number;
  // Viewport y where the floating nav begins (it overlays the ScrollView).
  navTop: number;
  // Space kept between the body's end and the nav.
  clearance: number;
};

// The content offset to scroll to, or null to leave the page as it is
// (already visible, or not measured yet).
export function tabRevealOffset(input: TabRevealInput): number | null {
  const { scrollY, viewportHeight, contentHeight, bodyTop, bodyHeight, pinnedTop, navTop, clearance } = input;
  if (!(viewportHeight > 0) || !(bodyHeight > 0)) return null;
  const visibleBottom = Math.min(viewportHeight, navTop) - clearance;

  let target = scrollY;
  const bodyBottom = bodyTop + bodyHeight;
  // Its end is below the visible band: scroll up just enough.
  if (bodyBottom - target > visibleBottom) target = bodyBottom - visibleBottom;
  // Its start is under the pinned tab row (scrolled past it, or the body is
  // taller than the band): its start wins.
  if (bodyTop - target < pinnedTop) target = bodyTop - pinnedTop;

  const maxY = Math.max(0, contentHeight - viewportHeight);
  target = Math.min(Math.max(target, 0), maxY);
  return Math.abs(target - scrollY) > 1 ? target : null;
}

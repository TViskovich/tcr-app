// Where an anchored dropdown opens on the item screens (AnchoredMenuHost —
// components/profile-v2/profile-v2-anchored-menu.tsx), and how tall its
// option list may be. Pure (no React Native imports) so it is unit tested:
// node --test lib/anchored-menu-placement.test.ts
//
// All values are window y-coordinates / heights in pt. The visible band is
// the part of the screen the menu may occupy: below the screen's header and
// above the floating tab bar (plus margins) — and never past either end of
// the scroll content the menu is drawn in.
//
// Rule: open below when the whole menu fits there; otherwise open above when
// it fits there; otherwise open on the roomier side and cap the list to that
// space so its options scroll inside the menu. Every option therefore stays
// on screen and reachable, never underneath the tab bar.

// Space between the trigger and the menu.
export const MENU_GAP = 6;
// A list squeezed into very little room still shows ~3 rows; below that the
// page can be scrolled to reveal the rest of the menu.
export const MIN_LIST_HEIGHT = 132;

export type MenuPlacementInput = {
  anchorTop: number;
  anchorBottom: number;
  visibleTop: number;
  visibleBottom: number;
  // The options' full, unconstrained height (the list's content height).
  contentHeight: number;
  // Borders + vertical padding around the list.
  chrome: number;
  // The tallest the list may ever be (e.g. ~55% of the screen for long
  // lists); Infinity for no cap of its own.
  maxListHeight: number;
};

export type MenuPlacement = {
  side: 'below' | 'above';
  // Max height for the scrolling options list.
  listMaxHeight: number;
};

export function placeAnchoredMenu(input: MenuPlacementInput): MenuPlacement {
  const { anchorTop, anchorBottom, visibleTop, visibleBottom, contentHeight, chrome, maxListHeight } = input;
  const spaceBelow = visibleBottom - (anchorBottom + MENU_GAP);
  const spaceAbove = anchorTop - MENU_GAP - visibleTop;
  const listHeight = Math.min(contentHeight, maxListHeight);
  const menuHeight = listHeight + chrome;

  if (menuHeight <= spaceBelow) return { side: 'below', listMaxHeight: maxListHeight };
  if (menuHeight <= spaceAbove) return { side: 'above', listMaxHeight: maxListHeight };

  const side = spaceAbove > spaceBelow ? 'above' : 'below';
  const space = side === 'above' ? spaceAbove : spaceBelow;
  return {
    side,
    listMaxHeight: Math.min(maxListHeight, Math.max(MIN_LIST_HEIGHT, space - chrome)),
  };
}

// ── Horizontal ───────────────────────────────────────────────────────────
// Window x of a left-aligned ('start') menu's left edge. It lines up with
// its trigger's left edge; when that would run the menu (its measured width)
// past the right safe edge + margin (a trigger near the right of the screen,
// e.g. a header's ⋯ button) it moves left just enough to fit. It is never
// pushed further left than the left safe edge + margin, or than its trigger
// if that already sits nearer the edge. A menu that already fits is
// unchanged.
export type MenuLeftInput = {
  anchorX: number;
  menuWidth: number;
  windowWidth: number;
  insetLeft: number;
  insetRight: number;
  margin: number;
};

export function placeMenuLeft({ anchorX, menuWidth, windowWidth, insetLeft, insetRight, margin }: MenuLeftInput): number {
  const rightLimit = windowWidth - insetRight - margin;
  if (anchorX + menuWidth <= rightLimit) return anchorX;
  const leftLimit = Math.min(anchorX, insetLeft + margin);
  return Math.max(leftLimit, rightLimit - menuWidth);
}

// Where a 'start' menu is laid out for the one hidden frame in which its
// width is measured: far enough left that it has the whole safe width to
// size itself in (at its trigger when that is already further left).
export function menuMeasuringLeft(anchorX: number, insetLeft: number, margin: number): number {
  return Math.min(anchorX, insetLeft + margin);
}

/// <reference types="node" />
// Unit tests for anchored dropdown placement on the item screens.
// Run: node --test lib/anchored-menu-placement.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MENU_GAP, MIN_LIST_HEIGHT, menuMeasuringLeft, placeAnchoredMenu, placeMenuLeft } from './anchored-menu-placement.ts';
import { floatingBarTop } from './bottom-overlay-layout.ts';

// iPhone 15-class window: 852pt tall, 34pt home indicator, header ends ~110.
const WINDOW = 852;
const INSET_BOTTOM = 34;
const MARGIN = 16;
const VISIBLE_TOP = 110 + 8;
const VISIBLE_BOTTOM = WINDOW - floatingBarTop(INSET_BOTTOM) - MARGIN; // above the tab bar
const CHROME = 10;
const ROW = 42;
const TRIGGER = 46;
// Other → Category: "-" + 7 categories, the last being "Other".
const CATEGORY_LIST = 8 * ROW;
const LONG_CAP = Math.round((WINDOW - 59 - INSET_BOTTOM) * 0.55) - CHROME;

function place(anchorTop: number, contentHeight: number, maxListHeight = LONG_CAP) {
  return placeAnchoredMenu({
    anchorTop,
    anchorBottom: anchorTop + TRIGGER,
    visibleTop: VISIBLE_TOP,
    visibleBottom: VISIBLE_BOTTOM,
    contentHeight,
    chrome: CHROME,
    maxListHeight,
  });
}

// The menu's window extent for a placement, as the menu box draws it.
function extent(anchorTop: number, contentHeight: number, maxListHeight = LONG_CAP) {
  const p = place(anchorTop, contentHeight, maxListHeight);
  const height = Math.min(contentHeight, p.listMaxHeight) + CHROME;
  const top = p.side === 'below' ? anchorTop + TRIGGER + MENU_GAP : anchorTop - MENU_GAP - height;
  return { ...p, top, bottom: top + height, height };
}

test('a menu with room below opens below, uncapped by the screen', () => {
  const p = place(200, CATEGORY_LIST);
  assert.equal(p.side, 'below');
  assert.equal(p.listMaxHeight, LONG_CAP);
});

test('reported bug: Category near the bottom never extends under the tab bar', () => {
  // Sweep the trigger across every on-screen position.
  for (let anchorTop = VISIBLE_TOP; anchorTop + TRIGGER <= VISIBLE_BOTTOM; anchorTop += 4) {
    const e = extent(anchorTop, CATEGORY_LIST);
    assert.ok(e.bottom <= VISIBLE_BOTTOM, `anchor ${anchorTop}: menu bottom ${e.bottom} > ${VISIBLE_BOTTOM}`);
    assert.ok(e.top >= VISIBLE_TOP, `anchor ${anchorTop}: menu top ${e.top} < ${VISIBLE_TOP}`);
  }
});

test('near the bottom, a menu that fits above opens above at full height (all options visible)', () => {
  const e = extent(VISIBLE_BOTTOM - TRIGGER - 40, CATEGORY_LIST);
  assert.equal(e.side, 'above');
  assert.equal(e.height, CATEGORY_LIST + CHROME); // nothing scrolled out of view
});

test('a long list that fits neither side opens on the roomier side and scrolls within it', () => {
  const long = 40 * ROW;
  const nearTop = extent(VISIBLE_TOP + 60, long, Infinity);
  assert.equal(nearTop.side, 'below');
  assert.ok(nearTop.bottom <= VISIBLE_BOTTOM);
  assert.ok(nearTop.height < long);

  const nearBottom = extent(VISIBLE_BOTTOM - TRIGGER - 20, long, Infinity);
  assert.equal(nearBottom.side, 'above');
  assert.ok(nearBottom.top >= VISIBLE_TOP);
  assert.ok(nearBottom.height < long);
});

test('short lists are never capped', () => {
  for (const anchorTop of [VISIBLE_TOP, 400, VISIBLE_BOTTOM - TRIGGER]) {
    const p = place(anchorTop, 3 * ROW, Infinity);
    assert.ok(p.listMaxHeight >= 3 * ROW);
  }
});

test('the list keeps a usable minimum in a cramped band', () => {
  const p = placeAnchoredMenu({
    anchorTop: 100,
    anchorBottom: 146,
    visibleTop: 90,
    visibleBottom: 200,
    contentHeight: 20 * ROW,
    chrome: CHROME,
    maxListHeight: Infinity,
  });
  assert.equal(p.listMaxHeight, MIN_LIST_HEIGHT);
});

// ── Horizontal ──
// iPhone SE (375), 16/17 Pro (402) and Pro Max (440) widths; portrait, so no
// side insets. The Report/Block menu is ~190pt wide ("Report @nextupdate_adm").
const MENU = 190;
const left = (anchorX: number, windowWidth: number, menuWidth = MENU, insetLeft = 0, insetRight = 0) =>
  placeMenuLeft({ anchorX, menuWidth, windowWidth, insetLeft, insetRight, margin: MARGIN });

test('a menu that fits keeps its trigger-aligned left edge', () => {
  assert.equal(left(16, 402), 16);
  assert.equal(left(120, 402), 120);
  assert.equal(left(402 - MARGIN - MENU, 402), 402 - MARGIN - MENU);
});

test('a right-edge ⋯ menu moves inward to end at the right margin, on every width', () => {
  for (const width of [375, 402, 440]) {
    const trigger = width - 8 - 44; // 44pt ⋯ button, 8pt header padding
    const x = left(trigger, width);
    assert.equal(x + MENU, width - MARGIN);
    assert.ok(x >= MARGIN);
  }
});

test('side safe-area insets (landscape) are respected', () => {
  const x = left(800, 852, MENU, 59, 59);
  assert.equal(x + MENU, 852 - 59 - MARGIN);
});

test('a menu wider than the safe width stops at the left margin', () => {
  assert.equal(left(300, 375, 400), MARGIN);
});

test('a wide field menu already left of the margin is never pushed right', () => {
  // A full-width field at x=12 whose right edge passes the margin.
  assert.equal(left(12, 402, 378), 12);
});

test('measuring happens with the whole safe width available', () => {
  assert.equal(menuMeasuringLeft(350, 0, MARGIN), MARGIN);
  assert.equal(menuMeasuringLeft(8, 0, MARGIN), 8);
  assert.equal(menuMeasuringLeft(700, 59, MARGIN), 59 + MARGIN);
});

/// <reference types="node" />
// Unit tests for anchored dropdown placement on the item screens.
// Run: node --test lib/anchored-menu-placement.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MENU_GAP, MIN_LIST_HEIGHT, placeAnchoredMenu } from './anchored-menu-placement.ts';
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

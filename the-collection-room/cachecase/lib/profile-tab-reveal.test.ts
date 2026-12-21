import assert from 'node:assert/strict';
import { test } from 'node:test';

import { tabRevealOffset, type TabRevealInput } from './profile-tab-reveal.ts';

// iPhone 17 Pro-like geometry (pt): an 874 viewport, the floating nav's top
// edge at 762, the sticky tab row 50 tall and the showcase above the tab body
// ~770 tall — the unscrolled tab body starts below the nav.
const base: TabRevealInput = {
  scrollY: 0,
  viewportHeight: 874,
  contentHeight: 770 + 140 + 152,
  bodyTop: 770,
  bodyHeight: 140,
  pinnedTop: 50,
  navTop: 762,
  clearance: 20,
};

test('an empty state below the fold is scrolled up to just above the floating nav', () => {
  const y = tabRevealOffset(base);
  assert.equal(y, 770 + 140 - (762 - 20));
  // Then: its end sits exactly on the clearance line, its start below the pinned row.
  const top = base.bodyTop - (y as number);
  assert.ok(top >= base.pinnedTop);
  assert.equal(top + base.bodyHeight, 762 - 20);
});

test('never scrolls past the real end of the content', () => {
  const y = tabRevealOffset({ ...base, contentHeight: 900 });
  assert.equal(y, 900 - 874);
});

test('already fully visible → left alone', () => {
  assert.equal(tabRevealOffset({ ...base, scrollY: 200, contentHeight: 3000 }), null);
  assert.equal(tabRevealOffset({ ...base, bodyTop: 300 }), null);
});

test('a body taller than the visible band (huge accessibility text) shows its start, title first', () => {
  assert.equal(tabRevealOffset({ ...base, bodyHeight: 900, contentHeight: 3000 }), base.bodyTop - base.pinnedTop);
  assert.equal(tabRevealOffset({ ...base, bodyHeight: 762 - 20 - 50 + 1, contentHeight: 3000 }), base.bodyTop - base.pinnedTop);
  // Already showing its start: left alone.
  assert.equal(tabRevealOffset({ ...base, scrollY: base.bodyTop - base.pinnedTop, bodyHeight: 900, contentHeight: 3000 }), null);
});

test('a body that exactly fits the band is revealed whole', () => {
  const bodyHeight = 762 - 20 - 50;
  const y = tabRevealOffset({ ...base, bodyHeight, contentHeight: 3000 });
  assert.equal(y, base.bodyTop - base.pinnedTop);
});

test('scrolled far down from a longer tab: brought back so the start is below the pinned row', () => {
  const y = tabRevealOffset({ ...base, scrollY: 1500, contentHeight: 3000 });
  assert.equal(y, base.bodyTop - base.pinnedTop);
});

test('a smaller phone (667 viewport, nav top at 579) still reveals a ~300pt empty state', () => {
  const small = { ...base, viewportHeight: 667, navTop: 579, bodyTop: 640, bodyHeight: 300, contentHeight: 640 + 300 + 112 };
  const y = tabRevealOffset(small) as number;
  assert.ok(y > 0);
  assert.ok(small.bodyTop - y >= small.pinnedTop);
  assert.ok(small.bodyTop + small.bodyHeight - y <= 579 - 20);
});

test('not measured yet → nothing', () => {
  assert.equal(tabRevealOffset({ ...base, viewportHeight: 0 }), null);
  assert.equal(tabRevealOffset({ ...base, bodyHeight: 0 }), null);
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { INHERITED_SCROLL_WINDOW_MS, shouldUndoInheritedScroll } from './scroll-reset.ts';

const base = { y: 0, userDragged: false, msSinceOpen: 0, devCapture: false };

test('a scroll carried into a freshly opened step is undone', () => {
  // Next/Back pressed mid-scroll: the recycled native view keeps moving.
  assert.equal(shouldUndoInheritedScroll({ ...base, y: 412, msSinceOpen: 30 }), true);
  assert.equal(shouldUndoInheritedScroll({ ...base, y: 1200, msSinceOpen: INHERITED_SCROLL_WINDOW_MS - 1 }), true);
  // Rubber-band overscroll above the top counts too.
  assert.equal(shouldUndoInheritedScroll({ ...base, y: -40, msSinceOpen: 30 }), true);
});

test("the user's own scrolling is never undone", () => {
  assert.equal(shouldUndoInheritedScroll({ ...base, y: 300, userDragged: true, msSinceOpen: 200 }), false);
  // Long after opening (e.g. VoiceOver moving focus down the page).
  assert.equal(shouldUndoInheritedScroll({ ...base, y: 300, msSinceOpen: INHERITED_SCROLL_WINDOW_MS }), false);
});

test('at the top, nothing to undo', () => {
  assert.equal(shouldUndoInheritedScroll({ ...base, y: 0 }), false);
  assert.equal(shouldUndoInheritedScroll({ ...base, y: 0.4 }), false);
});

test('development capture links may open a step scrolled', () => {
  assert.equal(shouldUndoInheritedScroll({ ...base, y: 800, devCapture: true }), false);
});

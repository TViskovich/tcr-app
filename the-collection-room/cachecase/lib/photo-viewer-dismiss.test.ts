import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  isPhotoZoomed,
  PHOTO_VIEWER_DISMISS_DISTANCE,
  PHOTO_VIEWER_DISMISS_VELOCITY,
  photoViewerBackdropOpacity,
  photoViewerDragOffset,
  shouldDismissPhotoViewer,
} from './photo-viewer-dismiss.ts';

// TestFlight feedback: a DM photo opened full screen had "no way of getting
// back". The viewer must close on a downward drag when not zoomed.

test('a long downward drag on an unzoomed photo closes the viewer', () => {
  assert.equal(shouldDismissPhotoViewer(1, PHOTO_VIEWER_DISMISS_DISTANCE, 0), true);
  assert.equal(shouldDismissPhotoViewer(1, 400, 0), true);
});

test('a short slow drag does not close it (it springs back)', () => {
  assert.equal(shouldDismissPhotoViewer(1, PHOTO_VIEWER_DISMISS_DISTANCE - 1, 100), false);
  assert.equal(shouldDismissPhotoViewer(1, 10, 100), false);
});

test('a downward flick closes it; a flick that barely moved does not', () => {
  assert.equal(shouldDismissPhotoViewer(1, 40, PHOTO_VIEWER_DISMISS_VELOCITY), true);
  assert.equal(shouldDismissPhotoViewer(1, 5, PHOTO_VIEWER_DISMISS_VELOCITY * 2), false);
});

test('upward drags never close it and never move the photo up', () => {
  assert.equal(shouldDismissPhotoViewer(1, -300, -2000), false);
  assert.equal(photoViewerDragOffset(-80), 0);
  assert.equal(photoViewerDragOffset(60), 60);
});

test('when zoomed, a drag pans the photo instead of closing', () => {
  assert.equal(isPhotoZoomed(1), false);
  assert.equal(isPhotoZoomed(1.005), false);
  assert.equal(isPhotoZoomed(2), true);
  assert.equal(shouldDismissPhotoViewer(2, 500, 3000), false);
});

test('the backdrop fades as the photo is dragged, never below 40%', () => {
  assert.equal(photoViewerBackdropOpacity(0), 1);
  assert.ok(photoViewerBackdropOpacity(PHOTO_VIEWER_DISMISS_DISTANCE) < 1);
  assert.equal(Number(photoViewerBackdropOpacity(10_000).toFixed(3)), 0.4);
  assert.equal(photoViewerBackdropOpacity(-50), 1);
});

test('the shared viewer keeps a close button and wires the dismiss drag', () => {
  const src = readFileSync(new URL('../components/item-detail/item-photo-viewer-modal.tsx', import.meta.url), 'utf8');
  assert.match(src, /accessibilityLabel="Close"/);
  assert.match(src, /onPress=\{handleClose\}/);
  assert.match(src, /shouldDismissPhotoViewer\(/);
  assert.match(src, /runOnJS\(handleClose\)\(\)/);
  assert.match(src, /<GestureHandlerRootView/);
  // Android back still closes it.
  assert.match(src, /onRequestClose=\{handleClose\}/);
});

test('the DM thread opens photos in that shared viewer and closes it by clearing state', () => {
  const src = readFileSync(new URL('../app/conversation/[id].tsx', import.meta.url), 'utf8');
  assert.match(src, /<ItemPhotoViewerModal visible=\{!!viewerUri\} uri=\{viewerUri \?\? undefined\} onClose=\{\(\) => setViewerUri\(null\)\} \/>/);
});

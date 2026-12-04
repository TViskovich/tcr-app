// Full-screen photo viewer (components/item-detail/item-photo-viewer-modal.tsx,
// used by DM photos, post images and Edit Item): when a downward drag on an
// unzoomed photo closes the viewer. iOS gives a transparent Modal no system
// dismiss gesture, so without this the only way out was the small close
// button (TestFlight feedback: "no way of getting back").
//
// Plain functions marked as worklets so the gesture callbacks can call them
// on the UI thread; they're also ordinary functions for the unit tests.

// Below this the photo counts as not zoomed (pinch can settle a hair above 1).
export const PHOTO_VIEWER_ZOOM_EPSILON = 0.01;
// A slow drag closes once it has travelled this far down…
export const PHOTO_VIEWER_DISMISS_DISTANCE = 120;
// …a flick closes when it is this fast and has moved at least a little.
export const PHOTO_VIEWER_DISMISS_VELOCITY = 900;
export const PHOTO_VIEWER_FLICK_MIN_DISTANCE = 24;

export function isPhotoZoomed(scale: number): boolean {
  'worklet';
  return scale > 1 + PHOTO_VIEWER_ZOOM_EPSILON;
}

// Where the photo sits while being dragged down (never up: an upward drag
// has nothing to reveal and must not feel like it does something).
export function photoViewerDragOffset(translationY: number): number {
  'worklet';
  return Math.max(0, translationY);
}

export function shouldDismissPhotoViewer(scaleAtStart: number, translationY: number, velocityY: number): boolean {
  'worklet';
  if (isPhotoZoomed(scaleAtStart)) return false; // zoomed: a drag pans the photo
  if (translationY >= PHOTO_VIEWER_DISMISS_DISTANCE) return true;
  return translationY >= PHOTO_VIEWER_FLICK_MIN_DISTANCE && velocityY >= PHOTO_VIEWER_DISMISS_VELOCITY;
}

// Backdrop opacity while dragging: fades to 40% over twice the dismiss
// distance, so the screen underneath reads as "this will close".
export function photoViewerBackdropOpacity(dragOffset: number): number {
  'worklet';
  const t = Math.min(1, Math.max(0, dragOffset) / (PHOTO_VIEWER_DISMISS_DISTANCE * 2));
  return 1 - 0.6 * t;
}

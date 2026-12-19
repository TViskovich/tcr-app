// Pure maths behind the onboarding walkthrough's CSS effects, which React
// Native has no direct equivalent for: CSS angle gradients, a conic gradient
// border, a farthest-corner radial gradient, the looping photo carousel and
// IntersectionObserver-style scroll reveals. No React Native imports, so it is
// unit-tested with node (geometry.test.ts).

export type Point = { x: number; y: number };

/**
 * Start/end points (0–1, relative to a w × h box) of a CSS
 * `linear-gradient(<angle>deg, …)`: 0deg points up, angles turn clockwise,
 * and the gradient line is just long enough for the corners to reach 0% and
 * 100%.
 */
export function cssLinearGradientPoints(angleDeg: number, w: number, h: number): { start: Point; end: Point } {
  const a = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  return {
    start: { x: 0.5 - (dx * half) / w, y: 0.5 - (dy * half) / h },
    end: { x: 0.5 + (dx * half) / w, y: 0.5 + (dy * half) / h },
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

/** Colour at `percent` (0–100) along gradient stops given as [hex, percent]. */
export function gradientColorAt(stops: readonly (readonly [string, number])[], percent: number): string {
  if (percent <= stops[0][1]) return stops[0][0];
  for (let i = 1; i < stops.length; i++) {
    const [c1, p1] = stops[i];
    if (percent <= p1) {
      const [c0, p0] = stops[i - 1];
      const t = p1 === p0 ? 1 : (percent - p0) / (p1 - p0);
      const a = hexToRgb(c0);
      const b = hexToRgb(c1);
      return rgbToHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return stops[stops.length - 1][0];
}

/**
 * A CSS `conic-gradient(from <fromDeg>deg, …)` as `segments` thin pie wedges
 * around (cx, cy), each filled with the colour at its middle. Each wedge is
 * widened by a hair so neighbours overlap and no background shows through
 * the anti-aliased seams.
 */
export function conicWedges(
  cx: number,
  cy: number,
  radius: number,
  fromDeg: number,
  stops: readonly (readonly [string, number])[],
  segments: number,
): { points: string; color: string }[] {
  const wedges: { points: string; color: string }[] = [];
  const step = 360 / segments;
  const overlap = step * 0.35;
  const at = (deg: number) => {
    const a = ((fromDeg + deg) * Math.PI) / 180;
    return `${(cx + radius * Math.sin(a)).toFixed(2)},${(cy - radius * Math.cos(a)).toFixed(2)}`;
  };
  for (let i = 0; i < segments; i++) {
    const a0 = i * step - overlap;
    const a1 = (i + 1) * step + overlap;
    wedges.push({
      points: `${cx},${cy} ${at(a0)} ${at((a0 + a1) / 2)} ${at(a1)}`,
      color: gradientColorAt(stops, ((i + 0.5) * step * 100) / 360),
    });
  }
  return wedges;
}

/**
 * Radii of a CSS `radial-gradient(ellipse at <cx> <cy>, …)` (default size
 * `farthest-corner`) in a w × h box: the farthest-side ellipse, scaled by √2
 * so it passes through the farthest corner.
 */
export function farthestCornerEllipse(cx: number, cy: number, w: number, h: number): { rx: number; ry: number } {
  return { rx: Math.max(cx, w - cx) * Math.SQRT2, ry: Math.max(cy, h - cy) * Math.SQRT2 };
}

/**
 * Frame for an image drawn `cover` into a cw × ch cell after ignoring `trim`
 * source pixels on each side (e.g. a light frame line baked into the file):
 * the image keeps its full size and is only positioned so the trimmed edges
 * fall outside the clipped cell. Returns the image's size and offset in the
 * cell, in the cell's units.
 */
export function trimmedCover(
  src: { w: number; h: number },
  trim: { top?: number; right?: number; bottom?: number; left?: number },
  cell: { w: number; h: number },
): { width: number; height: number; left: number; top: number } {
  const t = trim.top ?? 0;
  const r = trim.right ?? 0;
  const b = trim.bottom ?? 0;
  const l = trim.left ?? 0;
  const visW = src.w - l - r;
  const visH = src.h - t - b;
  const k = Math.max(cell.w / visW, cell.h / visH);
  return {
    width: src.w * k,
    height: src.h * k,
    left: -l * k - (visW * k - cell.w) / 2,
    top: -t * k - (visH * k - cell.h) / 2,
  };
}

/**
 * Looping carousel positions: the track is [last, …photos, first], so
 * positions 1…count are the real photos and 0 / count + 1 are clones that
 * snap back to count / 1 after their slide finishes.
 */
export function wrapPhoto(position: number, count: number): number {
  'worklet'; // called from the carousel's gesture and animation callbacks on the UI runtime
  return ((((position - 1) % count) + count) % count) + 1;
}

/** Where a released drag goes: the design's swipe threshold is min(48, 15% of the width). */
export function swipeTarget({ position, dx, dy, width }: { position: number; dx: number; dy: number; width: number }): number {
  'worklet'; // called from the Pan gesture's onEnd on the UI runtime
  const threshold = Math.min(48, width * 0.15);
  const swipe = Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy);
  return position + (swipe ? (dx < 0 ? 1 : -1) : 0);
}

/**
 * Fraction (0–1) of an element (top y, height h, in scroll-content
 * coordinates) inside the visible scroll viewport — what IntersectionObserver
 * reports as intersectionRatio.
 */
export function visibleRatio(el: { y: number; h: number }, viewport: { y: number; h: number }): number {
  if (el.h <= 0 || viewport.h <= 0) return 0;
  const visible = Math.min(el.y + el.h, viewport.y + viewport.h) - Math.max(el.y, viewport.y);
  return Math.max(0, Math.min(1, visible / el.h));
}

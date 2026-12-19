/// <reference types="node" />
// Unit tests for the onboarding walkthrough's CSS-effect maths.
// Run: node --test lib/onboarding/geometry.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  conicWedges,
  cssLinearGradientPoints,
  farthestCornerEllipse,
  gradientColorAt,
  swipeTarget,
  trimmedCover,
  visibleRatio,
  wrapPhoto,
} from './geometry.ts';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('CSS gradient angles: 90deg runs left→right, 180deg top→bottom, corners reach the ends', () => {
  const h = cssLinearGradientPoints(90, 200, 50);
  close(h.start.x, 0); close(h.end.x, 1); close(h.start.y, 0.5); close(h.end.y, 0.5);
  const v = cssLinearGradientPoints(180, 200, 50);
  close(v.start.y, 0); close(v.end.y, 1); close(v.start.x, 0.5);
  // 110deg on a pill: points right and slightly down, symmetric about the centre.
  const r = cssLinearGradientPoints(110, 112, 40);
  assert.ok(r.end.x > 0.5 && r.end.y > 0.5 && r.start.x < 0.5 && r.start.y < 0.5);
  close(r.start.x + r.end.x, 1); close(r.start.y + r.end.y, 1);
  // The top-left corner projects exactly onto the 0% end of the line.
  const a = (110 * Math.PI) / 180, dir = [Math.sin(a), -Math.cos(a)];
  const project = (x: number, y: number) => (x - 56) * dir[0] + (y - 20) * dir[1];
  close(project(r.start.x * 112, r.start.y * 40), project(0, 0), 1e-9);
});

test('gradient colours interpolate between stops and clamp at the ends', () => {
  const stops = [['#000000', 0], ['#ffffff', 50], ['#ff0000', 100]] as const;
  assert.equal(gradientColorAt(stops, -5), '#000000');
  assert.equal(gradientColorAt(stops, 25), '#808080');
  assert.equal(gradientColorAt(stops, 50), '#ffffff');
  assert.equal(gradientColorAt(stops, 75), '#ff8080');
  assert.equal(gradientColorAt(stops, 120), '#ff0000');
});

test('conic wedges cover the full turn starting at the "from" angle, colour by position', () => {
  const stops = [['#000000', 0], ['#ffffff', 100]] as const;
  const wedges = conicWedges(50, 50, 100, 18, stops, 4);
  assert.equal(wedges.length, 4);
  assert.equal(wedges[0].color, gradientColorAt(stops, 12.5));
  assert.equal(wedges[3].color, gradientColorAt(stops, 87.5));
  // Wedge 0's middle point lies at 18deg + 45deg clockwise from straight up.
  const mid = wedges[0].points.split(' ')[2].split(',').map(Number);
  const angle = (Math.atan2(mid[0] - 50, -(mid[1] - 50)) * 180) / Math.PI;
  close(angle, 63, 0.01);
});

test('farthest-corner ellipse passes through the farthest corner', () => {
  const { rx, ry } = farthestCornerEllipse(0.24 * 260, 0, 260, 52);
  const dx = 260 - 0.24 * 260, dy = 52;
  close((dx / rx) ** 2 + (dy / ry) ** 2, 1);
});

test('carousel wraps clones onto real photos and applies the design swipe threshold', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((p) => wrapPhoto(p, 3)), [3, 1, 2, 3, 1]);
  // min(48, 15% of 402) = 48.
  assert.equal(swipeTarget({ position: 1, dx: -47, dy: 0, width: 402 }), 1);
  assert.equal(swipeTarget({ position: 1, dx: -48, dy: 0, width: 402 }), 2);
  assert.equal(swipeTarget({ position: 1, dx: 60, dy: 0, width: 402 }), 0);
  // Mostly vertical drags don't change photo; narrow widths use 15%.
  assert.equal(swipeTarget({ position: 2, dx: -60, dy: 80, width: 402 }), 2);
  assert.equal(swipeTarget({ position: 2, dx: -31, dy: 0, width: 200 }), 3);
});

test('trimmed cover keeps the trimmed edge outside the cell and still covers it', () => {
  const cell = { w: 123.33, h: 172.5 };
  const src = { w: 501, h: 703 };
  // No trim = plain cover, centred.
  const plain = trimmedCover(src, {}, cell);
  assert.ok(plain.width >= cell.w - 1e-9 && plain.height >= cell.h - 1e-9);
  close(plain.left, -(plain.width - cell.w) / 2);
  // minifig.jpg: white lines at rows 18–19 and columns 3–4 → trim 20 / 5.
  const f = trimmedCover(src, { top: 20, left: 5 }, cell);
  const k = f.width / src.w;
  close(f.height / src.h, k); // uniform scale: artwork not distorted
  assert.ok(f.top + 20 * k <= 1e-9, 'row 20 starts at or above the cell top');
  assert.ok(f.left + 5 * k <= 1e-9, 'column 5 starts at or left of the cell edge');
  assert.ok(f.left + f.width >= cell.w - 1e-9 && f.top + f.height >= cell.h - 1e-9, 'cell fully covered');
});

test('visible ratio matches IntersectionObserver intersectionRatio', () => {
  assert.equal(visibleRatio({ y: 0, h: 100 }, { y: 0, h: 600 }), 1);
  assert.equal(visibleRatio({ y: 550, h: 100 }, { y: 0, h: 600 }), 0.5);
  assert.equal(visibleRatio({ y: 700, h: 100 }, { y: 0, h: 600 }), 0);
  assert.equal(visibleRatio({ y: 700, h: 100 }, { y: 185, h: 600 }), 0.85);
  assert.equal(visibleRatio({ y: 0, h: 100 }, { y: 0, h: 0 }), 0);
});

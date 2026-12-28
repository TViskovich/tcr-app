/// <reference types="node" />
// Unit tests for the Collection Items drag-to-reorder helpers
// (lib/grid-reorder.ts). Run: node --test lib/grid-reorder.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  applySavedOrder,
  edgeAutoScrollDirection,
  gridCellOrigin,
  gridHeight,
  gridTargetPosition,
  type GridGeometry,
  moveOrderId,
  reconcileOrder,
  sameOrder,
} from './grid-reorder.ts';

// The folder screen's grid on a 402pt-wide phone: 3 columns, 1pt gaps,
// card-ratio cells (height = width / 0.75).
const width = (402 - 2) / 3;
const g: GridGeometry = { cellWidth: width, cellHeight: width / 0.75, columnGap: 1, rowGap: 1, columns: 3 };
const ids = (n: number) => Array.from({ length: n }, (_, i) => `i${i}`);

test('cell origins are row-major with gaps', () => {
  assert.deepEqual(gridCellOrigin(0, g), { x: 0, y: 0 });
  assert.deepEqual(gridCellOrigin(2, g), { x: 2 * (width + 1), y: 0 });
  assert.deepEqual(gridCellOrigin(3, g), { x: 0, y: g.cellHeight + 1 });
  assert.deepEqual(gridCellOrigin(7, g), { x: width + 1, y: 2 * (g.cellHeight + 1) });
});

test('grid height has no trailing row gap and at least one row', () => {
  assert.equal(gridHeight(0, g), g.cellHeight);
  assert.equal(gridHeight(3, g), g.cellHeight);
  assert.equal(gridHeight(4, g), 2 * g.cellHeight + 1);
  assert.equal(gridHeight(9, g), 3 * g.cellHeight + 2);
});

test('a card sitting on its own cell targets that cell', () => {
  for (let p = 0; p < 10; p++) {
    const { x, y } = gridCellOrigin(p, g);
    assert.equal(gridTargetPosition(x, y, g, 10), p);
  }
});

test('the target follows the card centre, not its corner', () => {
  // Just under half a cell right of cell 0 → still 0; just over → 1.
  assert.equal(gridTargetPosition(width / 2 - 1, 0, g, 9), 0);
  assert.equal(gridTargetPosition(width / 2 + 2, 0, g, 9), 1);
  // Half a row down → next row.
  assert.equal(gridTargetPosition(0, g.cellHeight / 2 + 2, g, 9), 3);
});

test('targets clamp into the grid and past a partial last row', () => {
  assert.equal(gridTargetPosition(-500, -500, g, 9), 0);
  assert.equal(gridTargetPosition(5000, 5000, g, 9), 8);
  // 7 items: last row holds only i6; the empty cells to its right map to 6.
  const right = gridCellOrigin(8, g);
  assert.equal(gridTargetPosition(right.x, right.y, g, 7), 6);
  assert.equal(gridTargetPosition(0, 0, g, 0), 0);
});

test('first to last, last to first, across rows', () => {
  const order = ids(7);
  assert.deepEqual(moveOrderId(order, 'i0', 6), ['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i0']);
  assert.deepEqual(moveOrderId(order, 'i6', 0), ['i6', 'i0', 'i1', 'i2', 'i3', 'i4', 'i5']);
  // Row 0 col 1 → row 1 col 2 (position 5).
  assert.deepEqual(moveOrderId(order, 'i1', 5), ['i0', 'i2', 'i3', 'i4', 'i5', 'i1', 'i6']);
});

test('moveOrderId returns the same array when nothing changes', () => {
  const order = ids(4);
  assert.equal(moveOrderId(order, 'i2', 2), order);
  assert.equal(moveOrderId(order, 'missing', 0), order);
  // Out-of-range targets clamp; clamped onto itself → unchanged.
  assert.equal(moveOrderId(order, 'i3', 99), order);
  assert.deepEqual(moveOrderId(order, 'i3', -5), ['i3', 'i0', 'i1', 'i2']);
});

test('repeated moves compose and a move back restores the order', () => {
  const order = ids(6);
  let next = moveOrderId(order, 'i0', 5);
  next = moveOrderId(next, 'i4', 0);
  next = moveOrderId(next, 'i2', 3);
  assert.deepEqual(next, ['i4', 'i1', 'i3', 'i2', 'i5', 'i0']);
  assert.equal(new Set(next).size, 6);
  const there = moveOrderId(order, 'i1', 4);
  assert.ok(sameOrder(moveOrderId(there, 'i1', 1), order));
});

test('sameOrder compares element-wise', () => {
  assert.ok(sameOrder([], []));
  assert.ok(sameOrder(['a', 'b'], ['a', 'b']));
  assert.ok(!sameOrder(['a', 'b'], ['b', 'a']));
  assert.ok(!sameOrder(['a'], ['a', 'b']));
});

test('edge auto-scroll direction', () => {
  // Visible area 100..700, 64pt zones.
  assert.equal(edgeAutoScrollDirection(120, 100, 700, 64), -1);
  assert.equal(edgeAutoScrollDirection(400, 100, 700, 64), 0);
  assert.equal(edgeAutoScrollDirection(680, 100, 700, 64), 1);
});

test('reconcileOrder drops departed ids and appends new ones', () => {
  const draft = ['c', 'a', 'b'];
  assert.equal(reconcileOrder(draft, ['a', 'b', 'c']), draft);
  assert.deepEqual(reconcileOrder(draft, ['a', 'c']), ['c', 'a']);
  assert.deepEqual(reconcileOrder(draft, ['d', 'a', 'b', 'c', 'e']), ['c', 'a', 'b', 'd', 'e']);
  assert.deepEqual(reconcileOrder([], ['x', 'y']), ['x', 'y']);
});

test('applySavedOrder rewrites sort_order densely in the saved order', () => {
  const items = [
    { id: 'a', sort_order: -3 },
    { id: 'b', sort_order: 0 },
    { id: 'c', sort_order: 1 },
  ];
  const saved = applySavedOrder(items, ['c', 'a', 'b']);
  assert.deepEqual(saved, [
    { id: 'c', sort_order: 0 },
    { id: 'a', sort_order: 1 },
    { id: 'b', sort_order: 2 },
  ]);
  // Input untouched.
  assert.equal(items[0].sort_order, -3);
  // Items missing from the order keep their relative order after it.
  assert.deepEqual(
    applySavedOrder(items, ['b', 'zz']).map((i) => i.id),
    ['b', 'a', 'c'],
  );
});

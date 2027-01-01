/// <reference types="node" />
// Run: node --test lib/metadata-grid.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { metadataCells, NOT_SPECIFIED, pairCells } from './metadata-grid.ts';

const sports = (over: Record<string, string | null> = {}) =>
  ['Player', 'Team', 'Year', 'Set', 'Grade', 'Grading Company', 'Serial Number', 'Estimated Value'].map((label) => ({
    label,
    value: over[label] ?? null,
  }));

test('key fields and Estimated Value show "Not specified" when empty; optional empty fields are hidden', () => {
  const { primary, additional, estimatedValue } = metadataCells(sports({ Player: 'Showcase Card 5' }));
  assert.deepEqual(
    primary.map((c) => [c.label, c.value]),
    [
      ['Player', 'Showcase Card 5'],
      ['Team', NOT_SPECIFIED],
      ['Year', NOT_SPECIFIED],
      ['Set', NOT_SPECIFIED],
    ],
  );
  assert.equal(primary[1].missing, true);
  assert.equal(estimatedValue?.value, NOT_SPECIFIED);
  assert.equal(estimatedValue?.accent, null);
  assert.equal(additional.length, 0);
});

test('whitespace-only values count as missing', () => {
  const { primary } = metadataCells(sports({ Team: '   ' }));
  assert.equal(primary[1].value, NOT_SPECIFIED);
});

test('filled rows beyond the main grid go behind Additional Details; Estimated Value is returned separately', () => {
  const rows = [
    ...['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((label) => ({ label, value: label.toLowerCase() })),
    { label: 'Estimated Value', value: '$5.00' },
  ];
  const { primary, additional, estimatedValue } = metadataCells(rows);
  assert.deepEqual(primary.map((c) => c.label), ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(additional.map((c) => c.label), ['G', 'H']);
  assert.equal(estimatedValue?.value, '$5.00');
});

test('a type without Estimated Value gets no invented cell', () => {
  const { primary, estimatedValue } = metadataCells([{ label: 'Brand', value: 'X' }]);
  assert.deepEqual(primary.map((c) => c.label), ['Brand']);
  assert.equal(estimatedValue, null);
});

test('gold accent only on real year-type values and Estimated Value', () => {
  const { primary, estimatedValue } = metadataCells([
    { label: 'Player', value: 'P' },
    { label: 'Publication Year', value: '1988' },
    { label: 'Year', value: null },
    { label: 'Yearbook', value: 'x' },
    { label: 'Estimated Value', value: '$1.00' },
  ]);
  assert.deepEqual(primary.map((c) => c.accent), [null, 'gold', null, null]);
  assert.equal(estimatedValue?.accent, 'gold');
});

test('coral accent on a real Team value only', () => {
  const filled = metadataCells([{ label: 'Team', value: 'Chicago Bulls' }, { label: 'Set', value: 'Fleer' }]).primary;
  assert.deepEqual(filled.map((c) => c.accent), ['coral', null]);
  const empty = metadataCells([{ label: 'Team', value: null }]).primary;
  assert.equal(empty[0].accent, null);
});

test('pairing: halves side by side, long values full width, an orphan half widens', () => {
  const { primary } = metadataCells([
    { label: 'Player', value: 'P' },
    { label: 'Team', value: 'T' },
    { label: 'Year', value: '1999' },
    { label: 'Set', value: 'A very long set name that will not fit' },
    { label: 'Grade', value: '10' },
  ]);
  assert.deepEqual(
    pairCells(primary).map((line) => line.map((c) => c.label)),
    [['Player', 'Team'], ['Year'], ['Set'], ['Grade']],
  );
});

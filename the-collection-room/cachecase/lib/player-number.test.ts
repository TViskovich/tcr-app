/// <reference types="node" />
// Run: node --test lib/player-number.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  formatPlayerNumber,
  parsePlayerNumber,
  PLAYER_NUMBER_NONE,
  PLAYER_NUMBER_OPTIONS,
  playerNumberFromOption,
  playerNumberToForm,
} from './player-number.ts';

test('options are "Not specified" then 0 through 99', () => {
  assert.equal(PLAYER_NUMBER_OPTIONS.length, 101);
  assert.equal(PLAYER_NUMBER_OPTIONS[0], PLAYER_NUMBER_NONE);
  assert.equal(PLAYER_NUMBER_OPTIONS[1], '0');
  assert.equal(PLAYER_NUMBER_OPTIONS[100], '99');
});

test('0, 23 and 99 are valid; 0 is not empty', () => {
  assert.equal(parsePlayerNumber('0'), 0);
  assert.equal(parsePlayerNumber(23), 23);
  assert.equal(parsePlayerNumber('99'), 99);
  assert.equal(formatPlayerNumber(0), '#0');
  assert.equal(formatPlayerNumber(23), '#23');
});

test('negative, decimal, over 99 and non-numeric values are rejected', () => {
  for (const bad of ['-1', '100', '2.5', '1e1', 'abc', '', ' ', '007', -1, 100, 2.5]) {
    assert.equal(parsePlayerNumber(bad), null, `rejects ${JSON.stringify(bad)}`);
  }
});

test('no number means no pill', () => {
  assert.equal(formatPlayerNumber(null), null);
  assert.equal(formatPlayerNumber(undefined), null);
});

test('form round trip: "Not specified" clears, a number is kept', () => {
  assert.equal(playerNumberFromOption(PLAYER_NUMBER_NONE), '');
  assert.equal(playerNumberFromOption('0'), '0');
  assert.equal(playerNumberToForm(null), '');
  assert.equal(playerNumberToForm(7), '7');
});

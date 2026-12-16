/// <reference types="node" />
// Run: node --test lib/tag-icon-action.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { tagIconAction } from './tag-icon-action.ts';

const on = { collectorTaggingAvailable: true };
const off = { collectorTaggingAvailable: false };

test('a non-owner always gets save — with collector tagging off AND on', () => {
  for (const flag of [off, on]) {
    assert.equal(tagIconAction({ signedIn: true, isOwner: false, saveable: true, ...flag }), 'save');
  }
});

test('a non-owner never gets the collector Tag sheet, even when it is switched on', () => {
  assert.equal(tagIconAction({ signedIn: true, isOwner: false, saveable: false, ...on }), null);
});

test('an owner never gets save', () => {
  for (const flag of [off, on]) {
    assert.notEqual(tagIconAction({ signedIn: true, isOwner: true, saveable: true, ...flag }), 'save');
  }
});

test('an owner gets the collector Tag sheet only while collector tagging is available', () => {
  assert.equal(tagIconAction({ signedIn: true, isOwner: true, saveable: false, ...off }), null);
  assert.equal(tagIconAction({ signedIn: true, isOwner: true, saveable: false, ...on }), 'collectorTags');
});

test('signed out: no Tag icon at all', () => {
  for (const flag of [off, on]) {
    for (const isOwner of [false, true]) {
      assert.equal(tagIconAction({ signedIn: false, isOwner, saveable: true, ...flag }), null);
    }
  }
});

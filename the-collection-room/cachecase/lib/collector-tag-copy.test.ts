import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { tagSheetEmptyState, tagSheetSubtitle } from './collector-tag-copy.ts';

// TestFlight feedback AD9Jg_400NJgcJBNzqdL8No: "I tried to tag an item" →
// a bare "Tagged / Item / No one is tagged yet". The Tag button is shown to
// every viewer, but only the owner can tag.

test('a non-owner is told who can tag, and gets no tag button', () => {
  const s = tagSheetEmptyState({ isOwner: false, kind: 'item', ownerUsername: 'mia' });
  assert.equal(s.title, 'No one is tagged yet');
  assert.equal(s.body, 'Only @mia can tag collectors on this item.');
  assert.equal(s.showTagButton, false);
});

test('without the owner username it still explains, for items and collections', () => {
  assert.equal(
    tagSheetEmptyState({ isOwner: false, kind: 'item', ownerUsername: null }).body,
    'Only the owner can tag collectors on this item.',
  );
  assert.equal(
    tagSheetEmptyState({ isOwner: false, kind: 'collection', ownerUsername: '  ' }).body,
    'Only the owner can tag collectors on this collection.',
  );
});

test('the owner gets the explanation and a Tag Collectors button', () => {
  const s = tagSheetEmptyState({ isOwner: true, kind: 'item', ownerUsername: 'me' });
  assert.equal(s.body, 'Tag collectors to show this item on their profile.');
  assert.equal(s.showTagButton, true);
});

test('the subtitle is the displayed name, never the generic "Item"', () => {
  assert.equal(tagSheetSubtitle('Ken Griffey Jr.', 'item'), 'Ken Griffey Jr.');
  assert.equal(tagSheetSubtitle('', 'item'), 'Untitled Item');
  assert.equal(tagSheetSubtitle(null, 'collection'), 'Collection');
});

test('the sheet renders the empty-state copy and the in-body button opens the picker', () => {
  const src = readFileSync(new URL('../components/tagging/collector-tag-sheet.tsx', import.meta.url), 'utf8');
  assert.match(src, /tagSheetEmptyState\(\{ isOwner, kind: target\.kind, ownerUsername \}\)/);
  assert.match(src, /<Text style=\{styles\.stateBody\}>\{empty\.body\}<\/Text>/);
  assert.match(src, /empty\.showTagButton && remaining > 0[\s\S]{0,80}onPress=\{\(\) => goTo\('pick'\)\}/);
  assert.match(src, /tagSheetSubtitle\(contentTitle, target\.kind\)/);
});

test('both screens pass the owner username and the displayed title', () => {
  const item = readFileSync(new URL('../app/item/[id].tsx', import.meta.url), 'utf8');
  assert.match(item, /ownerUsername=\{ownerProfile\?\.username \?\? null\}\s+contentTitle=\{identity\.title\}/);
  assert.doesNotMatch(item, /contentTitle=\{item\.title \|\| 'Item'\}/);
  const folder = readFileSync(new URL('../app/collection/[folderId].tsx', import.meta.url), 'utf8');
  assert.match(folder, /ownerUsername=\{ownerProfile\?\.username \?\? null\}\s+contentTitle=\{folderTitle\}/);
});

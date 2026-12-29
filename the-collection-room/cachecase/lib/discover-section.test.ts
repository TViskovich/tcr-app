// Run: node --test lib/discover-section.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';

import {
  clearPendingDiscoverSection,
  DEFAULT_DISCOVER_SECTION,
  DISCOVER_SECTIONS,
  initialDiscoverSection,
  onDiscoverSectionRequest,
  requestDiscoverSection,
  resetDiscoverSectionState,
} from './discover-section.ts';

beforeEach(() => resetDiscoverSectionState());

test('Discover sections are Feed | Search | Arrivals, and Discover opens on Search', () => {
  assert.deepEqual(
    DISCOVER_SECTIONS.map((s) => s.label),
    ['Feed', 'Search', 'Arrivals'],
  );
  assert.equal(DEFAULT_DISCOVER_SECTION, 'search');
  assert.equal(initialDiscoverSection(), 'search');
});

test('a request reaches a mounted screen, and is kept for one that mounts later', () => {
  const seen: string[] = [];
  const off = onDiscoverSectionRequest((s) => seen.push(s));
  requestDiscoverSection('arrivals');
  off();
  requestDiscoverSection('feed');
  assert.deepEqual(seen, ['arrivals']);
  assert.equal(initialDiscoverSection(), 'feed');
  clearPendingDiscoverSection();
  assert.equal(initialDiscoverSection(), 'search');
});

test('the Discover screen uses the same three sections, in order, with no Messages page', () => {
  const src = readFileSync(new URL('../app/(tabs)/index.tsx', import.meta.url), 'utf8');
  assert.match(
    src,
    /\{ key: 'for-you', label: 'Feed' \},\s*\{ key: 'search', label: 'Search' \},\s*\{ key: 'following', label: 'Arrivals' \}/,
  );
  assert.doesNotMatch(src, /MessagesInbox/);
});

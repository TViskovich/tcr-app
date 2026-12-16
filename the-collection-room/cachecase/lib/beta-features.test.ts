/// <reference types="node" />
// Unit tests for the release-scope switch (Release Readiness R2).
// Run: node --test lib/beta-features.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  BETA_FEATURES,
  COLLECTOR_TAG_NOTIFICATION_TYPES,
  FEATURE_ROUTES,
  hiddenNotificationTypes,
  isExcludedPath,
  TRANSFER_NOTIFICATION_TYPES,
} from './beta-features.ts';

test('first-submission scope: Registry, Transfers, Group Messaging, Figurine creation and collector tagging are off', () => {
  assert.deepEqual(BETA_FEATURES, {
    registry: false,
    transfers: false,
    groupMessaging: false,
    figurineItems: false,
    collectorTagging: false,
  });
});

test('every route of an excluded feature is refused, in every link form', () => {
  const id = '6f1c2a3e-1111-4222-8333-944445555666';
  for (const seg of [...FEATURE_ROUTES.registry, ...FEATURE_ROUTES.transfers, ...FEATURE_ROUTES.groupMessaging]) {
    for (const link of [
      `/${seg}/${id}`,
      `${seg}/${id}`,
      `cachecase://${seg}/${id}`,
      `cachecase:///${seg}/${id}`,
      `cachecase-preview://${seg}/${id}?x=1#y`,
      `exp://192.168.1.20:8081/--/${seg}/${id}`,
      `https://cachecase.app/${seg}/${id}`,
      `/${seg.toUpperCase()}/${id}`,
      `/${encodeURIComponent(seg)}/${id}`,
    ]) {
      assert.equal(isExcludedPath(link), true, link);
    }
  }
});

test('everything in scope still opens', () => {
  for (const link of [
    '/', '/(tabs)', '/item/abc', '/post/abc', '/conversation/abc', '/user/sam', '/account/delete', '/account/export',
    '/admin/reports', '/admin/report/abc', 'cachecase://item/abc', 'cachecase://conversation/abc',
    'exp://192.168.1.20:8081/--/item/abc', 'https://cachecase.app/post/abc',
    '/registryx/abc', '/my-registry', '/item/registry', // only the exact first segment matters
  ]) {
    assert.equal(isExcludedPath(link), false, link);
  }
});

test('a malformed escape is refused rather than guessed', () => {
  assert.equal(isExcludedPath('/%E0%A4%A/abc'), true);
});

test('transfer and collector-tag notifications are hidden while those features are off', () => {
  assert.deepEqual(hiddenNotificationTypes(), [...TRANSFER_NOTIFICATION_TYPES, ...COLLECTOR_TAG_NOTIFICATION_TYPES]);
});

test('every other notification type stays visible', () => {
  const hidden = hiddenNotificationTypes();
  for (const type of ['follow', 'like', 'comment', 'message', 'grail_rating', 'item_like', 'item_comment', 'folder_like', 'folder_comment']) {
    assert.equal(hidden.includes(type), false, type);
  }
});

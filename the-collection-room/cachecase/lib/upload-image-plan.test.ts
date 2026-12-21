/// <reference types="node" />
// Unit tests for Profile photo / Collection cover upload preparation and
// the Storage upload failure classification shared with DM photos.
// Run: node --test lib/upload-image-plan.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  classifyStorageUploadFailure,
  COLLECTION_COVER_RULES,
  dmItemShareFailureMessage,
  dmPhotoSendFailureMessage,
  encodeTargets,
  planUploadImage,
  prepareFailureAlert,
  PROFILE_PHOTO_RULES,
  uploadFailureAlert,
  uploadImageType,
  type UploadImageInput,
} from './upload-image-plan.ts';

const MB = 1024 * 1024;
const jpeg = (width: number, height: number, bytes: number | null = 2 * MB): UploadImageInput => ({
  type: 'image/jpeg',
  extensionType: 'image/jpeg',
  bytes,
  width,
  height,
});

// ── Planning ──────────────────────────────────────────────────────────────

test('a normal 12 MP photo is uploaded exactly as picked as a cover', () => {
  assert.deepEqual(planUploadImage(jpeg(4032, 3024, 3 * MB), COLLECTION_COVER_RULES), { kind: 'keep' });
});

test('PNG and WebP within limits are kept; their quality is never touched', () => {
  for (const type of ['image/png', 'image/webp']) {
    const input = { ...jpeg(1200, 900), type, extensionType: type };
    assert.deepEqual(planUploadImage(input, COLLECTION_COVER_RULES), { kind: 'keep' });
    assert.deepEqual(planUploadImage({ ...input, width: 1000, height: 1000 }, PROFILE_PHOTO_RULES), { kind: 'keep' });
  }
});

test('a 48 MP cover is resized to 4096 on its long edge, aspect ratio kept', () => {
  const plan = planUploadImage(jpeg(8064, 6048, 14 * MB), COLLECTION_COVER_RULES);
  assert.equal(plan.kind, 'reencode');
  if (plan.kind !== 'reencode') return;
  assert.equal(plan.reason, 'too_big');
  assert.deepEqual(plan.targets[0], { width: 4096, height: 3072, quality: 0.9 });
  // Fallbacks only get smaller.
  assert.deepEqual(
    plan.targets.map((t) => t.width),
    [4096, 3072, 2048],
  );
});

test('a portrait profile photo is resized to 1440 on its long edge', () => {
  const plan = planUploadImage(jpeg(3024, 4032), PROFILE_PHOTO_RULES);
  assert.equal(plan.kind, 'reencode');
  if (plan.kind !== 'reencode') return;
  assert.deepEqual(plan.targets[0], { width: 1080, height: 1440, quality: 0.85 });
});

test('extreme aspect ratios keep their shape and never collapse to 0 px', () => {
  const pano = encodeTargets(16000, 1000, COLLECTION_COVER_RULES);
  assert.deepEqual(pano[0], { width: 4096, height: 256, quality: 0.9 });
  const sliver = encodeTargets(20000, 3, COLLECTION_COVER_RULES);
  for (const t of sliver) assert.ok(t.width >= 1 && t.height >= 1);
  const tall = encodeTargets(1000, 12000, PROFILE_PHOTO_RULES);
  assert.deepEqual(tall[0], { width: 120, height: 1440, quality: 0.85 });
});

test('never upscales: a small photo that must be re-encoded keeps its size', () => {
  const plan = planUploadImage({ ...jpeg(800, 600), type: 'image/heic', extensionType: 'image/heic' }, COLLECTION_COVER_RULES);
  assert.equal(plan.kind, 'reencode');
  if (plan.kind !== 'reencode') return;
  assert.equal(plan.reason, 'unsupported_type');
  // 800x600 at each step's quality; same size twice at a lower quality is still a useful retry.
  assert.deepEqual(plan.targets[0], { width: 800, height: 600, quality: 0.9 });
  assert.ok(plan.targets.every((t) => t.width === 800 && t.height === 600));
});

test('within the size but over the byte cap → re-encoded', () => {
  const plan = planUploadImage(jpeg(1400, 1400, 6 * MB), PROFILE_PHOTO_RULES);
  assert.equal(plan.kind, 'reencode');
  if (plan.kind === 'reencode') assert.equal(plan.reason, 'too_large');
});

test('HEIC, GIF and unknown types are always converted to JPEG', () => {
  for (const type of ['image/heic', 'image/heif', 'image/gif', 'unknown/bmp', 'image/tiff']) {
    const plan = planUploadImage({ ...jpeg(1000, 1000), type, extensionType: type }, PROFILE_PHOTO_RULES);
    assert.equal(plan.kind, 'reencode', type);
  }
});

test('a file whose extension disagrees with its real type is re-encoded, never mislabeled', () => {
  const plan = planUploadImage({ ...jpeg(1000, 1000), type: 'image/png', extensionType: 'image/jpeg' }, PROFILE_PHOTO_RULES);
  assert.equal(plan.kind, 'reencode');
});

test('unknown byte size is not a reason to re-encode on its own', () => {
  assert.deepEqual(planUploadImage(jpeg(1000, 1000, null), PROFILE_PHOTO_RULES), { kind: 'keep' });
});

test('uploadImageType reads the picker mime type, then the extension', () => {
  assert.equal(uploadImageType('file:///a/b.HEIC'), 'image/heic');
  assert.equal(uploadImageType('file:///a/b.jpg', 'image/jpg'), 'image/jpeg');
  // No extension and no mime type: unknown (so never kept as is).
  assert.match(uploadImageType('file:///a/b', null), /^unknown\//);
});

// ── Classification ────────────────────────────────────────────────────────

test('no response at all → network', () => {
  assert.equal(classifyStorageUploadFailure({ name: 'StorageUnknownError', message: 'Network request failed' }), 'network');
  assert.equal(classifyStorageUploadFailure(new TypeError('Failed to fetch')), 'network');
  assert.equal(classifyStorageUploadFailure({ message: 'The request timed out.' }), 'network');
});

test('a server answer is never reported as a connection problem', () => {
  // A 5xx whose message happens to mention the network is still the server.
  assert.equal(classifyStorageUploadFailure({ status: 502, message: 'network error from upstream' }), 'failed');
  assert.equal(classifyStorageUploadFailure({ status: 403, statusCode: '403', message: 'new row violates row-level security policy' }), 'failed');
  assert.equal(classifyStorageUploadFailure({ status: 500, message: 'Internal Server Error' }), 'failed');
});

test('a refused photo → rejected (status, statusCode or message)', () => {
  assert.equal(classifyStorageUploadFailure({ status: 400, statusCode: '413', message: 'The object exceeded the maximum allowed size' }), 'rejected');
  assert.equal(classifyStorageUploadFailure({ status: 415, message: 'invalid_mime_type' }), 'rejected');
  assert.equal(classifyStorageUploadFailure({ status: 400, message: 'mime type image/heic is not supported' }), 'rejected');
});

test('anything else without a status → failed', () => {
  assert.equal(classifyStorageUploadFailure(new Error('File is not readable')), 'failed');
  assert.equal(classifyStorageUploadFailure(undefined), 'failed');
});

// ── Copy ──────────────────────────────────────────────────────────────────

test('only the network failure mentions the connection', () => {
  for (const subject of ['profile_photo', 'cover'] as const) {
    assert.match(uploadFailureAlert('network', subject).message, /connection/);
    assert.doesNotMatch(uploadFailureAlert('rejected', subject).message, /connection/);
    assert.doesNotMatch(uploadFailureAlert('failed', subject).message, /connection/);
  }
  assert.match(dmPhotoSendFailureMessage('network'), /connection/);
  assert.doesNotMatch(dmPhotoSendFailureMessage('rejected'), /connection/);
  assert.doesNotMatch(dmPhotoSendFailureMessage('failed'), /connection/);
});

test('copy names what failed', () => {
  assert.equal(uploadFailureAlert('failed', 'profile_photo').title, 'Profile photo not saved');
  assert.equal(uploadFailureAlert('rejected', 'cover').message, "Your cover photo couldn't be accepted. Choose a different photo.");
  assert.equal(prepareFailureAlert('unreadable').title, "Photo can't be used");
  assert.equal(prepareFailureAlert('too_large').title, 'Photo too large');
});

test('Share Item: a refused send never blames the connection; "can’t be shared" is unchanged', () => {
  assert.equal(dmItemShareFailureMessage('failed'), 'Couldn’t send this item. Please try again.');
  assert.doesNotMatch(dmItemShareFailureMessage('failed'), /connection/);
  assert.equal(dmItemShareFailureMessage('not_shareable'), 'This item can’t be shared right now.');
});

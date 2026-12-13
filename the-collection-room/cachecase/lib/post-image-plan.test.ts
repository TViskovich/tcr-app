/// <reference types="node" />
// Unit tests for New Post photo preparation rules and failure messages.
// Run: node --test lib/post-image-plan.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  classifyCopyFailure,
  classifyUploadError,
  encodeSteps,
  mostRelevantFailure,
  planPostImage,
  POST_IMAGE_MAX_BYTES,
  postImageType,
  preparationFailureAlert,
  resizedDimensions,
  uploadFailureAlert,
} from './post-image-plan.ts';

const MB = 1024 * 1024;

test('the client limit matches the server MAX_IMAGE_BYTES (10 MB)', () => {
  assert.equal(POST_IMAGE_MAX_BYTES, 10 * MB);
});

test('type comes from the picker mimeType, else the extension', () => {
  assert.equal(postImageType('file:///a/b.HEIC'), 'image/heic');
  assert.equal(postImageType('file:///a/b.jpeg'), 'image/jpeg');
  assert.equal(postImageType('file:///a/b.png?x=1'), 'image/png');
  assert.equal(postImageType('file:///a/b.jpg', 'image/heic'), 'image/heic');
  assert.equal(postImageType('file:///a/b', 'image/jpg'), 'image/jpeg');
  assert.equal(postImageType('file:///a/b.tiff'), 'unknown/tiff');
});

test('photos within the server limits are kept exactly as picked', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']) {
    assert.deepEqual(planPostImage(type, 4 * MB), { kind: 'keep' });
    assert.deepEqual(planPostImage(type, POST_IMAGE_MAX_BYTES), { kind: 'keep' }); // exactly at the limit
  }
  assert.deepEqual(planPostImage('image/jpeg', null), { kind: 'keep' }); // size unknown: server still checks
});

test('oversized supported photos are re-encoded, never rejected outright', () => {
  assert.deepEqual(planPostImage('image/jpeg', 48 * MB), { kind: 'reencode', reason: 'too_large' });
  assert.deepEqual(planPostImage('image/png', POST_IMAGE_MAX_BYTES + 1), { kind: 'reencode', reason: 'too_large' });
  assert.deepEqual(planPostImage('image/heic', 12 * MB), { kind: 'reencode', reason: 'too_large' });
});

test('types the server refuses are converted; GIFs keep existing behavior unless oversized', () => {
  assert.deepEqual(planPostImage('unknown/tiff', 2 * MB), { kind: 'reencode', reason: 'unsupported_type' });
  assert.deepEqual(planPostImage('image/bmp', 2 * MB), { kind: 'reencode', reason: 'unsupported_type' });
  assert.deepEqual(planPostImage('image/gif', 2 * MB), { kind: 'keep' });
  assert.deepEqual(planPostImage('image/gif', 11 * MB), { kind: 'reject', code: 'gif_too_large' });
});

test('re-encoding tries full resolution first, then only smaller sizes', () => {
  const big = encodeSteps(8064, 6048);
  assert.deepEqual(big[0], { longEdge: null, quality: 0.9 });
  assert.deepEqual(
    big.map((s) => s.longEdge),
    [null, 4096, 4096, 3072, 2048],
  );
  // A 3000px-wide photo is never "resized" up to 4096 — only to smaller edges.
  assert.deepEqual(
    encodeSteps(3000, 2000).map((s) => s.longEdge),
    [null, 2048],
  );
  for (const steps of [big, encodeSteps(16000, 1200), encodeSteps(1080, 9000)]) {
    for (let i = 1; i < steps.length; i++) {
      const prev = steps[i - 1];
      const cur = steps[i];
      assert.ok((cur.longEdge ?? Infinity) <= (prev.longEdge ?? Infinity));
    }
  }
});

test('resizing preserves aspect ratio for wide, tall and square photos', () => {
  assert.deepEqual(resizedDimensions(16000, 1200, 4096), { width: 4096, height: 307 });
  assert.deepEqual(resizedDimensions(1080, 9000, 4096), { width: 492, height: 4096 });
  assert.deepEqual(resizedDimensions(5000, 5000, 3072), { width: 3072, height: 3072 });
});

test('upload errors are classified: network vs refused vs other', () => {
  assert.equal(classifyUploadError('Network request failed'), 'network');
  assert.equal(classifyUploadError('The request timed out.'), 'network');
  assert.equal(classifyUploadError('Payload too large'), 'rejected');
  assert.equal(classifyUploadError('The object exceeded the maximum allowed size'), 'rejected');
  assert.equal(classifyUploadError('mime type image/gif is not supported'), 'rejected');
  assert.equal(classifyUploadError('new row violates row-level security policy'), 'failed');
});

test('copy failures are classified from the function reason', () => {
  assert.equal(classifyCopyFailure('file_too_large'), 'rejected');
  assert.equal(classifyCopyFailure('unsupported_type'), 'rejected');
  assert.equal(classifyCopyFailure('FunctionsFetchError'), 'network');
  assert.equal(classifyCopyFailure('ledger_failed'), 'failed');
  assert.equal(classifyCopyFailure('invalid_source'), 'failed');
  assert.equal(classifyCopyFailure(undefined), 'failed');
});

test('mixed failures report the most actionable one', () => {
  assert.equal(mostRelevantFailure(['network', 'rejected']), 'rejected');
  assert.equal(mostRelevantFailure(['network', 'failed']), 'failed');
  assert.equal(mostRelevantFailure(['network']), 'network');
});

test('messages: only connectivity failures mention the connection', () => {
  assert.match(uploadFailureAlert('network').message, /connection/);
  assert.doesNotMatch(uploadFailureAlert('rejected').message, /connection/);
  assert.doesNotMatch(uploadFailureAlert('failed').message, /connection/);
  for (const code of ['unreadable', 'too_large', 'gif_too_large'] as const) {
    assert.doesNotMatch(preparationFailureAlert(code, 1, 1).message, /connection/);
  }
});

test('preparation messages name the photo only when there are several', () => {
  assert.match(preparationFailureAlert('unreadable', 1, 1).message, /^This photo /);
  assert.match(preparationFailureAlert('too_large', 3, 4).message, /^Photo 3 /);
});

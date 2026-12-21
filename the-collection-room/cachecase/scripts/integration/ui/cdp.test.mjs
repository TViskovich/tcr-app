// The UI harness's answers to paused requests (cdp.mjs Page.answerPaused):
// a request that vanished while paused (Chrome: "Invalid InterceptionId")
// must not crash the run; every other failure must still surface.
// Run: node --test scripts/integration/ui/cdp.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';

import { Page } from './cdp.mjs';

// A stand-in for the CDP connection: answers every command with `reply`.
const pageWith = (reply) => {
  const sent = [];
  const browser = { send: (method, params) => (sent.push({ method, params }), reply()) };
  const page = new Page(browser, 'session-1', 'A2');
  page.fakeResponses = [];
  page.fakedUrls = [];
  page.requestUrls = [];
  return { page, sent };
};
const paused = (url) => ({ requestId: 'interception-job-1.0', request: { url, method: 'GET' } });
const gone = () => Promise.reject(new Error('Invalid InterceptionId. '));

test('a request that vanished while paused is recorded, not thrown — the run carries on', async (t) => {
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));
  t.mock.method(console, 'log', () => {});

  const { page, sent } = pageWith(gone);
  page.onEvent('Fetch.requestPaused', paused('http://127.0.0.1:54321/functions/v1/account-deletion-status'));
  await tick();
  await tick();
  assert.deepEqual(sent.map((s) => s.method), ['Fetch.continueRequest']);
  assert.deepEqual(page.goneRequests, ['Fetch.continueRequest http://127.0.0.1:54321/functions/v1/account-deletion-status']);
  assert.deepEqual(unhandled, []);
});

test('the same applies to a faked answer (fulfillRequest) for a vanished request', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { page, sent } = pageWith(gone);
  page.fakeResponses = [{ match: /account-deletion-status/, status: 200, body: { status: 'ok', state: 'failed' } }];
  page.onEvent('Fetch.requestPaused', paused('http://127.0.0.1:54321/functions/v1/account-deletion-status'));
  await tick();
  await tick();
  assert.deepEqual(sent.map((s) => s.method), ['Fetch.fulfillRequest']);
  assert.equal(page.goneRequests.length, 1);
  assert.equal(page.fakedUrls.length, 1, 'still counted as faked, as before');
});

test('a request whose page was closed while it was paused is recorded too (end-of-run browser.close)', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { page } = pageWith(() => Promise.reject(new Error('Session with given id not found. ')));
  await page.answerPaused('http://x/', 'Fetch.continueRequest', { requestId: 'r' });
  assert.deepEqual(page.goneRequests, ['Fetch.continueRequest http://x/']);
});

test('any other failure to answer still rejects, unchanged', async () => {
  const { page } = pageWith(() => Promise.reject(new Error('Invalid parameters Failed to deserialize params.requestId')));
  await assert.rejects(page.answerPaused('http://x/', 'Fetch.continueRequest', { requestId: 'r' }), /Invalid parameters/);
  assert.deepEqual(page.goneRequests, []);
});

test('an answered request records nothing', async () => {
  const { page } = pageWith(() => Promise.resolve({}));
  await page.answerPaused('http://x/', 'Fetch.continueRequest', { requestId: 'r' });
  assert.deepEqual(page.goneRequests, []);
});

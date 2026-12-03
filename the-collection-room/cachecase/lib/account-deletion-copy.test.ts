/// <reference types="node" />
// The account-deletion screens must describe backups the way the Privacy
// Policy and Terms do: deletion doesn't purge backups, and our recovery
// copies have no fixed or automatic expiry (Privacy §6, Terms §10). They
// must never promise a 7-day or 30-day backup deletion. Also pins the
// deletion actions so a copy change can't quietly alter the flow.
// Run: node --test lib/account-deletion-copy.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');

const SCREENS = {
  'app/account/delete.tsx': src('app/account/delete.tsx'),
  'components/account/delete-now-panel.tsx': src('components/account/delete-now-panel.tsx'),
  'components/account/deletion-notice-screen.tsx': src('components/account/deletion-notice-screen.tsx'),
};
const privacy = src('lib/legal-documents/privacy-policy.ts');
const terms = src('lib/legal-documents/terms-of-service.ts');

const BACKUP_LINE = 'in backups and in our recovery copies, which have no fixed expiration date. The Privacy Policy has the details.';

test('no deletion screen promises that backups are deleted within a fixed period', () => {
  for (const [file, text] of Object.entries(SCREENS)) {
    assert.doesNotMatch(text, /backups?[^.\n]*(removed|deleted|erased|purged|expire)[^.\n]*(within|after|in) \d+ days?/i, `${file}: no timed backup deletion`);
    assert.doesNotMatch(text, /(within|after) (7|seven|30|thirty) days?[^.\n]*backups?/i, `${file}: no timed backup deletion`);
    assert.doesNotMatch(text, /removed within 7 days/, `${file}: the old 7-day promise is gone`);
  }
});

test('each deletion screen says information may remain in backups and recovery copies, and points to the Privacy Policy', () => {
  for (const [file, text] of Object.entries(SCREENS)) {
    assert.ok(text.includes(BACKUP_LINE), `${file}: carries the approved backup sentence`);
    assert.match(text, /information may remain in backups/, `${file}: says information may remain`);
  }
});

test('the screen wording matches what the Privacy Policy and Terms say', () => {
  // The policies the screens summarise. If these change, revisit the screens.
  assert.match(privacy, /Our recovery copies do not currently expire or get deleted automatically, and we have not yet set a fixed retention period for them; they are kept until we delete them\./);
  assert.match(privacy, /Deleting your account does not immediately remove your information from existing backups and recovery copies\./);
  assert.match(terms, /Our recovery copies currently have no fixed or automatically enforced expiration period, and deleting your account does not immediately remove information from them\./);
});

test('account deletion behaviour is unchanged', () => {
  const del = SCREENS['app/account/delete.tsx'];
  const now = SCREENS['components/account/delete-now-panel.tsx'];
  const notice = SCREENS['components/account/deletion-notice-screen.tsx'];
  // Scheduled deletion: 14-day recovery, password + typed confirmation.
  assert.match(del, /const RECOVERY_DAYS = 14;/);
  assert.match(del, /const ready = password\.length > 0 && confirmation === CONFIRMATION_WORD && !busy;/);
  assert.match(del, /const result = await scheduleDeletion\(password, confirmation\);/);
  // Immediate deletion: same confirmations, no recovery period.
  assert.match(now, /const ready = password\.length > 0 && confirmation === CONFIRMATION_WORD && !busy;/);
  assert.match(now, /const result = await deleteNow\(password, confirmation\);/);
  assert.match(now, /There is no recovery period and no way to cancel once it starts\./);
  // Retained-record statements that do match the policies stay.
  for (const text of [del, now]) {
    assert.match(text, /Your username can’t be used by anyone for 90 days\./);
    assert.match(text, /Messages others sent you stay with them/);
  }
  // "Deleted" is still said only for a server-confirmed completion.
  for (const state of ['in_progress', 'completed', 'failed', 'unconfirmed', 'unknown']) {
    assert.match(notice, new RegExp(`\\n  ${state}: \\{`), `notice state ${state}`);
  }
  assert.match(notice, /completed: \{\s*title: 'Your account has been deleted'/);
});

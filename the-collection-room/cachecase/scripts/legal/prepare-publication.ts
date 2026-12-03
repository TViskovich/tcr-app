/// <reference types="node" />
// Prepares the local publication change for the three legal documents, on
// the day the owners publish them (legal-policy-publication-runbook.md
// section 2, steps 2–4). For ONE publication date it:
//   * lib/legal-documents/{privacy-policy,terms-of-service,community-guidelines}.ts
//       both date lines → "Effective Date: Month D, YYYY" / "Last Updated: …",
//       status 'published', version 'YYYY-MM-DD'
//   * lib/legal-policies.ts and supabase/functions/_shared/legal-policies.ts
//       the three consent versions → 'YYYY-MM-DD'
//   * the tests that pin the draft state: the date-line and placeholder tests,
//       the word counts (the date lines are counted), and the TODO release
//       gates, which become ordinary tests
//
// Usage (Node 24 runs .ts directly):
//   node scripts/legal/prepare-publication.ts YYYY-MM-DD           dry run: prints the plan, writes nothing
//   node scripts/legal/prepare-publication.ts YYYY-MM-DD --apply   writes the files
// The date must be today's date (local time): Effective Dates are the actual
// publication dates. Refuses unless all three documents are still drafts.
// It changes nothing outside this repository; publishing in Framer and the
// production rollout stay manual (see the runbook).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const UNASSIGNED = ['Effective Date: To be assigned upon publication', 'Last Updated: To be assigned upon publication'];

const [iso, ...flags] = process.argv.slice(2);
const apply = flags.includes('--apply');
const fail = (msg: string): never => { console.error(`✗ ${msg}`); process.exit(1); };

// ── The date ────────────────────────────────────────────────────────────────
const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '') ?? fail('usage: prepare-publication.ts YYYY-MM-DD [--apply]');
const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
const date = new Date(y, mo - 1, d);
if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) fail(`${iso} is not a calendar date`);
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
if (iso !== today) fail(`${iso} is not today (${today}). Effective Dates are the actual publication date; run this on the day you publish.`);
const long = `${MONTHS[mo - 1]} ${d}, ${y}`;
const DATED = [`Effective Date: ${long}`, `Last Updated: ${long}`];

// ── Edits ───────────────────────────────────────────────────────────────────
const files = new Map<string, { before: string; after: string }>();
const read = (p: string) => files.get(p)?.after ?? readFileSync(join(ROOT, p), 'utf8');
function replace(p: string, from: string | RegExp, to: string, expected = 1) {
  const text = read(p);
  const count = typeof from === 'string' ? text.split(from).length - 1 : (text.match(new RegExp(from.source, from.flags.includes('g') ? from.flags : from.flags + 'g')) ?? []).length;
  if (count !== expected) fail(`${p}: expected ${expected} match(es) of ${String(from).slice(0, 80)}, found ${count}. The file changed; update this script.`);
  const after = typeof from === 'string' ? text.split(from).join(to) : text.replace(new RegExp(from.source, from.flags.includes('g') ? from.flags : from.flags + 'g'), to);
  files.set(p, { before: files.get(p)?.before ?? text, after });
}

// Documents.
const DOCS = ['privacy-policy', 'terms-of-service', 'community-guidelines'];
for (const id of DOCS) {
  const p = `lib/legal-documents/${id}.ts`;
  replace(p, "  status: 'draft',\n  version: 'draft',\n", `  status: 'published',\n  version: '${iso}',\n`);
  replace(p, `dateLines: ['${UNASSIGNED[0]}', '${UNASSIGNED[1]}'],`, `dateLines: ['${DATED[0]}', '${DATED[1]}'],`);
  replace(p, /— publication-ready DRAFT \(not approved\)\./, `— published, effective ${long} (approved by the owners; not reviewed by an attorney).`);
}

// Consent versions, app and server.
for (const p of ['lib/legal-policies.ts', 'supabase/functions/_shared/legal-policies.ts']) {
  for (const key of ['termsOfService', 'privacyPolicy', 'communityGuidelines']) replace(p, `  ${key}: 'draft',\n`, `  ${key}: '${iso}',\n`);
  replace(p, /  \/\/ Revised review draft — Effective Date "To be assigned upon publication"\.\n/, `  // Published ${long}.\n`, 2);
  replace(p, /  \/\/ Revised review draft — materially changed since the November 11, 2026\n  \/\/ publication; its new effective date hasn't been approved\.\n/, `  // Published ${long} (replaces the November 11, 2026 version).\n`);
}

// Tests.
const DOC_TEST = 'lib/legal-documents/legal-documents.test.ts';
const words = (lines: string[]) => lines.join(' ').split(/\s+/).filter(Boolean).length;
const delta = words(DATED) - words(UNASSIGNED);
for (const name of ['PRIVACY_POLICY', 'TERMS_OF_SERVICE', 'COMMUNITY_GUIDELINES']) {
  const re = new RegExp(`assert\\.equal\\(words\\(${name}\\), (\\d+),`);
  const n = Number(re.exec(read(DOC_TEST))?.[1] ?? fail(`${DOC_TEST}: no word count for ${name}`));
  replace(DOC_TEST, re, `assert.equal(words(${name}), ${n + delta},`);
}
replace(DOC_TEST,
  /test\('every draft carries both date lines, unassigned \(no invented dates\)', \(\) => \{[\s\S]*?\n\}\);\n/,
  `test('all three documents are published with the same Effective Date (${long})', () => {
  for (const d of Object.values(LEGAL_DOCUMENTS)) {
    assert.deepEqual(d.dateLines, ['${DATED[0]}', '${DATED[1]}'], d.id);
    assert.equal(d.status, 'published', d.id);
    assert.equal(d.version, '${iso}', d.id);
  }
  // The earlier Privacy Policy was dated November 11, 2026; this one replaces it.
  assert.doesNotMatch(documentText(PRIVACY_POLICY).join('\\n'), /November 11, 2026/);
});
`);
replace(DOC_TEST,
  /test\('the drafts’ outstanding placeholders are exactly the known ones', \(\) => \{[\s\S]*?\n\}\);\n/,
  `test('the published documents have no placeholders', () => {
  for (const d of Object.values(LEGAL_DOCUMENTS)) assert.deepEqual(documentPlaceholders(d), [], d.id);
});
`);
replace(DOC_TEST, '// Release gates, reported as TODO until the documents are finalized.\n', '// Release gates: the documents are published.\n');
replace(DOC_TEST, /\n  \{ todo: '[^']*' \}, \(\) => \{/, ' () => {', 3);

const POL_TEST = 'lib/legal-policies.test.ts';
replace(POL_TEST, /\/\/ Release gate, reported as TODO until it is done: neither revised document\n\/\/ has an approved Effective Date yet \(see also\n\/\/ lib\/legal-documents\/legal-documents\.test\.ts\)\.\n/, '// Release gate: the agreed documents have their Effective Dates.\n');
replace(POL_TEST, /\n  \{ todo: '[^']*' \}, \(\) => \{/, ' () => {');

// The Deno test's comment about the current versions.
replace('supabase/functions/_shared/legal-policies.test.ts',
  '  // The current (revised review draft) versions are not published.\n  assertEquals(policiesPublished(), false);\n',
  '  // The current versions are published.\n  assertEquals(policiesPublished(), true);\n');

// ── Report / write ──────────────────────────────────────────────────────────
console.log(`Publication date: ${long} (version ${iso})${apply ? '' : '  — DRY RUN, nothing written'}`);
for (const [p, { before, after }] of files) {
  const changed = before.split('\n').filter((l, i) => after.split('\n')[i] !== l).length;
  console.log(`  ${apply ? 'updated' : 'would update'}  ${p}  (~${changed} line(s))`);
  if (apply) writeFileSync(join(ROOT, p), after);
}
console.log(apply
  ? '\nNext: run the checks (runbook section 6), then node scripts/deploy/check-policy-release.ts — it must print READY.'
  : '\nRe-run with --apply on the publication day, after the owners approve the final text.');

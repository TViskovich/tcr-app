/// <reference types="node" />
// Writes paste-ready website copies of the bundled legal documents
// (lib/legal-documents) for cachecase.com, which is built in Framer:
//   <out>/<id>.html   — for pasting as rich text
//   <out>/<id>.md     — the same content as Markdown
// The website copy is generated from the exact text the app bundles, so the
// two match; after publishing, verify with
//   node scripts/legal/check-published-policies.ts
//
// Usage (Node 24 runs .ts directly):
//   node scripts/legal/export-policies.ts <out-dir>                 published documents only
//   node scripts/legal/export-policies.ts <out-dir> --preview-drafts also drafts, marked DRAFT-PREVIEW
// Drafts are refused by default so an unapproved version can't be exported
// for publication by accident. Writes only to <out-dir> (dist/ is gitignored).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { LEGAL_DOCUMENTS } from '../../lib/legal-documents/index.ts';
import { toHtml, toMarkdown } from '../../lib/legal-documents/render.ts';

const [out, ...flags] = process.argv.slice(2);
if (!out || out.startsWith('--')) {
  console.error('Usage: node scripts/legal/export-policies.ts <out-dir> [--preview-drafts]');
  process.exit(2);
}
const previewDrafts = flags.includes('--preview-drafts');

mkdirSync(out, { recursive: true });
let refused = 0;
for (const doc of Object.values(LEGAL_DOCUMENTS)) {
  if (doc.status !== 'published' && !previewDrafts) {
    console.log(`✗ ${doc.id}: still a draft (version ${doc.version}) — not exported for publication`);
    refused++;
    continue;
  }
  const prefix = doc.status === 'published' ? doc.id : `DRAFT-PREVIEW.${doc.id}`;
  writeFileSync(join(out, `${prefix}.html`), toHtml(doc));
  writeFileSync(join(out, `${prefix}.md`), toMarkdown(doc));
  console.log(`✓ ${doc.id}: ${prefix}.html, ${prefix}.md (${doc.status}, version ${doc.version}) → publish at ${doc.url}`);
}
process.exitCode = refused ? 1 : 0;

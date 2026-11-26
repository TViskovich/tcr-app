/// <reference types="node" />
// Unit tests for the website copies of the bundled legal documents.
// Run: node --test lib/legal-documents/render.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { documentText, LEGAL_DOCUMENTS, PRIVACY_POLICY } from './index.ts';
import { toHtml, toMarkdown } from './render.ts';

// Read back the way scripts/legal/check-published-policies.ts reads a page.
const words = (s: string) => s.replace(/\s+/g, ' ').trim().split(' ');
const htmlText = (html: string) =>
  html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('the exported HTML reads back as exactly the bundled text, word for word', () => {
  for (const doc of Object.values(LEGAL_DOCUMENTS)) {
    assert.deepEqual(words(htmlText(toHtml(doc))), words(documentText(doc).join(' ')), doc.id);
  }
});

test('the HTML keeps the structure: one title, every section and subsection, every list item', () => {
  for (const doc of Object.values(LEGAL_DOCUMENTS)) {
    const html = toHtml(doc);
    assert.equal(html.match(/<h1>/g)?.length, 1, doc.id);
    assert.equal(html.match(/<h2>/g)?.length ?? 0, doc.blocks.filter((b) => b.kind === 'heading').length, doc.id);
    assert.equal(html.match(/<h3>/g)?.length ?? 0, doc.blocks.filter((b) => b.kind === 'subheading').length, doc.id);
    const items = doc.blocks.reduce((n, b) => n + (b.kind === 'list' ? b.items.length : 0), 0);
    assert.equal(html.match(/<li>/g)?.length ?? 0, items, doc.id);
  }
});

test('the HTML adds no links, scripts or styles, and escapes text', () => {
  for (const doc of Object.values(LEGAL_DOCUMENTS)) {
    assert.doesNotMatch(toHtml(doc), /<(a|script|style|img|iframe)\b|\bstyle=|\bon\w+=/i, doc.id);
  }
  const html = toHtml({ ...PRIVACY_POLICY, blocks: [{ kind: 'paragraph', text: 'a < b & "c" > d' }] });
  assert.match(html, /<p>a &lt; b &amp; &quot;c&quot; &gt; d<\/p>/);
});

test('the Markdown has every heading and list item, with Markdown characters escaped', () => {
  for (const doc of Object.values(LEGAL_DOCUMENTS)) {
    const md = toMarkdown(doc);
    for (const b of doc.blocks) {
      if (b.kind === 'heading') assert.ok(md.includes(`\n## ${b.text.replace(/([\\`*_[\]#|<>])/g, '\\$1')}\n`), b.text);
    }
    const items = doc.blocks.reduce((n, b) => n + (b.kind === 'list' ? b.items.length : 0), 0);
    assert.equal(md.match(/^- /gm)?.length ?? 0, items, doc.id);
  }
  assert.match(toMarkdown({ ...PRIVACY_POLICY, blocks: [{ kind: 'paragraph', text: '[x] *y*' }] }), /\\\[x\\\] \\\*y\\\*/);
});

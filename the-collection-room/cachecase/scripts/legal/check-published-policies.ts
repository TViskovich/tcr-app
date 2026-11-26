/// <reference types="node" />
// Checks that the legal documents bundled with the app (lib/legal-documents)
// match the published pages on cachecase.com word for word, and reports any
// drafting placeholders. Read-only: three anonymous GET requests.
//
// Run before every release that changes a policy (Node 24 runs .ts directly):
//   node scripts/legal/check-published-policies.ts
//
// Comparison ignores layout only: HTML tags, whitespace, bullet glyphs and
// curly vs straight quotes. Any difference in wording fails.
// Exit status 0 = all three match; 1 = a difference or a fetch failure.
import { documentPlaceholders, documentText, LEGAL_DOCUMENTS } from '../../lib/legal-documents/index.ts';

function normalize(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/ /g, ' ')
    .replace(/[●•]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function pageText(html: string): string {
  const stripped = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return normalize(decodeEntities(stripped));
}

let failed = false;
for (const doc of Object.values(LEGAL_DOCUMENTS)) {
  const bundled = normalize(documentText(doc).join(' ')).split(' ');
  let published: string[];
  try {
    const res = await fetch(doc.url, { headers: { 'user-agent': 'cachecase-policy-check' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = pageText(await res.text());
    // The page also carries site navigation and a footer around the document.
    const start = text.indexOf(doc.title);
    if (start < 0) throw new Error('document title not found on the page');
    // Trim the footer after the document's ending when the page has the same
    // ending; otherwise compare to the end of the page (the first difference
    // is reported either way).
    const tail = bundled.slice(-8).join(' ');
    const end = text.indexOf(tail, start);
    published = (end < 0 ? text.slice(start) : text.slice(start, end + tail.length)).split(' ');
  } catch (e) {
    console.log(`✗ ${doc.id}: couldn't read ${doc.url} (${(e as Error).message})`);
    failed = true;
    continue;
  }
  const n = Math.max(bundled.length, published.length);
  let at = -1;
  for (let i = 0; i < n; i++) if (bundled[i] !== published[i]) { at = i; break; }
  const placeholders = documentPlaceholders(doc);
  const status = `${doc.status}${placeholders.length ? `, ${placeholders.length} placeholder(s)` : ''}`;
  if (at < 0) {
    console.log(`✓ ${doc.id}: matches ${doc.url} (${bundled.length} words; ${status})`);
  } else {
    failed = true;
    console.log(`✗ ${doc.id}: differs from ${doc.url} at word ${at + 1} (${status})`);
    console.log(`    bundled:   …${bundled.slice(Math.max(0, at - 6), at + 10).join(' ')}…`);
    console.log(`    published: …${published.slice(Math.max(0, at - 6), at + 10).join(' ')}…`);
  }
}
process.exitCode = failed ? 1 : 0;

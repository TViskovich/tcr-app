import type { LegalDocument, PolicyBlock } from './types.ts';

// Renders a bundled legal document for the website (cachecase.com is built
// in Framer, which accepts pasted HTML / Markdown). Generating the website
// copy from the same source the app bundles keeps the two identical;
// scripts/legal/check-published-policies.ts verifies the live pages after
// publishing. Text only — no links, styles or scripts are added. Pure (no
// React Native imports) so it is unit tested.

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function blockHtml(b: PolicyBlock): string {
  switch (b.kind) {
    case 'heading':
      return `<h2>${escapeHtml(b.text)}</h2>`;
    case 'subheading':
      return `<h3>${escapeHtml(b.text)}</h3>`;
    case 'list':
      return `<ul>\n${b.items.map((i) => `  <li>${escapeHtml(i)}</li>`).join('\n')}\n</ul>`;
    case 'paragraph': {
      const lead = b.lead ? `<strong>${escapeHtml(b.lead)}</strong> ` : '';
      const text = b.strong ? `<strong>${escapeHtml(b.text)}</strong>` : escapeHtml(b.text);
      return `<p>${lead}${text}</p>`;
    }
  }
}

export function toHtml(doc: LegalDocument): string {
  return [
    `<h1>${escapeHtml(doc.title)}</h1>`,
    ...doc.dateLines.map((l) => `<p>${escapeHtml(l)}</p>`),
    ...doc.blocks.map(blockHtml),
  ].join('\n') + '\n';
}

// Markdown special characters that would change how text renders.
const escapeMd = (s: string) => s.replace(/([\\`*_[\]#|<>])/g, '\\$1');

function blockMd(b: PolicyBlock): string {
  switch (b.kind) {
    case 'heading':
      return `## ${escapeMd(b.text)}`;
    case 'subheading':
      return `### ${escapeMd(b.text)}`;
    case 'list':
      return b.items.map((i) => `- ${escapeMd(i)}`).join('\n');
    case 'paragraph': {
      const lead = b.lead ? `**${escapeMd(b.lead)}** ` : '';
      return lead + (b.strong ? `**${escapeMd(b.text)}**` : escapeMd(b.text));
    }
  }
}

export function toMarkdown(doc: LegalDocument): string {
  return [`# ${escapeMd(doc.title)}`, ...doc.dateLines.map(escapeMd), ...doc.blocks.map(blockMd)].join('\n\n') + '\n';
}

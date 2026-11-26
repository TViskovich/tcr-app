// Shape of the legal documents bundled with the app (lib/legal-documents/*).
// The text of each document is a verbatim transcription of CacheCase's
// authoritative source document; only its layout is expressed here
// (headings, paragraphs, lists), so it can be rendered natively and read
// offline. Pure (no React Native imports) so it is unit tested.

export type PolicyBlock =
  // A numbered section heading ("1. About CacheCase").
  | { kind: 'heading'; text: string }
  // A heading inside a section ("Account and Profile Information").
  | { kind: 'subheading'; text: string }
  // A paragraph. `strong` marks one set in bold in the source; `lead` is a
  // bold lead-in printed before the rest of the paragraph.
  | { kind: 'paragraph'; text: string; strong?: boolean; lead?: string }
  // A bulleted list.
  | { kind: 'list'; items: string[] };

export type LegalDocumentId = 'privacy-policy' | 'terms-of-service' | 'community-guidelines';

export type LegalDocument = {
  id: LegalDocumentId;
  title: string;
  // 'published': the source states a real Effective Date and contains no
  // drafting placeholders. 'draft': it doesn't yet — see `version`.
  status: 'published' | 'draft';
  // The document's Effective Date as YYYY-MM-DD when published; 'draft'
  // otherwise. Must equal the consent version in lib/legal-policies.ts for
  // the documents a new collector agrees to.
  version: string;
  // The same document on cachecase.com (App Store Connect, sharing).
  url: string;
  // Lines printed under the title ("Effective Date: …", "Last Updated: …").
  dateLines: string[];
  blocks: PolicyBlock[];
};

// Drafting placeholders: bracketed ones ("[DATE OF PUBLICATION]",
// "[LEGAL REVIEW REQUIRED]") and unassigned dates ("To be assigned upon
// publication"). A published document must contain none.
export const PLACEHOLDER_PATTERN = /\[[A-Z][A-Z ,/&—\-:'.()]*\]|\[LEGAL REVIEW[^\]]*\]|To be assigned upon publication/g;

// Every string of a document, in reading order (title, dates, blocks).
export function documentText(doc: LegalDocument): string[] {
  const out = [doc.title, ...doc.dateLines];
  for (const b of doc.blocks) {
    if (b.kind === 'list') out.push(...b.items);
    else if (b.kind === 'paragraph') out.push(b.lead ? `${b.lead} ${b.text}` : b.text);
    else out.push(b.text);
  }
  return out;
}

export function documentPlaceholders(doc: LegalDocument): string[] {
  return [...new Set(documentText(doc).flatMap((t) => t.match(PLACEHOLDER_PATTERN) ?? []))];
}

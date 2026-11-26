import { COMMUNITY_GUIDELINES } from './community-guidelines.ts';
import { PRIVACY_POLICY } from './privacy-policy.ts';
import { TERMS_OF_SERVICE } from './terms-of-service.ts';
import type { LegalDocument, LegalDocumentId } from './types.ts';

// The legal documents bundled with the app — readable in full, offline, in
// the in-app policy reader (components/legal/policy-reader.tsx). The
// cachecase.com pages (lib/cachecase-website.ts) stay the public copies for
// App Store Connect and sharing; the app never needs them to show these.

export { COMMUNITY_GUIDELINES, PRIVACY_POLICY, TERMS_OF_SERVICE };
export type { LegalDocument, LegalDocumentId, PolicyBlock } from './types.ts';
export { documentPlaceholders, documentText } from './types.ts';

export const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  'privacy-policy': PRIVACY_POLICY,
  'terms-of-service': TERMS_OF_SERVICE,
  'community-guidelines': COMMUNITY_GUIDELINES,
};

export function legalDocument(id: string | string[] | undefined): LegalDocument | null {
  const key = Array.isArray(id) ? id[0] : id;
  return key && Object.hasOwn(LEGAL_DOCUMENTS, key) ? LEGAL_DOCUMENTS[key as LegalDocumentId] : null;
}

import { useEffect, useState } from 'react';

import { isEnabled } from '@/lib/beta-features';
import { checkTaggingAvailable, taggingAvailable } from '@/lib/content-tags';

// Whether the collector-tagging UI (the Tag sheet and tagging copy) is
// shown: the feature is switched on (lib/beta-features.ts collectorTagging)
// AND this database has it (lib/content-tags.ts). False until confirmed —
// the tagging actions stay hidden on a database without the migration, and
// appear once a check (at most one per session) succeeds. With the feature
// switched off there is no check at all.
const UI_ENABLED = isEnabled('collectorTagging');

export function useTaggingAvailable(): boolean {
  const [available, setAvailable] = useState(() => UI_ENABLED && taggingAvailable());
  useEffect(() => {
    if (!UI_ENABLED || available) return;
    let cancelled = false;
    void checkTaggingAvailable().then((next) => {
      if (!cancelled && next) setAvailable(true);
    });
    return () => {
      cancelled = true;
    };
  }, [available]);
  return available;
}

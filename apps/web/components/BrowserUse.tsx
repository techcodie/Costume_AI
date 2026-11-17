'use client';

/**
 * WHAT THIS BROWSER KEEPS FOR THE APP, as the browser itself estimates it
 * (`navigator.storage.estimate()`): the previews, pictures and videos kept
 * here until they have tables. It is the whole site's figure in this browser,
 * for everyone who signs in on it, and the browser rounds it, so it is said as
 * "about". A browser that will not say is said not to.
 */
import { useEffect, useState } from 'react';

import { sizeLine } from '../lib/plans';

export function BrowserUse(): React.ReactElement {
  const [used, setUsed] = useState<number | 'unknown' | null>(null);
  useEffect(() => {
    let live = true;
    const estimate = typeof navigator === 'undefined' ? undefined : navigator.storage?.estimate?.bind(navigator.storage);
    if (estimate === undefined) { setUsed('unknown'); return undefined; }
    estimate().then(
      (e) => { if (live) setUsed(typeof e.usage === 'number' ? e.usage : 'unknown'); },
      () => { if (live) setUsed('unknown'); },
    );
    return () => { live = false; };
  }, []);
  if (used === null) return <span aria-live="polite">Reading this browser…</span>;
  if (used === 'unknown') return <span data-testid="plans-browser">This browser does not say</span>;
  return <span data-testid="plans-browser">About {sizeLine(used)}</span>;
}

'use client';

/**
 * A PAGE OPENED, FOR SIR'S USAGE ANALYTICS (0165). Each signed-in page view
 * posts its path — never its query, which can carry what somebody typed;
 * Design mapping keeps its one word (?mod=design). The server counts a page
 * once per ten minutes per person and maps it to one of his features
 * (apps/api/src/cms/features.ts). Nothing is shown and nothing waits on it.
 */
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

export function PageViewBeacon(): null {
  const pathname = usePathname();
  const mod = useSearchParams().get('mod');
  useEffect(() => {
    if (pathname === null || pathname.startsWith('/admin')) return;
    const path = mod === 'design' ? `${pathname}?mod=design` : pathname;
    void fetch('/api/events/page', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path }), keepalive: true }).catch(() => undefined);
  }, [pathname, mod]);
  return null;
}

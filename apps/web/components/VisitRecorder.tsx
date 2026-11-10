/**
 * REMEMBERS THE LAST PAGE VISITED, for Home's "Continue where you left off".
 *
 * Browser storage, per viewer, wrapped in try/catch: a private window or
 * blocked storage throws, and losing a convenience must never break a page.
 * Home itself is not recorded — continuing to the page you are on is no help.
 */
'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

export const LAST_VISIT_KEY = 'costumeai.lastVisit';

export interface LastVisit { path: string; title: string; at: string }

export function readLastVisit(): LastVisit | null {
  try {
    const raw = window.localStorage.getItem(LAST_VISIT_KEY);
    if (raw === null) return null;
    const v = JSON.parse(raw) as Partial<LastVisit>;
    return typeof v.path === 'string' && typeof v.title === 'string' && typeof v.at === 'string'
      ? { path: v.path, title: v.title, at: v.at }
      : null;
  } catch {
    return null;
  }
}

export function VisitRecorder(): null {
  const pathname = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    if (pathname === '/dashboard' || pathname === '/') return;
    const query = params.toString();
    const title = document.querySelector('h1')?.textContent?.trim() ?? pathname;
    try {
      window.localStorage.setItem(LAST_VISIT_KEY, JSON.stringify({
        path: query === '' ? pathname : `${pathname}?${query}`,
        title,
        at: new Date().toISOString(),
      }));
    } catch { /* storage unavailable: nothing to remember, nothing broken */ }
  }, [pathname, params]);
  return null;
}

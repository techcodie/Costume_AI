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

/**
 * Where About's ✕ Close returns to: the last page in THIS tab that was not an About page. The value is kept per tab
 * in sessionStorage, because Close means "back to what I was doing here", not to a page from another visit. Sir's
 * file opens About over the workspace, and closing it leaves you where you were.
 */
export const RETURN_KEY = 'costumeai.returnTo';

/** True for an About page, which Close must never return to. */
function isAbout(path: string): boolean {
  return path === '/about' || path.startsWith('/about/') || path.startsWith('/about?') || path.startsWith('/about#');
}

/** The page About's Close returns to, or null. Only a same-site path is accepted: never `//host` or a scheme. */
export function readReturnTo(): string | null {
  try {
    const v = window.sessionStorage.getItem(RETURN_KEY);
    return v !== null && v.startsWith('/') && !v.startsWith('//') && !isAbout(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Whether a page view is a visit worth remembering. A page opened by Live editing (`?words=edit`, in the CMS's frame)
 * is the admin typing over its words, not a place they went: remembered, "Continue where you left off" and About's
 * Close would reopen it at top level, where it does nothing but take words. Framed pages are not visits either.
 */
export function isVisit(query: string, framed: boolean): boolean {
  return !framed && new URLSearchParams(query).get('words') !== 'edit';
}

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
    const query = params.toString();
    if (!isVisit(query, window.self !== window.top)) return;
    if (pathname !== '/' && !isAbout(pathname)) {
      try {
        window.sessionStorage.setItem(RETURN_KEY, query === '' ? pathname : `${pathname}?${query}`);
      } catch { /* storage unavailable: Close falls back to its own address */ }
    }
    if (pathname === '/dashboard' || pathname === '/') return;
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

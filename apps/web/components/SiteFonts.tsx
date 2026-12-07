'use client';

/**
 * Applies the fonts picked on Website fonts (lib/site-fonts.ts) to every page:
 * on load, after each navigation (a route can bring stylesheets that name a
 * house face), and when another tab changes them.
 */
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

import { FONT_STORAGE_KEY, applyReplacements, readReplacements } from '../lib/site-fonts';

export function SiteFonts(): null {
  const path = usePathname();
  useEffect(() => {
    const rep = readReplacements();
    if (Object.keys(rep).length > 0) applyReplacements(rep);
  }, [path]);
  useEffect(() => {
    const onStorage = (e: StorageEvent): void => { if (e.key === FONT_STORAGE_KEY) applyReplacements(readReplacements()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return null;
}

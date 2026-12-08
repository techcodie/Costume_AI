'use client';

/**
 * THE HEAD LINE'S GUIDE BUTTON (8 December 2026). A page's guide band
 * (SectionGuide) is closed unless opened: sir's 7 December pages carry only
 * his head line, and the band under it pushed a page's work down the screen.
 * This opens and closes it, remembered per page in this browser
 * (lib/themes.ts `setGuideShown`), and follows the band's own Hide and the
 * Help panel's "Show this page's guide".
 */
import { useEffect, useState } from 'react';

import { setGuideShown, shownGuides } from '../lib/themes';

export function GuideToggle({ page }: { page: string }): React.ReactElement {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    setOpen(shownGuides().has(page));
    const follow = (e: Event): void => {
      const d = (e as CustomEvent<{ page: string; shown: boolean }>).detail;
      if (d.page === page) setOpen(d.shown);
    };
    window.addEventListener('costume-guides', follow);
    return () => window.removeEventListener('costume-guides', follow);
  }, [page]);
  return (
    <button type="button" className="sv-x sv-gd-t" disabled={open === null} aria-pressed={open === true}
      onClick={() => setGuideShown(page, open !== true)} data-testid="page-guide-toggle" data-open={open === true ? 'true' : 'false'}>
      {open === true ? 'Hide guide' : 'Guide'}
    </button>
  );
}

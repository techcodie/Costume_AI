'use client';

/**
 * A PAGE'S GUIDE (preview36 layer 30: "section banners"). A band under the
 * page title with the page's three steps, which the viewer can hide.
 *
 * ── THE WORDS ARE lib/help.ts's ──
 *
 * The design wrote its own banner text for each section, and several of those
 * sentences describe things this app does not do ("Generate", "lookbooks and
 * posters"). The steps shown here are the Help panel's, written for what each
 * page does today, so the banner and the panel cannot disagree.
 *
 * ── HIDING ──
 *
 * Hide is remembered in this browser, per page. `THEME_BOOT` sets
 * `data-guides-hidden` on <html> before the first paint and the rule below
 * hides this banner, so a hidden guide does not flash on load. The Help panel
 * brings it back.
 */
import { useEffect, useState } from 'react';

import { setGuideHidden } from '../lib/themes';

export function SectionGuide({ page, title, steps }: {
  /** The page key; also the token in `data-guides-hidden`. */
  page: string;
  title: string;
  steps: readonly string[];
}): React.ReactElement {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  return (
    <section className="sguide" data-sguide={page} aria-label={`Guide: ${title}`} data-testid="section-guide">
      <style>{`html[data-guides-hidden~="${page}"] .sguide[data-sguide="${page}"]{display:none}`}</style>
      <div className="sguide__head">
        <span className="sguide__kicker">Guide</span>
        <b className="sguide__title">{title}</b>
      </div>
      <ol className="sguide__steps">
        {steps.map((step) => <li key={step} className="sguide__step">{step}</li>)}
      </ol>
      <div className="sguide__acts">
        {/* preview36's banner carried "Ask Costume AI": the helper, as a page, from here. */}
        {page === 'ask' ? null : (
          <a className="sguide__hide sguide__ask" href={`/ask?from=${encodeURIComponent(page)}`} data-testid="section-guide-ask">Ask</a>
        )}
        <button
          type="button"
          className="sguide__hide"
          data-testid="section-guide-hide"
          disabled={!hydrated}
          onClick={() => setGuideHidden(page, true)}
        >
          Hide
        </button>
      </div>
    </section>
  );
}

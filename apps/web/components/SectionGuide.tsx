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
 *
 * ── RESEARCH TAGGED TO THIS PAGE (Update 5, Prompt 13a) ──
 *
 * Research saved from the Menu bar's panel and tagged to this page shows here
 * as "Research · N", leading to it in the knowledge base. Nothing is shown
 * while there is none. A page that cannot be tagged (404) or a role that
 * cannot read research (403) shows nothing; any other failed read says so.
 */
import { useEffect, useState } from 'react';

import { navItem } from '../lib/nav';
import { researchHref } from '../lib/research-tags';
import { setGuideHidden } from '../lib/themes';

type Tagged = { state: 'loading' } | { state: 'none' } | { state: 'unread' } | { state: 'ok'; count: number };

/**
 * How many saved pieces of research are tagged to this page. Asked only for a
 * page the tray can tag (one of lib/nav.ts's pages, not an /admin one — the
 * API's `PAGES`), and only for a member, so nothing is asked that must 404.
 */
function useTagged(page: string, ask: boolean): Tagged {
  const [tagged, setTagged] = useState<Tagged>({ state: ask ? 'loading' : 'none' });
  useEffect(() => {
    if (!ask) return undefined;
    let live = true;
    void (async () => {
      try {
        const r = await fetch(`/api/research/tagged?kind=menu&ref=${encodeURIComponent(page)}`, { cache: 'no-store' });
        if (!live) return;
        if (r.status === 404 || r.status === 403) { setTagged({ state: 'none' }); return; }
        const body = await r.json().catch(() => null) as { articles?: unknown[] } | null;
        if (!live) return;
        setTagged(r.ok && Array.isArray(body?.articles) ? { state: 'ok', count: body.articles.length } : { state: 'unread' });
      } catch {
        if (live) setTagged({ state: 'unread' });
      }
    })();
    return () => { live = false; };
  }, [page, ask]);
  return tagged;
}

export function SectionGuide({ page, title, steps, member = true }: {
  /** The page key; also the token in `data-guides-hidden`. */
  page: string;
  title: string;
  steps: readonly string[];
  /** False for a guest, whose token cannot read research (D32): nothing is asked. */
  member?: boolean;
}): React.ReactElement {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const at = navItem(page);
  const tagged = useTagged(page, member && at !== undefined && at.href !== undefined && !at.href.startsWith('/admin'));
  return (
    <section
      className="sguide"
      data-sguide={page}
      aria-label={`Guide: ${title}`}
      data-testid="section-guide"
      /* Whether the band has asked about tagged research yet, so a test waits for the answer instead of reading an absence too early. */
      data-research={tagged.state === 'ok' ? (tagged.count > 0 ? 'tagged' : 'none') : tagged.state}
    >
      <style>{`html[data-guides-hidden~="${page}"] .sguide[data-sguide="${page}"]{display:none}`}</style>
      <div className="sguide__head">
        <span className="sguide__kicker">Guide</span>
        <b className="sguide__title">{title}</b>
      </div>
      <ol className="sguide__steps">
        {steps.map((step) => <li key={step} className="sguide__step">{step}</li>)}
      </ol>
      <div className="sguide__acts">
        {tagged.state === 'ok' && tagged.count > 0 ? (
          <a className="sguide__research" href={researchHref({ kind: 'menu', ref: page })} data-testid="section-guide-research" data-count={tagged.count}>
            🏷 Research · {tagged.count}
          </a>
        ) : tagged.state === 'unread' ? (
          <span className="sguide__research" role="status" data-testid="section-guide-research-unread">Research tagged here could not be read</span>
        ) : null}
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

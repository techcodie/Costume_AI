'use client';

/**
 * A PAGE'S GUIDE (preview36 layer 30: "section banners"). One calm line under
 * the page title, which the viewer can hide.
 *
 * ── ONE LINE, AS PREVIEW36 FINALLY DRAWS IT (23 November 2026) ──
 *
 * preview36's last banner layer ("compact banner", 6388–6391) folds its band
 * into a single row: the section's name, one sentence cut to the row, "✦ Ask
 * Costume AI" and Hide, with the three tiles as small tinted pills at the right
 * where the window is wide. This band is that row, in that order (the look as
 * preview36 draws it, 23–24 November 2026). The three numbered steps it used
 * to carry stay in the Help panel ("How to do it"), word for word.
 *
 * ── THE HTML'S WORDS WHERE THEY ARE TRUE (D42; Update 5, Prompt 13g) ──
 *
 * Where the HTML's banner (`SB`) is true of the page, the line is its sentence
 * and the tiles are its three (lib/section-banners.ts), each drawn with the
 * look's colour icon rather than the computer's emoji. Where a sentence still
 * claims something this app does not do ("Generate", "lookbooks and
 * posters"), the line is the first of the Help panel's steps (`lib/help.ts`),
 * written for what the page does today, so it cannot claim more than the page,
 * and the tiles are preview36's own fallback three, which claim nothing.
 *
 * ── HIDING ──
 *
 * Closed unless opened (8 December 2026): sir's 7 December pages carry only his
 * head line, and this band under it pushed a page's work down. The head line's
 * Guide button (GuideToggle) opens it and Hide closes it, remembered in this
 * browser per page; `THEME_BOOT` sets `data-guides-shown` on <html> before the
 * first paint, so an open guide does not flash in. The Help panel opens it too.
 *
 * ── RESEARCH TAGGED TO THIS PAGE (Update 5, Prompt 13a) ──
 *
 * Research saved from the Menu bar's panel and tagged to this page shows in
 * the page's head line (PageResearchTag, below), open guide or closed, as
 * "Research · N", leading to it in the knowledge base. Nothing is shown
 * while there is none. A page that cannot be tagged (404) or a role that
 * cannot read research (403) shows nothing; any other failed read says so.
 */
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { FluentIcon, type FluentName } from './FluentIcon';
import { navItem } from '../lib/nav';
import { titleFor } from '../lib/page-titles';
import { researchHref } from '../lib/research-tags';
import { SECTION_BANNERS } from '../lib/section-banners';
import { setGuideHidden } from '../lib/themes';
import { useWordOf } from './site/Words';

type Tagged = { state: 'loading' } | { state: 'none' } | { state: 'unread' } | { state: 'ok'; count: number };

/**
 * preview36's tiles for a section whose banner it does not write (`SB_FALLBACK`:
 * 💡 Learn, 🧭 Explore, 🚀 Get going), drawn wherever the HTML's own banner is
 * not kept — so every page's band is preview36's row. They claim nothing.
 */
const FALLBACK_TILES: readonly (readonly [FluentName, string])[] = [['light-bulb', 'Learn'], ['compass', 'Explore'], ['rocket', 'Get going']];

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

/**
 * The same "🏷 Research · N" for a page that draws its own head and so has no
 * band — the teacher's pages (2 December 2026). Research tagged to Characters
 * or Budgeting would otherwise be saved and shown nowhere. Draws nothing while
 * nothing is tagged, so his page is unchanged until there is something to say.
 */
export function PageResearchTag({ page, member = true }: { page: string; member?: boolean }): React.ReactElement | null {
  const at = navItem(page);
  const tagged = useTagged(page, member && at !== undefined && at.href !== undefined && !at.href.startsWith('/admin'));
  const state = tagged.state === 'ok' ? (tagged.count > 0 ? 'tagged' : 'none') : tagged.state;
  return (
    <div className="pageshell__research" data-testid="page-research" data-research={state}
      style={state === 'tagged' || state === 'unread' ? { margin: '6px 0 0' } : { display: 'contents' }}>
      {tagged.state === 'ok' && tagged.count > 0 ? (
        <a className="sguide__research" href={researchHref({ kind: 'menu', ref: page })} data-testid="section-guide-research" data-count={tagged.count}>
          🏷 Research · {tagged.count}
        </a>
      ) : tagged.state === 'unread' ? (
        <span className="sguide__research" role="status" data-testid="section-guide-research-unread">Research tagged here could not be read</span>
      ) : null}
    </div>
  );
}

export function SectionGuide({ page, title, steps }: {
  /** The page key; also the token in `data-guides-shown`. */
  page: string;
  title: string;
  steps: readonly string[];
  /** Kept for callers; the research it asked about is the head line's now (PageResearchTag). */
  member?: boolean;
}): React.ReactElement {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const banner = SECTION_BANNERS[page];
  const shownTitle = banner?.title ?? title;
  /* One sentence: the HTML's where it is true, else where to start (the Help panel keeps all three steps), else —
     a page with no help, as some of the Students workspace's are — its title's descriptor, as preview36's `SB_FALLBACK` does. */
  // The descriptor is a text of the page its head titles (PageTitles): where that page's words rename it, so does this.
  const word = useWordOf();
  const titled = titleFor(usePathname() ?? '')?.descriptor;
  const descriptor = titled === undefined ? undefined : word('head.title', titled);
  const line = banner?.line ?? steps[0] ?? descriptor ?? '';
  const words = banner !== undefined ? 'banner' : steps[0] !== undefined ? 'help' : 'title';
  return (
    <section
      className={banner === undefined ? 'sguide' : 'sguide sguide--banner'}
      data-sguide={page}
      aria-label={`Guide: ${shownTitle}`}
      data-testid="section-guide"
      data-words={words}
    >
      <style>{`html:not([data-guides-shown~="${page}"]) .sguide[data-sguide="${page}"]{display:none}`}</style>
      <b className="sguide__title">{shownTitle}</b>
      <p className="sguide__line" data-testid="section-guide-line">{line}</p>
      <div className="sguide__acts">
        {/* Research tagged to the page is in the head line (PageResearchTag), open or closed. */}
        {/* preview36's banner carried "Ask Costume AI": the helper, as a page, from here. */}
        {page === 'ask' ? null : (
          <a className="sguide__hide sguide__ask" href={`/ask?from=${encodeURIComponent(page)}`} data-testid="section-guide-ask">✦ Ask Costume AI</a>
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
      {/* After Ask and Hide, at the row's right end, as preview36's `.sb-slides` sit. */}
      <ul className="sguide__tiles" aria-label={`${shownTitle}, in three parts`} data-tiles={banner === undefined ? 'fallback' : 'banner'}>
        {(banner?.tiles ?? FALLBACK_TILES).map(([icon, caption]) => (
          <li key={caption} className="sguide__tile" data-testid="section-guide-tile">
            <span className="sguide__tile-icon" aria-hidden="true"><FluentIcon name={icon} size={16} /></span>
            <small>{caption}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

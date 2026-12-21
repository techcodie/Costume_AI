'use client';

/**
 * THE BREADCRUMB (preview25's `.crumb`): a Back pill, then Production ›
 * Section › Item.
 *
 * ── THE PRODUCTION IS THE FIRST CRUMB ──
 *
 * It used to sit in the sidebar. The design keeps the sidebar to navigation,
 * so the production you are in moved here, with its switcher when there is
 * more than one (Update 2, Prompt 2b, B). The test ids moved with it:
 * `sidebar-production`, `sidebar-production-select`, `sidebar-production-name`.
 *
 * Switching already works: `POST /api/projects/switch` sets the session cookie,
 * and the page reloads so every server-rendered route re-reads it — the same
 * thing `ProductionSwitcher` on /projects does, for the same reason.
 *
 * ── BACK ──
 *
 * The design's pill. It goes back in the browser's history when there is
 * somewhere to go back to, and to the section otherwise, so it is never a
 * button that does nothing.
 *
 * ── A CRUMB THE TITLE ALREADY SAYS IS LEFT OUT ──
 *
 * The client, 20 December 2026: "one thing is repeated 4 times and takes up the
 * whole top of the page". The crumb's last step named the page, and the head
 * line under it named it again ("Mood board" over "Moodboards", "Costume
 * Workspace" over "Costume Workspace"). A crumb whose name the page's title says
 * (lib/page-names.ts `sameName`) is not drawn: the title is the one place a page
 * is named. A section left out that way was a link to the section, which the
 * side menu also lights, so no way anywhere is lost; a section kept above a
 * dropped last step stays a link, because it is still not this page.
 *
 * The title compared is the one the page shows: the route's (lib/page-titles.ts)
 * where the head line draws it, else the page's own (`said`). A page that draws
 * its own head says what it names (PageShell `named`); one that says nothing
 * keeps every crumb, because there the crumb may be the only place its name is.
 */
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { segments, sameName } from '../lib/page-names';
import { titleFor } from '../lib/page-titles';
import { NavIcon } from './NavIcon';

export interface CrumbProduction {
  currentId: string;
  title: string;
  /** Every production in the org, for the switcher. */
  all: { id: string; title: string }[];
}

export function PageCrumbs({ production, section, item, workspaceRoot, aside, title }: {
  production: CrumbProduction | null;
  section?: { name: string; href: string };
  item?: string;
  /** Where Back goes when there is no history: the section, or this. */
  workspaceRoot: string;
  /** Drawn at the row's right end: the workspace corner button. */
  aside?: React.ReactNode;
  /** The page's title, as the page shows it: `routed` when the head line draws the route's title (lib/page-titles.ts)
      where there is one, and `said` otherwise or as its fallback. Absent: nothing is compared and every crumb shows. */
  title?: { routed: boolean; said: string | null; persona: string | null };
}): React.ReactElement {
  const pathname = usePathname();
  const shown = title === undefined ? null
    : (title.routed ? titleFor(pathname ?? '', title.persona)?.name : undefined) ?? title.said;
  const repeats = (name: string): boolean => shown !== null && segments(shown).some((s) => sameName(name, s));
  /* The section is this page only when nothing is under it; above a dropped last step it is still a way up. */
  const sectionIsPage = item === undefined;
  const crumbSection = section === undefined || repeats(section.name) ? undefined : section;
  const crumbItem = item === undefined || repeats(item) ? undefined : item;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  useEffect(() => { setCanGoBack(window.history.length > 1); }, []);

  const switchTo = async (projectId: string): Promise<void> => {
    if (production === null || projectId === production.currentId) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch('/api/projects/switch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ projectId }),
      });
      if (!response.ok) throw new Error(String(response.status));
      window.location.assign('/dashboard');
    } catch {
      setBusy(false);
      setFailed(true);
    }
  };

  const back = (): void => {
    if (canGoBack) window.history.back();
    else window.location.assign(section?.href ?? workspaceRoot);
  };

  return (
    <nav className="pageshell__crumbs" aria-label="Breadcrumb" data-testid="breadcrumbs">
      <button type="button" className="pageshell__back" onClick={back} data-testid="crumb-back">
        <span aria-hidden="true">←</span> Back
      </button>
      {production === null && crumbSection === undefined && crumbItem === undefined ? null : <ol>
        {production === null ? null : (
          <li className="pageshell__production" data-testid="sidebar-production">
            {production.all.length > 1 ? (
              <>
                <label className="visually-hidden" htmlFor="crumb-production-select">Switch production</label>
                <select
                  id="crumb-production-select"
                  className="pageshell__production-select"
                  data-testid="sidebar-production-select"
                  value={production.currentId}
                  disabled={busy}
                  onChange={(e) => { void switchTo(e.target.value); }}
                >
                  {production.all.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
                <NavIcon name="chevron" />
              </>
            ) : (
              <a href="/projects" data-testid="sidebar-production-name">{production.title}</a>
            )}
          </li>
        )}
        {crumbSection === undefined ? null : (
          <li>
            {sectionIsPage
              ? <span aria-current="page">{crumbSection.name}</span>
              : <a href={crumbSection.href}>{crumbSection.name}</a>}
          </li>
        )}
        {crumbItem === undefined ? null : <li><span aria-current="page">{crumbItem}</span></li>}
      </ol>}
      {aside === undefined ? null : <div className="pageshell__aside">{aside}</div>}
      {failed ? (
        <p className="pageshell__production-error" role="alert">
          Could not switch. Nothing changed — try again, or use the Projects page.
        </p>
      ) : null}
    </nav>
  );
}

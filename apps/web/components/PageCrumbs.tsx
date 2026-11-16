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
 */
import { useEffect, useState } from 'react';

import { NavIcon } from './NavIcon';

export interface CrumbProduction {
  currentId: string;
  title: string;
  /** Every production in the org, for the switcher. */
  all: { id: string; title: string }[];
}

export function PageCrumbs({ production, section, item, workspaceRoot, aside }: {
  production: CrumbProduction | null;
  section?: { name: string; href: string };
  item?: string;
  /** Where Back goes when there is no history: the section, or this. */
  workspaceRoot: string;
  /** Drawn at the row's right end: the workspace corner button. */
  aside?: React.ReactNode;
}): React.ReactElement {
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
      <ol>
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
        {section === undefined ? null : (
          <li>
            {item === undefined
              ? <span aria-current="page">{section.name}</span>
              : <a href={section.href}>{section.name}</a>}
          </li>
        )}
        {item === undefined ? null : <li><span aria-current="page">{item}</span></li>}
      </ol>
      {aside === undefined ? null : <div className="pageshell__aside">{aside}</div>}
      {failed ? (
        <p className="pageshell__production-error" role="alert">
          Could not switch. Nothing changed — try again, or use the Projects page.
        </p>
      ) : null}
    </nav>
  );
}

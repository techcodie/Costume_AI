'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { CARRIES_SCRIPT, GROUPS } from '../lib/nav';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

/**
 * Navigation — the RENDERING ONLY. The inventory it draws, and the derived
 * NAV_ITEM_COUNT / BUILT_ITEM_KEYS a test reads, are in `lib/nav.ts`, which
 * has no React in it so a Playwright spec can import them. That file's header
 * says why the split exists.
 */

export function Sidebar({ active }: { active: string }): React.ReactElement {
  const params = useSearchParams();
  const script = params.get('script');
  /*
   * Built from the CURRENT url each render, so it follows a draft switch made
   * on the page without the nav needing to be told about it.
   */
  const withScript = (href: string, key: string): string => (
    script === null || script === '' || !CARRIES_SCRIPT.has(key)
      ? href
      : `${href}?script=${encodeURIComponent(script)}`
  );

  return (
    <aside className="nav" aria-label="Sections">
      <div className="nav__head">
        <div className="nav__wordmark">Costume<span>AI</span></div>
        <div className="nav__rule-row">
          <span className="nav__dash" />
          <span className="nav__version">ATELIER · V2.1</span>
        </div>
        <WorkspaceSwitcher active="designer" />
      </div>

      {/* Phase 46: an unlabeled `nav` nested inside the already-labeled
          `aside` above showed up in a real accessibility-tree snapshot as
          a bare "navigation" landmark — a screen reader's own landmark
          list would announce it with no way to tell it apart from any
          other unlabeled navigation region on the page. */}
      <nav className="nav__groups" aria-label="Designer sections">
        {GROUPS.map((group) => (
          <div key={group.label} className="nav__group">
            <div className="nav__group-label">
              {group.label}
              <span className="nav__group-rule" />
            </div>
            {group.items.map((item) => {
              const built = item.href !== undefined;
              if (!built) {
                return (
                  <div
                    key={item.key}
                    className="nav__item is-disabled"
                    aria-disabled="true"
                    data-testid={`nav-${item.key}`}
                    data-built="false"
                  >
                    <span className="nav__icon" aria-hidden="true">{item.icon}</span>
                    <span>{item.name}</span>
                    <span className="nav__soon">SOON</span>
                  </div>
                );
              }
              return (
                <Link
                  key={item.key}
                  href={withScript(item.href as string, item.key)}
                  className={`nav__item${active === item.key ? ' is-active' : ''}`}
                  data-testid={`nav-${item.key}`}
                  data-built="true"
                >
                  <span className="nav__icon" aria-hidden="true">{item.icon}</span>
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        ))}

        {/* What the prototype's AI PIPELINE panel becomes: one working stage,
            named, with the rest described as pending rather than automated. */}
        <div className="nav__status">
          <div className="nav__status-head">
            <span className="nav__status-dot" />
            <span>PIPELINE</span>
          </div>
          <div className="nav__status-body">
            <b>Parsing is live</b> — scenes, page ranges, eighths and speaking cast, deterministic
            and with no model involved. Costumes and measurements are entered by hand.
            Mood, AI costume briefs and budget are not yet running.
          </div>
        </div>
      </nav>
    </aside>
  );
}

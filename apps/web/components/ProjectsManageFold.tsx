'use client';

/**
 * PROJECTS' "MANAGE PRODUCTIONS" FOLD (the designer's pages as preview36, 24
 * November 2026). preview36's Projects screen is its cards; the page's own
 * management — the table, switching, renaming, a production's identity, its
 * status and cover, the scripts — folds under them.
 *
 * It remembers being open, in this tab only: creating or switching a
 * production reloads the page (components/ProductionSwitcher.tsx says why),
 * and a fold that snapped shut after every create would send the person
 * hunting for what they just made. Session storage, so a new tab opens it
 * closed; where storage is refused it simply starts closed.
 */
import { useEffect, useRef } from 'react';

const KEY = 'projects.manage';

export function ProjectsManageFold({ summary, children }: { summary: React.ReactNode; children: React.ReactNode }): React.ReactElement {
  const fold = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(KEY) === 'open' && fold.current !== null) fold.current.open = true;
    } catch { /* storage refused: it starts closed */ }
  }, []);
  return (
    <details ref={fold} className="prj__manage" data-testid="projects-manage"
      onToggle={(e) => {
        const open = e.currentTarget.open;
        try { window.sessionStorage.setItem(KEY, open ? 'open' : 'closed'); } catch { /* not remembered, still works */ }
      }}>
      {summary}
      {children}
    </details>
  );
}
